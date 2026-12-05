# 藍摺り夕釣り / AIZURI ANGLER

小さな木船から湾の夕釣りをする、1セッション約3分の three.js ブラウザゲームです。16:30から19:00までのゲーム内時間を過ごし、ウキを投げ、ちょんちょんと本アタリを見分け、アワセて、糸の張りを管理しながら魚を取り込みます。夕マヅメには「時合」が出て、スズキ系の大物だけがこの時間にかかります。

見た目は藍摺絵（Prussian blue を主版にした浮世絵）をリアルタイム3Dに置き換えることを目標にしました。空は一文字ぼかし、物は平たい顔料と画面内ぼかし、墨線は反転ハル、仕上げに和紙の繊維とわずかな見当ずれを掛けています。

## 遊び方

```sh
cd /workspace/ai-games-lab
python3 -m http.server 8000
# ブラウザで http://localhost:8000/games/008-aizuri-angler/
```

ビルド・npm install・CDNはありません。`three.module.min.js` は `../../shared/vendor/three.module.min.js`（three.js r170）を import map で読みます。

URL パラメータ: `?seed=N` で乱数seed、`?q=low|high` で画質、`?state=title|cast-aim|waiting|nibble|bite|fight|linebreak|caught|dusk|result` でQA状態を開きます。

`?record=30&seed=16&bot=1` は動画用の録画モードです。rAF を止め、撮影スクリプトが `__rec.step()` を呼ぶたびに 1/30 秒ずつ進め、上手い bot が遊びます。先に同じ夕方を裏で計算し、長い待ちとやり取りの中盤は撮らずに飛ばします（007 の `?record` と同じ考え方）。音の呼び出しは撮影時刻つきで記録し、あとで `ai-games-lab-build/008-mixdown.py` で合成します。

## 操作

| 操作 | キーボード | タッチ |
|---|---|---|
| 狙う / 竿を倒す | A / D または ← / → | 左・右ボタン |
| 投げる | SPACEを押し続けて力をため、離す | 「押」を押し続けて離す |
| アワセ | アタリでSPACE | アタリでタップ |
| 巻く | やり取り中にSPACEを押す | 「押」を押す |
| 糸を出す | SPACEを離す | 「押」を離す |
| 音 | M、またはHUD「音」 | HUD「音」 |

## ルール構造と出典

釣りミニゲームを「投げる→待つ→アタリ→アワセ→やり取り→取り込み」の段に分け、各段に失敗があります。複数 cue（消し込み、音、文字、カメラ揺れ）を重ねたのは、Stardew型の反射だけに頼ると最初が難しすぎるというAAU論文の指摘への対応です。

- Davide Aversa, fishing mini-game taxonomy: https://www.davideaversa.it/blog/game-design-taxonomy-fishing-mini-games/
- gridwright, “cast, wait, bite, reel”: https://gridwright.store/blog/how-to-make-a-fishing-minigame
- np_fishing docs: https://docs.npdev.eu/np_fishing/fishing
- DiGRA, anatomy of fishing mini-games: https://dl.digra.org/index.php/dl/article/download/1911/1910/1907
- AAU thesis on fishing mini-games / accessibility cues: https://netlibrary.aau.at/obvuklhs/download/pdf/13865387

魚種は `game-core.js` の deterministic data table にあります。ハゼ、シロギス、アジ、メバル、クロダイ、スズキ、大スズキ（ランカー）。行動は steady / dart / shake / dive に分かれ、スズキ系は夕マヅメ限定です。

日本語は釣り用語を実在の glossary に照らして選びました: アタリ、アワセ、空アワセ、消し込み、バラシ、糸切れ、取り込み、釣果、型、時合、夕マヅメ、ボウズ、ツ抜け。HUDは「時刻 17:42」「釣果 4尾」「時合」のような短い体言止めです。

- DAIWA beginner glossary: https://www.daiwa.com/jp/beginner/glossary
- ツリアイ用語: https://myfishing-zukan.jp/learn/yougo.html
- トオヤ釣り用語: https://to-ya.co.jp/tsuri-yougo/

## 藍摺絵の実装手法と出典

1. **限定パレット**: 墨 `#1e1f26`、濃藍 `#1d3557`、藍 `#2f5d8a`、浅葱 `#8fb3c9`、紙 `#efe6d2`、紅 `#b8322a` だけ。紅はウキ・鳥居・判子・夕の帯に限定しています。藍摺絵がベロ藍を主版にしたこと、北斎・広重の青い風景版画であることを下記で確認しました。
   - British Museum, technique of printing: https://www.britishmuseum.org/blog/technique-making-good-impression
   - Bristol Museums, Hokusai/Hiroshige landscapes: https://exhibitions.bristolmuseums.org.uk/japanese-prints/hokusai-hiroshige-landscapes/
   - Ota Memorial Museum, HIROSHIGE BLUE: https://www.ukiyoe-ota-muse.jp/hiroshigeblue-eng/
   - Ashmolean, Hiroshige's Japan: https://blogs.ashmolean.org/easternart/2017/02/10/hiroshiges-japan-views-of-mount-fuji/index.html
2. **一文字ぼかしの空**: 画面上部の藍を紙へ落とし、夕マヅメには低い位置へ紅の帯を1本だけ足します。ぼかし境界には低周波ノイズを足し、湿らせた版に筆で左右に刷るむらを示唆しています。
   - woodblock.com gradation tutorial: https://woodblock.com/encyclopedia/entries/012_08/012_08.html
   - Yoshida 1939 notes: https://woodblock.com/encyclopedia/entries/012_03/012_03.html
   - JAANUS ichimonji-bokashi: https://projects.mcah.columbia.edu/jaanus/record/ichimonjibokashi
3. **物体の画面内ぼかし**: 法線セルシェーディングではなく、MDPI “Making Japanese Ukiyo-e Art 3D in Real-Time” の Bokashi Algorithm 1に倣い、物体中心から見た画面内方向で顔料を変える共有ShaderMaterialを使います。細部は墨線に任せます。
   - https://www.mdpi.com/2413-4155/2/2/32
4. **墨線**: 反転ハルを滑らかな法線方向へ押し出し、スクリーン幅がほぼ一定になるようclip空間でずらします。線幅には小さなゆらぎを入れます。
   - `knowledge/visual/inverted-hull-outline.md`
   - Partii look docs: https://www.partii.games/docs/build/shaders-and-look
5. **版画仕上げ**: 1枚のfullscreen passで、和紙繊維・薄い木目・約1pxの見当ずれを掛けます。Alembic shader labが挙げる「key lines / flat traditional pigments / bokashi skies / wood grain / slightly off-register」の構成です。
   - https://lab.alembic.space/changelog
6. **構図**: FOV 30°、少し上から船の後ろを見る望遠寄りの一枚絵。富士型の山、雪を紙残しした頂、重なった岬、平らな松、鳥居、帆掛け船、夕方の雁、前景の船首と竹竿、墨の糸、水中の魚影を入れています。広重がしばしば使う、手前の大きな松で遠景を枠取る repoussoir 構図も採り入れました。
   - Hazzard Gameworks ukiyo-e experiment: https://gamejolt.com/p/ukiyoe-style-experiment-bypnsrii
   - Artchive, “Armour-Hanging Pine at Hakkeizaka Bluff”: https://www.artchive.com/artwork/26-the-armour-hanging-pine-at-hakkeizaka-bluff-hiroshige-1857/
   - Stewart, Guide to Japanese Prints, ch.18: https://www.hiroshige.org.uk/Stewart/Stewart_Chapter_18.htm
7. **水**: 近いほど濃い海ぼかし、遠くで薄藍へ抜け、地平の直前に細い濃藍を返す構造です。波は直線定規ではなく、うねる輪郭線を群れで抜いた木版画の波櫛線として描き、明るい水面では濃藍、手前の暗い水面では薄い紙色の波頭線を使います。キラキラ粒子や発光は使いません。
   - RISD ukiyo-e catalogue: https://digitalcommons.risd.edu/cgi/viewcontent.cgi?article=1005&context=thad_studentwork_ukiyo-e_prints_exhibitioncatalogs
   - Worcester Art Museum, “Travels with Hiroshige from a Technical Perspective”: https://wamupdates.worcesterart.org/2019/03/travels-with-hiroshige-from-technical.html
   - Wikipedia, Bokashi (printing): https://en.wikipedia.org/wiki/Bokashi_(printing)
8. **魚拓**: 結果画面の最大魚は、黒い墨の剪影、鱗の線、抜いた目、紅い判子を持つSVG魚拓です。
   - FWS gyotaku activity: https://www.fws.gov/sites/default/files/documents/06_Gyotaku-Fish%20Printing%20Activity.pdf

## v2 ビジュアル修正

pass 2/3 で、CGの帯や貼り絵に見えた部分を上記の広重資料へ寄せて修正しました。

- **水**: 段状の水平帯をやめ、ノイズで縁を崩した near-dark → light → 地平の細い濃藍のぼかしに統一。波線はsinで上下にうねらせ、幅を変え、距離で間隔が開くようにし、x方向へ群れて切れる輪郭線にしました。明るい水面の濃藍線と、手前の暗い水面の紙色波頭線を分け、1 draw callのままです（RISD / Worcester / Bokashi）。
- **前景の松**: 富士と鳥居を隠していた枝を左上隅だけから入るrepoussoirに移動。曲がった墨の幹、紙残しの樹皮線、墨線で縁取った平らな葉の pad、葉脈の短い墨線を重ね、単なる楕円にならないようにしました（Armour-Hanging Pine / Stewart ch.18）。
- **岬の松**: 棒状の木をやめ、曲がった幹と2〜4枚の平らな葉 pad を持つ広重型の松に作り替え、InstancedMeshのまま数と大小・傾きを増やしました。low tier では数を減らしています。
- **船**: 米色の三角錐に見えた船首を、浅葱から藍へ落ちる和船 bow に変更。生成りの舷縁、4本の墨の板目、魚籠、昼は発光しない生成りの提灯を甲板に置きました。
- **空**: カメラに見える範囲へ print band を写し直し、上部に狭い濃藍の一文字、山や岬の後ろを横切る薄藍・紙色のすやり霞、夕マヅメの紅帯を分離しました。雁のV編隊は夕状態で画面中央上空に見える大きさ・位置に調整しました。
- **墨線**: 富士・雪・遠山・岬・帆船・船・浮きの輪郭を1280×720で約1.5〜2.5pxに揃え、稜線は太さのあるopen ribbonで引き直しました。
- **r2**: 副題箋を縦書き「湾内夕景」に直し、空の一文字・すやり霞を指定値へ、竿を墨 `#1e1f26` のぼかしなし先細り線（見た目4→1.5px、outline hullなし）へ変更しました。竿の一本線は北斎『千絵の海』の釣り版画に倣っています。
  - Minneapolis Institute of Art, “Line-fishing in the Miyato River” / One Thousand Pictures of the Ocean: https://collections.artsmia.org/art/62727/line-fishing-in-the-miyato-river-katsushika-hokusai

## v3 ビジュアル修正

- **魚影**: 放射グラデのcanvas textureをやめ、胴と尾をどちらも平たい濃藍 `#1d3557` にし、幅1.0の反転ハル墨線を付けました。タイトル画面では魚影を隠し、プレイ画面だけに出します。形は線が担い、色面は平たくするMDPIの浮世絵3D手法に従っています。
- **富士**: 直線円錐をやめ、裾の15°から上部25%の38°へsmoothstepで連れて行く凹曲線の両裾にしました。雪は高さ20%で `#efe6d2` の平塗りです。北斎『富嶽三十六景 神奈川沖浪裏』の低く裾を引く富士の輪郭を参照にしました。
  - Metropolitan Museum of Art, “Under the Wave off Kanagawa”: https://www.metmuseum.org/art/collection/search/45434
- **モバイル結果とヒント**: 結果の釣果行を14px/800、statラベルを13pxにし、狙いヒントを「A・D 向き　SPACE長押し 投げる」の体言止めにしました。最小文字サイズは実機解像度で確認するというCEDEC2022講演の手順に従っています。

## 書体

役割別に分け、すべてSIL OFL、使った字だけを `fonts/*.woff2` にサブセットし、`fonts/OFL.txt` を同梱しています。

| 役割 | 書体 |
|---|---|
| 題字・「アタリ！」「釣り上げ」 | Yuji Syuku |
| 日本語見出し・本文・HUD | Shippori Mincho B1 Medium / ExtraBold |
| 時刻・cm・点数などの数字 | Zen Antique（可能な箇所は tabular-nums） |

毛筆書体は大きく短い文字だけに使い、相手役の明朝で締めるというNAOQのbrush-font guide、およびゲーム用日本語フォントをOFLから選ぶINDIE INDEXの手順に従いました。

- NAOQ brush-font guide: https://naoq.net/brush-fonts/
- INDIE INDEX game JP font choice: https://indieindex.dev/ja/start/game-japanese-font-choice/
- G-JOB ゲームフォントの選び方: https://game-matching.jp/g-job-agent/news_articles/229
- CEDEC2022 フォント実装講演: https://gamemakers.jp/article/2022_08_26_15553/

## 音

風のループ（007 用に作ったもの）以外は、すべてこのゲームのために **Audio Studio MCP**（https://github.com/kanaworksai-hue/audio-studio-mcp ）でローカルの Stable Audio 3 を使い、MacBook Pro（M2 Max）で生成しました。各音 3 候補からスペクトログラムとエンベロープで選び、トリム・ループのクロスフェード・正規化（効果音はピーク、BGM は −16 LUFS）をしています。手順と採用テイクの一覧は `knowledge/audio/audio-studio-mcp-racing-sfx-bgm.md` の「008」節にあります。モデルは Stability AI Community License、**Powered by Stability AI**。

| 場面 | 音 |
|---|---|
| 投げ・アワセ | 竹竿の風切り（awase） |
| 着水 | ウキとオモリのポチャン（splash） |
| ちょんちょん | 小さな水音 2 回（nibble） |
| アタリ | 引き込まれる「ドボッ」。ピッチ固定、海と BGM を下げる（atari） |
| やり取り | 巻いている間はリールのクリック（reel）、糸の張りが 0.55 を超えるとドラグ音（drag）を重ねる |
| 糸切れ | ナイロン糸が切れる音（snap） |
| 釣り上げ | 箏の 3 音（catch）、時合の大物は箏のグリッサンドと太鼓 1 打（catch_big） |
| BGM | 尺八・箏・三味線、72 BPM、太鼓なし（bgm）。海の小波（sea）と風（wind）の上で小さく流す |
| メニュー | 木の拍子（ui） |

再生は Web Audio 直書き（1 つの AudioContext、最初の操作で resume、Master / SFX / UI / Ambience / Music バス、頻度の高い音だけピッチを少し揺らす）。M キーかHUD「音」で消音。

- Outta This World Audio, fishing game sound effects: https://sounds.moneywithjj.net/guides/fishing-game-sound-effects/
- Cotorano Audio, fishing game music: https://bgm.cotorano.com/blog/fishing-game-music-guide/
- CSAF Slackwater（張りでドラグを切り替える）: https://csaf.itch.io/slackwater-fishing-sound-effects
- evertrove Driftstrike（巻きのループを張りでクロスフェード）: https://evertrovestudio.itch.io/driftstrike
- MDN Web Audio best practices: https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices

## 検証ハーネス（技術記事vol.3の適用）

AI Games Reporter 技術記事 vol.3「『できました』を証拠で確かめる：AIゲーム制作の検証ハーネス」（2026-12-05）の方法を実装しました。1ページ brief → headless real-browser input → screenshots / console / canvas pixels / DOM layout / perf → R01..R16 ごとの built / missing / broken / 未確認 → handoff card です。Playwright未 installのため、Playwrightの下位層であるraw CDP WebSocketで `/opt/google/chrome/chrome` headlessを直接操作しています。

- Claude Code Game Studios /prototype（brief判定と “Not yet played by a person”）: https://github.com/Donchitos/Claude-Code-Game-Studios
- threejs-game-skills evidence-manifest contract: https://github.com/majidmanzarpour/threejs-game-skills/blob/main/skills/threejs-game-director/references/evidence-manifest.md
- three.js manual screenshot tips（`preserveDrawingBuffer`ではなく描画直後に読む）: https://threejs.org/manual/#en/tips

`qa/brief.md` が要件、`qa/harness.mjs` が証拠収集、`qa/evidence/<最新run>/` がJPEGとevidence.json、`qa/handoff.md` が日本語の判定表です。音の聞こえ方・手触り・面白さなど測れないものは built にせず未確認とし、表は必ず「まだ人は遊んでいません。」で終わります。

## deterministic playtest

`game-core.js` は DOM/threeなしで動く seeded RNG + `step(state,input,dt)` です。`playtest.mjs` は上手いbot、0.45秒遅れで本アタリに合わせ竿あてをしない初心者bot、無作為bot、ちょんちょん毎に合わせるbot、糸切れ/バラシの強制確認、rare fishの時合外ゼロ、決定性を確認します。

調整前後（実際に失敗したrunから）:

| 項目 | before | after |
|---|---:|---:|
| rareを釣ったseed | 1/14（初回調整前） | 7/14 |
| 時合外rare | 7件の違反 | 0件（bite時刻で魚種決定） |
| 上手いbot平均釣果 | — | 8.1尾（範囲7〜11） |
| 初心者bot平均釣果 | — | 7.3尾（範囲5〜9、hook窓の再調整なし） |
| 無作為bot平均 | — | 0.1尾 |
| ちょんちょんbot空アワセ | — | 29.9回 |
| 張り続け / 巻かない | — | 糸切れ / バラシ（assert済み） |

## 性能

`knowledge/visual/threejs-performance.md` に従い、DPR cap（high 1.5 / low 1）、`preserveDrawingBuffer:false`、`powerPreference:'high-performance'`、InstancedMeshの松、共有shader program、影なし、毎フレームの割当てを避ける構成です。lowでは紙仕上げpostを外し、水面分割と松数を減らします。

最新harnessのfight 120フレーム（SwiftShader上の相対値）:

- draw calls: 84 / budget < 120
- triangles: 48,948 / budget < 300k
- programs: 13
- renderer frame time: 24.34ms（SwiftShader、CPU rasterizerの相対値）

出典: Utsubo 100 three.js tips、Discover three.js tips、MDN WebGL best practices、three.js manual optimize/tips（`knowledge/visual/threejs-performance.md` にURL一覧）。

## ライセンス

- fonts: SIL Open Font License（`fonts/OFL.txt`）
- three.js: MIT License
- sea/wind/ui audio: Audio Studio MCP / Stable Audio 3、Stability AI Community License、“Powered by Stability AI”
