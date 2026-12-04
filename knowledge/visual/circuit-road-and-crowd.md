# サーキットの路面とスタンドの観客（安く、それっぽく）

使用: 007 ミルフィ・スカイカービング v4。指摘は「路面が一般道（黄色の破線）」「観客が箱に見える」。

## 路面 — 調べたこと
- 常設サーキットはコースの両側を連続した白線（滑り止め塗料、幅10cm以上）で縁取る。センターラインはない。
  — FIA 国際競技規則付則O 7.6 https://www.fia.com/system/files/documents/appendix_o_2025_published_23122025_0.pdf
- 白線10cm、スタートライン・フィニッシュラインは幅10cmの白線、グリッド位置は路面に描く。
  — FIM サーキット基準 4.11 https://www.fim-moto.com/fileadmin/user_upload/Documents/2024/Circuits_Standards_2024-_Update_19_August.pdf
- F1 のグリッドボックスは幅2.7m、白い枠＋前端の線。
  — https://www.motorsport.com/f1/news/fia-widens-f1-grid-boxes-after-ocon-and-alonso-penalty-controversies-/10450075/
- ゲームのトラック制作では、グリッドやスタートラインの塗装は路面のすぐ上に置く DECAL メッシュ、タイヤ痕・ラバーが乗った走行ライン（groove）は別のオーバーレイ。走行ラインはゴムが乗って暗くなる。
  — PiBoSo Track Creation Guide https://docs.piboso.com/wiki/index.php/Track_Creation_Guide ／ Assetto Corsa Mods「skid marks material」「Build your first track」 https://assettocorsamods.net/threads/skid-marks-material.131/

## 路面 — 007 での描き方（Opus の仕様 → Krita＋kritapilot）
仕様は Opus（Claude Code、effort max）が v3 のスクショと参照（Trackmania、Team Sonic Racing、Sonic Racing CrossWorlds）を見比べて決めた。スクリプトは `ai-games-lab-build/007-tex/clean_asphalt.py` → `paint_v4b_track.py` → `maps_v4b.py`。
- 座標: 路面テクスチャは横 u=0..1 が 14.6m（d=+7.3〜−7.3）、縦も 14.6m で繰り返す。1024px で 70.1px/m、`x = (7.30 − d) × 70.137`。
- 黄色・センターライン・破線は全部なし。日本の公道では白の破線も黄色の実線もセンターラインなので、どんな中央線でも「公道」に見える。
- 縁は「白線＋インクの路肩帯」。白線はペーパー `#f4f1ea`、幅20cm（14px、x 95〜108 / 915〜928）。規定の最小10cmの2倍で、20m先でも約7px。これより太いと車線に見える。白線の外側の端が縁石の内側の端（d 5.95）にそろう。白線の外はインク `#1d2436` を60%で塗った帯（平均 `#343946`）。1px の穴を約6%と小さな欠けを2〜3個入れる。
- アスファルト: ひびと補修跡は全部消した（公道の記号）。暗い画素が周囲より大きく暗いところをマスクにして、横にずらした場所からクローン（numpy）。グレーディングは平均 `#56595d`、5〜95% が `#45484c`〜`#696c70`、ほぼ無彩色でBを少し上げる。
- 中央帯（グルーブ）: 乗算 `#ececec`（−7%）。まっすぐな境目は高速で「車線の線」に見えたので（v4 の w44 で確認）、芯を狭くして外側は硬いブラシの塊（6〜14px）を密度 85→50→20% で散らした。なめらかなグラデにはしない。ラフネスと法線も同じマスクで変える。
- タイヤ痕は1タイルに5本だけ（長い3本＋短い2本、不透明度25〜30%）。端は段階的に細くする。トレッド幅（1.4〜1.7m）で2本並べない（わだちに見えるため）。
- ORM: ラフネスはアスファルト219、中央帯199、白線140、路肩帯184、メタルは全面0。法線は白線60%、路肩帯35%、中央帯25%だけ平らに寄せる。
- スタートライン（30cm）とグリッド枠（F1形、幅2.7m、線20cm、3列×3段）は DECAL メッシュ1つ（`trackside.js` `buildStartDecals`、2cm 浮かせて polygonOffset）。塗装の約8%をアルファテストで抜いて擦れを出す。

## 観客 — 007 での描き方（Opus 実装 `crowd.js`）
- 1人1枚の板で、縦軸だけ回してカメラを向く（rF2 の「段ボールの人」、Beacco のインポスター）。描画は1回（InstancedBufferGeometry＋onBeforeCompile）。
- アトラスは canvas に手続きで描く（8体型×3コマ：待機・応援A・応援B、写真なし）。R=服、G=肌、B=髪・帽子・旗の領域マスクで、色はインスタンスごとの離散色で塗る。輪郭は3pxのインク。
- 服の色はパレット（オレンジ、ペーパー、インク、ゴールド、ティア色）から選ぶ。スタンドの区画ごとに多めの色を決めて「色のかたまり」にする。肌と髪は固有色。
- 動き: 既存の `uCheer` で腕を上げる人が約12%→65%、A/Bのコマ切り替え、座ったまま跳ねる。位相は人ごとにばらばら。
- コスト: LOW の描画は75→76回、三角形は1人2枚で v3 の箱より約1万（LOW）〜4.3万（HIGH）減った。増えるのはフィルレートなので、LOW は密度55%にした。

## 観客 — 調べたこと
- rFactor 2: スタンドの観客は「段ボールの人」＝要素ごとにカメラを向くビルボード、少し動かし、ランダムに埋めると満席に見える。
  — https://www.studio-397.com/wp-content/uploads/2016/12/rF2_Track_Technologyv3.pdf
- GPU Gems 3 2章: インスタンシング＋インスタンスごとのパラメータ、部位メッシュの差し替えでバリエーション、LOD。
  — https://developer.nvidia.com/gpugems/gpugems3/part-i-geometry/chapter-2-animated-crowd-rendering
- 群衆描画のサーベイ: 遠くはインポスター（1人1枚の四角）、近くはインスタンスのポリゴン。
  — Beacco et al. 2016 https://onlinelibrary.wiley.com/doi/10.1111/cgf.12774
- Forza Motorsport（2023）は観客を2Dビルボードから3Dモデルにしたが、密度は下がった。
  — Digital Foundry https://www.digitalfoundry.net/articles/digitalfoundry-2023-forza-motorsport-tech-review-a-pleasing-visual-upgrade-for-series-veterans
- 1つの InstancedMesh にインスタンスごとの色と位相、動きは頂点シェーダ。全員同じ位相だと一目で偽物に見える。
  — https://vidar.games/posts/animated-crowd-instancing/ ／ https://threejsdemos.com/demos/webgl-techniques/custom-attributes
