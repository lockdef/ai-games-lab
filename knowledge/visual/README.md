# ビジュアル手法ナレッジ（knowledge/visual）

「AIが考えたAIスロップ脱却は結局AIっぽくなる」ので、見た目の判断は **ネットで調べた実在の手法** に基づけるための蓄積場所です。
新しいゲームを作るたびに、調べた手法を1ファイル1手法で追加し、下の表を更新します。ルールと手応えの手順書は [../design/](../design/README.md)。
Grok Bot の Page「ビジュアル手法ナレッジ」にも同じ内容を載せています（canvas id は ai-games-lab-build/knowledge_canvas.txt）。

| 手法 | スタイル | 使用ゲーム | 主な出典 |
|---|---|---|---|
| [低解像度ピクセル3D＋カメラスナップ](pixelated-3d.md) | 3Dドット絵（t3ssel8r系） | 002 Lantern Drift | davidhol.land, three.js pixelation例 |
| [深度・法線エッジの1px輪郭](edge-outline-depth-normal.md) | ドット絵3D / トゥーン | 002 Lantern Drift | davidhol.land, Maxime Heckel, Codrops |
| [量子化トゥーン＋色相シフトランプ](toon-ramp-palette.md) | セル調 / 限定パレット | 002 Lantern Drift, 004 | byte888 URP本, Pixor, Lospec |
| [ディザリング](dithering.md) | Obra Dinn 1bit / 限定色 | 002（遷移帯のみ） | Lucas Pope devlog, runevision |
| [リソグラフ印刷風](risograph-halftone.md) | リソグラフ/zine | 001 Ink Dodge | devanshu.in, helios risograph |
| [LUTカラーグレーディング](color-grading-lut.md) | 汎用 | 未使用 | three.js LUTPass |
| [反転ハル輪郭](inverted-hull-outline.md) | セル調（高解像度） | 004 DEPOT RESTORE、008（墨線） | MasterAllArts, three.js toon例 |
| [切り絵シャドーボックス](papercut-shadowbox.md) | 切り絵・紙の積層（three.js） | 003 Kirie Breaker | pdoom.video paper-lantern, ittybitty papercut |
| [ジュース（ゲームフィール）](juice-game-feel.md) | 汎用（画風に翻訳） | 003 Kirie Breaker | yayapipi/unity-juice-skills, Eiserloh GDC2016 |
| [終末地風トゥーン](endfield-toon-look.md) | 工業SF×アニメトゥーン（PBR/NPR混成） | 004 DEPOT RESTORE、005 バズさんぽ（v2 キャラ） | Armin5D Blender5.3, Merci blog, note.com, ZCOOL, Bilibili |
| [Blender→glTF 工業ハードサーフェス](blender-gltf-hardsurface.md) | ローポリ工業プロップ（パレット＋頂点チャンネル） | 004 DEPOT RESTORE | Darren McNerney, Aaron Van de Weijenberg, Grant Abbitt |
| [three.js パフォーマンス改善手順](threejs-performance.md) | 汎用（見た目を変えずに軽くする） | 004 DEPOT RESTORE、008（画質ティア・予算をハーネスで計測） | Utsubo 100 tips, Discover three.js, MDN, three.js manual, Dimensa |
| [VRMアバター（three-vrm）軽量化と運用](vrm-avatar-threejs.md) | 汎用（VRM人型キャラを載せる） | Milfy 人型アセット | three-vrm docs, Zenn halby24, SceneOpt, glTF Transform, Quaternius CC0 |
| [セル調キャラ×やわらかい背景](anime-cel-character-painted-world.md) | アニメVRM＋輪郭なしの低彩度背景・青い影・球面法線の樹冠 | 005 バズさんぽ（v1 公園） | Painting Pro Guide, Visual Sandbox, CLIP STUDIO TIPS, Inasa Fujio, ghibli-threejs |
| [終末地風フロンティア前哨](endfield-frontier-outpost.md) | 高級灰の工業ヤード＋ハイキー空＋セル調VRM＋工業HUD | 005 バズさんぽ（v2） | Steam 4732690, ZCOOL, 游戏葡萄, ReEnd, Merci 07, techartnomad 735 |
| [明るくハイキーな学園都市トゥーン＋UI](blue-archive-style-toon-ui.md) | 柔らかい2階調セル×白と水色の街×明るい昼UI（非公式の画風研究） | 006 ハロー・タクティクス | Steam 3557620, Curio, GameUI Lab, YouTube GpUP21wVf3U, Niconico sm47101007, Bilibili BV1qN41117PS, musoucrow, eathealthy365 |
| [ハイフィデリティな three.js（PBR×HDRI×ポスト×トゥーンキャラ）](high-fidelity-threejs-pbr.md) | PBR の世界にアニメキャラ（原神型）、AgX とトゥーンの両立、画質ティア | 007 ミルフィ・スカイカービング | three.js docs, pmndrs/postprocessing, N8AO, Three.js Journey, Khronos KTX, Don McCurdy, GDC 2021 原神 / Ghost of Tsushima |
| [kritapilot で PBR テクスチャ](kritapilot-texture-workflow.md) | Krita をスクリプト操作して CC0 スキャンを加工→KTX2 | 007 ミルフィ・スカイカービング | kritapilot, Krita API, KTX-Software, Poly Haven |
| [AIっぽいフォント・日本語・虹グラデを抜く](de-ai-typography-and-copy.md) | 役割別の書体（ロゴ/数字/見出し/本文）、実在ゲームの日本語、段切替の火花色 | 007 ミルフィ・スカイカービング（v2）、008 藍摺り夕釣り（Yuji Syuku／しっぽり明朝B1／Zen Antique） | G-JOB, CEDEC2022 CyberConnect2, Nintendo JP, game8, logoredraws |
| [レースの沿道・ランドマーク・スピード表現](racing-trackside-and-speed.md) | 実在レースの公式スクショと同じ場面で見比べ、沿道の帯・コーナー予告・スタンド・ランドマーク・風の筋を足す | 007 ミルフィ・スカイカービング（v3） | Forza GDC, gamedesign.gg, PCG-TS, WRC level design, Vector Unit |
| [サーキットの路面と観客](circuit-road-and-crowd.md) | 公道に見える黄色を消して白線＋インクの路肩、ひびのない暗いアスファルト、グリッドはデカール、観客はカメラを向く切り抜き人形（1回の描画） | 007 ミルフィ・スカイカービング（v4） | FIA 付則O, FIM サーキット基準, PiBoSo, Assetto Corsa Mods, rFactor 2, GPU Gems 3, Beacco 2016, Digital Foundry |
| [藍摺絵風の木版画（three.js）](aizuri-e-woodblock-print.md) | ベロ藍の浮世絵: 一文字ぼかしの空、画面空間ぼかし（MDPI）、反転ハルの墨線、和紙・木目・見当ずれ、狭い画角、松の前景フレーミング、魚拓 | 008 藍摺り夕釣り | British Museum, 太田記念美術館, woodblock.com, JAANUS, MDPI Sci 2020, Alembic, RISD, Worcester Art Museum, Artchive |
| [昭和のブリキ玩具（印刷ブリキ）](showa-tin-toy-litho.md) | 平刷りリソの canvas シート＋地金 metalnessMap＋クリアコート、RoomEnvironment IBL、トイフォトの3層構図、Blender 自作モデル | 009 ブリキの配達便 | 大阪ブリキ玩具資料室, Sally Antiques, CJ3B, Te Manawa, 昭和のおもちゃミュージアム, three.js car example |
| [blender-skills でプロップ自作＋asset-qa ゲート](blender-agent-skills-asset-gate.md) | エージェントがヘッドレス Blender でモデリング→UV→QA（z-fighting・裏返り・浮き）→web GLB。印刷画風は UV アトラスを先に決める | 009 ブリキの配達便 | EL4CTEO/blender-skills (AGENTS.md, asset-qa), 技術記事 vol.4 |
| [三人称キャラ操作（three.js）](third-person-controller-threejs.md) | 汎用（カメラ追従・入力・ジャンプの手触り） | 005 バズさんぽ | awesome-gamedev-agent-skills, abratabia, Shane Brumback, orangeduck |
| [Journey の砂シェーディング＋冬の鳥取砂丘パレット](journey-sand-tottori-palette.md) | 拡散コントラスト（N.y×0.3, saturate(4N·L)）、風向きに直角の風紋、リムと海面反射は max、きびしいキラ、写真の k-means から取った11色、野帳風 UI | 010 砂丘物見 | GDC 2013 John Edwards, Alan Zucconi Journey Sand 1-6, Wikimedia Commons 鳥取砂丘, Liu-Wu-Kimura 2023 |
| [本城直季風ティルトシフトの町](honjo-tilt-shift-miniature-town.md) | 大判カメラの逆あおり: 深度で決めるピント帯（ピント面を地面と逆に傾ける）、高い視点と長めのレンズ、彩度×1.25、模型の材質（瓦の段・昼の暗い窓・接地影）、霧まで続く田んぼと丘と海 | 011 町から市へ | CINRA 本城直季, デジカメ Watch 2006, IMA ONLINE, sakurai-skill, librearts toy plug-in, 夢をみる島 tilt-shift, 国土交通省 用途地域 |
| [Steam の小さな街づくりから学ぶ画面と UI](steam-small-city-builders-look-and-ui.md) | 似たゲーム5本のスクショとトレーラーから手法だけ: 低い暖色の太陽と青みの空、彩度を下げ盤面を明暗の主役に（霞・盤面の外を減彩）、田畑のパッチは塊で、浅瀬の帯、色は意味のある物だけ（空き区画は縄と杭）、HUD を役割ごとに四隅へ、目標を主役に、置く前に結果、需要を道具ボタンに | 011 町から市へ（visual2） | Steam ストア（Town to City, Pocket City 2, ISLANDERS, Mini Motorways, Dorfromantik）, 80.lv, Game Developer, Game*Spark, Game World Observer, GamingTrend, sakurai-skill |
| [three.js から Godot 4 の Web へ移す](godot-web-port-from-threejs.md) | Compatibility の色の通り道（ALBEDO/EMISSION は sRGB として読まれ、影つきの太陽は sRGB の後で足される別パス → 空の光と霞を light() へ）、MultiMesh の頂点色×インスタンス色、サブビューポートで深度のティルトシフト（CoC をアルファへ乗算）、スレッドなし書き出しで GitHub Pages、frustum_offset と光線、コンテナが回転を戻す、JS と毎月の全状態までビット一致の移植 | 011 町から市へ（Godot版） | Godot docs（Web 書き出し、レンダラー、画面を読むシェーダー、空間シェーダー、Camera3D、MultiMesh、解像度）, Godot 4.3 Web 報告, GitHub community 13309, Khronos PBR Neutral, V8 math.tq |

## 共通の禁止事項（AIスロップの典型）
紫×シアンのネオングラデ、何にでもかけるブルーム/グロー、シンセウェーブ格子、ありがちな星空、グラスモーフィズム、PBRそのままの灰色い影（`baseColor*0.5`）、意味のないキラキラ粒子。
