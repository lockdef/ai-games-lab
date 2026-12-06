# 検証ハーネス引き継ぎカード

runId: `run-2026-12-06T07-08-10-938Z`

| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |
|---|---|---|---|---|
| R01 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | 必要物のfetch、GLB内SM_* mesh数、console errorを確認 | ファイル内容の最終レビューは人の目では未確認 |
| R02 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-title.jpg<br>evidence/run-2026-12-06T07-08-10-938Z/mobile-title.jpg | 両サイズで題字・button・画素・layoutを確認 | 書体の美しさは人の目では未確認 |
| R03 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-winding.jpg<br>evidence/run-2026-12-06T07-08-10-938Z/mobile-winding.jpg | 実コアwinding状態、巻き数HUD、gauge、画素を確認 | 鍵の回転速度の体感は未確認 |
| R04 | built | qa/playtest-report.json | node playtestでoverwind eventと3秒ロスをassert | 滑る音の聞こえ方は未確認 |
| R05 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | raw CDP key/touchでwinding→release→runningを確認 | 舵効きの手触りは未確認 |
| R06 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-deliver.jpg | 実コアdeliver状態が配達数を進めることを確認 | ぴったり判定の気持ちよさは未確認 |
| R07 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | bump/fall到達とInstancedMeshの存在を確認 | 鶏・独楽の動きの見た目は未確認 |
| R08 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-fall.jpg | 実コアfalling状態・告知文を両サイズで確認 | 落下中のmotionは静止画では未確認 |
| R09 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-result.jpg<br>evidence/run-2026-12-06T07-08-10-938Z/mobile-result.jpg | result card、rank、best DOM、画素を確認 | rank閾値のゲームバランスは未確認 |
| R10 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | desktop Enter/Space/M、mobile touch button/keyをCDP入力で確認 | 実機タッチの押し心地は未確認 |
| R11 | 未確認 | evidence/run-2026-12-06T07-08-10-938Z/desktop-play.jpg | 3層・印刷・影は画素とJPEGで確認。美的判断は主観 | 玩具写真らしさの最終判断は人の目では未確認 |
| R12 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | 120 play frames: HIGH/Bokeh calls=188, tris=52270 (reported); LOW calls=111, tris=34250 (budgeted) | SwiftShader上の時間ではなくdraw/tri budgetを確認。実機GPUは未確認 |
| R13 | built | qa/playtest-report.json | competent avg=13.6、novice avg=0.7、replay/overwind/fall assertions | 人間にとっての難度は未確認 |
| R14 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | record mode begin/start/step、audioLog names=wind_tick,wind_full,release,@state,@loop_on,bump | 音色・音量の最終バランスは人の耳では未確認 |
| R15 | built | evidence/run-2026-12-06T07-08-10-938Z/desktop-title.jpg<br>evidence/run-2026-12-06T07-08-10-938Z/mobile-result.jpg | 7状態×2サイズでsetState、JPEG、pixel scan、layout scanを確認 | 撮影構図の最終判断は人の目では未確認 |
| R16 | built | evidence/run-2026-12-06T07-08-10-938Z/evidence.json | headless Chromeで音声28ファイルをfetch+decodeAudioData、durationを記録 | 実際の音量バランスは人の耳では未確認 |

## 集計

- built: 15
- missing: 0
- broken: 0
- 未確認: 1

## 性能

- HIGH draw calls with Bokeh: 188 (reported; LOWのみcalls budget)
- HIGH triangles: 52270 / budget < 300k
- LOW draw calls: 111 / budget < 120
- LOW triangles: 34250 / budget < 300k

## playtest要約

- 上手いbot平均: 13.6件
- 初心者bot平均: 0.7件

まだ人は遊んでいません。
