# 量子化トゥーン照明＋手選びの色相シフトランプ（限定パレット）

**スタイル:** ドット絵3D / セル調
**使用ゲーム:** 002 Lantern Drift

## 何か
N·L（ハーフランバート推奨）を2〜4段に切り、各段を「明度を掛けた同色」ではなく、手で選んだ別の色（ランプ）に置き換える。影は寒色・ハイライトは暖色に色相をずらす。色はLospecなど既存の厳選パレットから取る。

## なぜAIっぽさを避けられるか
`baseColor * 0.5` の影は灰色く濁り、いかにもCG。影色を色相で分けるのはアニメ・ドット絵の作法で、パレット制約が画面全体に統一感を与える。「紫×シアンのネオン」も構造的に入り込めない。

## 実装メモ
```glsl
float hl = dot(N, L) * 0.5 + 0.5;          // half-Lambert
float shadow = shadowMapFactor;             // 影を段に含める
float t = hl * mix(0.45, 1.0, shadow);
vec3 col = t < 0.35 ? uRamp[0] : t < 0.6 ? uRamp[1] : t < 0.85 ? uRamp[2] : uRamp[3];
```
- 1マテリアル＝1ランプ（3〜5色）。ランプ同士で端の色を共有。
- 最終段でパレット全体への最近傍量子化をかけると、霧やブレンドで生まれた中間色も消える。
- 例（Resurrect 64 から）: 水 `#0b5e65 #0b8a8f #0eaf9b #30e1b9 #8ff8e2` / 草 `#165a4c #239063 #1ebc73 #91db69 #cddf6c` / 岩 `#2e222f #3e3546 #625565 #966c6c #ab947a` / 灯 `#fb6b1d #f79617 #f9c22b #fbff86`

## 落とし穴
- ランプの段差が近すぎると見えない（グレースケール化して確認）。
- 純黒・純白は硬い → 最暗部は濃紺紫（#2e222f）、最明部はクリーム。
- 段の境界のジャギー → fwidth で1px幅に。

## 実例
A Short Hike、t3ssel8r、アニメの1影/2影

## 出典
- https://gametech.byte888.com/urp/en/c14.html
- https://masterallarts.com/learn/shaders-from-zero/15-toon/
- https://pixor.art/learn/palette-ramps/
- https://lospec.com/palette-list/resurrect-64
