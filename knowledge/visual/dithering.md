# ディザリング（Bayer / ブルーノイズ、1bit・限定色）

**スタイル:** Return of the Obra Dinn 系1bit、限定色ドット絵
**使用ゲーム:** 002 Lantern Drift（霧・空のグラデ境界に4×4 Bayerを限定使用）

## 何か
連続階調をしきい値パターンと比較して少数色に落とす。順序ディザ（Bayer 8×8）は階調再現が滑らか、ブルーノイズ（128×128）は規則感が少ない。誤差拡散（Atkinson等）はシェーダで逐次処理できないので順序ディザを使う。

## なぜAIっぽさを避けられるか
グラデーションを「点の密度」で表すので、AI画像に多い滑らかすぎるグラデとブルームを構造的に排除できる。Obra Dinn のように画風そのものになる。

## 実装メモ
```glsl
const mat4 bayer = mat4(0.,8.,2.,10., 12.,4.,14.,6., 3.,11.,1.,9., 15.,7.,13.,5.) / 16.;
float th = bayer[int(mod(px.x,4.))][int(mod(px.y,4.))] - 0.5;
float v = luminance + th * spread;  // spread ≒ 1/(色数-1)
```
- 低解像度ターゲットの画素座標で行う（拡大後にやると点が細かすぎて消える）。

## 落とし穴
- カメラを動かすとパターンが泳ぐ。Pope は「カメラ中心の球面にパターンを写像」して回転時に安定させた。並進は完全には解決しない。スナップ済みカメラなら画面座標＋スナップオフセットで十分安定。
- 全面にかけるとうるさい → 遷移帯だけに限定。

## 実例
Return of the Obra Dinn（Lucas Pope）、runevision の Surface-Stable Fractal Dithering

## 出典
- https://dukope.com/devlogs/obra-dinn/tig-32/
- https://dukope.com/devlogs/obra-dinn/tig-02/
- https://runevision.com/tech/dither3d/
