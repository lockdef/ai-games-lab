# 終末地風トゥーン（Arknights: Endfield ルック）

**スタイル:** 工業SF × アニメ調トゥーン（PBRとNPRの混成）
**使用ゲーム:** 004 DEPOT RESTORE（搬送ライン復旧）、005 バズさんぽ v2（キャラの MToon 寄せ。環境・HUD は [endfield-frontier-outpost.md](endfield-frontier-outpost.md)）

## 何か
『明日方舟：終末地 / Arknights: Endfield』は、キャラクターを NPR（ランプによる2階調＋輪郭線＋リム）で、環境と衣装は PBR 寄りの写実をベースに描く混成ルック（r/blender の分析、機核 GCORES のインタビュー、知乎の解析）。純粋なセル画ではない。
世界観は粗野主義の工場、むき出しの配管、コンテナ、モジュールの反復でできている。色は **高級灰（グレー階調）＋黄色 #FFD429** で、黄色は警告色であり、プレイヤーの誘導色でもある（ZCOOL 四号谷地の解析）。

## なぜAIっぽさを避けられるか
光と色の決め方が、出典のある具体的な数値と規則で決まっている。「なんとなくネオン」を入れる余地がない。
- 2階調の境目: Map Range 0.085〜0.115（Armin5D の Blender 5.3 トゥーン手順）
- 影の色: 黒にせず、同じ色相のまま暗くして青に寄せる
- 強い色: 黄色は「触れる／危険」の合図にだけ使う
- 敵: オレンジ／赤に分ける
- UI: 角を切った暗いパネルと ◆ マーカー（ReEnd のデザイントークン）

## 実装メモ（three.js）
1. **2階調の拡散光:** `smoothstep(0.085, 0.115, NdotL * shadow)`。キャストシャドウを掛けてから段にすると、落ち影と明暗の境目が1つのきれいな形になる。
2. **影の色:** `mix(base*0.5, base*vec3(0.62,0.70,0.92), 0.6)`。暖かいキー光に対して、影は寒色に寄せる（画家の規則、Armin5D）。
3. **スペキュラ:** 素材IDで分ける。金属は鋭く小さい点、塗装は弱く広い。どちらも硬い段にして、受光部だけに出す。
4. **リム:** `smoothstep(0.80, 0.86, 1-N·V) * max(0, N·rimDir)`。背面から当てる1灯だけ（Blender では Light Attribute `tune_rim` で、そのランプにだけゲートした）。Merci 第11回の `edge = 1 − saturate(dot(N,V))` と同じ考え方。
5. **輪郭線:** 反転ハル（inverted hull）。スムース法線方向に約0.012m押し出し、太さはカメラ距離で補正する。色は真っ黒にせず、ベース色を暗くして彩度を上げる（Merci 第10回）。
6. **ライト3灯:** 暖色のキー（カメラのヨーに追従して正面を明るく保つ）、上からの寒色フィル、背面のリム。
7. **接地AO:** Blender で頂点カラーRにベイクし、地面の平面も遮蔽物として含める。最終色に `mix(0.35,1,ao)` を掛ける。足元を強く暗くするのは note.com の指摘による。
8. **グレード:** 彩度を少し下げ（0.88）、コントラストを上げ、影を寒色に。曇天の青灰で始め、ラインを復旧するたびに晴れていく。終末地の「雨→晴れ」で段階をフィードバックする演出の引用。

## パレット
- グレー: `#E4E4DF / #C6C7C3 / #9A9C9C / #6B6F72 / #43474C / #2A2D32 / #151619`
- アクセント: `#FFD429`（警告・誘導・インタラクト）
- 敵: `#D9802C`, `#C64A3B`
- 画面: `#1E2A31` に黄色の罫線

## 落とし穴
- 黄色を広く使いすぎると誘導色として機能しなくなる。目安は画面の5〜8%。
- ブルームやネオンを足すと終末地ではなく「ありがちなSF」になる。グローは opacity 0.3 未満。
- 輪郭線を純黒・一定太さにすると、遠景がうるさくなる。背景のクレーンは細くするか無しにする。
- 顔の SDF、髪の天使の輪、前髪の半透明はキャラクター用なので、ロボットやプロップには不要。

## 出典
- 動画: Armin5D「Toon Shading in Blender 5.3, Step by Step」 https://www.youtube.com/watch?v=0hE2wN2FyS4
- 動画: 「7+ INSANE Details on Arknights Endfield」 https://www.youtube.com/watch?v=OnvpcIwYXhA
- 動画: KKS CharaStudio「Arknights: Endfield Character Rendering — Restored in One Click」 https://www.youtube.com/watch?v=K5HFi11HgLI
- Merci「从零复刻终末地卡通渲染」 https://blog.merci.wiki/2026/10/16/endfield-toon-00/ （第04回 漫反射 /endfield-toon-04/、第10回 描边 /endfield-toon-10/、第11回 边缘光 /endfield-toon-11/）
- 射当ユウキ「liltoon で終末地風」 https://note.com/yuki_i_0402/n/n1a2e2a0af38c
- techartnomad 翻訳 https://techartnomad.tistory.com/735
- 知乎「终末地角色渲染分析 通用材质」 https://zhuanlan.zhihu.com/p/2078293763848512863
- Bilibili「终末地节点讲解·从入门到入土」(新杨XIYAG) https://www.bilibili.com/video/BV1Ra2cBVELS/
- Bilibili「【blender风格化】明日方舟:终末地」 https://www.bilibili.com/video/BV1stn2zVEyy/
- Bilibili「浅谈明日方舟：终末地的设计 vol.01 色彩运用」 https://www.bilibili.com/opus/1012354732615794692
- ZCOOL「为什么终末地的工业风这么好看」 https://www.zcool.com.cn/article/ZMTY5Njk4NA==.html
- 機核 GCORES https://www.gcores.com/articles/207170
- Apple Developer「“明日方舟：终末地”的崛起」 https://developer.apple.com/cn/news/?id=cpt08xv8
- ReEnd Components（UIトークン） https://reend-components.pages.dev/docs/foundations
- Endfield-Toon-Addon https://github.com/kkskaguya/Endfield-Toon-Addon
- Gacha Setup https://gacha-setup.pages.dev/ake/setup-character/
