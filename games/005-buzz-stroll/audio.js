// Silent audio stub. The sound files (lumina-sfx) were removed when the repo went public,
// so every method is a no-op and nothing is fetched. Same API as before: load/unlock/play/duck/toggleMute/setMuted.
export class GameAudio {
  constructor() { this.ready = true; this.muted = false; }
  load() { return Promise.resolve(); }
  unlock() {}
  toggleMute() { this.muted = !this.muted; return this.muted; }
  setMuted(m) { this.muted = !!m; }
  play() {}
  duck() {}
}
