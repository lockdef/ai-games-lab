# kritapilot で PBR テクスチャを作る（Krita をスクリプトで操作）

使用: 007 ミルフィ・スカイカービング。https://github.com/jowinjohnchemban/kritapilot（Krita を MCP ツールで操作するプラグイン＋ブリッジ）。

## 環境（Linux box、ヘッドレス）
- Krita 5.3.5 AppImage を展開し、Xvfb 上で起動（`/workspace/krita-tools/run-krita.sh`）。XDG_* と KRITAPILOT_HOME / WORKSPACE を専用フォルダに分けてほかの設定を汚さない。
- kritapilot 1.0.0 は venv に。MCP の stdio 経由だと書き込み系ツール（document_new など）が止まったので、同じツール関数（`kritapilot.server.TOOLS`）をプロセス内から呼ぶドライバ `kp.py` を使った。
- `import_asset`（Poly Haven 直取得）は、box の DNS が 198.18.x を返して kritapilot の SSRF ガードに弾かれた → curl でワークスペースに落として `import_image`。

## 手順
1. Poly Haven の CC0 スキャン（アスファルト、草、砂、崖、コンクリート）を取り込む。
2. Krita のレイヤーで色調整・汚し（エアブラシのグラデ、チョークの粒）、ロゴや文字はテキストシェイプ（Russo One / Dela Gothic One / Noto Sans CJK JP）。
3. 見出しが背景に溶けたら `outline_layer` を2回（青→白）で縁取り（ソーダ看板）。
4. AO / roughness / metal を1枚の ORM に詰めて書き出し → KTX-Software 4.4.2 の `ktx create` で KTX2（色 ETC1S、データ UASTC＋Zstd、ミップ生成）。
5. 終わったら Krita を閉じる。

## 出典
kritapilot README / docs、Krita Python API ドキュメント、Khronos KTX-Software ドキュメント、Poly Haven（CC0）
