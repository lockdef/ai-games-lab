# ブリキの配達便 / TIN TOY DELIVERY

昭和30年代のリトグラフ印刷ブリキ玩具を題材にした、120秒の配達アクション。ゼンマイを巻き、走り出したブリキトラックを曲げ、玩具の町の届け先でぴったり止める。テーブルの端は落下地点。

## 遊びかた

- `SPACE長押し` ゼンマイを巻く / `離すと` 走る / `A・D`で曲がる / `止まった場所で` おとどけ / `M` 音
- 0..8回転の magnitude gauge。`ちょい`(1-2)、`ほどほど`(3-5)、`いっぱい`(6-8)。
- 8回転+0.35秒で `巻きすぎ！`。短く滑走し、3秒ロス。
- 届け先は1件だけactive、次の2件をHUDと小さな円で示す。円内停止で `おとどけ！`、中央で `ぴったり！`。
- テーブル落下で `落っこちた…`、3秒ロス、最後の停止点へ戻る。ゆっくり縁に着いたときは `ヒヤッ！` で止まり、落ちない。
- 点数は `100 + 巻き数×10`（ぴったり+60、7.5回転以上で離して届けると `ギリギリ巻き！` +80、続けて届けると1件ごとに+20、最大+100。落下・巻きすぎでリセット）。
- リザルトは `Enter` か `R` ですぐもう一度。
- 届け先の輪が画面外のときは、画面の縁に印刷タブの矢印と店名が出る（調査: `knowledge/design/offscreen-objective-markers.md`、framesprite / takasuki / bobthief / gametech.byte888）。2軒目の牛乳店は紛らわしいので `パン屋` に変えた。
- `?seed=7`、`?state=title|play|closeup|winding|deliver|fall|result`、`?q=high|low|auto`、`?record=30&bot=1`。

操作モデルの根拠は次節のcharge-release資料: https://teemo.dev/game-design/polar-series/systems/the-power-meter-and-the-moment-of-commitment/

## 設計根拠（人間の書いた手法）

| 決定 | 採用した方法・出典 |
|---|---|
| charge & release | 長押しで「これから何をするか」を見せ、releaseを明瞭にする: https://hayao.dev/docs/codex/mechanic-charge-attack |
| パワー計 | timing needleではなく magnitude meter、`power irreversible, steering reversible`: https://teemo.dev/game-design/polar-series/systems/the-power-meter-and-the-moment-of-commitment/ |
| 短い巻きの意味 | 全巻きが常に最適なら待ち時間になる。最終接近には`ちょい`が必要: https://mixel.games/atlas/charge-release |
| ばね距離 | top turnsが割り増しになる凸カーブ `0.18t+0.32t^1.7`。巻きすぎがrisk、距離がreward。 |
| ブリキ玩具の構造 | 0.3mm tinplate、印刷後にpress、folded tabs、celluloid windows、rubber tyres: https://sallyantiques.co.uk/antique-and-vintage-tinplate-toys-how-tinplate-toys-were-made-and-mechanisms/ , http://the-unmutual.blogspot.com/2012/10/japanese-tin-toy-vehicles-part-1.html |
| 印刷表現 | offset lithography、多色密着印刷。細い版ずれを許容: https://www.cj3b.info/Toys/JapanTinLitho.html |
| 町の構成 | 横浜ブリキ玩具博物館のジオラマを参照: https://retroism.jp/2022/10/07/vintage-12/ |
| 玩具写真の构图 | 前景・被写体・遠景の3層、浅い被写界深度: https://shotkit.com/toy-photography/ , https://toyphotographers.com/2021/11/02/using-depth-of-field-to-tell-different-stories/ |
| juice | イベント重要度に比例するhitstop/shake/紙片burst。物理coreには入れずrendererだけで減衰。 |

## 桜井政博の原則（ゲームフィール）

出典: [kociden/sakurai-skill](https://github.com/kociden/sakurai-skill)（`skills/sakurai/SKILL.md` と `references/`、commit 913dc46）。適用メモは `knowledge/design/sakurai-principles-applied.md`。

| 原則（出典） | 009 での適用 |
|---|---|
| リスクとリターンは近くに、釣り合った大きさで（gameplay.md 006） | 巻くほど遠くへ速く走るが、8回転を0.35秒超えると巻きすぎ。届けた点数は `巻き数×10` 増え、7.5回転以上で離すと `ギリギリ巻き！` +80。危ない帯にいちばん大きな報酬がある。 |
| どれぐらい良いことをした？（gameplay.md 236） | 短い巻きで近所に届けても点は低め、長い巻きで遠くを当てるほど高い。罰は落下・巻きすぎの3秒ロスと連続リセットで、取り返せる重さに留めた。 |
| ゴールを目の前に吊るす「あと○」（SKILL.md §3） | HUD のおとどけ数の下に `町の配達便まで あと○` / `名人まで あと○`。届けた瞬間の掛け声の下に `+点数` と `○れんぞく`。 |
| 大事なところはストップ（specs.md 003）／8つのヒットストップ仕様（specs.md 047） | おとどけ 0.06秒、ぴったり 0.09秒、ヒヤッ 0.06秒、ぶつかり 0.045秒、巻きすぎ 0.07秒、落下 0.08秒。どれも 0.15秒以下。 |
| ギュッとしてパッと解消（gameplay.md 009） | 巻いている間は止まった緊張、離した瞬間に巻き数に比例した短い止め（0.02+0.006×巻き数 秒）と縦の跳ねで「パッ」を見せる。 |
| 画面振動は大きさでパターンを変える（effects.md 103） | 小さい出来事（離す・おとどけ・ヒヤッ）は縦揺れだけ、大きい出来事（ぶつかり・巻きすぎ・落下）は全方向。最初に強く、すぐ収束。 |
| ガケぎわのふるまい（specs.md 102） | 速度 0.9 未満で縁を越えたら落とさずに縁で止める（`ヒヤッ！`）。勢いがあるときだけ落ちる。 |
| リトライは迅速に（gameplay.md 116）／画面遷移は素早く（specs.md 244） | 落下演出は0.65秒で操作が戻る。リザルトでは `Enter`/`R` で即再戦（タイトルを経由しない）。 |

`playtest.mjs` に崖際（遅いと落ちない）とリスク報酬（巻くほど点が増える、連続は落下でリセット）の検査を足した。

## 音

実録音風の生成音源を `.ogg` と `.m4a` で同梱する。Stable Audio / Audio Studio MCP で作られた音で、**Powered by Stability AI**。ライセンス: https://stability.ai/community-license-agreement

| cue | file | 使い方 |
|---|---|---|
| 巻きラチェット | `wind_tick_a/b/c` | seeded RNGで選択、同じvariantを連続させない、±4% rate jitter、8回転で1.00→1.08倍へ締まる |
| 巻き切れ | `wind_full` | 8回転到達 |
| 巻きすぎ | `overwind_slip` | 歯車が滑る |
| 解放 | `release` | 走り出し |
| 走行 | `run_loop` | running中だけloop。`setTargetAtTime` k=0.05で速度からgain/rateを追従、停止で無音 |
| 接触 | `bump` | 家・柵・動く玩具 |
| 配達/ぴったり | `deliver` / `perfect` | 1.2秒だけBGMを0.35倍にduck |
| 落下 | `fall` | 同じくduck |
| 時間切れ | `timeup` | 同じくduck |
| UI | `ui_select` | ボタン |
| BGM | `bgm` | 51.43秒、24 bars at 112 BPM。最初の入力後にtitleからloop、music busはSFXより約8dB低い |

実装は1 AudioContext、最初のジェスチャでresume、decodeは1回、master/headroom、各cue 45ms retrigger guard。record modeでは選択variantとrateを含むaudio logを残す。根拠: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices , https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setTargetAtTime , https://www.asoundeffect.com/game-audio-immersion/

## 技術

- `game-core.js`はDOM/three.jsなし、seeded deterministic。`step(state,input,dt)`、bot、replay、QA stateをnodeで検証。
- `litho.js`はcanvasに平インクで印刷板を描く。窓・文字・panel line・rivetは立体ではなくprint。metalness/roughnessのchannel mapも生成。
- `main.js`はGLTFLoader+MeshoptDecoder。asset fetchは3 retries。繰り返し柵・木はInstancedMesh。
- 印刷は別張りdecal planeではなく、`blender/build_toys.py`が書いたplanned UV islandへ直接mapする。glTFのV変換に合わせ、GLB用canvas textureは`flipY=false`。
- HIGHは`EffectComposer -> RenderPass -> BokehPass -> OutputPass`。focusは毎frameトラック距離へ追従、aperture 0.0018、maxblur 0.018。LOWはpostをskipしてbudgetを守る。three.js r170 example pattern: https://github.com/mrdoob/three.js/blob/master/examples/webgl_postprocessing_dof.html
- `?record=<fps>&bot=1`は通常rAFを止め、`window.__rec {begin,start,step,audioLog}`が固定dtで進める。

## フォント

| role | font | 理由 |
|---|---|---|
| title/logo/big moment/ブリキ便 | Potta One | 昭和の駄菓子箱・玩具箱らしい太いかな |
| 日本語heading/body/shop sign | Shippori Antique B1 | かなの筆意+漢字のレトロな包装感 |
| HUD numbers/time/score | Alfa Slab One | 1950年代輸出玩具箱のslab numeral風 |

最終copy後に`fonts/subset-text.txt`からsubset済み。OFL本文は`fonts/OFL-*.txt`。出所: https://goodfreefonts.com/11577/ , https://font-zukan.com/retro/ , https://fonts.google.com/specimen/Alfa+Slab+One

## パレット

`TIN_RED #b8322a`、`MUSTARD #d9a520`、`DEEP_GREEN #2f5d46`、`CREAM #efe4c8`、`NAVY #23324f`、`TIN_SILVER #c9c6bd`、`TABLE_WOOD #8a5a35`、print line `#1e1a17`とそのtint/shadeだけ。実車の赤/クリーム二色、緑の貨物箱、銀縁の配色参照: http://the-unmutual.blogspot.com/2012/10/japanese-tin-toy-vehicles-part-1.html , https://www.cj3b.info/Toys/JapanTinLitho.html

## コピー before→after

| before（避けたもの） | after | 理由 |
|---|---|---|
| ゼンマイを巻こう！ | SPACE長押し ゼンマイを巻く | 入力cue以外の「〜しよう」を避ける |
| 配送しました | おとどけ！ | 一拍で読める玩具らしい呼称 |
| パーフェクト！ | ぴったり！ | 日本語ゲームらしい一語 |
| オーバーチャージ | 巻きすぎ！ | 仕組みが分かる名詞 |
| 落下しました | 落っこちた… | 玩具が転がる軽さ |
| 残り時間 | のこり | HUDは体言止め |
| 配達数 | おとどけ / おとどけ数 | 概念を一語に揃える |

短い命令形とcommitmentの明示はcharge-release設計に合わせる: https://teemo.dev/game-design/polar-series/systems/the-power-meter-and-the-moment-of-commitment/ , https://hayao.dev/docs/codex/mechanic-charge-attack

## 見た目チェック

参照は実物の日本製ブリキ車両とtoy photographyの浅深度。トラックは赤lower/クリームupper、印刷pinstripe、NAVY windscreen/side window、capの運転者、chrome grille/headlamp rim、door line/handle、maker markを持つ。貨物箱はPotta Oneの「ブリキ便」、木スラット、parcel stack window。家はclapboard/brick courses、curtain、人または猫、Shippori Antique B1の「八百屋/文具店/牛乳店」、door、roof tile rowsを印刷する。

| before | after |
|---|---|
| matte plasticに見える均質材質 | inkはmetalness 0.45/roughness 0.38、bare tinは1.0/0.28、clearcoat 1.0/clearcoatRoughness 0.06、`environmentIntensity=1.18` |
| cab/cargo/shopが別planeのsticker | GLB meshのplanned UV atlasへ直接印刷 |
| cab文字が「記達」 | 左右ともmirrorしない「配達」 |
| 黄色blob house | 木壁・brick・窓・住人・shop sign・瓦rowのlitho |
| beige void | shoji/plasterの2面wall、window-light patch、低いchest silhouette |
| paper cup | deep green glazeの湯のみ、cream inner rim、wooden coaster |

証拠 screenshot: [title](qa/title.jpg), [play](qa/play.jpg), [closeup](qa/closeup.jpg), [result](qa/result.jpg)。closeupの全画面sampleでは bright pixel ratio 0.235、max luminance 252.7で、cab edge/rolled edge/ key に強いspecular streakがある。photography source: https://shotkit.com/toy-photography/ , https://toyphotographers.com/2021/11/02/using-depth-of-field-to-tell-different-stories/

| 項目 | yes/no | 証拠 |
|---|---|---|
| 前景要素が shot を縁取る | yes | play: 右下の湯のみ、左下の鉛筆 |
| 3つのdepth layer | yes | 前景道具・玩具町・shoji/plaster room |
| 玩具表面にlitho detail | yes | truck/house/treeにUV印刷板 |
| pressed edgeのspecular highlight | yes | closeup: cab edge、cargo rolled edge、key |
| contact shadow | yes | truck/houses/trees下のshadow map |
| 木目と落下するtable edge | yes | play左下・奥の木口と厚み |
| 焦点と空き領域のdressing | yes | truckにfocus、部屋と湯のみはHIGHでbokeh blur |

## Blender 自動モデリングとQAゲート

使用手順はblender-skillsのAGENTS.md通り、headless Blenderでmodeling/custom UV/QA/exportを実行した。今回はsmart-pack UVを使わず、`blender/build_toys.py`末尾でfront/side/back/roofのrectが分かるplanned litho atlasを直接書いた。Blender UV manual: https://docs.blender.org/manual/en/latest/modeling/meshes/uv/ , glTF export manual: https://docs.blender.org/manual/en/latest/addons_import_export/scene_gltf2.html

```sh
BAS_SKIP_GPU=1 python3 .../blender-core/scripts/run_in_blender.py blender/build_toys.py -- --out blender/toys.blend
BAS_SKIP_GPU=1 python3 .../run_in_blender.py --blend blender/toys.blend .../blender-asset-qa/scripts/qa_check.py -- --objects <asset objects> --profile game
BAS_SKIP_GPU=1 python3 .../run_in_blender.py --blend blender/toys.blend .../blender-export-pipelines/scripts/export_asset.py -- --preset web --collection TOYS_Root --out models/toys.glb
```

結果: 全10 asset QA JSON `pass:true`。wheel/tabs/trimのUV overlap warningは、印刷版を共有するmirrored/stacked部品で bake しないため意図的にaccepted。House C parapetのflat hard-surface n-gonとhouse tabのback-to-back warningも実物のtab-and-slot構造の表現としてaccepted。`models/toys.glb`: 421.8KB、65 nodes/meshes、15 materials、19044 tris、EXT_meshopt_compression。review PNGは7枚、480px、各200KB以下。

r7（Opus r4/r5で「Blenderが要る」とされた2点）: めんどりを卵形の楕円体から作り直した。参考は1950年代の日本製ゼンマイめんどり（Haji、Yonezawa の pecking hen。赤いとさか、黄色い尾羽、リトの羽、オレンジの足、横のゼンマイ鍵: https://grailhuntr.com/jewelry-watches/toy-chicken-pecking-windup-tin-haji-2-in , https://www.ebay.com/itm/820394876318 ）。背中が尾へ反り上がる胴、首、5枚のプレス尾羽、とさかと肉垂れ、羽の板、足板。`blender/qa/review_hen.png`。タイヤは40分割、リム32、ハブ20、ヘッドランプ32分割に上げ、ランプの後ろにブリキの縁（SM_Truck_LampRim）を足して輪郭の段を消した。

## 品質・制限

- LOW budget: draw calls <120、triangles <300k。最新harness: LOW 111/34250。HIGHはBokeh有りで 188/52270 を記録（色+depth+postの合算、HIGH callsは報告値でbudget外）。
- DPR cap HIGH 2 / LOW 1.25、shadow map 2048/1024。AUTOは90帧平均が18.5msを超えるとLOWへ落ちる。
- HIGHだけBokehPass。LOWではpost chainをskipし、同じ壁・部屋構図をsharpに描く。three.js pass pattern: https://github.com/mrdoob/three.js/blob/master/examples/webgl_postprocessing_dof.html
- banned style grepは`check.sh`で実行し、hitがあれば失敗。
- Chromeでのmedia decode仕様は https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData を参照。

## 検証

```sh
./check.sh
```

1. 全JS `node --check`
2. `node playtest.mjs`（competent/novice bot、overwind/fall/replay assertions）
3. banned-style grep
4. Blender QA JSON pass
5. raw CDP harness: 7 states × desktop/mobile JPEG、layout scan、input test、120-frame perf、record/audio log、全28音声fileのfetch+decodeAudioData、verdict表を`qa/handoff.md`へ出力

CDP reference: https://chromedevtools.github.io/devtools-protocol/ 。ライセンスは`LICENSES.md`。
