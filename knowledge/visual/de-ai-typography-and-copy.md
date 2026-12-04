# AIっぽいフォント・日本語・虹グラデを抜く（ゲームUI）

使用: 007 ミルフィ・スカイカービング v2。指摘は「フォントがAIっぽい／日本語もAIっぽい／虹色のネオンっぽいグラデ」。
AIが自分で考えた直し方ではなく、ゲームUIの現場の書き方とAIスロップの典型例を調べて、それに合わせて直した。

## 1. フォント — 役割で分けて、デフォルト一本使いをやめる
**調べたこと**
- 本文・メニューは可読性重視の「読ませる」書体（癖の少ないゴシック）、タイトル・演出は世界観重視の「見せる」書体。装飾体は大きく短時間の場面だけ。2〜3種に絞って役割で固定。
  — G-JOB「ゲームフォントの選び方」 https://game-matching.jp/g-job-agent/news_articles/229
- 候補は実機・実解像度で最小サイズ・背景コントラスト・文字収まり・特殊記号対応を確認。
  — CEDEC2022 サイバーコネクトツー講演 https://gamemakers.jp/article/2022_08_26_15553/ ／ https://www.gamer.ne.jp/news/202208230050/
- 商用ゲームに入れるなら埋め込みライセンスの確認が要る（イワタ https://www.iwatafont.co.jp/service/game/ 、モリサワ https://www.morisawa.co.jp/products/fonts/embedding/mat/）。バンダイナムコの事例は古いゲームフォント〜現行までを時代で使い分けている https://cgworld.jp/article/201611-monotype.html
- マリオカートのロゴは既製フォントではなく専用に描いたワードマーク（太い、丸い、傾き、厚い縁取り）。ゲームUIの文字は別に読みやすい書体。
  — https://logoredraws.com/articles/mario-kart-logo-font-material-37265/ ／ https://madegooddesigns.com/mario-kart-font/
- AIっぽさの正体は「選んでいないデフォルト」（全部Inter、紫〜青グラデ、同じ丸カード）。直す方向は役割ごとに選んだ書体の組み合わせ＋製品から決めた配色。
  — https://www.925studios.co/blog/ai-slop-design-tells ／ https://monstric.com/blog/what-is-ai-slop-in-web-design ／ https://www.joshuasnoddy.com/blog/make-ai-built-site-not-look-ai/

**なぜ Russo One / Oxanium / Dela Gothic / Noto が「AIっぽい」か**: どれも悪い書体ではなく、AIが「ゲームっぽい」で最初に出す定番で、ロゴも本文も数字も一本で済ませている。役割の区別がなく、ゲームごとの個性が出ない（006 にも Oxanium が残っている）。

**v2 の選定（すべて SIL OFL、必要な文字だけ woff2 サブセット、`fonts/OFL.txt`）**
| 役割 | v1 | v2 | 理由 |
|---|---|---|---|
| ロゴ・カウントダウン | Oxanium | Racing Sans One（Google Fonts） | 斜体の太いレース書体。マリオカート流の「太い斜体＋厚い縁取り＋ずらし影」をCSSで再現 |
| HUD数字 | Oxanium | Barlow Condensed SemiBold / BoldItalic | DIN系の細身。斜体があり、数字が等幅（tabular-nums）でタイムが揺れない |
| 日本語見出し | Noto Sans JP 系 | RocknRoll One | 丸みのある太いゴシックで走り感。大きい文字だけ |
| 日本語本文 | Noto Sans JP 系 | BIZ UDPGothic（モリサワUDフォント、OFL） | 小さくても読める「ふところの広い」UDゴシック |
サブセット後は 6 ファイルで合計約 290KB（日本語は使う約 290 字だけ）。

## 2. 日本語 — 実在のレースゲームの語に寄せる
基準: ラップ／ラップタイム／ゴール／リトライ／ドリフト／ミニターボ（任天堂 https://www.nintendo.com/jp/ichikara/aabpa/index.html 、ゲームエイト https://game8.jp/mariokart8dx/145332 の用語）。HUDは短く、体言止めで、同じ概念に同じ語。
| 場所 | v1 | v2 |
|---|---|---|
| 看板 | しゅわっと、夏まで飛べ。 | シュワッと、爽快。 |
| 残り周 | あと○周 | 残り○周／ファイナルラップ |
| 目標 | GOLD 1:30.00 | 目標 1:30.00／目標比 +0.3 |
| ドリフトのボタン | DRIFT | ドリフト |
| ティア表示 | BLUE / ORANGE / PINK | ミニターボ／スーパーターボ／ウルトラターボ |
| メダル | GOLD など英語 | 金メダル／銀メダル／銅メダル |
| タイトル | ミルフィ・スカイカーヴ | ミルフィ・スカイカービング（Carve の読み） |
| ブースト | ブースト | ターボ中 |
原則: 英語を残すのは FINAL LAP／LAP／km/h／GO! のようにレースゲームで実際に英語表示される語だけ。「〜しよう！」のキャッチコピー調、翻訳調の長文、カタカナの混ぜ過ぎをやめる。

## 3. 色 — 虹とネオンのグラデを全廃し、段で切り替える
- ドリフト火花はグラデではなく**3段階の別色**。マリオカート8DX のミニターボは 青（0.621秒）→ オレンジ（1.674秒）→ ピンク（2.633秒）。 https://game8.jp/mariokart8dx/145332 ／ https://ninten-switch.com/mario-kart8-miniturbo
- 007 の配色は ink `#1d2436` ＋ アクセント橙 `#f26a21`（バリアのシェブロンと同色）＋ 紙色 `#f4f1ea` ＋ ティア3色 ＋ 金。
- UIのパネル・ボタン・ロゴは平塗り。CSSの linear/radial グラデ、gradient text、グロー影はゼロ。
- リングは橙（コーナー）と金（直線）、ボードの発光は低め（ブルームを効かせすぎない）、スピード線は白。バリア・看板・ボードのテクスチャは Krita＋kritapilot で平塗りに描き直した（`knowledge/visual/kritapilot-texture-workflow.md`）。
- 関連: [anime-cel-character-painted-world.md](anime-cel-character-painted-world.md) の「ブルーム、ネオン、グラスモーフィズム、紫グラデ」禁止。

## チェックリスト（次のゲームで最初にやる）
1. 書体は役割ごとに決めたか（ロゴ／数字／日本語見出し／本文）。1ファミリで全部やっていないか。
2. 日本語は、同ジャンルの実在ゲームの言い回しと照らしたか（HUD・結果・チュートリアル・広告）。
3. グラデは意味（ティア）のあるものだけか。連続した虹色・グロー影・グラデ文字がないか。
4. 埋め込むフォントのライセンス（OFL等）を `fonts/OFL.txt` に同梱し、使う文字だけサブセットしたか。
