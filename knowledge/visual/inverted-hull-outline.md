# 反転ハル（インバーテッドハル）輪郭

**スタイル:** セル調・トゥーン（高解像度向け）
**使用ゲーム:** 未使用（候補）

## 何か
メッシュを法線方向に少し膨らませ、表面カリングを反転（`side: THREE.BackSide`）した単色マテリアルで重ねて描く。three.js では `OutlineEffect`（examples/jsm/effects）が同じ方式。

## なぜAIっぽさを避けられるか
線幅を物体ごとに作者が決められ、キャラだけ太線などの「演出としての線」が作れる。

## 実装メモ
```js
const hull = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x2e222f, side: THREE.BackSide }));
hull.scale.setScalar(1.04); mesh.add(hull); // 正確には頂点シェーダで normal * width 押し出し
```
## 落とし穴
- 低解像度ドット絵では線幅が不揃いになるので、ポストプロセスのエッジ検出（edge-outline-depth-normal.md）の方が向く。
- ハードエッジのメッシュは法線が割れて線が切れる → スムーズ法線を別属性に焼く。

## 出典
- https://masterallarts.com/learn/shaders-from-zero/15-toon/
- https://threejs.org/examples/webgl_materials_toon.html
