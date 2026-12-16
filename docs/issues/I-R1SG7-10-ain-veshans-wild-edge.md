---
id: I-R1SG7-10
status: open
implements: FS-R1SG7
blocked_by: [I-J08ZC-4, I-R1SG7-6]
labels: []
title: "FS-R1SG7 slice 10: Ain Veshan's wild edge, sandstone cliffs ringing the hollow, palms at their foot (game-client)"
---
Implements FS-R1SG7 §I R39–R40

**Lane: agent (AFK). `/code-review` on** (this FS's rule, though the slice is presentation).
Nothing here edits FS-J08ZC.

## What to Build

- `render/world/edgeKits/ain_veshan.ts`: FS-J08ZC R25's row: `wild_cliff` (stand-in `desert_outcrop`)
  as a **run on every side**, `desert_palm` at the cliffs' foot; the ground runs on in the town's sand.
  The north gate on the edge keeps its corridor (FS-J08ZC R14).
- One entry in `render/world/edgeKits/index.ts`.
- `wilds_sandstone` in `SCENE_ART.FieldScene.ain_veshan`.

## Acceptance Criteria

- [ ] The registry maps `ain_veshan` to its kit; the kit matches FS-J08ZC R25's row (kit test).
- [ ] A plan over 3200 × 2400 with the town's gate: runs on all four sides, broken only by the north gate's corridor; palms at their foot; no foot inside the map.
- [ ] `wilds_sandstone` is in the town's `SCENE_ART` line; coverage passes.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/ain_veshan.ts` (new) + test
- `game-client/src/render/world/edgeKits/index.ts` (**shared** with the J08ZC kit slices: one line)
- `game-client/src/render/art/sceneArt.ts` (**shared**: the town's line)

## Blocked By

I-J08ZC-4 (the planner, `EdgeKit` and the registry) and I-R1SG7-6 (`ain_veshan` in `FieldId` and its
`SCENE_ART` line, which the registry and this group need).

## Spec Reference

FS-R1SG7 §I R39–R40; FS-J08ZC R14, R22–R25, R28; User Story 27.
