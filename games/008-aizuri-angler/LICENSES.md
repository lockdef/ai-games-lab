# Licenses and asset sources

## Code library

- three.js r170 (`../../shared/vendor/three.module.min.js`) — MIT License; vendored copy in the shared repository assets.

## Models

All 3D models and scene geometry are procedural three.js geometry created for this game in `main.js`: bay water plane, sky plane, Mount Fuji and snow cap, hills/headlands, pine trunks/needles, foreground pine branch, village/lighthouse, boats/sails, torii, player boat, basket, paper lantern, rod, fishing line, float, fish shadows, ripple rings, splash flecks, moon, stars, and geese. No downloaded, purchased, or third-party model files are used.

Licence: self-made for this project.

## Textures

No bitmap texture files are used. Paper grain, woodgrain, wave marks, pigment variation, print texture, and the small noise/grain data textures are generated procedurally in `print-shader.js`.

Licence: self-made for this project.

## Fonts

Subsetted font files in `fonts/`; licence text is in `fonts/OFL.txt`.

- `fonts/YujiSyuku-Regular.woff2` — Yuji Syuku, Kinuta Font Factory / Google Fonts, SIL Open Font License 1.1.
- `fonts/ShipporiMinchoB1-Medium.woff2` — Shippori Mincho B1 Medium, FONTDASU / Google Fonts, SIL Open Font License 1.1.
- `fonts/ShipporiMinchoB1-ExtraBold.woff2` — Shippori Mincho B1 ExtraBold, FONTDASU / Google Fonts, SIL Open Font License 1.1.
- `fonts/ZenAntique-Regular.woff2` — Zen Antique, Yoshimichi Ohmura / Google Fonts, SIL Open Font License 1.1.

## Sound

Logical sounds are stored as both `.ogg` and `.m4a` in `sound/`: `atari`, `awase`, `bgm`, `catch`, `catch_big`, `drag`, `nibble`, `reel`, `sea`, `snap`, `splash`, `ui`, and `wind`.

- `atari`, `awase`, `bgm`, `catch`, `catch_big`, `drag`, `nibble`, `reel`, `sea`, `snap`, `splash`, `ui` — generated locally for this game with Audio Studio MCP / Stable Audio 3; Stability AI Community License. The game displays “Powered by Stability AI”.
- `wind` — wind loop previously generated for game 007 with the same local Audio Studio MCP / Stable Audio 3 workflow, reused here; Stability AI Community License.

No third-party sound-effect library files are used.
