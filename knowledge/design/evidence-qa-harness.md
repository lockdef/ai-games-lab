# 検証ハーネス: brief の1行ずつを証拠で判定する（built / missing / broken / 未確認）

使用: 008 藍摺り夕釣り（2026-12-05）。元記事: AI Games Reporter 技術記事 vol.3「『できました』を証拠で確かめる：AIゲーム制作の検証ハーネス」。

## 調べたこと
- Claude Code Game Studios `/prototype`: 1ページの brief → 試作 → ヘッドレスブラウザで数回キーを押してエラーなく開き反応するか → 小さすぎ・重なり・画面外の文字、固まる画面を1回で直す → brief の各行を built / missing / broken、確認できなければ not assessed → 引き継ぎカードは「Not yet played by a person」で終わる。見た目が変わる変更は、起動して観察しスクショを `production/qa/evidence/` に残すまで閉じない。 https://github.com/Donchitos/Claude-Code-Game-Studios
- threejs-game-skills「Expected Evidence」: 実入力、Playwright スクショ、canvas の非空白ピクセル＋計測値（色のばらつき、輝度コントラスト、描画予算）、デスクトップ／モバイル、ボット試遊。状態フック `setState(name)`→`{state:name}` と `setPausedForScreenshot`、`evidence.json` に撮るべき組み合わせを先に宣言、runId を毎回新しく。「静止画面・仮置き・未検証スクショで高品質を名乗らない」。 https://github.com/majidmanzarpour/threejs-game-skills ／ manifest 仕様 https://github.com/majidmanzarpour/threejs-game-skills/blob/main/skills/threejs-game-director/references/evidence-manifest.md
- GameBench: Playability はほぼ満点でも要件の3割以上が抜けている。証拠がない項目は Unknown として点数から外す。 https://github.com/OpenDCAI/GameFactory-3A
- playwright-cli（エージェント向け、トークン効率重視）。 https://github.com/microsoft/playwright-cli

## このリポジトリでの実装（008）
- `qa/brief.md`（R01〜の要件行）→ `qa/harness.mjs`（依存ゼロ。システムの Chrome を raw CDP で headless 起動、swiftshader。Playwright も内部は CDP）→ `qa/evidence/<runId>/`（デスクトップ 1280×720 とモバイル 390×844、状態ごとの JPEG、画素メトリクス、evidence.json）→ `qa/handoff.md`（要件｜判定｜証拠｜どう確かめた｜推測したこと、最後の行は「まだ人は遊んでいません。」）。
- 画素チェックは `preserveDrawingBuffer` を使わず、render 直後の同じタスクで小さな 2D canvas に縮小して読む（three.js manual Tips）。
- 手触り・面白さ・音の聞こえ方は自動で測れないので「未確認」。built にしない。
- check.sh は broken / missing が1つでもあれば失敗。
