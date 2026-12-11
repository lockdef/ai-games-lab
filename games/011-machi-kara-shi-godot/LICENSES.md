# Licenses / notices（Godot版）

## Game code and newly written assets
All code, procedural models, shaders and UI in this folder were written for this project. The simulation in
`project/scripts/sim/` is a GDScript port of this repository's own `games/011-machi-kara-shi/game-core.js` and
`agents.mjs` (same authors, same rules). Nothing is copied from Micropolis (GPLv3, https://github.com/SimHacker/micropolis):
it was read to understand the SimCity Classic model, and every formula was re-derived in our own words in the three.js
build. The Math.hypot routine follows the algorithm of V8's builtin (BSD-style license, https://github.com/v8/v8) so that
the port matches the JavaScript numbers; it is a re-implementation in GDScript, not a copy of V8 code. No code is copied
from HKUDS Game-Anything (MIT); its public verification ideas were re-implemented small in `qa/`.

## Godot Engine
The Web export (`index.js`, `index.wasm`, `index.audio*.worklet.js`) is the official Godot Engine 4.7.2-stable
single-thread web template, MIT license, Copyright (c) 2014-present Godot Engine contributors, (c) 2007-2014 Juan
Linietsky, Ariel Manzur. https://godotengine.org/license/ — Godot also includes third-party components under their own
licenses (listed at https://github.com/godotengine/godot/blob/master/COPYRIGHT.txt).

## Fonts
Murecho, Zen Kaku Gothic New and Azeret Mono are SIL Open Font License 1.1 fonts. Their license texts are in
`project/fonts/OFL-*.txt`. The WOFF2 files are the subsets of the three.js build (made with fonttools from the licensed
TTFs, only the characters this game uses); `loader/Murecho-Black.woff2` is the same file for the loading card.

## Audio
All files in `project/sound/` are the three.js build's files, generated for this game with Stable Audio Open through
Audio Studio MCP on the project owner's machine. Credit: **Powered by Stability AI**. The Stability AI Community License
(https://stability.ai/community-license-agreement) applies to the model; the generated output is used here as game audio.

## 3D models
There are no downloaded or purchased models. Every building, tree, car, the terrain and the board are built in code in
`project/scripts/game/geo.gd` and `city_render.gd`.

## References
Photographs by Honjo Naoki and the games named in README.md were studied as method references only. No image, model or
sound from them is included.
