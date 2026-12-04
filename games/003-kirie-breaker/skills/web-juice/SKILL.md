---
name: web-juice
description: Add layered, proportional game-feel feedback (hit-stop, trauma shake, flash, spring motion, particles, sound, floating text) to web and three.js games while preserving the target art style and accessibility.
---

# Web Juice Procedure

Use this skill whenever a web/three.js game needs impact, responsiveness, or "game feel". Do not apply every effect at maximum strength: small events get small feedback, big events get big feedback.

## 1. Make an event inventory

1. Read the game loop and list concrete gameplay events: light hits, heavy hits, player input contact, wall contact, damage, death, stage clear, UI hover/press.
2. Rank each event by importance and frequency. Frequent small events must remain subtle; rare events may be heavy.
3. Emit events from deterministic game logic as data (`type`, position, combo, severity). Rendering and audio consume events; logic never depends on juice.

## 2. Assign priority and feedback

- Light/contact event: tiny sound variation, small target motion, few particles, optional 0.02–0.04 s stop.
- Normal hit: hit-stop 0.05–0.08 s, trauma +0.3–0.4, local flash 0.04–0.08 s, spring nudge, moderate particles.
- Heavy hit / damage / kill: hit-stop 0.1–0.15 s (never above 0.2 s), trauma +0.5–0.6, denser particles, lower or stronger sound.
- Stage clear: slow motion 0.3x for about 0.5 s, staggered visual wave, brighter sound.
- UI buttons: hover scale 1.05, press scale 0.95.

## 3. Use one-call recipes

Bundle the chosen effects behind a small API so calls stay readable:

```js
Juice.hit(target, point, combo);
Juice.paddle(point);
Juice.wall(point);
Juice.hurt();
Juice.clear();
Juice.lose();
```

Expose primitives for tuning:

```js
Juice.shake.add(amount);
Juice.time.hitStop(seconds);
Juice.flash(target);
Juice.spring.nudge(target, vector);
Juice.burst(point, count);
Juice.sfx(name, pitch);
Juice.floatText(point, text);
```

## 4. Starting values table

| Effect | Starting values |
|---|---|
| Hit-stop | normal 0.05–0.08 s; heavy 0.1–0.15 s; absolute maximum 0.2 s |
| Trauma shake | light +0.2; normal hit +0.3–0.4; hurt/kill +0.5–0.6; very large +0.7 |
| Shake output | `shake = trauma^2`; smooth noise per axis; linear trauma decay |
| Flash | 0.04–0.08 s; local to the struck object, not a full white screen |
| Audio pitch | random 0.9–1.1; combo hits rise stepwise through a scale |
| Buttons | hover 1.05; press 0.95 |
| Slow motion | 0.3x for 0.5 s on stage clear |

## 5. Translate effects into the art style

Never paste generic white flashes, glowing particles, or rubbery squash onto a strong art direction. Translate each channel:

- Paper-cut: lamp flare behind paper, pivot rotation or sliding paper, cut-paper fragments, paper-strip numbers, filtered paper snips and woodblock/music-box sounds.
- Pixel art: 1–2 pixel displacement, palette-correct particles, sprite blink.
- 3D: material pulse, rigid recoil, debris matching the world materials.

Preserve silhouette and lighting rules. For paper, forbid squash-and-stretch and bending.

## 6. Camera shake implementation

Use trauma, not direct random shake:

1. Add trauma and clamp to [0,1].
2. Reduce trauma linearly over time.
3. Use `trauma * trauma` as amplitude.
4. Drive rotation primarily, with only tiny translation, using smooth periodic noise with different seeds/frequencies per axis.
5. Provide a shake-off accessibility option.

## 7. Accessibility and inspection

Every game using juice must include:

- Individual toggles for hit-stop, shake, flash, spring, particles, sound, floating text.
- A master intensity slider in the 0–1 range.
- Reduced/no shake and reduced/no flash settings, persisted in localStorage.
- A mute control.
- A way to disable all juice so the loss of feel can be experienced.

Pause or modal states cancel hit-stop. Cap particles and floating text to avoid clutter.
