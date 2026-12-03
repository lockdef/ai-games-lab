export class InputController {
  constructor(target, onAction) {
    this.keys = new Set();
    this.touch = { active: false, x: 0, y: 0, id: -1, sx: 0, sy: 0, moved: 0, started: 0 };
    this.onAction = onAction;
    window.addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat && (e.code === 'Space' || e.code === 'Enter')) onAction?.();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    target.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.touch.active = true; this.touch.id = e.pointerId;
      this.touch.sx = e.clientX; this.touch.sy = e.clientY;
      this.touch.x = 0; this.touch.y = 0; this.touch.moved = 0;
      this.touch.started = performance.now();
      target.setPointerCapture?.(e.pointerId);
    });
    target.addEventListener('pointermove', e => {
      if (!this.touch.active || e.pointerId !== this.touch.id) return;
      const dx = e.clientX - this.touch.sx, dy = e.clientY - this.touch.sy;
      this.touch.moved = Math.max(this.touch.moved, Math.hypot(dx, dy));
      this.touch.x = Math.max(-1, Math.min(1, dx / 54));
      this.touch.y = Math.max(-1, Math.min(1, -dy / 54));
    });
    const end = e => {
      if (!this.touch.active || e.pointerId !== this.touch.id) return;
      if (this.touch.moved < 10 && performance.now() - this.touch.started < 300) onAction?.();
      this.touch.active = false; this.touch.x = 0; this.touch.y = 0;
    };
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
  }

  read() {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const keyTurn = (right ? 1 : 0) - (left ? 1 : 0);
    const keyThrust = up ? 1 : down ? 0.15 : 0;
    return {
      turn: Math.max(-1, Math.min(1, keyTurn + this.touch.x)),
      thrust: Math.max(0, Math.min(1, keyThrust + Math.max(0, this.touch.y)))
    };
  }
}
