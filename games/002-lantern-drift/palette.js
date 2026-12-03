export const HEX = {
  outline: '#2e222f',
  water: ['#0b5e65', '#0b8a8f', '#0eaf9b', '#30e1b9', '#8ff8e2'],
  nightWater: ['#323353', '#484a77', '#4d65b4', '#4d9be6', '#8fd3ff'],
  grass: ['#165a4c', '#239063', '#1ebc73', '#91db69', '#cddf6c'],
  sand: ['#9e4539', '#cd683d', '#e6904e', '#fbb954'],
  rock: ['#2e222f', '#3e3546', '#625565', '#966c6c', '#ab947a'],
  wood: ['#4c3e24', '#7a3045', '#9e4539', '#cd683d'],
  lantern: ['#e83b3b', '#fb6b1d', '#f79617', '#f9c22b', '#fbff86'],
  shrine: ['#6e2727', '#b33831', '#ea4f36', '#f57d4a'],
  skyDusk: ['#45293f', '#6b3e75', '#905ea9', '#ed8099', '#fca790', '#fdcbb0'],
  skyNight: ['#2e222f', '#323353', '#484a77', '#6b3e75'],
  skyMaster: ['#fdcbb0', '#fca790', '#ed8099', '#905ea9', '#6b3e75', '#45293f', '#484a77', '#323353', '#2e222f'],
  paper: '#c7dcd0',
  white: '#ffffff'
};

export const PALETTE = [...new Set([
  HEX.outline,
  ...HEX.water, ...HEX.nightWater, ...HEX.grass, ...HEX.sand,
  ...HEX.rock, ...HEX.wood, ...HEX.lantern, ...HEX.shrine,
  ...HEX.skyDusk, ...HEX.skyNight, HEX.paper, HEX.white
])];

export function rgb01(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function css(hex) { return hex; }

export const GLSL_PALETTE = PALETTE.map(hex => {
  const [r, g, b] = rgb01(hex);
  return `vec3(${r.toFixed(5)},${g.toFixed(5)},${b.toFixed(5)})`;
}).join(',\n  ');

export const PALETTE_COUNT = PALETTE.length;
