import { WebGameAudio } from './lumina-sfx/audio-helper.js';

// Sound plan (knowledge/audio/game-sfx-mix-and-web-audio.md), all from lumina-sfx:
//  - one AudioContext, resume() synchronously inside the first gesture, decode once.
//  - frequent cues (shots, chip hits) are quiet with 3 variants + pitch jitter; rare signs (JUST, EX, win) fixed and loud.
//  - headroom: birds bed < own shots < hits < enemy telegraph/shot < JUST / EX / result.
//  - the enemy telegraph has its own crisp "snap" so the JUST timing can be played by ear too (Sakurai: 予兆).
//  - the bed ducks under the big moments (fast dip, slow return). M toggles mute.
const ASSET_ROOT = new URL('./lumina-sfx/', import.meta.url).href;
const MASTER = 0.6;
const CUES = {
  shoot: { id: 'arcade-sidearm-pop', volume: 0.34, pitchJitter: 0.07 },
  ehit: { id: 'armor-chip-confirms-contact', volume: 0.32, pitchJitter: 0.08 },
  kill: { id: 'arcade-kill-confirm-ratchet-double-click', volume: 0.7, pitchJitter: 0.03 },
  tele: { id: 'optical-pulse-snap', volume: 0.42, pitchJitter: 0.02 },
  eshot: { id: 'ion-blaster-shot', volume: 0.5, pitchJitter: 0.05 },
  guardHit: { id: 'metal-ricochet', volume: 0.55, pitchJitter: 0.05 },
  just: { id: 'energy-shield-block', volume: 0.9, pitchJitter: 0 },
  hurt: { id: 'bright-energy-impact-on-armor', volume: 0.75, pitchJitter: 0.03 },
  reload: { id: 'reload-mag-rack', volume: 0.5, pitchJitter: 0.02 },
  dash: { id: 'brick-rubble-braking-skid-to-a-stop', volume: 0.38, pitchJitter: 0.05 },
  burst: { id: 'grenade-explosion', volume: 0.85, pitchJitter: 0.02 },
  guard: { id: 'ceramic-shield-frame-connects', volume: 0.8, pitchJitter: 0 },
  strikeStart: { id: 'arcade-missile-long-bright-thrust-departure', volume: 0.6, pitchJitter: 0 },
  strike: { id: 'flash-charge-explosion-empty-corridor', volume: 0.9, pitchJitter: 0 },
  ex: { id: 'assist-credited-with-a-soft-catch', volume: 0.8, pitchJitter: 0 },
  ui: { id: 'blueprint-pin-pushed-home', volume: 0.5, pitchJitter: 0.03 },
  wave: { id: 'quest-accepted-chime', volume: 0.65, pitchJitter: 0 },
  clear: { id: 'quest-completed-chime', volume: 0.7, pitchJitter: 0 },
  boss: { id: 'ceiling-detector-alert-isolated-pulse', volume: 0.6, pitchJitter: 0 },
  win: { id: 'rune-puzzle-solved', volume: 0.95, pitchJitter: 0 },
  lose: { id: 'mana-depleted-note', volume: 0.6, pitchJitter: 0 },
};
const BED = { id: 'swallows-above-a-farmyard-loop', volume: 0.14, paths: ['audio/swallows-above-a-farmyard-loop-01.opus'] }; // bright daytime birds over the academy city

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
