# 音声手法ナレッジ（knowledge/audio）

見た目と同じく、音も「AIが考えた感じ」で足すのではなく、**人が書いた手順やTipsを先に読んでから**実装するための蓄積場所です。
新しいゲームに音を足すときは、下の表と各手法ファイルを更新します。

| 手法 | 使う場面 | 使用ゲーム | 主な出典 |
|---|---|---|---|
| [ゲームSFXの設計・ミックスと Web Audio の実装手順](game-sfx-mix-and-web-audio.md) | 効果音の選び方、バリエーション、バス、ダック、ブラウザ再生 | 004 DEPOT RESTORE | GameDesignerX, MDN, W3C, Uppsala GAME, JSAM, A Sound Effect, Cotorano, SfxMaker, lumina-sfx SKILL |
| [Audio Studio MCP でレースの効果音と BGM を作る](audio-studio-mcp-racing-sfx-bgm.md) | ローカル Stable Audio 3 で効果音と BGM を生成→候補から選ぶ→ループ・LUFS 正規化、Web Audio で BGM 切り替えとダック | 007 ミルフィ・スカイカービング（v5） | Stable Audio 3 prompt guide, Audio Studio MCP, GDC Forza audio, SF Rush postmortem |

## このリポジトリでの道具

- 効果音の検索・加工・書き出しは **lumina-sfx**（オフライン、ゲーム利用はロイヤリティフリー、クレジット不要）。ランタイムを入れるときは MIT 表記を残す。
- BGM と、具体的な効果音は Audio Studio MCP（Mac のローカル Stable Audio 3、Stability AI Community License、「Powered by Stability AI」を表記）。007 v5 からはこちらが標準。
