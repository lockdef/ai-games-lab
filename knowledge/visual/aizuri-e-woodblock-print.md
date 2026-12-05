# 藍摺絵（あいずりえ）風の木版画を three.js で（一文字ぼかし・墨線・見当ずれ・和紙）

使用: 008 藍摺り夕釣り（2026-12-05）。それまでの 001〜007（リソグラフ、ドット絵3D、切り絵、終末地トゥーン、学園トゥーン、PBRレース）と重ならない画風として選んだ。
AIの好みで「和風っぽく」するのではなく、実際の木版の刷り方（ぼかしの手順、藍の顔料）と、浮世絵をリアルタイム3Dにした論文・作例の手順をそのまま移した。

## 1. 藍摺絵とは（パレットの根拠）
- 1820年代末に合成顔料のベロ藍（プルシアンブルー）が安く出回り、北斎「冨嶽三十六景」の初期は藍とベロ藍だけで刷られた（藍摺絵）。のちに他の色が足される。
  — 大英博物館 https://www.britishmuseum.org/blog/technique-making-good-impression ／ ブリストル博物館 https://exhibitions.bristolmuseums.org.uk/japanese-prints/hokusai-hiroshige-landscapes/
- 広重の空と海の青（ヒロシゲブルー）は、ベロ藍をぼかしで刷ったもの。 — 太田記念美術館 https://www.ukiyoe-ota-muse.jp/hiroshigeblue-eng/ ／ アシュモレアン https://blogs.ashmolean.org/easternart/2017/02/10/hiroshiges-japan-views-of-mount-fuji/index.html
- → **藍の濃淡3段＋墨＋紙色、暖色は紅1色だけ（＋黄土を少し）**。虹・ネオン・グローはそもそも出てこない。

| 名前 | 用途 | 値（008） |
|---|---|---|
| 墨 | 墨線、文字、判子以外の濃色 | #1e1f26 |
| 濃藍 | 空の上端のぼかし、手前の海 | #1d3557 |
| 藍 | 海、山、松 | #2f5d8a |
| 薄藍（浅葱） | 遠景、波の明部 | #8fb3c9 |
| 生成り（紙） | 紙の地、雪、波頭の線 | #efe6d2 |
| 紅 | ウキの先、夕暮れの地平のぼかし、判子 | #b8322a |
| 黄土 | 舟の木、灯り（ごく少し） | #c8a464 |

## 2. 一文字ぼかし（空）
- 刷り方: 版木のぼかしたい所を濡れ布（雑巾）で湿らせ、刷毛に顔料を付けて**横方向に往復**させ、水で薄めて濃→白へ。毎回手作業なので**完全には揃わない**。
  — woodblock.com 「Gradation Printing Tutorial」 https://woodblock.com/encyclopedia/entries/012_08/012_08.html ／ 吉田博『木版画の技法』(1939)の抜粋 https://woodblock.com/encyclopedia/entries/012_03/012_03.html
- 一文字ぼかし: 空の上端や地平に横一文字の帯。上が濃い「拭き下げ」と、下が濃い「拭き上げ」。 — JAANUS https://projects.mcah.columbia.edu/jaanus/record/ichimonjibokashi
- 実装: 空ドームのフラグメントで、画面の縦位置 → 濃藍の帯（拭き下げ）を紙色へ。境目に低周波ノイズを足して「刷毛の揺れ」を出す。夕暮れだけ地平から紅の帯（拭き上げ）を重ねる。**2色の別刷りを重ねるだけで、色相を連続で回すグラデにはしない**。

## 3. 物体のぼかし（陰影）
- MDPI「Making Japanese Ukiyo-e Art 3D in Real-Time」(Sci 2020): 浮世絵の色は形に沿わず、光と奥行きの「おおよそ」を示し、形は線が担う。だから**セル調（法線ごとの段）は合わない**。物体の中心点から光源方向へ、画面空間の直線ぼかしをかける（Bokashi Algorithm 1）。視線と深度で位置と幅を補正して、動いてもちらつかないようにする。 https://www.mdpi.com/2413-4155/2/2/32
- 実装: 共有 ShaderMaterial。物体ごとに uniform（画面上の中心、光の向き、顔料色、ぼかし強さ）。顔料は平塗り＋片側だけ濃くなる直線ぼかし。

## 4. 墨線（主版）
- 反転ハル（裏面を法線方向へ押し出す）＋法線を平均して角で割れない、画面上で一定の太さ。線幅を少し揺らすと手彫りらしくなる。 — Partii look docs https://www.partii.games/docs/build/shaders-and-look ／ [inverted-hull-outline.md](inverted-hull-outline.md)

## 5. 仕上げ（和紙・木目・見当ずれ）と画角
- 写真を木版画にするシェーダの要素: 彫った黒い主版線、平らな伝統顔料、紙地へ抜ける空のぼかし、木目、わずかな見当ずれ。 — Alembic Shader lab 0.2.36 https://lab.alembic.space/changelog
- 浮世絵は遠近が弱い → **狭い画角（28〜32°）**で平たく。紙のテクスチャは画面空間で全体に。 — Hazzard Gameworks「Ukiyoe style experiment」 https://gamejolt.com/p/ukiyoe-style-experiment-bypnsrii
- 実装: 1枚のレンダーターゲット＋全画面クアッドで、紙の繊維ノイズ・木目を色面に乗算、色の層だけ約1px ずらす（線はずらさない）。低ティアでは切る。

## 6. 結果画面の魚拓
- 魚に墨を薄く均一に塗り、目は塗らずに残す。湿らせた和紙を当てて押さえ、はがす。目は後で描く。 — 米国魚類野生生物局 Gyotaku 手順 https://www.fws.gov/sites/default/files/documents/06_Gyotaku-Fish%20Printing%20Activity.pdf
- 実装: いちばん大きい魚のシルエットを墨で、鱗の模様、目は白抜き、紅の判子。

## 落とし穴
- ぼかしを「綺麗なグラデ」にすると印刷物ではなくCGに見える。帯の幅は狭く、縁にむらを。
- 紅を使いすぎると藍摺絵でなくなる。紅は面積の数%まで。
- 全部に輪郭を付けると水面がうるさい。輪郭は舟・山・松・ウキ・魚拓だけ。

## 7. 2 回目の見直しで直したこと（「平たい CG」に見えた点）
初版のスクショを並べると、版画ではなく平たい CG に見えた。広重の作例と技法解説に合わせて次を直した（008 README「v2 ビジュアル修正」）。
- **水**: 段になった横縞は CG のバンディングに見える。広重の水は幅の変わるうねった線と、波の形を分ける濃い輪郭線、2 段のベロ藍で描く。凪の水は岸側が濃く沖へ明るく、地平でまた濃い（RISD 浮世絵展図録 https://digitalcommons.risd.edu/cgi/viewcontent.cgi?article=1005&context=thad_studentwork_ukiyo-e_prints_exhibitioncatalogs 、Worcester Art Museum「Travels with Hiroshige from a Technical Perspective」 https://wamupdates.worcesterart.org/2019/03/travels-with-hiroshige-from-technical.html 、Wikipedia「Bokashi (printing)」）。→ 水面シェーダ 1 回の描画で、縁をノイズで崩したぼかしと、sin でうねる波線（幅 0.6〜1.6px、手前ほど間隔が広い、群れて切れる）。
- **前景のフレーミング（repoussoir）**: 『名所江戸百景』「八景坂鎧掛松」のように手前に大きな松を入れて、近くを大きく遠くを小さく（Artchive https://www.artchive.com/artwork/26-the-armour-hanging-pine-at-hakkeizaka-bluff-hiroshige-1857/ 、Stewart『A Guide to Japanese Prints』18 章 https://www.hiroshige.org.uk/Stewart/Stewart_Chapter_18.htm ）。**ただし主役（富士・鳥居）を隠さない**: 初めは富士が枝に隠れたので、左上の隅だけから入れた。
- **松**: 棒に見える木は不可。曲がった幹と 2〜4 枚の平たい葉の塊（墨の輪郭）を InstancedMesh で。
- **空**: 上端の濃藍を狭く、刷りむらのある縁に。山の後ろにすやり霞（横長の紙色・薄藍の帯）。夕は紅の吹き上げぼかしを地平から。
- **タイトル**: 画面中央の不透明な紙パネルは版画を隠す。実物の版画のように右上に縦長の題箋（二重の墨枠＋判子）、メニューは下の小さな短冊にして、残りはゆっくり動く 3D の景色を見せる。
- **確認の仕方**: 全状態のスクショを 1 枚の対照表にして並べ、前回と比べる（`ai-games-lab-build/008-contact-v1.jpg` → `008-contact-v3.jpg`）。
