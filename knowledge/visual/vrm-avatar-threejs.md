# VRMアバターを three.js ゲームで使う手順（調べた資料ベース）

VRChat 向けの高ポリゴン VRM（Milfy, 約15.5万三角形・30MB）を、ブラウザゲームで動く軽さに落として three.js で動かすための手順。
初出: 2026-12-04。**このメモにはキャラクターのデータは含まない（テキストのみ）。** 実データは `private-assets/`（gitignore）にだけ置く。

## 先にライセンス（VN3）
- 改変は可、**再配布は不可（改変物も）**、ゲームへの組み込みは「簡単に抜き出せない形」なら可。→ リポジトリには入れない／ディレクトリ一覧を出さない／Tailscale内だけで配信。
- クレジット（©作者）は任意だが常に出す（`addCredit()`）。

## 手順
1. **読み込み**: `GLTFLoader` に `VRMLoaderPlugin` を登録し、`gltf.userData.vrm` を取る。VRM0.x は `VRMUtils.rotateVRM0(vrm)` で向きをそろえる。[S1][S2]
2. **読み込み直後の軽量化3点セット**: `removeUnnecessaryVertices` / `combineSkeletons` / `combineMorphs`。公式サンプルも「greatly improves the performance」と書いている。スキンのボーン行列計算が1回にまとまる。[S1][S3]
3. **毎フレーム**: `mixer.update(dt)` のあとに `vrm.update(dt)`。スキンメッシュのバウンディングは当てにならないので `frustumCulled = false`。[S1][S4]
4. **ファイル自体の最適化（ゲーム用に作り直す）**:
   - メッシュ統合（同一マテリアル・表情モーフ無しのメッシュを1つに）でドローコールを減らす。顔など表情メッシュは分けたまま（three.js はモーフの配列長が頂点数と同じになり、結合するとバッファが重くなる）。[S5]
   - ポリゴン削減は meshoptimizer。表情・髪・顔は保護しつつ、見えにくい部位（服の下の下着など）は削除。[S6][S7]
   - テクスチャは 1024〜2048。KTX2（ETC1S/UASTC）は VRAM に効くが、今回は webp にとどめた。[S8]
   - `prune` は VRM のメタ情報・表情の参照を壊し得るので使い方に注意（VRM拡張は gltf-transform では素通りしない）。[S6]
   - 表情は必要なものだけ残す（blink, joy, angry, sorrow, fun, 口形 a/i/u/e/o）。視線は bone 方式なので look 系モーフは不要。
5. **アニメーション**: VRMA は `VRMAnimationLoaderPlugin` + `createVRMAnimationClip(vrmAnimation, vrm)` で任意の VRM に適用できる。Mixamo FBX は `loadMixamoAnimation`（`mixamoVRMRigMap` でボーン名変換、ヒップ高さ比でスケール）。[S9][S10]
6. **質感**: VRM の MToon がそのままトゥーン。ゲーム側の見た目に寄せるなら `shadeColorFactor`（影色）、`parametricRim*`（リム）、`outlineWidthFactor` を調整する。

## 今回の実測（Milfy）
| | 前 | 後 |
|---|---|---|
| 三角形 | 155,599 | 55,159 |
| ファイル | 30.4 MB | 6.4 MB |
| ドローコール（輪郭あり） | 54 | 10 |
| メッシュ | 27 | 5 |
| テクスチャ | 2048 PNG×4 ほか | 1024 webp×4 + 512 マスク |

- 手順: gltf-transform + meshoptimizer の自作スクリプトで、メッシュごとの削減率（体 0.22、上衣 0.32、髪 0.6、顔 0.5 など）、下着の削除、同一マテリアル統合＋スキン共通化、未使用モーフ削除、sparse 化、webp 1024、VRM拡張のインデックス書き換え。
- 気付き: gltf-transform は「マテリアルから参照されるテクスチャ」しか glTF の textures に書かないので、VRM拡張だけが参照するアウトラインマスクは手で textures に足す必要がある。
- ミキサーは値が変わったトラックしか書き込まないため、毎フレーム後掛けでボーンを回すと累積して曲がる。走りポーズは歩きクリップに焼き込む。

## 出典
- [S1] pixiv/three-vrm examples `basic.html`, `webgpu-dnd.html` — https://github.com/pixiv/three-vrm
- [S2] three-vrm migration guide 1.0 (rotateVRM0, loader plugin) — https://pixiv.github.io/three-vrm/docs/documents/migration-guide-1.0.html
- [S3] VRMUtils docs (combineSkeletons, removeUnnecessaryVertices) — https://pixiv.github.io/three-vrm/docs/classes/three-vrm.VRMUtils.html
- [S4] three-vrm-animation `loader-plugin.html` / `dnd.html`
- [S5] halby24「Three.jsでVRMを軽量化する話」 — https://zenn.dev/halby24/articles/015ffac7cb09b1
- [S6] SceneOpt Studio「Optimizing VRM models」 — https://studio.sceneopt.com/en/guides/vrm/
- [S7] WebXR-JP/avatar-optimizer — https://github.com/WebXR-JP/avatar-optimizer
- [S8] glTF Transform docs (resize, webp, KTX2, meshopt) — https://gltf-transform.dev/
- [S9] 3D Retarget「VRMA Viewer」（Quaternius の CC0 idle/walk .vrma）— https://3dretarget.com/vrma-viewer ／ Quaternius Universal Animation Library（CC0）— https://quaternius.com/packs/universalanimationlibrary.html
- [S10] DeepWiki「three-vrm Mixamo Integration」、Adobe Mixamo FAQ（ゲーム利用可・生ファイル再配布不可）— https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html
