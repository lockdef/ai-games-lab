# 町から市へ（まちからしへ）

川の河口にある 鷺ノ浦町 の町長になって、12年（144か月）のうちに人口5万人をめざす1画面の街づくりです。道路を引き、住宅地・商業地・工業地を指定し、発電所と公園と警察署を置き、税率を決めます。北西の丘と南の海にはさまれた 24×24 の盤面を、本城直季『small planet』のようなティルトシフトのミニチュア写真として見せます。1回6〜12分。

公開後に「ビジュアルとUIが微妙」と言われ、Steam の似た街づくり5本（Town to City、Pocket City 2、ISLANDERS、Mini Motorways、Dorfromantik）から良いところを手法として学び、画面と UI を作り直しました（visual2、下の「Steam の似たゲームから学んだこと」）。

## 遊び方・操作

- 目的: 12年以内に人口5万人で「市制施行」。決算（毎年4月）で資金がマイナスなら財政破綻で終わり。12年目の終わりに 優／良／可／不可 の判が押されます。
- 建てる: 下の道具を選び、敷地を1回タップ（クリック）するとゴーストのすぐ上に費用と一言の札が出ます。同じ敷地をもう一度タップすると建ちます。撤去は1回で実行。
- 画面: 左上に町の札（人口、市までの進み具合、支持率）、右上に日付・風・速さと資金・今年度の収支・税率の −／＋、下に道具。住宅地・商業地・工業地のボタンの横の棒が需要（上に伸びていれば足りない、下なら余り）。
- まとめて指定: 道路・住宅地・商業地・工業地は、押したまま引きずると一列（四角）にまとめて指定できます（タッチも同じ）。
- 時間: 一時停止／普通（1か月2秒）／速い（0.6秒）。一時停止中も建てられます。
- 地図: 用途→電力→交通→公害→地価→治安→なし の順に色分け。公害では風向きの矢印も出ます。
- キー: 1〜9 道具、O（または 0）地図、Space 一時停止⇔普通、F 速さ、M 音、R（結果画面）同じ町でもう一度、Enter（タイトル）はじめる。
- カメラ: ホイール／ピンチで寄る・引く、右ドラッグ（タッチは道具が施設のとき）で移動。盤面の陸は四隅の表示と道具に隠れない一番大きな大きさで収まります（南の海の行は道具の下に入ることがあります）。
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

- **深度で決めるぼかし**（画面の帯ではない）: 深度テクスチャから距離を出し、ピント面を地面と逆向きに傾けた「逆あおり」で、カメラの注目点を通る横の帯だけがシャープ。帯の外は 13 タップの円形ぼかし2段（4.5 px と 9 px、半解像度。LOW は1/4解像度）を CoC で混ぜます。高い建物も帯の上ではぼけます。同じパスで彩度×1.12、コントラスト×1.06（visual2 で 1.25／1.08 から下げた）と、四隅を最大10%暗くするレンズの周辺減光。ブルームと発光は使いません。
- カメラ: 南南西から俯角47°、画角25°（やや長めのレンズ）。盤面の陸の輪郭が画面内にあり、四隅の表示と道具のどれとも重ならず、表示の角が盤面に入らない最短の距離を、縦の中心を画面の高さの1.25%刻みで41通り試して二分探索し、`setViewOffset` で置きます（visual2。全幅の帯をやめたので盤面が約1.3倍。ぼけの強さ K は 40→30）。クローズアップは俯角40°で寄り、縦のずらしを0に戻し、ぼけを少し弱めます。
- 光: 西南西からの低めの午後の太陽（高度約31°、暖色 #ffe3bd、r155 以降の物理単位 https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733 ）、青みの空の半球光、2048 の影マップ、全建物の下に柔らかい接地影。日なたと日陰で色相も変わります。
- 空気遠近: 霧を「カメラの距離＋6〜＋72」に寄せ、盤面の外の田は盤面の端から8マスかけて彩度を半分にして空の色へ持ち上げます。遊べる盤面が一番コントラストの高い所になります。
- 模型らしい材質: 粗さ0.85の平塗り。瓦屋根は段の線をシェーダーで入れ、窓は昼の空を映す暗い青灰（光らせない）。建物は道路の方を向き、壁は5色（漆喰・生成り・灰白・砂色タイル・桜鼠）から区画ごとに選び、アパートやビルは高さを 0.85〜1.3 倍にばらつかせます。裏側にも窓の帯。
- 日本の町らしさ: まっすぐな道路の2マスごとにコンクリートの電柱と2本の電線、紅白の煙突、のこぎり屋根の町工場、左側通行の車。
- 盤面の外: 田んぼと畦と畑のパッチワーク（行ごとにずらした区画、麦・刈田・畑は低周波ノイズで塊に）、北西の杉と広葉樹の丘（丸い樹冠の起伏をシェーダーで）、川の上流、県道の続き、砂浜、海岸沿いの明るい浅瀬、海、沖を霧まで続けます（盤面の端で空白に切れない）。盤面の空き地も3×2マスの区画の田畑で、畦は区画の境目だけ。町は田畑の中に育ちます。盤面の海も同じシェーダーで、列ごとの海岸線からの距離で浅瀬の色にします。
- タイトルと結果: 横長の画面ではカードを左に寄せ、右に町を収めます（タイトルは同じ seed の12年後の町を見本として表示）。縦長の画面（スマホと縦のタブレット）ではカードを下に置き、町をその上に収めます。
- 区画: 用途地域の色は都市計画図の慣例色（国土交通省 https://www.mlit.go.jp/crd/city/plan/03_mati/04/index.htm ）: 住居系＝緑、商業系＝桃、工業系＝水色。指定しただけの区画は造成地に用途の色を55%、縁に用途の色の縄、杭の頭も用途の色。建った区画は庭の砂利・店の舗装・工場の構内に用途の色を2割。
- 区画の小物（HIGH だけ）: 駐車中の車、自販機、幟、室外機、ブロック塀と植木、パレットを建物の形に焼き込み、描画回数は増やしません。

パレット（`palette.js` が唯一の定義。ハーネスもここを読みます）:

| 名前 | 色 | 用途 |
|---|---|---|
| 若苗 | #a9b85c | 庭木の明るい葉、はじめるボタン |
| 青田 | #6f8f45 | 生け垣、広葉樹、公園、進み具合の帯 |
| 青田（田）/ 早苗 | #6a8548 / #8a9c5c | 田の主調と明るい田（visual2） |
| 麦秋 / 刈田 | #b5a774 / #a99a6c | 作物の塊（visual2） |
| 浅瀬 | #7aa29e | 海岸沿いの明るい帯（visual2） |
| 造成地 / 宅地の砂利 / 工場の構内 | #b8ad92 / #a7a28c / #8f8f88 | 区画の地面（visual2） |
| 杉森 | #3f5a3a | 杉、丘 |
| 川 / 海 / 沖 | #6f9a9c / #3f6f86 / #2f566b | 水 |
| 瓦 / 燻し瓦 | #6f747a / #4c5055 | 屋根 |
| 漆喰 / 紙 | #ece4d2 / #ebe4d4 | 壁、UI の紙 |
| 生成り / 灰白 / 砂色タイル / 桜鼠 | #e3d6bd / #d2d0c9 / #cbb79b / #dccbc3 | 壁の色（区画ごと） |
| 錆朱 / 浅葱屋根 / 紅 | #b0533a / #5e8f95 / #b8402e | トタン屋根、看板、紅白煙突 |
| 鉛（道）/ 白線 | #6e6f6a / #e8e6de | 道路 |
| スレート / コンクリート | #9a968c / #b9b4a8 | 工場、護岸 |
| 窓ガラス | #56666d | 窓 |
| 砂浜 / 畦 / 畑の土 | #d8c9a0 / #9fa36b / #8f7d55 | 盤面の外（畦は田の色に近づけた） |
| 煙 / 墨 / 空 / 朱 | #c9c6bd / #26231f / #c8d6dc / #c0392b | 煙、線、背景、印（朱は印だけ） |
| 住居系 / 商業系 / 工業系 | #9cc16a / #e39a9a / #8fb4d6 | 用途地域 |

地図の色は単色の5段: 公害 漆喰→煙→スレート→#6d675f→#4a3f35、地価 紙→#e8d9a8→#d4b56a→#b8873a→#8a5a22、交通 紙→#e9c9a0→#d89a5e→#b8613a→#7f2f20、電力 #e3c35a／#4a5a6a、治安 紙→#c9cbd6→#9aa0b8→#6a7194→#3c4268。凡例に5段と 低／高 を必ず出し、色だけに頼りません。

## Steam の似たゲームから学んだこと（visual2）

公開後のオーナーの指摘「ビジュアルとUI微妙じゃない？Steamの似たようなゲーム参考に良いとこ学んできて反映して」を受けて、小さな街づくり／ミニチュア系を8本見て5本を選び、ストアのスクショ全枚とトレーラーのフレーム、HUD の原寸の切り出しを見比べました。アセット・コード・アイコン・配色は使わず、手法だけを取り入れています（スクショはレビュー用に手元で見ただけで、リポジトリには入れていません）。

| 作品 | Steam | 選んだ理由 |
|---|---|---|
| Town to City | https://store.steampowered.com/app/3115220/ | 主題が同じ（集落→町→市）。低い暖色の光、町の札（名前＋格＋進み具合）、区画の小物 |
| Pocket City 2 | https://store.steampowered.com/app/3566200/ | 道路・用途地域・電力の SimCity 型。役割ごとに四隅へ分けたスマホ前提の UI、記号＋ラベル＋キー番号の道具 |
| ISLANDERS | https://store.steampowered.com/app/1046030/ | 最小の UI。目標までの進み具合を常に見せ、置く前に結果を見せる。浅瀬の明るい帯 |
| Mini Motorways | https://store.steampowered.com/app/1127500/ | 地図としての読みやすさ。地面を落ち着かせ、色は意味のある物だけ |
| Dorfromantik | https://store.steampowered.com/app/1455840/ | 田畑の色のパッチ、盤面が一番強い明暗の構造 |

見たが選ばなかった: Townscaper、Tiny Glade（目標も UI もない）、Urbek City Builder（HUD が小さいアイコンの密集）。

人の書いた手法（開発者インタビューとレビュー）:
- Dorfromantik: 1モデルの色は最大5チャンネル、グレースケールで明暗の構造を確かめてから色を足す、太陽1つ・影を持ち上げ・薄い霧 — https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design 、理想化した調和と盤上の要望 — https://www.gamedeveloper.com/disciplines/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i- 、印象派の風景画と木のおもちゃ — https://www.gamespark.jp/article/2022/05/18/118598.html
- ISLANDERS: 「決めるたびに、もっと単純にできないかと問う」 — https://gameworldobserver.com/2019/06/14/islanders
- Mini Motorways: 観光地図のように重要な道と建物を強調する縮尺、はっきりした記号の UI — https://www.gamedeveloper.com/audio/-i-mini-motorways-i-and-the-delicate-art-of-marrying-complexity-and-minimalism
- Town to City: 土の色のパレットで「けばけばしい物がない」、夕方の金色の光、建物に付く小物 — https://gamingtrend.com/previews/town-to-city-preview-its-the-little-things-in-life/ 、 https://80.lv/articles/craft-a-cozy-mediterranean-town-in-this-upcoming-voxel-city-builder
- Pocket City 2 は UI について開発者が書いた記事を見つけられなかったので、ストアのスクショ10枚とトレーラーを一次資料にしました。

| 学び | 出典 | このゲームでの形 |
|---|---|---|
| 低い暖色の太陽と青みの空の光、彩度を上げすぎない | Town to City, Dorfromantik | 太陽を高度約31°の暖色に、空の光を青みに。仕上げの彩度 1.25→1.12 |
| 明暗の構造は盤面が主役 | Dorfromantik, ISLANDERS | 霧を近くに寄せ、盤面の外の田は端から彩度を半分にして空の色へ |
| 地面は落ち着かせ、色は意味のある物に | Mini Motorways | 田の緑を落ち着かせ、畦は区画の境目だけ。空き区画は造成地＋用途の色の縄と杭 |
| 田畑のパッチ | Dorfromantik | 麦・刈田・畑を低周波ノイズの塊で（紙吹雪にしない） |
| 浅瀬の帯 | ISLANDERS | 海岸からの距離で浅瀬→海→沖。盤面の海も同じ |
| 区画の小物 | Town to City | 車・自販機・幟・室外機・ブロック塀と植木（HIGH だけ、描画回数は増やさない） |
| 役割ごとに四隅へ | Pocket City 2, Town to City | 左上＝町の札、右上＝日付・速さと財政・税率、下＝道具。全幅の帯をやめ、盤面が約1.3倍 |
| 目標の進み具合を主役に | ISLANDERS, Town to City | 人口を一番大きな数字に、太い帯と「市まで あと○人」。市になった月に町の札が「鷺ノ浦市」に |
| 置く前に結果を見せる | ISLANDERS | プレビューの札をゴーストのすぐ上に |
| 記号＋短いラベル＋キー番号 | Pocket City 2, Mini Motorways | 道具を5つのグループに分けて仕切り、キー番号と費用の札、選択中は墨の地に反転。需要の棒を住・商・工のボタンに |

UI はこのゲーム自身の「町役場の書類」（紙、墨の罫、ぼかさない影、3書体）のまま、並べ方と階層だけを学びました。前と後の比べ: `qa/compare/compare-*.jpg`（左が公開版、右が visual2。同じ状態・同じ seed のハーネスの撮影）。くわしい手順と数値は `knowledge/visual/steam-small-city-builders-look-and-ui.md`。

## 書体

3書体まで（ゲーム書体の選び方 G-JOB https://game-matching.jp/g-job-agent/news_articles/229 ）。

| 役 | 書体 | 理由 | URL |
|---|---|---|---|
| 題字・日付・印・決算の見出し | Murecho Black | 公共サインのような幾何学的なゴシック。町役場の看板に合う | https://fonts.google.com/specimen/Murecho |
| 本文・ボタン | Zen Kaku Gothic New Medium / Bold | メニューで読みやすい角ゴシック | https://fonts.google.com/specimen/Zen+Kaku+Gothic+New |
| 数字 | Azeret Mono SemiBold（等幅数字） | 資金と人口の桁がそろう | https://fonts.google.com/specimen/Azeret+Mono |

WOFF2 は元の TTF から fonttools で使う字だけに切り出したものです（`de-ai-slop-look-review/subset_fonts.py`）。最後の文言（クリックで閉じる など）で Zen Kaku Gothic New を切り直し、UI の全字が入っていることを fontTools の文字表で確認しました（Zen Kaku の TTF は https://github.com/google/fonts の ofl/zenkakugothicnew）。visual2 でも新しい文言（今年度・前年度・棒・伸）に合わせて切り直し、同じ確認をしています（町の札の名前と格は Zen Kaku Bold と Murecho Black、ラベルは Zen Kaku Medium を薄い墨 #5d574d で）。

## 日本語の文言

日本の街づくりゲーム（SFC版シムシティのメッセージ https://cour89.com/simcity/tips/messages.php ）の書き方に合わせ、文はこのゲーム用に書きました。HUD は体言止め、1つの概念に1つの言葉、「〜しよう！」は使いません。

| 場所 | 文言 |
|---|---|
| タイトル | 町から市へ ／ 鷺ノ浦町 町長 ／ 人口5万。12年の任期。／ はじめる ／ 遊び方 ／ 音 あり・音 なし ／ 音 Powered by Stability AI |
| 遊び方 | 道具を選び、タップで確認、同じ敷地をもう一度タップ。／ 道路と用途地域は引きずって連続指定。／ 住宅地・商業地・工業地の横の棒が需要。上に伸びている用途を広げる。／ 発電所を先に。煙は風下へ流れる。／ 12年以内に人口5万。資金不足は財政破綻。／ とじる |
| HUD | 鷺ノ浦町 → 鷺ノ浦市 ／ 町・市（格の札）／ 人口 ○人 ／ 市まで あと○人 ／ 市制施行済み ／ 支持率 ○% ／ ○年○月 ／ 北西の風 など ／ 一時停止・普通・速い ／ 資金 ○億○万円 ／ 今年度の収支・前年度の収支 ＋○万円 ／ 税率 ○% |
| 道具 | 道路 ／ 住宅地 ／ 商業地 ／ 工業地 ／ 火力 ／ 水力 ／ 公園 ／ 警察署 ／ 撤去 ／ 地図（今の地図の名前、なし）／ 費用の札 10万・50万・3,000万 など |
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
| §1 リスクとリターン | 工業と火力は働き口と安い電気をくれるが煙が風下へ流れる。プレビューに「煙は南東へ（北西の風）」と、煙が流れる先3マスのゴーストを出す。税は上げると今のお金、需要は下がる（税率ボタンのすぐ下に需要の変化）。 |
| #228 一言で言える特性 | 道具ごとにプレビューの一言（道路＝つなぐ、火力＝安いが煙 など）。道具ボタンに費用の札。 |
| §3 ゴールを目の前に | 左上の町の札で人口を一番大きな数字にし、その下に太めの進み具合の帯と「市まで あと○人」。決算で1年の人口の増減。 |
| §3 ほめる演出 | 人口5万の月に町の札の名前が「鷺ノ浦町」から「鷺ノ浦市」に変わり、格の札が朱の「市」になる（市制施行の印と同時）。 |
| #145 大事なものを大きく | 人口と資金を一番大きな数字に、ラベルは小さく薄く。道具はよく使う順（道路→用途地域→発電所→施設→撤去・地図）に並べ、グループの間に仕切り。選んでいる道具は墨の地に紙色の印で反転させ、ひと目で分かるようにした（visual2）。 |
| #018 視線誘導とウィンドウ化 | 1本の帯に全部並べるのをやめ、役割ごとの塊を四隅に置いた（左上＝町の札、右上＝日付・速さと財政・税率、下＝道具）。盤面の真上と中央は空けたので、盤面が前より大きく映る（visual2）。 |
| §9 HUD は遊びやすくなる量だけ | 需要（住・商・工）は HUD の別の箱でなく、住宅地・商業地・工業地のボタンの横の棒にした。上に伸びれば足りない、下なら余り。決める場所に判断材料を置く。プレビューの札はゴーストのすぐ上に出し、出ている間は下の知らせを隠す（一度に1つの声）。 |
| #010 光を描く | 太陽を西南西の低め（高度約31度）の暖色に、空の光を青みに。日なたと日陰で色相も変わる。 |
| #030 判定のある物を強調 | 遊べる盤面が一番コントラストが高く、盤面の外の田畑と山は霞（空気遠近）で明るく薄くした。 |
| #063 スケール感（彩度を上げすぎない） | 仕上げの彩度を 1.25 倍から 1.12 倍に下げ、田の緑を落ち着かせた。強い色は用途地域・電気・朱の印など意味のある物だけ。 |
| §2 リトライは迅速に | 結果から R／もう一度 で同じ町を 1 秒未満で（実測 約50 ms）。財政破綻は短く。 |
| §4 最初の3分・チュートリアルは本編の形で | 最初は一時停止・道路を選んだ状態で、県道の端を光らせずに色で示す。助役の一言は最初の3手だけ。文字の壁はなし。 |
| §4 遅さは罪 | 0.3 秒を超えるフェードなし。速い（0.6秒/月）。決算カードはタップですぐ閉じる。 |
| §5・§7 手応え | 置いたとき足場0.4秒→0.12秒のつぶれと戻り、砂ぼこり、音。3階以上に育つと同じ演出。市制施行はヒットストップ150 ms と縦の小さな揺れ、財政破綻は全方向の揺れ。 |
| §9 UI・#238 言葉がなくても | 390 px でも読めるアイコン＋数字。色だけに頼らない（凡例の低／高、電気のない区画は稲妻の印、用途地域の空き区画は色の縄に加えて杭）。デスクトップでは道具にキー番号の札。 |
| §11 パラメーターを外に | `game-core.js` の `P` だけが調整表。 |
| #201 稼ぐ→楽にする | 貯めたお金で次の発電所を建てると次の成長が始まる。右上に今年度の収支（歳入−維持費）を出し、決算の前に貯まり具合が見える。 |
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

visual2（Steam の似たゲームから学んだ作り直し）でも同じ方法で回しました。前と後を比べるため、公開版の証拠 22 枚を before として毎回渡し、Steam のスクショ・トレーラーのフレーム・HUD の切り出し（レビュー用、リポジトリには入れない）と調べた手法の表も渡しています。

| 回 | 判定 | overall | 公開版と比べて | 主な直し |
|---|---|---|---|---|
| v0 | FAIL | 7 | models だけ同じ、ほかは全部良くなった | 空き区画の住商工が刈田と見分けにくい → 用途の色を55%と濃い縄、盤面が近づいた分ぼけが強い → K 40→30、盤面の外の田が盤面と同じくらい目立つ → 端から減彩して霞へ、需要の棒を太く、ブロック塀と植木、決算カードを財政と同じ幅に |
| v1 | FAIL | 7 | 同上 | 太くした需要の棒がラベルに当たる → ラベルを左へ、盤面の外の集落の敷地も霞へ |
| v2 | FAIL | 7 | 同上 | position:fixed の道具バーが判定から抜けていた（offsetParent が null）→ スマホで知らせが道具バーの下に隠れていた。陸の輪郭を海岸線の階段でとり、日付・速さを右上へ移して盤面の大きさを保つ |
| v3 | PASS | 7 | 同上（構図・UI・スマホ 8） | （should_fix）タブレット幅 761〜960px の右上の塊、クローズアップの画面ずらし |
| v4 | FAIL | 7 | 同上 | 新しく足したタブレットの撮影で、縦長タブレットのタイトルと結果が横長の配置になっていた（公開版からあった問題）→ 向きで切り替え |
| v5 | PASS | 7 | 同上（構図・UI・スマホ 8） | must_fix なし、should_fix なし |
| v6 | PASS | 7 | 同上 | 最終ビルドの確認で should_fix が2件: 0 キーでも地図（キーの札の O が 0 に見える）、北西の丘の樹冠のうろこ模様をくずす（公開版からあった模様） |
| v7 | PASS | 7 | models だけ同じ、ほかは全部良くなった（構図・環境・UI・スマホ 8） | 最終ビルドと最終動画で must_fix なし、should_fix なし |

プレイ動画は録画モード（`?record=30&bot=1&seed=2`）の固定ステップ撮影です。上手なボットが1年目の道路・発電所・区画、公害と地価の地図、育っていく町、8年3月の市制施行、町へ寄るカット、12年度の決算と結果までを 62 秒に編集しています（撮らない月は進めるだけ、継ぎ目で一時的な演出を消す）。音は録画ログをゲーム自身の `audio.js` と `sound/mix.json` で OfflineAudioContext に流して作り、-16 LUFS に整えました（1280x720、30 fps、H.264＋AAC）。動画はリポジトリには入れていません。録画の方法: https://github.com/lockdef/ai-game-team （skills/deterministic-gameplay-video）。

## 性能

品質の段階 LOW / HIGH / AUTO（AUTO は2秒平均が18.5 ms を超えたら1段下げる）。DPR 上限 1.5/2、影マップ 1024/2048、ぼかし 1/4・1/2 解像度、盤面外の木 300/1400 本、車 24/60 台、煙 36/120 個、地形の分割 80/120。電柱と電線は +2 回の描画、集落と庭木は既存の InstancedMesh に入れて描画回数は増やしていません。満杯の町（city-full）120フレームの最大値（`qa/handoff.md`）:

| 段階 | draw calls | triangles | 予算 |
|---|---|---|---|
| HIGH 1280x720 | 47 | 242,760 | < 120 / < 300k |
| LOW 1280x720 | 46 | 135,528 | < 80 / < 150k |
| LOW 390x844（DPR 2） | 46 | 135,528 | < 80 / < 150k |

visual2 で HIGH は区画の小物の分だけ増えました（212,874 → 242,760。描画回数は同じ47）。LOW は小物なしの形なので増えていません。

フレーム時間は `qa/bench-gpu.mjs`（`qa/bench.json`）で測ります。ヘッドレス Chrome は vsync で 16.7 ms に頭打ちになるので、`--disable-gpu-vsync --disable-frame-rate-limit` の「頭打ちなし」でも測り、毎フレーム1画素読み出して GPU の完了を待ちます（スイッチの一覧 https://peter.sh/experiments/chromium-command-line-switches/ ）。M2 Max（ANGLE Metal）で頭打ちなしの中央値 約1.7〜2.8 ms（頭打ちありは全行 16.7 ms）。

## モデル

3Dモデルはすべて `city-render.js` のコードで作った自作です（ダウンロード・購入した素材はありません）。住宅（平屋・二階家・アパート・マンション）、商業（商店・店舗付き住宅・雑居ビル・百貨店風ビル）、工業（のこぎり屋根の町工場・倉庫・紅白煙突の工場・タンクのプラント）、火力発電所（2×2、紅白煙突2本）、水力（小さな堰と水門）、警察署（赤い灯は光らせない）、公園、橋、杉と広葉樹、車、足場。区画ごとに InstancedMesh にまとめ、屋根の色はインスタンスごとに変えています。visual2 で区画の小物（駐車中の車、自販機、幟、室外機、ブロック塀と植木、パレット）を HIGH の形にだけ焼き込みました。LOW は小物なしの形に入れ替えるので、スマホの三角形の数は増えていません。three.js r170 https://threejs.org/ 。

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
- visual2 で見た Steam のストアページ（スクショとトレーラー、レビュー用） https://store.steampowered.com/app/3115220/ 、 https://store.steampowered.com/app/3566200/ 、 https://store.steampowered.com/app/1046030/ 、 https://store.steampowered.com/app/1127500/ 、 https://store.steampowered.com/app/1455840/
- visual2 の手法の出典 https://80.lv/articles/how-dorfromantik-expands-its-cozy-world-through-minimalist-design 、 https://www.gamedeveloper.com/disciplines/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i- 、 https://www.gamespark.jp/article/2022/05/18/118598.html 、 https://gameworldobserver.com/2019/06/14/islanders 、 https://www.gamedeveloper.com/audio/-i-mini-motorways-i-and-the-delicate-art-of-marrying-complexity-and-minimalism 、 https://gamingtrend.com/previews/town-to-city-preview-its-the-little-things-in-life/
