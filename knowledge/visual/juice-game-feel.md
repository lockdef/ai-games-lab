# ジュース（ゲームフィール）: ヒットストップ・トラウマ揺れ・フラッシュ・紙片

**スタイル:** 汎用（画風に合わせて翻訳して使う）
**使用ゲーム:** 003 Kirie Breaker（切り絵くずし）

## 何か
「最小の入力に最大の反応」。1つのイベント（命中・被弾・クリア）に、ヒットストップ／画面揺れ／フラッシュ／ばね・伸縮／粒子／効果音／UIの跳ね をまとめて付ける。Unity Juice Skills は `Juice.Hit(target, point)` の1行でこれを束ねる。

## なぜAIっぽさを避けられるか
AIが作るゲームは「動くが手応えがない」か「何にでも最大の揺れとキラキラ」になりがち。**小さな事には小さく、大きな事には大きく** の階層を数値で決め、粒子・フラッシュも画風の素材（紙なら紙片・逆光の明滅）に翻訳すると、作り手の判断が見える画面になる。

## 実装メモ（起手値: Unity Juice Skills README の速査表）
| 効果 | 起手値 |
|---|---|
| ヒットストップ | 通常 0.05–0.08 s、強打 0.1–0.15 s、最大 0.2 s |
| 画面揺れ（trauma 加算） | 軽 0.2、通常 0.3–0.4、被弾/撃破 0.5–0.6、大爆発 0.7+ |
| 伸縮 | 幅 0.2–0.3、0.15–0.2 s で戻す |
| フラッシュ | 0.04–0.08 s |
| 音程ランダム | 0.9–1.1 倍、連続ヒットは音階を上げる |
| ボタン | hover 1.05、press 0.95 |
| スロー | 0.2–0.5 倍を 0.3–1 s |

- **トラウマ揺れ**（Squirrel Eiserloh, GDC2016）: trauma∈[0,1] を加算し線形に減衰、`shake = trauma²`（または³）。オフセットは乱数ではなく **Perlin/滑らかなノイズ**（軸ごとに seed をずらす）。2D は並進＋回転、3D は回転中心。
- 演出はゲームロジック（決定論コア）から分離し、イベント列（`events: [{type:'hit', x, y, combo}]`）だけを描画側が受け取る。
- 各演出を個別に ON/OFF できるパネルを付けると効果を検証できる（Juice Skills のブラウザデモ方式）。
- アクセシビリティ: 揺れOFF・フラッシュOFF・強度0–1 の設定を保存。

## 落とし穴
- 全イベントに最大の揺れ → 大事な瞬間が埋もれる。
- 一時停止中にヒットストップが残る → ポーズ前にキャンセル。
- フラッシュは光過敏に配慮（OFF設定、全画面白は避け対象だけ）。

## 出典
- https://github.com/yayapipi/unity-juice-skills （12 Agent Skills＋Juice Kit、数値速査表、デモで演出を1つずつOFF）
- https://yayapipi.github.io/unity-juice-skills/ （ブラウザデモ）
- http://www.mathforgameprogrammers.com/gdc2016/GDC2016_Eiserloh_Squirrel_JuicingYourCameras.pdf （trauma²・Perlinノイズ揺れ）
- https://www.youtube.com/watch?v=Fy0aCDmgnxg （Jonasson & Purho「Juice it or lose it」）
- https://www.youtube.com/watch?v=AJdEqssNZ-U （Jan Willem Nijman「The art of screenshake」）
- https://github.com/bevyengine/bevy/blob/latest/examples/camera/2d_screen_shake.rs （trauma 揺れの実装例）
