# 灯籠ながし / Lantern Drift

夕ぐれの小さな群島で、小舟を漕ぎ、水面に漂う灯籠を拾って祠の桟橋へ届ける 150 秒のゲームです。灯籠は 3 つまで積めます。岩や島にぶつかると落とします。桟橋に届けると灯籠は空へ上がり、灯した数になります。ベストは `localStorage` に保存されます。

## 遊び方

- `W` / `↑`: 漕ぐ
- `A,D` / `←,→`: 旋回
- `Space` / `Enter`: はじめる・もう一度
- タッチ: 画面上をドラッグして操船、タップではじめる
- `M` または HUD の「音」: ミュート

## 確認

```sh
./check.sh
```

`node --check`、60 シードの AI プレイテスト、100000 ステップのシミュレーション、ヘッドレス Chrome での WebGL/コンソール/パレット検査とスクリーンショット保存を行います。

## AI プレイテスト結果

乱数ボットはほとんど届けず、誘導ボットは岩を避けながら灯籠→桟橋を往復します。

| 条件 | random mean/min/max | competent mean/min/max |
|---|---:|---:|
| 速度調整前 | 0.15 / 0 / 3 | 32.62 / 22 / 41 |
| 最高速度 7.0→6.6 後 | 0.27 / 0 / 3 | 31.13 / 22 / 40 |

100000 ステップでも NaN や非有限値は出ませんでした。

## アート direction

「3D で描くドット絵」。t3ssel8r / David Holland 系の低解像度 3D を目指し、次のプロジェクト内技術メモに従いました。

- `knowledge/visual/pixelated-3d.md`
- `knowledge/visual/edge-outline-depth-normal.md`
- `knowledge/visual/toon-ramp-palette.md`
- `knowledge/visual/dithering.md`

参照元:

- https://www.davidhol.land/articles/3d-pixel-art-rendering/
- https://threejs.org/examples/webgl_postprocessing_pixel.html
- https://lospec.com/palette-list/resurrect-64
- https://dukope.com/devlogs/obra-dinn/tig-32/

禁止要素であるブルーム、ネオン、ガラス質感、滑らかな無量子化グラデーションは使っていません。

## パレット

Resurrect 64 の指定色だけを 3D 画像に使い、最終パスで最近傍色へ量子化します。`browser-check.mjs` はキャンバス色がすべてこの表内であることも検査します。

| 用途 | 色 |
|---|---|
| outline | `#2e222f` |
| water | `#0b5e65 #0b8a8f #0eaf9b #30e1b9 #8ff8e2` |
| night water | `#323353 #484a77 #4d65b4 #4d9be6 #8fd3ff` |
| grass | `#165a4c #239063 #1ebc73 #91db69 #cddf6c` |
| sand | `#9e4539 #cd683d #e6904e #fbb954` |
| rock | `#2e222f #3e3546 #625565 #966c6c #ab947a` |
| wood | `#4c3e24 #7a3045 #9e4539 #cd683d` |
| lantern | `#e83b3b #fb6b1d #f79617 #f9c22b #fbff86` |
| shrine | `#6e2727 #b33831 #ea4f36 #f57d4a` |
| sky dusk | `#45293f #6b3e75 #905ea9 #ed8099 #fca790 #fdcbb0` |
| sky night | `#2e222f #323353 #484a77 #6b3e75` |
| paper/UI | `#c7dcd0 #ffffff` |

## レンダリング構成

```text
three.js scene
  ├─ custom toon ShaderMaterial (half-Lambert + shadow map + 量子化ランプ)
  ├─ water ShaderMaterial (岸距離、泡沫、波ダッシュ、船跡、雲影、灯籠の暖色)
  └─ low-res color RT (320x180 相当, NearestFilter, DepthTexture)
        ↓
normal pass (MeshNormalMaterial override, 水面と空を隠す)
        ↓
composite fullscreen quad
  ├─ 上下左右 4 近傍の深度差: 手前側だけ暗い 1px 輪郭
  ├─ 法線差 + 光方向 bias: 凸エッジだけ明るい 1px ハイライト
  ├─ 空: 平坦な帯 + 遷移部のみ 4x4 Bayer、インデックス補間後に量子化
  └─ 全画面を Resurrect 64 指定色へ最近傍量子化
        ↓
低解像度 canvas を CSS image-rendering: pixelated で拡大
```

カメラは 35 度俯瞰・45 度 yaw の正射影で、舟に追従します。カメラ位置を right/up 軸のテクセル幅にスナップし、誤差を合成パスへ送ります。舟と水面の灯籠も同じグリッドへ吸着させ、pixel creep を抑えます。

## 見た目の反復

1. 初回: 水面ランプの深淺が逆で、空が画面端にしか出ず、月が巨大に潰れていた。
2. 水深ランプを修正し、カメラ背面の空 backdrop を深度付きで入れ、月を多角形化した。
3. 灯籠の光池が緑色の丸い島に見えたため、半径を小さくし暖色ランプへ直接置き換えた。
4. 空の色混合で灰色っぽい中間色が出たため、 dusk→night を色ではなくマスターランプのインデックス補間+量子化へ変えた。
5. 雲影が画面半分を覆う一枚物に見えたため、2 オクターブ化して小さな影へ分けた。

最終的な確認画像は `shots/title.png` と `shots/play.png` です。
