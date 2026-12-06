# ブリキ玩具のゼンマイ音を Audio Studio MCP で作る（ラチェット1発を切り出して変種にする）

使用: 009 ブリキの配達便（2026-12-06）。生成: Audio Studio MCP（ローカル Stable Audio、ユーザーの MacBook Pro）。12ジョブ×3テイク、セットアップ込み 1 回の呼び出しで 3分29秒。

## 鳴らす瞬間（状態変化から決める）
巻く（半回転ごとのラチェット）→ 巻き切り → 離す（ブレーキレバー＋歯車の回り始め）→ 走行ループ（速度で音量・ピッチ）→ ぶつかる／配達（自転車のベル）／ぴったり（おもちゃの鉄琴）／落下（畳に落ちる）→ タイムアップ（学校の手振り鈴）。ゼンマイ玩具の実録 Foley は「キー・ラチェット・ばね・クリック」の組合せ — AudioJungle "Winding Toy" https://audiojungle.net/item/winding-toy/33737738 , Freesound "Single Medium-Length Wind-up" https://freesound.org/people/horraceradishh/sounds/734580/

## 採用テイク
| 音 | 元テイク | 切り出し | 備考 |
|---|---|---|---|
| wind_tick_a/b/c | t9_wind_tick_v2 / v3 / v1 | 各1クリック（0.04〜0.12 s） | 「single, once」と書いても3テイクとも2〜7クリック入り。オンセット検出（ピーク−12 dB、5 ms）で1発ずつ切り、同じ合図の変種にした |
| wind_full | v3 | 0–0.38 s | |
| overwind_slip | v2 | 0–1.2 s | 歯車が空回りして止まる |
| release | v3 | 0–0.75 s | |
| run_loop | v1 | 0.1–4.8 s、300 ms クロスフェード | 一番平坦（stdy 17.2）|
| bump | v2 | 0–0.3 s | 単発 |
| deliver | v1 | 0–1.1 s | ベル2回 |
| perfect | v3 | 0–1.6 s | |
| fall | v3 | 0–1.05 s | |
| timeup | v2 | 0–2.3 s | |
| ui_select | v1 | 0–0.2 s | |
| bgm | v1 | 0–51.429 s（112 BPM×24小節）、-16 LUFS | 継ぎ目が最も小さい（seam −36.7）|
- 頻度が一番高い wind_tick は3変種＋再生速度 ±4% の揺らぎ（knowledge/audio/game-sfx-mix-and-web-audio.md の方針）。
- 選定はスペクトログラムと数値。耳での確認用に 32 秒の試聴 MP3 をユーザーに送る。
- クレジット: Powered by Stability AI（Stability AI Community License https://stability.ai/community-license-agreement）。
