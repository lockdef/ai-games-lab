export class Input {
  constructor(element, screenToLogical) {
    this.element = element;
    this.screenToLogical = screenToLogical;
    this.keys = new Set();
    this.launchQueued = false;
    this.dragging = false;
    this.targetX = undefined;

    window.addEventListener('keydown', e => {
      if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space'].includes(e.code)) e.preventDefault();
      if (e.code === 'Space' && !e.repeat) this.launchQueued = true;
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.dragging = false;
    });

    element.addEventListener('pointerdown', e => {
      if (e.button !== undefined && e.button !== 0) return;
      this.dragging = true;
      this.launchQueued = true;
      element.setPointerCapture?.(e.pointerId);
      this.setTarget(e);
    });
    element.addEventListener('pointermove', e => {
      if (this.dragging) this.setTarget(e);
    });
    const end = e => {
      this.dragging = false;
      element.releasePointerCapture?.(e.pointerId);
    };
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
  }

  setTarget(e) {
    const p = this.screenToLogical(e.clientX, e.clientY);
    if (Number.isFinite(p.x)) this.targetX = p.x;
  }

  snapshot() {
    const left = this.keys.has('ArrowLeft') || this.keys.has('KeyA');
    const right = this.keys.has('ArrowRight') || this.keys.has('KeyD');
    const move = (right ? 1 : 0) - (left ? 1 : 0);
    if (move !== 0) this.targetX = undefined;
    const out = {
      move,
      targetX: move === 0 && this.dragging ? this.targetX : undefined,
      launch: this.launchQueued
    };
    this.launchQueued = false;
    return out;
  }

  queueLaunch() {
    this.launchQueued = true;
  }
}
