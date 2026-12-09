# ルールに知識を埋め込む学習ゲーム＋6つの検証（Game-Anything 方式を自前で）

使用ゲーム: 010 砂丘物見（風と砂と堆砂垣）。元の手法: 技術記事 vol.6（HKUDS Game-Anything, MIT, https://github.com/HKUDS/Game-Anything ）。
コードは持ち込まず、`ga verify` の考え方だけを各ゲームの `qa/ga-checks.mjs` に小さく作り直す。

## 手順
1. **分野のルールを先に書く**（`design/knowledge.json`）。1ルール＝ label / statement / boundary（どこまで簡略化したか）/ misconception（よくある思い込み）/ sources（URL）/ mechanic（ゲームのどの規則か）/ verification（どの検証で確かめるか）。
   kind は skill（プレイヤーが使えば勝てる）と world（世界の振る舞い。ablation で確かめる）に分ける。
2. **純粋なシミュレーション核**（seed 付き xorshift、Math.random なし）で、ルールがそのまま物理になるように作る。010 は Werner (1995) の砂スラブ・セルオートマトン
   （跳躍2セル、堆積確率 0.4/0.6、風下の影 15°で確率1、安息角＝隣との差2スラブ≒33.7°）に、堆砂垣・植生・浜からの供給を足した。
3. **方針ボット**を作る: idle / random / greedy（それっぽいが知識なし）/ informed（ルールを使う）と、思い込みごとの mis:* ボット（例: 垣を畑のすぐ前に置く mis:lee）。
4. **プロトタイプで先に数字を出す**（2.7 ms/試合なので 60 seed × 9 方針が数秒）。informed だけが勝てるまで調整し、調整用 seed と検証用 seed を分ける（1000-1059 / 5000-5063）。
5. **6つの検証**（Game-Anything の suites.mjs / mastery.mjs / notext.mjs を読んで同じ趣旨で再実装）:

| 検証 | 中身 | 010 の合格線 |
|---|---|---|
| 開いて遊べる | 実ブラウザで起動・描画・実入力・やり直し・エラーなし | ハーネスの証拠 |
| 初見でわかる（notext） | 文字を CSS で全部透明にしても、操作ボタンに図の印があり、操作が 300 ms 以内に画面を変え、勝ちと負けの画面が 1 % 以上違う | 画素差 |
| 見た目 | 状態ごとの証拠画像、パレット ΔE、glow_metric.py | 全画像 PASS |
| 公平（dominance） | 1種類の手だけの方針が勝てない | 単一手 < 50 %、informed ≥ 60 %、random ≤ 5 % |
| 分野のルールで決まる（groundTruth） | informed − 思い込み ≥ 0.30（思い込みが選べる試合 ≥ 50 %）、ルールを外す（ablation）と結果が変わる、全ルールに出典 | 影OFF・安息角OFFで ≥ 50 % の試合が変わる |
| 再現・学習（mastery） | 同 seed 同手で同ハッシュ、env API、random < greedy < informed の対応ありの 95 % CI 下限 > 0 | 64 検証 seed |

## プロトタイプで分かったこと（010）
- 最初の案は informed が放置と同じだった。原因は「砂の来る量が少なすぎて守る意味がない」。初期砂丘を風上側に寄せ、浜からの供給を 0.25 に上げ、垣の高さを5スラブ、長さ8にして差が出た。
- 「greedy」は知識なしでも勝ちそうな手（いまの風に直角、距離6）にすると random < greedy < informed がきれいに並んだ（0.17 < 0.62）。
- 影を外す ablation で informed の勝率 75 % → 18 %、安息角を外すと 93 % に上がる（崩れないので砂が届きにくい）。「変わる方向」はどちらでもよい、を合格線にした。

## 落とし穴
- 思い込みボットの勝率が 0 % でも、その思い込みが選べない試合ばかりなら意味がない → 「選べた試合の割合」も記録する。
- 文字を消すと読めなくなるのは当然。見るのは「印」「反応」「結末の差」の3つだけ。
- ablation でゲームが壊れる（無限ループ等）ことがあるので、核は sweep 数で必ず止める。

## 出典
- HKUDS Game-Anything（MIT）: https://github.com/HKUDS/Game-Anything （harness/cli/lib/suites.mjs, mastery.mjs, notext.mjs）
- B. T. Werner (1995) Eolian dunes: computer simulations and attractor interpretation, Geology 23: https://sseh.uchicago.edu/doc/Werner_1995.pdf
- Werner モデルの実装メモ: https://smallpond.ca/jim/sand/dunefieldMorphology/index.html
- Liu, Wu & Kimura (2023) Remote Sensing 15(4):1098（鳥取砂丘の堆砂垣）: https://www.mdpi.com/2072-4292/15/4/1098
- 堀田 新太郎「飛砂による地形変化: 堆砂垣周辺に生じる二次元堆積形状」: https://www.jstage.jst.go.jp/article/tjgu/35/1/35_1/_pdf/-char/ja
- kociden/sakurai-skill（リスクと報酬・リトライ・ゴールを見せる）: https://github.com/kociden/sakurai-skill
