export class InputController {
  constructor() {
    this.keys = new Set();
    this.startCallbacks = [];
    this.muteCallbacks = [];
    this.stick = { active: false, id: -1, ox: 0, oy: 0, x: 0, y: 0, moved: false, time: 0 };
    window.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) this.fireStart();
      if (!e.repeat && e.code === 'KeyM') this.fireMute();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    this.bindTouch();
  }
  onStart(fn) { this.startCallbacks.push(fn); }
  onMute(fn) { this.muteCallbacks.push(fn); }
  fireStart() { for (const fn of this.startCallbacks) fn(); }
  fireMute() { for (const fn of this.muteCallbacks) fn(); }
  bindTouch() {
    const base = document.getElementById('stickBase');
    const knob = document.getElementById('stickKnob');
    const show = (x, y) => {
      if (!base) return;
      base.style.left = `${x - 58}px`; base.style.top = `${y - 58}px`; base.classList.add('active');
    };
    window.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        if (t.clientX < window.innerWidth * 0.55 && !this.stick.active) {
          this.stick = { active: true, id: t.identifier, ox: t.clientX, oy: t.clientY, x: 0, y: 0, moved: false, time: performance.now() };
          show(t.clientX, t.clientY);
        }
      }
    }, { passive: true });
    window.addEventListener('touchmove', e => {
      if (!this.stick.active) return;
      for (const t of e.changedTouches) if (t.identifier === this.stick.id) {
        const dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
        const len = Math.hypot(dx, dy), max = 48;
        const s = len > max ? max / len : 1;
        this.stick.x = dx * s / max; this.stick.y = dy * s / max;
        if (len > 9) this.stick.moved = true;
        if (knob) knob.style.transform = `translate(${dx * s}px,${dy * s}px)`;
        e.preventDefault();
      }
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) if (this.stick.active && t.identifier === this.stick.id) {
        if (!this.stick.moved && performance.now() - this.stick.time < 420) this.fireStart();
        this.stick.active = false; this.stick.x = this.stick.y = 0;
        if (base) base.classList.remove('active');
        if (knob) knob.style.transform = 'translate(0,0)';
      }
    };
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
  }
  sample() {
    let x = 0, z = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z += 1;
    if (this.stick.active) { x += this.stick.x; z += this.stick.y; }
    const l = Math.hypot(x, z);
    return l > 1 ? { x: x / l, z: z / l } : { x, z };
  }
}
