# 町から市へ（Godot版）

川の河口にある 鷺ノ浦町 の町長になって、12年（144か月）のうちに人口5万人をめざす1画面の街づくりです。道路を引き、住宅地・商業地・工業地を指定し、発電所と公園と警察署を置き、税率を決めます。北西の丘と南の海にはさまれた 24×24 の盤面を、本城直季『small planet』のようなティルトシフトのミニチュア写真として見せます。1回6〜12分。

これは three.js 版（[games/011-machi-kara-shi/](../011-machi-kara-shi/)）を **Godot 4.7.2 で作り直した別版** です。オーナーの「Godot作るようにしてくれない？」を受けて、three.js 版は置き換えずにそのまま残し、並べて公開しています。ルールとバランスは同じで、シミュレーションは three.js 版の `game-core.js` と毎月の全状態までビット単位で一致します（下の「シミュレーションの移植」）。画面と UI は three.js 版の visual2（Steam の似た街づくり5本から学んだ作り直し）を土台に、Godot の3D・自前の光の計算・ポストプロセス・UI で組み直しました。

## 遊び方・操作

- 目的: 12年以内に人口5万人で「市制施行」。決算（毎年4月）で資金がマイナスなら財政破綻で終わり。12年目の終わりに 優／良／可／不可 の判が押されます。
- 建てる: 下の道具を選び、敷地を1回タップ（クリック）するとゴーストのすぐ上に費用と一言の札が出ます。同じ敷地をもう一度タップすると建ちます。撤去は1回で実行。
- 画面: 左上に町の札（人口、市までの進み具合、支持率）、右上に日付・風・速さと資金・今年度の収支・税率の −／＋、下に道具。住宅地・商業地・工業地のボタンの横の棒が需要（上に伸びていれば足りない、下なら余り）。
- まとめて指定: 道路・住宅地・商業地・工業地は、押したまま引きずると一列（四角）にまとめて指定できます（タッチも同じ）。
- 時間: 一時停止／普通（1か月2秒）／速い（0.6秒）。一時停止中も建てられます。
- 地図: 用途→電力→交通→公害→地価→治安→なし の順に色分け。公害では風向きの矢印も出ます。
- キー: 1〜9 道具、O（または 0）地図、Space 一時停止⇔普通、F 速さ、M 音、R（結果画面）同じ町でもう一度、Enter（タイトル）はじめる。
- カメラ: ホイール／ピンチで寄る・引く、右ドラッグ（タッチは道具が施設のとき）で移動。
- 開発用: `?seed=N`、`?q=low|high|auto`、`?state=title|play-early|play-mid|overlay-pollution|overlay-landvalue|kessan|city|city-full|closeup|result-win|result-loss`、`?record=30&bot=1&seed=N`（録画モード）。色の較正用に `?dbg_noshadow` `dbg_nomsaa` `dbg_notilt` `dbg_nosun` `dbg_hemi=k` `dbg_fog=near,far` `dbg_white` `dbg_raw`（`window.__gc('worldPixel', [[x,y]])` で合成前の値を読む。手順は `knowledge/visual/godot-web-port-from-threejs.md`）。

## Godot版の作り

- エンジン: Godot 4.7.2-stable の通常版（.NET 版ではない。GDScript だけで書いたので .NET は大きさと Web 書き出しの手間が増えるだけ）。公式のダウンロードページ https://godotengine.org/download/macos/ から本体とエクスポートテンプレートを取り、SHA-512 を公式の一覧（ https://github.com/godotengine/godot/releases/tag/4.7.2-stable ）と照合しました。4.8 が前日に出ていましたが、出たばかりで保守版がないため、一つ前の系列の最新保守版 4.7.2 を選びました。
- Web 書き出し: **スレッドなし**（`variant/thread_support=false`）。スレッドありの書き出しは SharedArrayBuffer のために COOP/COEP の HTTP ヘッダーが要り、GitHub Pages ではヘッダーを付けられないためです（Godot の Web 書き出しの説明 https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html 、スレッドなし書き出しが入った 4.3 の報告 https://godotengine.org/article/progress-report-web-export-in-4-3/ 、GitHub Pages のヘッダーの議論 https://github.com/orgs/community/discussions/13309 ）。
- レンダラー: Web で使えるのは Compatibility（WebGL2）だけです（ https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html ）。
- ファイル: `index.html`（紙のカードの読み込み画面つきの自作シェル）、`index.js`、`index.wasm`（エンジン 39.5 MB、GitHub Pages は gzip で送ります）、`index.pck`（ゲーム本体・音・書体で約 2.4 MB）、`loader/`（読み込み画面の題字の書体）。ソースは `project/`（Godot で開けます）。
- 読み込みの工夫: 3Dモデル・地形・テクスチャはすべてコードで作るので pck は音と書体がほとんど。タイトルの町（seed 7 の12年後）はヘッドレスで先に計算して 22 KB のデータで同梱し（同じシミュレーションの結果、復元後のハッシュ一致）、起動時に12年分を計算しません。ローカルでの起動はページを開いてから約2〜5秒。
- three.js 版との違い（遊びは同じ）: 費用のポップアップを盤面の実際の位置に出す、結果カードなどの UI を Godot の Control で組み直した、録画の音をゲームのミックス表から Python で作る、の3点です。

## シミュレーションの移植（数値で検証）

`project/scripts/sim/machi_sim.gd`（three.js 版 https://github.com/lockdef/ai-games-lab/tree/main/games/011-machi-kara-shi の `game-core.js` の移植）と `machi_agents.gd`（`agents.mjs` の移植。上手なボット、誤解ボット5種、でたらめ、何もしない、道具ひとつだけ）。three.js 版の JS を正解として、`tools/golden.mjs` が JS をそのまま動かし、毎月の全状態（地図・区画・段階・電気・通路・float32 の地図はビットのまま、需要の弁や資金は float64 のビットのまま、市民の声）の SHA-256 を記録します。`project/tools/verify_port.gd` がヘッドレスの Godot で同じバイト列を作って照合します（`qa/port-report.json`）。

| 照合 | 結果 |
|---|---|
| playtest の全13スイート × 24 seed（毎月の全状態） | 312 エピソードすべて一致 |
| 地図の生成（363 seed、「別の町」で出る大きな seed を含む） | すべて一致 |
| Math.hypot（V8 のカハン和の計算 https://github.com/v8/v8/blob/main/src/builtins/math.tq を移植） | 4000/4000 ビット一致 |
| 同じ seed と操作のハッシュ3回、保存→復元、合法手の数 | 一致（af6ad721、3381 / 3318 手） |
| ブラウザ（WebAssembly）の中でも | 40 seed の地図と seed 2・7 の12年分が一致（ハーネス R20） |

合わせるためにしたこと: float32 の地図は PackedFloat32Array（代入のたびに JS の Float32Array と同じ丸め）、式は JS と同じ順に計算、Math.round は「床＋半分は切り上げ」、並べ替えは安定ソート、seed の掛け算は JS と同じ倍精度。Math.sin は 960 の見本のうち 40 で最後の1ビットが違いましたが、地図はすべて一致しました（海岸の丸めの境に来ないため）。上手なボットの結果も同じで、24 seed 平均 48,034 人・市制施行 14/24 です。GDScript は1か月 約6〜12 ms（JS は 0.4 ms）。12年分の上手なボットはブラウザで約1.2秒でした。

## ゲームの目標とシミュレーション

市になる条件の一つ目は「人口五万以上を有すること」です（地方自治法 第8条第1項第1号 https://laws.e-gov.go.jp/law/322AC0000000067 ）。評価は `result_of()`: 9年以内に市制施行かつ支持率50%以上で 優、12年以内なら 良、人口3万人以上なら 可、それ以外と財政破綻は 不可。

SimCity Classic のオープンソース版 Micropolis（GPLv3） https://github.com/SimHacker/micropolis を読んで考え方だけ学び、three.js 版で式を自分の言葉で書いたものを、そのまま移植しています（Micropolis のコードは写していません）。RCI の需要の弁、電力網、交通（住宅⇔職場の道路距離）、季節風で風下へ流れる公害、地価、治安、税（7%が中立）。下敷き: Will Wright https://www.gamedeveloper.com/business/the-replay-interviews-will-wright 、Chaim Gingold の SimCity 逆設計図 https://smalltalkzoo.computerhistory.org/%75sers/Dan/uploads/SimCityReverseDiagrams.pdf 、需要と税の数式 https://scarletengineering.substack.com/p/micropolis-and-the-math-behind-the 、冬の北西季節風 https://www.data.jma.go.jp/cpdinfo/climatology/ 。くわしい表と学べること（K1〜K6）は three.js 版の README と `design/knowledge.json` にあります。

## 6つの検証

HKUDS/Game-Anything https://github.com/HKUDS/Game-Anything の公開されている検証の考え方を、コードを写さずに小さく作り直したものです（`qa/ga-checks.mjs` → `qa/verification.json`）。4〜6 は Godot の GDScript のコアで計算します。

| 検証 | 結果 | 数値 |
|---|---|---|
| 1 開いて遊べる | PASS | コンソールエラー0、11状態×2サイズ＋タブレットの証拠 28 枚、Enter・タップでプレイへ、マウス・タッチで建設、R でやり直し 1 秒未満 |
| 2 文字なしでも分かる | PASS | 道具と HUD のボタン15個すべてに絵の印、地図切替・道路一列・発電所で画素が変わる、勝ち負けの画面差 1% 以上 |
| 3 画風どおり | PASS | 盤面の画素のパレット一致 80% 以上、発光判定（glow_metric）全枚合格 |
| 4 一つだけでは勝てない | PASS | 道路だけ・住宅だけ・工業だけ・何もしない、どれも 24 seed で市制施行 0% |
| 5 都市ルールが効く | PASS | 誤解ボットはどれも上手なボットより大きく劣る。風をなくすと K1 の差が 45.7% 縮む |
| 6 再現できて学習できる | PASS | 同じハッシュ3回、保存→復元一致、未知の seed 5000-5023 で random 8 < upwind 22,052 < informed 46,038 人（差の95%信頼区間の下限 > 0） |

数値は最新の `check.sh` の値で、`qa/verification.json` と `qa/handoff.md` にあります。

## 画風

**本城直季『small planet』風のティルトシフト・ミニチュア**。本城直季は 4×5 の大判カメラで「逆あおり」を使い、ピントの帯を狭めて上下をぼかし、いつも高いところから撮ります（CINRA https://www.cinra.net/article/column-shashin-honjonaoki 、デジカメ Watch https://dc.watch.impress.co.jp/cda/exib/2006/04/21/3674.html 、IMA ONLINE https://imaonline.jp/articles/interview/20210824naoki-honjo/ ）。桜井政博「ミニチュアに見える原因は俯瞰・上下ぼかし・高彩度」（ https://github.com/kociden/sakurai-skill ）。ティルトシフト風加工の手順 https://librearts.org/2011/11/toy-plug-in-for-gimp-simplifies-creating-tilt-shift-fakes/ 。

Godot での作り（`project/scripts/game/view.gd`、`city_render.gd`、`project/shaders/`）:

- **深度で決めるぼかし**: Compatibility では画面テクスチャのミップマップが使えないため（ https://docs.godotengine.org/en/stable/tutorials/shaders/screen-reading_shaders.html ）、three.js 版と同じ段取りをサブビューポートで組みました。3D の世界を HDR のサブビューポートに描き、最後に全画面の板が深度テクスチャから「逆あおり」のピントの外れ（CoC）を出して、乗算のブレンドでアルファにだけ書き込みます。半解像度（LOW は1/4）の 13 タップの円形ぼかしを2段（4.5 px と 9 px）作り、合成のシェーダーで CoC に応じて混ぜます。ぼかしのビューポートは入れ子にして、世界→ぼかし→ぼかし→画面の順に同じフレームで描きます。
- **光は three.js r170 と同じ数で自前に計算**: Godot の Compatibility の経路を較正用の板と世界のビューポートの読み戻しで測ると、ALBEDO と EMISSION は sRGB として読まれて線形に直され、出力で sRGB に戻され、さらに影つきの太陽は別の加算パスで描かれてパスどうしが sRGB の後で足されていました（海が紺色に、霞が白っぽくなった原因）。そこで色はすべて線形で計算して `lin_to_srgb()` で渡し、太陽（Lambert 強さ 3.7/π と粗さ 0.85 の小さな GGX）、空の半球光（青みの空と灰色の地面の照り返し）、霞（視点からの深さの smoothstep）を全部 `light()` の中で1回で足します。直した後、海の同じ画素が three.js (19,73,83) に対して (15,73,83)。合成のシェーダーで Khronos PBR Neutral のトーンマップ（ https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral ）と sRGB への変換、彩度×1.12・コントラスト×1.06、10% の周辺減光をかけます（three.js の OutputPass と tiltshift.js と同じ順。ぼかしも表示値で平均）。`light()` の書き方 https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/spatial_shader.html 。ブルームと発光は使いません。くわしくは `knowledge/visual/godot-web-port-from-threejs.md`。
- カメラ: 南南西から俯角47°、画角25°。盤面の陸の輪郭が画面内にあり、四隅の表示と道具のどれとも重ならない最短の距離を、縦の中心41通り×二分探索で求め、視錐台をずらす投影（Camera3D の frustum モード）で置きます。Camera3D の `project_ray_normal` はこのずらしを無視するので（ https://docs.godotengine.org/en/stable/classes/class_camera3d.html ）、クリックした敷地は投影行列の逆行列から自前で求めています。
- 模型: 建物・木・車・電柱はすべてコードで作り、種類ごとに MultiMesh で1回の描画にまとめます（ https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html ）。Compatibility は MultiMesh の頂点色にインスタンスの色を掛けるので、インスタンスの色は白にして、屋根や看板の色はインスタンスのカスタムデータで渡します。地形は影を落とさず（three.js と同じ）、太陽の影の範囲はカメラの距離に合わせて伸ばします（スマホの遠いカメラでも影が出る）。壁は区画ごとに5色、瓦屋根は段の線、アパートとビルの高さは 0.85〜1.3 倍。
- 盤面の外: 行ごとにずらした区画の田んぼと畦、麦・刈田・畑の塊、北西の丸い樹冠の丘、川の上流、県道の続き、集落と屋敷林、砂浜、浅瀬の帯、海と沖。盤面の端から8マスかけて彩度を落として霞へ（遊べる盤面が一番コントラストが高い）。
- 区画: 用途地域の色は都市計画図の慣例色（国土交通省 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm ）。空き区画は造成地＋用途の色の縄と杭、建った区画は砂利・舗装・構内に用途の色。HIGH だけ区画の小物（車・自販機・幟・室外機・ブロック塀と植木）。
- 色は three.js 版と同じパレット（`project/scripts/game/pal.gd`）。地図は単色の5段で、凡例に 低／高 を必ず出します。

## Steam の似たゲームから学んだこと（visual2 を土台に）

three.js 版の visual2 で、Town to City（ https://store.steampowered.com/app/3115220/ ）、Pocket City 2（ https://store.steampowered.com/app/3566200/ ）、ISLANDERS（ https://store.steampowered.com/app/1046030/ ）、Mini Motorways（ https://store.steampowered.com/app/1127500/ ）、Dorfromantik（ https://store.steampowered.com/app/1455840/ ）のストアのスクショ・トレーラー・HUD を見比べて手法だけを学びました（アセット・コード・配色は使っていません）。Godot 版はこの結果をそのまま土台にしています。

| 学び | 出典 | このゲームでの形 |
|---|---|---|
| 低い暖色の太陽と青みの空の光、彩度を上げすぎない | Town to City https://gamingtrend.com/previews/town-to-city-preview-its-the-little-things-in-life/ 、Dorfromantik https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design | 高度約31°の暖色の太陽、青みの半球光、仕上げの彩度 1.12 |
| 明暗の構造は盤面が主役 | Dorfromantik、ISLANDERS https://gameworldobserver.com/2019/06/14/islanders | 霧を近くに寄せ、盤面の外は減彩して霞へ |
| 地面は落ち着かせ、色は意味のある物に | Mini Motorways https://www.gamedeveloper.com/audio/-i-mini-motorways-i-and-the-delicate-art-of-marrying-complexity-and-minimalism | 田の緑を抑え、畦は区画の境目だけ、空き区画は用途の色の縄と杭 |
| 役割ごとに四隅へ、記号＋短いラベル＋キー番号 | Pocket City 2、Town to City | 左上＝町の札、右上＝日付・速さと財政・税率、下＝グループ分けした道具。需要の棒を住・商・工のボタンに |
| 目標の進み具合を主役に、置く前に結果を見せる | ISLANDERS | 人口を一番大きな数字に、市まであと○人、プレビューの札をゴーストのすぐ上に |

くわしくは `knowledge/visual/steam-small-city-builders-look-and-ui.md`。

## 書体

3書体（three.js 版と同じサブセットとライセンス表記を流用。`project/fonts/`）。Godot は WOFF2 をそのまま読めます。

| 役 | 書体 | URL |
|---|---|---|
| 題字・日付・印・決算の見出し | Murecho Black | https://fonts.google.com/specimen/Murecho |
| 本文・ボタン | Zen Kaku Gothic New Medium / Bold | https://fonts.google.com/specimen/Zen+Kaku+Gothic+New |
| 数字（等幅、和字は Zen Kaku に代替） | Azeret Mono SemiBold | https://fonts.google.com/specimen/Azeret+Mono |

## 日本語の文言

three.js 版と同じ文言です（SFC版シムシティのメッセージ https://cour89.com/simcity/tips/messages.php の書き方に合わせ、文はこのゲーム用に書いたもの）。HUD は体言止め、1つの概念に1つの言葉、「〜しよう！」は使いません。新しく足した文言はありません（読み込み画面も題字だけ）。

## 音

15音すべて three.js 版と同じ Audio Studio MCP（ https://github.com/kanaworksai-hue/audio-studio-mcp 、Stable Audio Open https://huggingface.co/stabilityai/stable-audio-open-1.0 ）製の ogg を流用し、音量・ループ・ダッキングも同じ `sound/mix.json` で決めます（Godot ではバス SFX・UI・Music に分け、setTargetAtTime と同じ指数の近づき方で動かす）。クレジット: **Powered by Stability AI**。優先度は 市制施行 > 決算 > 知らせ > 建設 > UI > 環境音。

## 桜井政博の原則

sakurai-skill https://github.com/kociden/sakurai-skill から当てはめたもの（three.js 版と同じ遊びなので原則も同じ。Godot 版で手を入れたところを最後の列に）:

| 原則 | このゲームでの形 | Godot 版で |
|---|---|---|
| §1 リスクとリターン | 工業と火力は働き口と安い電気をくれるが煙が風下へ。プレビューに「煙は南東へ（北西の風）」と煙の先3マスのゴースト。税は上げると今のお金、需要は下がる | 同じ |
| #228 一言で言える特性 | 道具ごとのプレビューの一言（道路＝つなぐ、火力＝安いが煙）と費用の札 | 同じ |
| §3 ゴールを目の前に | 町の札で人口を一番大きく、太い帯と「市まで あと○人」。決算で1年の人口の増減 | 同じ |
| §3 ほめる演出 | 人口5万の月に町の札が「鷺ノ浦市」、格の札が朱の「市」に、市制施行の印 | 同じ |
| #145 大事なものを大きく | 人口と資金を一番大きく、道具はよく使う順にグループ分け、選択中は墨の地に反転 | 同じ |
| #018 視線誘導とウィンドウ化 | 役割ごとの塊を四隅に、盤面の真上と中央を空ける | 盤面を塊の外に収める計算も移植 |
| §9 HUD は遊びやすくなる量だけ | 需要の棒を道具のボタンに。プレビューの札はゴーストのすぐ上、出ている間は知らせを隠す | 同じ |
| §5・§7 手応え | 置いたとき足場0.4秒→つぶれと戻り、砂ぼこり、音。市制施行はヒットストップ150 ms と縦の揺れ | 費用の札を盤面の実際の位置に出す |
| #010 光を描く | 低い暖色の太陽、青みの空の光、日なたと日陰で色相も変わる | Godot の光を使わず three.js と同じ数で自前に計算して、見た目をそろえた |
| #030 判定のある物を強調 | 盤面が一番コントラストが高い、外は霞 | 同じ |
| #063 スケール感 | 彩度は 1.12 倍まで、強い色は意味のある物だけ | 同じ |
| §2 リトライは迅速に | 結果から R／もう一度 で同じ町を1秒未満で | 同じ |
| §4 遅さは罪 | 0.3秒を超えるフェードなし、決算カードはタップですぐ閉じる | 起動時に12年分を計算しないよう、タイトルの町を先に計算して同梱 |
| §9 UI・#238 言葉がなくても | 390 px でも読めるアイコン＋数字、色だけに頼らない（凡例の低／高、稲妻の印、縄と杭） | ボタンの絵は同じ SVG を起動時にラスタライズ |
| §11 パラメーターを外に | `machi_sim.gd` の定数表だけが調整表（JS の P と同じ値） | 同じ |
| §10 SEの優先度 | 市制施行 > 決算 > 知らせ > 建設 > UI > 環境音 | 同じ |

## 見た目レビューとプレイ動画

見た目の判断は Claude Opus を Art Director にして行いました（`claude -p --no-session-persistence --model opus --effort max`、読み取り専用。手順は https://github.com/lockdef/ai-game-team の skills/de-ai-slop-look-review）。毎回、ハーネスの証拠 28 枚（Godot 版）と、公開中の three.js 版（visual2）の同じ 28 枚を before として渡し、three.js | Godot の比較画像、コンタクトシート、実写のティルトシフト写真（Wikimedia Commons、レビュー用）、Steam の5本のスクショと HUD の切り出し（レビュー用）、性能、コードとシェーダー、前回のレビューと直した内容、動画のコンタクトシートを読ませ、「three.js 版より悪いところ」と「エンジンを移したことで出た不具合」を must_fix と should_fix で出させて、両方が空になるまで直しました（スクショと写真はリポジトリに入れていません）。

| 回 | 判定 | overall | three.js 版と比べて | 主な直し |
|---|---|---|---|---|
| g0 | FAIL | 6 | 光・構図・環境・UI・スマホが悪い | スマホとタブレットで影が出ない（影の範囲をカメラの距離に合わせる）、地形が自分に影を落として丘が黒い（地形は影を落とさない）、海が紺色で霞が白っぽい（下の色の通り道の不具合）、結果の判が傾かない・スマホで資金が左に寄る（コンテナが回転を戻す）、LOW の木に接地影、結果の表の幅 |
| g1 | FAIL | 7 | 環境だけ少し悪い、ほかは同じ | 波の線と煙が薄い（Godot は半透明を sRGB の値の上で混ぜるので不透明度を上げる）、地図の色分けの下に電線が隠れる |
| g2 | FAIL | 7 | 環境だけ悪い（スマホだけ） | スマホで海の点がぼけすぎるという指摘。three.js のぼかし半径を確かめると同じ（DPR で縮めて CSS px でそろえている）、構図も同じ、海の細かい明暗も4コマ平均で同じ（3.78 対 3.89）と測って報告。g0 で入れた霞の幅の伸ばしを three.js と同じ固定に戻す（靄の原因は色の通り道で、もう直っていた） |
| g3 | PASS | 7 | すべて同じ | （should_fix）道具のラベルを太字に |
| g4 | PASS | 7 | すべて同じ | （should_fix）地図の一番薄い段の不透明度（three.js の 96/255 を Godot の混ぜ方で同じに見える 128/255 に） |
| g5 | PASS | 7 | すべて同じ | must_fix なし、should_fix なし（最終ビルドと最終動画） |

一番大きかったのは g0 の「海が紺色、霞が白っぽい」でした。Godot の Compatibility の経路を測ると、ALBEDO と EMISSION は sRGB として読まれ、影つきの太陽は別の加算パスで描かれて sRGB に戻した後で足されていたので、空の光と霞も太陽と同じ `light()` に入れて1回で計算するようにしました（上の「画風」と `knowledge/visual/godot-web-port-from-threejs.md`）。

プレイ動画は録画モード（`?record=30&bot=1&seed=2`）の固定ステップ撮影です。three.js 版と同じ編集（1年目の道路・発電所・区画、公害と地価の地図、育つ町、8年3月の市制施行、町へ寄るカット、12年度の決算と結果）で 62 秒。`window.__rec.next()` が撮らない月をその場で進めて、撮る1コマだけを次のフレームで描き、CDP で1枚ずつ撮ります。音は録画ログを three.js 版の `audio.js` のオフライン描画（同じ `sound/mix.json`）に流して作り、2パスの loudnorm で約 -16 LUFS（実測 -15.7 LUFS、真のピーク -1.4 dBTP）に整えました（1280x720、30 fps、H.264＋AAC、61.9 秒）。動画はリポジトリには入れていません。録画の方法: https://github.com/lockdef/ai-game-team （skills/deterministic-gameplay-video）。

## 性能

品質の段階 LOW / HIGH / AUTO（AUTO は2秒平均が18.5 ms を超えたら1段下げる）。描画の解像度の上限 DPR 1.5/2、MSAA 2x/4x、影マップ 2048/4096（1枚の正射影、範囲はカメラの距離＋45）、ぼかし 1/4・1/2 解像度、盤面外の木 300/1400 本、車 24/60 台、煙 36/120 個、地形の分割 80/120、区画の小物は HIGH だけ、LOW は木の影を落とさず接地影の板にする。満杯の町（city-full）120 フレームの最大値で、3D の本描画と影の描画の合計です（Compatibility は影のパスの描画回数を数えないので、影を落とす物の数を足しています。UI の 2D の描画は別に数えます。`qa/handoff.md`）:

| 段階 | draw calls | triangles | 予算 |
|---|---|---|---|
| HIGH 1280x720 | 60 | 約 24.4 万 | < 120 / < 300k |
| LOW 1280x720 | 54 | 約 13.1 万 | < 80 / < 150k |
| LOW 390x844（DPR 2） | 54 | 約 13.1 万 | < 80 / < 150k |

（三角形の数は走る車の台数で数十ずつ揺れます。毎回の正確な値は `qa/handoff.md`。）

フレーム時間は `qa/bench-gpu.mjs`（`qa/bench.json`）で測ります。ヘッドレス Chrome は vsync で 16.7 ms に頭打ちになるので、`--disable-gpu-vsync --disable-frame-rate-limit` の頭打ちなしでも測り、毎フレーム Godot の WebGL2 から1画素読み出して GPU の完了を待ちます（スイッチの一覧 https://peter.sh/experiments/chromium-command-line-switches/ ）。M2 Max（ANGLE Metal）で頭打ちなしの中央値 約2.2〜3.7 ms（頭打ちありは全行 16.7 ms）。シミュレーションの1か月は GDScript でブラウザ上 約8 ms（12年分の上手なボットで約1.2秒）。

## モデル

3Dモデルはすべて `project/scripts/game/geo.gd` のコードで作った自作です（ダウンロード・購入した素材はありません）。three.js 版と同じ形の一覧: 住宅（平屋・二階家・アパート・マンション）、商業（商店・店舗付き住宅・雑居ビル・百貨店風ビル）、工業（のこぎり屋根の町工場・倉庫・紅白煙突の工場・タンクのプラント）、火力発電所、水力、警察署、公園、橋、杉と広葉樹、車、足場、電柱。Godot https://godotengine.org/ 。

## ライセンス

`LICENSES.md` を見てください。

## 出典

- Godot https://godotengine.org/download/macos/ 、 https://github.com/godotengine/godot/releases/tag/4.7.2-stable 、Web 書き出し https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html 、 https://godotengine.org/article/progress-report-web-export-in-4-3/ 、レンダラー https://docs.godotengine.org/en/stable/tutorials/rendering/renderers.html 、画面を読むシェーダー https://docs.godotengine.org/en/stable/tutorials/shaders/screen-reading_shaders.html 、空間シェーダー https://docs.godotengine.org/en/stable/tutorials/shaders/shader_reference/spatial_shader.html 、Camera3D https://docs.godotengine.org/en/stable/classes/class_camera3d.html 、MultiMesh https://docs.godotengine.org/en/stable/tutorials/performance/using_multimesh.html 、JavaScriptBridge https://docs.godotengine.org/en/stable/classes/class_javascriptbridge.html 、画面の大きさ https://docs.godotengine.org/en/stable/tutorials/rendering/multiple_resolutions.html
- GitHub Pages と COOP/COEP https://github.com/orgs/community/discussions/13309
- Khronos PBR Neutral https://github.com/KhronosGroup/ToneMapping/tree/main/PBR_Neutral
- 地方自治法 https://laws.e-gov.go.jp/law/322AC0000000067
- Micropolis（GPLv3、読むだけ） https://github.com/SimHacker/micropolis
- Will Wright https://www.gamedeveloper.com/business/the-replay-interviews-will-wright
- Chaim Gingold, SimCity Reverse Diagrams https://smalltalkzoo.computerhistory.org/%75sers/Dan/uploads/SimCityReverseDiagrams.pdf
- Micropolis の数式 https://scarletengineering.substack.com/p/micropolis-and-the-math-behind-the
- SFC版シムシティのメッセージ https://cour89.com/simcity/tips/messages.php
- 国土交通省 用途地域 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm
- 気象庁 https://www.data.jma.go.jp/cpdinfo/climatology/
- 本城直季 https://www.cinra.net/article/column-shashin-honjonaoki 、 https://dc.watch.impress.co.jp/cda/exib/2006/04/21/3674.html 、 https://imaonline.jp/articles/interview/20210824naoki-honjo/
- ティルトシフト https://librearts.org/2011/11/toy-plug-in-for-gimp-simplifies-creating-tilt-shift-fakes/
- 桜井政博 https://github.com/kociden/sakurai-skill
- Game-Anything（検証の考え方） https://github.com/HKUDS/Game-Anything
- 書体 https://fonts.google.com/specimen/Murecho 、 https://fonts.google.com/specimen/Zen+Kaku+Gothic+New 、 https://fonts.google.com/specimen/Azeret+Mono
- 音 https://github.com/kanaworksai-hue/audio-studio-mcp 、 https://huggingface.co/stabilityai/stable-audio-open-1.0
- Steam のストアページ（visual2 で見た5本） https://store.steampowered.com/app/3115220/ 、 https://store.steampowered.com/app/3566200/ 、 https://store.steampowered.com/app/1046030/ 、 https://store.steampowered.com/app/1127500/ 、 https://store.steampowered.com/app/1455840/
- visual2 の手法の出典 https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design 、 https://gameworldobserver.com/2019/06/14/islanders 、 https://www.gamedeveloper.com/audio/-i-mini-motorways-i-and-the-delicate-art-of-marrying-complexity-and-minimalism 、 https://gamingtrend.com/previews/town-to-city-preview-its-the-little-things-in-life/
