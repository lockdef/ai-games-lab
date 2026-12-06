# 昭和のブリキ玩具（印刷ブリキ）を three.js で（平刷りのリソ印刷＋地金＋クリアコート、トイフォト構図）

使用: 009 ブリキの配達便（2026-12-06）。理由: これまでのゲームで未使用の実在メディア。セル調でも版画でもなく「印刷された金属」という材質そのものが画風になる。

## 1. 実物はどう作られているか（パレットの根拠）
- 0.3mm 前後のブリキ板（スズめっき鋼板）を、抜き→絞り→穴明け→チリ切り→型押しと20工程以上プレスして部品にする。印刷済みの板はそのまま部品になり、印刷しない部品だけ吹き付け塗装 — 大阪ブリキ玩具資料室『珍玩童心』 http://osakatintoy.blogspot.com/2011/02/
- 色・文字・パネルライン・内装まで **平らな板の段階で** オフセット・リソ印刷し、その後プレスする。組立はネジや接着ではなく「ツメ（タブ）をスロットに通して折る」 — Sally Antiques https://sallyantiques.co.uk/antique-and-vintage-tinplate-toys-how-tinplate-toys-were-made-and-mechanisms/
- 1色ごとに版を通すので、8色以上を高い見当精度で刷ったものもある。見当がずれると即わかる — CJ3B.info https://www.cj3b.info/Toys/JapanTinLitho.html
- 窓はセルロイド、タイヤはゴム、それ以外はほぼ全部印刷ブリキ。動力はフリクション／ゼンマイ／電池 — the-unmutual 2012 http://the-unmutual.blogspot.com/2012/10/japanese-tin-toy-vehicles-part-1.html , Te Manawa https://temanawamuseumsociety.org/2024/12/19/tin-horse-truck/
- 昭和30年代が全盛期。加工と印刷がしやすいのがブリキの特徴 — 中之条町歴史民俗資料館 http://www.nobiusagi.com/look/shiryo21.html ／ 昭和のおもちゃミュージアム https://showa-toy.com/buriki/
- 昭和レトロの配色は「くすんだ赤・からし色・深緑、背景はクリーム」— フォント図鑑「レトロに見せる色と組み方」 https://font-zukan.com/retro/

| name | use | value |
|---|---|---|
| TIN_RED | 車体の主色・UI枠 | #b8322a |
| MUSTARD | 屋根・帯・強調 | #d9a520 |
| DEEP_GREEN | 荷台・木・柵 | #2f5d46 |
| CREAM | 地色・UIカード | #efe4c8 |
| NAVY | 文字・窓枠・影色 | #23324f |
| TIN_SILVER | インクのない地金 | #c9c6bd |
| TABLE_WOOD | ちゃぶ台／机 | #8a5a35 |
| INK | 印刷の線 | #1e1a17 |

## 2. 印刷（ディテールはモデリングせず「刷る」）
- 実物: 窓・乗客・パネルライン・ロゴは平らな印刷（出典は上記 Sally / CJ3B）。
- 実装: canvas で「リソ版シート」を1枚生成し UV で貼る（`litho.js`）。インクは各色ベタ、版ごとに 0.5〜1px ずらして見当ずれを足す。インクのない所は地金のまま残し、同じシートから metalnessMap（地金=1、インク=0.3〜0.5）を作る。

## 3. 材質（地金＋インク＋ラッカー）
- 実装: `MeshPhysicalMaterial`、clearcoat 1.0／clearcoatRoughness 0.08〜0.15、roughness 0.35〜0.5。three.js のカーペイント例と同じ層構成 — https://github.com/mrdoob/three.js/blob/master/examples/webgl_materials_car.html , https://threejs.org/docs/pages/MeshPhysicalMaterial
- プレスの丸い縁（ロールエッジ）は Blender でベベル2〜3セグメント＋Weighted Normal（blender-skills `blender-hardsurface-modeling`）。縁が環境光を拾うことが「ブリキらしさ」の大半。

## 4. ライティングと背景（トイフォト）
- 環境: `RoomEnvironment` を PMREM にして scene.environment（画像不要の IBL）— https://webcodingcenter.com/three-js/materials-and-physically-based-rendering--environment-maps-and-image-based-lighting.html
- 主光: 窓からの暖かい斜光1灯＋ソフトシャドウ、全トイに接地影。
- 構図: 実物の写真（木の机に置いたブリキ車、被写界深度が浅い）と、横浜ブリキのおもちゃ博物館のジオラマ（https://retroism.jp/2022/10/07/vintage-12/）を手本にする。前景のボケ（湯のみ・箱）→ おもちゃの町 → ぼけた部屋、の3層。

## 5. 「CGっぽさ」を防ぐチェック（008 の反省を一般化）
1. 前景が画面を縁取る　2. 奥行き3層　3. 全面に印刷ディテール（無地の大面なし）　4. プレス縁にハイライト　5. 接地影　6. 机の木目と縁の落差　7. 主役（トラック）が焦点で、空き地には柵・木・道路マット。

## 6. 書体
- ロゴ: Potta One（昭和のお菓子箱）https://goodfreefonts.com/11577/ ／ 見出し・本文: しっぽりアンティーク B1（かな筆＋ゴシック漢字＝昭和のパッケージ）https://font-zukan.com/retro/ ／ 数字: Alfa Slab One（輸出玩具箱のスラブ数字）。すべて SIL OFL。

## Performance tiers
| tier | DPR | shadows | post | counts | measured |
|---|---|---|---|---|---|
| HIGH | ≤2 | 2048 | なし（Physical の clearcoat が主コスト） | 柵・木は InstancedMesh | 009 README を参照 |
| LOW | ≤1.25 | 1024 | なし | 同上 | 009 README を参照 |

## Pitfalls
- 金属を metalness 1 のまま全面に使うと「メッキのクロム玩具」に見える。インク部分は metalness を下げて、地金が見えるのはインクのない所だけにする。
- 印刷すべきもの（窓・乗客・パネル）をモデリングすると、ブリキではなく「プラモデル」に見える。

## Sources
- [S1] 大阪ブリキ玩具資料室 http://osakatintoy.blogspot.com/2011/02/
- [S2] Sally Antiques https://sallyantiques.co.uk/antique-and-vintage-tinplate-toys-how-tinplate-toys-were-made-and-mechanisms/
- [S3] CJ3B.info Tin Litho https://www.cj3b.info/Toys/JapanTinLitho.html
- [S4] the-unmutual Japanese Tin Toy Vehicles https://the-unmutual.blogspot.com/2012/10/japanese-tin-toy-vehicles-part-1.html
- [S5] Te Manawa Museum Society https://temanawamuseumsociety.org/2024/12/19/tin-horse-truck/
- [S6] 昭和のおもちゃミュージアム https://showa-toy.com/buriki/ ・中之条町歴史民俗資料館 http://www.nobiusagi.com/look/shiryo21.html
- [S7] レトロイズム（ブリキのおもちゃ博物館）https://retroism.jp/2022/10/07/vintage-12/
- [S8] three.js MeshPhysicalMaterial / car example / RoomEnvironment（上記URL）
- [S9] フォント図鑑 レトロ https://font-zukan.com/retro/ ・いいフォント https://goodfreefonts.com/11577/
