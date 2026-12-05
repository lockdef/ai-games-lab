// audio.js — every sound here except `wind` was generated for 008 with Audio Studio MCP (local Stable Audio 3,
// MacBook Pro M2 Max) — see knowledge/audio/audio-studio-mcp-racing-sfx-bgm.md. `wind` is the 007 Audio Studio loop.
// Mix follows knowledge/audio/game-sfx-mix-and-web-audio.md (one AudioContext, gesture resume, buses, ramps,
// pitch variation for frequent cues, fixed recognition for rare signals, ducking) and the fishing-audio guides:
// a steady water bed, bite as an unmissable short cue with music ducked, reel/drag loops crossfaded by line
// tension (CSAF "Slackwater", evertrove "Driftstrike"), a short catch jingle scaled by rarity (Cotorano Audio).
const ROOT = new URL('./sound/', import.meta.url).href;
const MASTER = 0.8;
export const SOUND_FILES = ['sea', 'wind', 'bgm', 'ui', 'splash', 'nibble', 'atari', 'awase', 'snap', 'reel', 'drag', 'catch', 'catch_big'];
const FILES = SOUND_FILES;

export class FishingAudio {
  constructor() {
    this.ctx = null; this.buffers = {}; this.ready = false; this.loading = null; this.muted = false;
    this.loops = {}; this._last = new Map();
    this.log = null; // record mode: array of {t, name, rate, gain} for offline mixdown
    this.now = () => performance.now() / 1000;
  }
  _ensureCtx() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : MASTER; this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master);
    this.ui = c.createGain(); this.ui.connect(this.master);
    this.amb = c.createGain(); this.amb.connect(this.master);
    this.music = c.createGain(); this.music.gain.value = 0.42; this.music.connect(this.master);
    return c;
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    try {
      const c = this._ensureCtx(); if (!c) return;
      const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
      await Promise.all(FILES.map(async n => {
        const r = await fetch(ROOT + n + '.' + ext); if (!r.ok) throw new Error(n + ' ' + r.status);
        this.buffers[n] = await c.decodeAudioData(await r.arrayBuffer());
      }));
      this.ready = true; this._syncLoops();
    } catch (e) { console.warn('audio load failed', e?.message || e); }
  }
  unlock() {
    const c = this._ensureCtx(); if (!c) return;
    if (c.state !== 'running') c.resume().then(() => this._syncLoops()).catch(() => {});
    this.load(); this._syncLoops();
  }
  _running() { return this.ready && this.ctx && this.ctx.state === 'running'; }
  _loop(name, gain, bus = this.amb) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buffers[name]; src.loop = true; g.gain.value = gain;
    src.connect(g).connect(bus); src.start();
    return { src, g };
  }
  _syncLoops() {
    if (!this._running()) return;
    if (!this.loops.sea) this.loops.sea = this._loop('sea', 0.5);
    if (!this.loops.wind) this.loops.wind = this._loop('wind', 0.08);
    if (!this.loops.bgm) this.loops.bgm = this._loop('bgm', 1, this.music);
    if (!this.loops.reel) this.loops.reel = this._loop('reel', 0, this.sfx);
    if (!this.loops.drag) this.loops.drag = this._loop('drag', 0, this.sfx);
  }
  setMuted(m) {
    this.muted = !!m; if (!this.master) return this.muted;
    const t = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER, t, 0.03);
    return this.muted;
  }
  toggleMute() { return this.setMuted(!this.muted); }
  _gate(name, ms = 55) {
    const now = performance.now(); if (now - (this._last.get(name) || 0) < ms) return false;
    this._last.set(name, now); return true;
  }
  _duck(amount = 0.45, dur = 0.8) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const p of [this.amb.gain, this.music.gain]) {
      const base = p === this.music.gain ? 0.42 : 1;
      p.cancelScheduledValues(t); p.setTargetAtTime(base * amount, t, 0.04); p.setTargetAtTime(base, t + dur, 0.4);
    }
  }
  _play(name, gain, { vary = 0, bus = this.sfx, gate = 0 } = {}) {
    const rate = vary ? 1 - vary + Math.random() * vary * 2 : 1;
    if (this.log) this.log.push({ t: this.now(), name, rate, gain });
    if (!this._running() || this.muted || !this.buffers[name]) return;
    if (gate && !this._gate(name, gate)) return;
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buffers[name]; src.playbackRate.value = rate; g.gain.value = gain;
    src.connect(g).connect(bus); src.start();
  }
  playUi() { this._play('ui', 0.5, { vary: 0.03, bus: this.ui, gate: 80 }); }
  splash(big = 1) { this._play('splash', Math.min(1, 0.55 * big), { vary: 0.07, gate: 90 }); if (big > 1.15) this._duck(0.56, 0.55); }
  nibble() { this._play('nibble', 0.55, { vary: 0.06, gate: 120 }); }
  // Rare signal: fixed pitch so it is always recognised; ambience and music duck under it.
  atari() { this._play('atari', 0.95); this._duck(0.45, 0.8); }
  awase() { this._play('awase', 0.6, { vary: 0.05, gate: 130 }); }
  snap() { this._play('snap', 0.8); this._duck(0.5, 0.6); }
  koto(rare = false) { this._play(rare ? 'catch_big' : 'catch', rare ? 0.85 : 0.7); this._duck(0.35, rare ? 3.2 : 1.6); }
  /** continuous fishing mix, once per frame: reel loop while reeling, drag loop rises with line tension. */
  update({ reeling = false, tension = 0, night = 0 } = {}) {
    if (this.log) { this.log.push({ t: this.now(), name: "@state", reeling, tension, night }); }
    if (!this._running()) return;
    const c = this.ctx, now = c.currentTime, L = this.loops;
    if (L.wind) L.wind.g.gain.setTargetAtTime(0.07 + night * 0.1, now, 0.8);
    if (L.reel) { L.reel.g.gain.setTargetAtTime(reeling ? 0.42 : 0, now, 0.05); L.reel.src.playbackRate.setTargetAtTime(0.92 + tension * 0.16, now, 0.1); }
    if (L.drag) L.drag.g.gain.setTargetAtTime(Math.max(0, (tension - 0.55) / 0.45) * 0.5, now, 0.08);
  }
}
