import * as THREE from 'three';
import { PALETTE, alpha } from './palette.js';

export const SHEET_W = 0.36;
export const SHEET_H = 0.24;
export const PLAY_W = 0.29;
export const LOGICAL_SCALE = PLAY_W / 2;
export const TEX_W = 1024;
export const TEX_H = 680;

export function logicalToWorldX(x) { return x * PLAY_W / 2; }
export function logicalToWorldY(y) { return y * LOGICAL_SCALE; }

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w = TEX_W, h = TEX_H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function canvasTexture(c) {
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function fibres(ctx, w, h, seed, strength = 1) {
  const rnd = mulberry(seed);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  for (let i = 0; i < 850 * strength; i++) {
    const x = rnd() * w;
    const y = rnd() * h;
    const len = 4 + rnd() * 18;
    const angle = (rnd() - 0.5) * 0.55;
    ctx.strokeStyle = rnd() > 0.45 ? alpha(PALETTE.sky, 0.035 + rnd() * 0.035) : alpha(PALETTE.front, 0.025 + rnd() * 0.04);
    ctx.lineWidth = 0.45 + rnd() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
    ctx.stroke();
  }
  for (let i = 0; i < 90 * strength; i++) {
    ctx.fillStyle = alpha(PALETTE.sky, 0.025 + rnd() * 0.03);
    ctx.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  ctx.restore();
}

function cx(x) { return TEX_W / 2 + logicalToWorldX(x) / SHEET_W * TEX_W; }
function cy(y) { return TEX_H / 2 - logicalToWorldY(y) / SHEET_H * TEX_H; }
function cw(x) { return x * (PLAY_W / 2) / SHEET_W * TEX_W; }
function ch(y) { return y * LOGICAL_SCALE / SHEET_H * TEX_H; }

function bottomBand(ctx, h, amount = 16) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = alpha(PALETTE.front, 0.22);
  ctx.fillRect(0, h - amount, TEX_W, amount);
  ctx.restore();
}

export function makeSkyTexture(seed = 11) {
  const c = canvas();
  const ctx = c.getContext('2d');
  ctx.fillStyle = PALETTE.sky;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  fibres(ctx, TEX_W, TEX_H, seed, 1.2);

  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(TEX_W * 0.87, TEX_H * 0.10, 35, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = alpha(PALETTE.far, 0.32);
  ctx.beginPath();
  ctx.ellipse(TEX_W * 0.24, TEX_H * 0.22, 72, 14, -0.04, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(TEX_W * 0.31, TEX_H * 0.25, 54, 11, 0.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = alpha(PALETTE.lamp, 0.32);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(TEX_W * 0.87, TEX_H * 0.10, 35, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
  return canvasTexture(c);
}

export function makeMountainTexture(seed = 21) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  const ridge = [
    [0, 0.56], [0.08, 0.43], [0.16, 0.51], [0.25, 0.34], [0.34, 0.53],
    [0.45, 0.41], [0.55, 0.55], [0.66, 0.32], [0.76, 0.49], [0.86, 0.39], [1, 0.57]
  ];
  ctx.beginPath();
  ctx.moveTo(0, TEX_H);
  for (const [x, y] of ridge) ctx.lineTo(x * TEX_W, y * TEX_H);
  ctx.lineTo(TEX_W, TEX_H);
  ctx.closePath();
  ctx.fillStyle = PALETTE.far;
  ctx.fill();

  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = alpha(PALETTE.sky, 0.78);
  for (const peak of [[0.25, 0.34], [0.66, 0.32], [0.86, 0.39]]) {
    const x = peak[0] * TEX_W;
    const y = peak[1] * TEX_H;
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 48);
    ctx.lineTo(x, y + 4);
    ctx.lineTo(x + 38, y + 52);
    ctx.lineTo(x + 13, y + 39);
    ctx.lineTo(x - 8, y + 52);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.strokeStyle = alpha(PALETTE.lamp, 0.26);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ridge.forEach(([x, y], i) => {
    const px = x * TEX_W;
    const py = y * TEX_H + (rnd() - 0.5) * 2;
    i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
  });
  ctx.stroke();
  fibres(ctx, TEX_W, TEX_H, seed + 5, 0.75);
  bottomBand(ctx, TEX_H, 18);
  return canvasTexture(c);
}

function pine(ctx, x, base, height, width, colour) {
  ctx.fillStyle = colour;
  ctx.fillRect(x - width * 0.045, base - height * 0.17, width * 0.09, height * 0.17);
  for (let i = 0; i < 4; i++) {
    const yy = base - height * (0.12 + i * 0.2);
    const ww = width * (1 - i * 0.16);
    ctx.beginPath();
    ctx.moveTo(x - ww / 2, yy);
    ctx.lineTo(x, yy - height * 0.27);
    ctx.lineTo(x + ww / 2, yy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = alpha(PALETTE.sky, 0.36);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - width * 0.32, base - height * 0.35);
  ctx.lineTo(x, base - height * 0.58);
  ctx.stroke();
}

export function makeForestTexture(seed = 31) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  ctx.fillStyle = PALETTE.mid;
  ctx.beginPath();
  ctx.moveTo(0, TEX_H);
  ctx.lineTo(0, TEX_H * 0.63);
  for (let x = 0; x <= TEX_W; x += 52) {
    ctx.lineTo(x + 26, TEX_H * (0.59 + rnd() * 0.05));
    ctx.lineTo(x + 52, TEX_H * (0.63 + rnd() * 0.03));
  }
  ctx.lineTo(TEX_W, TEX_H);
  ctx.closePath();
  ctx.fill();

  for (let i = 0; i < 34; i++) {
    const x = -20 + rnd() * (TEX_W + 40);
    const base = TEX_H * (0.68 + rnd() * 0.18);
    const height = TEX_H * (0.2 + rnd() * 0.25);
    const width = 34 + rnd() * 42;
    pine(ctx, x, base, height, width, PALETTE.mid);
  }
  fibres(ctx, TEX_W, TEX_H, seed + 3, 0.8);
  bottomBand(ctx, TEX_H, 20);
  return canvasTexture(c);
}

function eraseWindow(ctx, x, y, w, h, type) {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  if (type === 'snowflake') {
    ctx.arc(x, y, h * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = 'round';
    ctx.lineWidth = h * 0.18;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * w * 0.42, y - Math.sin(a) * w * 0.42);
      ctx.lineTo(x + Math.cos(a) * w * 0.42, y + Math.sin(a) * w * 0.42);
      ctx.stroke();
    }
  } else if (type === 'tile') {
    ctx.moveTo(x - w * 0.46, y + h * 0.4);
    ctx.lineTo(x - w * 0.34, y - h * 0.34);
    ctx.lineTo(x, y - h * 0.52);
    ctx.lineTo(x + w * 0.34, y - h * 0.34);
    ctx.lineTo(x + w * 0.46, y + h * 0.4);
    ctx.closePath();
    ctx.fill();
  } else {
    const r = h * 0.16;
    ctx.moveTo(x - w * 0.43, y + h * 0.42);
    ctx.lineTo(x - w * 0.43, y - h * 0.25);
    ctx.quadraticCurveTo(x, y - h * 0.62 - r, x + w * 0.43, y - h * 0.25);
    ctx.lineTo(x + w * 0.43, y + h * 0.42);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function refillLattice(ctx, x, y, w, h, type) {
  if (type === 'snowflake') return;
  ctx.save();
  ctx.strokeStyle = alpha(PALETTE.near, 0.96);
  ctx.lineWidth = Math.max(2, h * 0.08);
  ctx.lineCap = 'square';
  ctx.beginPath();
  ctx.moveTo(x, y - h * 0.42);
  ctx.lineTo(x, y + h * 0.42);
  ctx.moveTo(x - w * 0.38, y);
  ctx.lineTo(x + w * 0.38, y);
  ctx.stroke();
  ctx.restore();
}

function house(ctx, x0, baseY, width, height, roof, rnd) {
  const x = cx(x0);
  const yBase = cy(baseY);
  const w = cw(width);
  const h = ch(height);
  const yTop = yBase - h;
  ctx.fillStyle = PALETTE.near;
  ctx.fillRect(x - w / 2, yTop + ch(0.07), w, h - ch(0.07));
  ctx.beginPath();
  if (roof === 'gable') {
    ctx.moveTo(x - w * 0.58, yTop + ch(0.1));
    ctx.lineTo(x, yTop - ch(0.08 + rnd() * 0.03));
    ctx.lineTo(x + w * 0.58, yTop + ch(0.1));
  } else {
    ctx.moveTo(x - w * 0.55, yTop + ch(0.1));
    ctx.lineTo(x - w * 0.42, yTop - ch(0.03));
    ctx.lineTo(x + w * 0.5, yTop - ch(0.01));
    ctx.lineTo(x + w * 0.6, yTop + ch(0.1));
  }
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = alpha(PALETTE.sky, 0.88);
  ctx.lineWidth = Math.max(4, ch(0.018));
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.48, yTop + ch(0.075));
  if (roof === 'gable') {
    ctx.lineTo(x, yTop - ch(0.055));
    ctx.lineTo(x + w * 0.48, yTop + ch(0.075));
  } else {
    ctx.lineTo(x - w * 0.38, yTop - ch(0.01));
    ctx.lineTo(x + w * 0.44, yTop + ch(0.01));
  }
  ctx.stroke();

  ctx.strokeStyle = alpha(PALETTE.lamp, 0.22);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, yTop + ch(0.09));
  ctx.lineTo(x + w * 0.5, yTop + ch(0.09));
  ctx.stroke();
}

export function makeVillageTexture(bricks, seed = 41) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  const houses = [
    [-0.79, 0.02, 0.31, 0.48, 'gable'], [-0.52, 0.00, 0.34, 0.57, 'shed'],
    [-0.22, 0.01, 0.35, 0.49, 'gable'], [0.08, 0.00, 0.37, 0.61, 'gable'],
    [0.39, 0.01, 0.33, 0.52, 'shed'], [0.67, 0.00, 0.35, 0.58, 'gable'],
    [0.9, 0.01, 0.26, 0.44, 'shed']
  ];
  for (const hspec of houses) house(ctx, ...hspec, rnd);

  ctx.fillStyle = PALETTE.near;
  for (let i = 0; i < 13; i++) {
    const x = cx(-0.93 + i * 0.155);
    const base = cy(0.02 + rnd() * 0.03);
    const height = ch(0.16 + rnd() * 0.1);
    pine(ctx, x, base, height, 28 + rnd() * 18, PALETTE.near);
  }

  for (const b of bricks) {
    const x = cx(b.x);
    const y = cy(b.y);
    const w = cw(b.w * 0.82);
    const h = ch(b.h * 0.82);
    eraseWindow(ctx, x, y, w, h, b.type);
    refillLattice(ctx, x, y, w, h, b.type);
  }

  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = alpha(PALETTE.sky, 0.55);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * TEX_W;
    const y = TEX_H * (0.38 + rnd() * 0.36);
    ctx.beginPath();
    ctx.ellipse(x, y, 2 + rnd() * 8, 1 + rnd() * 3, rnd(), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  fibres(ctx, TEX_W, TEX_H, seed + 4, 0.95);
  bottomBand(ctx, TEX_H, 18);
  return canvasTexture(c);
}

export function makeNearTexture(seed = 51) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  ctx.fillStyle = PALETTE.near;
  ctx.beginPath();
  ctx.moveTo(0, TEX_H);
  ctx.lineTo(0, TEX_H * 0.84);
  for (let x = 0; x <= TEX_W; x += 70) {
    ctx.quadraticCurveTo(x + 35, TEX_H * (0.77 + rnd() * 0.04), x + 70, TEX_H * (0.84 + rnd() * 0.025));
  }
  ctx.lineTo(TEX_W, TEX_H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = alpha(PALETTE.front, 0.92);
  for (let i = 0; i < 12; i++) {
    if (i >= 4 && i <= 7) continue;
    const x = TEX_W * (0.04 + i * 0.083);
    const y = TEX_H * (0.73 + (i % 2) * 0.018);
    ctx.fillRect(x - 4, y, 8, TEX_H * 0.18);
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 3);
    ctx.lineTo(x, y - 9);
    ctx.lineTo(x + 6, y + 3);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(0, TEX_H * 0.78, TEX_W * 0.33, 7);
  ctx.fillRect(TEX_W * 0.67, TEX_H * 0.78, TEX_W * 0.33, 7);
  ctx.fillRect(0, TEX_H * 0.84, TEX_W * 0.28, 6);
  ctx.fillRect(TEX_W * 0.72, TEX_H * 0.84, TEX_W * 0.28, 6);

  ctx.strokeStyle = alpha(PALETTE.lamp, 0.18);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, TEX_H * 0.84);
  for (let x = 0; x <= TEX_W; x += 70) ctx.lineTo(x, TEX_H * (0.82 + (x % 140 ? 0.015 : 0)));
  ctx.stroke();
  fibres(ctx, TEX_W, TEX_H, seed, 0.9);
  bottomBand(ctx, TEX_H, 20);
  return canvasTexture(c);
}

export function makeFrameTexture(seed = 61) {
  const c = canvas();
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  ctx.fillStyle = PALETTE.front;
  ctx.fillRect(0, 0, TEX_W, TEX_H);
  fibres(ctx, TEX_W, TEX_H, seed, 1.05);

  const left = TEX_W * 0.055;
  const right = TEX_W * 0.945;
  const top = TEX_H * 0.065;
  const bottom = TEX_H * 0.925;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  const steps = 18;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    ctx.lineTo(left + (right - left) * t, top + (rnd() - 0.5) * 5);
  }
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    ctx.lineTo(right + (rnd() - 0.5) * 5, top + (bottom - top) * t);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    ctx.lineTo(left + (right - left) * t, bottom + (rnd() - 0.5) * 5);
  }
  for (let i = steps; i >= 0; i--) {
    const t = i / steps;
    ctx.lineTo(left + (rnd() - 0.5) * 5, top + (bottom - top) * t);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = alpha(PALETTE.lamp, 0.24);
  ctx.lineWidth = 2;
  ctx.strokeRect(left + 2, top + 2, right - left - 4, bottom - top - 4);
  ctx.fillStyle = alpha(PALETTE.sky, 0.08);
  ctx.fillRect(0, 0, TEX_W, 8);
  return canvasTexture(c);
}

function irregularRect(ctx, x, y, w, h, jitter, rnd) {
  ctx.beginPath();
  ctx.moveTo(x + rnd() * jitter, y + rnd() * jitter);
  ctx.lineTo(x + w - rnd() * jitter, y + rnd() * jitter);
  ctx.lineTo(x + w - rnd() * jitter, y + h - rnd() * jitter);
  ctx.lineTo(x + rnd() * jitter, y + h - rnd() * jitter);
  ctx.closePath();
}

export function makeBrickTexture(type, seed = 1) {
  const w = 180;
  const h = 96;
  const c = canvas(w, h);
  const ctx = c.getContext('2d');
  const rnd = mulberry(seed);
  const base = type === 'snowflake' ? PALETTE.front : PALETTE.near;
  ctx.fillStyle = base;
  if (type === 'tile') {
    ctx.beginPath();
    ctx.moveTo(8 + rnd() * 3, h - 8);
    ctx.lineTo(15, 27);
    ctx.lineTo(w / 2, 7 + rnd() * 3);
    ctx.lineTo(w - 15, 27);
    ctx.lineTo(w - 8, h - 8);
    ctx.closePath();
    ctx.fill();
  } else if (type === 'snowflake') {
    irregularRect(ctx, 9, 9, w - 18, h - 18, 4, rnd);
    ctx.fill();
  } else {
    irregularRect(ctx, 7, 10, w - 14, h - 20, 4, rnd);
    ctx.fill();
  }

  fibres(ctx, w, h, seed + 100, 0.65);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  if (type === 'shutter') {
    ctx.strokeStyle = alpha(PALETTE.mid, 0.72);
    ctx.lineWidth = 4;
    for (let y = 27; y < h - 15; y += 15) {
      ctx.beginPath();
      ctx.moveTo(20, y);
      ctx.lineTo(w - 20, y + (rnd() - 0.5) * 2);
      ctx.stroke();
    }
  } else if (type === 'tile') {
    ctx.fillStyle = alpha(PALETTE.sky, 0.92);
    ctx.beginPath();
    ctx.moveTo(18, 28);
    ctx.lineTo(w / 2, 11);
    ctx.lineTo(w - 18, 28);
    ctx.lineTo(w - 30, 34);
    ctx.lineTo(w / 2, 20);
    ctx.lineTo(30, 35);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = alpha(PALETTE.mid, 0.65);
    ctx.lineWidth = 3;
    for (let x = 42; x < w - 25; x += 30) {
      ctx.beginPath();
      ctx.moveTo(x, 32);
      ctx.lineTo(x + 8, h - 15);
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = alpha(PALETTE.mid, 0.8);
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    const x0 = w / 2;
    const y0 = h / 2;
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const x1 = x0 + Math.cos(a) * 29;
      const y1 = y0 + Math.sin(a) * 29;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x0 + Math.cos(a) * 17, y0 + Math.sin(a) * 17);
      ctx.lineTo(x0 + Math.cos(a + 0.42) * 25, y0 + Math.sin(a + 0.42) * 25);
      ctx.stroke();
    }
    ctx.fillStyle = alpha(PALETTE.vermilion, 0.85);
    ctx.fillRect(w - 28, h - 27, 12, 12);
  }
  ctx.strokeStyle = alpha(PALETTE.lamp, 0.2);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(12, 13);
  ctx.lineTo(w - 12, 13);
  ctx.stroke();
  ctx.restore();
  return canvasTexture(c);
}

export function makePaddleTexture() {
  const c = canvas(256, 64);
  const ctx = c.getContext('2d');
  const rnd = mulberry(81);
  ctx.fillStyle = PALETTE.front;
  irregularRect(ctx, 4, 10, 248, 43, 5, rnd);
  ctx.fill();
  fibres(ctx, 256, 64, 82, 0.7);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = alpha(PALETTE.near, 0.75);
  ctx.fillRect(12, 17, 226, 7);
  ctx.fillStyle = PALETTE.vermilion;
  ctx.fillRect(206, 19, 25, 25);
  ctx.strokeStyle = alpha(PALETTE.lamp, 0.25);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(11, 13);
  ctx.lineTo(244, 13);
  ctx.stroke();
  ctx.restore();
  return canvasTexture(c);
}

export function makeMoonDiscTexture() {
  const c = canvas(128, 128);
  const ctx = c.getContext('2d');
  ctx.fillStyle = PALETTE.sky;
  ctx.beginPath();
  ctx.arc(64, 64, 55, 0, Math.PI * 2);
  ctx.fill();
  fibres(ctx, 128, 128, 91, 0.55);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = alpha(PALETTE.far, 0.35);
  ctx.beginPath();
  ctx.arc(82, 49, 14, 0, Math.PI * 2);
  ctx.arc(48, 76, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = alpha(PALETTE.lamp, 0.35);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(64, 64, 54, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  ctx.restore();
  return canvasTexture(c);
}

export function makePaperSnowflakeTexture() {
  const c = canvas(96, 96);
  const ctx = c.getContext('2d');
  ctx.strokeStyle = PALETTE.sky;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    const x1 = 48 + Math.cos(a) * 35;
    const y1 = 48 + Math.sin(a) * 35;
    ctx.beginPath();
    ctx.moveTo(48, 48);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(48 + Math.cos(a) * 19, 48 + Math.sin(a) * 19);
    ctx.lineTo(48 + Math.cos(a + 0.48) * 29, 48 + Math.sin(a + 0.48) * 29);
    ctx.stroke();
    ctx.lineWidth = 8;
  }
  fibres(ctx, 96, 96, 101, 0.35);
  return canvasTexture(c);
}
