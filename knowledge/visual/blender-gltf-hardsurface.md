# Blender → glTF 工業ハードサーフェス（スクリプト生成）

**スタイル:** ローポリ工業プロップ（パレットテクスチャ＋頂点チャンネル）
**使用ゲーム:** 004 DEPOT RESTORE（`games/004-depot-restore/blender/build_assets.py`）

## 何か
YouTube のチュートリアル3本の手順を、bpy/bmesh の関数にそのまま置き換えた。Blender 5.3 をヘッドレス（`blender -b`）で動かし、18点のプロップを生成して、1点ずつ `.glb` に書き出す。各アセットは1.5k tris以下で、テクスチャは256pxのパレット1枚。

## チュートリアル手順 → コード
- **[V05] SFクレート**（Darren McNerney 3D）: `a_crate()`
  1. スケールを適用したキューブ
  2. 縦4辺を1セグメントで面取り（`chamfer`）
  3. 上面をインセットして持ち上げ、底面をインセットして押し下げる（`inset`）
  4. ループカットをベベルして細い帯にし、法線方向へ内側に押し出して蓋の継ぎ目にする（`loop_cut_seam`）
  5. ラッチや取っ手の凹みを、インセットして押し込む
  6. 12頂点の円柱を90°回し、ブラケットと合わせてヒンジにする。Mirror X は書き出し前に適用（`hinge_pair`）

  同じ手順をロボットの胴体、端末、清掃機、コンテナにも使った。
- **[V04] パネル溝**（Aaron Van de Weijenberg）: `panel_plate()`
  1. 平面にジオメトリを入れ、パネルの境目の辺を Mark Sharp にする
  2. Edge Split（シャープのみ、Edge Angle はオフ）
  3. Solidify（厚み＝溝の深さ）
  4. Bevel（ゲーム向けに1セグメントの面取り）
  5. 適用

  `sharp_filter` で一部の辺だけシャープにすると、L字のパネルが作れる。端末の側面、ロボットの側面、床タイルに使った。
- **[V06] パレットテクスチャ**（Grant Abbitt）: `make_palette()` / `assign_uvs()`
  - マテリアルは1つ。パレット画像は Closest 補間（three.js では `NearestFilter`）。
  - 単色: その面の UV を色見本セルの中心に潰す。
  - グラデーション帯: パーツの高さを、明→暗の帯の V に割り当てる（陰影のベイク）。
  - 周期パターン（ハザードストライプ、波板、グレーチング）: 面ごとに平面投影し、周期の倍数だけずらしてアトラスのセルに収める。

## 頂点カラーのチャンネル（COLOR_0、面のコーナー単位）
- R: AO。BVH でコーナーごとに28本のレイを飛ばし、地面の平面も遮蔽物に含める。これで接地の暗さが出る。
- G: 金属マスク（スペキュラを鋭くする）
- B: 発光マスク（センサー、セルの芯、画面、ランプ）

three.js 側では色を乗算せず、データとして読む。

## 仕上げ
- 重複頂点を除去
- 原点を足元に（XY は中央、Z の最小値を0に）
- 30°で Smooth by Angle（エッジの smooth フラグで書き出しに反映）
- 正面は Blender の +Y（three.js の -Z）
- 書き出しは `export_vertex_color='ACTIVE'`

## プレビュー（Blender 5.3 Eevee の Light Accumulation）
`preview_sheet.py` でプレビューを描く（Armin5D の手順どおり）。
- ランプごとに `dot(Direction, Normal) × ShadowRaycast(softness 0)` を Map Range 0.085–0.115 で段にし、ランプの色×強さを掛ける
- 影側は、ベース色に (0.30, 0.35, 0.50) を掛けた Emission をループの外で足す
- Glossy は硬い段にして金属だけに出す
- リムは Light Attribute `tune_rim` を持つランプだけを Layer Weight Facing の段でゲートする
- 輪郭線は、スムース法線で押し出して反転し、背面カリングした別メッシュ（影を落とさない）

ソフトウェア GL でも、2400×1500 を約10秒で描けた。

## 落とし穴
- bmesh の bevel や inset の後は、元の面の参照が無効になる。辺は `bm.edges` を座標で選び直す。
- BMLoop を dict のキーにしない。`(face.index, loop_i)` を使う。
- アトラスはリピートできない。長い面は先に bisect で分割する（1面の幅は、周期×7程度まで）。
- Light Accumulation は Eevee 専用。Cycles では黒くなる。

## 出典
- Darren McNerney 3D「Sci-fi Crate FULL TUTORIAL for Beginners PT.1」 https://www.youtube.com/watch?v=G4er3i8n9Ko
- Aaron Van de Weijenberg「Easy hard surface sci-fi panels in Blender」 https://www.youtube.com/watch?v=k2vTtHj0MME
- Grant Abbitt「The Secret to Creating Stunning Low-Poly Game Optimized Textures」 https://www.youtube.com/watch?v=Komry1kruHs
- Armin5D「Toon Shading in Blender 5.3, Step by Step」 https://www.youtube.com/watch?v=0hE2wN2FyS4
- 参考（Bilibili）: 「Blender科幻太空舱场景设计全流程」 https://www.bilibili.com/video/BV1jkwzevEVm/ 、「【第八季】Blender硬表面设计制作」 https://www.bilibili.com/video/BV1a34y1u7vo/
