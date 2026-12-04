# 終末地風フロンティア前哨（環境・HUD・キャラの合わせ方）

**スタイル:** 高級灰の工業ハードサーフェス × 明るいハイキー空 × セル調キャラ（PBR寄り環境 + NPRキャラ）
**使用ゲーム:** 005 ミルフィのバズさんぽ（v2、Talos-II 前哨基地）

関連: キャラの2階調・リム・輪郭の数値は [endfield-toon-look.md](endfield-toon-look.md)（004 で初出）。こちらは **屋外の前哨／工場ヤード** と **工業HUD**、そして既存の VRM（MToon）へ同じルックを載せるときの手順。

## 何か
『明日方舟：終末地 / Arknights: Endfield』の屋外工場は、くすんだオフホワイトの筐体、黒い台座、黄黒の警告帯、ライム色の稼働コア、半透明の青いパイプ、芝生と遠景の霧がかった岩、明るく柔らかい昼光でできている（Steam 公式スクショ、app 4732690）。キャラはセル、環境は PBR 寄りの硬質面、という混成（游戏葡萄「PBR+NPR 混合」）。UI は暗いパネル、1px の線、角括弧、等幅の数字、◆ マーカー、アクセント黄 #FFD429（ReEnd Components、hypergryph-design-md）。

## なぜAIっぽさを避けられるか
「工業SF」をネオンやブルームで作らず、出典のある色の規則と形の規則だけを使う。
- 色は高級灰（グレー階調）が地、黄は誘導・警告だけ（画面の5〜8%）、稼働表示にライムを少量（ZCOOL 四号谷地、Bilibili opus 1012354732615794692）
- 光は明るく、コントラストは低く、暗部を潰さない（GameRes 916280）
- 奥行きは薄いヘイズで出す（游戏葡萄）。グローは opacity 0.3 未満
- 踏める床と足場は黄黒帯で先に読ませる（桜井『当たりのある床や足場を強調』）

## 実装メモ（three.js、005）
1. **環境は MeshStandardMaterial、キャラは MToon。** 同じランプを世界にかけない。前哨の筐体は roughness 0.68 前後、metalness はごく小さく（0.08）。光るコアとレーザーだけ MeshBasic。
2. **パレットアトラス1枚に静的プロップを結合。** オフホワイトの箱＋暗い台座＋黄色い帯＋通気口・ラベル・警告三角・CMYK バー・番号をキャンバスで描き、1マテリアルにまとめる（ドローコールを増やすな）。
3. **コンクリートのパッドを世界座標で描く。** 2m 間隔の目地、薄い汚れ、外周の黄黒帯、破線の黄レーン、中継塔まわりの斜線キープアウト、アップリンク地点の角括弧と `UL-0x`。床の文字がゲーム座標と一致するように UV を世界 xz から取る。
4. **公式スクショのモチーフを反復する。** ライムコアの中継塔、パイロン同士を結ぶ細いライムのレーザー、シェブロンの入った半透明青パイプ、コンテナ、白サイロ。遠景は球法線の樹冠と薄い崖、空ドームに淡い惑星と積雲。
5. **明るいハイキー照明。** Hemisphere は冷たい空＋グレー緑のバウンス、太陽は側面やや前から1灯だけ影を落とす。Fog は地平色で遠景を溶かす（005 では near 26 / far 140）。
6. **HUD は画面の端だけ。** 中央はプレイに残す（PlayCraft Endfield HUD）。チャコールパネル、1px の半透明線、1か所だけ切った角（clip-path、大きな半径は使わない）、黄色い角括弧、大文字ラベル、`//` 接頭辞、◆ マーカー、数字は等幅、CMYK 細帯。アクセント黄は状態と誘導だけ。backdrop-filter / mix-blend は載せない（[threejs-performance.md](threejs-performance.md)）。
7. **既存 VRM へのセル寄せ（MToon）。** Milfy の元シェードはほぼ白（0.93）なので、そのままだとフラットに見える。`shadingToonyFactor` 0.96、`shadingShiftFactor` −0.08、シェード色を寒色の `(0.70, 0.76, 0.93)` に置き、リムは細く（power 7、strength 0.6）、輪郭は 1.6 倍で暗いプラム（純黒にしない）。顔用の SDF テクスチャが無いときは、顔だけ shift を大きく上げて法線影が斑に乗らないようにする（Merci 07「面部不能直接用法线光照」の代替）。
8. **収集物と敵も同じ言語で。** いいねは ◆（Endfield UI のマーカー）＋暗い反転ハル。炎上くんは炭のドローン＋赤橙の結晶（敵色 `#D9802C` / `#C64A3B`）。

## 落とし穴
- 顔に SDF が無いモデルへ普通の N·L を掛けると、頬に汚い影が付く。顔だけシフトを上げ、陰影は輪郭と髪に任せる。
- 黄色を床全面に塗ると誘導色が死ぬ。帯・角括弧・HUD の状態表示に限る。
- 環境まで MeshToon の3段ランプにすると、ハードサーフェスが「公園のぬり絵」に戻る。
- ブルームやネオンのグリッドを足すと終末地ではなくありがちな SF になる。
- タイトルカメラを引きすぎるとキャラのセルが見えず、背景の箱だけが目立つ。膝から上の三三面が読みやすい。

## 出典
- Steam 公式スクショ（Arknights: Endfield, app 4732690）https://store.steampowered.com/app/4732690/
- 游戏葡萄「终末地」美術分析（PBR+NPR、CMYK 細帯、CAD 座標線、薄いヘイズ）
- ZCOOL「为什么终末地的工业风这么好看」https://www.zcool.com.cn/article/ZMTY5Njk4NA==.html
- Bilibili「浅谈明日方舟：终末地的设计 vol.01 色彩运用」https://www.bilibili.com/opus/1012354732615794692
- GameRes 916280（柔和、暗部不死黒、マット、寒色グレー）
- ReEnd Components foundations https://reend-components.pages.dev/docs/foundations
- CheeseGhostfox/hypergryph-design-md（`//` 接頭辞、1px 十字、斜め警告）
- techartnomad 735（リム = smoothstep over 1−NoV、影と AO を掛ける）https://techartnomad.tistory.com/735
- Merci「从零复刻终末地卡通渲染」顔 SDF（第07回）https://blog.merci.wiki/2026/10/16/endfield-toon-07/
- ronaldburns.dev Endfield-style toon renderer（顔はセルフシャドウを無視、リムは SDF を借りる）
