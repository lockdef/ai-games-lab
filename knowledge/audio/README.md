# 音声手法ナレッジ（knowledge/audio）

見た目と同じく、音も「AIが考えた感じ」で足すのではなく、**人が書いた手順やTipsを先に読んでから**実装するための蓄積場所です。
新しいゲームに音を足すときは、下の表と各手法ファイルを更新します。

| 手法 | 使う場面 | 使用ゲーム | 主な出典 |
|---|---|---|---|
| [ゲームSFXの設計・ミックスと Web Audio の実装手順](game-sfx-mix-and-web-audio.md) | 効果音の選び方、バリエーション、バス、ダック、ブラウザ再生 | 004 DEPOT RESTORE | GameDesignerX, MDN, W3C, Uppsala GAME, JSAM, A Sound Effect, Cotorano, SfxMaker, lumina-sfx SKILL |

## このリポジトリでの道具

- 効果音の検索・加工・書き出しは **lumina-sfx**（オフライン、ゲーム利用はロイヤリティフリー、クレジット不要）。ランタイムを入れるときは MIT 表記を残す。
- BGM は lumina-sfx では作れない。BGM が必要なら Audio Studio MCP（ローカル GPU）。
