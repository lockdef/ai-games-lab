# blender-skills（EL4CTEO）でゲーム用プロップを自作し、asset-qa ゲートを通してから web GLB にする

使用: 009 ブリキの配達便（2026-12-06）。技術記事 vol.4（articles/2026-12-06-blender-agent-skills/）の実践。004 の [Blender→glTF 工業ハードサーフェス](blender-gltf-hardsurface.md) は人が書いたスクリプト1本だったが、今回はエージェント（Devin）がスキル集の手順でモデリング→UV→QA→書き出しまで回した。

## 1. 何を使ったか
- スキル集: https://github.com/EL4CTEO/blender-skills （MIT, Blender 5.2 LTS+ / 5.3 で検証）。ルールは AGENTS.md: 入口は必ず `blender-core`、スクリプトは読まずに実行（JSON 1行で結果）、references は SKILL.md が指したときだけ、形を作ったら必ず `blender-asset-qa` で締める — https://github.com/EL4CTEO/blender-skills/blob/main/AGENTS.md
- 実行はヘッドレス: `python skills/blender-core/scripts/run_in_blender.py <script.py> -- <args>`。GPU のない Linux 箱でも `BAS_SKIP_GPU=1` で動いた（Blender 5.3.0）。

## 2. 手順（009 の実コマンド）
```sh
BAS_SKIP_GPU=1 python3 $S/blender-core/scripts/run_in_blender.py blender/build_toys.py -- --out blender/toys.blend
BAS_SKIP_GPU=1 python3 $S/blender-core/scripts/run_in_blender.py --blend blender/toys.blend $S/blender-retopology-uv/scripts/uv_pack.py -- --method smart --angle 66 --res 1024 --margin-px 4 --save blender/toys.blend
BAS_SKIP_GPU=1 python3 $S/blender-core/scripts/run_in_blender.py --blend blender/toys.blend $S/blender-asset-qa/scripts/qa_check.py -- --objects <1アセット分> --profile game
BAS_SKIP_GPU=1 python3 $S/blender-core/scripts/run_in_blender.py --blend blender/toys.blend $S/blender-asset-qa/scripts/review_shots.py -- --objects ... --mode random   # 次に --mode wire
BAS_SKIP_GPU=1 python3 $S/blender-core/scripts/run_in_blender.py --blend blender/toys.blend $S/blender-export-pipelines/scripts/export_asset.py -- --preset web --objects ... --out models/toys.glb
```
- `--preset web` は GLB＋meshopt＋WebP。three.js 側は `GLTFLoader.setMeshoptDecoder(MeshoptDecoder)` が必要（shared/vendor/addons/libs/meshopt_decoder.module.js）。

## 3. QA ゲートが実際に捕まえたもの（初回 → 修正後すべて pass:true）
| アセット | 初回の errors | 直し方（asset-qa の表どおり） |
|---|---|---|
| トラック | 裏返り（キャブ・鍵）、ロールエッジの z-fighting 65組 など 8件 | 法線を外向きに再計算、重なった縁を 2〜5mm ずらす／統合 |
| 家C | パラペットの z-fighting（40組、屋根と4組） | 隠れ面を削除・オフセット |
| 看板 | 柱と台座の z-fighting 13組 | 台座側をずらす |
| ニワトリ | 鍵の羽が浮いている（floating） | 本体に接触させる |
- 最終: 9アセット pass、合計 14,148 tris、GLB 350KB、58 メッシュ／15 マテリアル。受け入れた警告は「ツメを板の裏へ折り込んだ back-to-back」と「平面の n-gon」で、どちらも実物のブリキの作り（ツメとスロット）を写した意図形状。
- 数字のあと必ず `review_shots.py` の色分け／ワイヤー画像を目で見る（比率・シルエットは QA では分からない、記事 ⑨ と asset-qa SKILL.md）。

## 4. 落とし穴
- 「印刷で描く」画風では UV がそのまま見た目を決める。smart UV 任せだと、テクスチャ側がどこに何を描けばよいか分からず、エージェントは板ポリのデカールを上に貼って逃げた（009 一回目）。印刷前提なら Blender スクリプトで面グループごとの UV アトラス（矩形）を決め、テクスチャ生成側に同じ矩形を渡す。
- review 画像は既定で 1MB 超になる。リポジトリに置くなら 640px に縮める。

## Sources
- EL4CTEO/blender-skills README / AGENTS.md / blender-asset-qa SKILL.md — https://github.com/EL4CTEO/blender-skills
- スキルあり／なし比較 — https://el4cteo.github.io/blender-skills/comparison/
- 技術記事 vol.4（本リポジトリ articles/2026-12-06-blender-agent-skills/）
