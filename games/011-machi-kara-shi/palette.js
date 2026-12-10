// palette.js — single source for every flat colour in 「町から市へ」.
// Japanese colour names are part of the art direction; zoning colours follow MLIT 都市計画図 用途地域慣例色.
export const PALETTE = Object.freeze({
  wakanae: '#a9b85c', // 若苗
  aota: '#6f8f45', // 青田
  sugimori: '#3f5a3a', // 杉森
  kawa: '#6f9a9c', // 川
  umi: '#3f6f86', // 海
  oki: '#2f566b', // 沖
  kawara: '#6f747a', // 瓦
  shikkui: '#ece4d2', // 漆喰
  sabishu: '#b0533a', // 錆朱
  asagi: '#5e8f95', // 浅葱屋根
  namari: '#6e6f6a', // 鉛（道）
  whiteLine: '#e8e6de', // 白線
  slate: '#9a968c', // スレート
  beni: '#b8402e', // 紅
  smoke: '#c9c6bd', // 煙
  sumi: '#26231f', // 墨
  sora: '#c8d6dc', // 空
  kami: '#ebe4d4', // 紙（町役場の書類。白飛びしない生成り）
  shu: '#c0392b', // 朱（stamp only）
  zoneRes: '#9cc16a', // 住居系（緑）
  zoneCom: '#e39a9a', // 商業系（桃）
  zoneInd: '#8fb4d6', // 工業系（水色）
  powerOn: '#e3c35a',
  powerOff: '#4a5a6a',
  pollution1: '#ece4d2', pollution2: '#c9c6bd', pollution3: '#9a968c', pollution4: '#6d675f', pollution5: '#4a3f35',
  land1: '#f1ecdf', land2: '#e8d9a8', land3: '#d4b56a', land4: '#b8873a', land5: '#8a5a22',
  traffic1: '#f1ecdf', traffic2: '#e9c9a0', traffic3: '#d89a5e', traffic4: '#b8613a', traffic5: '#7f2f20',
  crime1: '#f1ecdf', crime2: '#c9cbd6', crime3: '#9aa0b8', crime4: '#6a7194', crime5: '#3c4268',
  scaffold: '#777b76',
  glassLit: '#e3c35a',
  glassDark: '#4a5a6a',
  garasu: '#56666d', // 窓ガラス（昼の空を映す暗い青灰）
  ibushi: '#4c5055', // 燻し瓦
  suna: '#d8c9a0', // 砂浜
  aze: '#9fa36b', // 畦（田の色に近づけて、格子が表に見えないように）
  hatake: '#8f7d55', // 畑の土
  konkuri: '#b9b4a8', // コンクリート
  kinari: '#e3d6bd', // 生成り（壁）
  haijiro: '#d2d0c9', // 灰白（壁）
  sunairo: '#cbb79b', // 砂色タイル（壁）
  sakuranezu: '#dccbc3', // 桜鼠（壁）
  rokusho: '#486a5c', // 緑青（銅板屋根・看板）
  oitake: '#6a8372', // 老竹色（屋上防水）
  // visual2: 田畑は町より一段暗く落ち着かせ（明暗の構造は町が主役）、麦・刈田・畑の区画を混ぜる
  tanbo: '#6a8548', // 青田（田の主調）
  sanae: '#8a9c5c', // 早苗（明るい田）
  mugi: '#b5a774', // 麦秋（彩度を抑えて、地価の黄土色や町と競わない）
  karita: '#a99a6c', // 刈田
  asase: '#7aa29e', // 浅瀬（海岸沿いの明るい帯）
  sarachi: '#b8ad92', // 造成地（用途地域を指定した空き区画）
  jari: '#a7a28c', // 宅地の砂利と庭
  kojo: '#8f8f88', // 工場の構内
});
// wall colours picked per building (instance position hash in the model shader)
export const KABE = Object.freeze(['#ece4d2', '#e3d6bd', '#d2d0c9', '#cbb79b', '#dccbc3']);
export const PALETTE_LIST = Object.freeze([...new Set(Object.values(PALETTE))]);
export const OVERLAY_RAMPS = Object.freeze({
  pollution: ['#ece4d2', '#c9c6bd', '#9a968c', '#6d675f', '#4a3f35'],
  landvalue: ['#f1ecdf', '#e8d9a8', '#d4b56a', '#b8873a', '#8a5a22'],
  traffic: ['#f1ecdf', '#e9c9a0', '#d89a5e', '#b8613a', '#7f2f20'],
  crime: ['#f1ecdf', '#c9cbd6', '#9aa0b8', '#6a7194', '#3c4268'],
});
export default PALETTE;
// flat-roof colours picked per building: slate, concrete, green urethane waterproofing, pale grey
export const OKUJO = Object.freeze([PALETTE.slate, PALETTE.konkuri, PALETTE.oitake, PALETTE.haijiro]);
