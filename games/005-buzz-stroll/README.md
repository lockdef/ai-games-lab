# ミルフィのバズさんぽ（005-buzz-stroll）

辺境の前哨基地（Talos-II / AIC-05）で、ちょっとSNS中毒のくま娘 **ミルフィ** を歩かせ、浮かぶ **◆いいね** を集めて **UPLINK** から配信し、バズを狙う三人称3D（2分30秒）。v2 で公園から工業ヤードへ建て替え、炎上くんは上から踏めるようにした。
three.js r170、ビルドなし。遊ぶ: https://lockdef.github.io/ai-games-lab/games/005-buzz-stroll/ （Milfy のモデルは非公開のため、公開版は代役キャラで動きます）

## 遊び方
- パッドに浮かぶ **◆** に触れると「下書き」にたまる（低い◆=1、高い◆=3、金の◆=10。高い◆はジャンプ／二段ジャンプで）。
- 黄色い輪の **UPLINK** に立つと投稿。下書き × 倍率 × 10 がいいねになる。
  - 地点は14秒で旬切れになって移動。旬のうちに投稿を続けると **CHAIN** で倍率が ×0.5 ずつ上がる（最大 ×3.5）。
  - 下書き15以上は **まとめ投稿** でさらに ×1.5。
  - 生きている炎上くんが 3m 以内にいると **ヒヤヒヤ投稿 ×1.3**。投稿すると近くの炎上くんは吹き飛ばされて短く気絶する。
- **炎上くん**（炭のドローン）にぶつかると下書きの半分が周りに散らばる（6秒以内なら拾い直せる）。下書きが8以上あると近くの一体が追ってくる。
  - **上から踏む**と気絶（5秒）してバウンドし、◆+2。同じ滞空で連続して踏むとボーナスが倍々。ジャンプで飛び越えてもよい。35秒ごとに1体増える（最大5）。
- 時間切れで「きょうの投稿まとめ」。総いいねでランク（ひっそり垢 → じわバズ → プチバズ → トレンド入り → 神バズ）。HUD には常に **NEXT ▸ 次のランク** と **あと ○** が出る。

| 操作 | キーボード | タッチ |
|---|---|---|
| 歩く（カメラ基準） | WASD / 矢印 | 左スティック |
| ジャンプ／空中でもう一回 | SPACE（長押しで高く） | JUMP ボタン |
| カメラを回す | Q / E、マウスドラッグ | 画面ドラッグ |
| すぐやり直し | R（プレイ中・リザルト） | — |
| スタート／もう一回 | SPACE / ENTER | タップ |
| 音のオン/オフ | M | — |

## 面白さ（桜井スキル）
v2 のルールと演出は [kociden/sakurai-skill](https://github.com/kociden/sakurai-skill) の原則に沿って足した。適用の対応表は [knowledge/design/sakurai-principles-applied.md](../../knowledge/design/sakurai-principles-applied.md)。
要点だけ: リスクと報酬を隣に置く（踏みつけ、ヒヤヒヤ投稿）、緊張のあとに解放を見せる（投稿の衝撃波）、ゴールを目の前に吊るす（あと○）、すぐやり直せる（R）、ヒットストップ→ヒットマーク→SFX→揺れ／明暗フラッシュの順、カメラの注視点は進行方向へ少し先行する。

操作の土台（カメラ基準の移動、コヨーテ、先行入力、二段ジャンプの数字）は v1 どおり、記事 vol.2 ② の Agent Skills 集（platformer / camera-systems / game-feel / input-systems）。→ [knowledge/visual/third-person-controller-threejs.md](../../knowledge/visual/third-person-controller-threejs.md)

## 画づくり（終末地風の前哨）
「キャラはセル、世界は PBR 寄りの硬質面」。高級灰＋黄の誘導色、明るいハイキー、ライムの稼働コアと青いパイプ、黄黒帯で足場を先に読ませる。HUD は暗いパネル・1px 線・角括弧・等幅数字・◆ マーカー。
→ [knowledge/visual/endfield-frontier-outpost.md](../../knowledge/visual/endfield-frontier-outpost.md)
キャラの2階調・リム・輪郭の数値は [knowledge/visual/endfield-toon-look.md](../../knowledge/visual/endfield-toon-look.md)（Milfy の元シェードがほぼ白だったので、寒色のシェードと硬い toony、顔は SDF が無い代替としてシフトを上げた）。
v1 の公園ルックのメモは [anime-cel-character-painted-world.md](../../knowledge/visual/anime-cel-character-painted-world.md) に残してある。ブルーム・グラス・ネオンは使っていない。

主な出典: Steam 公式スクショ（app 4732690）、ZCOOL 四号谷地、游戏葡萄、GameRes 916280、ReEnd Components foundations、Merci endfield-toon-07、techartnomad 735。

## 音（lumina-sfx、使ったものだけ同梱）
| イベント | レシピ |
|---|---|
| ◆を拾う | `crystal-pickup-tick`（3種＋ピッチ揺れ、金と高い◆は少し高く） |
| 足音／ジャンプ | `grass-footstep`（歩調に合わせる） |
| 二段ジャンプ | `hologram-scan-ping` |
| 着地 | `brick-rubble-short-hop-landing`（落下速度で音量） |
| 踏みつけ | `beam-cutter-strike`（連続で少し高く） |
| 撮影 → 投稿 | `camera-shutter-button-press` → `low-orbit-recovery-beacon-connects`（連続3以上・まとめ投稿は `quest-completed-chime`） |
| 炎上 | `arcade-cracker-pop` ＋ 下書きが散ったら `mana-depleted-note` |
| 旬切れ | `mana-depleted-note`（小さく） |
| 残り30秒・10秒 | `ceiling-detector-alert-isolated-pulse` |
| スタート / 終了 / 好成績 | `quest-accepted-chime` / `timer-complete-chime` / `rune-puzzle-solved` |
| 環境音 | `alpine-treeline-by-day-loop`（48kHz モノラル Opus、投稿・被弾でダッキング） |
最初のキー/タップで AudioContext を resume。`M` でミュート。手順は [knowledge/audio](../../knowledge/audio/game-sfx-mix-and-web-audio.md)。

## 性能（knowledge/visual/threejs-performance.md に準拠）
DPR上限1.5、影を落とすライトは1灯（1024、プレイヤー追従）、静的プロップはアトラス1枚に結合、◆・炎上くん・機械・コンテナ・木・崖・サイロ・花は InstancedMesh、毎フレームの new なし、キャンバス上にブレンド／backdrop-filter なし。
headless 計測（1280×720、v2）: **32 draw calls / 約18.4万三角形（影パス込み）/ シェーダープログラム40**。
読み込みは fetch＋タイムアウト＋3回リトライ。モデルが読めなくても代役で遊べる（止まらない）。

## Milfy について（VN3ライセンス）
- キャラクター: **ミルフィ（Milfy）©有坂みと**。画面右下に常に表示。
- モデル・アニメーション・テクスチャは **このリポジトリに一切含めていない**。非公開の `/private-assets/milfy/`（gitignore）から実行時に読むだけ。
- アニメーション: Quaternius Universal Animation Library（CC0）由来の idle / walk。

## チェック
`./check.sh` … 構文チェック → `playtest.mjs`（ジャンプ高さ・可変ジャンプ・二段ジャンプ・先行入力・コヨーテ・加速・投稿倍率・旬切れ・炎上・**踏みつけ**・**ヒヤヒヤ投稿**・ドロップ寿命・ラウンド終了・決定性など16件）→ `browser-check.mjs`（headless Chrome でモデル読込、音声ファイル200、コンソールエラーなし、タイトルとプレイ画面が空でない、自動操縦で移動・時間経過）。スクショは `005v2-title.png` / `005v2-play.png`。
