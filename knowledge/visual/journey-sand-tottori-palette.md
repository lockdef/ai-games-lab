# Journey 式の砂シェーディング × 鳥取砂丘の実景パレット（three.js）

使用: 010 砂丘物見（2026-12-08）。001〜009（リソグラフ、ドット絵3D、切り絵、終末地トゥーン、学園トゥーン、PBR レース、藍摺絵、ブリキ石版）と重ならない画風として選んだ。
「砂らしさ」を AI の好みで盛らず、**thatgamecompany『Journey』の砂のライティング（GDC 2013 John Edwards の講演と、それを分解した Alan Zucconi の 6 回講座）**の式をそのまま使い、色だけは**鳥取砂丘の実写（Wikimedia Commons の CC 写真）から取った**。Journey のオレンジ一色ではなく、冬の山陰の灰青の空・日本海・松林・赤瓦の色で塗る。

## 1. パレット（根拠）
- 鳥取砂丘の写真 11 枚（Commons、CC BY / BY-SA、build フォルダ 010/refs/tottori-credits.txt に出典）を 160×110 に縮めて k-means（k=10）した結果: #4b3f35（陰の砂/松）16%、#a7bbcb（空）15%、#6b95bd（空上）13%、#805535（夕方の砂の陰）12%、#406aa2（日本海）11%、#d6dce2（雪・雲）10%、#d6ad6e（日なたの砂）6.5%、#a4764c（砂の中間）5%。
- 赤瓦: 山陰の家並みは来待釉の赤褐色の石州瓦と白壁（倉吉の町並み、石州瓦工業組合 https://www.sekisyu-kawara.jp/howto/machinami/tanbo/kurayoshi/index.html ／ 凍結・塩害に強く鳥取県北にも広まった https://crd.ndl.go.jp/reference/entry/index.php?id=1000348778&page=ref_view ）。
- 竹の堆砂垣: 高さ約 1 m、径 2.5 cm の竹を 1 cm 間隔で立てた空隙率約 50% の垣（Liu, Wu & Kimura 2023, Remote Sensing 15(4):1098 https://www.mdpi.com/2072-4292/15/4/1098 ）。

| 名前 | 用途 | 値 |
|---|---|---|
| 砂・日なた | 砂の明部 | #d6ad6e |
| 砂・中間 | 砂の基本色 | #a4764c |
| 砂・陰 | 斜面の最暗部（灰褐へ色相をずらす） | #6e5848 |
| 砂・夕陰 | 急な面の陰（k-means 12%） | #805535 |
| 墨茶 | 最暗部、UI の文字 | #2a241e |
| 冬空 | 空・遠景の霞 | #a7bbcb |
| 日本海 | 海 | #406aa2（沖 #2f4f73） |
| 雪・波頭 | 雪、波の白、紙 | #e4e6e3 |
| 松 | 防砂林のクロマツ | #3b4a33 |
| 竹 | 堆砂垣 | #b9a172 |
| 赤瓦 | 屋根（石州瓦） | #8e3b2a |
| 野帳 | UI の紙 | #efe6d2 |
グラデは空の 2〜3 段の帯と霧だけ。虹・ネオン・グローは出さない。

## 2. 砂の陰影（diffuse contrast）
- Journey は Oren-Nayar を計算量で諦め、ランバートを改造した「diffuse contrast」を使った: 法線の y を 0.3 倍してから `saturate(4 * dot(N, L))`。明→暗の移り変わりが狭くなり、砂丘の稜線がくっきりする。
  — Zucconi Part 2 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-2/ ／ GPE Game Lab のまとめ https://summit-2021-sem2.game-lab.nl/2021/03/22/journey-sand-shader/
- 実装: 共有 ShaderMaterial（または MeshStandardMaterial の onBeforeCompile）で、明暗は 砂・陰 → 砂・中間 → 砂・日なた の 3 色を diffuse contrast の値で補間（陰は灰褐へ色相をずらす。`base*0.5` の灰色にしない）。

## 3. 砂の法線（粒と風紋）
- 粒: 細かいノイズの法線を少しだけ混ぜる（Part 3 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-3/ ）。
- 風紋: 平らな所ほど強く、急斜面では消す（steep/shallow の 2 枚を傾きで混ぜる）。風向きで向きを変える（Part 6 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-6/ ）。**風紋の稜線は風向きに直角**（鳥取砂丘の風紋、山陰海岸ジオパーク C14 https://www.rs.tottori-u.ac.jp/geopark-handbook/c14.html ）。季節の風向きが変わったら風紋の向きもゆっくり回す。
- 実装: 手続き的なサイン波（位相に低周波ノイズ）で高さを作り、その勾配を法線に足す。テクスチャは不要。

## 4. 縁の光と「海の鏡面」
- 縁: フレネルの rim lighting で砂丘同士の境目を読ませる（同じ色の砂が重なると境目が消えるため）。
- 鏡面: 夕日の海のような Blinn-Phong の「ocean specular」。**rim と ocean spec は max() で合成**（足すと光りすぎる）（Part 4 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-4/ ）。
- 実装: 強さは控えめ（rim 0.25、spec 0.35 程度）。ブルームはかけない。

## 5. きらめき（glitter）
- 粒ごとにランダムな向きの法線で光を反射し、視線とほぼ一致したものだけ光らせる（Part 5 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-5/ ）。
- 本作では「意味のないキラキラ」にしないため、閾値を厳しくして画面上 0.2% 未満、日なたの面だけ。グローや加算のにじみは付けない（glow_metric.py の halo で確認）。

## 6. 空・海・遠景
- 実写の冬の鳥取（tottori-2〜5, 8〜11）: 空は灰青の一色に近く、地平に薄い霞、海は濃い青で白い波頭の線。
- 実装: 空は 冬空 一色＋カメラ距離に追従する霧（three.js Fog を 冬空 色）、海は汀線から沖へ頂点カラーで 日本海→沖 に変わる平面＋全幅の波頭シェーダー（§8）。

## 7. 小物・建物
- 堆砂垣: 竹の細い円柱を InstancedMesh で 1 本ずつ（空隙が見える）。埋まった分だけ砂から上が短く見える（砂の高さに合わせて沈める）。
- 草（コウボウムギ）: 細い葉のクラスタを InstancedMesh、風下へなびく頂点シェーダ。
- 家: 白壁＋石州瓦の赤褐色の屋根、らっきょう畑は緑の畝、道は灰色の舗装に白線。奥に防砂林の松。
- 見張りの物見櫓: Forma で作った自作モデル（models/*.glb、入力 models-src/*.forma は自作）。

## 8. Opus の見た目レビューで分かったこと（010 r0→r2、2026-12-09）
- **diffuse contrast はワールド空間で。** ビュー空間の法線に `N.y*0.3` をかけると、カメラの俯角 36° では平らな面まで `4·N·L` が飽和し、風紋が消えて急な面だけが黒い虫のような染みになった（r0）。Zucconi Part 2 の式はワールド法線と太陽方向で計算する。
- **陰の段は「なめらかなメッシュ法線」で、日なたの段だけ粒・風紋の法線で。** 粒と風紋で揺らした法線で陰を決めると、7° 程度の北向きのうねりでも陰が点き、盤全体が灰褐のまだら染みになった（r1）。陰の段は `smoothstep(0.012,0.040,1-N.y)` で約 9〜16° より急な面だけに限り、陰色は夕方の砂の陰 #805535 → 最暗部だけ #6e5848。rim も陰の段では消す（空色の rim が陰を灰色にするため）。
- **冬の雪は砂のシェーダーで塗る。** 板ポリの円盤を置くと光らない紙の切り抜きに見え、砂丘が動くと浮いたり埋まったりする。3 オクターブのノイズでまだらの雪面を作り、急な面は砂のまま、陰の雪は冬空の灰青（灰色にしない）。鳥取砂丘の冬の実写（雪と砂の筋が交互）に合わせた。
- **波頭は全幅の 1 枚の平面で。** 細い白い板を数本動かすと、海を広げた途端に沖で途切れた定規の線に見えた。1 枚の透明シェーダーで「途切れ・揺れのある砕け波の帯＋汀線の泡 1 本」を描く（-4 draw call）。
- **飛砂は速度方向に伸ばした淡い筋で。** 砂色の小さな四面体を回すと 1〜2px で砂の上では見えない。0.45 の長さの細い箱を速度方向に向け、雪・波頭色で半透明（1 draw call のまま）。
- **タイトルの遠景は太陽から約 95° ずらす。** 太陽を背にすると順光で砂丘が平らなオレンジの面になる。横から当てると風下の陰と日なたの境目が画面の 15% 以上に出る。
- **実測（M2 Max、ヘッドレス Chrome、ANGLE Metal）:** HIGH/LOW × DPR 1/2 すべて平均 16.67 ms（vsync 上限）、p95 16.8 ms 以下、50 draw call、3.2〜5.3 万三角形。

## Pitfalls
- 砂をオレンジに寄せると Journey の模倣になり鳥取に見えない → 色は実写の k-means から。
- glitter を増やすとすぐ「AI のキラキラ」になる → 閾値を厳しく、glow_metric.py で halo と neon_share を毎回測る。

## Sources
- [S1] John Edwards, "Sand Rendering in Journey", GDC 2013（講演は GDC Vault）; Alan Zucconi, Journey Sand Shader Part 1–6 https://www.alanzucconi.com/2019/10/08/journey-sand-shader-1/
- [S2] HVA GPE Game Lab "Journey Sand Shader" https://summit-2021-sem2.game-lab.nl/2021/03/22/journey-sand-shader/
- [S3] Steam『Journey』公式スクリーンショット https://store.steampowered.com/app/638230/Journey/
- [S4] Wikimedia Commons "Tottori Sand Dunes" の写真（CC BY 4.0 / CC BY-SA）、色の抽出にだけ使い再配布しない
- [S5] 石州瓦工業組合 倉吉の町並み; 国立国会図書館レファレンス協同データベース
- [S6] Liu, Wu & Kimura 2023, Remote Sensing 15(4):1098（鳥取砂丘の堆砂垣）
