# タイムアタックにゴーストと差分を足す

使用: 007 ミルフィ・スカイカービング v3。指摘「実際のレーシングゲームと見比べて何が足りないか」に対し、実在の参考画面と比べて
一番大きな欠けは「コース上に相手がいない」ことだった（マリオカート8DX・ソニックレーシング・Trackmania はどの画面にもライバルがいる）。

## 調べたこと
- ゴーストは1人用タイムアタックを「見える相手との勝負」にし、どこで負けているかを見せる。相手は少しだけ速いのが一番効く（2%速い相手はやる気になり、40%速い相手は壁紙）。位置の記録だけで安く作れる。
  — Game Mechanics Hoard「Ghost data」 https://gamemechanicshoard.com/mechanic/ghost-data/
- マリオカートは自己ベストのゴーストとスタッフゴースト、Trackmania はメダル別のゴーストを目標兼お手本にする。ゴーストは当たり判定なし、視界をふさがない描き方にする。
  — https://compendium.tallmove.com/mechanics/ghost-data ／ https://scholarsail.com/reference/game-design/mechanics/social-meta/ghost-replays ／ https://tparkergames.substack.com/p/trackmania-and-the-one-more-run-feeling
- HUD: ベストとの差は緑（速い）／赤（遅い）、ミニマップは上の角に小さく、自分を強調、他は控えめな点。画面中央は空ける。
  — https://gameandanimearmy.com/blog/racing-game-ui-hud-design-speedometer-minimap-2026 ／ Forza 6 HUD 分析 https://kcimgdliamgallacher.wordpress.com/2016/01/28/forza-6-analysis/ ／ https://projectgrs.com/blog/iracing-overlays-guide/

## 007 での作り（ghost.js）
- 記録は 10Hz の位置（s, d, yaw）。1レース約20KB。localStorage に自己ベストを1本だけ保存。
- 初回は「スタッフゴースト」＝ AUTO 走行の決定論的な1本（88.18秒、金メダル90秒より少し速い）。完走後は自己ベストに入れ替わる。
- 差分は「同じ距離に着いたときのゴーストの時刻」との差（`timeAt(ghost, s)`）。時間の比較なので、ラインが違っても公平。
- ゴーストは紙色の半透明（不透明度0.38、depthWrite なし）、自分と重なると薄くなる。発光やネオンにはしない。
- ラップ通過のバナーに周回ごとの差（−0.35 など）、リザルトに「自己ベスト更新!」と最速ラップの強調。
- ミニマップは左上の LAP の下。インクの細線、自分は橙の点、ゴーストは白抜きの点。
- テスト（playtest.mjs）: スタッフゴーストが完走する、`timeAt(poseAt(t)) ≈ t`、同じラインを走れば差は0、保存と読み込みが往復する。
