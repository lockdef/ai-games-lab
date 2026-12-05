# 釣り: 投げる→待つ→アタリ→アワセ→やり取り（テンション）

使用: 008 藍摺り夕釣り（2026-12-05）。

## 調べたこと
- 釣りミニゲームは「寄せ（静けさ）→ アタリ（驚き）→ 取り込み（挑戦）」の3相。アタリは必ず時間制限つきの反応。取り込みは自動／連打／しきい値のやり取り。 — Davide Aversa「Taxonomy of Fishing Mini-games」 https://www.davideaversa.it/blog/game-design-taxonomy-fishing-mini-games/
- 4拍「投げる・待つ・アタリ・巻く」。着水には水しぶきと波紋で目を誘導。ウキは「待機・ちょん（前アタリ）・本アタリ」の3状態。前アタリで合わせると逃げる＝待つことがゲームになる。反応窓は1秒未満、序盤と易しい魚は長め。テンションメーターは緑・黄・赤、巻くと上がり、離すと下がる、赤が続くと糸切れ。 — gridwright https://gridwright.store/blog/how-to-make-a-fishing-minigame
- 魚ごとに動きのパターン（dart / steady / shake / deep / jump）とスタミナ。赤が長いと糸切れ、ゆるみが長いとフックアウト（バラシ）。 — np_docs https://docs.npdev.eu/np_fishing/fishing
- アタリの合図は視覚・聴覚・振動を重ねるのが望ましい（反応できない人への配慮）。Stardew Valley の釣りは作者自身が「最初は難しすぎる」と認めた → 序盤は窓を広く。 — AAU 論文 https://netlibrary.aau.at/obvuklhs/download/pdf/13865387 ／ DiGRA「The Anatomy of Fishing Mini-Games」 https://dl.digra.org/index.php/dl/article/download/1911/1910/1907

## 日本語（実在の釣り用語だけ）
アタリ／アワセ／空アワセ／早アワセ／消し込み／バラシ／糸切れ／取り込み／釣果／型／時合／夕マヅメ／ボウズ／ツ抜け／本命／外道。
— DAIWA 釣り用語集 https://www.daiwa.com/jp/beginner/glossary ／ ツリアイ https://myfishing-zukan.jp/learn/yougo.html ／ トオヤ https://to-ya.co.jp/tsuri-yougo/

## 008 での当てはめ
- 夕マヅメ（時合）の間だけ本命の大物（スズキ）が出る＝時間帯がリスクと報酬（記事 vol.3 で紹介された Game Studios の例「a fishing game where the rare fish only bite at dusk」を題材にした）。
- アタリの合図は ウキの消し込み＋水しぶき＋「アタリ！」＋拍子木の音＋カメラの小さな揺れ の多重。
- 決定論の core（seed 付き）で、上手いbot／ランダムbot／全部合わせるbot を回して数値を調整（README の before/after 表）。
