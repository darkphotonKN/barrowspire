---
id: I-R1SG7-8
status: done
implements: FS-R1SG7
blocked_by: [I-R1SG7-6]
labels: []
title: "FS-R1SG7 slice 8: a field's huts may name their house look; Ain Veshan's in adobe with its own kit (game-client)"
---
Implements FS-R1SG7 §G R33

**Lane: agent (AFK). `/code-review` on.**

## What to Build

- `FIELD_HUTS` (`render/world/hutKit.ts`) gains an optional `look: TownHouseLook`; a `hutLookOf(field)`
  beside `hutKitOf`; `townBuildingsOnScene` takes an optional per-house look override, which
  `FieldScene.drawHuts` passes for its field. A field naming none keeps `townHouseLook` (timber), so
  the Meadows' and the Fen's huts draw exactly as before.
- `ADOBE_LOOK`: `adobe_` wall sheets (the timber `WallSheets` names with the `adobe_` prefix) and
  `{ prefix: "adobe_", chimney: false }`; while the `adobe` sheets are missing, the timber sheets and
  `roof_` set stand in (per piece, as the wall cutter's missing-sheet path does, or the whole look if
  simpler; state which).
- `VESHAN_HUT_KIT` from existing sheets (a flat `rug`, a `pot` with the water butt `barrel` as stand-in,
  a `stool`), against the back wall so the room's middle and the door lane stay clear.
- `FIELD_HUTS.ain_veshan = { kit: VESHAN_HUT_KIT, look: ADOBE_LOOK }`.

## Acceptance Criteria

- [ ] With the `adobe` sheets present the town's huts' walls and roof plan from `adobe_` names, no chimney; absent, the timber look (plan tests).
- [ ] The Meadows' and the Fen's huts plan exactly as before (existing tests unchanged).
- [ ] `VESHAN_HUT_KIT` leaves the room's middle and the door lane clear in a 240 × 240 hut for every door side.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/hutKit.ts` + `hutKit.test.ts`
- `game-client/src/scenes/townBuildings.ts` (the look override)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: `drawHuts` passes the look)
- `game-client/src/render/world/hubInteriors.ts` only if `TownHouseLook` needs exporting

## Blocked By

I-R1SG7-6 (`ain_veshan` in `FieldId`).

## Spec Reference

FS-R1SG7 §G R33, §J R42; User Stories 20, 21.

## TDD Approach

- RED: a plan test that an `ain_veshan` hut with `adobe_` sheets present names them, and the Meadows' hut does not.
- GREEN: the option, then the override plumbing.
