# 砂丘の風・飛砂・堆砂垣の音（Audio Studio MCP）

使用ゲーム: 010 砂丘物見。生成: Audio Studio MCP（Mac のローカル Stable Audio、Stability AI Community License、「Powered by Stability AI」）。

## 手順
1. 1音＝1ジョブで、sound_source / sound_action / sound_material / sound_space を分けて書く（Audio Studio MCP の4つの欄。Stable Audio 3.0 のガイドが勧める「音源・動作と減衰・録音の性格（マイク位置・空間）」をそこに分けて書く）。
   「once」「then silence」「no wind」を入れると単発がきれいに切れる。ループは「continuous, constant level, no gaps」。
2. 3変種ずつ作り、スペクトログラムのシートで選ぶ（立ち上がりがはっきりしていて尾が短いもの。風ループは帯域が平らで途中に山がないもの）。
3. 切り出し: 単発は peak −2〜−6 dBFS、ループは 400〜600 ms のクロスフェードで継ぎ目を消す。BGM は小節単位で切って −16 LUFS。
4. 書き出しは ogg（Vorbis）＋ m4a（AAC、Safari 用）。

## 010 の音
| 名前 | 中身 | 使う所 |
|---|---|---|
| fence / rotate / plant | 竹を砂に挿す鈍い音、竹の軽いカチ、草を植える砂の音 | 配置・向き替え |
| gust → wind_loop + sand_hiss | 冬の季節風の一吹き → 一定の風、跳ねる砂のシャー | 季節開始・飛砂量で音量と速さを動かす |
| slump | 風下斜面の砂が崩れる音 | なだれ（0.4 秒に1回まで） |
| shovel | 道の砂をスコップで払う | 砂かきの集計（最大8回、ピッチ ±6 %） |
| clapper | 拍子木2打 | 季節の始まり |
| pencil | 野帳に鉛筆でチェック | UI |
| result_good / result_bad | チェロの短い上行／下行 | 結果 |
| bgm_plan / bgm_wind | チェロ＋ハープ（72 BPM）／低いチェロのオスティナート＋ピチカート＋フレームドラム（96 BPM） | 計画中／季節中、1.5 秒でクロスフェード |

- チェロにしたのは、Journey（音楽 Austin Wintory、チェロ独奏）の砂漠の音楽が独奏チェロ中心であることに倣ったため。シンセ・ドラムセットは入れない。
- BGM は SFX より約 8 dB 下、集計と結果では 0.35 倍にダック（[game-sfx-mix-and-web-audio.md](game-sfx-mix-and-web-audio.md) の手順）。

## 出典
- Stable Audio 3.0 Prompt Guide（Stability AI）: https://stability.ai/guides/stable-audio-3-prompt-guide （音源・動作と減衰・録音の性格を分けて書く）
- Audio Studio MCP: https://github.com/kanaworksai-hue/audio-studio-mcp
- Journey Soundtrack（Austin Wintory, Grammy 2013 ノミネート）: https://en.wikipedia.org/wiki/Journey_(2012_video_game)#Music
