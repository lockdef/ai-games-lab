# 検証ハーネス引き継ぎカード

runId: `run-2026-12-05T11-21-41-368Z`

| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |
|---|---|---|---|---|
| R01 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-title.jpg<br>evidence/run-2026-12-05T11-21-41-368Z/mobile-title.jpg | 両サイズでsetState→静止→JPEG・画素・DOM重なりを確認 | 題箋の読みやすさは人の目では未確認 |
| R02 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-cast-aim.jpg<br>evidence.json input | raw CDPキーとタッチでtitle→aim→cast/waiting、狙いが左へ動くことを確認 | 力の入り具合の手触りは未確認 |
| R03 | 未確認 | evidence/run-2026-12-05T11-21-41-368Z/desktop-waiting.jpg | ウキ・波紋の画素は確認。音はheadlessで聴取不可 | 着水音の聞こえ方は未確認 |
| R04 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-nibble.jpg | QA状態nibbleが実コアwaitingの浅い沈みとして作られることを確認 | 間の気持ちよさは未確認 |
| R05 | 未確認 | evidence/run-2026-12-05T11-21-41-368Z/desktop-bite.jpg | 消し込み状態・cue表示を確認。音とカメラ揺れの体感はheadless不可 | 音の聞こえ方と揺れの感じは未確認 |
| R06 | built | qa/playtest-report.json | 早アワセbotで空アワセ多数、上手いbotは実アタリでhookすることを deterministic core で確認 | 実時間での反射難度は未確認 |
| R07 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-fight.jpg<br>evidence/run-2026-12-05T11-21-41-368Z/desktop-linebreak.jpg | 戦闘状態・テンション計、張り続け=糸切れ、巻かない=バラシを確認 | 竿をあてる bonus の手触りは未確認 |
| R08 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-caught.jpg | 捕獲カードDOMとJPEG、魚名・型・判子の表示を確認 | hit-stopの気持ちよさは未確認 |
| R09 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-dusk.jpg | 17:50の時合表示と夕空を両サイズで確認 | 紅帯の美しさは人の目では未確認 |
| R10 | built | qa/playtest-report.json | 24 seedsで夕マヅメ外のスズキ系0件をassert | 確率の体感は未確認 |
| R11 | built | evidence/run-2026-12-05T11-21-41-368Z/desktop-result.jpg<br>evidence/run-2026-12-05T11-21-41-368Z/mobile-result.jpg | 結果画面・一覧・点数・魚拓SVG・最高記録DOMを確認 | 魚拓らしさの鑑賞は未確認 |
| R12 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | Input.dispatchKeyEvent / Input.dispatchTouchEvent で位相遷移をassert | 実機タッチの押し心地は未確認 |
| R13 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | Mキー後にsnapshot().muted=trueを確認 | 音量バランスは未確認 |
| R14 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | 各captureでviewport外・テキスト重なりを走査 | 切り抜き内部の見た目は人の目では未確認 |
| R15 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | console error / exception / Log error を収集 | なし |
| R16 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | 戦闘中120フレーム: calls=92, triangles=48880, programs=13, swiftshader frameMs=32.49 | SwiftShader時間は相対値。実機GPUでは未確認 |
| R17 | built | evidence/run-2026-12-05T11-21-41-368Z/evidence.json | audio.jsのSOUND_FILESをoggでfetchしdecodeAudioData: 13/13件。sea:12.6s wind:10s bgm:53.183s ui:0.197s splash:0.597s nibble:0.597s atari:0.897s awase:0.477s snap:0.477s reel:4.59s drag:4.65s catch:2.4s catch_big:5.4s | 実際の音量・音色は人の耳では未確認 |

## 集計

- built: 15
- missing: 0
- broken: 0
- 未確認: 2

## 性能

- draw calls: 92 / budget < 120
- triangles: 48880 / budget < 300k
- programs: 13
- SwiftShader renderer frame time: 32.49 ms（CPU rasterizerの相対値）

## playtest要約

- 上手いbot平均: 8.1尾、rareあり 7/14 seeds
- 初心者bot平均: 7.3尾（0.45秒遅れ・竿あてなし）
- 無作為bot平均: 0.1尾
- 空アワセbot平均: 29.9回
- 夕マヅメ外rare: 0件

まだ人は遊んでいません。
