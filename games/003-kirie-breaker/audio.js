export class PaperAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.muted = false;
  }

  ensure() {
    if (!this.ctx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.34;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.34;
  }

  noiseBurst({ duration = 0.055, frequency = 1800, gain = 0.18, pitch = 1, type = 'bandpass' }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      data[i] = (Math.random() * 2 - 1) * (1 - t) * (1 - t);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency * pitch;
    filter.Q.value = 5.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    src.connect(filter).connect(g).connect(this.master);
    src.start();
  }

  tone({ frequency = 440, duration = 0.12, gain = 0.12, pitch = 1, type = 'sine', harmonic = true }) {
    const ctx = this.ensure();
    if (!ctx || this.muted) return;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency * pitch, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, frequency * pitch * 0.82), ctx.currentTime + duration);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(g).connect(this.master);
    osc.start();
    osc.stop(ctx.currentTime + duration + 0.02);
    if (harmonic) {
      const h = ctx.createOscillator();
      const hg = ctx.createGain();
      h.type = 'sine';
      h.frequency.value = frequency * pitch * 2.01;
      hg.gain.setValueAtTime(gain * 0.22, ctx.currentTime);
      hg.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration * 0.75);
      h.connect(hg).connect(this.master);
      h.start();
      h.stop(ctx.currentTime + duration);
    }
  }

  sfx(name, pitch = 1) {
    if (this.muted) return;
    switch (name) {
      case 'hit':
        this.noiseBurst({ duration: 0.052, frequency: 2400, gain: 0.16, pitch });
        this.tone({ frequency: 620, duration: 0.095, gain: 0.07, pitch, type: 'triangle' });
        break;
      case 'paddle':
        this.noiseBurst({ duration: 0.035, frequency: 1100, gain: 0.12, pitch });
        this.tone({ frequency: 260, duration: 0.06, gain: 0.09, pitch, type: 'square', harmonic: false });
        break;
      case 'wall':
        this.noiseBurst({ duration: 0.032, frequency: 1500, gain: 0.075, pitch });
        break;
      case 'launch':
        this.noiseBurst({ duration: 0.045, frequency: 1900, gain: 0.1, pitch });
        this.tone({ frequency: 520, duration: 0.13, gain: 0.055, pitch, type: 'sine' });
        break;
      case 'hurt':
        this.noiseBurst({ duration: 0.09, frequency: 700, gain: 0.2, pitch: 0.82, type: 'lowpass' });
        this.tone({ frequency: 170, duration: 0.18, gain: 0.1, pitch: 0.9, type: 'triangle', harmonic: false });
        break;
      case 'clear':
        [0, 0.08, 0.16, 0.25].forEach((delay, i) => {
          window.setTimeout(() => this.tone({ frequency: [523, 659, 784, 1046][i], duration: 0.24, gain: 0.065, pitch, type: 'sine' }), delay * 1000);
        });
        break;
      case 'lose':
        this.tone({ frequency: 220, duration: 0.36, gain: 0.08, pitch: 0.75, type: 'sine', harmonic: true });
        break;
      case 'ui':
        this.noiseBurst({ duration: 0.025, frequency: 2300, gain: 0.055, pitch });
        break;
      default:
        this.noiseBurst({ duration: 0.04, frequency: 1400, gain: 0.08, pitch });
    }
  }
}
