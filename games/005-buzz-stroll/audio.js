import { WebGameAudio } from './lumina-sfx/audio-helper.js';

// Sound plan (knowledge/audio/game-sfx-mix-and-web-audio.md):
//  - one AudioContext, resume() synchronously inside the first gesture, decode once.
//  - frequent cues (pickup, step) get 3 variants + small pitch jitter; rare signs fixed.
//  - headroom: ambience quietest < steps < pickups < post/hit < warnings < result.
//  - v2: Talos-II outpost set — crystal tick pickups, beacon-connect uplink post, beam-cutter stomp, wind bed.
//  - the bed ducks under the big moments (fast dip, slow return). M toggles mute.
const ASSET_ROOT = new URL('./lumina-sfx/', import.meta.url).href;
const MASTER = 0.6;
const CUES = {
  pickup: { id: 'crystal-pickup-tick', volume: 0.55, pitchJitter: 0.05 },
  step: { id: 'grass-footstep', volume: 0.16, pitchJitter: 0.08 },
  jump: { id: 'grass-footstep', volume: 0.34, pitchJitter: 0.04 },
  djump: { id: 'hologram-scan-ping', volume: 0.4, pitchJitter: 0.05 },
  land: { id: 'brick-rubble-short-hop-landing', volume: 0.36, pitchJitter: 0.05 },
  shutter: { id: 'camera-shutter-button-press', volume: 0.8, pitchJitter: 0 },
  post: { id: 'low-orbit-recovery-beacon-connects', volume: 0.72, pitchJitter: 0.02 },
  combo: { id: 'quest-completed-chime', volume: 0.7, pitchJitter: 0 },
  stomp: { id: 'beam-cutter-strike', volume: 0.85, pitchJitter: 0.03 },
  hit: { id: 'arcade-cracker-pop', volume: 0.8, pitchJitter: 0.04 },
  lose: { id: 'mana-depleted-note', volume: 0.55, pitchJitter: 0 },
  warn: { id: 'ceiling-detector-alert-isolated-pulse', volume: 0.6, pitchJitter: 0 },
  start: { id: 'quest-accepted-chime', volume: 0.7, pitchJitter: 0 },
  end: { id: 'timer-complete-chime', volume: 0.85, pitchJitter: 0 },
  win: { id: 'rune-puzzle-solved', volume: 0.95, pitchJitter: 0 },
};
const BED = { id: 'alpine-treeline-by-day-loop', volume: 0.16, paths: ['audio/alpine-treeline-by-day-loop-01.opus'] }; // open-air wind for the frontier outpost

export class GameAudio {
  constructor() {
    this.bank = new WebGameAudio({ assetRoot: ASSET_ROOT, masterVolume: MASTER, pitchJitter: 0.05 });
    this.ready = false; this.loading = null; this.muted = false; this.bed = null; this._duckT = 0; this._last = new Map();
  }
  load() { return (this.loading ??= this._load()); }
  async _load() {
    try {
      this.bank.ensureContext();
      const ids = [...new Set(Object.values(CUES).map(c => c.id))];
      await Promise.all([...ids.map(id => this.bank.registerPool(id)), this.bank.registerPool(BED.id, BED.paths)]);
      this.ready = true;
      this._ensureBed();
    } catch (e) { console.warn('audio load failed', e?.message || e); }
  }
  unlock() {
    try {
      const r = this.bank.unlock();
      this.load();
      Promise.resolve(r).then(() => this._ensureBed()).catch(() => {});
    } catch { /* autoplay blocked: stay silent */ }
  }
  _ensureBed() {
    if (!this.ready || this.muted || this.bank.state !== 'running') return;
    if (!this.bed || !this.bed.isPlaying) this.bed = this.bank.playLoop(BED.id, { volume: BED.volume, pitchJitter: 0 });
  }
  toggleMute() { this.setMuted(!this.muted); return this.muted; }
  setMuted(m) {
    this.muted = !!m;
    try { this.bank.setMasterVolume(this.muted ? 0 : MASTER, 0.05); } catch {}
    if (!this.muted) this._ensureBed();
  }
  play(name, opts = {}) {
    if (this.muted || !this.ready) return;
    const c = CUES[name]; if (!c) return;
    const now = performance.now(), last = this._last.get(name) || 0;
    if (now - last < 45) return; // same event inside 40–60 ms plays once (GameDesignerX)
    this._last.set(name, now);
    try { this.bank.play(c.id, { volume: c.volume * (opts.gain ?? 1), pitchJitter: c.pitchJitter, pitch: opts.pitch }); } catch {}
  }
  duck(sec) {
    if (!this.bed || !this.bed.isPlaying) return;
    this.bed.setVolume(BED.volume * 0.3, 0.05);
    clearTimeout(this._duckT);
    this._duckT = setTimeout(() => { if (this.bed && !this.muted) this.bed.setVolume(BED.volume, 0.35); }, sec * 1000);
  }
}
