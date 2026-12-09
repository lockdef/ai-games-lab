# 砂丘物見 QA brief

- R01 起動時に console error がなく、モデル・音・字体が読める。
- R02 title が desktop/mobile で描画され、「はじめる」「砂丘ノート」「音」が見える。
- R03 plan/plan-ghost で予報・道具・配置ghost・実 shadowMap の風下ハッチが見える。
- R04 season で砂面が変化し、早送り・飛ばすが見える。
- R05 tally で資産別の砂かき杯数とふりかえりが見える。
- R06 result-win/result-loss が実コア由来で、優/可の画面差が 1% 以上ある。
- R07 CDP の実 key/touch で title→plan、season、restart、配置へ到達できる。
- R08 HIGH <90 draw calls/<300k tris、LOW <60 calls/<150k tris。
- R09 record mode が begin/start/step/audioLog/seams を返し、cut seam で transientCount=0。
- R10 ogg/m4a 28 音源が decodeAudioData できる。
- R11 NOTEXT でも action control に data-markと非文字SVGがあり、操作が300ms以内に画素を変える。
- R12 window.__env reset/legalActions/step/status が browser で動く。
- R13 8状態×2サイズの JPEG が 200KB以下・非空白・layout異常なし。
- R14 非UI canvas 画素の 80%以上が palette ΔE12以内。
- R15 Journey式×冬の鳥取らしさの最終判断は人の目。
