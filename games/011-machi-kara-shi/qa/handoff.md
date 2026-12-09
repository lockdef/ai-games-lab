# 検証ハーネス引き継ぎカード

runId: `run-2026-12-09T21-04-44-398Z`（ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)、27 秒）

| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |
|---|---|---|---|---|
| R01 | built | desktop-title.jpg / mobile-title.jpg | desktop:px mobile:px | 題字の美しさは未確認 |
| R02 | built | evidence.json inputDesktop.enterToPlay / inputPhone.tapStart | Enter=true tap はじめる=true | 実機の指では未確認 |
| R03 | built | evidence.json input*.tapPreviewTap | 1回目はプレビューのみ・2回目で建設: mouse=true touch=true | — |
| R04 | built | evidence.json dragPaint | mouse drag 4 区画, touch drag 4 区画 | — |
| R05 | built | desktop-overlay-*.jpg + evidence.json overlays | O key: use>power>traffic>pollution>landvalue>crime>none; desktop:px mobile:px | 凡例の読みやすさは未確認 |
| R06 | built | evidence.json inputDesktop.kessan + desktop-kessan.jpg | 速いで実時間 7148 ms, month=12, タップで閉じる=true; desktop:px mobile:px | — |
| R07 | built | desktop-city.jpg / mobile-city.jpg | desktop:px mobile:px | ヒットストップの手応えは未確認 |
| R08 | built | desktop-result-*.jpg + retry | 勝ち/負けの画面差 0.3997; R でもう一度 53 ms | — |
| R09 | built | evidence.json captures[].layout | 11状態×2サイズで画面外・重なり・はみ出し 0、スマホ文字14px以上・ボタン44px以上 | — |
| R10 | built | evidence.json errors | error / exception 0 | — |
| R11 | built | evidence.json perf | HIGH 47 calls/212874 tris; LOW 46/135698; phone LOW 46/135698 | フレーム時間は qa/bench.json（vsync 解除） |
| R12 | built | evidence.json audio | 30/30 decoded (ogg+m4a) | 音量バランスは人の耳では未確認 |
| R13 | built | evidence.json captures[].palette | canvas画素のパレット ΔE12 以内の最小割合 95.8% | 写真としての色味は未確認 |
| R14 | built | evidence.json notext | marks 15, actions overlay-cycle 15.90%, paint-road 0.90%, build-coal 0.91% | — |
| R15 | built | evidence.json env | legal=3381 | — |
| R16 | built | evidence.json rec | filmed 556 frames, audio calls 49, seams 3 (transients 0/0/0) | 動画としての編集感は未確認 |
| R17 | built | evidence.json inputDesktop | M=true/true Space=true F=true | — |
| R18 | 未確認 | qa/evidence/run-2026-12-09T21-04-44-398Z/ | 本城直季風ミニチュアに見えるかは機械では判定しない（Opus 見た目レビューで判定） | 人の目では未確認 |
| R19 | 未確認 | sound/*.ogg | SE と BGM の聞こえ方は機械では判定しない | 人の耳では未確認 |

## 集計

- built: 17
- missing: 0
- broken: 0
- 未確認: 2

## 性能（120 フレームの最大値）

| 段階 | draw calls | triangles | 予算 |
|---|---|---|---|
| HIGH 1280x720 | 47 | 212874 | < 120 / < 300k |
| LOW 1280x720 | 46 | 135698 | < 80 / < 150k |
| LOW 390x844 DPR2 | 46 | 135698 | < 80 / < 150k |

まだ人は遊んでいません。
