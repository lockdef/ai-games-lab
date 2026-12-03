export class GameAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('lantern-drift-muted') === '1';
  }

  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem('lantern-drift-muted', this.muted ? '1' : '0');
    return this.muted;
  }

  envelope(freqs, duration, type = 'sine', gain = 0.08, when = 0) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime + when;
    for (const [i, f] of freqs.entries()) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain / (i + 1), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t); osc.stop(t + duration + 0.03);
    }
  }

  noise(duration, filterFreq, gain = 0.08) {
    if (this.muted || !this.ctx) return;
    const t = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * duration);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass'; filter.frequency.value = filterFreq;
    const g = this.ctx.createGain(); g.gain.value = gain;
    src.connect(filter).connect(g).connect(this.ctx.destination);
    src.start(t);
  }

  pickup() {
    this.envelope([760, 1140], 0.12, 'sine', 0.055);
    this.envelope([360], 0.08, 'triangle', 0.025, 0.025);
  }

  bell(count = 1) {
    for (let i = 0; i < Math.min(3, count); i++) this.envelope([880, 1320, 1760], 0.85, 'sine', 0.055, i * 0.14);
  }

  thunk() {
    this.noise(0.09, 320, 0.11);
    this.envelope([92, 61], 0.13, 'triangle', 0.08);
  }
}
