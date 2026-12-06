# ゼンマイの「ためて離す」: 量を選ぶゲージ、取り返せない力と取り返せる舵

使用: 009 ブリキの配達便（2026-12-06）。

## 手法
- **ためる＝リスクを買う**: 長押しで力をため、離した瞬間に確定。ためる時間そのものが賭けになるよう、上限を超えたら罰（巻きすぎ）を置く。ためは段階（3段）で読めるようにし、曲線は凸（最後の巻きほど得）にする。「チョイとフルの差が20%なら誰も待たない」— Hayao Design Codex https://hayao.dev/docs/codex/mechanic-charge-attack
- **タイミングではなく量**: 往復する針を止めさせるのではなく、今の値を最大値に対して見せる（失敗状態が入力の瞬間にない）。**力は取り返せない、狙いは走りながら直せる** という分け方 — Game Design Lab, Polar series https://teemo.dev/game-design/polar-series/systems/the-power-meter-and-the-moment-of-commitment/
- **短いためにも役目を**: 満タンが常に正解なら長押しはただの待ち時間 — Mixel Atlas https://mixel.games/atlas/charge-release 。009 では「止まった場所で配達」なので最後の寄せはチョイ巻きが正解になる。

## 009 での数値
- 巻き 0〜8、段階 ちょい1–2／なか3–5／いっぱい6–8、満タン後 0.35 s で巻きすぎ（3 s ロス）。走行距離は巻き数に対して凸。高速ほど舵が効かない。
- 結果はボットで検証（playtest.mjs）。数値は README を参照。
