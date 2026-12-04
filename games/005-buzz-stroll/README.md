# ミルフィのバズさんぽ（005-buzz-stroll）

夕方の公園で、ちょっとSNS中毒のくま娘 **ミルフィ** を散歩させて「いいね♥」を集め、**映えスポット** で投稿してバズを狙う三人称3Dゲーム（2分30秒）。
three.js r170、ビルドなし。遊ぶ: https://<TAILNET_HOST>/games/005-buzz-stroll/ （tailnet内のみ）

## 遊び方
- 公園に浮かぶ **♥** に触れると「下書き」にたまる（地面の♥=1、高い♥=3、金の♥=10。高い♥はジャンプ／二段ジャンプで）。
- ミント色の輪 **映えスポット** に入ると撮影して投稿。下書き × 倍率 × 10 がいいねになる。
  - スポットは14秒で「旬切れ」になって移動。旬のうちに投稿を続けると **連続** で倍率が ×0.5 ずつ上がる（最大 ×3.5）。
  - 下書き15以上は **まとめ投稿** で さらに ×1.5。
- **炎上くん**（オレンジの炎）にぶつかると下書きの半分が周りに散らばる（6秒以内なら拾い直せる）。下書きが8以上あると近くの炎上くんが追ってくる。ジャンプで飛び越えられる。35秒ごとに1体増える（最大5）。
- 時間切れで「きょうの投稿まとめ」。総いいねでランク（ひっそり垢 → じわバズ → プチバズ → トレンド入り → 神バズ）。

| 操作 | キーボード | タッチ |
|---|---|---|
| 歩く（カメラ基準） | WASD / 矢印 | 左スティック |
| ジャンプ／空中でもう一回 | SPACE（長押しで高く） | ジャンプボタン |
| カメラを回す | Q / E、マウスドラッグ | 画面ドラッグ |
| スタート／もう一回 | SPACE / ENTER | タップ |
| 音のオン/オフ | M | — |

## 記事の技術（AI Games Reporter 技術記事 vol.2 ②）
vol.2 の ② は「ゲーム開発スキル集（gamedev-skills/awesome-gamedev-agent-skills）を入れると、ルーターが必要な手順書だけを読み込み、その手順どおりに実装する」という話で、例として「add a double jump」→ platformer スキルが挙がっていた。
001〜004 では使っていなかったこの Agent Skills 集を実際に clone し、ルーターが選ぶはずの手順書を読んで、その数字と手順をそのまま実装した。

| 読んだスキル | 使ったところ |
|---|---|
| `genres/platformer`（SKILL.md・feel-tuning.md） | 高さと頂点時間からの重力計算、半ステップ積分、落下重力×1.7、離したら上昇×0.5、コヨーテ0.1s、先行入力0.12s、両方の消費、空中制御0.65倍、0.1秒で最高速、そして **二段ジャンプ** |
| `disciplines/camera-systems`（follow-and-framing.md） | `1 - exp(-rate*dt)` の追従平滑化、三人称のピッチ固定 |
| `disciplines/game-feel` | trauma² の画面揺れ（オフセットのみ）、被弾90ms・撮影140msのヒットストップ、イベントごとに2〜3チャンネル |
| `disciplines/input-systems` | スティックの円形デッドゾーン＋再スケール |

三人称の操作（カメラ基準の移動、前進中の回り込み、ダンパーでの旋回）は three.js の解説記事に従った → [knowledge/visual/third-person-controller-threejs.md](../../knowledge/visual/third-person-controller-threejs.md)

## 画づくり
「くっきりしたセル調キャラ × 輪郭なしで彩度を落とした背景」「影は青寄り」「木はかたまり（球面法線）」「グラデは空だけ」。→ [knowledge/visual/anime-cel-character-painted-world.md](../../knowledge/visual/anime-cel-character-painted-world.md)
UIは Milfy 本人の配色（黒・ミント・ピンク）で、不透明の紙パネル＋インク縁＋ずらし影。ブルーム・グラス・ネオンは使っていない。

## 音（lumina-sfx、使ったものだけ同梱）
| イベント | レシピ |
|---|---|
| ♥を拾う | `coin-pickup-chime`（3種＋ピッチ揺れ、金と高い♥は少し高く） |
| 足音／ジャンプ | `grass-footstep`（歩調に合わせる） |
| 二段ジャンプ | `celluloid-swipe-right` |
| 着地 | `soft-grass-short-hop-landing`（落下速度で音量） |
| 撮影 → 投稿 | `camera-shutter-button-press` → `phone-notification-pop`（連続3以上・まとめ投稿は `quest-completed-chime`） |
| 炎上 | `arcade-cracker-pop` ＋ 下書きが散ったら `mana-depleted-note` |
| 旬切れ | `mana-depleted-note`（小さく） |
| 残り30秒・10秒 | `ceiling-detector-alert-isolated-pulse` |
| スタート / 終了 / 好成績 | `quest-accepted-chime` / `timer-complete-chime` / `rune-puzzle-solved` |
| 環境音 | `orchard-at-dusk-loop`（48kbps Opus、投稿・被弾でダッキング） |
最初のキー/タップで AudioContext を resume。`M` でミュート。手順は [knowledge/audio](../../knowledge/audio/game-sfx-mix-and-web-audio.md)。

## 性能（knowledge/visual/threejs-performance.md に準拠）
DPR上限1.5、影を落とすライトは1灯（1024、プレイヤー追従）、背景の静的物はマテリアルごとに結合、♥・炎上くん・花・柵・粒は InstancedMesh、毎フレームの new なし、キャンバス上にブレンド／backdrop-filter なし。
headless 計測（1280×720）: **29 draw calls / 約26万三角形（影パス込み、うち Milfy 本体と輪郭が大半）/ シェーダープログラム27**。
読み込みは fetch＋タイムアウト＋3回リトライ。モデルが読めなくても代役で遊べる（止まらない）。

## Milfy について（VN3ライセンス）
- キャラクター: **ミルフィ（Milfy）©有坂みと**。画面右下に常に表示。
- モデル・アニメーション・テクスチャは **このリポジトリに一切含めていない**。tailnet 内の `/private-assets/milfy/`（gitignore）から実行時に読むだけ。
- アニメーション: Quaternius Universal Animation Library（CC0）由来の idle / walk。

## チェック
`./check.sh` … 構文チェック → `playtest.mjs`（ジャンプ高さ・可変ジャンプ・二段ジャンプ・先行入力・コヨーテ・加速・投稿倍率・旬切れ・炎上・ドロップ寿命・ラウンド終了・決定性など14件）→ `browser-check.mjs`（headless Chrome でモデル読込、音声ファイル200、コンソールエラーなし、タイトルとプレイ画面が空でない、自動操縦で移動・時間経過）。
