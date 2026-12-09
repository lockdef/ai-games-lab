# 砂丘物見（さきゅうものみ）

冬・春・冬の三季だけ遊ぶ、砂丘の物見番の学習ゲームです。風予報を読み、竹の堆砂垣2本とコウボウムギ2か所を置き、「風を待つ」で seeded simulation を進めます。集落・らっきょう畑・道に入った砂は砂かき杯数になり、同じ seed で何もしない場合と比べて 優/良/可/不可 の判を押します。

## 遊び方・操作

- 目的: 3季の合計被害を、何もしない場合の 0.5倍以内（優）・0.75倍以内（良）・1倍未満（可）に抑える。減らせなければ 不可。
- 置く: 画面の cell をクリック/タップ。道具は下部の「垣・横」「垣・縦」「草」（垣は縦横で残り本数を共有）。
- 向き: R、右クリック、二本指タップ、または ⟳ button。
- 戻す: Z または「ひとつ戻す」。
- 季節: Space/Enter または「風を待つ」。F で早送り、S で飛ばす。
- 音量: M または「音」。結果画面で R/「もう一度」は同じ seed に1秒未満で戻ります。「別の砂丘」は新 seed。
- camera: drag でわずかに orbit、wheel/pinch で zoom（どちらも clamp）。
- `?state=title|plan|plan-ghost|season|tally|result-win|result-loss|notebook`、`?q=low|high|auto`、`?record=30&bot=1&seed=N` があります。

## 学べること（K1-K6）

知識はクイズではなく判定ルールそのものに埋め込んであります。出典は `design/knowledge.json` にも boundary note 付きで入っています。

| rule | 内容 | 出典 |
|---|---|---|
| K1 風上から来る | 砂は saltation で風下へ運ばれる。守る垣は資産より風上に要る。 | Werner 1995 https://sseh.uchicago.edu/doc/Werner_1995.pdf 鳥取大学 ALRC https://www.alrc.tottori-u.ac.jp/japanese/news-detail.php?id=160 山陰海岸ジオパーク https://www.rs.tottori-u.ac.jp/geopark-handbook/c14.html |
| K2 風下の影 | 障害物の15度の風下影では砂が必ず落ちる。垣の堆積は資産へ届かない距離に置く。 | Werner 1995、実装ノート https://smallpond.ca/jim/sand/dunefieldMorphology/index.html Liu, Wu & Kimura 2023 https://www.mdpi.com/2072-4292/15/4/1098 堀田新太郎 https://www.jstage.jst.go.jp/article/tjgu/35/1/35_1/_pdf/-char/ja |
| K3 安息角 | 砂は約34度より急には積もらず雪崩で横へ広がる。 | Werner 1995 と smallpond.ca（slab比1:3、atan(2/3)=33.7度） |
| K4 垣は風に直角 | 風に平行な垣は自分の線しか守れない。 | 堀田新太郎、Liu, Wu & Kimura 2023 |
| K5 草が砂を止める | 移動砂丘は風上斜面を削って進む。風上斜面の草が erosion を止める。 | Nield & Baas 2008 https://doi.org/10.1002/esp.1571 Liu, Wu & Kimura 2023 |
| K6 三日月の角は風下 | barchan の角は風下を向き、低い角が先に進む。 | Werner 1995、Bagnold 1941（smallpond.ca 解説） |

## 記事の手法: ルールに知識を埋め込む＋6つの検証

技術記事 vol.6 の Game-Anything（https://github.com/HKUDS/Game-Anything ）の考え方を、コードは移植せずこのゲーム用に小さく再実装しました。実行は `node qa/ga-checks.mjs`。最新の実測は `qa/verification.json` に入ります。コア計測条件は tuning seeds 1000-1059、held-out seeds 5000-5063 です。

| # | check | 実測 |
|---|---|---|
| 1 | 開いて遊べる | harness: console error 0、key/touch が plan へ到達、restart成功、16枚の非空白JPEG |
| 2 | 初見でわかる / NOTEXT | action pixel変化: rotate 1.4%、fence 1.6%、plant 0.7%、風を待つ 1.0%。win/loss差 3.5% |
| 3 | スタイルどおりきれい | palette ΔE12以内 最低97.1%、glow metric 全JPEG PASS（最新run値は verification） |
| 4 | 楽しくて公平 | 60 seeds: informed 75.0%、random 1.7%。informed mono fenceH/V/plant 11.7/0/6.7%、random mono 0/0/1.7%。fence-only 15%、plant-only 6.7% |
| 5 | 分野のルールで決まる | informed 75%に対し mis:downwind 0%、mis:lee 0%、mis:parallel 13.3%、mis:noplant 15%。gapはすべて0.30以上。shadow ablation: outcome変化98.3%、勝率移動0.60。repose ablation: 96.7%、0.183 |
| 6 | 再現できて学習できる | same seed+actions hashは3回一致、JSON save/restore後も一致。held-out mastery: random -0.011 < greedy 0.315 < informed 0.625。paired 95% CI lower: greedy-random 0.218、informed-greedy 0.267 |

引用した調査対象: https://github.com/HKUDS/Game-Anything （MIT）。`suites.mjs` の groundTruth/dominance、`mastery.mjs` の paired interval、`notext.mjs` の HIDE_TEXT と pixel response の考え方を読み、必要な小さな検査だけを自作しました。

## 画風

名称は「Journey の砂シェーディングを、冬の鳥取砂丘の実色で塗る」。根拠メモは `knowledge/visual/journey-sand-tottori-palette.md`。John Edwards の GDC 2013 講演を Alan Zucconi が分解した Part 1-6（https://www.alanzucconi.com/2019/10/08/journey-sand-shader-1/ ）と GPE Game Lab まとめ（https://summit-2021-sem2.game-lab.nl/2021/03/22/journey-sand-shader/ ）に従い、diffuse contrast、粒noise、風紋、rimとocean specularの max 合成、厳しい glitter閾値を使います。

| 色 | 値 | 用途 |
|---|---|---|
| 砂日なた | #d6ad6e | 砂の明部 |
| 砂中間 | #a4764c | 砂の基本 |
| 砂陰 | #6e5848 | 斜面の最暗部 |
| 砂の夕陰 | #805535 | 急な面の陰 |
| 墨茶 | #2a241e | ink lines・UI文字 |
| 冬空 | #a7bbcb | 空（地平）・fog |
| 空上 | #6b95bd | タイトルの空の上（冬空へ段階的に） |
| 日本海/沖 | #406aa2 / #2f4f73 | 海 |
| 雪・波頭 | #e4e6e3 | 雪（砂のshaderで塗る）・波頭・飛砂の筋 |
| 松 | #3b4a33 | 防砂林 |
| 竹 | #b9a172 | 堆砂垣 |
| 赤瓦 | #8e3b2a | 石州瓦 |
| 白壁 | #e9e2d3 | 家 |
| らっきょう葉 | #6f8a4c | 畑の畝・草（畑の土は砂の夕陰 #805535） |
| 道 | #7d7a74 | 道 |
| 野帳 | #efe6d2 | UI紙 |
| 朱 | #b23a2a | 判定stampのみ |

色の根拠: 鳥取砂丘写真の k-means（Wikimedia Commons、色抽出のみ）、石州瓦工業組合 https://www.sekisyu-kawara.jp/howto/machinami/tanbo/kurayoshi/index.html 、堆砂垣の空隙率50%: Liu, Wu & Kimura 2023 https://www.mdpi.com/2072-4292/15/4/1098 。

## 書体

書体は最大3 familyというゲームUI指針（G-JOB https://game-matching.jp/g-job-agent/news_articles/229 ）に従います。

| role | face | 理由 |
|---|---|---|
| logo・大見出し | Kaisei Tokumin ExtraBold | 物見番の記録らしい display mincho。https://fonts.google.com/specimen/Kaisei+Tokumin |
| 日本語body・ノート | Klee One SemiBold | 教科書のようなペン字で、野帳の学習メモに合う。https://fonts.google.com/specimen/Klee+One |
| 数字 | Fraunces / tabular-nums | 杯数・割合が tally で揃って読める。https://fonts.google.com/specimen/Fraunces |

`python3 .../subset_fonts.py` で使用文字だけに subset し、copy変更後に再実行します。OFLは `fonts/OFL-*.txt`。

## 日本語の文言

体言止め・短いHUD名詞を使い、 field term は鳥取の出典に合わせました（堆砂垣=垣、飛砂、風上、風下、風下の影、安息角、三日月砂丘）。https://www.rs.tottori-u.ac.jp/geopark-handbook/c14.html https://www.alrc.tottori-u.ac.jp/japanese/news-detail.php?id=160

採用文言: 冬 一の風 / 春の風 / 冬 二の風、北の季節風 強、西風 中、垣・横 / 垣・縦 残り2、草 残り2、風を待つ、早送り、飛ばす、砂かき ○杯、何もしない場合 ○杯、防いだ割合 ○割、優/良/可/不可、生かした知恵、あと○杯までなら優、家も畑も道も無事だった、もう一度、別の砂丘、砂丘ノート、音 あり/なし。

before→after（Opus の見た目レビュー r0/r1 の指摘で直した所）:

| before | after | 理由 |
|---|---|---|
| 使えた／見逃し（各行の頭） | 見出し「生かした知恵」＋■□ | ■□が既に言っているので機械的な接頭辞を外す |
| 放置した場合 | 何もしない場合 | 物見番の言葉に寄せる |
| 草 砂を動かさない | 草 砂を止める | ノート5「草が砂を止める」と合わせる |
| 垣(横)／垣(縦)、向き | 垣・横／垣・縦、残り N | 半角かっこをやめ、縦にも残数を出す |
| 優まで あと64杯以内 → 優の上限まで あと64杯 | あと64杯までなら優 | 「上限」は仕様書の言葉 |
| 影は資産より風上に置く／飛砂は資産へ届かなかった | 影は家や畑より風上に置く／家も畑も道も無事だった | 「資産」は計画担当者の言葉 |
| 0割でも 可 | 不可 | 何も防げていないのに合格の判は出さない |

ノート内の誤字「侵蚀」→「侵食」も直しました。

## 音

音は `sound/mix.json` 一つに gain/loop/ducking/smoothing を集約し、`audio.js` と将来のoffline mixdownが同じ表を読みます。Stable Audio Open / Audio Studio MCP で作られた `fence rotate plant gust wind_loop sand_hiss slump shovel clapper pencil result_good result_bad bgm_plan bgm_wind`（ogg+m4a）を使用。Credit: Powered by Stability AI。モデル/ licence: Stability AI Community License https://stability.ai/community-license-agreement

mix: master 0.8、music bus 0.398（SFXより約8dB低い）、tally/result duck 0.35倍、crossfade 1.5s、wind/hiss は flux を time constant 0.15sで追従、再trigger guard 45ms、slump guard 400ms、shovel pitch jitter ±6%。

## 桜井政博の原則

出典: https://github.com/kociden/sakurai-skill

- §1 リスクとリターン/ギュッとしてパッ: 資産に近い垣は安心に見えて lee deposit が資産へ乗る。ghost の風下ハッチで距離の trade-off を見せ、季節終わりの砂かきで一気に解消。
- §1 一言で言える特性: 予報cardに「垣 風下に砂をためる」「草 砂を止める」。
- §2 リトライは迅速に: 「もう一度」は同じseedを即reset。長い失敗演出なし。
- §3 ゴールを目の前に: plan/tallyに「あと○杯までなら優」を常時表示し、砂かき中も数えた分だけ減る。
- §4 最初の3分/本編の形のtutorial: 文字壁なし。初季だけ操作の一言（タッチは「タップで垣を置く」、PCは「クリックで垣を置く / Rで向き」）。砂丘ノートは任意。
- §4 遅さは罪: 1季約5秒、×2とskip。UI transitionは0.3秒以下。
- §5/§7 手応え: 配置pop 0.12s+pencil+sand puff、tally hitstop 120ms、最大pileだけ全方向shake。
- §9 UI: 44px以上、mobile 390pxで14px前後、色だけに頼らず hatch+形。風下の影は画面空間45°の墨ハッチ＋輪郭線で、390pxでも読める。
- §5 見せたいものを見せる: 飛砂は速度方向に伸びた淡い筋、2度目の冬は砂丘に積もる雪で季節が変わったことを見せる。
- §10 音のattack: place/gust/tallyを wind bed より前に出し、残響は短く duck。

## 見た目レビューとプレイ動画

見た目は Claude Code（Opus、effort max）が美術監督として各ラウンドの静止画16枚とプレイ動画のコンタクトシートを見て採点し、must/should の修正をそのまま当てました。砂の手法は Zucconi の Journey Sand 講座（https://www.alanzucconi.com/2019/10/08/journey-sand-shader-2/ ）に沿っています。

| round | 総合 | 主な指摘 → 修正 |
|---|---|---|
| r0 | 3 | 物理単位の光で暗すぎる小物、縦画面の空白、ビュー空間の拡散コントラスト → 光量・枠取り・ワールド空間 |
| r1 | 5 | 砂の灰色のまだら、定規の波頭、雪の円盤、不可の判の改行 → 陰と日なたの分割、全幅の波頭シェーダー、シェーダーの雪 |
| r2 | 6 | 日なたの段が1段の傾きで振れる、雪が一様な白 → 日なた側の法線を傾きでゲート、雪を日なたの法線で陰影 |
| r3 | 6 | 雪が縞模様、タイトル空の継ぎ目 → 砂丘に沿う吹きだまり、地平に合わせた空、クロマツ、スマホの結果で盤を見せる |
| r4 | 7 | 雪が6割を覆う、急斜面の風紋が見えない、盤と平地の境目 → 雪を3割に、斜面にも風紋、風紋に凪の区画、盤の縁を平地へなじませる、飛砂の筋を太く |
| r5 | 8 | 盤の左右端が崖のように切れている（必須1）、雪がまだ5割、家の影が灰色、道が駐車場に見える → 端を4列で平地へ落とす、雪の閾値を上げる、半球光の空色を紙色に、道に破線|
| r6 | 8 | 合格（必須0）。残り: スマホで飛砂がみぞれに見える、砂かきの札が櫓を隠す、盤の東端に影の帯 → 飛砂を砂色で短く、札を下げる、盤の外へ波打つ裾を伸ばす |
| r7 | 8 | スマホではタップ1回で垣が置かれ、風下ハッチを見る前に決まってしまう（必須1）、らっきょう畑が緑の板 → タッチは1回目で下見・2回目で置く、畝を低くして葉を植える |
| r8 | 8 | 合格（必須0）。残り: 風下の影の縁がぼやける、葉が黒い線に見える → 影の境目を細く（画素幅でAA）、葉を明るく太く |

プレイ動画は `?record=30&bot=1` の決定論的な録画で作り、git には入れていません。

## 性能

品質tierは LOW/HIGH/AUTO。AUTOは90 frame平均が18.5msを超えた時HIGH→LOWへ落ちます。DPR cap: LOW 1.5/HIGH 2。shadow map: LOW 1024/HIGH 2048。LOWでは glitterと細かいripplesを止め、草instanceを減らします。three.js renderer情報は `window.__game` に公開。計測方法は `qa/harness.mjs`、three.js docs: https://threejs.org/docs/

最新harness計測（2026-12-09、swiftshader、静止画の各状態の最大）: HIGH 42 calls / 64,886 triangles、LOW 42 calls / 36,646 triangles（盤の外へ伸ばす砂の裾で約 +15k / +7k）。budgetは HIGH <90 calls/<300k tris、LOW <60 calls/<150k tris。

実GPU（MacBook Pro M2 Max、ヘッドレス Chrome＋ANGLE Metal、bot が遊ぶ 6秒間）: HIGH/LOW × DPR 1/2 の4通りすべて平均 16.67 ms（vsync 上限）、p95 16.8 ms 以下、50 calls、32k〜53k triangles。スマートフォン実機は未計測です。

最終版（2026-12-09、同じ条件、砂の裾とらっきょうの葉を追加後）: HIGH DPR2 / LOW DPR1 / LOW DPR1.5 の3通りで平均 16.67 ms（vsync 上限）、p95 16.8 ms、48 calls、40k〜69k triangles。HIGH DPR1 は初回読み込みが計測時間内に終わらず数値なし。

## モデル

物見櫓の `models/base.glb` と `models/frame.glb` は Forma で自作した plinth+frameを出力したもので、入力 `models-src/*.forma` も残しています。Forma は GPL-3.0ですが、自前入力から得た出力は GPLの対象外という GNU FAQの解釈を使います: https://www.gnu.org/licenses/gpl-faq.html#GPLOutput

## ライセンス

詳細は `LICENSES.md`。three.js MIT、fonts OFL、音は Powered by Stability AI / Stability AI Community License、Game-Anythingは方法参照のみでコード未複製（MIT noticeは LICENSES.md）。GPL FAQ: https://www.gnu.org/licenses/gpl-faq.html#GPLOutput

## 出典

- Werner 1995 https://sseh.uchicago.edu/doc/Werner_1995.pdf
- smallpond.ca implementation notes https://smallpond.ca/jim/sand/dunefieldMorphology/index.html
- Liu, Wu & Kimura 2023 https://www.mdpi.com/2072-4292/15/4/1098
- Nield & Baas 2008 https://doi.org/10.1002/esp.1571
- 山陰海岸ジオパーク C14 https://www.rs.tottori-u.ac.jp/geopark-handbook/c14.html
- 鳥取大学 ALRC https://www.alrc.tottori-u.ac.jp/japanese/news-detail.php?id=160
- 堀田新太郎 https://www.jstage.jst.go.jp/article/tjgu/35/1/35_1/_pdf/-char/ja
- 石州瓦工業組合 https://www.sekisyu-kawara.jp/howto/machinami/tanbo/kurayoshi/index.html
- Alan Zucconi Journey Sand Shader https://www.alanzucconi.com/2019/10/08/journey-sand-shader-1/
- Game-Anything https://github.com/HKUDS/Game-Anything
- Sakurai skill source https://github.com/kociden/sakurai-skill
