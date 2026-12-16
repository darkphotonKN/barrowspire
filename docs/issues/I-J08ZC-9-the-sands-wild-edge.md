---
id: I-J08ZC-9
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 9: high dunes, sandstone mesas and bones past the Sands' edge (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §D R22–R26 (Ashmar Sands row of R25)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Draws stand-ins for any new sheet that is not baked yet; never waits on a bake issue.

## What to Build

Fill the Ashmar Sands' edge kit in `render/world/edgeKits/sands.ts`, the empty file I-J08ZC-4
seeded and already registered. Use the pieces in FS-J08ZC R25's Ashmar Sands row: the sheet, the stand-in
where the sheet is new, weights, bands (`thicket` / `wild`), `low` and `flat` marks, clustering and
any `BARROW_HEX` tint (R26, ADR-0116). Only sheets in the Ashmar Sands' loaded groups (`SCENE_ART`, plus
the resident `nature` and `forest`) or stand-ins for new ones.

High dunes are `desert_dune` in overlapping ranks forming ridges. Mesas are `wild_mesa` (stand-in
`desert_outcrop`, wild band only) until I-J08ZC-1 lands. The Sands is roadless: its edge gates get
corridors with no road.

## Acceptance Criteria

- [ ] The Ashmar Sands' kit matches its R25 row. Every sheet is loaded for that world or is a new sheet
      with a loaded stand-in (test).
- [ ] The planner's property tests pass for the Ashmar Sands with this kit: determinism, thicket
      coverage outside gate corridors, cap, `WILD_SHOWN_MAX`, and the south/east occlusion rule
      (R13) with stand-in frame sizes and with baked ones where they exist.
- [ ] With `wild_mesa` unbaked, mesas draw `desert_outcrop`. Edge gates have empty corridors and
      no road.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/sands.ts` + `sands.test.ts` (this issue's alone)

## Blocked By

I-J08ZC-4 (the planner, the registry and the seeded kit file).

## Spec Reference

FS-J08ZC §D R22–R26 (Ashmar Sands row); R13 for its south and east edges; User Stories 11, 13, 16.
