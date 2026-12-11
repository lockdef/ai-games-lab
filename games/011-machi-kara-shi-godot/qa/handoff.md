# 検証ハーネス引き継ぎカード（Godot版）

runId: `run-2026-12-11T02-21-07-780Z`（ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)、83 秒）

| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |
|---|---|---|---|---|
| R01 | built | desktop-title.jpg / mobile-title.jpg | desktop:px mobile:px | 題字の美しさは未確認 |
| R02 | built | evidence.json inputDesktop.enterToPlay / inputPhone.tapStart | Enter=true tap はじめる=true | 実機の指では未確認 |
| R03 | built | evidence.json input*.tapPreviewTap | 1回目はプレビューのみ・2回目で建設: mouse=true touch=true, 道具のタップ=true | — |
| R04 | built | evidence.json dragPaint | mouse drag 4 区画, touch drag 4 区画 | — |
| R05 | built | desktop-overlay-*.jpg + evidence.json overlays | O key: use>power>traffic>pollution>landvalue>crime>none; 地図ボタンで凡例=true, 公害で風の矢印=true; desktop:px mobile:px | 凡例の読みやすさは未確認 |
| R06 | built | evidence.json inputDesktop.kessan + desktop-kessan.jpg | 速いで実時間 7174 ms, month=12, クリックで閉じる=true; desktop:px mobile:px | — |
| R07 | built | desktop-city.jpg / mobile-city.jpg | desktop:px mobile:px | ヒットストップの手応えは未確認 |
| R08 | built | desktop-result-*.jpg + retry | 勝ち/負けの画面差 0.3718; R でもう一度 185 ms | — |
| R09 | built | evidence.json captures[].layout | 11状態×2サイズ＋タブレット 768x1024 の4状態と 1024x768 の2状態で画面外・重なり・はみ出し 0、スマホ文字14px以上・ボタン44px以上 | — |
| R10 | built | evidence.json errors | error / exception 0 | — |
| R11 | built | evidence.json perf | HIGH 60 calls/243828 tris; LOW 54/131162; phone LOW 54/131162（3D の本描画＋影。UI の 2D は HIGH 105 回） | フレーム時間は qa/bench.json（vsync 解除） |
| R12 | built | evidence.json audio | 15/15 loaded (ogg, length > 0.02 s), mix cues 12 | 音量バランスは人の耳では未確認 |
| R13 | built | evidence.json captures[].palette | 盤面の画素（UIを隠して）のパレット ΔE12 以内の最小割合 92.6% | 写真としての色味は未確認 |
| R14 | built | evidence.json notext | marks 15 (all with an icon: true), actions overlay-cycle 28.47%, paint-road 2.31%, build-coal 2.30% | — |
| R15 | built | evidence.json env | legal=3381 | — |
| R16 | built | evidence.json rec | filmed 90 frames, audio calls 11, seams 0 (transients ) | 動画としての編集感は未確認 |
| R17 | built | evidence.json inputDesktop | M=true/true Space=true F=true | — |
| R18 | 未確認 | qa/evidence/run-2026-12-11T02-21-07-780Z/ | 本城直季風ミニチュアに見えるかは機械では判定しない（Opus 見た目レビューで判定） | 人の目では未確認 |
| R19 | 未確認 | project/sound/*.ogg | SE と BGM の聞こえ方は機械では判定しない | 人の耳では未確認 |
| R20 | built | evidence.json portBrowser | WebAssembly 上で地図 40 seed 一致=true、上手なボット12年 seed2=true(1187ms) seed7=true(1232ms) | — |

## 集計

- built: 18
- missing: 0
- broken: 0
- 未確認: 2

## 性能（120 フレームの最大値、3D の本描画＋影）

| 段階 | draw calls | triangles | 予算 |
|---|---|---|---|
| HIGH 1280x720 | 60 | 243828 | < 120 / < 300k |
| LOW 1280x720 | 54 | 131162 | < 80 / < 150k |
| LOW 390x844 DPR2 | 54 | 131162 | < 80 / < 150k |

まだ人は遊んでいません。
