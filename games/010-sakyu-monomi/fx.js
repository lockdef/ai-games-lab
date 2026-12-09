// fx.js — pooled, deterministic visual transients. Record-mode cuts can clear or fast-forward every effect.
import PALETTE from './palette.js';

function xorshift(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export class DuneFX {
  constructor(THREE, scene) {
    this.THREE = THREE; this.scene = scene;
    this.rand = xorshift(1); this.heightAt = () => 0;
    this.shake = 0; this.shakeVertical = 0; this.hitstop = 0;
    this.popups = []; this.clock = 0;

    // 飛砂 as pale streaks oriented along their velocity (Opus r1 S3): 0.055 tumbling tetrahedra in sand colour on sand
    // were 1-2 px and invisible. Still one instanced draw call.
    const sprayGeo = new THREE.BoxGeometry(0.05, 0.05, 0.55);
    const sprayMat = new THREE.MeshBasicMaterial({ color: PALETTE.paper, transparent: true, opacity: 0.7, depthWrite: false });
    this._fwd = new THREE.Vector3(0, 0, 1); this._dir = new THREE.Vector3(); this._sc = new THREE.Vector3();
    this.sprayCount = 220;
    this.sprayMesh = new THREE.InstancedMesh(sprayGeo, sprayMat, this.sprayCount);
    this.sprayMesh.frustumCulled = false; this.sprayMesh.castShadow = false; this.sprayMesh.receiveShadow = false;
    scene.add(this.sprayMesh);
    this.spray = Array.from({ length: this.sprayCount }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }));

    const puffGeo = new THREE.IcosahedronGeometry(0.12, 0);
    const puffMat = new THREE.MeshBasicMaterial({ color: PALETTE.sandMid, transparent: true, opacity: 0.42, depthWrite: false });
    this.puffCount = 90;
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, this.puffCount);
    this.puffMesh.frustumCulled = false; this.puffMesh.castShadow = false; this.puffMesh.receiveShadow = false;
    scene.add(this.puffMesh);
    this.puffs = Array.from({ length: this.puffCount }, () => ({ life: 0, max: 1, p: new THREE.Vector3(), v: new THREE.Vector3(), s: 1 }));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._zero = new THREE.Matrix4().makeScale(0, 0, 0);
    this.clearTransients();
  }
  reset(seed) { this.rand = xorshift(seed * 40503 + 17); this.clearTransients(); }
  setHeightSampler(fn) { this.heightAt = fn; }
  _place(mesh, i, p, scale, rot = 0) {
    this._q.setFromEuler(new this.THREE.Euler(rot * 0.7, rot, rot * 0.31));
    this._m.compose(p, this._q, new this.THREE.Vector3(scale, scale, scale));
    mesh.setMatrixAt(i, this._m);
  }
  spawnSpray(x, z, dir = 'S', amount = 1, strong = false) {
    const [dx, dz] = dir === 'E' ? [1, 0] : [0, 1];
    for (let n = 0; n < amount; n++) {
      const it = this.spray.find((p) => p.life <= 0); if (!it) return;
      const r = this.rand;
      it.max = it.life = 0.55 + r() * 0.45;
      it.p.set(x + (r() - 0.5) * 0.45, this.heightAt(x, z) + 0.12 + r() * 0.15, z + (r() - 0.5) * 0.45);
      it.v.set(dx * (1.6 + r() * 1.4) + (r() - 0.5) * 0.5, 0.5 + r() * (strong ? 0.8 : 0.35), dz * (1.6 + r() * 1.4) + (r() - 0.5) * 0.5);
      it.s = strong ? 1.2 : 0.85; it.born = this.clock;
    }
  }
  spawnPuff(x, z, big = false) {
    const it = this.puffs.find((p) => p.life <= 0); if (!it) return;
    const r = this.rand;
    it.max = it.life = big ? 0.7 : 0.48;
    it.p.set(x + (r() - 0.5) * 0.35, this.heightAt(x, z) + 0.08, z + (r() - 0.5) * 0.35);
    it.v.set((r() - 0.5) * 0.25, 0.24 + r() * 0.2, (r() - 0.5) * 0.25);
    it.s = big ? 1.7 : 1; it.born = this.clock;
  }
  spawnPlacement(x, z) {
    for (let i = 0; i < 7; i++) this.spawnPuff(x + (this.rand() - 0.5) * 0.7, z + (this.rand() - 0.5) * 0.7, i === 0);
    this.punch(0.07, 0.08);
  }
  punch(shake = 0.08, vertical = 0.06, hitstop = 0) {
    this.shake = Math.max(this.shake, shake);
    this.shakeVertical = Math.max(this.shakeVertical, vertical);
    this.hitstop = Math.max(this.hitstop, hitstop);
  }
  popup(container, text, x01, y01, cls = '') {
    const el = document.createElement('div');
    el.className = 'tallyPop ' + cls; el.textContent = text;
    el.style.left = (x01 * 100).toFixed(2) + '%'; el.style.top = (y01 * 100).toFixed(2) + '%';
    container.appendChild(el);
    this.popups.push({ el, life: 1.05, max: 1.05, born: this.clock });
  }
  clearPopups() {
    for (const p of this.popups) p.el.remove();
    this.popups.length = 0;
  }
  clearTransients() {
    for (const p of this.spray) p.life = 0;
    for (const p of this.puffs) p.life = 0;
    for (let i = 0; i < this.sprayCount; i++) this.sprayMesh.setMatrixAt(i, this._zero);
    for (let i = 0; i < this.puffCount; i++) this.puffMesh.setMatrixAt(i, this._zero);
    this.sprayMesh.instanceMatrix.needsUpdate = true; this.puffMesh.instanceMatrix.needsUpdate = true;
    this.shake = 0; this.shakeVertical = 0; this.hitstop = 0;
    if (this.popups) this.clearPopups();
  }
  fastForwardTransients(dt) {
    let left = Math.max(0, dt);
    while (left > 0) { const step = Math.min(0.08, left); this.update(step, null, 'S'); left -= step; }
    if (left === 0 && dt > 0) this.update(0, null, 'S');
  }
  update(dt, camera, windDir = 'S') {
    this.clock += Math.max(0, dt);
    if (this.hitstop > 0) this.hitstop = Math.max(0, this.hitstop - dt);
    this.shake = Math.max(0, this.shake - dt * 1.8);
    this.shakeVertical = Math.max(0, this.shakeVertical - dt * 2.4);
    for (let i = 0; i < this.sprayCount; i++) {
      const p = this.spray[i];
      if (p.life > 0) {
        p.life -= dt; p.v.y -= 2.8 * dt; p.p.addScaledVector(p.v, dt);
        const u = Math.max(0, p.life / p.max);
        this._dir.copy(p.v).normalize(); this._q.setFromUnitVectors(this._fwd, this._dir);
        const w = p.s * (0.45 + u * 0.75) * (camera ? Math.max(1, camera.position.distanceTo(p.p) / 48) : 1); const port = camera && camera.aspect < 0.8 ? 0.5 : 1; this._sc.set(w, w, w * (0.4 + 0.6 * u) * port);
        this._m.compose(p.p, this._q, this._sc); this.sprayMesh.setMatrixAt(i, this._m);
      } else this.sprayMesh.setMatrixAt(i, this._zero);
    }
    this.sprayMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < this.puffCount; i++) {
      const p = this.puffs[i];
      if (p.life > 0) {
        p.life -= dt; p.p.addScaledVector(p.v, dt);
        const u = Math.max(0, p.life / p.max), sc = p.s * (0.35 + (1 - u) * 1.1);
        this._place(this.puffMesh, i, p.p, Math.max(0.001, sc * u), p.life * 2);
      } else this.puffMesh.setMatrixAt(i, this._zero);
    }
    this.puffMesh.instanceMatrix.needsUpdate = true;
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]; p.life -= dt;
      const u = Math.max(0, p.life / p.max);
      p.el.style.opacity = String(Math.min(1, u * 2));
      p.el.style.transform = `translate(-50%, ${(-22 * (1 - u)).toFixed(1)}px)`;
      if (p.life <= 0) { p.el.remove(); this.popups.splice(i, 1); }
    }
  }
  // Transients still alive that were born before time t (record-mode cut seams: must be 0 after a cut).
  staleCount(t) {
    let n = 0;
    for (const p of this.popups) if (p.born < t) n++;
    for (const p of this.spray) if (p.life > 0 && p.born < t) n++;
    for (const p of this.puffs) if (p.life > 0 && p.born < t) n++;
    return n;
  }
  transientCount() {
    let n = this.popups.length;
    for (const p of this.spray) if (p.life > 0) n++;
    for (const p of this.puffs) if (p.life > 0) n++;
    if (this.shake > 0.012 || this.shakeVertical > 0.012) n++;
    return n;
  }
}
