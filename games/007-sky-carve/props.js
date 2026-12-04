// props.js — a tiny geometry batcher for the circuit dressing of 「ミルフィ・スカイカービング」.
// Hundreds of flat-coloured pieces (stands, gantries, poles, palms, houses…) are baked into ONE BufferGeometry with
// position / normal / color (+ an optional per-vertex animation attribute), so a whole layer of props costs one draw
// call (three.js manual "How to optimize lots of objects": merge static geometry that shares a material).
import * as THREE from 'three';

/** owner palette (README "文字・文言・色"): ink, one orange accent, paper, gold — flat, never a gradient */
export const PAL = { ink: '#1d2436', orange: '#f26a21', orange2: '#ff7a2a', paper: '#f4f1ea', gold: '#ffc933' };
export const UP = new THREE.Vector3(0, 1, 0);
export const col = hex => new THREE.Color(hex); // sRGB hex → linear working colour, the space vertex colours expect
export const nonIndexed = g => (g.index ? g.toNonIndexed() : g);
export const UNIT_BOX = nonIndexed(new THREE.BoxGeometry(1, 1, 1));
/** keep-out circles {x, z, r} shared by trees, palms and landmarks; only the first `n` entries are tested */
export function isBlocked(occ, x, z, r, n = occ.length) {
  for (let i = 0; i < n; i++) { const o = occ[i]; if ((o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + r) ** 2) return true; }
  return false;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _l = new THREE.Matrix4(), _w = new THREE.Matrix4();

export class Batch {
  /** @param {number} extraSize floats per vertex of the optional `aAnim` attribute (0 = none) */
  constructor(extraSize = 0) { this.p = []; this.n = []; this.c = []; this.es = extraSize; this.e = extraSize ? [] : null; }
  get vertexCount() { return this.p.length / 3; }
  _push(v, nx, ny, nz, color, ext) {
    const c = typeof color === 'function' ? color(v) : color;
    this.p.push(v.x, v.y, v.z); this.n.push(nx, ny, nz); this.c.push(c.r, c.g, c.b);
    if (this.e) { const e = typeof ext === 'function' ? ext(v) : ext; for (let k = 0; k < this.es; k++) this.e.push(e ? e[k] : 0); }
  }
  /** flat triangle; when `out` is given the winding is flipped if needed so the face looks along `out` */
  tri(a, b, c, color, ext = null, out = null) {
    _a.subVectors(b, a); _b.subVectors(c, a); _n.crossVectors(_a, _b);
    const len = _n.length(); if (len < 1e-9) return;
    _n.divideScalar(len);
    if (out && _n.dot(out) < 0) { const t = b; b = c; c = t; _n.negate(); }
    this._push(a, _n.x, _n.y, _n.z, color, ext); this._push(b, _n.x, _n.y, _n.z, color, ext); this._push(c, _n.x, _n.y, _n.z, color, ext);
  }
  /** flat quad a-b-c-d (a convex outline, either winding when `out` is given) */
  quad(a, b, c, d, color, ext = null, out = null) { this.tri(a, b, c, color, ext, out); this.tri(a, c, d, color, ext, out); }
  /** any three.js geometry (must carry normals), transformed by Matrix4 `m` */
  geo(g, m, color, ext = null) {
    const src = nonIndexed(g), pos = src.attributes.position, nor = src.attributes.normal;
    if (m) _nm.getNormalMatrix(m);
    for (let i = 0; i < pos.count; i++) {
      const v = _a.fromBufferAttribute(pos, i); if (m) v.applyMatrix4(m);
      _n.fromBufferAttribute(nor, i); if (m) _n.applyMatrix3(_nm).normalize();
      this._push(v, _n.x, _n.y, _n.z, color, ext);
    }
    if (src !== g) src.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.e) g.setAttribute('aAnim', new THREE.Float32BufferAttribute(this.e, this.es));
    g.computeBoundingSphere();
    return g;
  }
}

/** axis-aligned box given by its extents in the local frame `m` (Matrix4, or null for world space) */
export function boxLocal(B, m, x0, x1, y0, y1, z0, z1, color, ext = null) {
  _l.makeScale(Math.max(1e-3, Math.abs(x1 - x0)), Math.max(1e-3, Math.abs(y1 - y0)), Math.max(1e-3, Math.abs(z1 - z0))).setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  B.geo(UNIT_BOX, m ? _w.multiplyMatrices(m, _l) : _l, color, ext);
}

/** textured quads (position / normal / uv) — the banner faces that reuse the Krita-painted barrier artwork */
export class UVBatch {
  constructor() { this.p = []; this.n = []; this.uv = []; }
  /** a-b-c-d outline with uvs ua..ud; winding is fixed so the face looks along `out` */
  quad(a, b, c, d, ua, ub, uc, ud, out) {
    _a.subVectors(b, a); _b.subVectors(c, a); _n.crossVectors(_a, _b).normalize();
    let P = [[a, ua], [b, ub], [c, uc], [a, ua], [c, uc], [d, ud]];
    if (_n.dot(out) < 0) { P = [[a, ua], [c, uc], [b, ub], [a, ua], [d, ud], [c, uc]]; _n.negate(); }
    for (const [v, u] of P) { this.p.push(v.x, v.y, v.z); this.n.push(_n.x, _n.y, _n.z); this.uv.push(u[0], u[1]); }
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return g;
  }
}

/** deterministic PRNG (mulberry32) so the dressing is identical on every load and every tier */
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
