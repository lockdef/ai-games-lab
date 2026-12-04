// speedfx.js — speed presentation for 「ミルフィ・スカイカービング」 (look/opus-visual-review.md, gap 5).
//  * perceived speed is its own budget: peripheral motion and FOV, with the centre kept readable (gamedesign.gg "Racing
//    game design"; Forza "Art Direct for 100 MPH": the centre diamond stays sharp, the edges carry the motion)
//  * world-space wind streaks around the camera axis replace the static CSS ray overlay: they leave the vanishing
//    point and accelerate past the frame edges, so they read as motion instead of a printed burst
//  * EdgeBlurEffect: a radial blur that only touches the outer ring of the frame, scaled by speed and boost
//  * boost trail: a flat ribbon laid on the deck in the boost tier's colour (discrete blue / orange / pink, no gradient)
import * as THREE from 'three';
import { Effect, EffectAttribute, BlendFunction } from 'postprocessing';

const BLUR_FRAG = /* glsl */`
uniform float strength;
uniform vec2 center;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 d = uv - center;
  float w = strength * smoothstep(0.35, 0.95, length(d * vec2(aspect, 1.0)));
  if (w < 0.003) { outputColor = inputColor; return; }
  vec4 acc = inputColor;
  for (int i = 1; i < SAMPLES; i++) acc += texture2D(inputBuffer, uv - d * (w * 0.1 * float(i) / float(SAMPLES - 1)));
  outputColor = acc / float(SAMPLES);
}`;

/** radial blur toward the vanishing point, zero inside the centre ellipse (needs its own EffectPass: convolution) */
export class EdgeBlurEffect extends Effect {
  constructor({ samples = 8 } = {}) {
    super('EdgeBlurEffect', BLUR_FRAG, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.CONVOLUTION,
      defines: new Map([['SAMPLES', String(samples)]]),
      // the camera looks ~3.5° down, so the road's vanishing point sits a little above the frame centre
      uniforms: new Map([['strength', new THREE.Uniform(0)], ['center', new THREE.Uniform(new THREE.Vector2(0.5, 0.55))]]),
    });
  }
  get strength() { return this.uniforms.get('strength').value; }
  set strength(v) { this.uniforms.get('strength').value = v; }
}

/** wind streaks: thin quads parked on a cylinder around the camera axis, moving past at the rider's speed */
export function createSpeedStreaks(scene, tierName) {
  const N = { HIGH: 96, MEDIUM: 64, LOW: 40 }[tierName] || 64;
  const geo = new THREE.BufferGeometry(); // width along x, length from z = -1 (tail) to z = 0 (head), facing +y
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -1, 0.5, 0, -1, -0.5, 0, 0, 0.5, 0, 0], 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  geo.setIndex([0, 2, 1, 1, 2, 3]);
  const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
  const g2 = cv.getContext('2d'), gr = g2.createLinearGradient(0, 0, 0, 64); // canvas top = v 1 = head
  gr.addColorStop(0, '#000'); gr.addColorStop(0.08, '#fff'); gr.addColorStop(0.4, '#b3b3b3'); gr.addColorStop(1, '#000');
  g2.fillStyle = gr; g2.fillRect(0, 0, 4, 64);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#f4f1ea').multiplyScalar(1.3), alphaMap: new THREE.CanvasTexture(cv), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, N); mesh.frustumCulled = false; mesh.visible = false;
  const holder = new THREE.Group(); holder.add(mesh); scene.add(holder);
  const ang = new Float32Array(N), rad = new Float32Array(N), z = new Float32Array(N), wid = new Float32Array(N), lk = new Float32Array(N);
  // skip the bottom sector of the frame (road surface and rider): angle -50°..230° around the axis, 0° = screen right
  const spawn = (i, far) => {
    ang[i] = (-50 + Math.random() * 280) * Math.PI / 180; rad[i] = 2.4 + Math.random() * 6.5;
    z[i] = far ? -(18 + Math.random() * 50) : -Math.random() * 64; wid[i] = 0.025 + Math.random() * 0.03; lk[i] = 0.7 + Math.random() * 0.6;
  };
  for (let i = 0; i < N; i++) spawn(i, false);
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  let op = 0;
  return {
    /** @param {number} k  0..~1.5 intensity (speed + boost), @param {number} stretch length multiplier */
    update(dt, camera, speed, k, stretch = 1) {
      op += (Math.min(1.2, k) * 0.55 - op) * Math.min(1, dt * 6);
      mesh.visible = op > 0.01; if (!mesh.visible) return;
      mat.opacity = op;
      holder.position.copy(camera.position); holder.quaternion.copy(camera.quaternion);
      const len = THREE.MathUtils.clamp(speed * 0.12, 1.5, 7) * stretch;
      for (let i = 0; i < N; i++) {
        z[i] += speed * dt;
        if (z[i] - len * lk[i] > 0.5) spawn(i, true);
        P.set(Math.cos(ang[i]) * rad[i], Math.sin(ang[i]) * rad[i], z[i]);
        q.setFromAxisAngle(Z, ang[i] + Math.PI / 2); // quad normal → toward the camera axis
        mesh.setMatrixAt(i, M.compose(P, q, S.set(wid[i], 1, len * lk[i])));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

/** boost trail: newest sample follows the board, older samples stay where they were laid and fade with age */
export function createBoostTrail(scene) {
  const N = 40, pos = new Float32Array(N * 6), colr = new Float32Array(N * 8), idx = [];
  for (let i = 0; i < N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(colr, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(idx);
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; scene.add(mesh);
  const pts = [], c = new THREE.Color(); let fade = 0, was = false;
  return {
    update(dt, active, x, y, z, lx, lz, hex) {
      if (active && !was) pts.length = 0; // a new boost starts its own ribbon instead of stretching the fading one
      was = active;
      fade = active ? Math.min(1, fade + dt * 10) : Math.max(0, fade - dt * 2.2);
      if (active) {
        c.set(hex);
        if (!pts.length) pts.push({ x, y, z, lx, lz });
        Object.assign(pts[0], { x, y, z, lx, lz });
        const p1 = pts[1];
        if (!p1 || (p1.x - x) ** 2 + (p1.z - z) ** 2 > 0.36) { pts.unshift({ x, y, z, lx, lz }); if (pts.length > N) pts.pop(); }
      }
      if (fade <= 0 || pts.length < 2) { if (fade <= 0) pts.length = 0; mesh.visible = false; return; }
      const n = pts.length, hw = 0.28;
      for (let i = 0; i < N; i++) {
        const p = pts[Math.min(i, n - 1)], o = i * 6, a = i < n ? fade * 0.5 * Math.pow(1 - i / N, 1.3) : 0;
        pos[o] = p.x + p.lx * hw; pos[o + 1] = p.y; pos[o + 2] = p.z + p.lz * hw;
        pos[o + 3] = p.x - p.lx * hw; pos[o + 4] = p.y; pos[o + 5] = p.z - p.lz * hw;
        colr.set([c.r, c.g, c.b, a, c.r, c.g, c.b, a], i * 8);
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; mesh.visible = true;
    },
  };
}
