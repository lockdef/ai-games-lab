# レースの沿道・ランドマーク・スピード表現（実在タイトルと見比べて足す）

使用: 007 ミルフィ・スカイカービング v3。指摘「自分で実際のレーシングゲームと見比べて何が足りないか考えて」。
手順: 公式スクショ（Steam の Sonic Racing CrossWorlds / Team Sonic Racing / Trackmania / Redout 2 / Riders Republic / Forza Horizon 5、任天堂のマリオカート8DX）を集め、
007 を同じ場面（スタート、直線、ドリフト、ブースト、リザルト）で撮って1枚に並べ（`ai-games-lab-build/007/contact-*.png`）、差を一覧にした。
画づくりは Mac の Claude Code（Opus, effort max）が主導し、box でレビューして統合した。

## 調べたこと（出典）
- 路面と空の「くさび形」が画面の約8割。プレイヤーの視線は中央の菱形に集まるので、そこから磨く。光とコントラストで視差を作ると速く感じる。
  — Forza Motorsport GDC「Art Direct for 100 MPH」 https://www.youtube.com/watch?v=COqSiGFnK50
- 体感速度は実速度と別の予算。FOV を速度で広げる、低く少し遅れるカメラ、車の近くの参照物（ポール、標識、壁）、周辺の動き、音。
  — https://gamedesign.gg/articles/racing-game-design/
- 沿道は飾りではなく指示。背の高い目印でコーナーを予告し、密度は路肩から地平線へ帯で作り、走行帯は空ける。
  — https://c4rl05.github.io/pcg-ts/guides/racetrack.html
- 1コースに1〜3個の記憶に残るランドマーク（位置の把握、会話のネタ）。
  — WRC のレベルデザイン https://www.gamedeveloper.com/design/racing-level-design-the-rally-case
- コーナーを導く背の高いセットピース — Vector Unit「Making Tracks」 https://www.vectorunit.com/blog-posts/2016/12/14/making-tracks
- スタンドなど大きな主役アセットを先に作り、小物はそのあと — https://lemansultimate.com/track-chat-circuits-and-environments/

## 007 でやったこと
| 欠け | 参考画像 | 足したもの |
|---|---|---|
| 沿道が空っぽ | trackmania-5/6, team-sonic-racing-2 | 旗ポール 16m 間隔、路肩帯のヤシ（樹冠が壁を越えない位置） |
| コーナーの予告なし | trackmania-5/6, riders-republic-4 | 内側に橙/白の縁石、外側にシェブロン板、長いコーナーの 22m 手前にアーチ |
| スタートにイベント感なし | mk8dx-about-sec1_01, team-sonic-racing-1 | ゲート＋6灯スタートランプ（カウントで橙→GO で金）、左右のスタンドと観客、引きのグリッドカメラ |
| 地平線が平ら | forza-horizon-5-2, trackmania-1/3 | 灯台を直線の消失点脇に、崖上の風車（回転）、白い町、ヨット、遠景の島（フォグでかすむ） |
| スピード線が止まった模様 | redout2-1/5, riders-republic-1/2 | 3D の風の筋、画面外周だけの放射ブラー（HIGH/MED）、段階色1色のブースト軌跡 |
| リザルトが止まった画面 | riders-republic-6 | ライダーを右 1/3 に置いて回るカメラ、観客の歓声 |

## 作り方の要点（perf）
- 平塗りの小物は頂点カラーで1つの BufferGeometry に焼く（`props.js` の Batch）。数千個の部品で 1 draw call＋影 1。
- 旗と観客は1メッシュで、揺れは頂点シェーダ（`aAnim` 属性）。風車のローターとランプは InstancedMesh。
- 配置は決定的乱数＋占有円（スタンド・灯台・町に木が刺さらない）。グリッドのカメラから灯台への視線上は植えない。
- ティア別に本数を変える（ヤシ 140/90/45、観客 1520/900/390、家 46/30/18）。LOW は外周ブラーなし。
- 色はすべて既存パレット（インク、橙、紙、金、ティア3色）。グラデーションやネオンの発光はなし。

## 残り
- 路面が一般道に見える（黄色の破線）。Krita＋kritapilot で白の縁取り線とグリッド枠に描き直すのが次の最優先。
- 時刻を午後にした HDRI と路面の再グレード、追従カメラを詰める、看板6枚の結合。
