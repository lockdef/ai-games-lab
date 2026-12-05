# Shader finish benchmarks: Genshin Impact / Honkai: Star Rail / Arknights: Endfield → three.js (for 008 藍摺り夕釣り)

Purpose: the benchmark sets the FINISH bar (clean edges, controlled light, layered atmosphere, water that reads as depth),
not a restyle into anime. 008 keeps the aizuri-e palette (sumi #1e1f26, bero-ai #1d3557/#2f5d8a/#8fb3c9, paper #efe6d2, beni #b8322a ≤5%).
Reference screenshots: publisher App Store images, kept LOCAL ONLY in /workspace/shader-refs-local (never commit).

## Sources (human-written, read 2026-12-05)
- miHoYo, He Jia, Unite 2017 "次世代卡通渲染" (multi-channel 2D ramp, IBL ambient, high-precision outline, PCSS soft shadow, post FX): https://www.cnblogs.com/nafio/p/9137010.html (transcript; also https://mihoyo.fandom.com/wiki/Unite_2017_Shanghai)
- miHoYo, He Jia, Unite 2018 (Honkai 3rd mobile→PC): ramp per layer with hue/saturation shift in shadow, brush-stroke textures, fresnel rim masked by AO/shadow, planar reflection at ≤1/3 res + blur + normal-map distortion, bloom = threshold → 4 halving RTs with growing Gaussian, filmic tonemap in one pass: https://www.gameres.com/807189.html ; slides https://www.slideshare.net/slideshow/unite-tokyo-20183rd/100634607
- Hugh Cai, GDC 2021 "Genshin Impact: Crafting an Anime-Style Open World" (hand-painted light-direction face shadow masks, characters forward / scene deferred, all lights dynamic, artist-authored animated cloud gradient maps, terrain tint): https://www.gdcvault.com/play/1027539 , video https://www.youtube.com/watch?v=-JFyAdI_rO8 , JP report https://www.4gamer.net/games/486/G048621/20210724002/
- Reverse-engineering write-ups (Genshin): ramp sampled with smoothstep(0,0.5,halfLambert) so the lit side is one flat colour and the transition lives in the shadow half; ILM alpha selects the ramp row (skin/silk/metal/soft/hard); day/night ramp halves; screen-space equal-width depth rim; back-face outline with smoothed normals stored in tangents, width ×clip.w so it is constant on screen: https://juejin.cn/post/7080794092669681695 , https://www.cnblogs.com/IslandZ/p/17608128.html ; SDF face shadow: https://noirccc.net/blog/posts/33
- Genshin pipeline analysis (deferred scene, Hi-Z, SSR+cubemap, planar SSR on water, SH sky light, cloud shadows as decals, raymarched mist): https://blog.kelu.org/japanese/2021/07/26/mhy.html
- Bilibili reverse projects: Genshin day/night sky atmospheric scattering + cloud transmission https://www.bilibili.com/video/BV1Bz4y1L7Te/ (project https://github.com/xuetaolu/URP_ASE_Tutorial); Genshin water: SSR, caustics, shoreline foam https://www.bilibili.com/video/BV1bk4y1F75m/
- Honkai: Star Rail: I found NO official Unite 2023 URP toon talk (searched EN/CN). Credible fan replication: https://github.com/SaberZG/StarRailNPRShader (smoothed normals in tangents, Unite-2018-style bloom, custom ACES); comparison article https://xmohe.com/techie/special/unity-anime-shader/21-honkai-vs-genshin
- Arknights: Endfield (Hypergryph): hybrid PBR+NPR, "absorb PBR's material strengths with moderate artistic control", painterly treatment on textures, adaptive character lighting (light intensity / ratio / saturation follow the environment): developer briefing https://automaton-media.com/articles/reportjp/endfield-20251111-365573/ ; Unite Seoul 2026 (Honghui Fei: ECS, unified culling, C++ render pipeline) https://www.invenglobal.com/articles/24006/ ; 4Gamer interview translation https://www.reddit.com/r/Endfield/comments/1oup2wr/
- Guilty Gear Xrd, Junya Motomura GDC 2015 ("kill everything 3D", step threshold + vertex-colour offset, inverted hull with per-vertex width): https://www.ggxrd.com/Motomura_Junya_GuiltyGearXrd.pdf
- Okami outline = inverted hull with jittered normals, paper overlay: https://tastywithpasta.wordpress.com/2013/01/08/okamid/
- Sable / Moebius post outline (Sobel on depth+normal, depth weighted): https://blog.maximeheckel.com/posts/moebius-style-post-processing/
- Toon water (depth-fade colour, noise cutoff ripples, depth-based foam with AA smoothstep): https://roystan.net/articles/toon-water/
- Ukiyo-e print rules (bokashi per pixel with wandering edge, misregistration 1.5–2.5 px per block, woodgrain/baren mottling, paper is the white, mist as flat rounded bands): https://github.com/lemomo-ai/lemo-opuscar/blob/main/styles/ukiyoe/STYLE.md

## What carries over to three.js (WebGL2, r170), mapped to 008
1. Ramp lighting: a 2D ramp DataTexture (rows: sea, land, wood, paper-objects; day half / dusk-night half). Sample x = smoothstep(0,0.5,halfLambert) → lit side flat, shading only in the shadow half; shadow rows shift hue toward bero-ai, not toward grey.
2. Controlled shadow: no PCF mush. Hard ramp step + optional painted mask; boats/torii cast a flat shape shadow (projected silhouette quad) not a shadow map.
3. Rim: screen-space equal-width depth rim (offset UV along view normal, compare depth) in paper colour on sumi silhouettes at dusk; masked so it never glows.
4. Outline pass: keep the inverted hull (Okami/GGXrd) with smoothed normals and width×clip.w (constant px); add a cheap depth-edge (Sobel on depth only) post pass for far silhouettes, grey and thinner with distance.
5. Sky: per-pixel bokashi (ichimonji-bokashi top band, beni horizon band) with a wandering edge; clouds as artist gradient-map bands (Genshin's cloud gradient maps) not noise fog; day→dusk→night via ramp rows.
6. Atmosphere: height+distance fog that steps in bands (suyari-gasumi), colour from the sky ramp, never grey.
7. Water: depth-fade colour from the shallow/deep ramp (Roystan), noise-cutoff ripple lines in paper colour, foam = paper left unprinted around hull/float/shore, faint planar-ish reflection of Fuji/torii by mirroring the sky ramp (no extra render target on mobile).
8. Bloom: if any, threshold only on beni lantern/sun, 1/4 res, strength tiny; house rule: no glow look → default OFF, verify by eye.
9. Grading: one final LUT-like pass: paper-white point, sumi black point, slight print misregistration (beni block offset 1–2 px), paper grain + baren mottling multiplied in; AgX stays.
10. Endfield finish: clean edges and material separation (wood vs lacquer vs paper vs water) by roughness-like ramp choice; nothing muddy; consistent light ratio between boat and scene.

## Perf guard
- Desktop budget: ≤ 100 draw calls, mobile (390×844, q=low) ≤ 80; no new full-res render targets on mobile; any post pass at q=low must be ≤ 1 extra full-screen pass.
