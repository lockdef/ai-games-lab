# three.js のゲームを Godot 4 の Web（Compatibility）へ移す: 色の通り道、パス、ティルトシフト、数値で一致させる移植

使用: 011 町から市へ（Godot版、2026-12-11）。three.js r170 で公開していた街づくりを、オーナーの依頼で Godot 4.7.2 の別版として作り直した。three.js 版は残し、同じルール・同じ見た目を Godot で出すことが目標。ここに書いた値は、Web 書き出し（スレッドなし）をヘッドレス Chrome（Mac、ANGLE Metal）で動かして測ったもの。

## 1. 書き出しの形（GitHub Pages で動かす）
- GitHub Pages は COOP/COEP の HTTP ヘッダーを付けられない（ https://github.com/orgs/community/discussions/13309 ）。スレッドありの Web 書き出しは SharedArrayBuffer のためにそのヘッダーが要るので、**スレッドなし**（export_presets.cfg の `variant/thread_support=false`）にする。4.3 で入った形（ https://godotengine.org/article/progress-report-web-export-in-4-3/ 、 https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html ）。書き出した `index.html` に `const GODOT_THREADS_ENABLED = false;` があることを check.sh で確かめる。
- Web のレンダラーは Compatibility（WebGL2）だけ（ https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html ）。
- 大きさ: エンジンの wasm が 39.5 MB（GitHub Pages は gzip で送る）、ゲーム本体の pck は音と書体でほぼ 2.4 MB（模型・地形はコードで作るので軽い）。ローカルで起動 2〜5 秒。
- 自作の HTML シェル（`html/custom_html_shell`）で読み込み画面をゲームの紙のカードにし、QA 用の `window.__qa` などを置く。JS とゲームのやり取りは `JavaScriptBridge.create_callback` の1つの入口に JSON を渡し、戻り値は `window.__godotRet` に書く（コールバックは値を返せない）。

## 2. 色の通り道（測って分かったこと）
較正用の板（光る値・光らない値・霧）を描き、世界のビューポートを読み戻して確かめた。
- **ALBEDO と EMISSION は sRGB として読まれ、線形に直されてから光が計算され、出力で sRGB に戻される**。`unshaded` の ALBEDO はそのまま出る（0.5→128）。`DIFFUSE_LIGHT` と `SPECULAR_LIGHT` と `FOG.rgb` は線形。three.js のように線形の色を ALBEDO に渡すと二重に線形化されて暗く濃くなる → 色は線形で計算し、`lin_to_srgb()` してから ALBEDO に渡す。
- **影を落とす DirectionalLight は別の加算パスで描かれ、パスどうしは sRGB に戻した後で足される**。EMISSION（空の光）や FOG を基本パスに置くと、太陽のパスとの和が明るく青っぽくなる（海: three.js (19,73,83) に対して (46,77,97)）。空の半球光も霞も `light()` の中で太陽と一緒に計算する: `DIFFUSE_LIGHT += (太陽 + 半球光) * (1 - 霧)`、`SPECULAR_LIGHT += 霧の色 * 霧`。直した後は海 (15,73,83)、遠くの霞も 0〜9 段の差。
- 世界のサブビューポートを `use_hdr_2d = true` にすると 1 を超える値も保たれる。トーンマップ（Khronos PBR Neutral https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral ）と sRGB への変換、彩度・コントラストは自前の合成シェーダーで、three.js の OutputPass と同じ順に。
- 光の数も three.js r170 と同じにできる: Lambert は強さ÷π（太陽 3.7 → 1.178）、半球光 1.05÷π。`light()` を自分で書けば Godot の光の単位に合わせる必要がない（ https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/spatial_shader.html ）。

## 3. MultiMesh の落とし穴
- Compatibility は **MultiMesh の頂点色にインスタンスの色を掛ける**。`use_colors` を切っていると 0（黒）になり、頂点色を使う部品が黒くなる → `use_colors = true` にして全インスタンスを白に、色の違いは `INSTANCE_CUSTOM`（カスタムデータ）で渡す。
- `INSTANCE_CUSTOM` は線形の値をそのまま渡せる（半精度）。
- Godot の MeshInstance は既定で影を落とす（three.js は既定で落とさない）。地形まで影を落とすと丘が自分に黒い影を落とす → 地形は `cast_shadow = OFF`。

## 4. ティルトシフト（深度で決める被写界深度）を Compatibility で
- Compatibility では画面テクスチャのミップマップが使えない（textureLod が lod 0 と同じ。 https://docs.godotengine.org/en/stable/tutorials/shaders/screen-reading_shaders.html ）。
- 段取り: 世界のサブビューポート（HDR、透明背景）→ 最後に全画面の板（`blend_mul`、`render_priority 127`）が `hint_depth_texture` からピントの外れ（CoC）を出して**アルファにだけ**書き込む（色は ×1、アルファは ×CoC/最大）→ 半解像度のサブビューポートで 13 タップの円形ぼかしを2段 → 画面の ColorRect の合成シェーダーで CoC に応じて混ぜる。
- ぼかしのサブビューポートを入れ子（世界 ⊂ ぼかしA ⊂ ぼかしB）にすると、子が先に描かれるので1フレームで揃う。
- ぼかしは**表示値（トーンマップ後）で平均する**。線形のまま平均すると、白い波線や霞が混ざった暗い所が持ち上がって白っぽい靄になる。

## 5. カメラと UI
- 盤面を UI の塊の外に最大で収めるため、画面中心をずらす投影（three.js の setViewOffset）を Camera3D の frustum モードで作る: `size = 2·near·tan(fov/2)`、`frustum_offset = (ox/W · size·aspect, −oy/H · size)`。
- **Camera3D の `project_ray_normal` は frustum_offset を無視する**（左右対称の半分の大きさで光線を作る。 https://docs.godotengine.org/en/stable/classes/class_camera3d.html ）。クリックが1マスずれた → 投影行列の逆行列から光線を自前で作る。`unproject_position` は正しい。
- **コンテナは子の回転と拡大を元に戻す**（fit_child_in_rect）。風の矢印や傾けた判は、ただの Control に入れてその中で回す。
- 折り返すコンテナ（HFlowContainer など）の高さは、最終的な幅で並べ直した後でないと正しく出ない → 1フレーム後にもう一度測って置き直す（スマホで結果カードが画面外にはみ出していた）。
- UI の単位を CSS px にする: `content_scale_mode = canvas_items`、`aspect = expand`、`content_scale_size = 窓の大きさ ÷ devicePixelRatio`（ https://docs.godotengine.org/en/stable/tutorials/rendering/multiple_resolutions.html ）。3D はそのまま実画素で描ける。WOFF2 のサブセットはそのまま読める。
- SVG のアイコンは `Image.load_svg_from_string()` で起動時に4倍でラスタライズし、選択中（墨の地）は線の色を置き換えた2枚目を作る。

## 6. シミュレーションを数値で一致させる移植（JS → GDScript）
- 正解は元の JS。JS をそのまま動かして、毎月の全状態（整数の地図、float32 の地図はビット、倍精度の値はビット）の SHA-256 を記録し、Godot のヘッドレスで同じバイト列を作って照合する。011 は全13スイート × 24 seed（312 エピソード）、地図 363 seed、ブラウザ内（WebAssembly）でも 40 seed と2エピソードが一致した。
- そろえ方: Float32Array → PackedFloat32Array（代入のたびに同じ丸め）、式の計算順を同じに、`Math.round` は床＋半分切り上げ、並べ替えは安定ソート、seed の掛け算は倍精度、`Math.hypot` は V8 の実装（最大値で割ってカハン和 https://github.com/v8/v8/blob/main/src/builtins/math.tq ）を移す。`Math.sin` は 960 中 40 で最後の1ビットが違ったが、丸めの境に来ないので地図は一致した。
- GDScript は1か月 6〜12 ms（JS は 0.4 ms）。内側のループで関数呼び出し（境界判定・添字計算）を展開すると半分になる。オブジェクトの Packed 配列は「自分のメソッドの中でメンバーに直接書く」とコピーが起きない。ラムダは配列をコピーで捕まえるので、溜める配列はメンバー変数にする。

## 7. 落とし穴の早見表
| 症状 | 原因 | 直し方 |
|---|---|---|
| 全体が暗く濃い | 線形の色を ALBEDO に渡した | `lin_to_srgb()` して渡す |
| 木・屋根・車が真っ黒 | MultiMesh の頂点色×インスタンス色（未設定=0） | `use_colors` を白で埋め、色はカスタムデータへ |
| 海が紺色、霞が白っぽい | 影つきの太陽の加算パスが sRGB の後で足される | 空の光と霧を `light()` の中へ |
| 丘に黒い筋 | 地形が影を落とす | 地形は `cast_shadow = OFF` |
| スマホで影が消える | 影の最大距離が固定、遠いカメラで範囲外 | 最大距離をカメラ距離＋45 に、fade_start 0.95 |
| クリックが隣のマス | project_ray_normal が frustum_offset を無視 | 逆投影で光線を作る |
| 矢印・判が回らない | コンテナが回転を戻す | 素の Control に入れる |
| カードが画面外 | 折り返しコンテナの高さが1フレーム遅れ | 次のフレームで測り直す |
