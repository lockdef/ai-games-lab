# 切り絵シャドーボックス（紙彫灯 / paper-cut lightbox）

**スタイル:** 切り絵・紙の積層ジオラマ（three.js）
**使用ゲーム:** 003 Kirie Breaker（切り絵くずし）

## 何か
浅い箱の中に、平らに切り抜いた色紙を 6〜9 枚、奥行き方向に平行に重ねる。各シートは **1色ベタ＋紙の繊維**。上からのスポットライトが **各シートの影を後ろのシートへ柔らかく落とす**。奥のシートほど明るく半透明、手前ほど暗く不透明（明度の梯子＝奥行き）。窓・月などは **穴** として切り抜き、背後の暖色光が透けて燃えるように見える。

## なぜAIっぽさを避けられるか
「実在の工芸品（紙彫灯・シャドーボックス）を撮った」画づくりなので、グラデ背景やネオンが構造的に入り込めない。色は1シート1色で、立体感は **影と明度の梯子** だけで出す。光は暖色1つ＋アクセント1色（印の朱など）に限定。

## 実装メモ（three.js）
- 単位はメートル。シート z ≈ -0.14（空）〜 0（最前面）、カメラ z ≈ 0.3〜0.56、fov ≈ 26°。
- 1シート = CanvasTexture を貼った Plane。切り抜きは Canvas2D の `destination-out`（先に不透明で塗ってから抜く）。`alphaTest` で影の形もシルエットに。
- 仕上げ: 繊維テクスチャ（`source-atop`）、上辺に暖色の細いリム、下辺に暗い帯（数pxずらし）。
- 影: DirectionalLight/SpotLight を上から、`PCFSoftShadowMap`、各シート `castShadow`/`receiveShadow`。タイトル文字や前面UIは影に参加させない。
- 逆光: `emissive += albedo × lightCol × trans × falloff × (base + pulpMottle)`。trans は奥 ~0.9 → 手前 ~0.05。
- ポインタ/プレイヤー位置で **奥行きに比例した視差**（シートを x/y にずらす）。
- 動きは「棒についた紙」: スライド・ピボット回転・片側からのスケールイン・点灯のみ。カメラは 0.6mm 程度の手持ちドリフト。
- 2× スーパーサンプル（pixelRatio）で切り口をシャープに。ビネットは控えめ。

## パレット（出典の梯子例）
- 夜の村: `#0a1330` 空 → `#6a86c2` 遠 → `#3f5a92` 中 → `#0e1532` 手前、窓 `#ffb862`
- 冬の森: `#dfe6ee` → `#9aaec4` → `#4a6078` → `#101820`、赤いマフラー1点
- 砂漠: `#f0c890` → `#c07850` → `#6a3020` → `#1e0e08`、火 `#ffd080`

## 落とし穴
- 手前のシートを明るくすると箱が平板になる（梯子を崩さない）。
- 影が滲む・ハロー: 参加させないシートは cast/receive 両方 false。
- 透明 radial-gradient テクスチャの光は四角い縁が出る → シェーダで解析的に減衰を書く。
- スカッシュ＆ストレッチや曲げは「紙らしさ」を壊す（動きはスライド/回転/点灯で表現）。
- headless Chrome は SwiftShader だと遅い（スクショ時は解像度を下げる）。

## 実例
紙彫灯（シャドーボックスランプ）、Lotte Reiniger の影絵映画、Tearaway / Paper Mario 系の紙表現

## 出典
- https://pdoom.video/styles/paper-lantern/ （Paper-cut Lightbox 纸雕灯影 のスタイル仕様: 層・逆光式・色の梯子・動き・落とし穴）
- https://ittybitty.dev/shaders/papercut （層ごとの影・紙目・切り口の光・視差のパラメータ）
- https://brandmotion.dev/store/3d-paper-layers （three.js で押し出し紙シルエット＋ソフトシャドウ＋視差）
- https://www.skills.sh/zafmy/threejs-skills/3d-paper-material （和紙の繊維・透過・ちぎれ縁のシェーダ手順）
