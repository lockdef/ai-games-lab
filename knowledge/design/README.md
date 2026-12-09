# ゲームデザインナレッジ（knowledge/design）

見た目ではなく、ルールと手応えの手順書。画の手法は [../visual/](../visual/README.md)。

| 手法 | スタイル | 使用ゲーム | 主な出典 |
|---|---|---|---|
| [桜井政博のゲーム作りの原則](sakurai-principles-applied.md) | リスクと報酬、手応え、テンポ、分かりやすさ | 005 バズさんぽ（v2）、006 ハロー・タクティクス、008（時合＝リスクと報酬） | kociden/sakurai-skill |
| [カバーシューター＋時間回復する Cost の EX](cover-shooter-ex-cost.md) | 遮蔽と予兆、レバーは EX のタイミング | 006 ハロー・タクティクス | bluearchive.wiki Combat basics, 神ゲー攻略, Steam 3557620, sakurai-skill |
| [ホバーレースのドリフトブースト](hover-race-drift-boost.md) | ミニターボ（青→橙→桃）、壁ぎわのリスクと報酬 | 007 ミルフィ・スカイカービング | sakurai-skill, Mario Kart Wiki |
| [タイムアタックにゴーストと差分](ghost-rival-time-attack.md) | スタッフゴースト→自己ベスト、距離基準の差分、ミニマップ、周回スプリット | 007 ミルフィ・スカイカービング（v3） | Game Mechanics Hoard, Trackmania 分析, Forza HUD 分析 |
| [釣り: アタリ→アワセ→テンションのやり取り](fishing-bite-hookset-tension.md) | 前アタリと本アタリ、多重の合図、反応窓、3ゾーンのテンション、糸切れ／バラシ、実在の釣り用語 | 008 藍摺り夕釣り | Davide Aversa, gridwright, np_docs, DiGRA, AAU, DAIWA, ツリアイ, トオヤ |
| [ゼンマイの「ためて離す」](windup-charge-release.md) | 量を選ぶゲージ（タイミング針なし）、凸の力曲線と巻きすぎの罰、力は取り返せず舵は直せる、最後はチョイ巻き | 009 ブリキの配達便 | Hayao Design Codex, Game Design Lab (Polar series), Mixel Atlas |
| [検証ハーネス（brief→証拠→判定→引き継ぎ）](evidence-qa-harness.md) | ヘッドレス実入力、状態フック、画素チェック、デスクトップ/モバイル、built/missing/broken/未確認、「まだ人は遊んでいません」 | 008 藍摺り夕釣り | 技術記事 vol.3, Claude Code Game Studios, threejs-game-skills, GameBench, playwright-cli |
| [ルールに知識を埋め込む＋6つの検証](knowledge-in-rules-ga-checks.md) | 分野ルールを knowledge.json に→純粋な核→方針ボット（random/greedy/informed/思い込み）→ablation・dominance・mastery・notext | 010 砂丘物見 | HKUDS Game-Anything (MIT), Werner 1995, smallpond.ca, MDPI Remote Sensing 2023, 堀田 |
| [1画面の街づくり（ストックとフロー＋セルの層＋季節風）](city-builder-stocks-flows-wind.md) | SimCity Classic を読んで自分の言葉で: 電力・交通・公害（季節風で風下へ）・地価・治安・需要の弁と税、誤解ボット5種で知識の効きを測る、タップでプレビュー→同じ所で建設、録画の見せ場編集とログからのミックス | 011 町から市へ | Micropolis（読むだけ）, Will Wright, Chaim Gingold, 地方自治法第8条, 気象庁, SFC版メッセージ, sakurai-skill |
