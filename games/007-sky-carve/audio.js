import { WebGameAudio } from './lumina-sfx/audio-helper.js';

// Sound plan (knowledge/audio/game-sfx-mix-and-web-audio.md), all from lumina-sfx (Audio Studio MCP was not connected,
// so there is no music track: the beds are the sea and the wind, which also carry the sense of speed):
//  - wind loop volume + pitch follow speed (perceived speed is a presentation budget — gamedesign.gg racing design)
//  - drift = electrical arc loop whose pitch climbs with the spark tier; each tier-up gets a crisp crystal tick
//    (MK: the colour change is the reward signal, so it gets its own sound too)
//  - ring chime rises in pitch with the combo; boost = compact ignition snap, louder per tier
//  - headroom: sea bed < wind < arc < ring < boost < lap / finish. M toggles mute.
const ASSET_ROOT = new URL('./lumina-sfx/', import.meta.url).href;
const MASTER = 0.6;
const CUES = {
  ring: { id: 'coin-pickup-chime', volume: 0.55, pitchJitter: 0 },
  boost: { id: 'arcade-missile-compact-ignition-snap', volume: 0.7, pitchJitter: 0.03 },
  tier: { id: 'crystal-pickup-tick', volume: 0.6, pitchJitter: 0 },
  bump: { id: 'armor-plate-dropped-on-a-padded-mat', volume: 0.7, pitchJitter: 0.06 },
  count: { id: 'countdown-beeps', volume: 0.6, pitchJitter: 0, paths: ['audio/countdown-beeps-01.wav'] },
  lap: { id: 'quest-accepted-chime', volume: 0.7, pitchJitter: 0 },
  finish: { id: 'rune-puzzle-solved', volume: 0.9, pitchJitter: 0 },
  ui: { id: 'settings-tab-walnut-detent', volume: 0.5, pitchJitter: 0.04 },
};
const LOOPS = {
  sea: { id: 'ocean-shore-break-loop', volume: 0.16, paths: ['audio/ocean-shore-break-loop-01.wav'] },
  wind: { id: 'crosswind-at-a-bridge-flagstaff-sustained-current-loop', volume: 0, paths: ['audio/crosswind-at-a-bridge-flagstaff-sustained-current-loop-01.wav'] },
  arc: { id: 'electrical-arc-loop', volume: 0, paths: ['audio/electrical-arc-loop-01.wav'] },
};

export class GameAudio {
  constructor() {
    this.bank = new WebGameAudio({ assetRoot: ASSET_ROOT, masterVolume: MASTER, pitchJitter: 0.04 });
    this.ready = false; this.loading = null; this.muted = false; this.loops = {}; this._last = new Map();
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    try {
      this.bank.ensureContext();
      const pools = new Map();
      for (const c of Object.values(CUES)) pools.set(c.id, c.paths);
      for (const l of Object.values(LOOPS)) pools.set(l.id, l.paths);
      await Promise.all([...pools].map(([id, paths]) => paths ? this.bank.registerPool(id, paths) : this.bank.registerPool(id)));
      this.ready = true; this._ensureLoops();
    } catch (e) { console.warn('audio load failed', e?.message || e); }
  }
  unlock() {
    try { const r = this.bank.unlock(); this.load(); Promise.resolve(r).then(() => this._ensureLoops()).catch(() => {}); } catch { /* stay silent */ }
  }
  _ensureLoops() {
    if (!this.ready || this.bank.state !== 'running') return;
    for (const [k, l] of Object.entries(LOOPS)) if (!this.loops[k] || !this.loops[k].isPlaying) this.loops[k] = this.bank.playLoop(l.id, { volume: l.volume, pitchJitter: 0 });
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  setMuted(m) { this.muted = !!m; try { this.bank.setMasterVolume(this.muted ? 0 : MASTER, 0.05); } catch {} if (!this.muted) this._ensureLoops(); }
  play(name, opts = {}) {
    if (this.muted || !this.ready) return;
    const c = CUES[name]; if (!c) return;
    const now = performance.now(); if (now - (this._last.get(name) || 0) < 45) return; this._last.set(name, now);
    try { this.bank.play(c.id, { volume: c.volume * (opts.gain ?? 1), pitchJitter: c.pitchJitter, pitch: opts.pitch }); } catch {}
  }
  /** continuous mix: speed 0..1, drift tier -1 (none) .. 3 */
  drive(speed01, driftTier, racing) {
    if (!this.ready) return;
    const w = this.loops.wind, a = this.loops.arc;
    try {
      if (w?.isPlaying) { w.setVolume(racing ? 0.08 + 0.42 * speed01 : 0.05, 0.12); w.setPitch(0.8 + 0.5 * speed01, 0.12); }
      if (a?.isPlaying) { a.setVolume(driftTier >= 0 && racing ? 0.12 + 0.06 * driftTier : 0, 0.05); a.setPitch(0.9 + 0.18 * Math.max(0, driftTier), 0.05); }
    } catch {}
  }
}
