import { WebGameAudio } from './lumina-sfx/audio-helper.js';

// One AudioContext for the page (MDN / W3C: contexts are expensive; reuse one).
// WAV/Opus files are fetched and decoded once in load(); play() makes a fresh
// BufferSource each time (a source can be started only once).
const ASSET_ROOT = new URL('./lumina-sfx/', import.meta.url).href;
const MASTER = 0.55;

// Headroom budget (GameDesignerX): ambience quietest, movement/UI quiet,
// pickups mid, hits/warnings louder, line-restored and win/lose loudest.
// Frequent cues get small pitch jitter (~±0.05, JSAM / Uppsala GAME).
// Rare recognizable cues (start, line, warn, win, lose) stay unjittered.
const CUES = {
  pickup: { id: 'magnetic-rail-ping', volume: 0.62, pitchJitter: 0.05 },
  deliver: { id: 'workshop-panel-part-seated', volume: 0.7, pitchJitter: 0.04 },
  line: { id: 'power-core-spool-up', volume: 0.92, pitchJitter: 0 },
  hit: { id: 'service-truck-bumper-hits-steel-bollard', volume: 0.88, pitchJitter: 0.04 },
  scatter: { id: 'socket-tool-on-bench-drop-and-settle', volume: 0.4, pitchJitter: 0.06 },
  start: { id: 'small-vent-motor-startup', volume: 0.58, pitchJitter: 0 },
  win: { id: 'capacitor-charge-up', volume: 1, pitchJitter: 0 },
  lose: { id: 'hardware-mains-relay-power-off', volume: 0.9, pitchJitter: 0 },
  warn: { id: 'relay-panel-brownout-warning', volume: 0.82, pitchJitter: 0 }
};
const LOOPS = {
  bed: { id: 'environmental-scrubber-bed-loop', volume: 0.15, paths: ['audio/environmental-scrubber-bed-loop-01.opus'] },
  motor: { id: 'mobile-crane-hydraulic-tension-hold-loop', volume: 0.2, paths: ['audio/mobile-crane-hydraulic-tension-hold-loop-01.opus'] }
};
const MOTOR_RPM = { minRpm: 0, maxRpm: 4.5, minPitch: 0.92, maxPitch: 1.12, minGain: 0.35, maxGain: 1 };
const DUCK = 0.3;

export class DepotAudio {
  constructor() {
    this.bank = new WebGameAudio({ assetRoot: ASSET_ROOT, masterVolume: MASTER, pitchJitter: 0.05 });
    this.ready = false;
    this.loading = null;
    this.muted = false;
    this.bed = null;
    this.motor = null;
    this._warned30 = false;
    this._warned10 = false;
    this._duckTimer = 0;
    this._muteListeners = [];
  }

  onMute(fn) { this._muteListeners.push(fn); }

  load() {
    if (!this.loading) this.loading = this._load();
    return this.loading;
  }

  async _load() {
    try {
      this.bank.ensureContext();
      await Promise.all([
        ...Object.values(CUES).map((c) => this.bank.registerPool(c.id)),
        ...Object.values(LOOPS).map((c) => this.bank.registerPool(c.id, c.paths))
      ]);
      this.ready = true;
    } catch (err) {
      console.warn('Depot audio failed to load:', err && err.message ? err.message : err);
      this.ready = false;
    }
  }

  // Call from the first SPACE/ENTER/tap. resume() is kicked off synchronously
  // on the gesture (MDN autoplay policy / Abid Ali: don't await the network first).
  unlock() {
    try {
      const resumed = this.bank.unlock();
      if (!this.ready) this.load();
      Promise.resolve(resumed).then(() => {
        if (this.ready && !this.muted) this._ensureBeds();
      }).catch(() => {});
    } catch {
      // Headless / autoplay-blocked environments stay silent.
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    try { this.bank.setMasterVolume(this.muted ? 0 : MASTER, 0.05); } catch {}
    if (!this.muted && this.ready) this._ensureBeds();
    for (const fn of this._muteListeners) fn(this.muted);
  }

  toggleMute() { this.setMuted(!this.muted); }

  _ensureBeds() {
    if (!this.ready || this.muted) return;
    if (this.bank.state !== 'running') return;
    if (!this.bed || !this.bed.isPlaying) {
      this.bed = this.bank.playLoop(LOOPS.bed.id, { volume: LOOPS.bed.volume, pitchJitter: 0 });
    }
    if (!this.motor || !this.motor.isPlaying) {
      this.motor = this.bank.playLoop(LOOPS.motor.id, {
        volume: 0, pitchJitter: 0, rpmConfig: MOTOR_RPM, rpm: 0
      });
    }
  }

  _play(name) {
    if (this.muted || !this.ready) return;
    const cue = CUES[name];
    if (!cue || !this.bank.hasPool(cue.id)) return;
    try {
      this.bank.play(cue.id, { volume: cue.volume, pitchJitter: cue.pitchJitter });
    } catch {}
  }

  // Scheduled duck on the bed only (UI/warnings stay up). Fast dip, slow return
  // (kadcom scheduled ducking; setTarget-style ramps via the helper).
  _duck(seconds) {
    if (!this.bed || !this.bed.isPlaying) return;
    this.bed.setVolume(LOOPS.bed.volume * DUCK, 0.05);
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this._duckTimer = setTimeout(() => {
      this._duckTimer = 0;
      if (this.bed && this.bed.isPlaying && !this.muted) this.bed.setVolume(LOOPS.bed.volume, 0.35);
    }, seconds * 1000);
  }

  pickup() { this._play('pickup'); }
  deliver() { this._play('deliver'); }
  line() { this._duck(0.95); this._play('line'); }
  hit(dropped = 0) {
    this._play('hit');
    if (dropped) this._play('scatter');
  }
  start() {
    this._warned30 = false;
    this._warned10 = false;
    this._ensureBeds();
    this._play('start');
  }
  win() { this._duck(1.5); this._play('win'); this._fadeMotor(); }
  lose() { this._duck(1.4); this._play('lose'); this._fadeMotor(); }
  warn() { this._play('warn'); }

  // Per-frame: no allocations. Motor pitch/gain follow speed via existing handles.
  update(state) {
    if (!this.ready || this.muted) return;
    if (state.mode === 'playing') {
      if (!this._warned30 && state.timeLeft <= 30) { this._warned30 = true; this.warn(); }
      else if (!this._warned10 && state.timeLeft <= 10) { this._warned10 = true; this.warn(); }
    }
    if (this.motor && this.motor.isPlaying) {
      const moving = state.mode === 'playing' && state.robot.stun <= 0;
      const spd = moving ? Math.hypot(state.robot.moveX, state.robot.moveZ) : 0;
      this.motor.setRpm(spd, 0.08);
      this.motor.setVolume(spd > 0.15 ? LOOPS.motor.volume : 0, 0.12);
    }
  }

  _fadeMotor() {
    if (this.motor && this.motor.isPlaying) this.motor.setVolume(0, 0.25);
  }
}
