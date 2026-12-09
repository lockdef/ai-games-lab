// audio.js — one WebAudio context, Stable Audio files when present, and one mix table shared with record mode.
const ROOT = new URL('./sound/', import.meta.url).href;
export const SOUND_FILES = [
  'place_road', 'place_zone', 'place_plant', 'bulldoze', 'build_up', 'ui_tick', 'month_tick', 'kessan',
  'city_fanfare', 'alert', 'result_good', 'result_bad', 'amb_town', 'bgm_town', 'bgm_result',
];
export async function fetchRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return r; last = new Error('HTTP ' + r.status); } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 90 * (i + 1)));
  }
  throw last;
}

export class CityAudio {
  constructor(seed = 1) {
    this.ctx = null; this.buffers = {}; this.ready = false; this.loading = null; this.muted = false;
    this.loops = {}; this.sceneName = ''; this.log = null; this.available = [];
    this._last = new Map(); this.rngState = ((seed * 2654435761) >>> 0) || 1;
    this.now = () => performance.now() / 1000;
    this.mix = null; this._lastDrive = -1;
  }
  _rand() {
    this.rngState ^= this.rngState << 13; this.rngState >>>= 0; this.rngState ^= this.rngState >>> 17; this.rngState ^= this.rngState << 5; this.rngState >>>= 0;
    return this.rngState / 4294967296;
  }
  async loadMix() {
    if (this.mix) return this.mix;
    const r = await fetchRetry(ROOT + 'mix.json');
    this.mix = await r.json();
    return this.mix;
  }
  _ensureCtx(given = null) {
    if (this.ctx || !globalThis.window) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC && !given) return null;
    const c = this.ctx = given || new AC();
    const m = this.mix || { master: 0.8, musicBus: 0.398, uiBus: 0.72 };
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : m.master; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.ui = c.createGain(); this.ui.gain.value = m.uiBus ?? 0.72; this.ui.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = m.musicBus ?? 0.398; this.music.connect(this.master);
    return c;
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    try { await this.loadMix(); } catch { this.mix = null; }
    const c = this._ensureCtx(); if (!c) { this.ready = true; return; }
    const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    await Promise.all(SOUND_FILES.map(async (n) => {
      try {
        const r = await fetchRetry(ROOT + n + '.' + ext, 2);
        this.buffers[n] = await c.decodeAudioData(await r.arrayBuffer());
        this.available.push(n);
      } catch { /* missing files are silent by design; record mode still logs the intent */ }
    }));
    this.ready = true;
    if (this.sceneName) this.scene(this.sceneName, true);
  }
  unlock() {
    const c = this._ensureCtx(); if (!c) return;
    if (c.state !== 'running') c.resume().catch(() => {});
    this.load().catch(() => {});
  }
  setMuted(m) {
    this.muted = !!m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(this.muted ? 0 : (this.mix?.master ?? 0.8), this.ctx.currentTime, 0.03);
    return this.muted;
  }
  toggleMute() { return this.setMuted(!this.muted); }
  _gate(key, ms) {
    const now = this.now() * 1000;
    if (now - (this._last.get(key) || -1e9) < ms) return false;
    this._last.set(key, now); return true;
  }
  _cue(name) { return this.mix?.cues?.[name] || { gain: 0.7, rate: 1 }; }
  play(name, opts = {}) {
    const cue = { ...this._cue(name), ...opts };
    const gate = cue.gateMs ?? this.mix?.retriggerMs ?? 45;
    if (gate && !this._gate(cue.cue || name, gate)) return false;
    let rate = cue.rate ?? 1;
    if (cue.jitterRate) rate *= 1 + (this._rand() * 2 - 1) * cue.jitterRate;
    const entry = { t: +this.now().toFixed(4), call: 'play', name, gain: cue.gain ?? 0.7, rate: +rate.toFixed(4), delay: cue.delay ?? 0, bus: cue.bus || 'sfx' };
    if (this.log && this.recFilm !== false) this.log.push(entry);
    if (cue.duck) this.duck();
    if (!this.ready || !this.ctx || this.ctx.state !== 'running' || this.muted || !this.buffers[name]) return true;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buffers[name]; src.playbackRate.value = rate; g.gain.value = entry.gain;
    const bus = entry.bus === 'ui' ? this.ui : entry.bus === 'music' ? this.music : this.sfx;
    src.connect(g).connect(bus); src.start(c.currentTime + (entry.delay || 0));
    return true;
  }
  loop(name, on = true, opts = {}) {
    this._loopOn ??= {};
    if (this.log && this._loopOn[name] !== !!on) this.log.push({ t: +this.now().toFixed(4), call: 'loop', name, on: !!on });
    this._loopOn[name] = !!on;
    if (!this.ready || !this.ctx || !this.buffers[name]) { if (!on && this.loops[name]) { try { this.loops[name].src.stop(); } catch {} delete this.loops[name]; } return; }
    if (on && !this.loops[name] && (this.ctx.state === 'running' || this.offline)) {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = this.buffers[name]; src.loop = true;
      const conf = this.mix?.loops?.[name] || {};
      src.playbackRate.value = opts.rate ?? conf.baseRate ?? 1; g.gain.value = opts.gain ?? conf.baseGain ?? conf.gain ?? 0.2;
      const isMusic = !!(conf.music || opts.music), xf = this.mix?.crossfadeSeconds ?? 1.5, now = this.ctx.currentTime;
      if (isMusic) { g.gain.value = 0; g.gain.setTargetAtTime(opts.gain ?? conf.gain ?? 1, now, xf / 3); }
      src.connect(g).connect(isMusic ? this.music : this.sfx); src.start();
      this.loops[name] = { src, g, isMusic };
    } else if (!on && this.loops[name]) {
      const lp = this.loops[name], xf = this.mix?.crossfadeSeconds ?? 1.5, now = this.ctx.currentTime;
      if (lp.isMusic) { lp.g.gain.setTargetAtTime(0, now, xf / 3); try { lp.src.stop(now + xf); } catch {} }
      else { try { lp.src.stop(); } catch {} }
      delete this.loops[name];
    }
  }
  drive({ popRatio = 0, playing = false } = {}) {
    const rounded = +popRatio.toFixed(3);
    if (this.log && (Math.abs(rounded - this._lastDrive) > 0.015 || playing !== this._lastPlaying)) {
      this.log.push({ t: +this.now().toFixed(4), call: 'drive', popRatio: rounded, playing: !!playing });
    }
    this._lastDrive = rounded; this._lastPlaying = playing;
    this.loop('amb_town', playing);
    if (!this.ctx) return;
    const conf = this.mix?.loops?.amb_town || {};
    const lp = this.loops.amb_town;
    if (lp) {
      const gain = playing ? (conf.minGain ?? 0.15) + clamp01(popRatio) * ((conf.maxGain ?? 0.5) - (conf.minGain ?? 0.15)) : 0;
      lp.g.gain.setTargetAtTime(gain, this.ctx.currentTime, this.mix?.driveTimeConstant ?? 0.2);
    }
  }
  duck() {
    if (this.log && this.recFilm !== false) this.log.push({ t: +this.now().toFixed(4), call: 'duck', scale: this.mix?.duckScale ?? 0.35 });
    if (!this.ctx || !this.music) return;
    const m = this.mix, now = this.ctx.currentTime, base = m?.musicBus ?? 0.398, scale = m?.duckScale ?? 0.35;
    this.music.gain.cancelScheduledValues(now);
    this.music.gain.setTargetAtTime(base * scale, now, m?.duckAttack ?? 0.04);
    this.music.gain.setTargetAtTime(base, now + (m?.duckHoldSeconds ?? 1.2), m?.duckRelease ?? 0.35);
  }
  scene(name, force = false) {
    if (!force && this.sceneName === name) return;
    this.sceneName = name;
    const conf = this.mix?.scenes?.[name] || {};
    if (this.log) this.log.push({ t: +this.now().toFixed(4), call: 'scene', name, music: conf.music || null, duck: !!conf.duck });
    if (!this.ready) return;
    for (const n of ['bgm_town', 'bgm_result']) this.loop(n, conf.music === n, { music: true });
    if (conf.duck) this.duck();
  }
}
function clamp01(v) { return Math.max(0, Math.min(1, v)); }

// Offline mixdown for the play video: replay a record-mode log through this same class and sound/mix.json in an
// OfflineAudioContext (suspend at each logged time, apply the call, resume), so the video mix cannot drift from the game.
export async function renderOffline(log, seconds, sampleRate = 44100) {
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const a = new CityAudio(1);
  a.offline = true;
  try { await a.loadMix(); } catch { a.mix = null; }
  a._ensureCtx(ctx);
  await a.load();
  const q = (t) => Math.floor(Math.max(0, Math.min(seconds - 0.05, t)) * sampleRate / 128) * 128 / sampleRate;
  const groups = new Map();
  for (const e of log) { const t = q(e.t); if (!groups.has(t)) groups.set(t, []); groups.get(t).push(e); }
  let now = 0; a.now = () => now;
  const apply = (e) => {
    if (e.call === 'play') {
      const buf = a.buffers[e.name]; if (!buf) return;
      const src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; src.playbackRate.value = e.rate ?? 1; g.gain.value = e.gain ?? 0.7;
      src.connect(g).connect(e.bus === 'ui' ? a.ui : e.bus === 'music' ? a.music : a.sfx);
      src.start(ctx.currentTime + (e.delay || 0));
    } else if (e.call === 'loop') a.loop(e.name, e.on);
    else if (e.call === 'drive') a.drive({ popRatio: e.popRatio, playing: e.playing });
    else if (e.call === 'duck') a.duck();
    else if (e.call === 'scene') a.scene(e.name, true);
  };
  for (const [t, es] of [...groups].sort((x, y) => x[0] - y[0])) {
    if (t <= 0) { for (const e of es) apply(e); continue; }
    ctx.suspend(t).then(() => { now = t; for (const e of es) apply(e); ctx.resume(); });
  }
  const out = await ctx.startRendering();
  return wav16(out);
}
function wav16(buf) {
  const ch = buf.numberOfChannels, n = buf.length, sr = buf.sampleRate, data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt '); data.setUint32(16, 16, true); data.setUint16(20, 1, true);
  data.setUint16(22, ch, true); data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true); data.setUint16(34, 16, true);
  str(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = Array.from({ length: ch }, (_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true); o += 2; }
  return data.buffer;
}
