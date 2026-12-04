// audio.js — all sound made for this game with Audio Studio MCP (local Stable Audio 3, Stability AI Community License;
// takes, prompts and seeds: knowledge/audio/audio-studio-mcp-racing-sfx-bgm.md). Plain Web Audio, no helper library.
// Mix (Forza Motorsport 6 mixing talk / SF Rush postmortem: gameplay feedback must cut through music and ambience):
//   bgm bus (-16 LUFS masters, played ~-8 dB) < sea < wind/hover < drift < ring/tier < boost/bump < lap/finish.
//   Race BGM ducks under the finish fanfare and fades to the title loop on the result screen.
//   Loops follow the game: hover hum pitch + wind level follow speed; drift sizzle level + pitch follow the spark tier.
const ROOT = new URL('./sound/', import.meta.url).href;
const MASTER = 0.8;
const CUES = {
  ring: { v: 0.5 }, boost: { v: 0.8 }, tier: { v: 0.55 }, bump: { v: 0.9 }, count: { v: 0.55 }, go: { v: 0.6 },
  ui: { v: 0.5 }, lap: { v: 0.55 }, finish: { v: 0.6 },
};
const LOOPS = { hover: 0, wind: 0, drift: 0, sea: 0.12 };
const BGM = { bgm_title: 0.42, bgm_race: 0.36 };
const ALL = [...Object.keys(CUES), ...Object.keys(LOOPS), ...Object.keys(BGM)];

export class GameAudio {
  constructor() {
    this.ctx = null; this.buf = {}; this.ready = false; this.loading = null; this.muted = false;
    this.loops = {}; this.music = null; this.musicName = null; this.want = 'bgm_title'; this._last = new Map();
  }
  _ensureCtx() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : MASTER; this.master.connect(c.destination);
    this.sfxBus = c.createGain(); this.sfxBus.connect(this.master);
    this.bgmBus = c.createGain(); this.bgmBus.connect(this.master);
    return c;
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    try {
      const c = this._ensureCtx(); if (!c) return;
      const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
      await Promise.all(ALL.map(async n => {
        const r = await fetch(ROOT + n + '.' + ext); if (!r.ok) throw new Error(n + ' ' + r.status);
        this.buf[n] = await c.decodeAudioData(await r.arrayBuffer());
      }));
      this.ready = true; this._sync();
    } catch (e) { console.warn('audio load failed', e?.message || e); }
  }
  unlock() {
    const c = this._ensureCtx(); if (!c) return;
    if (c.state !== 'running') c.resume().then(() => this._sync()).catch(() => {});
    this.load(); this._sync();
  }
  _running() { return this.ready && this.ctx && this.ctx.state === 'running'; }
  _sync() {
    if (!this._running()) return;
    for (const [n, v] of Object.entries(LOOPS)) if (!this.loops[n]) this.loops[n] = this._loop(n, v, this.sfxBus);
    if (this.musicName !== this.want) this._switchMusic(this.want);
  }
  _loop(n, v, bus) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = this.buf[n]; src.loop = true; g.gain.value = v; src.connect(g).connect(bus); src.start();
    return { src, g };
  }
  _switchMusic(name, fade = 1.2) {
    const c = this.ctx, t = c.currentTime;
    if (this.music) { const old = this.music; old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + fade); old.src.stop(t + fade + 0.05); }
    this.music = null; this.musicName = name;
    if (!name) return;
    const m = this._loop(name, 0, this.bgmBus); m.g.gain.linearRampToValueAtTime(BGM[name], t + fade); this.music = m;
  }
  /** 'title' | 'race' | 'result' | null */
  scene(s) {
    this.want = s === 'race' ? 'bgm_race' : s ? 'bgm_title' : null;
    if (this._running() && this.musicName !== this.want) this._switchMusic(this.want, s === 'race' ? 0.4 : 1.6);
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  setMuted(m) {
    this.muted = !!m; if (!this.master) return;
    const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(this.muted ? 0 : MASTER, t, 0.03);
    if (!this.muted) this._sync();
  }
  play(name, opts = {}) {
    if (this.muted || !this._running()) return;
    const cue = CUES[name], b = this.buf[name]; if (!cue || !b) return;
    const now = performance.now(); if (now - (this._last.get(name) || 0) < 45) return; this._last.set(name, now);
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain();
    src.buffer = b; src.playbackRate.value = opts.pitch ?? 1; g.gain.value = cue.v * (opts.gain ?? 1);
    src.connect(g).connect(this.sfxBus); src.start();
    if (name === 'finish' || name === 'lap') this._duck(name === 'finish' ? 0.35 : 0.6, b.duration);
  }
  _duck(level, dur) {
    const p = this.bgmBus.gain, t = this.ctx.currentTime;
    p.cancelScheduledValues(t); p.setTargetAtTime(level, t, 0.04); p.setTargetAtTime(1, t + dur * 0.8, 0.4);
  }
  /** continuous mix: speed 0..1, drift tier -1 (none) .. 3 */
  drive(speed01, driftTier, racing) {
    if (!this._running()) return;
    const t = this.ctx.currentTime, L = this.loops, set = (p, v, k = 0.08) => p.setTargetAtTime(v, t, k);
    if (L.hover) { set(L.hover.g.gain, racing ? 0.18 + 0.22 * speed01 : 0.05); set(L.hover.src.playbackRate, 0.85 + 0.4 * speed01); }
    if (L.wind) { set(L.wind.g.gain, racing ? 0.04 + 0.34 * speed01 * speed01 : 0.04); set(L.wind.src.playbackRate, 0.9 + 0.25 * speed01); }
    if (L.drift) { const on = racing && driftTier >= 0; set(L.drift.g.gain, on ? 0.16 + 0.06 * driftTier : 0, 0.04); set(L.drift.src.playbackRate, 0.92 + 0.1 * Math.max(0, driftTier), 0.04); }
  }
}
