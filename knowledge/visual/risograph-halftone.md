# リソグラフ印刷風（ハーフトーン網点・見当ズレ・紙）

**スタイル:** 2色/3色リソグラフ、ミニコミ・zine
**使用ゲーム:** 001 Ink Dodge（Canvas 2D）

## 何か
インクごとに濃度レイヤーを作り、各版を別角度のハーフトーン網点に変換し、紙色の上で乗算する。わずかな見当ズレ、インクのムラ、紙の粒子を足す。

## なぜAIっぽさを避けられるか
「少数の大きな音を出すインク」「網点」「重ね刷りの乗算」「不完全さ」という物理的な印刷工程の4特徴を再現するので、デジタルなグロー/グラデの世界と真逆になる。

## 実装メモ
- 001 の実装: 6色限定パレット（紙 `#f2e7d0` / 紙の陰 `#e5d5b7` / 墨 `#191916` / 赤 `#d7352a` / 青 `#245c88` / 黄 `#e3a72f`）、生成した紙テクスチャ、ハーフトーン円、赤版に青版を数pxずらして重ねる、インク飛沫粒子、ハードシャドウの角ばったUI、Dela Gothic One＋Zen Kaku Gothic New。
- WebGL版（Devanshu Singhai）:
```glsl
float halftone(vec2 fc, float d, float ang){
  vec2 f = fract(rot(ang)*fc/uCell) - .5;
  float rad = sqrt(clamp(d,0.,1.))*.86;      // 面積が濃度に比例
  return 1. - smoothstep(rad-aa, rad+aa, length(f));
}
vec3 ink = mix(vec3(1.), uInkA, cA) * mix(vec3(1.), uInkB, cB); // 乗算で重ね刷り
gl_FragColor = vec4(uPaper * ink, 1.);
```
- 版の角度は 0°/15°/75° など15°以上離す（モアレ回避）。網点周期 7〜9px。見当ズレは静止時 1〜3px、ヒット時だけ 8〜14px 跳ねて0.25秒で戻す。

## 落とし穴
- 毎フレーム見当ズレをランダムにするとチラつく → 固定オフセット＋イベント時だけ動かす。
- 網点が細かすぎると拡大縮小で潰れる。

## 出典
- https://devanshu.in/blog/riso-print-webgl
- https://github.com/BintzGavin/helios/blob/main/skills/design/motion-styles/references/styles/risograph.md
- https://zygl.studio/experiments/risograph
- https://boningli.com/blog/risograph-in-cops
