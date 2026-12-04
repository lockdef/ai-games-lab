# 切り絵くずし / KIRIE BREAKER

雪の冬の村を切り抜いた紙彫灯（切り絵ライトボックス）の中で遊ぶ、小さなブラウザ用ブロックくずしです。月に見立てた切り紙の玉を、朱印のある前面の紙片パドルで打ち返し、家々の窓・雪瓦・雪華紋の紙片を崩していきます。紙片が抜けると、箱の奥の暖色ランプがその窓から漏れ、村が一軒ずつ灯っていきます。

- 3 面構成（面ごとに配置と初速が変化）
- 残り灯 3 つ、得点・連鎖・最大連鎖
- 最高得点は `localStorage` に保存
- 効果音は WebAudio 合成、ミュート可
- `?autoplay=1&seed=42` では確認用 bot が自動プレイ

## 遊び方

このフォルダを静的サーバで開きます。

```sh
cd /workspace/ai-games-lab/games/003-kirie-breaker
python3 -m http.server 8000
# ブラウザで http://127.0.0.1:8000/ を開く
```

操作:

| 操作 | 入力 |
|---|---|
| 移動 | ← / → または A / D |
| 発射 | Space、または画面タップ |
| 移動（ポインタ） | マウス・指でドラッグ |
| 演出スイッチ | J または右上の「演出」 |
| 音 ON/OFF | 右上の「音」 |

## アート方向: 切り絵シャドーボックス

参考にしたナレッジファイル:

- `knowledge/visual/README.md`
- `knowledge/visual/papercut-shadowbox.md`
- `knowledge/visual/juice-game-feel.md`

元になった実在手法・実装資料:

- https://pdoom.video/styles/paper-lantern/
- https://ittybitty.dev/shaders/papercut
- https://brandmotion.dev/store/3d-paper-layers

シーンは一枚の背景画像ではなく、浅い箱の中に z -0.14 から 0 まで平行に並べた紙シートとして組んであります。空・雪山・松林・村・雪原と柵・前面枠はすべて Canvas2D で生成した CanvasTexture です。塗りは 1 シート 1 色で、`destination-out` で切り抜き、`source-atop` で紙繊維、上辺の暖色リムと下辺の暗い帯を入れています。`alphaTest` と custom depth material により、影も切り抜きシルエットに従います。

色は `palette.js` の明度梯子だけです。

| 役割 | 色 |
|---|---|
| sky | `#dfe6ee` |
| far | `#9aaec4` |
| mid | `#4a6078` |
| near | `#1f2c3a` |
| front | `#101820` |
| lamp | `#ffb862` |
| vermilion | `#c8372d` |

PCFSoftShadowMap の上部スポットライトで紙層どうしの影を落とし、奥の紙ほど暖色光を通し、手前ほど暗く不透明にしています。月は空シートの穴で、割れた窓は奥のランプ色が燃え抜ける穴です。紙なのでスカッシュ＆ストレッチや曲げは使わず、スライド、ピボット回転、片側からのスケールイン、点灯だけで動かしています。

## 技術記事 vol.2「Agent Skillsでゲーム開発エージェントを『専門家』にする」の適用

同記事の ④ Unity Juice Skills では、`Juice.Hit(target, point)` の 1 呼び出しにヒットストップ・カメラシェイク・フラッシュ・バウンス・粒子・SFX を束ね、Agent Skill が「どこに・どれくらい」入れるかを教える構成が示されています。ブラウザデモでは各演出を 1 つずつ切って、失われる手応えを確認できます。

このゲームでは次の順で適用しました。

1. `skills/web-juice/SKILL.md` を Agent Skills 形式で作成し、イベント棚卸し、優先度、1 呼び出しレシピ、起手値表、アクセシビリティを先に決めました。
2. `juice.js` に同じ形の API を実装しました。
   - 1 呼び出し: `Juice.hit(obj, point, combo)`, `Juice.paddle(point)`, `Juice.wall(point)`, `Juice.hurt()`, `Juice.clear()`, `Juice.lose()`
   -  primitive: `Juice.shake.add(t)`, `Juice.time.hitStop(s)`, `Juice.flash(obj)`, `Juice.spring.nudge(obj, vec)`, `Juice.burst(point, n)`, `Juice.sfx(name, pitch)`, `Juice.floatText(point, text)`
3. 決定論コア `game-core.js` は events だけを出し、描画・音響は `main.js` で events を消費します。ロジックは演出に依存しません。
4. 演出を紙の画風に翻訳しました。
   - フラッシュ: 白矩形ではなく、割れた窓の逆光パルス
   - ばね: 紙片の小さな滑りとピボット回転
   - 粒子: パレット色の三角・四角い紙片が回転し、横に揺れながら落ちる
   - 揺れ: trauma² の滑らかなノイズで、主にカメラ回転
   - 飛び文字: 明朝体の数字を載せた小さな紙片
   - 効果音: フィルタした紙を切る音、木魚・オルゴール風の短い音。連鎖で音程が上がる
5. J キーの「演出スイッチ」に、ヒットストップ / 画面揺れ / 逆光フラッシュ / ばね / 紙片 / 効果音 / 飛び文字 / すべてOFF / 強度スライダを置きました。揺れとフラッシュは個別に切れ、設定は `localStorage` に保存されます。

## ゲームコアと自動プレイテスト

`game-core.js` は DOM と three.js に依存しない純粋な決定論コアです。固定 timestep は 1/240 秒で、`createState(seed, stage)` と `step(state, input, dt)` だけを持ち、各ステップの events を返します。乱数は seed 付きで、同じ seed と入力なら同じ結果になります。

`playtest.mjs` は Node だけで動き、次を確認します。

- 追尾 bot: 球を追うが、観測遅延・誤差・打ち返し方向の偏りを持つ
- 乱打 bot: 乱数方向に動く
- 側壁・天井のトンネル抜けがないこと
- 紙片未命中時間がアンチスタック処理で bounded であること
- 同 seed リプレイが一致すること
- コアイベント（発射・パドル・壁・命中）が出ること

今回の調整では、ブロック命中ごとの加速を `+0.006` から `+0.010` に、速度上昇上限を `+0.18` から `+0.24` に上げ、中盤の停滞を減らしました。また、レンガ側面で押し出された玉が 1 フレームだけ左右境界をわずかに越えるケースを、衝突後の再クランプで修正しました。

| bot / 面 | 調整前クリア | 調整前平均 | 調整後クリア | 調整後平均 | 調整後ゲームオーバー |
|---|---:|---:|---:|---:|---:|
| 追尾 bot / 1面 | 30/30 | 59.2s | 30/30 | 55.2s | 0/30 |
| 追尾 bot / 2面 | 30/30 | 66.2s | 30/30 | 59.9s | 0/30 |
| 追尾 bot / 3面 | 19/30 | 82.3s | 26/30 | 80.7s | 3/30 |
| 乱打 bot / 1面 | — | — | 0/24 | — | 24/24 |

3 面では追尾 bot でも 26/30 回で残り灯が減り、3/30 回はゲームオーバーになるため、速度上昇後も無敵ではありません。乱打 bot は全滅します。未命中時間の最大は 7.5 秒で、アンチスタックの閾値に達すると角度へ小さな摂動が入ります。

## 検証

```sh
cd /workspace/ai-games-lab/games/003-kirie-breaker
./check.sh
```

`check.sh` は次を実行します。

1. すべての JS/MJS を `node --check`
2. `node playtest.mjs`
3. `node browser-check.mjs` — 依存なしの CDP クライアントで headless Chrome (`/opt/google/chrome/chrome`, SwiftShader) を起動し、タイトル開始・キー入力・演出パネル・自動プレイ・canvas の非単色描画・コンソールエラーを確認

スクリーンショットは `shots/title.png`、`shots/play.png`、`shots/result.png` に出力されます。browser-check 側では、残った `DISPLAY` 環境変数が headless Chrome の GPU 初期化を壊さないよう、子プロセスから `DISPLAY` を外しています。
