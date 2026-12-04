# セル調キャラ × やわらかい背景（アニメVRMを3D背景に置く）

初出: 005 ミルフィのバズさんぽ（2026-12-04）。かわいいアニメ調のVRM（MToon、輪郭あり）を、AIスロップっぽくない3D背景に置くための手法。

## 調べて分かった原則
1. **キャラはくっきり、背景はやわらかく**。手描きアニメの伝統的な組み方は「セル塗りのキャラ＋彩度とコントラストを下げた背景」。光の向きと色は両者で揃える。[S1][S2]
2. **背景には輪郭線を描かない**。輪郭・2トーンはキャラだけに残し、筆致（ここでは色むら）は背景が受け持つ。全部を同じ描き方にすると絵がバラける。[S2]
3. **影は青寄り**。空の青が影に回り込むので、晴れの影は青く少し彩度が高い。夕方でも青みは残る。[S3]
4. **木や草は「1枚ずつの葉」ではなく「かたまり」で**。葉の法線を樹冠の中心からの球面法線に寄せると、樹冠が1つの量感として陰影され、ノイズが消える。混ぜ率は0.8前後（1.0だと単純になりすぎ）。[S4][S5]
5. **グラデーションは空と空気だけ**。ほかはフラットな色＋少ない階調。[S6]
6. **足元に影を落とす**。小さな影がキャラを地面に固定する。[S1]

## 005 での実装
| 原則 | 実装 |
|---|---|
| キャラくっきり／背景やわらか | Milfy は MToon＋輪郭のまま（影色だけ `#c4c4ec` 寄せ）。背景は `MeshToonMaterial`（3段ランプ 110/190/255、Nearest）＋頂点カラーの色むら、**輪郭なし**、彩度低め |
| 光を揃える | 太陽1灯（暖色 `#fff0d8`）が全員に当たる。影を落とすのもこの1灯だけ |
| 青い影 | `HemisphereLight` 空色 `#c3cff0`／地面 `#d2b28c`。陰になった面に青、下からは暖かい照り返し |
| 樹冠のかたまり | icosahedron 6〜8個を結合し、法線を樹冠中心からの球面方向へ `lerp(…, 0.8)`。上側（太陽側）を暖色に寄せる頂点カラー |
| 空と空気のグラデ | 空ドームのシェーダーで地平の桃色→水色、太陽の周りだけ淡く。`Fog` を地平色にして遠景の街並みを空気に溶かす |
| 足元の影 | 太陽のシャドウマップ（1024、プレイヤー追従、テクセルスナップ）。浮いているハートには丸い影を置いて高さを読めるように |
| 色 | Milfy 本人の配色（黒カーディガン・ミント・ピンク髪）をUIに使い、背景は黄緑〜桃色の低彩度で主役を邪魔しない |

## やらなかったこと（AIスロップの典型を避ける）
ブルーム、ネオン、グラスモーフィズムのUI、紫グラデ、意味のないキラキラ。UI は不透明の紙色パネル＋インクの縁取り＋ずらした影（ステッカー風）。

## 出典
- [S1] Painting Pro Guide, "How to Do Cel Shading in Procreate: Tips"（Cel Shading Backgrounds の節） https://paintingproguide.com/how-to-do-cel-shading-in-procreate-tips/
- [S2] Visual Sandbox, "Painted Gouache Background" https://visualsandbox.com/techniques/styles/studio-looks/painted-gouache-background/
- [S3] CLIP STUDIO TIPS, Norpiova「Background Art with Photograph #2」 https://tips.clip-studio.com/en-us/articles/8939
- [S4] Inasa Fujio, "Stylized Tree tutorial"（Normal Edit で球面法線、混ぜ率0.8） https://www.patreon.com/Inasa/posts/stylized-tree-25192376
- [S5] nicksonthc/ghibli-threejs「threejs-ghibli-toon-shading」（puff normals 0.6〜0.8、暖かい影の補い） https://github.com/nicksonthc/ghibli-threejs
- [S6] ArtStyles, "How to Draw Classic 90s Anime Art"（グラデは空気だけ、背景は柔らかく低コントラスト） https://artstyles.com/guides/how-to-draw-classic-90s-anime-art-style
