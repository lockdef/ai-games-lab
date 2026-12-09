# Licenses / notices

## Game code and newly written assets
All code, procedural models, shaders and UI in this folder were written for this project. Nothing is copied from Micropolis (GPLv3, https://github.com/SimHacker/micropolis): it was read to understand the SimCity Classic model, and every formula in `game-core.js` was re-derived and written in our own words. No code is copied from HKUDS Game-Anything (MIT, https://github.com/HKUDS/Game-Anything); its public verification ideas were re-implemented small in `qa/ga-checks.mjs` and `qa/harness.mjs`.

## three.js
three.js r170 is MIT licensed. Files are loaded from `../../shared/vendor/`; see that folder's license files.

## Fonts
Murecho, Zen Kaku Gothic New and Azeret Mono are SIL Open Font License 1.1 fonts. Their license texts are in `fonts/OFL-*.txt`. The WOFF2 files are subsets made with fonttools from the licensed TTFs (only the characters this game uses).

## Audio
All files in `sound/` were generated for this game with Stable Audio Open through Audio Studio MCP on the project owner's machine. Credit: **Powered by Stability AI**. The Stability AI Community License (https://stability.ai/community-license-agreement) applies to the model; the generated output is used here as game audio.

## 3D models
There are no downloaded or purchased models. Every building, tree, car and the terrain are built in code in `city-render.js`.

## References
Photographs by Honjo Naoki and the games named in README.md were studied as method references only. No image, model or sound from them is included.
