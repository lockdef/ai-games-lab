// world.js — a bright academy-city street for 「ハロー・タクティクス」 (style study, no Blue Archive assets).
// Art direction, from human-written sources (README / knowledge/visual/blue-archive-style-toon-ui.md):
//  * high-key daylight, pastel sky, white buildings with sky-blue accents (Curio "Blue Archive design system":
//    white panels, sky-blue bands, one bright blue #128AFA; official Steam screenshots, app 3557620)
//  * battle maps are dense with everyday detail — tactile paving, AC units, vending machines, road barriers
//    (GameUI Lab 「ブルーアーカイブ デザイン考察」); terracotta brick sidewalks + slate asphalt (Steam screenshot 7)
//  * soft, low-contrast shading on the set so the characters read first (eathealthy365 BA art notes: pastel palette,
//    soft low-contrast cel shading; musoucrow: lerp the lit range to 0.9–1 instead of black shadows)
// Performance (knowledge/visual/threejs-performance.md): static set merged by material, canvas textures made once,
// repeated props instanced, one shadow light.
import * as THREE from 'three';
import { mergeGeometries } from '../../shared/vendor/addons/utils/BufferGeometryUtils.js';
import { SLOTS, COVER_Z } from './game-core.js';

export const PALETTE = {
  skyTop: '#5fb8ff', skyMid: '#a9dcff', horizon: '#eef8ff', sun: '#fffaf0',
  white: '#f7f9fc', sky: '#4cb4ff', blue: '#128afa', navy: '#2a3a5c', ink: '#24314d',
  brick: '#d98e7f', brickDark: '#c67869', grout: '#efc2b5', asphalt: '#646d80', line: '#f4f6fa',
  pink: '#ff8fb0', mint: '#86dcc4', yellow: '#ffd25e', green: '#79c46a', greenDark: '#5aa653', wood: '#c9935c', red: '#ef5a5a',
};

let rampTex = null;
export function toonRamp() {
  // soft 3-step ramp: the darkest band stays at 0.74 (no crushed shadows, high-key look)
  if (rampTex) return rampTex;
  const d = new Uint8Array([188, 188, 188, 255, 228, 228, 228, 255, 255, 255, 255, 255]);
  rampTex = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.needsUpdate = true;
  return rampTex;
}
export function toonMat(opts = {}) { return new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...opts }); }

function canvasTex(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const SANS = '"Noto Sans JP","Hiragino Sans","Segoe UI",system-ui,sans-serif';

// coloured box helper: vertex colours + optional per-face uv scaling for tiling textures
const _c = new THREE.Color();
function box(w, h, d, color, x, y, z, { ry = 0, uv = null, top = null } = {}) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (uv) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) { const face = Math.floor(i / 4); const sx = face < 2 ? d : w, sy = face === 2 || face === 3 ? d : h; a.setXY(i, a.getX(i) * sx / uv[0], a.getY(i) * sy / uv[1]); } }
  const cols = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < g.attributes.position.count; i++) { const face = Math.floor(i / 4); _c.set(top && face === 2 ? top : color); _c.toArray(cols, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (ry) g.rotateY(ry);
  g.translate(x, y + h / 2, z);
  return g;
}
function colored(g, color) { const n = g.attributes.position.count, a = new Float32Array(n * 3); _c.set(color); for (let i = 0; i < n; i++) _c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; }
const cyl = (rt, rb, h, seg, color, x, y, z) => colored(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), color);
const ball = (r, color, x, y, z, sy = 1) => colored(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(x, y, z), color);
const strip = g => { const o = g.index ? g.toNonIndexed() : g; return o; };
function merge(list) { return mergeGeometries(list.map(g => { const o = strip(g); if (!o.attributes.uv) o.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(o.attributes.position.count * 2), 2)); return o; })); }

// ---------------------------------------------------------------- textures
function brickTex() {
  return canvasTex(512, 512, (x, w, h) => {
    x.fillStyle = PALETTE.grout; x.fillRect(0, 0, w, h);
    const bw = 64, bh = 32;
    for (let r = 0; r < h / bh; r++) for (let c = -1; c < w / bw + 1; c++) {
      const ox = (r % 2) * bw / 2, k = ((r * 7 + c * 13) % 5);
      x.fillStyle = k === 0 ? PALETTE.brickDark : k === 3 ? '#e09c8d' : PALETTE.brick;
      x.fillRect(c * bw + ox + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }, { repeat: true });
}
function asphaltTex() {
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = PALETTE.asphalt; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(20,30,50,0.06)'; x.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }, { repeat: true });
}
function facadeTex() {
  // 1 tile = 4 m x 4 m: two windows with white frames + a sky-blue sill line (school / office blocks)
  return canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 2; i++) {
      const gx = 22 + i * 120, gy = 54;
      const gr = x.createLinearGradient(0, gy, 0, gy + 130); gr.addColorStop(0, '#bfe6ff'); gr.addColorStop(0.55, '#8fcdf6'); gr.addColorStop(1, '#d8f0ff');
      x.fillStyle = gr; x.fillRect(gx, gy, 92, 130);
      x.fillStyle = 'rgba(255,255,255,0.75)'; x.beginPath(); x.moveTo(gx + 10, gy + 130); x.lineTo(gx + 40, gy); x.lineTo(gx + 54, gy); x.lineTo(gx + 24, gy + 130); x.fill();
      x.fillStyle = '#e9eef6'; x.fillRect(gx + 44, gy, 4, 130); x.fillRect(gx, gy + 62, 92, 4);
    }
    x.fillStyle = '#9fd6ff'; x.fillRect(0, 210, w, 8);
    x.fillStyle = '#e6ebf2'; x.fillRect(0, 0, w, 6);
  }, { repeat: true });
}
function signTex() {
  // shop signs atlas (2 x 4): generic words only
  const words = [['CAFE', '#ff8fb0'], ['BOOKS', '#4cb4ff'], ['24h MART', '#86dcc4'], ['BAKERY', '#ffd25e'], ['ARCADE', '#9a8cff'], ['SCHOOL GOODS', '#4cb4ff'], ['FLOWER', '#ff8fb0'], ['RAMEN', '#ef5a5a']];
  return canvasTex(512, 256, (x) => {
    words.forEach(([t, c], i) => {
      const cx = (i % 2) * 256, cy = Math.floor(i / 2) * 64;
      x.fillStyle = '#ffffff'; x.fillRect(cx, cy, 256, 64); x.fillStyle = c; x.fillRect(cx, cy, 18, 64); x.fillRect(cx, cy + 56, 256, 8);
      x.fillStyle = PALETTE.ink; x.font = `italic 900 30px ${SANS}`; x.textBaseline = 'middle'; x.fillText(t, cx + 30, cy + 30);
    });
  });
}

// ---------------------------------------------------------------- world
export function buildWorld(scene) {
  const out = { animated: [] };
  // sky dome: vertical gradient (vertex colours), no lighting
  {
    const g = new THREE.SphereGeometry(180, 24, 12); const p = g.attributes.position, cols = new Float32Array(p.count * 3);
    const top = new THREE.Color(PALETTE.skyTop), mid = new THREE.Color(PALETTE.skyMid), hor = new THREE.Color(PALETTE.horizon), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 180; if (y > 0.25) c.copy(mid).lerp(top, Math.min(1, (y - 0.25) / 0.6)); else c.copy(hor).lerp(mid, Math.max(0, (y + 0.05) / 0.3)); c.toArray(cols, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const sky = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10; scene.add(sky); out.sky = sky;
    // cumulus puffs: merged flattened balls, white with a soft blue underside (one draw)
    const puffs = []; const R = (a, b) => a + Math.random() * (b - a);
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI * 0.95 + k * 0.23 + R(-0.05, 0.05), r = 150, cx = Math.sin(a) * r, cz = -Math.cos(a) * r * 0.9 - 20, cy = R(28, 60);
      for (let j = 0; j < 6; j++) { const s = R(7, 14); const gg = new THREE.IcosahedronGeometry(s, 2).scale(1.4, 0.75, 1).translate(cx + R(-16, 16), cy + R(-3, 5), cz + R(-6, 6)); const pp = gg.attributes.position, cc = new Float32Array(pp.count * 3); for (let i = 0; i < pp.count; i++) { const t = (pp.getY(i) - cy + 6) / 14; c.set('#cfe3f7').lerp(new THREE.Color('#ffffff'), Math.min(1, Math.max(0, t))); c.toArray(cc, i * 3); } gg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); puffs.push(gg); }
    }
    const clouds = new THREE.Mesh(merge(puffs), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    scene.add(clouds); out.clouds = clouds;
  }
  // ground: brick plaza / road / brick sidewalk (3 draws)
  const bt = brickTex(); bt.repeat.set(10, 5);
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(40, 20).rotateX(-Math.PI / 2).translate(0, 0, 4), toonMat({ map: bt }));
  plaza.receiveShadow = true; scene.add(plaza);
  const bt2 = bt.clone(); bt2.repeat.set(10, 6); bt2.needsUpdate = true;
  const walk = new THREE.Mesh(new THREE.PlaneGeometry(60, 26).rotateX(-Math.PI / 2).translate(0, 0, -26), toonMat({ map: bt2 }));
  walk.receiveShadow = true; scene.add(walk);
  const at = asphaltTex(); at.repeat.set(12, 2);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(80, 7).rotateX(-Math.PI / 2).translate(0, 0.01, -9.5), toonMat({ map: at }));
  road.receiveShadow = true; scene.add(road);
  // road paint + curbs + tactile paving (merged, one draw)
  const paint = [];
  for (let i = -6; i <= 6; i++) paint.push(box(0.7, 0.02, 3.2, PALETTE.line, i * 1.25, 0.012, -9.5));             // crosswalk
  for (let i = -10; i <= 10; i++) if (Math.abs(i) > 6) paint.push(box(1.6, 0.02, 0.14, PALETTE.line, i * 2.4, 0.012, -9.5)); // centre dashes
  paint.push(box(80, 0.18, 0.3, '#e8ecf3', 0, 0, -6.05), box(80, 0.18, 0.3, '#e8ecf3', 0, 0, -12.95));                  // curbs
  paint.push(box(40, 0.02, 0.4, PALETTE.yellow, 0, 0.01, -5.4), box(60, 0.02, 0.4, PALETTE.yellow, 0, 0.01, -13.7));  // tactile paving strips
  const paintMesh = new THREE.Mesh(merge(paint), toonMat({ vertexColors: true })); paintMesh.receiveShadow = true; scene.add(paintMesh);

  // barricades at the three cover slots: white water-filled barrier + sky-blue band + a round traffic sign
  const cover = [];
  for (const sx of SLOTS) {
    cover.push(box(2.5, 0.78, 0.62, PALETTE.white, sx, 0, COVER_Z));
    cover.push(box(2.52, 0.16, 0.64, PALETTE.sky, sx, 0.46, COVER_Z));
    cover.push(box(2.3, 0.1, 0.5, '#dfe6ef', sx, 0.78, COVER_Z));
    cover.push(box(0.08, 0.6, 0.08, '#cfd6df', sx + 0.95, 0.85, COVER_Z));
    cover.push(colored(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 20).rotateX(Math.PI / 2).translate(sx + 0.95, 1.6, COVER_Z - 0.02), '#ffffff'));
    cover.push(colored(new THREE.TorusGeometry(0.22, 0.035, 6, 24).translate(sx + 0.95, 1.6, COVER_Z - 0.05), PALETTE.red));
    cover.push(box(0.3, 0.07, 0.03, PALETTE.red, sx + 0.95, 1.565, COVER_Z - 0.06));
    for (let k = 0; k < 3; k++) cover.push(colored(new THREE.CapsuleGeometry(0.2, 0.42, 3, 8).rotateZ(Math.PI / 2).translate(sx - 0.7 + k * 0.7, 0.2, COVER_Z + 0.45), '#d8c9a4'));
  }
  const coverMesh = new THREE.Mesh(merge(cover), toonMat({ vertexColors: true }));
  coverMesh.castShadow = true; coverMesh.receiveShadow = true; scene.add(coverMesh); out.cover = coverMesh;

  // buildings (one merged mesh with the facade texture, tinted by vertex colour) + shop signs (one draw)
  const fac = facadeTex();
  const bld = [], signs = [], awn = [];
  const tints = ['#ffffff', '#f3f8ff', '#fff6f2', '#f2fbff'];
  const addBuilding = (x, z, w, d, h, face, k) => {
    bld.push(box(w, h, d, tints[k % 4], x, 0, z, { uv: [4, 4], top: '#e4ebf3' }));
    bld.push(box(w + 0.3, 0.4, d + 0.3, PALETTE.sky, x, h, z));                       // sky-blue roof band
    bld.push(box(w + 0.05, 3.2, d + 0.05, '#eef3f9', x, 0, z));                       // ground-floor shop base
    // awning + sign on the street face
    const sxn = face === 'x+' ? x + w / 2 : face === 'x-' ? x - w / 2 : x, szn = face === 'z+' ? z + d / 2 : z;
    const ry = face === 'x+' ? Math.PI / 2 : face === 'x-' ? -Math.PI / 2 : 0;
    const ac = [PALETTE.pink, PALETTE.mint, PALETTE.yellow, PALETTE.sky][k % 4];
    const ag = new THREE.BoxGeometry(Math.min(w, d) * 0.8 + (face === 'z+' ? w * 0.2 : 0), 0.18, 1.3).rotateX(0.32); colored(ag, ac);
    ag.rotateY(ry); const off = 0.65; ag.translate(sxn + (face === 'x+' ? off : face === 'x-' ? -off : 0), 2.85, szn + (face === 'z+' ? off : 0)); awn.push(ag);
    const sg = new THREE.PlaneGeometry(3.2, 0.8); const uv = sg.attributes.uv, si = k % 8, u0 = (si % 2) * 0.5, v0 = 1 - (Math.floor(si / 2) + 1) * 0.25;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.25);
    sg.rotateY(face === 'x+' ? Math.PI / 2 : face === 'x-' ? -Math.PI / 2 : 0); sg.translate(sxn + (face === 'x+' ? 0.03 : face === 'x-' ? -0.03 : 0), 3.6, szn + (face === 'z+' ? 0.03 : 0)); signs.push(sg);
    // AC units on the side wall + roof (GameUI Lab: everyday detail)
    for (let j = 0; j < 2; j++) bld.push(box(0.9, 0.6, 0.5, '#e9edf2', x + (face === 'z+' ? (j - 0.5) * w * 0.5 : 0), h + 0.4, z + (face === 'z+' ? 0 : (j - 0.5) * d * 0.4)));
  };
  let k = 0;
  for (let z = 8; z > -40; z -= 7.5) { addBuilding(-15.5, z, 7, 7, 8 + ((k * 37) % 9), 'x+', k); k++; addBuilding(15.5, z - 3, 7, 7, 9 + ((k * 53) % 10), 'x-', k); k++; }
  for (let x = -12; x <= 12; x += 8) { addBuilding(x, -41, 7.5, 6, 10 + ((k * 29) % 12), 'z+', k); k++; }
  // distant skyline towers (fade into the haze)
  for (let i = 0; i < 22; i++) { const a = (i / 21 - 0.5) * 2.4, r = 70 + (i * 17 % 30); bld.push(box(8 + i % 3 * 3, 26 + (i * 41 % 40), 8, i % 3 ? '#f4f9ff' : '#e6f3ff', Math.sin(a) * r, 0, -Math.cos(a) * r - 25, { uv: [4, 4], top: '#dfe9f3' })); }
  const bmat = toonMat({ map: fac, vertexColors: true });
  const buildings = new THREE.Mesh(merge(bld), bmat); buildings.receiveShadow = true; scene.add(buildings);
  scene.add(new THREE.Mesh(merge(signs), new THREE.MeshBasicMaterial({ map: signTex() })));
  const awnMesh = new THREE.Mesh(merge(awn), toonMat({ vertexColors: true })); scene.add(awnMesh);

  // street props, merged: white car, crates, vending machines, cones, benches, lamps, planters + trees
  const pr = [];
  const car = (x, z, ry, col) => {
    const parts = [box(4.2, 0.8, 1.9, col, 0, 0.3, 0), box(2.4, 0.75, 1.75, col, -0.2, 1.1, 0), box(2.3, 0.6, 1.8, '#9fd3f5', -0.2, 1.15, 0)];
    for (const [wx, wz] of [[-1.4, 0.95], [1.4, 0.95], [-1.4, -0.95], [1.4, -0.95]]) parts.push(colored(new THREE.CylinderGeometry(0.36, 0.36, 0.3, 12).rotateX(Math.PI / 2).translate(wx, 0.36, wz), '#3a4152'));
    for (const p of parts) { p.rotateY(ry); p.translate(x, 0, z); pr.push(p); }
  };
  car(-8.5, -9.6, 0.15, '#f4f6fa'); car(9.5, -8.8, Math.PI - 0.1, '#bfe3ff');
  for (const [x, z] of [[-7.6, 1.8], [-7.0, 2.6], [7.4, 2.0], [6.4, -15.5], [-5.2, -16.5]]) pr.push(box(0.9, 0.9, 0.9, PALETTE.wood, x, 0, z));
  for (const [x, z, c] of [[-11.2, -2, '#4cb4ff'], [-11.2, -0.8, '#ef5a5a'], [11.3, -15, '#86dcc4'], [11.3, -16.2, '#4cb4ff']]) { pr.push(box(1.0, 2.0, 0.9, c, x, 0, z)); pr.push(box(0.75, 0.9, 0.05, '#e9f6ff', x + (x < 0 ? 0.5 : -0.5), 0.9, z, { ry: Math.PI / 2 })); }
  for (const [x, z] of [[-3, -6.6], [-1.5, -6.6], [2.5, -12.5], [5.5, -6.6], [-6, -12.5]]) { pr.push(cyl(0.05, 0.28, 0.7, 10, '#ff8a3d', x, 0, z)); pr.push(cyl(0.18, 0.2, 0.1, 10, '#ffffff', x, 0.38, z)); }
  for (const [x, z] of [[-10, 3], [10, 4], [-10, -20], [10, -22]]) { pr.push(cyl(0.07, 0.07, 4.2, 6, '#dfe5ee', x, 0, z)); pr.push(box(0.9, 0.18, 0.35, '#ffffff', x + (x < 0 ? 0.35 : -0.35), 4.1, z)); }
  for (const [x, z] of [[-9.6, 6.5], [9.6, 7], [-9.4, -16], [9.6, -18], [-3.5, 7.5], [3.5, 7.5]]) { pr.push(box(1.3, 0.6, 1.3, '#eef2f7', x, 0, z)); pr.push(ball(0.95, PALETTE.green, x, 1.6, z, 1.05)); pr.push(ball(0.6, PALETTE.greenDark, x + 0.4, 1.2, z + 0.3)); pr.push(cyl(0.08, 0.1, 0.8, 6, '#a07850', x, 0.6, z)); }
  for (const [x, z] of [[-6, 6], [6, 6]]) { pr.push(box(2.0, 0.1, 0.6, '#ffffff', x, 0.45, z)); pr.push(box(0.1, 0.45, 0.5, '#cfd6df', x - 0.85, 0, z), box(0.1, 0.45, 0.5, '#cfd6df', x + 0.85, 0, z)); }
  // plaza clutter so the battlefield reads as a lived-in street (GameUI Lab: maps rich in everyday detail)
  for (const [x, z] of [[-1.8, 3.2], [2.2, 3.6], [-6.5, -2.6], [6.8, -3.2]]) { pr.push(cyl(0.35, 0.35, 0.03, 16, '#8a93a6', x, 0, z)); }            // manholes
  for (const [x, z, r] of [[-7.2, -3.4, 0.4], [8.0, 1.0, -0.3]]) {                                                                         // bicycles
    for (const dx of [-0.45, 0.45]) { const w = colored(new THREE.TorusGeometry(0.3, 0.04, 6, 16).translate(dx, 0.32, 0), '#3a4152'); w.rotateY(r); w.translate(x, 0, z); pr.push(w); }
    const f = box(0.95, 0.06, 0.06, PALETTE.sky, 0, 0.55, 0, { ry: 0 }); f.rotateY(r); f.translate(x, 0, z); pr.push(f);
  }
  for (const [x, z] of [[-4, -17.5], [0, -18.5], [4.5, -17.2]]) { pr.push(cyl(0.9, 0.9, 0.06, 16, '#ffffff', x, 0.75, z), cyl(0.05, 0.05, 0.75, 6, '#cfd6df', x, 0, z), cyl(0.04, 0.04, 1.6, 6, '#cfd6df', x, 0.8, z), colored(new THREE.ConeGeometry(1.4, 0.55, 12, 1, true).translate(x, 2.55, z), ['#ff8fb0', '#4cb4ff', '#ffd25e'][(x + 4) % 3 | 0])); } // cafe tables + parasols
  pr.push(box(3.2, 0.12, 1.2, '#4cb4ff', 7.8, 2.4, 5.2), box(0.08, 2.4, 0.08, '#dfe5ee', 6.4, 0, 5.6), box(0.08, 2.4, 0.08, '#dfe5ee', 9.2, 0, 5.6), box(2.6, 0.08, 0.5, '#ffffff', 7.8, 0.5, 5.6), box(2.8, 1.2, 0.05, '#d8efff', 7.8, 0.9, 5.85)); // bus stop
  for (const [x, z] of [[-2.2, -3.2], [2.0, -3.0]]) for (let k = 0; k < 2; k++) pr.push(colored(new THREE.CapsuleGeometry(0.2, 0.42, 3, 8).rotateZ(Math.PI / 2).translate(x + k * 0.7, 0.2, z), '#d8c9a4'));       // loose sandbags
  const props = new THREE.Mesh(merge(pr), toonMat({ vertexColors: true })); props.castShadow = true; props.receiveShadow = true; scene.add(props);
  return out;
}

// ---------------------------------------------------------------- enemy robot geometry (vertex coloured, one per type)
export function robotGeometry(type) {
  const parts = [];
  if (type === 'drone') {
    parts.push(ball(0.42, '#f7f9fc', 0, 0, 0, 0.8), box(0.62, 0.16, 0.2, PALETTE.navy, 0, -0.08, 0.3), box(0.1, 0.1, 0.06, '#7fe8ff', -0.14, -0.05, 0.42), box(0.1, 0.1, 0.06, '#7fe8ff', 0.14, -0.05, 0.42));
    for (const [x, z] of [[-0.55, 0.3], [0.55, 0.3], [-0.55, -0.3], [0.55, -0.3]]) { parts.push(cyl(0.03, 0.03, 0.22, 5, '#cfd6df', x, 0, z), colored(new THREE.CylinderGeometry(0.26, 0.26, 0.03, 12).translate(x, 0.24, z), '#ffd25e')); }
    parts.push(box(0.14, 0.14, 0.4, '#3a4152', 0, -0.38, 0.12));
  } else if (type === 'shield') {
    parts.push(box(0.8, 0.85, 0.6, '#eef2f7', 0, 0.3, 0), box(0.62, 0.22, 0.05, PALETTE.navy, 0, 0.82, 0.3), box(0.1, 0.1, 0.04, '#ff6b8a', -0.14, 0.88, 0.33), box(0.1, 0.1, 0.04, '#ff6b8a', 0.14, 0.88, 0.33));
    parts.push(box(1.3, 1.25, 0.12, '#7fc8ff', 0, 0.15, 0.6), box(1.36, 0.14, 0.14, '#ffffff', 0, 1.36, 0.6), box(0.5, 0.12, 0.14, '#ffffff', 0, 0.75, 0.62));
    parts.push(cyl(0.12, 0.14, 0.3, 8, '#9aa3b2', -0.25, 0, 0), cyl(0.12, 0.14, 0.3, 8, '#9aa3b2', 0.25, 0, 0));
  } else {
    const s = type === 'boss' ? 1 : 1;
    parts.push(ball(0.5 * s, '#f7f9fc', 0, 0.75, 0, 0.95), box(0.78, 0.26, 0.42, PALETTE.navy, 0, 0.82, 0.18), box(0.13, 0.13, 0.05, '#7fe8ff', -0.17, 0.85, 0.4), box(0.13, 0.13, 0.05, '#7fe8ff', 0.17, 0.85, 0.4));
    parts.push(ball(0.52, type === 'boss' ? '#ff8fb0' : '#ffb35c', 0, 1.0, -0.02, 0.6));          // helmet cap
    parts.push(cyl(0.02, 0.02, 0.35, 4, '#9aa3b2', 0.18, 1.25, 0), ball(0.06, '#ff5a7a', 0.18, 1.62, 0)); // antenna
    parts.push(cyl(0.13, 0.15, 0.3, 8, '#9aa3b2', -0.2, 0, 0), cyl(0.13, 0.15, 0.3, 8, '#9aa3b2', 0.2, 0, 0));
    parts.push(box(0.14, 0.16, 0.6, '#3a4152', 0.42, 0.62, 0.22));                                    // blaster
  }
  return merge(parts);
}
