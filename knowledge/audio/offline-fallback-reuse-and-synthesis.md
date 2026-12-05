# Audio Studio が使えない日の代替: 既存の生成音を再利用し、残りは Web Audio で合成

使用: 008 藍摺り夕釣り（2026-12-05 午前の初版）。**同日 14 時に Mac が戻ったので、008 の音は Audio Studio MCP で作り直した**（[audio-studio-mcp-racing-sfx-bgm.md](audio-studio-mcp-racing-sfx-bgm.md) の「008 釣り」節）。この手順は Mac が本当に使えない日の暫定版としてだけ残す。
標準は Audio Studio MCP（Mac のローカル Stable Audio）で効果音も BGM も作ること（[audio-studio-mcp-racing-sfx-bgm.md](audio-studio-mcp-racing-sfx-bgm.md)）。この日は Mac がオフラインで使えなかったので、次の順で代替した。lumina-sfx は「AIっぽく聞こえる」との評価なので使っていない。

## 手順
1. **リポジトリ内の Audio Studio 生成音から、場面に合うものだけ再利用する**（コピーは使う分だけ）。008 では 007 の `sea`（12.5 秒ループ、主ベッド）、`wind`（10 秒ループ、夜に少し上げる）、`ui`（メニュー）。表記は 007 と同じく Stability AI Community License／「Powered by Stability AI」。
2. **残りは、聞こえるべき瞬間を先に列挙してから合成**（[game-sfx-mix-and-web-audio.md](game-sfx-mix-and-web-audio.md) の手順: 1つの AudioContext、最初のジェスチャで resume、ゲインはランプ、バス、ダック、頻度で揺らぎ）。
   | 瞬間 | 合成 | 出典 |
   |---|---|---|
   | ウキの着水 | 減衰するノイズをバンドパス／ハイパス＋低いサインの「ドプ」 | 水滴＝短いノイズを高域通過、1ms 立ち上がり・約50ms 減衰（otel-sonifier の audio engine 解説 https://deepwiki.com/theletterf/otel-sonifier/5.3-audio-engine ） |
   | ちょんちょん | 下降する小さなサイン＋ローパス | 同上 |
   | アタリ | 強めの着水＋拍子木風の乾いた打撃（Q の高いバンドパスのノイズ）、ピッチ固定 | 希少な合図は毎回同じに（game-sfx-mix-and-web-audio.md [S1][S4]） |
   | アワセ | ノイズのバンドパスを上へスイープ | MDN Advanced techniques（ノイズ＋フィルタ） https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Advanced_techniques |
   | リール | 巻く速さに合わせた短いクリック列、±小さなピッチ揺らぎ | 頻度の高い音は揺らぎ（Uppsala GAME） |
   | 危険域 | 低いのこぎり波をローパスした軋み | — |
   | 釣り上げ | Karplus–Strong の琴風 2〜3 音（大物は長いフレーズ） | Varun Godham「A Karplus-Strong Guitar in Web Audio」 https://varungodham.com/making-of/guitar/ ／ Lucio Paiva デモ https://luciopaiva.com/karplus/ |
3. 合成 BGM ループは足さない（AI っぽい単調なシンセ BGM を避け、海と風のベッドを静かな BGM 代わりにする）。
4. **Mac がオンラインになったら Audio Studio で作り直す**: 着水・リール・拍子木・琴の短い旋律（夕暮れの BGM）を候補生成→選択→LUFS 正規化して差し替える。
