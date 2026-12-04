# 明るくハイキーな学園都市トゥーン＋UI（Blue Archive 調の画風研究）

**スタイル:** 柔らかい2階調セルのキャラ × 白と水色の学園都市 × 明るい昼の UI
**使用ゲーム:** 006 ハロー・タクティクス
**注意:** 公式のロゴ・キャラ・UIアセット・商標は使わない。色・構図・文法だけを、下記の人間が書いた分解と公式スクショから再現する。

## 何か
『ブルーアーカイブ』の日中シーンは、白いパネルと薄い水色の帯、紺の文字、キー操作だけに使う明るい青、ハイキーで影の浅いセル塗りが一つの言葉になっている。戦闘はアイソメに近い俯瞰で、街並は自動販売機や点字ブロックなど日常の細かい小物 があり、ユニットは SD（ちび）寄り（Steam 公式スクショ app 3557620、GameUI Lab の考察）。

## なぜAIっぽさを避けられるか
色と線と影の決め方が、出典のある規則で決まっている。「なんとなくパステル＋ブルーム」を足す余地がない。
- キーカラーの青は **#128AFA だけ**、しかも主ボタンに限る（Curio design system）
- 本文は黒ではなく **紺**
- 影は灰や黒にせず、**同じ色相のまま浅く、ラベンダー寄り**の1トーン（eathealthy365、YouTube GpUP21wVf3U）
- 輪郭は純黒にせず、囲っている色を暗くした色（eathealthy365）
- 光のにじみはポストブルーム禁止（性能ルール）。ハローやカットインは加算スプライトと transform / opacity だけ
- タッチエフェクトは広がる輪＋中心円＋破片（公開 MIT 実装の構造を自前で書き直す）

## 実装メモ（three.js / CSS）

### キャラのセル（MToon）
1. **2階調:** `toony ≈ 0.9`、境は硬すぎず。ランプを使うプロップは3段でも、最暗帯を 188/255 程度に止め、ハイキーを崩さない（musoucrow: lit 範囲を 0.9–1 に lerp。bitsoulhosting / howto-cgpro の ColorRamp も段は浅く）。
2. **影色:** 暖ラベンダー。006 では `shadeColorFactor = (0.80, 0.73, 0.90)`。顔はさらに浅く `(0.95, 0.88, 0.92)`。
3. **顔の汚れ防止:** このモデルに顔用 SDF は無い。[VIDEO] Niconico sm47101007 が SDF を自作する理由そのものなので、代替として顔の `shadingShiftFactor` を 0.6 まで上げ、N·L の斑を出さない（005 と同じ stand-in、Merci 07 の「顔面は法線を直接使わない」と同じ判断）。
4. **リム:** 広く柔らかい暖白（`rimPower ≈ 3.5`、`rimLightingMix ≈ 0.6`）。eathealthy365 の「シルエットを光らせるハロー照明」。
5. **輪郭:** 反転ハル。色は `#4a3550`、幅はモデル初期値の約 1.25 倍。`outlineLightingMix` を残して真っ黒の輪郭帯にしない。
6. **SD 寄り:** 生の head ボーンを 1.18 倍（GameUI Lab: 戦闘は 3D SD）。
7. **光輪:** 頭上に細い二重リング＋加算の光ディスク。モチーフとして再帰的に使う（Curio、[VIDEO] Bilibili BV1qN41117PS）。公式の意匠は模写しない。

### 背景
- 空は頂点色のグラデ（`#5fb8ff → #a9dcff → #eef8ff`）と、白にくすんだ下面を持つ雲。
- 建物は白〜ごく薄い色、屋上に水色の帯、ファサードは窓のタイル（GameUI Lab / Steam スクショ）。
- 路面はテラコッタのレンガ＋スレートのアスファルト＋横断歩道（Steam 戦闘スクショ）。点字ブロック、自動販売機、プランター、パラソル、バス停、マンホールを置く。
- 半球光は空側を強く、地面バウンスはレンガのピンク。キーは1灯、影は潰さない。
- 遠くはフォグで地平の色へ溶かす。

### UI
- 白パネル `rgba(255,255,255,0.94)`、左端に細い水色バンド、わずかにスキュー（Curio「white panels with thin sky-blue frame bands」、Steam の戦闘枠）。
- 文字は紺 `#2A3A5C` / `#24314D`。数字と英字見出しは italic の Oxanium（OFL。live-to-design.com / bluearchive.tools: 公式アニメサイトが Oxanium を使っている、というメモ）。
- 本文まわりにノートの罫線（GameUI Lab）。
- 戦闘 HUD の文法（Steam スクショ7）: 左上に WAVE / あと○体、右上にタイマー、右下に Cost（10区切り＋数字）と EX カード（左上にコストバッジ）、AUTO トグル。
- キーボタンだけ `#128AFA`。タップは `#4CA7FF` の輪＋破片（ZM-Kimu の弧の色、CialloKing の構造。どちらも MIT、コードは書き直し）。
- `mix-blend-mode` と `backdrop-filter` は使わない。

## パレット
- 空: `#5FB8FF / #A9DCFF / #EEF8FF`
- パネル・街: `#FFFFFF / #F7F9FC`、帯 `#4CB4FF`、キー `#128AFA`、文字 `#2A3A5C`
- レンガ: `#D98E7F`、アスファルト `#646D80`
- 影（キャラ）: ラベンダー `(0.80, 0.73, 0.90)`
- 予兆: 通常 `#FF4F6A`、ドローン `#FFB020`、JUST窓は白点滅
- 自分の弾跡: `#4CA7FF`

## 落とし穴
- 影を灰色や `base*0.5` にすると、005 v1 と同じ「トゥーンに見えない」破綻になる。
- ブルームや紫シアンのグラデを足すと学園都市ではなく「ありがちなアニメ風」になる。
- 輪郭を純黒・一定太さにすると、ハイキーの街と喧嘩する。
- 公式のロゴ字形・モモトークのピンクをチャット以外に広げない（Curio: MomoTalk pink only for chat）。006 ではモモトーク自体を出さない。
- 戦闘カメラをキャラの真後ろに近づけると、公式スクショの「街を見下ろす」文法が消える。

## 出典
- [VIDEO] YouTube「블루아카 일러의 퀄리티가 좋은 이유는 뭘까? 예쁜 셀채색을 하는 방법」 https://www.youtube.com/watch?v=GpUP21wVf3U （セルは1トーン、影は明るく、グラデを混ぜない）
- [VIDEO] Niconico sm47101007 / YouTube https://youtu.be/_B9tUFTCACc 「【ブルアカ】ワカモのためにアニメ調トゥーンシェーダーとキャラカスタマイズをUE5で自作してみた」（自作トゥーン、SDF、光輪、アウトライン）
- [VIDEO] Bilibili BV1qN41117PS 「【碧蓝档案/蔚蓝档案】光环开机アニメ」（光輪の動きの参考）
- [VIDEO] Bilibili BV1HD42157m9（Blender 三渲二 NPR）、BV1RPpFzFEKA（UE5 セルのポスト）、BV1V34y1H7ps（セルロイド＋ Solidify/Freestyle。関連として「Blender三渲二全流程【飛鳥馬時】蔚蓝档案角色」）
- musoucrow「Demo的卡通渲染方案」 https://musoucrow.github.io/2020/05/10/lbbn_shading/ （smoothstep 拡散 0.5–0.7、rim の step、背面外拡輪郭）
- eathealthy365「A Look at Sana Sunomiya's Unique Art Style」 https://eathealthy365.com/defining-the-art-style-of-sana-sunomiya/ （パステル、色付き線、低コントラストの影、シルエットのグロー）
- Unity-Chan Toon Shader 2 マニュアル（DoubleShadeWithFeather） https://github.com/unity3d-jp/UnityChanToonShaderVer2_Project/blob/master/Manual/UTS2_Manual_ja.md
- howto-cgpro「トゥーンシェーダーをCG初心者でも簡単に作る」 https://howto-cgpro.com/cg-etc-toon/
- DevForge Unity「Toon Shading and Outlines in Unity URP」 https://devforgeunity.com/unity-toon-shader-outline-urp/
- Curio「Blue Archive design system」 https://designbycurio.com/blue-archive-kivotos-ui-2021
- GameUI Lab「ブルーアーカイブ デザイン考察」 https://uidesign.chodoiilife.com/blue-arc-things/
- bluearchive.tools フォントメモ https://bluearchive.tools/dev-memos/font-used-in-ba
- live-to-design.com のフォント記事（公式アニメサイトの Oxanium + Noto Sans JP）
- ZM-Kimu/Blue-Archive-Touch-Effect（MIT、弧 `#4CA7FF`）
- CialloKing/ba-click-fx（MIT、溶解する輪＋中心円＋破片）
- MagicSweepy/blue-archive-theme、dunward/blue-archive-hologram-shader（構造の参考。コードは未使用）
- Steam 公式スクリーンショット（app 3557620）。作業用コピーはリポジトリ外の `ai-games-lab-build/006/ref/`
