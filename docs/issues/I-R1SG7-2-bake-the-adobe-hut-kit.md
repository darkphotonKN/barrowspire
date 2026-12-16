---
id: I-R1SG7-2
status: open
implements: FS-R1SG7
blocked_by: []
labels: [ready-for-agent]
title: "FS-R1SG7 slice 2: bake the adobe hut kit, walls and palm-thatch roof re-tinted from the town house, group adobe (game-client bake tool)"
---
Implements FS-R1SG7 §J R42

**Lane: agent (AFK). `/code-review` on.** Art never blocks: the town's huts draw in the timber town
look until this lands (§G R33). Baked once and accepted as baked; contact sheet to the end-of-run review.

## What to Build

The town house's pieces re-made over the **same geometry** in new materials (ADR-0117: a re-tint,
not a new model), on a new scene-scoped group **`adobe`**:

- walls: a sun-baked mud-plaster material over the timber frame, from the sand and ochre end of
  `BARROW`. Every piece the timber `WallSheets` names (back pieces, posts, the exterior pieces of
  `buildingSheets()`, the door heads), baked as `adobe_` + its timber name with the same kinds,
  variants, frame sizes and anchors, so the client's wall cutter lays them unchanged.
- roof: the town's `roof_` set cut the same way (as the chapel's slate set was, `chapelBuildingSheets`)
  in dry palm thatch, prefix `adobe_` (`adobe_roof_*`, `adobe_roof_gable_*`), so `planRoof` and
  `planGables` lay it unchanged. No chimney piece is needed (the town's roof set names `chimney: false`).

Reuse `models/building.js` / `models/town.js` builders with a material option rather than copying
them. Until the town's `SCENE_ART` line exists list `adobe` in `AWAITING_WORLD_ART`; else name it there.

## Acceptance Criteria

- [ ] Every timber wall, exterior, door-head and roof piece has an `adobe_` twin under group `adobe`,
      same kinds, variant counts, frame sizes and anchors (a bake test compares the two sets), each with
      its `authored:` source. No existing atlas page changes its bytes.
- [ ] `adobe` is in `AWAITING_WORLD_ART` or the town's `SCENE_ART` line; coverage passes.
- [ ] A contact sheet of one 240 × 240 adobe hut assembled (walls, door, roof) exists; path reported.
- [ ] Bake tool tests and the manifest test: no new failures; `npm test`, lint, fence, tsc: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/building.js`, `models/town.js` (a material option; no change to timber output)
- `game-client/tools/bake/page/materials.js` (the plaster and thatch materials)
- `game-client/tools/bake/page/catalogue.js` (**shared**: a block of its own)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**: rebake from the merged tree)
- `game-client/src/render/art/sceneArt.ts` (**shared**)

## Blocked By

None.

## Spec Reference

FS-R1SG7 §J R42, §G R33; User Stories 20, 34.

## TDD Approach

- RED: a bake test that every timber piece name has an `adobe_` twin with equal frame size and anchor.
- GREEN: the material option and the catalogue block.
