export class DepotAudio {
  constructor() { this.ctx = null; this.master = null; }
  ensure() {
    if (this.ctx) return true;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.13;
      this.master.connect(this.ctx.destination);
      return true;
    } catch { return false; }
  }
  unlock() { if (this.ensure() && this.ctx.state === 'suspended') this.ctx.resume(); }
  tone(freq, dur = 0.08, type = 'square', gain = 0.5, slide = 0) {
    if (!this.ensure() || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  }
  noise(dur = 0.12, gain = 0.32) {
    if (!this.ensure() || this.ctx.state !== 'running') return;
    const sr = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, sr * dur, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    src.buffer = buf; f.type = 'bandpass'; f.frequency.value = 700; g.gain.value = gain;
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
  pickup() { this.tone(720, 0.07, 'square', 0.42, 220); }
  deliver() { this.tone(520, 0.08, 'triangle', 0.45, 180); setTimeout(() => this.tone(780, 0.07, 'triangle', 0.34), 55); }
  line() { [440, 620, 880].forEach((f, i) => setTimeout(() => this.tone(f, 0.13, 'triangle', 0.42), i * 80)); }
  hit() { this.noise(0.15, 0.42); this.tone(120, 0.14, 'sawtooth', 0.28, -55); }
  start() { this.tone(340, 0.08, 'square', 0.32, 120); }
  win() { [520, 660, 780, 1040].forEach((f, i) => setTimeout(() => this.tone(f, 0.16, 'triangle', 0.40), i * 95)); }
  lose() { [320, 240, 170].forEach((f, i) => setTimeout(() => this.tone(f, 0.18, 'sawtooth', 0.25), i * 120)); }
}
