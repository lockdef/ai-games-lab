// Silent audio stub. The sound files (lumina-sfx) were removed when the repo went public,
// so every method is a no-op and nothing is fetched. Same API as before.
export class DepotAudio {
  constructor() { this.ready = true; this.muted = false; this._muteListeners = []; }
  onMute(fn) { this._muteListeners.push(fn); }
  load() { return Promise.resolve(); }
  unlock() {}
  setMuted(muted) { this.muted = !!muted; for (const fn of this._muteListeners) fn(this.muted); }
  toggleMute() { this.setMuted(!this.muted); }
  pickup() {} deliver() {} line() {} hit() {} start() {} win() {} lose() {} warn() {}
  update() {}
}
