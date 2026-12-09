// fx.js — pooled deterministic transients: placement dust, camera punch, hitstop, DOM tally popups.
import PALETTE from './palette.js';

function xorshift(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export class CityFX {
  constructor(THREE, scene) {
    this.THREE = THREE; this.scene = scene;
    this.rand = xorshift(1); this.clock = 0;
    this.shake = 0; this.shakeVertical = 0; this.hitstop = 0; this.popups = [];
    this.dustCount = 110;
    const geo = new THREE.IcosahedronGeometry(0.075, 0);
    const mat = new THREE.MeshBasicMaterial({ color: PALETTE.smoke, transparent: true, opacity: 0.48, depthWrite: false });
    this.dustMesh = new THREE.InstancedMesh(geo, mat, this.dustCount);
    this.dustMesh.frustumCulled = false; this.dustMesh.castShadow = false; this.dustMesh.receiveShadow = false;
    scene.add(this.dustMesh);
    this.dust = Array.from({ length: this.dustCount }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1, born: -1 }));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.clearTransients();
  }
  reset(seed) { this.rand = xorshift(seed * 92821 + 19); this.clearTransients(); }
  spawnDust(x, y, z, big = false) {
    const it = this.dust.find((p) => p.life <= 0); if (!it) return;
    const r = this.rand;
    it.max = it.life = big ? 0.72 : 0.48;
    it.p.set(x + (r() - 0.5) * 0.45, y + 0.06 + r() * 0.1, z + (r() - 0.5) * 0.45);
    it.v.set((r() - 0.5) * 0.4, 0.22 + r() * 0.28, (r() - 0.5) * 0.4);
    it.s = big ? 1.7 : 1; it.born = this.clock;
  }
  spawnPlacement(x, y, z, big = false) {
    for (let i = 0; i < (big ? 11 : 6); i++) this.spawnDust(x, y, z, i === 0 || big);
    this.punch(big ? 0.08 : 0.045, big ? 0.06 : 0.025, 0);
  }
  punch(shake = 0.06, vertical = 0.04, hitstop = 0) {
    this.shake = Math.max(this.shake, shake);
    this.shakeVertical = Math.max(this.shakeVertical, vertical);
    this.hitstop = Math.max(this.hitstop, hitstop);
  }
  cityMoment() { this.punch(0.075, 0.11, 0.15); }
  bankruptcy() { this.punch(0.18, 0.12, 0.08); }
  popup(container, text, x01, y01, cls = '') {
    const el = document.createElement('div');
    el.className = 'floatPop ' + cls; el.textContent = text;
    el.style.left = (x01 * 100).toFixed(2) + '%'; el.style.top = (y01 * 100).toFixed(2) + '%';
    container.appendChild(el);
    this.popups.push({ el, life: 0.95, max: 0.95, born: this.clock });
  }
  clearPopups() { for (const p of this.popups) p.el.remove(); this.popups.length = 0; }
  clearTransients() {
    for (const p of this.dust) p.life = 0;
    for (let i = 0; i < this.dustCount; i++) this.dustMesh.setMatrixAt(i, this._zero);
    this.dustMesh.instanceMatrix.needsUpdate = true;
    this.shake = 0; this.shakeVertical = 0; this.hitstop = 0;
    this.clearPopups();
  }
  fastForwardTransients(dt) {
    let left = Math.max(0, dt);
    while (left > 0) { const d = Math.min(0.08, left); this.update(d); left -= d; }
    this.update(0);
  }
  update(dt) {
    this.clock += Math.max(0, dt);
    this.hitstop = Math.max(0, this.hitstop - dt);
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.shakeVertical = Math.max(0, this.shakeVertical - dt * 2.35);
    for (let i = 0; i < this.dustCount; i++) {
      const p = this.dust[i];
      if (p.life > 0) {
        p.life -= dt; p.v.y -= 0.45 * dt; p.p.addScaledVector(p.v, dt);
        const u = Math.max(0, p.life / p.max), sc = p.s * (0.35 + (1 - u) * 1.25) * Math.max(0.05, u);
        this._q.setFromEuler(new this.THREE.Euler(p.life, p.life * 1.7, 0));
        this._m.compose(p.p, this._q, new this.THREE.Vector3(sc, sc, sc));
        this.dustMesh.setMatrixAt(i, this._m);
      } else this.dustMesh.setMatrixAt(i, this._zero);
    }
    this.dustMesh.instanceMatrix.needsUpdate = true;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]; p.life -= dt;
      const u = Math.max(0, p.life / p.max);
      p.el.style.opacity = String(Math.min(1, u * 2));
      p.el.style.transform = `translate(-50%, ${(-20 * (1 - u)).toFixed(1)}px)`;
      if (p.life <= 0) { p.el.remove(); this.popups.splice(i, 1); }
    }
  }
  staleCount(t) {
    let n = 0;
    for (const p of this.popups) if (p.born < t) n++;
    for (const p of this.dust) if (p.life > 0 && p.born < t) n++;
    return n;
  }
  transientCount() {
    let n = this.popups.length;
    for (const p of this.dust) if (p.life > 0) n++;
    if (this.shake > 0.012 || this.shakeVertical > 0.012) n++;
    return n;
  }
}
