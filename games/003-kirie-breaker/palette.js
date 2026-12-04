export const PALETTE = Object.freeze({
  sky: '#dfe6ee',
  far: '#9aaec4',
  mid: '#4a6078',
  near: '#1f2c3a',
  front: '#101820',
  lamp: '#ffb862',
  vermilion: '#c8372d'
});

export const PALETTE_LIST = Object.freeze(Object.values(PALETTE));

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgb01(hex) {
  return hexToRgb(hex).map(v => v / 255);
}

export function alpha(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}
