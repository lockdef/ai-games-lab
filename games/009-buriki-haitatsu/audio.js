// audio.js — Web Audio playback for the Stable Audio recordings in sound/.
// One context, one decode per file, no synthesis fallback; missing files simply stay absent.
const ROOT = new URL('./sound/', import.meta.url).href;
const MASTER = 0.8;
const MUSIC_GAIN = 0.4; // about 8 dB below the unity SFX bus
const RETRIGGER_MS = 45;
export const SOUND_FILES = [
  'wind_tick_a', 'wind_tick_b', 'wind_tick_c', 'wind_full', 'overwind_slip', 'release',
  'run_loop', 'bump', 'deliver', 'perfect', 'fall', 'timeup', 'ui_select', 'bgm',
];

export class TinAudio {
  constructor(seed = 1) {
    this.ctx = null; this.buffers = {}; this.ready = false; this.loading = null; this.muted = false;
    this.loops = {}; this.want = {}; this._last = new Map(); this.log = null; this.now = () => performance.now() / 1000;
    this.available = []; this.lastVariant = -1; this._stateKey = ''; this.resetSeed(seed);
  }
  resetSeed(seed = 1) {
    this.rngState = ((seed * 2654435761) >>> 0) || 1;
    this.lastVariant = -1;
  }
  _rand() {
    this.rngState = (this.rngState + 0x6D2B79F5) >>> 0;
    let z = this.rngState;
    z = Math.imul(z ^ (z >>> 15), z | 1);
    z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
    return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
  }
  _ensureCtx() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : MASTER; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.ui = c.createGain(); this.ui.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = MUSIC_GAIN; this.music.connect(this.master);
    return c;
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    const c = this._ensureCtx(); if (!c) return;
    const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
    await Promise.all(SOUND_FILES.map(async n => {
      try {
        const r = await fetch(ROOT + n + '.' + ext);
        if (!r.ok) return;
        this.buffers[n] = await c.decodeAudioData(await r.arrayBuffer());
        this.available.push(n);
      } catch { /* absent or undecodable files are tolerated; the event log still records the mix */ }
    }));
    this.ready = true;
  }
  unlock() {
    const c = this._ensureCtx(); if (!c) return;
    if (c.state !== 'running') c.resume().catch(() => {});
    this.load();
  }
  setMuted(m) {
    this.muted = !!m; if (!this.master) return this.muted;
    this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER, this.ctx.currentTime, 0.03);
    return this.muted;
  }
  toggleMute() { return this.setMuted(!this.muted); }
  _gate(name, ms = RETRIGGER_MS) {
    const now = performance.now(); if (now - (this._last.get(name) || -1e9) < ms) return false;
    this._last.set(name, now); return true;
  }
  duckMusic() {
    if (this.log) this.log.push({ t: this.now(), name: '@duck_music', scale: 0.35, seconds: 1.2 });
    if (!this.ctx) return;
    const now = this.ctx.currentTime, p = this.music.gain;
    p.cancelScheduledValues(now);
    p.setTargetAtTime(MUSIC_GAIN * 0.35, now, 0.04);
    p.setTargetAtTime(MUSIC_GAIN, now + 1.2, 0.35);
  }
  play(name, { gain = 0.7, rate = 1, bus = 'sfx', gate = RETRIGGER_MS, duck = false, cue = '', variant = '' } = {}) {
    if (!SOUND_FILES.includes(name)) return;
    if (gate && !this._gate(cue || name, gate)) return;
    if (this.log) this.log.push({ t: this.now(), name, cue: cue || name, variant: variant || name, rate, gain });
    if (duck) this.duckMusic();
    if (!this.ready || !this.ctx || this.ctx.state !== 'running' || this.muted || !this.buffers[name]) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buffers[name]; src.playbackRate.value = rate; g.gain.value = gain;
    src.connect(g).connect(bus === 'ui' ? this.ui : bus === 'music' ? this.music : this.sfx); src.start();
  }
  playWindTick(turns = 0) {
    let vi = Math.floor(this._rand() * 3);
    if (vi === this.lastVariant) vi = (vi + 1 + Math.floor(this._rand() * 2)) % 3;
    this.lastVariant = vi;
    const variant = 'wind_tick_' + 'abc'[vi];
    const jitter = 0.96 + this._rand() * 0.08;
    const tight = 1 + Math.max(0, Math.min(8, turns)) / 8 * 0.08;
    const rate = +(tight * jitter).toFixed(4);
    this.play(variant, { cue: 'wind_tick', variant, rate, gain: 0.55 });
  }
  setLoop(name, on, { gain = 0.35, rate = 1, bus = 'sfx' } = {}) {
    const wanted = !!this.want[name];
    if (wanted !== !!on && this.log) this.log.push({ t: this.now(), name: on ? '@loop_on' : '@loop_off', loop: name, rate, gain });
    this.want[name] = !!on;
    if (!this.ready || !this.ctx || !this.buffers[name]) return;
    if (on && !this.loops[name] && this.ctx.state === 'running') {
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
      src.buffer = this.buffers[name]; src.loop = true; src.playbackRate.value = rate; g.gain.value = gain;
      src.connect(g).connect(bus === 'music' ? this.music : this.sfx); src.start();
      this.loops[name] = { src, g };
    } else if (!on && this.loops[name]) {
      try { this.loops[name].src.stop(); } catch {}
      delete this.loops[name];
    }
  }
  update({ running = false, speed = 0, play = false } = {}) {
    const key = `${running ? 1 : 0}:${play ? 1 : 0}`;
    if (this.log && key !== this._stateKey) this.log.push({ t: this.now(), name: '@state', running, speed, play });
    this._stateKey = key;
    // record mode: log truck speed when it moves by > 0.1 so the offline mixdown can drive the run loop
    if (this.log && Math.abs(speed - (this._lastSpeed ?? -9)) > 0.1) { this.log.push({ t: this.now(), name: '@speed', speed: +speed.toFixed(3) }); this._lastSpeed = speed; }
    this.setLoop('run_loop', running, { gain: 0, rate: 1 });
    this.setLoop('bgm', play, { gain: 1, bus: 'music' });
    const lp = this.loops.run_loop;
    if (lp && this.ctx) {
      const runGain = running ? Math.min(0.42, 0.07 + speed * 0.06) : 0;
      const runRate = 0.92 + Math.min(0.28, speed * 0.035);
      lp.g.gain.setTargetAtTime(runGain, this.ctx.currentTime, 0.05);
      lp.src.playbackRate.setTargetAtTime(runRate, this.ctx.currentTime, 0.05);
    }
  }
}
