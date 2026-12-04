# three.js の三人称キャラ操作（カメラ追従・入力・ジャンプの手触り）

初出: 005 ミルフィのバズさんぽ（2026-12-04）。人型キャラ（VRM）を三人称で気持ちよく動かすための手順。
ジャンプの数字は、記事 vol.2 ② で紹介された Agent Skills 集 **gamedev-skills/awesome-gamedev-agent-skills** の手順書（platformer / camera-systems / game-feel / input-systems）をそのまま使った。

## 手順
1. **カメラ基準の入力**。カメラの前方向を水平に潰して正規化、右 = 前 × 上。W はいつも「カメラから離れる方向」。[S1][S2][S3]
   - 前 `f=(sin yaw, 0, cos yaw)`、右 `r=(-cos yaw, 0, sin yaw)`、移動 `= f*入力Y + r*入力X`。
2. **追従カメラはフレームレートに依存しない平滑化**。`pos = lerp(pos, target, 1 - exp(-rate*dt))`、rate は 5（ふわっと）〜12（きびきび）。毎フレーム `lerp(…, 0.1)` は fps で効き方が変わる。[S4][S2][S3]
3. **前に歩いている間だけ、カメラの向きをゆっくりキャラの背中側へ戻す**。手動で回している間は戻さない。[S2]
4. **キャラの向きはスナップさせず、ダンパーで目標方向へ回す**。人の旋回は回転量によらずほぼ同じ時間のS字。[S5]
5. **加速は速く、少しだけ慣性**。最高速まで 0.05〜0.1 秒、空中は地上の 0.65 倍の制御。[S6]
6. **ジャンプは「高さと頂点までの時間」で決める**。`g = 2h/t²`、`v0 = 2h/t`、落下は重力×1.5〜2.0。半ステップ積分で設計どおりの高さにする。[S6]
7. **コヨーテタイム 0.1 秒・先行入力 0.12 秒**。ジャンプしたら両方を消費する（コヨーテ中に二段ジャンプが出ないように）。早く離したら上昇速度を半分に（可変ジャンプ）。[S6]
8. **アニメは速度でブレンド**。待機→歩き→走りを速度で重み付けし、歩幅（再生速度）も速度に合わせる。空中は再生を落とす。（shared/humanoid.js）[S7]
9. **手応えはイベントに付ける**。拾う・着地・被弾にだけ、音＋粒＋揺れを2〜3チャンネル。揺れは trauma²、ヒットストップは数十ms。カメラのオフセットだけを揺らす。[S8]
10. **スティックは円形デッドゾーン＋再スケール**。[S9]

## 005 の値
| 項目 | 値 |
|---|---|
| 最高速 / 加速 / 減速 | 4.4 m/s / 44 m/s² / 52 m/s²（約0.1秒で最高速） |
| ジャンプ | 高さ 1.15 m、頂点まで 0.36 s、落下×1.7、離すと×0.5 |
| 二段ジャンプ | 0.85 m 分の初速、空中1回、着地で回復 |
| コヨーテ / 先行入力 | 0.10 s / 0.12 s（60Hz 固定ステップ） |
| カメラ | 距離 5.2 m、高さ 2.45 m、位置 rate 9、注視点 rate 12、自動回り込み rate 0.9 |
| 向き | `yaw += diff * (1 - exp(-10 dt))` |
| 揺れ / 停止 | 被弾 trauma +0.55・停止 90ms、投稿（撮影）停止 140ms＋白フラッシュ |

## 出典
- [S1] abratabia, "Three.js Third Person Shooter Tutorial" https://www.abratabia.com/threejs/third-person-shooter-tutorial.php
- [S2] Shane Brumback, "Load & Control a Rigged 3D Character in Three.js (WASD)" https://www.shanebrumback.com/tutorials/rigged-super-soldier-threejs.html
- [S3] jolt-ts-character-controller, Third-person example https://snackdotgame.github.io/jolt-ts-character-controller/examples/third-person/
- [S4] awesome-gamedev-agent-skills `disciplines/camera-systems/references/follow-and-framing.md` https://github.com/gamedev-skills/awesome-gamedev-agent-skills
- [S5] Daniel Holden (orangeduck), "New Movement Model" https://theorangeduck.com/page/new-movement-model
- [S6] awesome-gamedev-agent-skills `genres/platformer/SKILL.md` と `references/feel-tuning.md`
- [S7] pixiv/three-vrm, three-vrm-animation（knowledge/visual/vrm-avatar-threejs.md）
- [S8] awesome-gamedev-agent-skills `disciplines/game-feel/SKILL.md`
- [S9] awesome-gamedev-agent-skills `disciplines/input-systems/SKILL.md`
