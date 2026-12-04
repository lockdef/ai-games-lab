// crowd.js — the grandstand crowd of 潮風サーキット (look/opus-v4-direction.md (a)).
//  * cardboard cut-outs instead of boxes: grandstand "cardboard people" are per-element camera-facing billboards with a
//    subtle animation, filled randomly (rFactor 2 Track Technology); one quad per person is the impostor level that
//    carries a crowd at mid and far range (Beacco et al. 2016, real-time crowd rendering survey). Forza Motorsport (2023)
//    swapped billboards for 3D people and the stands got thinner (Digital Foundry) — here the stands stay full.
//  * the silhouettes are drawn procedurally into a canvas atlas (8 figures × 3 frames: rest, cheer A, cheer B; no photo
//    texture). Atlas RGB = premultiplied weights of shirt / skin / hair-hat-towel-flag, opaque black = the ink outline,
//    so every person takes their own flat palette colours from per-instance attributes
//  * one instanced draw; per-instance colours, phase and rate, motion in the vertex shader so nobody moves in lockstep
//    (GPU Gems 3 ch. 2 "Animated Crowd Rendering"; vidar.games animated crowd instancing; threejsdemos instanced attributes)
import * as THREE from 'three';
import { PAL, col, rng } from './props.js';

const CW = 128, CH = 192, COLS = 8, FRAMES = 3, PXM = 128; // atlas cell px, px per metre (cell = 1.0 × 1.5 m)
const EDGE = 8;   // empty margin inside each cell so mip levels never pull a neighbour's figure in
const SINK = 0.12; // the cell bottom sits this far below the seat: the hips stay inside the step while people bounce
const OUT = 3;    // ink outline px

const TIER = { blue: '#2f7bff', orange: '#ff8a1f', pink: '#ff4f9a' }; // drift-tier colours, used as flat shirt colours
const SHIRTS = [[PAL.orange, 26], [PAL.paper, 22], [PAL.ink, 16], [TIER.blue, 12], [PAL.gold, 10], [PAL.orange2, 6], [TIER.pink, 5], [TIER.orange, 3]];
const SKINS = [['#f1c9a5', 35], ['#e0b48f', 30], ['#c98f66', 22], ['#8d5a3b', 13]];
const HAIRS = [['#2a2420', 50], ['#4a3426', 28], ['#6e4f37', 14], ['#b9b2a5', 8]];
const CAPS = [[PAL.orange, 30], [PAL.paper, 25], [PAL.ink, 20], [PAL.gold, 15], [TIER.blue, 10]];
const SUNHATS = [[PAL.paper, 55], [PAL.gold, 45]];
// fan blocks: each grandstand module leans to one shirt colour, so the stands read as colour masses, not confetti
const BLOCKS = {
  1: [PAL.orange, PAL.paper, PAL.orange, TIER.blue, PAL.orange, PAL.paper, PAL.orange, TIER.blue, PAL.orange],
  [-1]: [PAL.orange, TIER.blue, PAL.orange, PAL.paper, PAL.orange, PAL.gold, PAL.orange],
};

// arm poses for the right arm as [elbow, hand] in metres (x = viewer's right, y = above the seat); `l` = left arm given
// in the same right-arm coordinates (mirrored when drawn), otherwise the pose is symmetric
const DOWN = [[0.225, 0.24], [0.15, 0.085]];
const P = {
  down: { r: DOWN },
  vA: { r: [[0.29, 0.70], [0.37, 0.95]] },
  vB: { r: [[0.31, 0.62], [0.37, 0.84]] },
  waveA: { r: [[0.30, 0.68], [0.36, 0.94]], l: DOWN },
  waveB: { r: [[0.29, 0.70], [0.22, 0.97]], l: DOWN },
  clapChest: { r: [[0.215, 0.22], [0.035, 0.34]] },
  clapA: { r: [[0.25, 0.74], [0.04, 0.93]] },
  clapB: { r: [[0.27, 0.73], [0.14, 0.97]] },
  upA: { r: [[0.20, 0.74], [0.21, 1.01]] },
  gutsA: { r: [[0.31, 0.52], [0.27, 0.78]] },
  gutsB: { r: [[0.31, 0.58], [0.29, 0.88]] },
  towelChest: { r: [[0.24, 0.22], [0.20, 0.36]], prop: 'towelChest' },
  towelUp: { r: [[0.30, 0.74], [0.29, 1.03]], prop: 'towelUp' },
  towelTilt: { r: [[0.29, 0.80], [0.27, 1.10]], l: [[0.31, 0.71], [0.31, 0.98]], prop: 'towelTilt' },
  flagLow: { r: [[0.235, 0.24], [0.25, 0.30]], l: DOWN, prop: 'flagLow' },
  flagUp: { r: [[0.27, 0.70], [0.27, 0.96]], l: DOWN, prop: 'flagUp' },
  flagWave: { r: [[0.29, 0.70], [0.30, 0.95]], l: DOWN, prop: 'flagWave' },
  kidDown: { r: [[0.175, 0.19], [0.12, 0.07]] },
  kidV: { r: [[0.22, 0.54], [0.28, 0.73]] },
  kidOut: { r: [[0.26, 0.45], [0.37, 0.55]] },
};
// atlas columns: hair or hat style + [rest, cheer A, cheer B]; hat types colour the hat / towel / flag from the palette
const FIG = [
  { hair: 'short', f: [P.down, P.vA, P.vB] },
  { hair: 'long', f: [P.down, P.waveA, P.waveB] },
  { hair: 'cap', f: [P.clapChest, P.clapA, P.clapB] },
  { hair: 'sunhat', f: [P.down, P.upA, P.vA] },
  { hair: 'cap', f: [P.towelChest, P.towelUp, P.towelTilt] },
  { hair: 'cap', f: [P.flagLow, P.flagUp, P.flagWave] },
  { hair: 'bun', f: [P.down, P.gutsA, P.gutsB] },
  { hair: 'short', kid: true, f: [P.kidDown, P.kidV, P.kidOut] },
];
const TYPE_W = [18, 16, 14, 10, 10, 10, 12, 10].map((w, i) => [i, w]);

/** the cut-out atlas: red = shirt, green = skin, blue = hair / hat / towel / flag, opaque black = ink, rest transparent */
function drawAtlas() {
  const cv = document.createElement('canvas'); cv.width = CW * COLS; cv.height = CH * FRAMES;
  const g = cv.getContext('2d'); g.lineCap = 'round'; g.lineJoin = 'round';
  const SH = '#ff0000', SK = '#00ff00', HR = '#0000ff', INK = '#000000';
  for (let t = 0; t < COLS; t++) for (let f = 0; f < FRAMES; f++) {
    const X = m => t * CW + CW / 2 + m * PXM, Y = m => (f + 1) * CH - (m + SINK) * PXM;
    const poly = pts => () => pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
    const ell = (x, y, rx, ry, a0 = 0, a1 = Math.PI * 2) => () => g.ellipse(X(x), Y(y), rx * PXM, ry * PXM, 0, a0, a1);
    const rrect = (x0, y0, x1, y1, r) => () => g.roundRect(X(x0), Y(y1), (x1 - x0) * PXM, (y1 - y0) * PXM, r * PXM);
    // outlined flat shape: the fill covers the inner half of the stroke, so OUT px of ink stay outside
    const shape = (path, fill) => { g.beginPath(); path(); g.closePath(); g.lineWidth = OUT * 2; g.strokeStyle = INK; g.stroke(); g.fillStyle = fill; g.fill(); };
    const limb = (pts, w, fill) => { for (const [lw, st] of [[w * PXM + OUT * 2, INK], [w * PXM, fill]]) { g.beginPath(); poly(pts)(); g.lineWidth = lw; g.strokeStyle = st; g.stroke(); } };
    g.save(); g.beginPath(); g.rect(t * CW + EDGE, f * CH + EDGE, CW - 2 * EDGE, CH - 2 * EDGE); g.clip();

    const fig = FIG[t], fr = fig.f[f], k = fig.kid ? 0.78 : 1;
    const S = fig.kid ? [0.125, 0.355] : [0.16, 0.455];                       // right shoulder joint
    const [hy, hrx, hry] = fig.kid ? [0.555, 0.096, 0.108] : [0.68, 0.1, 0.115]; // head centre height, radii
    // torso, cut straight by the clip below the seat
    shape(poly([[-0.2 * k, -0.2], [-0.195 * k, 0.3 * k], [-0.205 * k, 0.43 * k], [-0.17 * k, 0.49 * k], [-0.1 * k, 0.51 * k],
      [0.1 * k, 0.51 * k], [0.17 * k, 0.49 * k], [0.205 * k, 0.43 * k], [0.195 * k, 0.3 * k], [0.2 * k, -0.2]]), SH);
    if (fig.hair === 'long') shape(rrect(-0.125, hy - 0.21, 0.125, hy + 0.115, 0.05), HR);
    // arms: skin with a short shirt sleeve; drawn before the head so the head overlaps raised forearms
    const arm = (E, H, sg) => {
      const s = [S[0] * sg, S[1]], e = [E[0] * sg, E[1]], h = [H[0] * sg, H[1]];
      limb([s, e, h], 0.072 * k, SK);
      limb([s, [s[0] + (e[0] - s[0]) * 0.45, s[1] + (e[1] - s[1]) * 0.45]], 0.09 * k, SH);
      return h;
    };
    const hr = arm(fr.r[0], fr.r[1], 1), hl = arm((fr.l || fr.r)[0], (fr.l || fr.r)[1], -1);
    shape(poly([[-0.045 * k, S[1] - 0.02], [0.045 * k, S[1] - 0.02], [0.045 * k, hy - hry * 0.6], [-0.045 * k, hy - hry * 0.6]]), SK);
    if (fig.hair === 'bun') shape(ell(0, hy + hry + 0.03, 0.048, 0.045), HR);
    shape(ell(0, hy, hrx, hry), SK);
    if (fig.hair === 'cap') { shape(ell(0, hy + 0.02, hrx * 1.12, hry * 0.95, Math.PI, Math.PI * 2), HR); shape(rrect(-0.14 * k, hy + 0.005, 0.14 * k, hy + 0.035, 0.012), HR); }
    else if (fig.hair === 'sunhat') { shape(ell(0, hy + 0.045, hrx * 0.95, hry * 0.75, Math.PI, Math.PI * 2), HR); shape(ell(0, hy + 0.04, 0.2, 0.034), HR); }
    else shape(ell(0, hy + 0.02, hrx * 1.08, hry * 0.92, Math.PI, Math.PI * 2), HR);
    // props in the hat colour (fan merchandise), held by the hands drawn last
    if (fr.prop === 'towelChest') shape(rrect(-0.3, 0.3, 0.3, 0.42, 0.01), HR);
    else if (fr.prop === 'towelUp') shape(rrect(-0.37, 0.97, 0.37, 1.09, 0.01), HR);
    else if (fr.prop === 'towelTilt') {
      const dx = hr[0] - hl[0], dy = hr[1] - hl[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy * 0.06, ny = ux * 0.06;
      const a = [hl[0] - ux * 0.07, hl[1] - uy * 0.07], b = [hr[0] + ux * 0.07, hr[1] + uy * 0.07];
      shape(poly([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]), HR);
    } else if (fr.prop) {
      // hand flag: an ink stick from the hand, a small flag on its outer side
      const top = { flagLow: [0.25, 0.72], flagUp: [0.27, 1.24], flagWave: [0.24, 1.23] }[fr.prop];
      g.beginPath(); g.moveTo(X(hr[0]), Y(hr[1])); g.lineTo(X(top[0]), Y(top[1])); g.lineWidth = 0.02 * PXM; g.strokeStyle = INK; g.stroke();
      const sx = top[0] - hr[0], sy = top[1] - hr[1], sl = Math.hypot(sx, sy), dx = sx / sl, dy = sy / sl, px = dy * 0.13, py = -dx * 0.13; // px,py = outward
      const t2 = [top[0] - dx * (fr.prop === 'flagLow' ? 0.14 : 0.13), top[1] - dy * (fr.prop === 'flagLow' ? 0.14 : 0.13)], w = fr.prop === 'flagLow' ? 1.23 : 1;
      shape(poly([top, [top[0] + px * w, top[1] + py * w], [t2[0] + px * w, t2[1] + py * w], t2]), HR);
    }
    for (const h of [hr, hl]) shape(ell(h[0], h[1], 0.042 * k, 0.042 * k), SK);
    g.restore();
  }
  return cv;
}

/**
 * Builds the crowd as one instanced draw of camera-facing cut-outs.
 * @param {THREE.Group} group
 * @param {{p: THREE.Vector3, side: number, mod: number}[]} seats  seat points on the stand steps (world), the stand side
 *   (+1 = left of the start straight) and the grandstand module index (picks the fan block colour)
 * @param {object} ctx  { animU: { uTime, uCheer } } — uCheer rises during the countdown, just after GO and on the result
 * @returns {THREE.Mesh}
 */
export function buildCrowd(group, seats, ctx) {
  const R = rng(29), n = seats.length;
  const pick = list => { let r = R() * list.reduce((a, [, w]) => a + w, 0); for (const [v, w] of list) if ((r -= w) < 0) return v; return list[list.length - 1][0]; };
  const iPos = new Float32Array(n * 3), iAnim = new Float32Array(n * 4), iCell = new Float32Array(n * 2);
  const iShirt = new Float32Array(n * 3), iSkin = new Float32Array(n * 3), iHair = new Float32Array(n * 3);
  const box = new THREE.Box3();
  seats.forEach(({ p, side, mod }, i) => {
    const type = pick(TYPE_W), sc = FIG[type].kid ? 0.95 + R() * 0.05 : 0.94 + R() * 0.12;
    iPos.set([p.x, p.y - SINK * sc, p.z], i * 3); box.expandByPoint(p);
    // phase, arm rate (rad/s), scale, mirror; eagerness biases how often this person throws their arms up
    iAnim.set([R() * Math.PI * 2, 1.3 + R() * 1.3, sc, R() < 0.5 ? 1 : -1], i * 4);
    iCell.set([type, (R() - 0.45) * 0.3 + (FIG[type].kid ? 0.15 : type === 4 || type === 5 ? 0.1 : 0)], i * 2);
    const blk = BLOCKS[side] || BLOCKS[1];
    iShirt.set(col(R() < 0.42 ? blk[mod % blk.length] : pick(SHIRTS)).toArray(), i * 3);
    iSkin.set(col(pick(SKINS)).toArray(), i * 3);
    iHair.set(col(pick(FIG[type].hair === 'sunhat' ? SUNHATS : FIG[type].hair === 'cap' ? CAPS : HAIRS)).toArray(), i * 3);
  });
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, arr, size] of [['iPos', iPos, 3], ['iAnim', iAnim, 4], ['iCell', iCell, 2], ['iShirt', iShirt, 3], ['iSkin', iSkin, 3], ['iHair', iHair, 3]])
    geo.setAttribute(name, new THREE.InstancedBufferAttribute(arr, size));
  geo.instanceCount = n;
  geo.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); geo.boundingSphere.radius += 2; // the base quad alone would cull everything

  const atlas = new THREE.CanvasTexture(drawAtlas());
  atlas.colorSpace = THREE.NoColorSpace; atlas.premultiplyAlpha = true; // weights must stay linear and premultiplied for the mips
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.8 });
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uTime: ctx.animU.uTime, uCheer: ctx.animU.uCheer, uAtlas: { value: atlas }, uAtlasPx: { value: new THREE.Vector2(CW * COLS, CH * FRAMES) }, uInk: { value: col(PAL.ink) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec3 iPos;
attribute vec4 iAnim;
attribute vec2 iCell;
attribute vec3 iShirt;
attribute vec3 iSkin;
attribute vec3 iHair;
uniform float uTime;
uniform float uCheer;
varying vec2 vCrowdUv;
varying vec3 vShirt;
varying vec3 vSkin;
varying vec3 vHair;`)
      // turn about the vertical axis to face the camera; light it as a front tilted a little toward the sky
      .replace('#include <beginnormal_vertex>', `
vec3 crToCam = cameraPosition - iPos; crToCam.y = 0.0;
crToCam = dot( crToCam, crToCam ) > 1e-6 ? normalize( crToCam ) : vec3( 0.0, 0.0, 1.0 );
vec3 crRight = vec3( crToCam.z, 0.0, - crToCam.x );
vec3 objectNormal = normalize( crToCam + vec3( 0.0, 0.5, 0.0 ) );`)
      // arms go up while this person's own slow wave is above a threshold that drops as the crowd gets excited
      // (≈12 % of the crowd at the resting uCheer 0.35, ≈65 % at 1.0); while up, cheer frames A/B alternate (waving)
      .replace('#include <begin_vertex>', `
float crHype = clamp( ( uCheer - 0.35 ) / 0.65, 0.0, 1.0 );
float crUp = step( 0.93 - 2.13 * ( uCheer - 0.35 ) - iCell.y, sin( uTime * iAnim.y + iAnim.x ) );
float crFrame = crUp * ( 1.0 + step( 0.0, sin( uTime * iAnim.y * 3.3 + iAnim.x * 1.7 ) ) );
float crBob = ( 0.004 + 0.06 * crHype ) * abs( sin( uTime * iAnim.y * 2.4 + iAnim.x ) ) + crUp * 0.03 * crHype;
vec3 transformed = iPos + crRight * ( position.x * ${(CW / PXM).toFixed(3)} * iAnim.z ) + vec3( 0.0, position.y * ${(CH / PXM).toFixed(3)} * iAnim.z + crBob, 0.0 );
transformed += crToCam * fract( iAnim.x * 7.31 ) * 0.06; // 0–6 cm toward the camera: overlapping neighbours never z-fight
float crU = iAnim.w > 0.0 ? position.x + 0.5 : 0.5 - position.x;
vCrowdUv = vec2( ( iCell.x + crU ) / ${COLS}.0, 1.0 - ( crFrame + 1.0 - position.y ) / ${FRAMES}.0 );
vShirt = iShirt; vSkin = iSkin; vHair = iHair;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uAtlas;
uniform vec2 uAtlasPx;
uniform vec3 uInk;
varying vec2 vCrowdUv;
varying vec3 vShirt;
varying vec3 vSkin;
varying vec3 vHair;`)
      // alpha test that keeps thin arms alive in small mips (coverage scaled by mip level, Ben Golus "anti-aliased
      // alpha test"); the un-premultiplied weights pick the flat colours, what is left of the coverage is ink
      .replace('#include <map_fragment>', `
vec4 crTex = texture2D( uAtlas, vCrowdUv );
vec2 crPx = vCrowdUv * uAtlasPx;
float crLod = max( 0.0, 0.5 * log2( max( max( dot( dFdx( crPx ), dFdx( crPx ) ), dot( dFdy( crPx ), dFdy( crPx ) ) ), 1e-8 ) ) );
if ( crTex.a * ( 1.0 + 0.25 * crLod ) < 0.5 ) discard;
vec3 crW = crTex.rgb / max( crTex.a, 1e-4 );
diffuseColor.rgb = vShirt * crW.r + vSkin * crW.g + vHair * crW.b + uInk * clamp( 1.0 - crW.r - crW.g - crW.b, 0.0, 1.0 );`);
  };
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; group.add(mesh);
  return mesh;
}
