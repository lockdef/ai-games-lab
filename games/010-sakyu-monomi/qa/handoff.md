# 検証ハーネス引き継ぎカード

runId: `run-2026-12-09T09-20-02-836Z`

| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |
|---|---|---|---|---|
| R01 | built | evidence.json errors | console exception/errorを監視 | 最終的な肉眼レビューは未確認 |
| R02 | built | desktop-title.jpg/mobile-title.jpg | 両サイズで題字・開始button・画素・layout | 書体の美しさは未確認 |
| R03 | built | desktop-plan-ghost.jpg/mobile-plan-ghost.jpg | 予報・道具・ghost・風下ハッチを実コア状態で撮影 | ハッチの読みやすさは未確認 |
| R04 | built | desktop-season.jpg/mobile-season.jpg | 季節再生状態・早送り/飛ばす・砂面変化を撮影 | 砂の速度感は未確認 |
| R05 | built | desktop-tally.jpg/mobile-tally.jpg | 資産別 tally と popup を撮影 | 計数音の気持ちよさは未確認 |
| R06 | built | desktop-result-win.jpg/desktop-result-loss.jpg | 優/可の実コア状態と画面差 0.148 | 判定文言の妥当性は未確認 |
| R07 | built | evidence.json input | CDP key/touchがtitle→plan、season、restart、配置へ到達 | 実機タッチは未確認 |
| R08 | built | evidence.json perf | HIGH calls=42,tris=64886; LOW calls=42,tris=36646 | SwiftShaderではなく実機GPUは未確認 |
| R09 | built | evidence.json recTest | record hooks log=31,seams=239/239 | 動画としての編集感は未確認 |
| R10 | built | evidence.json audioDecode | ogg/m4a 28件をdecodeAudioData | 音量バランスは人の耳では未確認 |
| R11 | built | evidence.json notext | marks=1,actions=rotate:0.024,place-fence:0.026,plant:0.008,wait-wind:0.059,result=0.148 | アイコン造形の美感は未確認 |
| R12 | built | evidence.json envApi | window.__env reset/legalActions/step/status | 学習環境としての長期訓練は未確認 |
| R13 | built | desktop/mobile JPEG | 8状態×2サイズ・200KB以下・非空白・layout | 構図の最終判断は未確認 |
| R14 | built | evidence.json palette | canvas非UI画素のΔE12以内共有率を全状態で計測 | 写真としての色味は未確認 |
| R15 | 未確認 | qa/evidence/run-2026-12-09T09-20-02-836Z | 美的判断は機械検査できない | Journeyらしさ・Genshin級の仕上がりは人の目では未確認 |

## 集計

- built: 14
- missing: 0
- broken: 0
- 未確認: 1

## 性能

- HIGH draw calls: 42 / budget < 90
- HIGH triangles: 64886 / budget < 300k
- LOW draw calls: 42 / budget < 60
- LOW triangles: 36646 / budget < 150k

まだ人は遊んでいません。
