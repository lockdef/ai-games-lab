# ハイフィデリティな three.js（PBR × HDRI × ポストエフェクト × トゥーンキャラ）

使用: 007 ミルフィ・スカイカービング。目標は「PBR の世界にアニメ調キャラ」（原神・少女前線2・アークナイツ：エンドフィールド型）を、ブラウザで M2 Max の HIGH 60fps 以上に収めること。

## 手順（人が書いた手順書をそのまま適用）
1. **色管理**: カラーマップは `SRGBColorSpace`、法線・ORM は `NoColorSpace`。composer がトーンマップするときは `renderer.toneMapping = NoToneMapping`（three.js Color management マニュアル、pmndrs/postprocessing wiki）。
2. **環境光**: Poly Haven の HDRI を `RGBELoader` → `PMREMGenerator` で `scene.environment` に。太陽は HDRI の最も明るい画素の方向に DirectionalLight を置き、影とハイライトの向きを空と一致させる（Three.js Journey "Realistic render"）。
3. **影**: 1枚のシャドウマップをプレイヤー追従のタイトな正射影で。`normalBias` でかすめ角のアクネを消す（three.js LightShadow ドキュメント）。広いシーンでも見える範囲が狭いレースでは CSM より安い。
4. **テクスチャ**: albedo＋normal＋ORM（R=AO, G=roughness, B=metal）。KTX2 で配信: 色は ETC1S、法線/ORM は UASTC＋Zstd、ミップマップ込み（Khronos "KTX Artist Guide"、Don McCurdy "Choosing texture formats for WebGL and WebGPU"）。KTX2 は上から行が並び flipY できないので `repeat.y` を負にして反転。
5. **ポスト**（pmndrs/postprocessing）: `RenderPass → N8AOPostPass → EffectPass[SMAA, Bloom(mipmapBlur, threshold 1.0), ToneMapping(AgX), BrightnessContrast, HueSaturation, Vignette]`。N8AO README: SMAA と組み合わせ推奨、弱いティアは `halfRes`。Bloom は HDR で 1.0 を超える所（スラスター、ブースト）だけ光らせる。
6. **AgX とトゥーンの明るさ**: AgX Base はわざと低コントラスト・低彩度（Don McCurdy、three.js forum "Is AGX tonemapping implemented correctly?"／PR #27618「Punchy」の議論）。トゥーン向けに作られた MToon は白っぽく浮く。フレーム全体が1つの ToneMappingEffect を通るのでキャラだけ除外はできない → **MToon の入力を事前に締める**（明部 彩度×1.25 明度×0.86、影色 彩度×1.3 明度×0.72、リム弱め）＋AgX 後にコントラスト +0.08（「AgX は色調整の出発点」という McCurdy の指針）。
7. **地形の色ムラ**: 1枚の草テクスチャは遠目に均一な緑になる。140m / 38m / 9m の低周波ノイズで「みずみずしい・乾いた・濃い」の3ティントを混ぜる（GDC 2021 "Procedural Grass in Ghost of Tsushima" の色の揺らぎ、原神 GDC 2021 の地形ティント）。2スケールのサンプリングでタイル感も消す。
8. **画質ティア**: DPR → シャドウ解像度 → AO 解像度 → SMAA → 木と岩の数 の順に削る。AUTO は HIGH で始め、平均フレーム 18.5ms 超えが続けば1段下げる（threejs-performance.md: まず測る、まず DPR）。

## 実測（M2 Max、headless Chrome＋ANGLE Metal、1280×720）
HIGH 1x 317fps / 2x 133fps（p95 14.2ms）、MEDIUM 2x 227fps、LOW 2x 429fps。HIGH の draw call 281、三角形 204万（30MB の高品質 Milfy 込み）。

## 落とし穴
- VRM の手続きポーズは正規化ボーン（`getNormalizedBoneNode`、T ポーズ基準で全モデル共通: three-vrm migration guide、zenn bricks「VRM pose portability」）に書き、回転は quaternion で合成。モデルの前（目−頭）と左（左肩−右肩）を読み込み時に測って符号を決める。VRM0 は `rotateVRM0` で scene が180°回っているので、ルートを回す向きは root 座標系で別に測る（これを取り違えて後ろ向きに乗っていた）。
- KTX2 の上下反転（上記）。壁の片側の文字が鏡像になる → 片側だけ U を反転。
- Icosahedron の木・岩は `mergeVertices` してから法線計算しないと面が立つ。
- 静的サーバが `connection: close` を返すと大きい KTX2/HDR が headless Chrome で時々 "Failed to fetch"。ローダーに再試行も入れた。

## 出典
three.js docs（Color management, PMREMGenerator, LightShadow, KTX2Loader）／pmndrs/postprocessing wiki／N8AO README／Three.js Journey "Realistic render"／Khronos KTX Artist Guide／Don McCurdy "Choosing texture formats"、three.js forum #60609、PR #27618, #27366／GDC 2021 miHoYo "Crafting an anime-style open world"／GDC 2021 "Procedural Grass in Ghost of Tsushima"／Poly Haven（CC0）
