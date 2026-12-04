# ゲームSFXの設計・ミックスと Web Audio の実装手順

初出: 004 DEPOT RESTORE（2026-12-04）。実装前に lumina-sfx の手順書と、人が書いた記事を読んでから選んだ。

## 手順（この順で）

1. **聞こえるべき瞬間から書く**（ファイル一覧から始めない）。1プレイを思い浮かべ、状態変化ごとに「何が聞こえるべきか」を列挙する。[S1] lumina-sfx も「 audible event を先に決めてから検索」と書いている。[S0]
2. **頻度でバリエーションとピッチ揺らぎを決める**。よく鳴る音ほどバリエーションが要る。希少なサイン（警告、勝利）は毎回同じにして認識を守る。[S1][S4][S5]
3. **バスとヘッドルームを先に決める**。Master / SFX（世界） / UI（ダックしない） / Ambience（最静）。いちばん大きい瞬間のためにピークを残す。[S1][S6][S7][S8]
4. **近い完成音を単体で試し、レイヤーは別の行為が必要なときだけ足す**。[S0] 大きな衝撃は一発のファイルより、トランジェント＋ボディ＋テールに分けてタイミングを合わせる。[S1]
5. **ブラウザでは1つの AudioContext、最初のジェスチャで resume、デコードは1回**。[S2][S3][S9]
6. **書き出した実ファイルのレベルを測ってから入れる**（lumina-sfx の balanced 出力と `volumedetect` / `levels:audit`）。[S0]

## 頻度と揺らぎの目安

| 頻度 | 例（004） | バリエーション | ピッチ |
|---|---|---|---|
| 高い（移動中ずっと） | モーターループ、部屋のハム | ループ1本で足りる（ベッド自身が変化する） | 速度に合わせて狭い範囲（約 0.92–1.12） |
| 数秒に一度 | セル取得、搬入、接触 | 3バリアント＋小さなランダム | ±0.05 前後（±0.1 まで。それ以上は広すぎる）[S10][S11] |
| 低い | ライン復旧、開始、残り時間警告 | 1〜2、認識を固定 | ほぼなし |
| セッション1回 | 勝ち / 負け | 1 | なし |

UI のクリックは広いランダムより、2〜3の近いバリエーションと ±10–15 cent 程度の方が疲れにくい、という指摘がある。[S5] ゲーム内の取得音は「世界のSFX」なので、小さなピッチ揺らぎを掛ける。

同じイベントが 40–60ms 以内に二度来たら一度だけ鳴らす。[S1]

## ヘッドルーム（相対）

アンビエンスが最静 → 足音・モーター・UI は小さく → 取得・搬入は中 → 接触と警告は大きめ → ライン復旧と勝敗が最大。[S1][S8]

重ねすぎで 0 dBFS を超えてクリップしないよう、マスターは 1.0 より下げてヘッドルームを残す。[S9]

## Web Audio で守ること

- ページに `AudioContext` は1つ。作るのも resume するのも高い。[S2][S3]
- オートプレイ対策: 最初のユーザージェスチャ（SPACE / ENTER / タップ）の中で `resume()` する。ネットワーク待ちの *後* ではなく、ハンドラの先頭で同期的に始める。[S2][S9]
- 短い効果音は `HTMLAudioElement` より `fetch` + `decodeAudioData`。デコードは一度だけキャッシュし、再生ごとに新しい `AudioBufferSourceNode` を作る（source は1回しか `start` できない）。[S2][S9]
- ゲインは `gain.value` を直接叩かず、`linearRampToValueAtTime` / `setTargetAtTime` でランプする。瞬时の代入はクリックやジッパーノイズになる。[S9][S12]
- ユーザにミュート（または音量）を渡す。[S2]
- 大きなイベントではアンビエンスだけをダックする。予定されたイベントなら、速い下げ（timeConstant 約 0.04）と、イベント後の遅い戻し（約 0.35）をスケジュールする。UI と警告は下げない。[S13][S6]

## 004 での割り当て（lumina-sfx レシピ ID）

| イベント | レシピ | 理由 |
|---|---|---|
| 開始 | `small-vent-motor-startup` | 装置のモーター起動。工業デポの「動き出す」合図 |
| セル取得 | `magnetic-rail-ping`（3バリアント、±5%） | 電源セルらしい短い磁気/エネルギー感。ファンタジーのクリスタルチャイムは使わない |
| 搬入 | `workshop-panel-part-seated`（3バリアント） | 工房パネルに部品が収まる短い鉄の着座。連発しても重ならない長さ |
| ライン復旧 | `power-core-spool-up`（固定ピッチ、アンビエンスをダック） | 取得より大きく長い「電源が戻る」音 |
| 清掃機接触 | `service-truck-bumper-hits-steel-bollard` | 短い鋼の衝撃 |
| セルを落としたとき | 上記に `socket-tool-on-bench-drop-and-settle` を重ねる | 衝撃のテールとして部品が散る（レイヤーは別行為のときだけ [S0][S1]） |
| 残り30秒・10秒 | `relay-panel-brownout-warning`（固定、2回だけ） | 工場のリレー盤の電圧低下警告。繰り返しすぎない |
| 勝ち | `capacitor-charge-up` | セッション最大。電源系のチャージ |
| 負け | `hardware-mains-relay-power-off` | 本電源リレーが落ちる |
| 移動ループ | `mobile-crane-hydraulic-tension-hold-loop`（Opus、速度で RPM） | 接近パスバイの焼き込みがない保持ループ。ループ継ぎ目チェック済み |
| 部屋のベッド | `environmental-scrubber-bed-loop`（Opus、小さく常時、勝敗・復旧でダック） | 駅や風のフィールド録音（話し声・列車の心配）は使わず、設計された装置ベッド |

インストールは使った ID だけ。ワンショットは公式インストーラの WAV 3バリアント。長いループは 48kbps モノラル Opus 1本。`audio-helper.js` には MIT 表記を残した。

## 出典

- [S0] lumina-sfx SKILL.md / adapters/web-threejs / references/event-audio.md / menu-design.md / sound-design-cookbook.md（ローカル `/workspace/tools/lumina-sfx`）
- [S1] GameDesignerX, "Audio Is Design, Not Polish: A Sound Spec Your Small Team Can Actually Ship" (2026-09-27) https://gamedesignerx.com/blog/audio-is-design-not-polish-a-sound-spec-your-small-team-can-actually-ship
- [S2] MDN, "Web Audio API best practices" https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices
- [S3] MDN, AudioContext / W3C Web Audio 1.1（コンテキストは高価、文書あたり通常1つ、sticky activation） https://developer.mozilla.org/en-US/docs/Web/API/AudioContext https://www.w3.org/TR/webaudio-1.1/
- [S4] A Sound Effect, "How to maintain immersion (+ reduce repetition & listening fatigue) in game audio" https://www.asoundeffect.com/game-audio-immersion/
- [S5] FreeSoundLab, "Why your UI sounds feel exhausting after ten minutes" https://freesoundlab.com/en/guides/ui-click-fatigue-fixes
- [S6] Cotorano Audio, "Unity AudioMixer Groups: Route Each Sound Type to One Bus" https://bgm.cotorano.com/blog/unity-audiomixer-groups-sfx-music-ui-voice/
- [S7] SfxMaker, "How to Implement Sound Prioritization and Voice Limiting in Games" https://sfxmaker.org/blog/how-to-implement-sound-prioritization-and-voice-limiting-in-games.html
- [S8] Georgios Georgakis, "Final Audio Mix Optimisation & Bug Fixes" https://www.georgiosaudio.com/blog/Blog08_Final_Audio_Mix_Optimisation_&_Bug_Fixes
- [S9] Abid Ali, "When Ten Sound Buttons Play at Once" https://abidali671.hashnode.dev/when-ten-sound-buttons-play-at-once-voice-limits-choke-groups-and-a-master-compressor-with-the-web-audio-api
- [S10] Uppsala GAME / Babel, "Maximizing your Audio budget using pitch variation" (2018-03-01) https://babel.speldesign.uu.se/2018/03/01/2018-03-01-maximizing-your-audio-budget-using-pitch-variation/
- [S11] JSAM wiki, "9. Randomizing Sounds" https://github.com/jackyyang09/Simple-Unity-Audio-Manager/wiki/9.-Randomizing-Sounds
- [S12] MDN, `AudioParam.setTargetAtTime` https://developer.mozilla.org/en-US/docs/Web/API/AudioParam/setTargetAtTime
- [S13] kadcom, "Ducking: musik mengalah"（予定されたダック） https://bsw.kadcom.dev/webaudio/audio-untuk-game/ducking/
- [S14] Game Developer, "The Power of Pitch Shifting" https://www.gamedeveloper.com/audio/the-power-of-pitch-shifting
- [S15] FEE-420, Web Audio API notes https://alivedise.github.io/frontend-engineering-essentials/web-audio-api
