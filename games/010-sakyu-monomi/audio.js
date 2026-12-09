// audio.js — one WebAudio context, Stable Audio recordings, and a mix table shared with offline video mixdowns.
const ROOT = new URL('./sound/', import.meta.url).href;
export const SOUND_FILES = [
  'fence', 'rotate', 'plant', 'gust', 'wind_loop', 'sand_hiss', 'slump', 'shovel',
  'clapper', 'pencil', 'result_good', 'result_bad', 'bgm_plan', 'bgm_wind',
];
export async function fetchRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return r; last = new Error('HTTP ' + r.status); } catch (e) { last = e; }
    await new Promise((r) => setTimeout(r, 90 * (i + 1)));
  }
  throw last;
}

export class DuneAudio {
  constructor(seed = 1) {
    this.ctx = null; this.buffers = {}; this.ready = false; this.loading = null; this.muted = false;
    this.loops = {}; this.sceneName = ''; this.log = null; this.available = [];
    this._last = new Map(); this.rngState = ((seed * 2654435761) >>> 0) || 1;
    this.now = () => performance.now() / 1000;
    this.mix = null; this._lastDrive = { flux: -1, season: false };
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
  _ensureCtx() {
    if (this.ctx || !globalThis.window) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const c = this.ctx = new AC();
    const m = this.mix || { master: 0.8, musicBus: 0.398 };
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : m.master; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.ui = c.createGain(); this.ui.gain.value = m.uiBus ?? 0.72; this.ui.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = m.musicBus; this.music.connect(this.master);
    return c;
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    await this.loadMix();
    const c = this._ensureCtx(); if (!c) { this.ready = true; return; }
    const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    await Promise.all(SOUND_FILES.map(async (n) => {
      try {
        const r = await fetchRetry(ROOT + n + '.' + ext, 2);
        this.buffers[n] = await c.decodeAudioData(await r.arrayBuffer());
        this.available.push(n);
      } catch { /* missing or undecodable sound: keep the event in the mix log */ }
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
    const now = this.now() * 1000; // virtual clock in record mode, so the 45 ms guard is deterministic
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
    if (this.log) this.log.push(entry);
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
    if (this.log && this._loopOn[name] !== !!on) this.log.push({ t: +this.now().toFixed(4), call: 'loop', name, on: !!on }); // log transitions only
    this._loopOn[name] = !!on;
    if (!this.ready || !this.ctx || !this.buffers[name]) { if (!on && this.loops[name]) { try { this.loops[name].src.stop(); } catch {} delete this.loops[name]; } return; }
    if (on && !this.loops[name] && this.ctx.state === 'running') {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = this.buffers[name]; src.loop = true;
      const conf = this.mix?.loops?.[name] || {};
      src.playbackRate.value = opts.rate ?? conf.baseRate ?? 1; g.gain.value = opts.gain ?? conf.baseGain ?? conf.gain ?? 0.2;
      const isMusic = !!(conf.music || opts.music), xf = this.mix?.crossfadeSeconds ?? 1.5, now = this.ctx.currentTime;
      if (isMusic) { g.gain.value = 0; g.gain.setTargetAtTime(opts.gain ?? conf.gain ?? 1, now, xf / 3); } // BGM crossfade in
      src.connect(g).connect(isMusic ? this.music : this.sfx); src.start();
      this.loops[name] = { src, g, isMusic };
    } else if (!on && this.loops[name]) {
      const lp = this.loops[name], xf = this.mix?.crossfadeSeconds ?? 1.5, now = this.ctx.currentTime;
      if (lp.isMusic) { lp.g.gain.setTargetAtTime(0, now, xf / 3); try { lp.src.stop(now + xf); } catch {} } // BGM crossfade out
      else { try { lp.src.stop(); } catch {} }
      delete this.loops[name];
    }
  }
  drive({ flux = 0, season = false } = {}) {
    const key = season ? flux : -1;
    if (this.log && Math.abs(key - this._lastDrive.flux) > 0.015 || this.log && season !== this._lastDrive.season) {
      this.log.push({ t: +this.now().toFixed(4), call: 'drive', flux: +flux.toFixed(4), season: !!season });
    }
    this._lastDrive = { flux: key, season };
    this.loop('wind_loop', season); this.loop('sand_hiss', season);
    if (!this.ctx) return;
    const k = this.mix?.driveTimeConstant ?? 0.15, f = Math.max(0, Math.min(1, flux));
    for (const name of ['wind_loop', 'sand_hiss']) {
      const lp = this.loops[name], conf = this.mix?.loops?.[name] || {}; if (!lp) continue;
      const gain = season ? (conf.baseGain ?? 0) + f * (conf.fluxGain ?? 0) : 0;
      const rate = (conf.baseRate ?? 1) + f * (conf.fluxRate ?? 0);
      lp.g.gain.setTargetAtTime(gain, this.ctx.currentTime, k);
      lp.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, k);
    }
  }
  duck() {
    if (this.log) this.log.push({ t: +this.now().toFixed(4), call: 'duck', scale: this.mix?.duckScale ?? 0.35 });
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
    for (const n of ['bgm_plan', 'bgm_wind']) this.loop(n, conf.music === n, { music: true });
    if (conf.duck) this.duck();
  }
}
