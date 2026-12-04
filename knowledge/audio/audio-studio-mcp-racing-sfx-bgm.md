# Audio Studio MCP でレースの効果音と BGM を作る（ローカル Stable Audio 3）

使用: 007 ミルフィ・スカイカービング v5。指摘は「今の効果音（lumina-sfx）は AI スロップ感がある、BGM も」。

## 道具とライセンス
- Audio Studio MCP（https://github.com/kanaworksai-hue/audio-studio-mcp, MIT）を README どおり `uvx --python 3.11 audio-studio-mcp setup -y` で MacBook Pro（M2 Max）に入れた。macOS のモデル（`stable-audio-3-optimized` の medium、約 6.9GB）は匿名ダウンロードで、Hugging Face のログインは不要。uv・ffmpeg・重み・出力は `AUDIO_STUDIO_HOME` / `AUDIO_STUDIO_OUTPUT_DIR` / `HF_HOME` / `UV_CACHE_DIR` で `~/ai-games-lab-work/v5/asm` にまとめた。
- 呼び出しは MCP の stdio を小さな Python クライアント（`ai-games-lab-build/007-audio/mcpcall.py`）から。`generate_audio`（候補3〜4本）→ 選ぶ → `process_audio`（トリム、無音カット、ループのクロスフェード、ピーク / LUFS 正規化）。M2 Max で効果音 1 本 3〜5 秒、60 秒の曲 3 本で約 33 秒。
- モデルの重みは Stability AI Community License（https://stability.ai/community-license-agreement）。非商用と年商 100 万ドル未満の商用は無料、生成物の権利は使った側にある（IV.c.iii）。生成物は「派生物」に含まれない。表記として README とクレジットに「Powered by Stability AI」を入れた。

## 調べたこと
- プロンプトの書き方（Stable Audio 3 公式ガイド https://docs.stability.ai/stable-audio 、GitHub `docs/guides/prompting.md`、Audio Studio MCP の組み込み指示）:
  - 効果音は `TrackType: SFX` を付け、音源（何が鳴るか）・動き（アタック、減衰、移動）・質感・空間（距離、残響、マイク）の順。付けないと音楽になりやすい。
  - 長さは中身に合わせる（衝撃 1〜3 秒、ループ 6〜20 秒）。秒単位のタイミング指示は守られない。シードで結果が大きく変わるので候補を複数出して選ぶ。
  - 音楽はジャンル → 主な楽器 → リズム → ムード、テンポは `bpm` で。ループにしたいなら一定のグルーヴで。
  - 出力はマスタリングされない。ゲーム BGM は −16 LUFS、効果音はピーク正規化（Audio Studio MCP の README）。
- レースゲームの音（GDC 2007 Forza Motorsport 2 audio、GDC「Mixing Forza Motorsport 6」、San Francisco Rush の postmortem）: エンジン（ここではホバーの唸り）・風・路面がいちばん大事で、音楽より上。ブーストや衝突のような操作の結果は、密な音の中でも聞こえるように混ぜる。

## AI スロップっぽさを避けた方法
- 「powerful epic whoosh」のような抽象語ではなく、実在の物と状況で書く（例: 「compact jet turbine thruster on a hoverboard kicking into afterburner」「motorsport race start timing system beep」「hard plastic board edge hitting a padded race barrier once」）。
- 各音とも 3〜4 本作り、スペクトログラム・エンベロープ・LUFS・ループの継ぎ目で選んだ（box の `007-audio/analyze.py`）。何度も当たっているもの（壁ヒットの最初の 3 本）は作り直し、無音の隙間があるループは別テイクから切り直した。
- BGM は小節ちょうどで切る（140 BPM × 32 小節 = 54.857 秒、100 BPM × 16 小節 = 38.4 秒）。継ぎ目は 150ms のクロスフェード。

## 007 の音一覧（採用テイク、シード）
| 音 | 種類 | 長さ | シード | プロンプトの要点 |
|---|---|---|---|---|
| リング | SFX | 0.4s | 1220439366 | 小さな真鍮のチャイムを 1 回、輪をくぐる風切り |
| ブースト | SFX | 2.2s | 1082222494 | ホバーボードの小型ジェットが噴射、空気の押し出し→上がって消える |
| 火花の段階 | SFX | 0.45s | 1220650273 | 高圧アークの火花 1 発 |
| 壁ヒット | SFX | 0.18s | 180855881 | 硬いボードの縁が緩衝バリアに 1 回当たる |
| カウント / GO | SFX | 0.11s / 1.0s | 1024935031 / 504220878 | レースのスタート計時の電子音（GO は 1 オクターブ上） |
| UI | SFX | 0.06s | 1826944587 | アーケードのプラスチックボタン |
| ラップ | Instrument | 2.4s | 1192412956 | ファンクのブラスとスラップの短いジングル |
| ゴール（リザルト） | Music | 4.6s | 1470088429 | シティポップのブラスファンファーレ |
| ホバー（ループ） | SFX | 8.2s | 839262962 | ダクトファンの巡航音。速度でピッチ |
| 風（ループ） | SFX | 10s | 1751156693 | 崖の上を高速で走る風。速度で音量 |
| ドリフト（ループ） | SFX | 6s | 380218328 | 横滑りの擦れ＋電気のパチパチ。段階でピッチ |
| 海（ループ） | SFX | 12.5s | 1399597916 | 崖下の岩に寄せる波 |
| タイトル BGM | Music | 38.4s | 795546773 | 落ち着いたシティポップファンク 100 BPM |
| レース BGM | Music | 54.9s | 1660671496 | シティポップ・ファンクフュージョン 140 BPM |

## ミックスと実装（`games/007-sky-carve/audio.js`）
- Web Audio を直接使う（ヘルパーなし）。Vorbis の `.ogg` が使えれば ogg、なければ AAC の `.m4a`（合計 3.6MB）。
- BGM バス < 海 < 風・ホバー < ドリフト < リング・火花 < ブースト・壁 < ラップ・ゴール。BGM は −16 LUFS の素材を約 −8dB で鳴らす。ゴールのファンファーレ中はレース BGM を 0.35 倍に下げ、リザルトでタイトル BGM へフェード。
- browser-check で全ファイルの 200 と、ブラウザでのデコード（長さ）を確認する。
