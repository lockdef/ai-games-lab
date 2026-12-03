# 低解像度ピクセル3D（3D Pixel Art Rendering）

**スタイル:** t3ssel8r / David Holland 系の「3Dで描くドット絵」
**使用ゲーム:** 002 Lantern Drift

## 何か
3Dシーンを 320×180〜480×270 程度の低解像度レンダーターゲットに描き、`NearestFilter` で整数倍に拡大する。アンチエイリアスは切る。これに「1px輪郭＋凸エッジのハイライト」「階調を量子化したトゥーン照明」「テクセル単位のカメラスナップ」を組み合わせて、3Dなのに手打ちのドット絵に見せる。

## なぜAIっぽさを避けられるか
生成AIの典型的な3D画像は「高解像度・PBR・ブルーム・被写界深度・滑らかなグラデ」に寄る。低解像度＋限定パレット＋手作業的な1px線は、作者の判断（解像度・色数・線の出し方）がそのまま画面に出る制約表現で、汎用の見た目になりにくい。

## three.js 実装メモ
```js
const VW = 320, VH = 180;
const depthTex = new THREE.DepthTexture(VW, VH);
const colorRT = new THREE.WebGLRenderTarget(VW, VH, {
  minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depthTex });
const normalRT = new THREE.WebGLRenderTarget(VW, VH, {
  minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
renderer.setPixelRatio(1); // antialias:false
// 毎フレーム: color → normal(overrideMaterial = MeshNormalMaterial) → 全画面クワッドで合成
```
- 公式の `RenderPixelatedPass`（Kody King作、depthEdgeStrength=0.4 / normalEdgeStrength=0.3 が既定）をそのまま使っても良い。
- **カメラスナップ**（必須）: 正射影カメラの位置をビュー空間の right/up 軸方向にテクセル幅 (`frustumWidth / VW`) で丸め、丸めた誤差ぶん最終画像を画面空間でずらし戻す。公式例の `pixelAlignFrustum()` が実装例。動く物体も同じグリッドに `pixelAlignObject()` で吸着させる。
- 細い物は2px以上の太さにする（回転時にちらつくため）。

## 落とし穴
- スナップ無しだと移動時に画素が泳ぐ（pixel creep）。
- 透視投影だとスナップの理屈が崩れる → 正射影＋固定角（30〜35°俯瞰）推奨。
- 輪郭パラメータはシーンごとに調整が必要（Holland も「万能な設定はない」と明言）。

## 実例
t3ssel8r（Unity, YouTube）、David Holland（Godot）、three.js 公式 pixelation 例

## 出典
- https://www.davidhol.land/articles/3d-pixel-art-rendering/
- https://threejs.org/examples/webgl_postprocessing_pixel.html
- https://github.com/mrdoob/three.js/blob/master/examples/webgl_postprocessing_pixel.html
- https://threejs.org/docs/pages/RenderPixelatedPass.html
- https://www.youtube.com/watch?v=LQfAGAj9oNQ （Holland: 3Dピクセルアートのカメラ）
- https://www.youtube.com/watch?v=d6tp43wZqps （t3ssel8r: ピクセルアートの拡大シェーダ）
- https://www.spritefusion.com/game-dev-atlas/pixel-art/3d-pixel-art
