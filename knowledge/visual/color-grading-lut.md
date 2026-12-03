# LUTによるカラーグレーディング

**スタイル:** 汎用（実写寄り〜スタイライズド全般の最終仕上げ）
**使用ゲーム:** 未使用（候補）

## 何か
3D LUT（.cube / .3dl）で最終画像の色をまとめて写像する。three.js では `LUTCubeLoader` ＋ `LUTPass`（gkjohnson 作、`intensity` 0〜1）。

## なぜAIっぽさを避けられるか
画面全体の色相・彩度・コントラストを1つの「ルック」に揃えるので、パーツごとに色がバラバラな寄せ集め感が消える。写真・映画のグレードから取れば根拠のある色になる。

## 実装メモ
```js
import { LUTPass } from 'three/addons/postprocessing/LUTPass.js';
import { LUTCubeLoader } from 'three/addons/loaders/LUTCubeLoader.js';
const lut = await new LUTCubeLoader().loadAsync('looks/dusk.cube');
composer.addPass(new LUTPass({ lut: lut.texture3D, intensity: 0.8 }));
```
- `OutputPass`（トーンマップ＋sRGB）の後に置く。
- ドット絵系では LUT の代わりに「パレットへの最近傍量子化」が同じ役割を果たす。

## 落とし穴
- 汎用シネマティックLUTを盛るとかえって「それっぽいだけ」になる。画風に合わせて自作（Photoshop/DaVinciで書き出し）。
- 限定パレット表現では量子化の前に置くこと。

## 出典
- https://threejs.org/docs/pages/LUTPass.html
- https://threejs.org/docs/pages/LUTCubeLoader.html
- https://github.com/mrdoob/three.js/pull/20558
