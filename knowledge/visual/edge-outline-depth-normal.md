# 深度・法線のエッジ検出による1px輪郭と凸エッジハイライト

**スタイル:** ドット絵3D / トゥーン / メビウス風
**使用ゲーム:** 002 Lantern Drift

## 何か
ポストプロセスで深度バッファと法線バッファを読み、近傍との差が大きい画素を線にする。ドット絵用には上下左右4近傍だけのカーネルで1px幅にする。深度差（手前側だけ）→ 暗い輪郭、法線差（凸の折れ目だけ）→ 明るいハイライト。

## なぜAIっぽさを避けられるか
「線」があるだけで絵として読める。さらに凸エッジだけを明るくするのは手描きドット絵の約束事（光が当たる稜線を1段明るく）で、汎用レンダラにはない判断。

## 実装メモ（GLSL要旨）
```glsl
float d0 = linearDepth(uv); vec3 n0 = normalAt(uv);
float depthDiff = 0.0, normalDiff = 0.0;
for (int i = 0; i < 4; i++) {           // 上下左右
  vec2 nuv = uv + offs[i];
  float dk = linearDepth(nuv);
  depthDiff += max(0.0, dk - d0);        // 奥の隣がある＝手前側だけに線
  vec3 nk = normalAt(nuv);
  float bias = dot(n0 - nk, vec3(0.45, 0.78, 0.43)); // 光の方向寄りの凸だけ
  if (abs(dk - d0) < 0.35) normalDiff += max(0.0, 1.0 - dot(n0, nk)) * smoothstep(0.0, 0.15, bias);
}
float sil = smoothstep(0.42, 0.85, depthDiff / max(1.0, d0 * 0.12));
float bev = smoothstep(0.28, 0.65, normalDiff) * (1.0 - sil);
// 線色は黒ではなく、その色のランプの2段暗い色に置換（パレット内で完結させる）
```
- 深度は `perspectiveDepthToViewZ` / 正射影なら線形変換してから比較。
- Sobel（3×3）版は Maxime Heckel / Codrops 記事参照。太く手描き風にしたいなら Sobel＋UV変位（メビウス風）。

## 落とし穴
- 地面の緩い傾斜で法線線が出すぎる → bias とスムースステップで抑える。
- 水面など透明物は深度に入れない／別扱い。

## 実例
t3ssel8r、Roystan「Outline Shader」、Maxime Heckel のメビウス風、Codrops の鉛筆風

## 出典
- https://www.davidhol.land/articles/3d-pixel-art-rendering/
- https://gamecrew.ai/techniques/three/pixel-art-3d-psx-retro
- https://blog.maximeheckel.com/posts/moebius-style-post-processing/
- https://tympanus.net/codrops/2022/11/29/sketchy-pencil-effect-with-three-js-post-processing/
- https://github.com/txstc55/moebius-effect-threejs/
