// shared/humanoid.js  - reusable VRM humanoid for the ai-games-lab three.js games.
// Code only. The character data (VRM / animations) is NEVER part of this repo:
// pass the URL of a privately served file (e.g. /private-assets/milfy/milfy.web.vrm).
//
// Method (all from human-written docs, see knowledge/visual/vrm-avatar-threejs.md):
//  - GLTFLoader + VRMLoaderPlugin, VRMUtils.rotateVRM0 / removeUnnecessaryVertices /
//    combineSkeletons / combineMorphs  (pixiv/three-vrm examples & docs)
//  - VRMA clips via VRMAnimationLoaderPlugin + createVRMAnimationClip (three-vrm-animation)
//  - mixer.update(dt) THEN vrm.update(dt) every frame.
//
// Requires an import map with "three" (the games already have one).
//
//   import { loadHumanoid } from '../../shared/humanoid.js';
//   const h = await loadHumanoid({ url, anims: { idle, walk }, look: {...} });
//   scene.add(h.root);  // each frame: h.setSpeed(playerSpeed); h.update(dt);
import * as THREE from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/addons/libs/meshopt_decoder.module.js';
import { VRMLoaderPlugin, VRMUtils } from './vendor/three-vrm.module.min.js';
import { VRMAnimationLoaderPlugin, VRMLookAtQuaternionProxy, createVRMAnimationClip } from './vendor/three-vrm-animation.module.min.js';

export const CREDIT_TEXT = '\u00A9\u6709\u5742\u307F\u3068 (Milfy)';

// VRM0 preset names / friendly aliases -> three-vrm (VRM1) expression names
const EXPR_ALIAS = {
  joy: 'happy', smile: 'happy', fun: 'relaxed', sorrow: 'sad', sad: 'sad', angry: 'angry',
  a: 'aa', i: 'ih', u: 'ou', e: 'ee', o: 'oh', blink_l: 'blinkLeft', blink_r: 'blinkRight'
};
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

let sharedLoader = null;
function getLoader() {
  if (sharedLoader) return sharedLoader;
  const l = new GLTFLoader();
  l.setMeshoptDecoder(MeshoptDecoder);
  l.register(p => new VRMLoaderPlugin(p));
  l.register(p => new VRMAnimationLoaderPlugin(p));
  return (sharedLoader = l);
}

/**
 * @param {object} o
 * @param {string} o.url                    VRM file (private, never committed)
 * @param {{idle?:string,walk?:string,run?:string}} [o.anims]  VRMA urls
 * @param {number} [o.height=1.6]           target height in world units (metres)
 * @param {boolean} [o.outline=true]        MToon outlines (doubles draw calls of outlined meshes)
 * @param {boolean} [o.autoBlink=true]
 * @param {number} [o.walkSpeed]            world speed at which the walk clip plays at 1x (default: measured from the clip)
 * @param {number} [o.runSpeed]             world speed of the run clip at 1x (default: derived)
 * @param {object} [o.look]                 see applyGameLook()
 * @param {(n:string)=>void} [o.onProgress]
 */
export async function loadHumanoid(o) {
  const loader = getLoader();
  const gltf = await loader.loadAsync(o.url);
  const vrm = gltf.userData.vrm;
  if (!vrm) throw new Error('not a VRM: ' + o.url);
  VRMUtils.rotateVRM0(vrm);
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  if (VRMUtils.combineMorphs) VRMUtils.combineMorphs(vrm);
  vrm.scene.traverse(obj => { obj.frustumCulled = false; }); // skinned bounds are unreliable

  const root = new THREE.Group();
  root.name = 'humanoid';
  root.add(vrm.scene);
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(vrm.scene);
  const rawH = box.max.y - box.min.y || 1;
  const k = (o.height ?? 1.6) / rawH;
  vrm.scene.scale.setScalar(k);
  vrm.scene.position.y -= box.min.y * k; // feet on y = 0

  const lookProxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
  lookProxy.name = 'lookAtQuaternionProxy';
  vrm.scene.add(lookProxy);

  const h = new Humanoid(vrm, root, o);
  h.worldScale = k;
  if (o.outline === false) h.setOutline(false);
  if (o.look) applyGameLook(h, o.look);
  if (o.anims) await h.loadAnimations(o.anims);
  return h;
}

export class Humanoid {
  constructor(vrm, root, opts) {
    this.vrm = vrm; this.root = root;
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.actions = {};
    this.speed = 0;
    this.nominalSpeed = {};            // world speed (m/s) at which each locomotion clip has no foot sliding
    this._walkSpeedOpt = opts.walkSpeed; this._runSpeedOpt = opts.runSpeed;
    this.worldScale = 1;
    this.autoBlink = opts.autoBlink !== false;
    this._blinkT = 2 + Math.random() * 2; this._blinkPhase = -1;
    this._exprTarget = {}; this._exprCur = {};
    this._emote = null;
  }

  /** Load idle/walk/(run) VRMA clips. Missing run => run is derived from walk. */
  async loadAnimations(urls) {
    const loader = getLoader();
    for (const [name, url] of Object.entries(urls)) {
      if (!url) continue;
      const g = await loader.loadAsync(url);
      const anim = g.userData.vrmAnimations?.[0];
      if (!anim) throw new Error('no VRMA in ' + url);
      const clip = createVRMAnimationClip(anim, this.vrm);
      clip.name = name;
      const hipsPos = clip.tracks.find(t => t.name.endsWith('.position'));
      if (hipsPos && (name === 'walk' || name === 'run')) {
        // make the clip in-place; remember the speed one cycle covers so setSpeed() can match foot speed
        const v = hipsPos.values, n = v.length / 3, dz = v[(n - 1) * 3 + 2] - v[2];
        const T = hipsPos.times[hipsPos.times.length - 1] - hipsPos.times[0];
        this.nominalSpeed[name] = Math.abs(dz) / T * (this.worldScale ?? 1);
        let mx = 0; for (let i = 0; i < n; i++) mx += v[i * 3]; mx /= n;
        for (let i = 0; i < n; i++) { v[i * 3] -= mx; v[i * 3 + 2] = v[2]; }
      }
      const a = this.mixer.clipAction(clip);
      a.setEffectiveWeight(0); a.play();
      this.actions[name] = a;
    }
    if (this.actions.walk && !this.actions.run && urls.run !== null) this._deriveRun();
    this.vrm.lookAt.autoUpdate = false;
    this.setSpeed(0); this._applyWeights();
    return this;
  }

  /** No run clip given: bake one from the walk clip (forward lean, bent elbows, 2.2x cadence). */
  _deriveRun() {
    const walk = this.actions.walk.getClip(), clip = walk.clone(); clip.name = 'run';
    const hm = this.vrm.humanoid, q = new THREE.Quaternion(), e = new THREE.Euler();
    const off = { spine: [0.14, 0, 0], chest: [0.14, 0, 0], leftLowerArm: [0, 0, 0.9], rightLowerArm: [0, 0, -0.9] };
    for (const [bone, r] of Object.entries(off)) {
      const node = hm.getNormalizedBoneNode(bone); if (!node) continue;
      const t = clip.tracks.find(t => t.name === node.name + '.quaternion'); if (!t) continue;
      q.setFromEuler(e.set(...r)); const v = t.values, k = new THREE.Quaternion();
      for (let i = 0; i < v.length; i += 4) { k.set(v[i], v[i + 1], v[i + 2], v[i + 3]).multiply(q); v[i] = k.x; v[i + 1] = k.y; v[i + 2] = k.z; v[i + 3] = k.w; }
    }
    const a = this.mixer.clipAction(clip); a.setEffectiveWeight(0); a.play(); this.actions.run = a;
    this.nominalSpeed.run = (this.nominalSpeed.walk ?? 1) * 2.2; // played at 2.2x cadence with the same stride
    this._runBase = 2.2;
  }

  /** Movement speed in world units / second drives idle -> walk -> run blending and stride. */
  setSpeed(s) { this.speed = Math.max(0, s); }
  get runSpeed() { return this._runSpeedOpt ?? this.nominalSpeed.run ?? this.walkSpeed * 2.4; }
  get walkSpeed() { return this._walkSpeedOpt ?? this.nominalSpeed.walk ?? 1.4; }

  _applyWeights() {
    const a = this.actions; if (!a.idle && !a.walk) return;
    const s = this.speed, wN = this.walkSpeed, rN = this.runSpeed;
    const move = smooth(0.05, 0.5, s);                         // idle -> locomotion
    const run = a.run ? smooth(wN * 1.15, rN * 0.9, s) : 0;   // walk -> run
    if (a.idle) a.idle.setEffectiveWeight(1 - move);
    if (a.walk) {
      a.walk.setEffectiveWeight(move * (1 - run));
      a.walk.setEffectiveTimeScale(THREE.MathUtils.clamp(s / wN, 0.5, 1.6)); // stride follows speed (no foot sliding at s == walkSpeed)
    }
    if (a.run) {
      a.run.setEffectiveWeight(move * run);
      const base = this._runBase ?? 1;
      a.run.setEffectiveTimeScale(base * THREE.MathUtils.clamp(s / rN, 0.7, 1.6));
    }
  }

  /** weight 0..1 for a VRM expression: joy/happy, angry, sorrow/sad, fun/relaxed, blink, a/i/u/e/o, neutral */
  setExpression(name, weight = 1) {
    const n = EXPR_ALIAS[name.toLowerCase()] ?? name;
    this._exprTarget[n] = weight;
  }
  clearExpressions() { for (const k of Object.keys(this._exprTarget)) if (k !== 'blink') this._exprTarget[k] = 0; }
  /** play an expression for `sec` seconds then fade out */
  emote(name, sec = 1.5) { this.clearExpressions(); this.setExpression(name, 1); this._emote = { name: EXPR_ALIAS[name.toLowerCase()] ?? name, t: sec }; } // store the resolved name so the fade-out clears the same key
  setAutoBlink(on) { this.autoBlink = on; }
  /** world-space point to look at (null = straight ahead). Needs a VRM with look-at / eye bones. */
  lookAt(v3) {
    const la = this.vrm.lookAt; if (!la) return;
    if (v3) { la.target = this._lookTarget ??= new THREE.Object3D(); this._lookTarget.position.copy(v3); this._lookTarget.updateMatrixWorld(); la.autoUpdate = true; }
    else { la.target = null; la.reset(); }
  }

  setOutline(on) {
    this.vrm.scene.traverse(m => {
      if (!m.isMesh || !Array.isArray(m.material)) return;
      for (const mat of m.material) if (mat.isOutline) mat.visible = on;
    });
  }

  update(dt) {
    dt = Math.min(dt, 0.1);
    this._applyWeights();
    this.mixer.update(dt);
    if (this.poseHook) this.poseHook(this, dt); // optional: layer a procedural pose (crouch/aim) on the normalized bones before vrm.update
    // blink
    if (this.autoBlink) {
      this._blinkT -= dt;
      if (this._blinkT <= 0 && this._blinkPhase < 0) this._blinkPhase = 0;
      if (this._blinkPhase >= 0) {
        this._blinkPhase += dt / 0.16;
        this._exprTarget.blink = Math.sin(Math.min(this._blinkPhase, 1) * Math.PI);
        if (this._blinkPhase >= 1) { this._blinkPhase = -1; this._exprTarget.blink = 0; this._blinkT = 2 + Math.random() * 3.5; }
      }
    }
    if (this._emote && (this._emote.t -= dt) <= 0) { this._exprTarget[this._emote.name] = 0; this._emote = null; }
    const em = this.vrm.expressionManager;
    if (em) {
      for (const [n, t] of Object.entries(this._exprTarget)) {
        const c = this._exprCur[n] ?? 0;
        const v = n === 'blink' ? t : c + (t - c) * Math.min(1, dt * 12);
        this._exprCur[n] = v; em.setValue(n, v);
      }
    }
    this.vrm.update(dt);
  }

  /** summary for perf readouts */
  stats(renderer) {
    let tris = 0, meshes = 0, mats = new Set(), morphs = 0;
    this.vrm.scene.traverse(o => {
      if (!o.isMesh) return; meshes++;
      const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => mats.add(m));
      if (g.morphAttributes?.position) morphs += g.morphAttributes.position.length;
    });
    return { tris: Math.round(tris), meshes, materials: mats.size, morphTargets: morphs, calls: renderer?.info.render.calls };
  }

  dispose() { VRMUtils.deepDispose(this.vrm.scene); this.mixer.stopAllAction(); }
}

/**
 * Pull the MToon materials toward the games' toon grade (games/004 toon.js): blue-shifted
 * shadow, a crisp shade edge, a warm rim from behind, thin dark outline.
 */
export function applyGameLook(h, look = {}) {
  // games/004 toon.js shadow: base * mix(0.5, (0.62,0.70,0.92), 0.6) * tint(#B8C6E4) = base * (0.41, 0.48, 0.67)
  const shadeTint = new THREE.Color(look.shadeTint ?? '#B8C6E4').multiply(new THREE.Color(0.572, 0.62, 0.752)), mixAmt = look.shadeMix ?? 1;
  const rim = new THREE.Color(look.rimColor ?? '#FFE6CC' /* toon.js uRimColor, x0.9 */);
  h.vrm.scene.traverse(m => {
    if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
      if (!mat.isMToonMaterial) continue;
      if (!mat.isOutline) {
        mat.shadeColorFactor?.lerp(shadeTint, mixAmt); // _ShadeTexture is the main texture, so the factor is a multiplier
        if (look.toony != null) mat.shadingToonyFactor = look.toony;
        if (look.shift != null) mat.shadingShiftFactor = look.shift;
        if (look.rim !== false) { mat.parametricRimColorFactor?.copy(rim).multiplyScalar(look.rimStrength ?? 0.35); mat.parametricRimFresnelPowerFactor = look.rimPower ?? 4; mat.parametricRimLiftFactor = 0.1; }
      } else {
        if (look.outlineColor) mat.outlineColorFactor?.set(look.outlineColor);
        if (look.outlineWidth != null) mat.outlineWidthFactor = look.outlineWidth;
      }
      mat.needsUpdate = true;
    }
  });
}

/** Add the required credit line to a DOM element (VN3 licence credit is optional but we always show it). */
export function addCredit(parent = document.body) {
  const d = document.createElement('div');
  d.textContent = CREDIT_TEXT;
  d.style.cssText = 'position:fixed;right:8px;bottom:6px;font:11px/1 system-ui,sans-serif;color:#fff;opacity:.6;pointer-events:none;text-shadow:0 0 3px #000;z-index:50';
  parent.appendChild(d); return d;
}
