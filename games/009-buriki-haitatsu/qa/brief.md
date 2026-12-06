# QA brief — ブリキの配達便

R01 必要ファイルがそろい、import map・GLB・フォントが読め、console errorがない。
R02 タイトルが「ブリキの配達便 / TIN TOY DELIVERY」「はじめる」「あそびかた」を昭和玩具箱カード風に表示する。
R03 SPACE長押しで鍵が回り、巻き数0..8の magnitude gauge と「ちょい/なか/いっぱい」が出る。音イベント名はwind_tick/wind_full。
R04 8回転+0.35秒で「巻きすぎ！」、短く滑走し3秒ロスになる。
R05 離すと走り、舵取りは reversible、速度が高いほど舵効きが弱い。
R06 届け先は1件active+2件upcoming。円内停止で「おとどけ！」、中央で「ぴったり！」。短い巻きが必要。
R07 家・柵・木にぶつかると bump-and-go、ブリキの鶏と独楽が動く障害物になる。
R08 テーブル端で「落っこちた…」、3秒ロス、最後の停止点へ戻る。
R09 120秒後に result card: おとどけ数/ぴったり/落下/点数/ベスト/rank/もう一度/タイトルへ。
R10 デスクトップ键・M mute・モバイル左右/大きな鍵ボタンが動く。
R11 昭和ブリキ印刷、木目テーブル、読める落下端、接触影、pressed-edge highlight、前景/町/背景の3層がある。
R12 LOWで120 draw calls未満・300k triangles未満。DPR/影サイズ/AUTO降下がある。
R13 game-coreがpure/seeded/deterministicで、competent botは配達でき、overwind/fallに到達できる。
R14 無音ビルドでもaudio.jsが欠損ファイルを許容し、event APIとmixdown log、record modeが動く。
R15 window.__qa.setState(title/play/winding/deliver/fall/result)、?state、両サイズJPEG、layout scan、evidenceがそろう。
