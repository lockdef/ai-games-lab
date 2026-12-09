# 音声手法ナレッジ（knowledge/audio）

見た目と同じく、音も「AIが考えた感じ」で足すのではなく、**人が書いた手順やTipsを先に読んでから**実装するための蓄積場所です。
新しいゲームに音を足すときは、下の表と各手法ファイルを更新します。

| 手法 | 使う場面 | 使用ゲーム | 主な出典 |
|---|---|---|---|
| [ゲームSFXの設計・ミックスと Web Audio の実装手順](game-sfx-mix-and-web-audio.md) | 効果音の選び方、バリエーション、バス、ダック、ブラウザ再生 | 004 DEPOT RESTORE | GameDesignerX, MDN, W3C, Uppsala GAME, JSAM, A Sound Effect, Cotorano, SfxMaker, lumina-sfx SKILL |
| [Audio Studio MCP でレースの効果音と BGM を作る](audio-studio-mcp-racing-sfx-bgm.md) | ローカル Stable Audio 3 で効果音と BGM を生成→候補から選ぶ→ループ・LUFS 正規化、Web Audio で BGM 切り替えとダック | 007 ミルフィ・スカイカービング（v5）、008 藍摺り夕釣り（釣りの段ごとの音、巻き／ドラグを張りでクロスフェード、箏と尺八の BGM） | Stable Audio 3 prompt guide, Audio Studio MCP, GDC Forza audio, SF Rush postmortem, Outta This World Audio, Cotorano, CSAF Slackwater, evertrove Driftstrike |
| [ブリキ玩具のゼンマイ音（ラチェット1発の切り出し変種）](tin-toy-clockwork-sfx.md) | 機械の連続クリックは1発ずつ切り出して変種に、走行ループは速度で駆動、昭和の童謡風 BGM | 009 ブリキの配達便 | Audio Studio MCP, AudioJungle Winding Toy, Freesound, Stability AI License |
| [Audio Studio が使えない日の代替（既存生成音の再利用＋Web Audio 合成）](offline-fallback-reuse-and-synthesis.md) | Mac がオフラインの日: 過去の Audio Studio 生成ループを流用し、残りは手順に沿って合成（水しぶき、リール、拍子木、Karplus–Strong の琴） | 008 藍摺り夕釣り（午前の暫定版。午後に Audio Studio で差し替え） | MDN, Varun Godham, deepwiki otel-sonifier, game-sfx-mix-and-web-audio.md |
| [砂丘の風・飛砂・堆砂垣の音](dune-wind-sand-sfx.md) | 音源・動作・素材・空間を分けたプロンプト、スペクトログラムで選ぶ、風ループは飛砂量で駆動、チェロの BGM | 010 砂丘物見 | Stable Audio prompt guide, Audio Studio MCP, Journey (Austin Wintory) |

## このリポジトリでの道具

- （公開リポジトリでは 004〜006 の lumina-sfx 音声ファイルを外し、それらのゲームは無音です。）
- 効果音の検索・加工・書き出しは **lumina-sfx**（オフライン、ゲーム利用はロイヤリティフリー、クレジット不要）。ランタイムを入れるときは MIT 表記を残す。
- BGM と、具体的な効果音は Audio Studio MCP（Mac のローカル Stable Audio 3、Stability AI Community License、「Powered by Stability AI」を表記）。007 v5 からはこちらが標準。
