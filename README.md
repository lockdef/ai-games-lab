# AI Games Lab

AI Games Reporter が毎日書く、AIゲーム制作の技術記事を読んで、Devin（Cognition の SWE エージェント）にミニゲームを作らせるための公開リポジトリです。

各ゲームは `games/001-<slug>/` のような専用フォルダに置き、記事番号と適用した手法をそのフォルダの README に記します。ブラウザだけで遊べる HTML / JS を基本とし、ビルド手順は不要です。

## 遊べるゲーム

1. [Ink Dodge（インクドッジ）](games/001-neon-dodge/) — 技術記事 vol.1 の「AIに試遊させて直すループ（試遊→判定→診断→修正）」を適用
2. [灯籠ながし / Lantern Drift](games/002-lantern-drift/) — three.js の3Dピクセルアート（t3ssel8r / David Holland 系の手法）。AI試遊ループも適用
3. [切り絵くずし / Kirie Breaker](games/003-kirie-breaker/) — three.js の切り絵シャドーボックス（紙の積層＋影）のブロックくずし。技術記事 vol.2「Agent Skillsでゲーム開発エージェントを専門家にする」の ④ Juice Skills（SKILL.md → ワンコール演出API）を適用
4. [搬送ライン復旧 / DEPOT RESTORE](games/004-depot-restore/) — Blender で YouTube チュートリアル準拠にモデリングした工業プロップ18点（glTF）× three.js の終末地（Arknights: Endfield）風トゥーン。2階調＋青寄りの影・背面リム・反転ハル輪郭・ベイクAO
5. [ミルフィのバズさんぽ](games/005-buzz-stroll/) — 人型アバター Milfy（©有坂みと、VRM・非公開の環境でのみ配信）が主役の三人称3D。Talos-II 前哨で ◆いいねを集めて UPLINK 投稿、炎上くんは上から踏める。桜井スキル（リスクと報酬・あと○）＋終末地風の工業ヤード／セル調。記事 vol.2 ② の platformer / camera 手順書も継続
6. [ハロー・タクティクス](games/006-halo-tactics/) — 同じく Milfy（©有坂みと、モデルは非同梱）主役。学園都市の交差点で遮蔽と JUST GUARD、時間回復する Cost で EX を撃つカバーシューター。ブルーアーカイブ調のハイキーな街とUIの画風研究（非公式、商標・公式アセットなし）
7. [ミルフィ・スカイカービング](games/007-sky-carve/) — Milfy（©有坂みと、モデルは非同梱）がホバーボードで崖上のサーキットを3周するタイムアタック。ドリフトでためて離してブースト。PBR（Poly Haven CC0 を Krita＋kritapilot で加工、KTX2）× HDRI × N8AO/Bloom/AgX のハイフィデリティな世界に MToon キャラ（原神型）。M2 Max で画質ティアを実測
8. [藍摺り夕釣り](games/008-aizuri-angler/) — 夕暮れの湾で小舟から釣る3D釣りゲーム（約3分）。アタリとちょんちょんを見分けてアワセ、テンションを保って取り込む。大物は夕マヅメ（時合）だけ。藍摺絵（ベロ藍の浮世絵）を一文字ぼかし・墨線・和紙・見当ずれで再現。技術記事 vol.3 の検証ハーネス（brief の各行を証拠で built/missing/broken/未確認 判定、`qa/handoff.md`）を同梱
9. [ブリキの配達便](games/009-buriki-haitatsu/) — 昭和のブリキ玩具のトラックをぜんまいで走らせ、街の家へ荷物を届ける3D配達ゲーム（約2分）。長押しで巻いて離すと走り出す。ブリキ印刷（リトグラフ）の質感をBlender自作モデル＋UV印刷で再現。技術記事 vol.4（blender-skills）の素材QAゲートを適用。効果音とBGMはStable Audio製（Powered by Stability AI）
10. [砂丘物見](games/010-sakyu-monomi/) — 冬の鳥取砂丘のような海辺で、物見番として竹の堆砂垣と草を置き、三季の風から集落・らっきょう畑・道を守る3D学習ゲーム（約2分）。砂は Werner（1995）の砂丘セルオートマトンで動く。Journey の砂シェーディング（Zucconi の分解）を冬の鳥取の実色で再現。技術記事 vol.6 の Game-Anything（知識を判定ルールに埋め込み、6つの検証で確かめる）を適用。効果音とBGMはStable Audio製（Powered by Stability AI）
11. [町から市へ](games/011-machi-kara-shi/) — 川の河口の鷺ノ浦町の町長になり、12年で人口5万人（地方自治法第8条の市の第一条件）をめざす1画面の街づくり（6〜12分）。道路・住宅地・商業地・工業地・発電所・税率、季節風で風下へ流れる公害、決算と市制施行。SimCity Classic（Micropolis）を読むだけで学び、式は自作。本城直季『small planet』風のティルトシフト（深度で決める逆あおりのピント帯）で町をミニチュア写真のように見せる。モデルはすべてコードで自作。効果音とBGMはStable Audio製（Powered by Stability AI）
12. [町から市へ（Godot版）](games/011-machi-kara-shi-godot/) — 11番の「町から市へ」を Godot 4.7.2 で作り直した別版（three.js 版はそのまま）。ルールとバランスは同じで、シミュレーションは JS と毎月の全状態までビット単位で一致。Godot の3D・自前の光の計算・サブビューポートで組んだ深度のティルトシフト・Control の UI で、visual2 の画面と UI を作り直した。GitHub Pages で動くスレッドなしの Web 書き出し。スマホのタッチにも対応。効果音とBGMはStable Audio製（Powered by Stability AI）

GitHub Pages でのプレイURL:

- ラボ入口: https://lockdef.github.io/ai-games-lab/
- Ink Dodge: https://lockdef.github.io/ai-games-lab/games/001-neon-dodge/

## ビジュアル手法ナレッジ

調べた見た目の手法は [knowledge/visual/](knowledge/visual/) に1手法1ファイルで蓄積しています。

## レポート

新しい順。

1. [2026-12-12｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-12](reports/2026-12-12/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-12/
2. [2026-12-11｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-11](reports/2026-12-11/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-11/
3. [2026-12-10｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-10](reports/2026-12-10/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-10/
4. [2026-12-09｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-09](reports/2026-12-09/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-09/
5. [2026-12-08｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-08](reports/2026-12-08/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-08/
6. [2026-12-07｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-07](reports/2026-12-07/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-07/
7. [2026-12-06｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-06](reports/2026-12-06/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-06/
8. [2026-12-05｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-05](reports/2026-12-05/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-05/
9. [2026-12-04｜AIエージェント×ゲーム開発 ビジュアルレポート 2026-12-04](reports/2026-12-04/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-04/
10. [2026-12-03｜AIエージェント×ゲーム開発 ビジュアルレポート vol.1](reports/2026-12-03/) — https://lockdef.github.io/ai-games-lab/reports/2026-12-03/

## 技術記事

新しい順。

1. [2026-12-12｜技術記事 vol.10｜エフェクトを「テキスト1枚」でAIに作らせる：Godot 4 の Sparkwright](articles/2026-12-12-sparkwright-godot-vfx-agent/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-12-sparkwright-godot-vfx-agent/
2. [2026-12-11｜技術記事 vol.9｜「作る→確かめる→出す」を1本で：ゲーム制作エージェント OpenGame](articles/2026-12-11-opengame-remix-playtest-agent/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-11-opengame-remix-playtest-agent/
3. [2026-12-10｜技術記事 vol.8｜イラスト1枚からVRMアバターへ：エージェントで回す「きゃらくる」](articles/2026-12-10-charakuru-vrm-agent-pipeline/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-10-charakuru-vrm-agent-pipeline/
4. [2026-12-09｜技術記事 vol.7｜4枚のドット絵を「回せる3D」に：sprite-stacking スキル](articles/2026-12-09-sprite-stacking-agent-skill/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-09-sprite-stacking-agent-skill/
5. [2026-12-08｜技術記事 vol.6｜学びたいことを「遊べるゲーム」に：Game-Anything](articles/2026-12-08-game-anything-learning-games/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-08-game-anything-learning-games/
6. [2026-12-07｜技術記事 vol.5｜Blenderなしで3Dを作る：AI専用モデラー Forma](articles/2026-12-07-forma-agent-3d-modeling/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-07-forma-agent-3d-modeling/
7. [2026-12-06｜技術記事 vol.4｜Blenderを「エージェントの手」にする：blender-skills 28本](articles/2026-12-06-blender-agent-skills/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-06-blender-agent-skills/
8. [2026-12-05｜技術記事 vol.3｜「できました」を証拠で確かめる：AIゲーム制作の検証ハーネス](articles/2026-12-05-evidence-qa-harness/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-05-evidence-qa-harness/
9. [2026-12-04｜技術記事 vol.2｜Agent Skillsでゲーム開発エージェントを「専門家」にする](articles/2026-12-04-agent-skills-gamedev/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-04-agent-skills-gamedev/
10. [2026-12-03｜技術記事 vol.1｜AIエージェントでゲームを作る実践ガイド](articles/2026-12-03-ai-agent-game-dev-guide/) — https://lockdef.github.io/ai-games-lab/articles/2026-12-03-ai-agent-game-dev-guide/

## このリポジトリの方針

- ゲーム本体は Devin CLI（モデル SWE-2.1）がローカルに書き出し、チェックを通したものだけを載せます
- 各ゲームには `check.sh`（構文チェック、headless の AI 試遊、スモークテスト）を付けます

## ライセンス

各ゲームフォルダに別途記載がない限り、このリポジトリのオリジナルコードは学習・改変・再配布に自由に使ってかまいません。

## 公開について（このリポジトリに入れないもの）

- ライセンス制限のあるアバターデータ（VRM / VRMA / FBX、Milfy など）は入れません。`private-assets/` と `*.vrm` などは `.gitignore` 済みで、ゲームは読めないときは代役キャラで動きます。
- 秘密情報（トークン・`.env`）、プライベートネットワークのURL、ローカルの絶対パスも入れません。
- コミット前に `scripts/public-guard.sh` を実行して、上のものが混ざっていないことを確かめます。
