---
id: I-X2F2H-14
status: done
implements: FS-X2F2H
blocked_by: []
labels: [ready-for-agent]
title: "FS-X2F2H slice 14: the hostile wolf and its elite, baked from the archer's wolf build (game-client art, presentation-only)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK). Presentation-only: skips code-review.** Built in code in the bake tool under
the guideline's field-wildlife clause, never sourced. **Art never blocks the chain:** the contact
sheet goes to the owner after, not as a gate.

> Coordination: other zone FSs bake into `cast.js`, `catalogue.js` and `public/art/manifest.json`
> in parallel. Rebake from the merged tree; never hand-merge manifest JSON.

## What to Build

1. **Re-use the archer's wolf build** (W8): parameterise `hound.js`'s build (tones, proportions,
   eyes, scars) so `hound()` stays exactly as it is and `wolf()` / `eliteWolf()` are options on the
   same build, never a copy.
2. **The wolf** (R90): leaner and rangier than the hound, a ragged ruff, the field-wildlife
   clause's warm desaturated hide (barrowBrown, barrowDeep, umber, charcoal; paler throat from the
   vellum mix), ember-red eyes as the one emissive. 8 directions; idle, walk (gallop), attack (a
   crouch held through the 0.35 s wind-up, lunge and snap, recovery), death (falls on its side,
   lies still, eyes go out, no gore). Fodder by the quadruped size rule.
3. **The elite**: bigger, a darker cape, a scarred muzzle, a torn ear.
4. **Register** `creature_wolf_base` / `creature_wolf_elite` in the `wildlife` group (so every field
   that loads wildlife has it, the Road included); `MONSTER_LOOKS.wolf` (fodder) with its `elite`
   sheet.
5. **Reads apart from the ally wolf** at game scale: ember eyes vs dark, warm brown vs grey-brown;
   the hostile plate and no ally ring do the rest.
6. **Contact sheet** for the owner: both sheets x 8 directions x 4 clips at game scale, beside the
   archer's wolf and the boar.

## Acceptance Criteria

- [ ] Both sheets in the manifest with an `authored:` source, 8 directions and the 4 clips, in the wildlife group (manifest tests).
- [ ] Both measure inside the fodder tier by the quadruped rule (test).
- [ ] `creature_hound_base` is byte-identical after the rebake, apart from atlas packing the manifest records.
- [ ] `monsterLook("wolf")` returns the wolf's look; an elite wolf draws the elite sheet.
- [ ] The contact sheet is handed to the owner (after the fact; not a gate).
- [ ] `npm test`, lint, `npx tsc --noEmit`: no new failures.

## Files expected

- `game-client/tools/bake/page/characters/hound.js` (parameterised), its test
- `game-client/tools/bake/page/characters/cast.js` (**shared hotspot**), `catalogue.js` if needed
- `game-client/public/art/creatures-*.png`, `manifest.json` (baked, additive; **shared hotspot**)
- `game-client/src/render/creatures/monsters.ts`, `monsters.test.ts`, `game-client/src/render/art/manifest.test.ts`

## Blocked By

None (the archetype string `wolf` is fixed by the FS; slice 13 sends it).

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §O R90–R91; M3, W8.

## TDD Approach

- RED: manifest test for the two sheets (directions, clips, source, group, size tier).
- RED: `monsterLook("wolf")` and the elite pick.
- GREEN: the parameterised build, bake, register.
