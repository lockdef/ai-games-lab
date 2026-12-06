# ミルフィ・スカイカービング — 潮風サーキット（007-sky-carve）

崖の上の空中コースをホバーボードで3周するタイムアタック。カーブで **ドリフト** をためて、離した瞬間に **ブースト**。火花の色が ブルー → オレンジ → ピンク と変わるほど長くターボが続く（ミニターボ／スーパーターボ／ウルトラターボ）。リングは壁ぎわのギリギリにあり、拾うほどブーストゲージが伸びる。005（収集型プラットフォーマー）、006（カバーシューター）とはゲーム性を変えた。
three.js r170、ビルドなし。遊ぶ: https://lockdef.github.io/ai-games-lab/games/007-sky-carve/ （Milfy のモデルは非公開のため、公開版は代役キャラで動きます）

Milfy（©有坂みと）のモデルは `/private-assets` から実行時に読み込み、リポジトリには含めない。

## 遊び方
| 操作 | キーボード | タッチ |
|---|---|---|
| 曲がる（前進は自動） | A / D、← / → | ◀ ▶ |
| ドリフト → 離してブースト | SPACE / SHIFT 長押し | 「ドリフト」ボタン |
| ブレーキ | S / ↓ | — |
| すぐやり直し | R | — |
| 音のオン/オフ | M | ♪ |
| 画質（AUTO/HIGH/MED/LOW） | Q | タイトルで選択 |

- スタートの「GO」直前に SPACE で **ロケットスタート**。
- 壁に当たると、ためたドリフトと速度の 20% を失う（ギリギリを攻めるリスクと報酬）。
- メダル: 金 90 秒 / 銀 97 秒 / 銅 106 秒。リザルトの星は「完走 / 金タイム / リング9割」。

## 面白さ（桜井スキル＋レースゲームの文法）
- リスクと報酬: リングと最短ラインは壁ぎわ。ドリフトは長いほど得だが、壁に触れると全部失う。
- 手応え: ティアが上がる瞬間に火花の色・音（電気アークのピッチ）・カメラFOVが同時に変わる。ブーストはFOVキックとスピード線。
- テンポ: R で即リトライ、「残り○周」と目標タイムを常に表示。

## 画づくり（ハイフィデリティ）
- PBR の世界（Poly Haven CC0 スキャンを Krita＋kritapilot でペイント／グレード → KTX2）× MToon のミルフィ。原神 / 少女前線2 型の「PBR 世界にアニメキャラ」。
- HDRI（Poly Haven kloof）を PMREM で環境光に、太陽方向は HDRI の最も明るい画素から。
- pmndrs/postprocessing: N8AO → SMAA → mipmap Bloom → AgX → コントラスト＋彩度 → ビネット。
- AgX はわざと低コントラストで彩度が落ちる（Don McCurdy / three.js PR #27618）ので、MToon の色を事前に締める（明部 彩度×1.25 明度×0.86、影色 彩度×1.3 明度×0.72）＋全体コントラスト +0.08。
- 草地は 140m / 38m / 9m の低周波ノイズで「みずみずしい／乾いた／濃い」色ムラ（Ghost of Tsushima・原神の地形ティント）。
- ライダーの姿勢は VRM の正規化ボーン（`getNormalizedBoneNode`）にスノーボード系スタンスを書き、モデルの向き（目と頭、左右の肩）を読み込み時に測って軸の符号を決める（VRM0 は `rotateVRM0` で scene ごと回っているので、ボーン用とルート用の向きを別々に測る）。歩き・待機クリップは止め、上に小さな傾き（ロール連動）とクラウチだけ手続きで足す。
- 詳しくは `knowledge/visual/high-fidelity-threejs-pbr.md`、`knowledge/visual/kritapilot-texture-workflow.md`、`knowledge/design/hover-race-drift-boost.md`。

## 文字・文言・色（v2: AIっぽさの除去）
- 書体は役割で4つ。ロゴ=Racing Sans One（斜体の太い欧文）＋厚い縁取り＋ずらし影、数字=Barlow Condensed 斜体（等幅数字）、日本語見出し=RocknRoll One、日本語本文=BIZ UDPGothic（UDゴシック）。Oxanium / Noto の一本使いをやめた。
- 日本語は実在のレースゲームの用語に寄せた（残り○周、ファイナルラップ、目標、ミニターボ、リトライ、ドリフト）。翻訳調のコピー（「しゅわっと、夏まで飛べ。」等）は「シュワッと、爽快。」に。
- 虹色・ネオンのグラデは全廃。火花は 青／橙／桃 の3段階（マリオカートの色）を段ごとに切り替え、アクセントは橙1色（バリアのシェブロンと同色）。看板・ボード・バリアは平塗りでKritaで描き直し。
- 詳しくは `knowledge/visual/de-ai-typography-and-copy.md`。

## v3: 実在のレースゲームと見比べて足したもの
- ゴースト: 初回はスタッフゴースト（AUTO の走り、1:28.18）、完走後は自己ベスト。タイムの下に「自己ベスト比 −0.35」、ラップ通過で周回差、左上にミニマップ（`ghost.js`）。
- 沿道とランドマーク（Opus 主導）: 縁石・シェブロン・アーチ・旗・ヤシ、スタートゲート＋6灯ランプ、グランドスタンドと観客、灯台・風車・崖上の町・ヨット・遠景の島（`props.js` `trackside.js` `landmarks.js`）。
- スピード表現: 3D の風の筋、画面外周の放射ブラー、ブースト軌跡（`speedfx.js`）。リザルトは回り込むカメラ。
- 詳しくは `knowledge/visual/racing-trackside-and-speed.md`、`knowledge/design/ghost-rival-time-attack.md`。

## v4: 路面と観客（Opus 主導）
- 路面: 黄色の破線をなくし、サーキットと同じ縁の白線（20cm）＋インクの路肩帯にした。アスファルトはひびと補修跡を消して一段暗く。中央に走行ラインの薄い帯、タイヤ痕は少しだけ。Krita＋kritapilot で描き直して KTX2 に変換（`tex/track_*.ktx2`）。
- スタートライン＋グリッド枠（F1形、3列×3段）をデカールで追加（`trackside.js` `buildStartDecals`）。
- 観客: 箱の人をやめ、カメラを向く切り抜き人形にした（`crowd.js`、描画1回、色はパレットのみ、応援で腕を上げて跳ねる）。LOW の描画は76回。
- 詳しくは `knowledge/visual/circuit-road-and-crowd.md`。

## 画質ティアと実測（MacBook Pro M2 Max、headless Chrome＋ANGLE Metal、1280×720、vsync オフ、8秒平均）
| ティア | DPR | fps | 平均 ms | p95 ms | draw calls | 三角形 |
|---|---|---|---|---|---|---|
| HIGH | 1 | 317 | 3.16 | 5.2 | 281 | 2.04M |
| HIGH | 2 | 133 | 7.52 | 14.2 | 281 | 2.04M |
| MEDIUM | 1 | 453 | 2.21 | 3.6 | 101 | 0.98M |
| MEDIUM | 2 | 227 | 4.41 | 7.6 | 101 | 0.98M |
| LOW | 1 | 596 | 1.68 | 3.0 | 63 | 0.51M |
| LOW | 2 | 429 | 2.33 | 4.0 | 63 | 0.51M |

AUTO は HIGH で始め、平均フレームが 18.5ms を超え続けると1段下げる。HIGH は高品質版 Milfy（30MB VRM）、他は web 版。

## 音（v5: Audio Studio MCP で全部作り直し）
効果音と BGM はすべて Audio Studio MCP（Mac のローカル Stable Audio 3）で生成し、候補 3〜4 本から選んで `process_audio` でトリム・ループ・正規化した（`sound/`、ogg と m4a、合計 3.6MB）。
- 効果音: リング、ブースト、火花の段階、壁ヒット、カウント、GO、UI、ラップ、ゴール。ループ: ホバーの唸り（速度でピッチ）、風（速度で音量）、ドリフトの擦れ（段でピッチ）、海。
- BGM: タイトル（シティポップファンク 100 BPM、16 小節ループ）、レース（140 BPM、32 小節ループ）。ゴールのファンファーレ中はレース BGM を下げ、リザルトでタイトル BGM に戻す。M でミュート。
- 詳しくは `knowledge/audio/audio-studio-mcp-racing-sfx-bgm.md`。

## v5: ドリフトを簡単に
- ボタンを押しながら少し曲がるだけで開始（先に押していてもよい）。ハンドルを離しているとカーブに沿って回り、壁ぎわでは戻してくれる。こすってもためは消えず、強く当たると 1 段下がるだけ。火花は 0.4 / 0.9 / 1.5 秒で青→橙→桃。
- カーブの手前に「SPACEを押しながら曲がろう」と案内（4 回ドリフトするまで）。
- 詳しくは `knowledge/design/hover-race-drift-boost.md`。

## クレジット
- Milfy ©有坂みと（モデル非同梱）
- テクスチャ・HDRI: Poly Haven（CC0）を Krita 5.3.5 ＋ kritapilot で加工
- 効果音・BGM: Audio Studio MCP（MIT）＋ Stable Audio 3（Stability AI Community License、https://stability.ai/community-license-agreement 。Powered by Stability AI）
- フォント: Racing Sans One / Barlow Condensed / RocknRoll One / BIZ UDPGothic（すべてOFL、使う文字だけにサブセット、`fonts/OFL.txt`）
- three.js、@pixiv/three-vrm、pmndrs/postprocessing、N8AO（各ライセンスは shared/vendor）

## テスト
`bash check.sh` — 構文チェック、ルールの試遊テスト（playtest.mjs）、headless Chrome での起動・描画・ミュート確認（browser-check.mjs）。
