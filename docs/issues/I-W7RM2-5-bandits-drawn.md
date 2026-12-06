---
id: I-W7RM2-5
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-2]
labels: []
title: "FS-W7RM2 slice 5: bandits drawn by archetype and look, on their own `bandits` art group, the mercenary stand-in until it lands (game-client, presentation-only)"
---
Implements FS-W7RM2 §F (R31–R32)

**Lane: agent (AFK). Presentation-only: skips code-review.** How a bandit looks on the canvas.
The sheets themselves are slice 10 (art never blocks): until they land, every bandit draws the
mercenary whole figure, as the encounters' stand-in does. Brother Wend's folk sheet entry is
slice 9's.

## What to Build

1. **Archetypes drawn** (R31): `bandit_cutthroat`, `bandit_archer`, `bandit_brute` in the client's
   monster table (`src/render/creatures/monsters.ts`), each drawn from its own sheet by archetype
   and `look`, following `encounterLook`'s pattern: a look the client does not know draws as its
   archetype's first look (Edge States, `bandit_archer_c`). Size tiers: fodder 0.92x, the brute
   1.4x a player's height. Hostile nameplate and HP bar as every field hostile.
2. **The brute's elite look** (R31): the brute's sheet is already its elite look, so it draws as
   baked and never under the elite wash, though the wire marks it elite. Every other elite keeps
   the wash.
3. **The archer's shot** (R31): its `bone_arrow` projectile draws as the Bone Archer's arrow; no new
   effect, no new sound (Out of Scope: bandits play what `cutthroat` plays).
4. **The `bandits` group** (R32): a scene-scoped art group of the five bandit looks
   (`variantLooks` as `ENCOUNTER_ART` does), preloaded by the Road:
   `SCENE_ART.FieldScene.wayfarers_road` becomes `["wildlife", "bandits"]` (beside whatever group
   FS-6J5F3 draws residents from). Until the group is in, or if it fails to load, a bandit draws
   the mercenary whole figure and play is unaffected.

## Acceptance Criteria

- [x] Each bandit archetype maps to its sheet by look; an unknown look draws as the archetype's first (vitest).
- [x] Fodder bandits draw at 0.92x, the brute at 1.4x; the brute is never washed as elite, other elites still are.
- [x] A bandit archer's shot draws as the Bone Archer's arrow.
- [x] `SCENE_ART.FieldScene.wayfarers_road` lists `wildlife` and `bandits`; with the group absent or failed, bandits draw the stand-in (vitest).
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

## Files expected

- `game-client/src/render/creatures/monsters.ts` + test
- `game-client/src/render/art/sceneArt.ts` + `sceneArt.test.ts` (**hotspot**: `SCENE_ART`, the `bandits` group)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: only if the elite-wash skip or the group request lives there)

## Blocked By

- I-W7RM2-2: the Road's `SCENE_ART` entry and field id.
- Not blocked by I-W7RM2-4 or I-W7RM2-10: the archetype ids and looks are fixed by §D R15; the
  group id `bandits` must match slice 10's manifest group.

## Spec Reference

FS-W7RM2 §F R31–R32; User Stories 12, 13, 14, 26, 27; Acceptance Criteria 18; Edge States "The `bandits` group fails to load", "A server look the client does not know".

## TDD Approach

- RED: `monsterLook("bandit_archer", "c")` resolves to the archer's `a`; the brute is excluded from the elite wash.
- GREEN: the table entries, the group, the wash rule.
