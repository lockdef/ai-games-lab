# ハロー・タクティクス — ミルフィの放課後防衛戦（006-halo-tactics）

学園都市の交差点に押し寄せるいたずらロボを、遮蔽物の陰から撃ち返し、時間で貯まる **Cost** を **EXスキル** に変えて片づけるカバーシューター（5WAVE、3分）。005 の収集型プラットフォーマーとはゲーム性を変えている。
three.js r170、ビルドなし。遊ぶ: https://lockdef.github.io/ai-games-lab/games/006-halo-tactics/ （Milfy のモデルは非公開のため、公開版は代役キャラで動きます）

本作はブルーアーカイブの **画風とバトル文法を調べて再構成した非公式の習作** で、公式とは無関係です。ロゴ・キャラ・アセットは使っていません。

## 遊び方
- 3つのバリケードに隠れる。顔を出している間だけ自動で撃ち、隠れるとリロードし、被弾は 25% になる（bluearchive.wiki のカバー効果を単体用に翻訳）。
- 敵は撃つ前に **赤い線と地面の輪** で予兆する。輪が白くなった瞬間に隠れると **JUST GUARD**（ノーダメージ、Cost+1、敵がよろける）。早く隠れるとただのガード。
- **ハチドローン** は遮蔽の上から撃つので、横のバリケードへ移動して避ける。**タテロボ** は正面が硬く、EX1 バーストで盾を壊す。ボスは2列を同時になぎ払う。
- Cost は最大10、時間で回復。1 / 2 / 3 で EX（発動中は一瞬バトルが止まる）:
  - **ハロー・バースト**（3）: いちばん密集した所に爆発し、盾を壊す。3体以上まとめると Cost+1。
  - **ハロー・ガード**（4）: 5秒ノーダメージ、弾を跳ね返す。
  - **スカイ・ハロー**（6）: 全体に光の柱。大ダメージ＋スタン。
- 制限時間内に5WAVE（最後はボス）を片付ければ勝利。リザルトの星は「防衛成功 / HP 50%以上 / JUST GUARD 5回以上」。次にやる具体的な一文も出る。
- **AUTO**（TAB）はテスト用ボット兼オート。公式と同じく、手動のタイミングの方が強い。

| 操作 | キーボード | タッチ |
|---|---|---|
| 顔を出して自動射撃 | SPACE 長押し / クリック長押し | FIRE ボタン |
| 隠れる・リロード | 離す | 離す |
| となりの遮蔽へ | A / D、← / → | ◀ ▶ |
| EXスキル | 1 / 2 / 3、カードをタップ | カードをタップ |
| AUTO | TAB | AUTO ボタン |
| すぐやり直し | R（プレイ中・リザルト） | — |
| スタート／もう一回 | SPACE / ENTER | タップ |
| 音のオン/オフ | M | ♪ |

## 面白さ（桜井スキル＋ブルアカのループ）
ルールの骨格は [bluearchive.wiki Combat basics](https://bluearchive.wiki/wiki/Combat_basics) と [神ゲー攻略のバトル解説](https://kamigame.jp/bluearchive/page/142787435124779547.html): キャラは自ら遮蔽につき、プレイヤーのレバーは「いつ Cost を EX に使うか」。それを1人用のカバーシューターに焼き直した。手順は [knowledge/design/cover-shooter-ex-cost.md](../../knowledge/design/cover-shooter-ex-cost.md)。

手応えは [kociden/sakurai-skill](https://github.com/kociden/sakurai-skill)（対応表は [sakurai-principles-applied.md](../../knowledge/design/sakurai-principles-applied.md)）:
- リスクと報酬を隣に置く（JUST GUARD、バーストの密集ボーナス）
- 敵は一言で言える
- ゴールを目の前に吊るす（あと○体、リザルトの次の一文）
- すぐやり直せる（R）
- ヒットストップ（受け側が大きく揺れる）→ 形のはっきりしたヒットマーク（暗い下地の星）→ SFX → 小さい揺れは縦だけ、大きい揺れは全方位、フラッシュは暗→明
- カメラの注視点は敵の塊へ少し先行する
- 予兆は大きな形（線＋充填する輪。JUST窓で白く点滅）

## 画づくり（明るくハイキーな学園都市）
白い建物に水色の帯、レンガの歩道と横断歩道、自動販売機・プランター・カフェのパラソルなど日常の細かい小物。キャラは柔らかい2階調セル（影はラベンダーで浅く、輪郭は純黒にしない、シルエットに淡いリム＝ハロー）。頭上に細い光輪。戦闘は頭を少し大きくした SD 寄り。HUD は白パネル・水色のフレーム・紺文字・キーボタンだけ #128AFA、斜めパネル、下部右の Cost バーと EX カード。
→ [knowledge/visual/blue-archive-style-toon-ui.md](../../knowledge/visual/blue-archive-style-toon-ui.md)
ブルームや backdrop-filter、公式のロゴ・キャラは使っていない。光のにじみは加算スプライトだけ。

主な出典（動画は [VIDEO]）: Steam 公式スクショ（app 3557620）、Curio の design system、GameUI Lab「ブルーアーカイブ デザイン考察」、[VIDEO] YouTube GpUP21wVf3U、[VIDEO] Niconico sm47101007 / YouTube `_B9tUFTCACc`、[VIDEO] Bilibili BV1qN41117PS、musoucrow のセルシェーダ解説、eathealthy365 の画風分解、UTS2 マニュアル、ZM-Kimu / CialloKing のタッチエフェクト（MIT、自前で再実装）。

## 音（lumina-sfx、使ったものだけ同梱）
| イベント | レシピ |
|---|---|
| 自分の射撃 | `arcade-sidearm-pop`（小さく、3種＋ピッチ揺れ） |
| 弾が当たる | `armor-chip-confirms-contact` |
| 撃破 | `arcade-kill-confirm-ratchet-double-click` |
| 敵の予兆 | `optical-pulse-snap`（狙われていると大きめ。耳でも JUST のタイミングが取れる） |
| 敵の発砲 | `ion-blaster-shot` |
| 通常ガード | `metal-ricochet` |
| JUST GUARD | `energy-shield-block` |
| 被弾 | `bright-energy-impact-on-armor` |
| リロード | `reload-mag-rack` |
| 移動 | `brick-rubble-braking-skid-to-a-stop` |
| ハロー・バースト | `grenade-explosion` |
| ハロー・ガード | `ceramic-shield-frame-connects` |
| スカイ・ハロー | `arcade-missile-long-bright-thrust-departure` → `flash-charge-explosion-empty-corridor` |
| EX カットイン | `assist-credited-with-a-soft-catch` |
| UI / WAVE / 勝利・敗北 | `blueprint-pin-pushed-home` / `quest-accepted-chime` / `rune-puzzle-solved`・`mana-depleted-note` |
| 環境音 | `swallows-above-a-farmyard-loop`（48kHz モノラル Opus、EX と結果でダッキング） |

最初のキー/タップで AudioContext を resume。`M` でミュート。手順は [knowledge/audio](../../knowledge/audio/game-sfx-mix-and-web-audio.md)。

## 性能（knowledge/visual/threejs-performance.md に準拠）
DPR上限1.5、影を落とすライトは1灯（1024）、建物・プロップ・標識はマテリアル単位で結合、敵4種と予兆・軌跡・パーティクルは InstancedMesh、キャンバス上に mix-blend / backdrop-filter なし（タップ輪と破片は transform / opacity のみ）。
headless 計測（1280×720）: **約36〜41 draw calls / 約13万三角形（影パス込み）/ シェーダープログラム25**。
読み込みは fetch＋タイムアウト＋3回リトライ。モデルが読めなくても代役で遊べる。

## Milfy について（VN3ライセンス）
- キャラクター: **ミルフィ（Milfy）©有坂みと**。画面に常に表示。
- モデル・アニメーション・テクスチャは **このリポジトリに一切含めていない**。非公開の `/private-assets/milfy/`（gitignore）から実行時に読むだけ。
- アニメーション: Quaternius Universal Animation Library（CC0）由来の idle / walk。しゃがみ／構えは正規化ボーンへの手続ポーズ（`humanoid.js` の任意 `poseHook`）。

## フォント
見出し・数字に [Oxanium](https://github.com/sevmeyer/oxanium)（SIL Open Font License 1.1、`fonts/OFL.txt`）。公式アニメサイトが使っている書体というメモ（live-to-design.com / bluearchive.tools）に合わせた。

## チェック
`./check.sh` … 構文チェック → `playtest.mjs`（覗き出し被弾、カバー25%、JUST GUARD、早すぎる伏せ、ドローンはカバー無効、横移動で回避、EXのCostとカットイン、盾破壊、反射、リロードは隠れているときだけ、決定性、AUTOのクリア、何もしない／撃ちっぱなしでは負ける、あと○と星、17件）→ `browser-check.mjs`（headless Chrome でモデル読込、音声ファイル200、コンソールエラーなし、タイトルとプレイ画面が空でない、AUTO が射撃し時間が減る、予兆＋EX準備中のプレイスクショ）。スクショは `/workspace/ai-games-lab-build/006-title.png` / `006-play.png`。
