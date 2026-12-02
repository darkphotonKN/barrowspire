---
id: I-2325V-10
status: done
implements: FS-2325V
blocked_by: []
labels: [ready-for-agent]
title: "FS-2325V change slice 10: the wizard's cast with a wind-up, the body leading, an arc and a follow-through (game-client bake keys; baked in I-JS7C8-7)"
---
Implements FS-2325V §Change: The class attacks move with weight and cut deep (R1, R4–R7)

**Lane: agent.** Bake keys and clip tests only; the wizard's atlas is baked once in I-JS7C8-7, which
carries the owner's contact-sheet approval (old `attack` beside the new). No hand-edited pixels.

## What to Build

`ATTACKS.cast` (`tools/bake/page/characters/clips.js`) re-keyed: 7 keys at 12 fps, the strike
(the thrust, the glow's peak) still key 3; the sceptre drawn back by the right shoulder with the
weight back, the pelvis turning into the thrust before the chest, the sceptre thrust toward the aim,
the free hand opening out, a follow-through and a recover.

## Acceptance Criteria

- [ ] Clip tests on the wizard's rig and style (`classStyles.js`), seen red against today's keys:
      a wind-up opposite the strike (the orb drawn back against the facing, the weight back);
      the pelvis reaching the strike's turn before the chest; the orb's path curved, no key-to-key
      step carrying most of it; the strike at key 3.
- [ ] No sceptre or tome sample inside the torso or head on any key of `attack`, `walk_attack`,
      `backpedal_attack`.
- [ ] 7 frames at 12 fps; `walk_attack` and `backpedal_attack` still as long.

## Blocked By

None

## Built (2026-11-12, agent)

Keyed in `clips.js` (the knight's `slash`, the wizard's `cast`, the mercenary's own `cut`), tested in
`classMotion.test.mjs` (seen red against today's keys first) and baked with the wizard's FS-JS7C8 re-bake;
the owner's approval rides on that slice's contact sheet.

> Status audit, 2026-12-02: shipped, later changed on purpose; checked against the code on main. tools/bake/page/characters/clips.js:616-634 (ATTACKS.cast, 7 keys, strike at key 3, wind-up, pelvis before chest); classMotion.test.mjs:923-975 (7 keys at 12 fps, wind-up opposite the thrust, pelvis before chest, curved orb path, free hand opens); :653 (carry out of body and head). Issue's own Built note 2026-11-12.
