# 画面外の目的地マーカー（エッジ矢印）

**使用ゲーム:** 009 ブリキの配達便（固定斜めカメラで、目的の家が画面外に出る）

## 何か
目的地が見えているときはその場に印を出し、画面外に出たら「画面の縁に張り付く矢印」で方向だけを示す。矢印は方向の手がかりで、通れる道を保証するものではない。

## 手順（人の書いた資料から）
1. 目的地をカメラで投影し、画面内か外かを判定する。画面外のときだけ矢印を出し、戻ったら消す。同時に追うのは1つだけにする。
2. 画面中心から目的地への向きに線を引き、余白を引いた画面の矩形との交点に置く。角度は atan2。縦横比を掛けてから角度を取らないと、16:9 で矢印が斜めにずれる。
3. 矢印だけを回し、文字は立てたままにする。色だけに頼らず、名前などの文字も添える。
4. HUD のカードや操作ボタンに重ならない余白を取り、縦長や横長の画面で確かめる。
5. 背後にあるときは向きを反転する（009 は上から見下ろす固定カメラなので不要）。

## 009 での適用
- 見た目はブリキの印刷タブ: クリーム地、紺の縁、赤の細い内枠、赤の三角。光や発光なし。下に行き先の店名を置く。
- 余白は横が画面の84%、縦は横長で上42%・下55%、縦長で上62%・下28%（上のカードと下の「巻き」カードを避ける）。
- 目的地が見えているときは、これまでどおり地面の赤い輪と看板が印。
- 同じ名前の家（牛乳店が2軒）が目的地の取り違えを生むため、2軒目をパン屋（緑地・黄の屋根）に変えた。

## 出典
- Quest Markers: Switch Between World Targets and Screen-Edge Indicators https://www.framesprite.com/guides/quest-marker-world-screen-edge-indicator
- Waypoint and Objective Markers in Unreal Engine: Screen Projection and Edge Clamping https://www.takasuki.com/guides/unreal-engine-waypoint-objective-markers.html
- Four ways to show players the way（画面中心→目標の線が内側の枠と交わる点） https://game.bobthief.com/en/wayfinding
- 屏幕边缘目标指示 - Unity UGUI 实现（交点計算、縦横比、矢印だけ回す） https://gametech.byte888.com/ugui/cases/off-screen-target-indicator.html
- Waypoint marker（白縁と暗い縁、画面端で90度回して縁に付く、距離表示） https://brunodelorence.com/components/waypoint-marker
- No More Wrong Turns（マーカーを出し続けるか、見えるときだけか） https://www.gamedeveloper.com/design/no-more-wrong-turns
