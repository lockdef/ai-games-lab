# 町から市へ（まちからしへ）

川の河口にある 鷺ノ浦町 の町長になって、12年（144か月）のうちに人口5万人をめざす1画面の街づくりです。道路を引き、住宅地・商業地・工業地を指定し、発電所と公園と警察署を置き、税率を決めます。北西の丘と南の海にはさまれた 24×24 の盤面を、本城直季『small planet』のようなティルトシフトのミニチュア写真として見せます。1回6〜12分。

## 遊び方・操作

- 目的: 12年以内に人口5万人で「市制施行」。決算（毎年4月）で資金がマイナスなら財政破綻で終わり。12年目の終わりに 優／良／可／不可 の判が押されます。
- 建てる: 下の道具を選び、敷地を1回タップ（クリック）するとゴーストと費用と一言が出ます。同じ敷地をもう一度タップすると建ちます。撤去は1回で実行。
- まとめて指定: 道路・住宅地・商業地・工業地は、押したまま引きずると一列（四角）にまとめて指定できます（タッチも同じ）。
- 時間: 一時停止／普通（1か月2秒）／速い（0.6秒）。一時停止中も建てられます。
- 地図: 用途→電力→交通→公害→地価→治安→なし の順に色分け。公害では風向きの矢印も出ます。
- キー: 1〜9 道具、O 地図、Space 一時停止⇔普通、F 速さ、M 音、R（結果画面）同じ町でもう一度、Enter（タイトル）はじめる。
- カメラ: ホイール／ピンチで寄る・引く、右ドラッグ（タッチは道具が施設のとき）で移動。盤面は HUD と道具の間に必ず全部収まります。
- 開発用: `?seed=N`、`?q=low|high|auto`、`?state=title|play-early|play-mid|overlay-pollution|overlay-landvalue|kessan|city|city-full|closeup|result-win|result-loss`、`?record=30&bot=1&seed=N`（録画モード）。

## ゲームの目標（人口5万と地方自治法第8条）

市になる条件の一つ目は「人口五万以上を有すること」です（地方自治法 第8条第1項第1号 https://laws.e-gov.go.jp/law/322AC0000000067 ）。ゲームでは人口5万人に届いた月に「市制施行」の朱印を押し、その後も12年目まで町（市）を育てられます。評価は `game-core.js` の `resultOf()`: 9年以内に市制施行かつ支持率50%以上で 優、12年以内なら 良、人口3万人以上なら 可、それ以外と財政破綻は 不可。

## シミュレーションの仕組み

SimCity Classic（1989）のオープンソース版 Micropolis（GPLv3） https://github.com/SimHacker/micropolis を**読んで考え方だけ学び、コードは1行も写していません**。式はすべて自分の言葉で書き直しました（`game-core.js`、`P` 表が唯一の調整表）。Will Wright の「ストックとフローの Forrester モデル＋セル・オートマトンの層」という説明（ https://flylib.com/books/en/4.479.1.114/1/ 、 https://www.gamedeveloper.com/business/the-replay-interviews-will-wright ）と、Chaim Gingold の SimCity 逆設計図 https://smalltalkzoo.computerhistory.org/%75sers/Dan/uploads/SimCityReverseDiagrams.pdf 、需要と税の数式の解説 https://scarletengineering.substack.com/p/micropolis-and-the-math-behind-the を下敷きにしています。

| 層 | このゲームでの計算 |
|---|---|
| RCI需要 | 住宅・商業・工業の「弁」。働き手と働き口の比、商業は人と職の合計、工業は外の市場（`extMarket`）で計算し、税の効き（`taxEffect`）を足して ±上限で切ります。Micropolis の setValves には住宅の比を工業の比で上書きしてしまう既知のバグがありますが、ここでは分けたままにしています。 |
| 電力 | 建物がつながった塊ごとに発電量（火力60区画・水力25区画）を数え、近い区画から順に給電。電気のない区画は育たず衰えます。 |
| 交通 | 住宅→職場、職場→住宅の道路距離（22区画まで）をたどって通行量を積み、混むと公害が出ます。 |
| 公害と季節風 | 工業・火力・渋滞が出す煙を、月ごとの風（冬は北西、夏は弱い南東）で風下へ流し、3回ならして森・公園・海で吸収。010「砂丘物見」の風の移流と同じ考え方です。冬の北西季節風は気象庁の説明 https://www.data.jma.go.jp/cpdinfo/climatology/ に合わせました。 |
| 地価 | 町の重心からの距離、川と海・森・公園の近さで上がり、公害と犯罪で下がります。地価の4段階で建物の高さ（1〜4）が決まります。 |
| 治安 | 128−地価＋密度−警察署の範囲。範囲は電気の通った警察署から6回ならして広げます。 |
| 税 | 7%が中立。上げるほど需要が二乗で落ち、市民の声に「税金が高い」が出ます。収入は区画の人口×地価×税率。 |

## 学べること（K1-K6）

知識はクイズではなく判定ルールそのものに入れてあります（`design/knowledge.json`、出典と境界つき）。それぞれ「その知識を持たないボット」を作り、上手なボット（informed）と比べて効いていることを確かめました。

| ルール | 内容 | 誤解ボット | 出典 |
|---|---|---|---|
| K1 煙は風下へ | 工業と火力は住宅の風下（南東の海側）へ。 | upwindIndustry | 気象庁 https://www.data.jma.go.jp/cpdinfo/climatology/ 、Micropolis（読むだけ） |
| K2 用途を分ける | 住宅と工業の間に緩衝（用途地域）。 | mixedZones | 国土交通省 用途地域 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm |
| K3 電気が先 | 発電所を区画より先に。電気のない区画は衰える。 | powerLate | SFC版のメッセージ https://cour89.com/simcity/tips/messages.php |
| K4 税は7% | 高い税は需要を殺す。 | highTax（14%） | https://scarletengineering.substack.com/p/micropolis-and-the-math-behind-the |
| K5 住・商・工の釣り合い | 住む人には働き口、店には客が要る。 | onlyHouses | Will Wright https://www.gamedeveloper.com/business/the-replay-interviews-will-wright |
| K6 地価が高さを決める | 中心・水辺・緑・公園で地価が上がり、高い建物が建つ。 | mixedZones | 地価の段階 https://www.neoseeker.com/simcity-nes/faqs/3052220-walkthrough.html |

## 6つの検証

方法は HKUDS/Game-Anything https://github.com/HKUDS/Game-Anything の公開されている検証の考え方を、コードを写さずに小さく作り直したものです（`qa/ga-checks.mjs` → `qa/verification.json`）。数値は最新の `check.sh` の値です。

| 検証 | 結果 | 数値 |
|---|---|---|
| 1 開いて遊べる | PASS | コンソールエラー0、11状態×2サイズの証拠、Enter・タップでプレイへ、マウス・タッチで建設、R でやり直し 1 秒未満（実測 約50 ms） |
| 2 文字なしでも分かる | PASS | 道具とボタン15個すべてにSVGの印。地図切替 15.9%、道路一列 1.0%、発電所 0.9% の画素変化（基準 0.1%）。勝ち負けの画面差 40.0%（基準 1%） |
| 3 画風どおり | PASS | キャンバス画素のパレット一致 最小 93.6%（ΔE12以内。パレットにティルトシフトの色補正と、晴天の模型の陽と陰の幅 0.6〜1.12 倍を掛けた色と比べる）、発光判定 22枚すべて合格 |
| 4 一つだけでは勝てない | PASS | 道路だけ・住宅だけ・工業だけ・何もしない、どれも 24 seed で市制施行 0% |
| 5 都市ルールが効く | PASS | 上手なボットに対する人口比 upwind 0.55、mixed 0.86（市制施行率 −0.50）、powerLate 0.38、highTax 0.00、onlyHouses 0.03。風をなくすと K1 の差が 21,721→11,797 人（−45.7%） |
| 6 再現できて学習できる | PASS | 同じ seed と操作で同じハッシュ3回、保存→復元で一致、`window.__env` は Node と同じ形。未知の seed 5000-5023 で random 8 < upwind 22,052 < informed 46,038 人（差の95%信頼区間の下限 > 0） |

24 seed の試遊（`playtest.mjs` → `qa/playtest-report.json`）: 上手なボット 平均 48,034人・市制施行 14/24、何もしない・でたらめ・単一道具はすべて 0/24。

## 画風

**本城直季『small planet』風のティルトシフト・ミニチュア** — 本物の日本の河口の町を、高いところから大判カメラの逆あおりで撮ったように見せます。調べた方法（AIの思いつきでは決めていません）:

- 本城直季は 4×5 の大判カメラで「逆あおり」を使い、ピントの帯を狭めて上下をぼかす（CINRA https://www.cinra.net/article/column-shashin-honjonaoki ）。いつも高いところから撮る。高さが現実を模型に見せる。広角は歪むのでやや長めのレンズ（デジカメ Watch 2006 https://dc.watch.impress.co.jp/cda/exib/2006/04/21/3674.html 、IMA ONLINE https://imaonline.jp/articles/interview/20210824naoki-honjo/ ）。
- 桜井政博「ミニチュアに見える原因は俯瞰・上下ぼかし・高彩度」（sakurai-skill graphics https://github.com/kociden/sakurai-skill ）。
- ティルトシフト風加工の手順: 高い視点、上下のぼかし、彩度とコントラストを上げる（ https://librearts.org/2011/11/toy-plug-in-for-gimp-simplifies-creating-tilt-shift-fakes/ ）。ゲームでの例は『ゼルダの伝説 夢をみる島』（2019）のジオラマ表現 https://soyouwannagame.dev/watch/tilt-shift/ 。

実装（`tiltshift.js`、`city-render.js`、`main.js`）:

- **深度で決めるぼかし**（画面の帯ではない）: 深度テクスチャから距離を出し、ピント面を地面と逆向きに傾けた「逆あおり」で、カメラの注目点を通る横の帯だけがシャープ。帯の外は 13 タップの円形ぼかし2段（4.5 px と 9 px、半解像度。LOW は1/4解像度）を CoC で混ぜます。高い建物も帯の上ではぼけます。同じパスで彩度×1.25、コントラスト×1.08。ブルームとビネットは使いません。
- カメラ: 南南西から俯角47°、画角25°（やや長めのレンズ）。盤面の四隅が HUD と道具の間に収まる距離を二分探索し、`setViewOffset` でその空き領域の中心に置きます。クローズアップは俯角40°で寄り、ぼけを少し弱めます。
- 光: 西南西からの午後の太陽（r155 以降の物理単位 https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733 ）、空の色の半球光、2048 の影マップ、全建物の下に柔らかい接地影。
- 模型らしい材質: 粗さ0.85の平塗り。瓦屋根は段の線をシェーダーで入れ、窓は昼の空を映す暗い青灰（光らせない）。建物は道路の方を向き、壁は5色（漆喰・生成り・灰白・砂色タイル・桜鼠）から区画ごとに選び、アパートやビルは高さを 0.85〜1.3 倍にばらつかせます。裏側にも窓の帯。
- 日本の町らしさ: まっすぐな道路の2マスごとにコンクリートの電柱と2本の電線、紅白の煙突、のこぎり屋根の町工場、左側通行の車。
- 盤面の外: 田んぼと畦と畑のパッチワーク、北西の杉と広葉樹の丘（丸い樹冠の起伏をシェーダーで）、川の上流、県道の続き、砂浜と海を霧まで続けます（盤面の端で空白に切れない）。盤面の空き地も2×2マスの田んぼと畦なので、町は田畑の中に育ちます。
- タイトルと結果: 横長の画面ではカードを左に寄せ、右に町を収めます（タイトルは同じ seed の12年後の町を見本として表示）。縦長のスマホではカードを下に置き、町をその上に収めます。
- 区画: 用途地域の色は都市計画図の慣例色（国土交通省 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm ）: 住居系＝緑、商業系＝桃、工業系＝水色。指定しただけの区画は杭と白線。

パレット（`palette.js` が唯一の定義。ハーネスもここを読みます）:

| 名前 | 色 | 用途 |
|---|---|---|
| 若苗 | #a9b85c | 空き地の草、田 |
| 青田 | #6f8f45 | 田、生け垣、広葉樹 |
| 杉森 | #3f5a3a | 杉、丘 |
| 川 / 海 / 沖 | #6f9a9c / #3f6f86 / #2f566b | 水 |
| 瓦 / 燻し瓦 | #6f747a / #4c5055 | 屋根 |
| 漆喰 / 紙 | #ece4d2 / #ebe4d4 | 壁、UI の紙 |
| 生成り / 灰白 / 砂色タイル / 桜鼠 | #e3d6bd / #d2d0c9 / #cbb79b / #dccbc3 | 壁の色（区画ごと） |
| 錆朱 / 浅葱屋根 / 紅 | #b0533a / #5e8f95 / #b8402e | トタン屋根、看板、紅白煙突 |
| 鉛（道）/ 白線 | #6e6f6a / #e8e6de | 道路 |
| スレート / コンクリート | #9a968c / #b9b4a8 | 工場、護岸 |
| 窓ガラス | #56666d | 窓 |
| 砂浜 / 畦 / 畑の土 | #d8c9a0 / #b9bd7f / #8f7d55 | 盤面の外 |
| 煙 / 墨 / 空 / 朱 | #c9c6bd / #26231f / #c8d6dc / #c0392b | 煙、線、背景、印（朱は印だけ） |
| 住居系 / 商業系 / 工業系 | #9cc16a / #e39a9a / #8fb4d6 | 用途地域 |

地図の色は単色の5段: 公害 漆喰→煙→スレート→#6d675f→#4a3f35、地価 紙→#e8d9a8→#d4b56a→#b8873a→#8a5a22、交通 紙→#e9c9a0→#d89a5e→#b8613a→#7f2f20、電力 #e3c35a／#4a5a6a、治安 紙→#c9cbd6→#9aa0b8→#6a7194→#3c4268。凡例に5段と 低／高 を必ず出し、色だけに頼りません。

## 書体

3書体まで（ゲーム書体の選び方 G-JOB https://game-matching.jp/g-job-agent/news_articles/229 ）。

| 役 | 書体 | 理由 | URL |
|---|---|---|---|
| 題字・日付・印・決算の見出し | Murecho Black | 公共サインのような幾何学的なゴシック。町役場の看板に合う | https://fonts.google.com/specimen/Murecho |
| 本文・ボタン | Zen Kaku Gothic New Medium / Bold | メニューで読みやすい角ゴシック | https://fonts.google.com/specimen/Zen+Kaku+Gothic+New |
| 数字 | Azeret Mono SemiBold（等幅数字） | 資金と人口の桁がそろう | https://fonts.google.com/specimen/Azeret+Mono |

WOFF2 は元の TTF から fonttools で使う字だけに切り出したものです（`de-ai-slop-look-review/subset_fonts.py`）。最後の文言（クリックで閉じる など）で Zen Kaku Gothic New を切り直し、UI の全字が入っていることを fontTools の文字表で確認しました（Zen Kaku の TTF は https://github.com/google/fonts の ofl/zenkakugothicnew）。

## 日本語の文言

日本の街づくりゲーム（SFC版シムシティのメッセージ https://cour89.com/simcity/tips/messages.php ）の書き方に合わせ、文はこのゲーム用に書きました。HUD は体言止め、1つの概念に1つの言葉、「〜しよう！」は使いません。

| 場所 | 文言 |
|---|---|
| タイトル | 町から市へ ／ 鷺ノ浦町 町長 ／ 人口5万。12年の任期。／ はじめる ／ 遊び方 ／ 音 あり・音 なし ／ 音 Powered by Stability AI |
| 遊び方 | 道具を選び、タップで確認、同じ敷地をもう一度タップ。／ 道路と用途地域は引きずって連続指定。／ 住宅・商業・工業の需要を見て広げる。／ 発電所を先に。煙は風下へ流れる。／ 12年以内に人口5万。資金不足は財政破綻。／ とじる |
| HUD | ○年○月 ／ 一時停止・普通・速い ／ 資金 ○億○万円 ／ 人口 ○人 ／ 市まで あと○人 ／ 市制施行済み ／ 住・商・工 ／ 支持率 ○% ／ 北西の風 など |
| 道具 | 道路 ／ 住宅地 ／ 商業地 ／ 工業地 ／ 火力 ／ 水力 ／ 公園 ／ 警察署 ／ 撤去 ／ 地図 ／ 税率− ／ 税率 ○% ／ 税率＋ |
| 一言（プレビュー） | つなぐ ／ 人が住む・働き口が要る ／ 住宅の近くで育つ ／ 働き口・煙が出る ／ 安いが煙 ／ 高いがきれい・川だけ ／ 地価を上げる ／ 治安 ／ 取り壊す ／ 煙は南東へ（北西の風） ／ 置けません ／ 資金不足 ／ 需要 ＋○ |
| 助役 | まず道路から。県道につなげましょう ／ 発電所を建てないと町は育ちません ／ 冬は北西の風で煙が南東へ。工業地は海側へ |
| 市民の声・知らせ | 住宅地が足りません ／ 商業地が足りません ／ 工業地が足りません ／ 電力が足りません。発電所を建ててください ／ 交通渋滞がひどくなっています ／ 公害が広がっています ／ 犯罪が増えています ／ 税金が高いという声が出ています ／ 働き口が足りません ／ 特になし |
| 決算 | 決算 ／ 歳入 ／ 歳出 ／ 収支 ／ 人口 ○人（＋○）／ 市民の声 ／ タップで閉じる |
| 地図 | 用途 ／ 電力 ／ 交通 ／ 公害 ／ 地価 ／ 治安 ／ 低 ／ 高 |
| 結果 | 市制施行 ／ 優・良・可・不可 ／ 財政破綻 ／ 12年の記録 ／ 人口 ／ 支持率 ／ 市になった年 ／ 資金 ／ 人口5万は市の第一条件 ／ 決算で資金が不足 ／ もう一度 ／ 別の町 |

## 音

15音すべてを Audio Studio MCP（ https://github.com/kanaworksai-hue/audio-studio-mcp 、ローカルの Stable Audio Open https://huggingface.co/stabilityai/stable-audio-open-1.0 ）でこのゲーム用に作り、1つにつき3テイクから波形と耳で選びました。ライセンスは Stability AI Community License https://stability.ai/community-license-agreement 。クレジット: **Powered by Stability AI**。

| 音 | もとにした音 | 鳴る場面 |
|---|---|---|
| place_road | 都市計画図にゴム印を一度押す | 道路 |
| place_zone | コルクの地図に木のピンを一本刺す | 用途地域 |
| place_plant | 真鍮の文鎮を机に置く | 発電所・公園・警察署 |
| bulldoze | 消しゴムでこすって刷毛で払う | 撤去 |
| build_up | 木の積み木を一つ重ねる | 3階以上に育ったとき（0.25秒に1回、月3回まで） |
| ui_tick / month_tick | シャープペンのノック ／ 日めくりを一枚 | UI ／ 毎月 |
| kessan | レジの引き出しとベル | 決算 |
| alert | 卓上ベルを2回 | 新しい問題（4秒に1回まで） |
| city_fanfare | 町の式典のブラスバンド | 市制施行 |
| result_good / result_bad | 木管と金管の短い句 | 結果 |
| amb_town | 丘から聞く海辺の町の昼 | プレイ中（人口で 0.15→0.5） |
| bgm_town / bgm_result | アコースティックギター・マリンバ・ブラシのドラム ／ ピアノとギター | プレイ中 ／ 結果 |

音量・ループ・ダッキングは `sound/mix.json` の1つの表だけで決めます（BGM は効果音より約8 dB 下、決算・市制施行・結果で0.35倍に下げる）。優先度は 市制施行 > 決算 > 知らせ > 建設 > UI > 環境音（桜井 §10）。

## 桜井政博の原則

sakurai-skill https://github.com/kociden/sakurai-skill （SKILL.md と references/gameplay.md）から当てはめたもの:

| 原則 | このゲームでの形 |
|---|---|
| §1 リスクとリターン | 工業と火力は働き口と安い電気をくれるが煙が風下へ流れる。プレビューに「煙は南東へ（北西の風）」と、煙が流れる先3マスのゴーストを出す。税は上げると今のお金、需要は下がる（プレビューに需要の変化）。 |
| #228 一言で言える特性 | 道具ごとにプレビューの一言（道路＝つなぐ、火力＝安いが煙 など）。 |
| §3 ゴールを目の前に | HUD に常に「市まで あと○人」と細い進み具合の帯。決算で1年の人口の増減。 |
| §2 リトライは迅速に | 結果から R／もう一度 で同じ町を 1 秒未満で（実測 約50 ms）。財政破綻は短く。 |
| §4 最初の3分・チュートリアルは本編の形で | 最初は一時停止・道路を選んだ状態で、県道の端を光らせずに色で示す。助役の一言は最初の3手だけ。文字の壁はなし。 |
| §4 遅さは罪 | 0.3 秒を超えるフェードなし。速い（0.6秒/月）。決算カードはタップですぐ閉じる。 |
| §5・§7 手応え | 置いたとき足場0.4秒→0.12秒のつぶれと戻り、砂ぼこり、音。3階以上に育つと同じ演出。市制施行はヒットストップ150 ms と縦の小さな揺れ、財政破綻は全方向の揺れ。 |
| §9 UI | 390 px でも読めるアイコン＋数字。色だけに頼らない（凡例の低／高、電気のない区画は稲妻の印）。 |
| §11 パラメーターを外に | `game-core.js` の `P` だけが調整表。 |
| #201 稼ぐ→楽にする | 貯めたお金で次の発電所を建てると次の成長が始まる。 |
| §10 SEの優先度 | 市制施行 > 決算 > 知らせ > 建設 > UI > 環境音。 |

## 見た目レビューとプレイ動画

見た目の判断は Claude Opus を Art Director にして行いました（`claude -p --no-session-persistence --model opus --effort max`、読み取り専用）。毎回、ハーネスの証拠 22 枚、コンタクトシート、実写のティルトシフト写真10枚（Wikimedia Commons の CC BY / BY-SA、レビュー用でリポジトリには入れない）、性能、コード、画風ノート、前回のレビューと直した内容、動画のコンタクトシートを渡し、must_fix と should_fix が両方空になるまで直しました。

| 回 | 判定 | overall | 主な直し |
|---|---|---|---|
| r0 | FAIL | 5 | 北西の丘がドット状のモザイク → 丸い樹冠、盤面の空き地を田んぼと畦に、ゴーストを濃く、スマホのパネルを HUD の下へ、財政破綻の重複、半球光の地面色、壁の色と高さ、タイトルと結果で町を見せる、決算に年度、電柱と電線 |
| r1 | FAIL | 6 | 田んぼの市松模様を一続きの緑に、丘の樹冠を日の当たる側つきに、黄緑の屋根を緑青に、庭木、盤面の海辺に砂浜、R キーの表示 |
| r2 | PASS | 7 | （should_fix）樹冠の格子をなくす、町中の田に畦、平屋根の色（老竹色の防水など）、盤面の外の集落と屋敷林 |
| r3 | PASS | 8 | （should_fix）集落を屋敷地の上に |
| r4 | PASS | 8 | must_fix なし、should_fix なし（この後、文言の字が足りなかった本文フォントを切り直し） |
| r5 | PASS | 8 | 最終ビルドの確認で新しく3件: 助役の3つ目の台詞が季節の風と合っていない（「冬は北西の風で煙が南東へ。工業地は海側へ」に）、知らせを決算カード・助役と重ねない、道路の色を明るく |
| r6 | PASS | 8 | 知らせを市制施行の印の間も隠す、「市まで あと○人」を16pxに。決算カードを3.5秒にする案は、仕様（1.5秒、待たせない）に合わないので見送り |
| r7 | PASS | 8 | 最終ビルドで must_fix なし、should_fix なし |

プレイ動画は録画モード（`?record=30&bot=1&seed=2`）の固定ステップ撮影です。上手なボットが1年目の道路・発電所・区画、公害と地価の地図、育っていく町、8年3月の市制施行、町へ寄るカット、12年度の決算と結果までを 62 秒に編集しています（撮らない月は進めるだけ、継ぎ目で一時的な演出を消す）。音は録画ログをゲーム自身の `audio.js` と `sound/mix.json` で OfflineAudioContext に流して作り、-16 LUFS に整えました（1280x720、30 fps、H.264＋AAC）。動画はリポジトリには入れていません。録画の方法: https://github.com/lockdef/ai-game-team （skills/deterministic-gameplay-video）。

## 性能

品質の段階 LOW / HIGH / AUTO（AUTO は2秒平均が18.5 ms を超えたら1段下げる）。DPR 上限 1.5/2、影マップ 1024/2048、ぼかし 1/4・1/2 解像度、盤面外の木 300/1400 本、車 24/60 台、煙 36/120 個、地形の分割 80/120。電柱と電線は +2 回の描画、集落と庭木は既存の InstancedMesh に入れて描画回数は増やしていません。満杯の町（city-full）120フレームの最大値（`qa/handoff.md`）:

| 段階 | draw calls | triangles | 予算 |
|---|---|---|---|
| HIGH 1280x720 | 47 | 212,874 | < 120 / < 300k |
| LOW 1280x720 | 46 | 135,698 | < 80 / < 150k |
| LOW 390x844（DPR 2） | 46 | 135,698 | < 80 / < 150k |

フレーム時間は `qa/bench-gpu.mjs`（`qa/bench.json`）で測ります。ヘッドレス Chrome は vsync で 16.7 ms に頭打ちになるので、`--disable-gpu-vsync --disable-frame-rate-limit` の「頭打ちなし」でも測り、毎フレーム1画素読み出して GPU の完了を待ちます（スイッチの一覧 https://peter.sh/experiments/chromium-command-line-switches/ ）。M2 Max（ANGLE Metal）で頭打ちなしの中央値 約1.7〜2.8 ms（頭打ちありは全行 16.7 ms）。

## モデル

3Dモデルはすべて `city-render.js` のコードで作った自作です（ダウンロード・購入した素材はありません）。住宅（平屋・二階家・アパート・マンション）、商業（商店・店舗付き住宅・雑居ビル・百貨店風ビル）、工業（のこぎり屋根の町工場・倉庫・紅白煙突の工場・タンクのプラント）、火力発電所（2×2、紅白煙突2本）、水力（小さな堰と水門）、警察署（赤い灯は光らせない）、公園、橋、杉と広葉樹、車、足場。区画ごとに InstancedMesh にまとめ、屋根の色はインスタンスごとに変えています。three.js r170 https://threejs.org/ 。

## ライセンス

`LICENSES.md` を見てください。コードはこのリポジトリのために書いたもの。three.js は MIT、書体は SIL OFL（`fonts/OFL-*.txt`）、音は Stability AI Community License のもとで生成したもの。

## 出典

- 地方自治法 https://laws.e-gov.go.jp/law/322AC0000000067
- Micropolis（GPLv3、読むだけ） https://github.com/SimHacker/micropolis
- Will Wright https://flylib.com/books/en/4.479.1.114/1/ 、 https://www.gamedeveloper.com/business/the-replay-interviews-will-wright
- Chaim Gingold, SimCity Reverse Diagrams https://smalltalkzoo.computerhistory.org/%75sers/Dan/uploads/SimCityReverseDiagrams.pdf
- Micropolis の数式 https://scarletengineering.substack.com/p/micropolis-and-the-math-behind-the
- SFC版シムシティのメッセージ https://cour89.com/simcity/tips/messages.php
- 国土交通省 用途地域 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm
- 気象庁 https://www.data.jma.go.jp/cpdinfo/climatology/
- 本城直季 https://www.cinra.net/article/column-shashin-honjonaoki 、 https://dc.watch.impress.co.jp/cda/exib/2006/04/21/3674.html 、 https://imaonline.jp/articles/interview/20210824naoki-honjo/
- ティルトシフト https://librearts.org/2011/11/toy-plug-in-for-gimp-simplifies-creating-tilt-shift-fakes/ 、 https://soyouwannagame.dev/watch/tilt-shift/
- 桜井政博 https://github.com/kociden/sakurai-skill
- Game-Anything（検証の考え方） https://github.com/HKUDS/Game-Anything
- 検証ハーネスの考え方 https://github.com/Donchitos/Claude-Code-Game-Studios 、 https://github.com/majidmanzarpour/threejs-game-skills
- 書体 https://fonts.google.com/specimen/Murecho 、 https://fonts.google.com/specimen/Zen+Kaku+Gothic+New 、 https://fonts.google.com/specimen/Azeret+Mono
- 音 https://github.com/kanaworksai-hue/audio-studio-mcp 、 https://huggingface.co/stabilityai/stable-audio-open-1.0
