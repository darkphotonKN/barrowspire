---
id: I-T1V3G-4
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1, I-T1V3G-3]
labels: []
title: "FS-T1V3G slice 4: the Fen looks like a haunted swamp: bog water, boardwalks, drowned trees, mist and wisp lights (game-client, PRESENTATION-ONLY)"
---
Implements FS-T1V3G §C (R18–R25, R31), §F R38

**Lane: agent (AFK). Presentation-only: skips /code-review.**

## What to Build

1. **`FEN_LOOK`** in `fieldLook.ts` (R19, R23): `FEN_AMBIENT` (darker and greener than the
   Forest's, from tokens), peat-mud ground (outdoor dirt, tinted, trodden), the thicker lower
   green-grey mist, the bog-black edge tint. Held to the readability floor like every look.
2. **Dressing by kind** (R20, R22, R24): `water` keep-outs drawn as `ground_bog_water` with a soft
   mud blend and reeds along their edges, no wall face; `ruin` keep-outs as broken chapel-wall
   pieces (`chapel_wall_*`, no roof) fitted to the rect; unkinded keep-outs as dead stands of
   `tree_dead`, `tree_dead_snag` (wet-dark tint) and `tree_drowned` through `treeStands`.
3. **From the dressing golden** (R6, R21, R23, R25): import `fenDressing.golden.json`; lay each
   boardwalk strip in `ground_planks` re-tinted grey-green along its axis; a `wisp` with its light
   pool and a slow bob at each wisp point; the grave rows (`grave_mound`, `graveyard_wall`,
   `grave_flowers`, tinted wet); Hollowmere's drowned houses (`roof_ridge` re-tinted, wall stumps)
   standing in the water; the fallen bell by the chapel.
4. **Verges** (R31): reeds, toadstools, fallen logs, stumps, bone piles along boardwalks and mud
   banks at the Forest's density per length.
5. **Scene art** (R28): `SCENE_ART.FieldScene.forlorn_fen` = `["fodder", "forest", "fen", "fen_dead"]`
   (`fen_dead` may be empty of sheets until slice 5; the coverage test allows it or slice 5 adds it).
6. **Removal** (R38): `FOREST_LOOK`, `FOREST_AMBIENT` if unused, and Forest-only planning
   (`forestStatics`, `forest.fixture.ts`) unless reused; keep `treeStands`, the verge planner, the
   mist effect and the `forest` bake group.

## Acceptance Criteria

- [ ] `world_entered { field: "forlorn_fen" }` draws the Fen look; `FOREST_LOOK` is gone.
- [ ] Water keep-outs show bog water with reeds, no wall faces; ruin keep-outs broken chapel walls; others dead and drowned trees (vitest on the plan).
- [ ] Every golden boardwalk strip is laid, along its axis; every wisp point has a wisp and a necrotic light (vitest holds the plan to the golden).
- [ ] The Fen's ambient and ground pass the readability floor test; markers keep the field outline.
- [ ] Two clients plan identical dressing (deterministic hash).
- [ ] Browser check: walk the Fen from the Landing to the Drowned Chapel; screenshot for the owner.
- [ ] `npm test`, lint, `npx tsc --noEmit`: no new failures.

## Files expected

- `game-client/src/render/world/fieldLook.ts` + test, `src/render/lighting/lighting.ts` (+ test)
- `game-client/src/render/world/fenDressing.ts` (new) + test, `fieldDressing.ts` (**shared** with X2F2H / W7RM2 dressing by kind), `treeStands.ts`, `ground.ts`
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: JMQ16 §H, 6J5F3 and every zone look touch it)
- `game-client/src/render/art/sceneArt.ts` + test
- `game-client/src/render/world/forestDressing.ts`, `forest.fixture.ts` (removed or retargeted), `src/render/world/index.ts`

## Blocked By

I-T1V3G-1 (the Fen id, its keep-out kinds and the dressing golden), I-T1V3G-3 (the `fen` sheets;
the stand-in loader covers a missing sheet if the bake lags).

## Spec Reference

FS-T1V3G §C R18–R25, R28, R31; §F R38; stories 2, 14, 24.
