# three.js パフォーマンス改善の手順（調べた資料ベース）

見た目を作り込んだ3Dが「とてつもなく重い」と言われたときに、自分の思いつきで削らず、**書かれた手順に沿って** 測って直すためのメモ。
初出: 004 DEPOT RESTORE（2026-12-04）。

## 手順（この順で）
1. **測る**: headless Chrome（swiftshader）で WebGL 呼び出しをフックして、1フレームあたりのドローコール・三角形数・作られたシェーダープログラム数・
   rAF間隔・JSヒープの推移・転送サイズを記録する（`renderer.info.render.calls` と同じ指標）。[S1 #30, FAQ]
   - 注意: headless はソフトウェア描画なので、塗り・ブレンドのコストが実GPUより極端に大きく出る。**方向（速くなったか）だけを見る**。[S7]
2. **1つずつ外して比べる**: 背景のCSS効果、影、輪郭などを1つずつ外して差を見る（Dimensaの対照実験の手順）。[S6]
3. **資料に載っている対処だけを入れる**（下表）。
4. **同じスクリプトで測り直し**、自動チェックを3回通し、スクショで見た目が変わっていないことを確認する。

## チェックリスト（出典つき）
| 症状・コード | 対処 | 出典 |
|---|---|---|
| WebGLキャンバスの上に全画面 `mix-blend-mode` レイヤー（走査線など） | ブレンドをやめる／不要時は `display:none`。全画面が毎フレーム再ブレンドされる | [S7] |
| キャンバスの上のパネルに `backdrop-filter: blur()` | ぼかしを外し、背景の不透明度を上げる。動く背景の上では毎フレーム再ぼかし。Windows では DWM まで巻き込んで GPU 50〜60% の事例 | [S6][S8][S9] |
| `preserveDrawingBuffer: true` | `false` にする（コピーではなくスワップ）。スクショ・画素チェックは描画直後に同じ処理内で読む | [S4] |
| `devicePixelRatio` そのまま | `Math.min(devicePixelRatio, 1.5〜2)` で上限 | [S1 #80][S2][S3] |
| 同じ小物が大量 | `InstancedMesh`、静的なら `mergeGeometries` | [S1 #31 #34][S5] |
| 小物ごとに new Material | マテリアル共有。同じシェーダーはプログラムが再利用される | [S1 #33 #52] |
| 影 | 影を落とすライトは1つ、シャドウカメラの範囲は最小、サイズはデスクトップで1024〜2048、動かない場面は `shadow.autoUpdate=false` | [S1 #57 #58 #60 #61][S2] |
| ループ内で `new Vector3()` / `new Color('#hex')` | 使い回しの一時オブジェクトに置き換える | [S2] |
| 動かないメッシュ | `matrixAutoUpdate = false` + `updateMatrix()` 1回 | [S1 #34] |
| GPU選択 | `powerPreference: 'high-performance'` | [S1 #74] |
| ヒープ・`renderer.info.memory` が増え続ける | dispose / プール | [S1 FAQ] |
| CPUへの `readPixels` / `getError` | 本番ループで呼ばない（同期ストール） | [S3] |

## 004 で実際に見つかったこと
- ジオメトリは予算内だった: 64〜78 draw calls（うち36がインスタンス描画）、約28万三角形/フレーム（影パス込み）、プログラム10個、ヒープは横ばい（リークなし）、転送1.5MB。[S1 #30 の目安内]
- 重さの候補は、キャンバス上の **全画面 overlay ブレンドの走査線** と **HUDの backdrop-filter**、**preserveDrawingBuffer:true + MSAA**、DPR上限2。
  ここを外した（見た目はほぼ同じ: パネル不透明度0.82→0.86、走査線はブレンドなしで同じ不透明度）。
- headless で DPR=2 を再現すると 1フレーム 334〜358ms → 228〜250ms（swiftshader、相対値）。
- 別のバグ: GLB読込が XHR で、ブラウザが要求を中断すると promise が永遠に解決せず「download:robot」で止まっていた。`fetch`（中断で reject）＋リトライ＋並列読込に変更。

## 出典
- [S1] Utsubo, "100 Three.js Tips That Actually Improve Performance (2026)" https://www.utsubo.com/blog/threejs-best-practices-100-tips
- [S2] Discover three.js, "The Big List of three.js Tips and Tricks" https://discoverthreejs.com/tips-and-tricks/
- [S3] MDN, "WebGL best practices" https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices
- [S4] three.js manual "Tips — Taking a screenshot of the canvas" https://threejs.org/manual/#en/tips ／ StackOverflow (gman) https://stackoverflow.com/questions/27746091
- [S5] three.js manual "Optimize Lots of Objects" https://threejs.org/manual/#en/optimize-lots-of-objects
- [S6] Dimensa, "backdrop-filter killing your frame rate?" https://dimensa.dev/en/backdrop-filter-performance
- [S7] Fundamental, "The Empty Canvas That Costs Every Frame" https://fundamentalengine.com/writings/the-empty-canvas-that-costs-every-frame/
- [S8] BasedHardware/omi PR #8902 (Windows, backdrop-filter behind WebGL) https://github.com/BasedHardware/omi/pull/8902
- [S9] Unholy Labs, "Rendering Performance Budgets for Atmospheric Interfaces" https://unholylabs.com/en/blog/rendering-performance-atmospheric-interfaces
