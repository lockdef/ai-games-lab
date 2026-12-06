// litho.js — canvas-drawn offset-lithography sheets and tabletop print textures.
// Flat ink shapes only; the small offsets between ink layers emulate 0.5–1 px misregistration.
export const PALETTE = {
  red: '#b8322a', mustard: '#d9a520', green: '#2f5d46', cream: '#efe4c8', navy: '#23324f',
  tin: '#c9c6bd', wood: '#8a5a35', ink: '#1e1a17',
};
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, (n >> 16) + amt)), g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amt)), b = Math.max(0, Math.min(255, (n & 255) + amt));
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(THREE, c, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function inkLines(ctx, color, width, fn, mis = 0.7) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineCap = 'square'; ctx.lineJoin = 'miter';
  ctx.save(); ctx.translate(mis, -mis * 0.6); fn(ctx); ctx.restore();
  ctx.globalAlpha = 0.55; ctx.translate(-mis * 0.5, mis); fn(ctx); ctx.restore();
}
function lithoBase({ base, stripe, accent, label, maker }) {
  const c = canvas(512, 512), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 512, 512);
  x.fillStyle = stripe; x.fillRect(0, 356, 512, 68);
  x.fillStyle = accent; x.fillRect(0, 344, 512, 8); x.fillRect(0, 428, 512, 8);
  // printed panel rules and rivets, with a tiny second-plate offset
  inkLines(x, PALETTE.ink, 3, q => {
    for (const y of [38, 118, 210, 336]) { q.beginPath(); q.moveTo(0, y); q.lineTo(512, y); q.stroke(); }
    for (const xx of [42, 176, 342, 470]) { q.beginPath(); q.moveTo(xx, 0); q.lineTo(xx, 512); q.stroke(); }
  });
  x.fillStyle = PALETTE.ink;
  for (let yy = 28; yy < 512; yy += 92) for (let xx = 22; xx < 512; xx += 96) {
    x.beginPath(); x.arc(xx + ((yy / 92) % 2) * 17, yy, 3.2, 0, Math.PI * 2); x.fill();
  }
  x.textAlign = 'center'; x.textBaseline = 'middle';
  if (label) {
    x.fillStyle = accent; x.fillRect(72, 204, 368, 88);
    x.strokeStyle = PALETTE.ink; x.lineWidth = 5; x.strokeRect(78, 210, 356, 76);
    x.fillStyle = stripe; x.font = '46px PottaOne, sans-serif'; x.fillText(label, 256, 250);
  }
  x.font = '22px AlfaSlabOne, serif'; x.fillStyle = PALETTE.ink;
  x.fillText(maker || 'MADE IN JAPAN', 256, 470);
  return c;
}
function tinPbrCanvas(inked = true) {
  const c = canvas(256, 256), x = c.getContext('2d');
  // glTF-style channels: green roughness, blue metalness.  Ink is 0.38/0.45;
  // small exposed edge/scratch flecks are bare tin at 0.28/1.0.
  x.fillStyle = inked ? 'rgb(0,97,115)' : 'rgb(0,71,255)'; x.fillRect(0, 0, 256, 256);
  // flecks: tiny soft dots only slightly shinier than the ink (big bare-metal squares mirrored the dark
  // room and read as blocky shadows in close-ups).
  x.fillStyle = inked ? 'rgb(0,84,170)' : 'rgb(0,78,245)';
  for (let i = 0; i < (inked ? 40 : 16); i++) { x.beginPath(); x.arc((i * 73) % 256, (i * 151) % 256, 0.8 + (i % 3) * 0.45, 0, Math.PI * 2); x.fill(); }
  return c;
}
// Metal channel derived from each printed sheet (style doc §2): where the sheet shows the tin colour the
// plate is bare tin (rough .28 / metal 1.0); everywhere else it is lacquered ink (rough .38 / metal .45).
function metalFromSheet(THREE, img) {
  const c = canvas(256, 256), x = c.getContext('2d'); x.drawImage(img, 0, 0, 256, 256);
  const d = x.getImageData(0, 0, 256, 256), p = d.data;
  for (let i = 0; i < p.length; i += 4) {
    const bare = Math.abs(p[i] - 201) + Math.abs(p[i + 1] - 198) + Math.abs(p[i + 2] - 189) < 30;
    p[i] = 0; p[i + 1] = bare ? 71 : 97; p[i + 2] = bare ? 255 : 115; p[i + 3] = 255;
  }
  x.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.anisotropy = 4;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
function physical(THREE, map, metal, opts = {}) {
  return new THREE.MeshPhysicalMaterial({
    map, metalnessMap: metal, roughnessMap: metal, color: 0xffffff,
    metalness: opts.metalness ?? 1.0, roughness: opts.roughness ?? 1.0,
    clearcoat: opts.clearcoat ?? 1.0, clearcoatRoughness: opts.clearcoatRoughness ?? 0.10,
    envMapIntensity: opts.envMapIntensity ?? 1.0,
  });
}
// --- planned litho atlas painters -------------------------------------------------
// Region tuples match the UV islands written by blender/build_toys.py.
function rectPx(c, r) {
  const [x0, y0, x1, y1] = r;
  return [x0 * c.width, (1 - y1) * c.height, (x1 - x0) * c.width, (y1 - y0) * c.height];
}
function clipped(x, c, r, fn) {
  const [px, py, pw, ph] = rectPx(c, r);
  // the sheet folds at every pressed edge, so a thin bare-tin border shows there (style doc §3)
  x.save(); x.beginPath(); x.rect(px, py, pw, ph); x.clip(); fn(px, py, pw, ph); x.strokeStyle = PALETTE.tin; x.lineWidth = 12; x.strokeRect(px, py, pw, ph);
  // seeded wear chips rubbed through at the folds (refs ref1/ref6)
  let sd = (Math.round(px * 31 + py * 17) % 2147483646) + 1; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  x.fillStyle = PALETTE.tin;
  for (let i = 0; i < 24; i++) { const e = i % 4, t = 0.04 + rnd() * 0.92, d = 6 + rnd() * 9; const cx = e === 1 ? px + pw - d : e === 3 ? px + d : px + t * pw; const cy = e === 0 ? py + d : e === 2 ? py + ph - d : py + t * ph; x.beginPath(); x.ellipse(cx, cy, 2 + rnd() * 4.5, 1.5 + rnd() * 2.5, rnd() * Math.PI, 0, Math.PI * 2); x.fill(); }
  // worn-thin rubs along the folds + hairline scratches on the faces (ref1)
  x.globalAlpha = 0.5; for (let i = 0; i < 8; i++) { const e = i % 4, h = e === 0 || e === 2, t = 0.08 + rnd() * 0.7, L = 30 + rnd() * 70, w = 2 + rnd() * 3; const cx = h ? px + t * pw + L / 2 : e === 1 ? px + pw - 6 - w : px + 6 + w; const cy = h ? (e === 0 ? py + 6 + w : py + ph - 6 - w) : py + t * ph + L / 2; x.beginPath(); x.ellipse(cx, cy, h ? L / 2 : w, h ? w : L / 2, 0, 0, Math.PI * 2); x.fill(); }
  x.strokeStyle = PALETTE.tin; x.lineCap = 'round'; for (let i = 0; i < 9; i++) { const sx = px + 24 + rnd() * (pw - 48), sy = py + 24 + rnd() * (ph - 48), a = rnd() * Math.PI, l = 10 + rnd() * 30; x.globalAlpha = 0.3 + rnd() * 0.35; x.lineWidth = 1 + rnd(); x.beginPath(); x.moveTo(sx, sy); x.lineTo(sx + Math.cos(a) * l, sy + Math.sin(a) * l); x.stroke(); } x.globalAlpha = 1;
  x.restore();
}
function line(x, x1, y1, x2, y2, color, w = 2) {
  x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke();
}
function rivets(x, px, py, pw, ph, step = 46) {
  x.fillStyle = PALETTE.ink;
  for (let xx = px + 14; xx < px + pw; xx += step) {
    for (const yy of [py + 10, py + ph - 10]) { x.beginPath(); x.arc(xx, yy, 3, 0, Math.PI * 2); x.fill(); }
  }
}
function drawWindow(x, cx, cy, w, h, occupant = '') {
  x.fillStyle = PALETTE.tin; x.fillRect(cx - w / 2 - 5, cy - h / 2 - 5, w + 10, h + 10);
  x.fillStyle = PALETTE.navy; x.fillRect(cx - w / 2, cy - h / 2, w, h);
  x.fillStyle = PALETTE.cream;
  x.beginPath(); x.moveTo(cx - w / 2, cy - h / 2); x.lineTo(cx - w * 0.08, cy - h / 2); x.lineTo(cx - w / 2, cy + h * 0.15); x.closePath(); x.fill();
  x.beginPath(); x.moveTo(cx + w / 2, cy - h / 2); x.lineTo(cx + w * 0.08, cy - h / 2); x.lineTo(cx + w / 2, cy + h * 0.15); x.closePath(); x.fill();
  line(x, cx, cy - h / 2, cx, cy + h / 2, PALETTE.tin, 3); line(x, cx - w / 2, cy, cx + w / 2, cy, PALETTE.tin, 3);
  if (occupant === 'person') {
    x.fillStyle = PALETTE.cream; x.beginPath(); x.arc(cx, cy + h * 0.12, h * 0.18, 0, Math.PI * 2); x.fill();
    x.fillStyle = PALETTE.red; x.fillRect(cx - h * 0.19, cy - h * 0.08, h * 0.38, h * 0.10);
    x.fillStyle = PALETTE.ink; x.fillRect(cx - h * 0.08, cy + h * 0.11, 4, 4); x.fillRect(cx + h * 0.05, cy + h * 0.11, 4, 4);
  } else if (occupant === 'cat') {
    x.fillStyle = PALETTE.ink; x.beginPath(); x.arc(cx, cy + h * 0.16, h * 0.17, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(cx - h * 0.14, cy + h * 0.04); x.lineTo(cx - h * 0.07, cy - h * 0.09); x.lineTo(cx, cy + h * 0.03); x.closePath(); x.fill();
    x.beginPath(); x.moveTo(cx + h * 0.14, cy + h * 0.04); x.lineTo(cx + h * 0.07, cy - h * 0.09); x.lineTo(cx, cy + h * 0.03); x.closePath(); x.fill();
    x.fillStyle = PALETTE.cream; x.fillRect(cx - 5, cy + h * 0.15, 3, 3); x.fillRect(cx + 3, cy + h * 0.15, 3, 3);
  }
}
function wallCourses(x, px, py, pw, ph, brick = false) {
  x.globalAlpha = 0.34; x.strokeStyle = PALETTE.ink; x.lineWidth = 2;
  const course = brick ? 25 : 32;
  for (let yy = py + 18; yy < py + ph; yy += course) { x.beginPath(); x.moveTo(px, yy); x.lineTo(px + pw, yy); x.stroke(); }
  if (brick) for (let row = 0; row < ph / course; row++) {
    const off = row % 2 ? 24 : 0;
    for (let xx = px + off; xx < px + pw; xx += 48) { x.beginPath(); x.moveTo(xx, py + row * course + 18); x.lineTo(xx, py + row * course + 18 + course); x.stroke(); }
  }
  x.globalAlpha = 1;
}
function cabSheet() {
  const c = canvas(1024, 1024), x = c.getContext('2d');
  x.fillStyle = PALETTE.cream; x.fillRect(0, 0, 1024, 1024);
  const sides = [[0.02, 0.52, 0.48, 0.97], [0.52, 0.52, 0.98, 0.97]];
  for (const r of sides) clipped(x, c, r, (px, py, pw, ph) => {
    const split = py + ph * 0.505; // world z=0.66: cream above, red below
    x.fillStyle = PALETTE.cream; x.fillRect(px, py, pw, split - py);
    x.fillStyle = PALETTE.red; x.fillRect(px, split, pw, py + ph - split);
    x.fillStyle = PALETTE.navy; x.fillRect(px, split - 8, pw, 7); x.fillRect(px, split + 8, pw, 4);
    // side window and printed driver, clipped naturally by the pentagonal cab UV island
    const wx = px + pw * 0.17, wy = py + ph * 0.10, ww = pw * 0.66, wh = ph * 0.31;
    x.fillStyle = PALETTE.tin; x.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
    x.fillStyle = PALETTE.navy; x.fillRect(wx, wy, ww, wh);
    line(x, wx + ww / 2, wy, wx + ww / 2, wy + wh, PALETTE.tin, 4);
    x.fillStyle = PALETTE.cream; x.beginPath(); x.arc(wx + ww * 0.60, wy + wh * 0.58, wh * 0.20, 0, Math.PI * 2); x.fill();
    x.fillStyle = PALETTE.red; x.fillRect(wx + ww * 0.42, wy + wh * 0.34, ww * 0.36, wh * 0.15);
    x.fillStyle = PALETTE.navy; x.fillRect(wx + ww * 0.40, wy + wh * 0.45, ww * 0.40, wh * 0.08);
    x.strokeStyle = PALETTE.tin; x.lineWidth = 4; x.beginPath(); x.arc(wx + ww * 0.32, wy + wh * 0.73, wh * 0.20, Math.PI, Math.PI * 1.8); x.stroke();
    // door cut line, handle, lower panel text and maker mark: ink printed on the metal
    x.strokeStyle = PALETTE.ink; x.lineWidth = 4; x.strokeRect(px + pw * 0.17, split + ph * 0.055, pw * 0.66, ph * 0.34);
    const hx = px + pw * 0.70, hy = split + ph * 0.09; x.fillStyle = PALETTE.tin; x.fillRect(hx, hy, pw * 0.09, 11); x.strokeStyle = PALETTE.ink; x.lineWidth = 2.5; x.strokeRect(hx, hy, pw * 0.09, 11);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = `${Math.round(pw * 0.20)}px PottaOne, sans-serif`; x.fillStyle = PALETTE.cream;
    x.fillText('配達', px + pw * 0.465, split + ph * 0.25);
    x.font = '22px AlfaSlabOne, serif'; x.fillStyle = PALETTE.cream; x.fillText('MADE IN JAPAN', px + pw * 0.5, py + ph - 19);
    rivets(x, px, py, pw, ph);
  });
  clipped(x, c, [0.04, 0.08, 0.48, 0.43], (px, py, pw, ph) => {
    x.fillStyle = PALETTE.red; x.fillRect(px, py, pw, ph);
    x.fillStyle = PALETTE.cream; x.fillRect(px, py, pw, ph * 0.13);
    x.fillStyle = PALETTE.tin; x.fillRect(px + pw * 0.25, py + ph * 0.30, pw * 0.50, ph * 0.45);
    x.fillStyle = PALETTE.ink; for (let i = 0; i < 6; i++) x.fillRect(px + pw * 0.29, py + ph * (0.35 + i * 0.06), pw * 0.42, 4);
    for (const xx of [px + pw * 0.16, px + pw * 0.84]) {
      x.fillStyle = PALETTE.tin; x.beginPath(); x.arc(xx, py + ph * 0.48, ph * 0.18, 0, Math.PI * 2); x.fill();
      x.fillStyle = PALETTE.mustard; x.beginPath(); x.arc(xx, py + ph * 0.48, ph * 0.11, 0, Math.PI * 2); x.fill();
    }
    x.font = '24px AlfaSlabOne, serif'; x.textAlign = 'center'; x.fillStyle = PALETTE.cream; x.fillText('TIN EXPRESS', px + pw / 2, py + ph * 0.88);
  });
  clipped(x, c, [0.52, 0.08, 0.96, 0.43], (px, py, pw, ph) => {
    x.fillStyle = PALETTE.cream; x.fillRect(px, py, pw, ph);
    x.fillStyle = PALETTE.tin; x.fillRect(px + pw * 0.06, py + ph * 0.10, pw * 0.88, ph * 0.78);
    x.fillStyle = PALETTE.navy; x.fillRect(px + pw * 0.10, py + ph * 0.15, pw * 0.80, ph * 0.68);
    line(x, px + pw / 2, py + ph * 0.15, px + pw / 2, py + ph * 0.83, PALETTE.tin, 5);
    x.fillStyle = PALETTE.cream; x.beginPath(); x.arc(px + pw * 0.62, py + ph * 0.58, ph * 0.13, 0, Math.PI * 2); x.fill();
    x.fillStyle = PALETTE.red; x.fillRect(px + pw * 0.51, py + ph * 0.43, pw * 0.22, ph * 0.08);
  });
  clipped(x, c, [0.04, 0.005, 0.96, 0.055], (px, py, pw, ph) => {
    x.fillStyle = PALETTE.cream; x.fillRect(px, py, pw, ph);
    x.fillStyle = PALETTE.red; x.fillRect(px, py + ph * 0.35, pw, ph * 0.16);
    x.fillStyle = PALETTE.navy; x.fillRect(px, py + ph * 0.58, pw, 3);
  });
  return c;
}
function cargoSheet() {
  const c = canvas(1024, 1024), x = c.getContext('2d');
  x.fillStyle = PALETTE.green; x.fillRect(0, 0, 1024, 1024);
  const sideRects = [[0.02, 0.36, 0.48, 0.97], [0.52, 0.36, 0.98, 0.97]];
  for (const r of sideRects) clipped(x, c, r, (px, py, pw, ph) => {
    x.fillStyle = PALETTE.green; x.fillRect(px, py, pw, ph);
    for (let i = 0; i < 9; i++) {
      const xx = px + i * pw / 8;
      x.fillStyle = shade(PALETTE.green, i % 2 ? 9 : -8); x.fillRect(xx, py, pw / 8, ph);
      line(x, xx, py, xx, py + ph, PALETTE.ink, 2);
    }
    x.fillStyle = PALETTE.tin; x.fillRect(px, py + 8, pw, 7); x.fillRect(px, py + ph - 15, pw, 7);
    // printed parcel window
    const wx = px + pw * 0.19, wy = py + ph * 0.11, ww = pw * 0.62, wh = ph * 0.30;
    x.fillStyle = PALETTE.tin; x.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
    x.fillStyle = PALETTE.cream; x.fillRect(wx, wy, ww, wh);
    for (const [bx, by, bw, bh, col] of [[0.08, 0.42, 0.34, 0.42, PALETTE.mustard], [0.42, 0.35, 0.30, 0.49, PALETTE.red], [0.30, 0.10, 0.38, 0.30, PALETTE.cream]]) {
      x.fillStyle = col; x.fillRect(wx + ww * bx, wy + wh * by, ww * bw, wh * bh);
      x.strokeStyle = PALETTE.ink; x.lineWidth = 3; x.strokeRect(wx + ww * bx, wy + wh * by, ww * bw, wh * bh);
      line(x, wx + ww * (bx + bw / 2), wy + wh * by, wx + ww * (bx + bw / 2), wy + wh * (by + bh), PALETTE.ink, 2);
    }
    // red lithographed delivery label, with Potta One as on the toy box
    const ly = py + ph * 0.52;
    x.fillStyle = PALETTE.red; x.fillRect(px + pw * 0.07, ly, pw * 0.86, ph * 0.31);
    x.strokeStyle = PALETTE.cream; x.lineWidth = 5; x.strokeRect(px + pw * 0.10, ly + 8, pw * 0.80, ph * 0.31 - 16);
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = PALETTE.cream;
    x.font = `${Math.round(pw * 0.19)}px PottaOne, sans-serif`; x.fillText('ブリキ便', px + pw / 2, ly + ph * 0.15);
    x.font = '22px AlfaSlabOne, serif'; x.fillText('TIN TOY DELIVERY', px + pw / 2, ly + ph * 0.27);
    rivets(x, px, py, pw, ph);
  });
  for (const [ri, r] of [[0, [0.02, 0.03, 0.48, 0.31]], [1, [0.52, 0.03, 0.98, 0.31]]].map(v => v)) clipped(x, c, r, (px, py, pw, ph) => {
    x.fillStyle = PALETTE.green; x.fillRect(px, py, pw, ph);
    for (let xx = px; xx < px + pw; xx += 42) line(x, xx, py, xx, py + ph, shade(PALETTE.green, -22), 2);
    x.strokeStyle = PALETTE.cream; x.lineWidth = 5; x.strokeRect(px + 16, py + 16, pw - 32, ph - 32);
    x.fillStyle = PALETTE.cream; x.textAlign = 'center'; x.font = '38px PottaOne, sans-serif'; x.fillText('ブリキ便', px + pw / 2, py + ph * 0.48);
    x.font = '18px AlfaSlabOne, serif'; x.fillText(ri ? 'FRAGILE' : 'BURIKI BIN', px + pw / 2, py + ph * 0.72);
  });
  return c;
}
function houseSheet(base, sign, brick, roofColor, occupant) {
  const c = canvas(1024, 1024), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, 1024, 1024);
  const front = [0.02, 0.34, 0.48, 0.97], back = [0.52, 0.34, 0.98, 0.97];
  for (const [r, isFront] of [[front, true], [back, false]]) clipped(x, c, r, (px, py, pw, ph) => {
    x.fillStyle = base; x.fillRect(px, py, pw, ph); wallCourses(x, px, py, pw, ph, brick);
    const sy = py + ph * 0.08;
    x.fillStyle = PALETTE.cream; x.fillRect(px + pw * 0.18, sy, pw * 0.64, ph * 0.16);
    x.strokeStyle = PALETTE.red; x.lineWidth = 6; x.strokeRect(px + pw * 0.18, sy, pw * 0.64, ph * 0.16);
    x.fillStyle = PALETTE.ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `${Math.round(pw * 0.13)}px ShipporiAntiqueB1, sans-serif`;
    x.fillText(sign, px + pw / 2, sy + ph * 0.085);
    drawWindow(x, px + pw * 0.24, py + ph * 0.42, pw * 0.25, ph * 0.22, isFront ? occupant : '');
    drawWindow(x, px + pw * 0.75, py + ph * 0.42, pw * 0.25, ph * 0.22, '');
    const dx = px + pw * 0.40, dy = py + ph * 0.67, dw = pw * 0.20, dh = ph * 0.30;
    x.fillStyle = PALETTE.green; x.fillRect(dx, dy, dw, dh); x.strokeStyle = PALETTE.ink; x.lineWidth = 4; x.strokeRect(dx, dy, dw, dh);
    x.fillStyle = PALETTE.tin; x.beginPath(); x.arc(dx + dw * 0.78, dy + dh * 0.52, 4, 0, Math.PI * 2); x.fill();
    x.fillStyle = PALETTE.red; x.fillRect(px, py + ph - 13, pw, 13);
  });
  for (const r of [[0.02, 0.02, 0.32, 0.30], [0.34, 0.02, 0.64, 0.30]]) clipped(x, c, r, (px, py, pw, ph) => {
    x.fillStyle = base; x.fillRect(px, py, pw, ph); wallCourses(x, px, py, pw, ph, brick);
    drawWindow(x, px + pw * 0.50, py + ph * 0.46, pw * 0.38, ph * 0.42, '');
    x.fillStyle = PALETTE.red; x.fillRect(px, py + ph - 9, pw, 9);
  });
  clipped(x, c, [0.66, 0.02, 0.98, 0.30], (px, py, pw, ph) => {
    x.fillStyle = roofColor; x.fillRect(px, py, pw, ph);
    for (let yy = py + 18; yy < py + ph; yy += 28) {
      line(x, px, yy, px + pw, yy, PALETTE.ink, 3);
      for (let xx = px + ((yy / 28) % 2) * 18; xx < px + pw; xx += 36) line(x, xx, yy, xx, yy + 28, PALETTE.ink, 2);
    }
    x.fillStyle = PALETTE.tin; x.fillRect(px, py, pw, 6);
  });
  return c;
}

export function makeTextPanel(THREE, { w = 512, h = 256, base = PALETTE.cream, border = PALETTE.red, text = '', sub = '', ink = PALETTE.ink, font = 74 }) {
  const c = canvas(w, h), x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  x.strokeStyle = border; x.lineWidth = Math.max(8, h * 0.045); x.strokeRect(x.lineWidth / 2, x.lineWidth / 2, w - x.lineWidth, h - x.lineWidth);
  x.strokeStyle = ink; x.lineWidth = 2; x.strokeRect(22, 22, w - 44, h - 44);
  x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `${font}px PottaOne, sans-serif`;
  x.fillText(text, w / 2 + 0.8, h * (sub ? 0.42 : 0.52) - 0.5);
  if (sub) { x.font = `${Math.round(font * 0.34)}px ShipporiAntiqueB1, sans-serif`; x.fillText(sub, w / 2, h * 0.76); }
  const t = tex(THREE, c, false); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
// printed feather scallops for the wind-up hen (Opus r11 S3); the red band and rules below row 340 stay for comb/wattle UVs
function henSheet() {
  const c = lithoBase({ base: PALETTE.cream, stripe: PALETTE.red, accent: PALETTE.mustard, label: '', maker: 'WIND-UP' }), x = c.getContext('2d');
  x.fillStyle = PALETTE.cream; x.fillRect(0, 0, 512, 340);
  const cols = [PALETTE.mustard, PALETTE.red, PALETTE.navy, PALETTE.green];
  for (let row = 15; row >= 0; row--) for (let col = -1; col < 13; col++) {
    const cx = col * 44 + (row % 2) * 22, cy = 8 + row * 20;
    x.fillStyle = cols[(row >> 2) % 4]; x.beginPath(); x.arc(cx, cy, 24, 0, Math.PI); x.fill();
    x.strokeStyle = PALETTE.ink; x.lineWidth = 2.5; x.beginPath(); x.arc(cx + 0.7, cy - 0.4, 24, 0, Math.PI); x.stroke();
  }
  return c;
}
export function makeLithoKit(THREE) {
  const metalPrint = tex(THREE, tinPbrCanvas(true), true); metalPrint.colorSpace = THREE.NoColorSpace;
  const metalBare = tex(THREE, tinPbrCanvas(false), true); metalBare.colorSpace = THREE.NoColorSpace;
  const sheets = {
    body: tex(THREE, lithoBase({ base: PALETTE.red, stripe: PALETTE.cream, accent: PALETTE.navy, label: '配達', maker: 'TIN TOY DELIVERY' })),
    cab: tex(THREE, cabSheet()),
    cargo: tex(THREE, cargoSheet()),
    houseA: tex(THREE, houseSheet(PALETTE.cream, '八百屋', false, PALETTE.green, 'person')),
    houseB: tex(THREE, houseSheet(PALETTE.mustard, '文具店', true, PALETTE.red, 'cat')),
    houseC: tex(THREE, houseSheet(PALETTE.navy, '牛乳店', false, PALETTE.green, 'person')),
    houseD: tex(THREE, houseSheet(PALETTE.green, 'パン屋', false, PALETTE.mustard, 'cat')),
    parcel: tex(THREE, lithoBase({ base: PALETTE.cream, stripe: PALETTE.mustard, accent: PALETTE.red, label: '荷物', maker: 'PARCEL' })),
    hen: tex(THREE, henSheet()),
    top: tex(THREE, lithoBase({ base: PALETTE.mustard, stripe: PALETTE.red, accent: PALETTE.navy, label: 'こま', maker: 'SPINNING' })),
    tree: tex(THREE, lithoBase({ base: PALETTE.green, stripe: shade(PALETTE.green, 18), accent: PALETTE.cream, label: '', maker: 'PRESSED TIN' })),
    fence: tex(THREE, lithoBase({ base: PALETTE.red, stripe: PALETTE.cream, accent: PALETTE.navy, label: '', maker: 'TOY FENCE' })),
  };
  for (const t of Object.values(sheets)) t.flipY = false;
  const mats = {};
  const metalCache = {};
  const phys = (key, opt) => physical(THREE, sheets[key], metalCache[key] ||= metalFromSheet(THREE, sheets[key].image), opt);
  for (const [key, matName] of Object.entries({
    M_TinPrintBody: 'body', M_TinPrintCab: 'cab', M_TinPrintCargo: 'cargo',
    M_TinPrintHouseA: 'houseA', M_TinPrintHouseB: 'houseB', M_TinPrintHouseC: 'houseC', M_TinPrintHouseD: 'houseD',
    M_TinPrintParcel: 'parcel', M_TinPrintSign: 'cab', M_TinPrintHen: 'hen', M_TinPrintTop: 'top',
    M_TinPrintFence: 'fence', M_TinPrintTree: 'tree',
  })) mats[key] = phys(matName);
  mats.M_TinPlain = new THREE.MeshPhysicalMaterial({ color: PALETTE.tin, metalness: 1, metalnessMap: metalBare, roughness: 1, roughnessMap: metalBare, clearcoat: 1, clearcoatRoughness: 0.10, envMapIntensity: 1.0 });
  mats.M_Rubber = new THREE.MeshPhysicalMaterial({ color: PALETTE.ink, metalness: 0, roughness: 0.82, clearcoat: 0.05, envMapIntensity: 0.22 });
  mats.M_Celluloid = new THREE.MeshPhysicalMaterial({ color: PALETTE.mustard, metalness: 0, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06, transparent: true, opacity: 0.82, envMapIntensity: 0.7 });
  mats.M_Ink = new THREE.MeshPhysicalMaterial({ color: PALETTE.ink, metalness: 0, roughness: 0.58, clearcoat: 0.2 });
  mats.__textures = Object.values(sheets);

  // tabletop wood: long plank grain, printed by hand-drawn strokes rather than a photographic image.
  const wc = canvas(1024, 512), wx = wc.getContext('2d');
  wx.fillStyle = PALETTE.wood; wx.fillRect(0, 0, 1024, 512);
  for (let y = 0; y < 512; y += 86) {
    wx.fillStyle = shade(PALETTE.wood, (y / 86) % 2 ? 10 : -7); wx.fillRect(0, y, 1024, 86);
    wx.fillStyle = shade(PALETTE.wood, -38); wx.fillRect(0, y, 1024, 4);
    for (let i = 0; i < 22; i++) {
      wx.strokeStyle = shade(PALETTE.wood, -24 + (i % 5) * 8); wx.lineWidth = 1 + (i % 2);
      wx.beginPath();
      const yy = y + 12 + ((i * 31 + y) % 62);
      wx.moveTo(-20, yy);
      for (let xx = 0; xx <= 1040; xx += 90) wx.lineTo(xx, yy + Math.sin((xx + i * 19) * 0.025) * 4);
      wx.stroke();
    }
  }
  const wood = tex(THREE, wc, true);

  // printed road mat: a cream play mat with navy roads and red printed traffic marks.
  const rc = canvas(1024, 1024), rx = rc.getContext('2d');
  rx.fillStyle = PALETTE.cream; rx.fillRect(0, 0, 1024, 1024);
  rx.strokeStyle = PALETTE.red; rx.lineWidth = 18; rx.strokeRect(20, 20, 984, 984);
  // printed-mat details (style doc §5.3: no large unprinted faces): park, rail line, paper grain
  rx.fillStyle = '#2f5d46'; rx.fillRect(560, 330, 170, 120); rx.strokeStyle = PALETTE.ink; rx.lineWidth = 4; rx.strokeRect(560, 330, 170, 120);
  for (let i = 0; i < 12; i++) { rx.fillStyle = i % 2 ? PALETTE.mustard : '#6f9a5a'; rx.beginPath(); rx.arc(580 + (i % 6) * 26, 360 + Math.floor(i / 6) * 50 + (i % 3) * 6, 9, 0, Math.PI * 2); rx.fill(); }
  rx.fillStyle = PALETTE.ink; rx.font = '22px ShipporiAntiqueB1, sans-serif'; rx.textAlign = 'center'; rx.fillText('こうえん', 645, 445);
  rx.strokeStyle = PALETTE.ink; rx.lineWidth = 3; for (let xx = 120; xx < 905; xx += 22) { rx.beginPath(); rx.moveTo(xx, 892); rx.lineTo(xx, 916); rx.stroke(); }
  rx.strokeStyle = '#d9a520'; rx.lineWidth = 5; for (const yy of [898, 910]) { rx.beginPath(); rx.moveTo(110, yy); rx.lineTo(915, yy); rx.stroke(); }
  { let sd = 9; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647; rx.fillStyle = '#b9a57c'; rx.globalAlpha = 0.18; for (let i = 0; i < 2500; i++) rx.fillRect(rnd() * 1024, rnd() * 1024, 2, 2);
    // printed grass tufts on a staggered 64px grid, only in the cream blocks and the top/bottom bands (Opus r7 S3)
    rx.globalAlpha = 1; rx.strokeStyle = '#2f5d46'; rx.lineWidth = 3;
    const tuftOk = (gx, gy) => ((gx >= 215 && gx <= 450) || (gx >= 550 && gx <= 740)) && gy >= 300 && gy <= 735 && !(gx >= 556 && gx <= 734 && gy >= 326 && gy <= 454) || (gy >= 130 && gy <= 200 && gx >= 110 && gx <= 915) || (gy >= 830 && gy <= 875 && gx >= 110 && gx <= 915);
    for (let row = 0; row * 64 < 1024; row++) for (let col = 0; col * 64 < 1024; col++) {
      const gx = col * 64 + (row % 2) * 32 + (rnd() - 0.5) * 12, gy = row * 64 + 20 + (rnd() - 0.5) * 12;
      if (!tuftOk(gx, gy)) continue;
      rx.beginPath(); rx.moveTo(gx, gy); rx.lineTo(gx - 5, gy - 10); rx.moveTo(gx, gy); rx.lineTo(gx, gy - 12); rx.moveTo(gx, gy); rx.lineTo(gx + 5, gy - 10); rx.stroke();
    }
    rx.globalAlpha = 1; }
  rx.lineCap = 'round'; rx.lineJoin = 'round';
  // plate misregistration: a faint navy pass offset (+2,-1) under the roads
  rx.save(); rx.globalAlpha = 0.3; rx.translate(2, -1); rx.strokeStyle = PALETTE.navy; rx.lineWidth = 82;
  for (const pts of [[[130, 250], [890, 250]], [[165, 250], [165, 785], [790, 785]], [[500, 250], [500, 785]], [[790, 250], [790, 785]]]) { rx.beginPath(); rx.moveTo(...pts[0]); for (const q of pts.slice(1)) rx.lineTo(...q); rx.stroke(); }
  rx.restore();
  rx.strokeStyle = PALETTE.navy; rx.lineWidth = 82; rx.lineCap = 'round'; rx.lineJoin = 'round';
  rx.beginPath(); rx.moveTo(130, 250); rx.lineTo(890, 250); rx.stroke();
  rx.beginPath(); rx.moveTo(165, 250); rx.lineTo(165, 785); rx.lineTo(790, 785); rx.stroke();
  rx.beginPath(); rx.moveTo(500, 250); rx.lineTo(500, 785); rx.stroke();
  rx.beginPath(); rx.moveTo(790, 250); rx.lineTo(790, 785); rx.stroke();
  rx.strokeStyle = PALETTE.cream; rx.lineWidth = 7; rx.setLineDash([34, 28]);
  for (const [x1, y1, x2, y2] of [[130, 250, 890, 250], [165, 250, 165, 785], [165, 785, 790, 785], [500, 250, 500, 785], [790, 250, 790, 785]]) {
    rx.beginPath(); rx.moveTo(x1, y1); rx.lineTo(x2, y2); rx.stroke();
  }
  rx.setLineDash([]);
  // cream zebra crossings beside the junctions
  rx.fillStyle = PALETTE.cream;
  for (const [jx, jy] of [[165, 250], [500, 250], [790, 250], [500, 785], [790, 785], [165, 785]]) for (let b = 0; b < 5; b++) rx.fillRect(jx + 52 + b * 0, jy - 30 + b * 13, 34, 8);
  rx.fillStyle = PALETTE.red; rx.font = '42px ShipporiAntiqueB1, sans-serif'; rx.textAlign = 'center';
  rx.fillText('おもちゃのまち', 512, 92);
  // quarter-fold creases of a paper play mat
  for (const [x1, y1, x2, y2] of [[512, 0, 512, 1024], [0, 512, 1024, 512]]) {
    rx.globalAlpha = 0.45; rx.strokeStyle = '#fff8e4'; rx.lineWidth = 3; rx.beginPath(); rx.moveTo(x1, y1); rx.lineTo(x2, y2); rx.stroke();
    rx.globalAlpha = 0.28; rx.strokeStyle = '#8f7a55'; rx.lineWidth = 2; rx.beginPath(); rx.moveTo(x1 + (x1 === x2 ? 3 : 0), y1 + (y1 === y2 ? 3 : 0)); rx.lineTo(x2 + (x1 === x2 ? 3 : 0), y2 + (y1 === y2 ? 3 : 0)); rx.stroke();
  }
  rx.globalAlpha = 1;
  const road = tex(THREE, rc, false); road.wrapS = road.wrapT = THREE.ClampToEdgeWrapping;

  // plaster/shoji room wall: large quiet shapes meant to sit several metres behind the toys.
  const bc = canvas(1024, 512), bx = bc.getContext('2d');
  bx.fillStyle = '#d7c1a0'; bx.fillRect(0, 0, 1024, 512);
  bx.fillStyle = '#cfb692'; bx.fillRect(0, 410, 1024, 102);
  // faint plaster unevenness, printed as low-contrast hand-made patches
  bx.globalAlpha = 0.10; bx.fillStyle = '#efe4c8';
  for (let i = 0; i < 38; i++) bx.fillRect((i * 173) % 1024, (i * 91) % 380, 80 + (i % 5) * 25, 22 + (i % 4) * 12);
  bx.globalAlpha = 1;
  // shoji window: wood frame, cream paper panes and regular lattice
  const sx = 96, sy = 62, sw = 330, sh = 285;
  bx.fillStyle = '#6f472c'; bx.fillRect(sx - 14, sy - 14, sw + 28, sh + 28);
  bx.fillStyle = '#f3ead2'; bx.fillRect(sx, sy, sw, sh);
  bx.fillStyle = '#fff5d8'; bx.fillRect(sx + 18, sy + 18, sw - 36, sh - 36);
  bx.strokeStyle = '#7a5133'; bx.lineWidth = 8; bx.strokeRect(sx, sy, sw, sh);
  bx.lineWidth = 5;
  for (let i = 1; i < 5; i++) { bx.beginPath(); bx.moveTo(sx + sw * i / 5, sy); bx.lineTo(sx + sw * i / 5, sy + sh); bx.stroke(); }
  for (let i = 1; i < 4; i++) { bx.beginPath(); bx.moveTo(sx, sy + sh * i / 4); bx.lineTo(sx + sw, sy + sh * i / 4); bx.stroke(); }
  // warm window-light patch falling across plaster
  bx.globalAlpha = 0.34; bx.fillStyle = '#fff0bd';
  bx.beginPath(); bx.moveTo(455, 84); bx.lineTo(690, 116); bx.lineTo(735, 355); bx.lineTo(480, 326); bx.closePath(); bx.fill();
  bx.globalAlpha = 1;
  // fusuma panels at right with quiet ink rails
  for (const xx of [716, 830, 944]) {
    bx.fillStyle = '#c8ad88'; bx.fillRect(xx, 78, 108, 330);
    bx.strokeStyle = '#6f472c'; bx.lineWidth = 6; bx.strokeRect(xx, 78, 108, 330);
    bx.fillStyle = '#8a5a35'; bx.fillRect(xx, 394, 108, 14);
  }
  bx.fillStyle = '#6f472c'; bx.fillRect(0, 414, 1024, 16);
  // pre-softened (macro-photo depth even on the LOW tier, which has no Bokeh)
  const sm = canvas(256, 128), smx = sm.getContext('2d'); smx.imageSmoothingQuality = 'high'; smx.drawImage(bc, 0, 0, 256, 128);
  const bb = canvas(1024, 512), bbx = bb.getContext('2d'); bbx.imageSmoothingQuality = 'high'; bbx.drawImage(sm, 0, 0, 1024, 512);
  const wall = tex(THREE, bb, true);

  return { materials: mats, textures: sheets, wood, road, wall, palette: PALETTE, shade };
}
