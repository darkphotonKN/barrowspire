---
id: I-J08ZC-10
status: open
implements: FS-J08ZC
blocked_by: [I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 10: grey crags, dead pines and a mountain wall north of the Barrens (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §D R22–R26 (Greywold Barrens row of R25)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Draws stand-ins for any new sheet that is not baked yet; never waits on a bake issue.

## What to Build

Fill the Greywold Barrens' edge kit in `render/world/edgeKits/barrens.ts`, the empty file I-J08ZC-4
seeded and already registered. Use the pieces in FS-J08ZC R25's Greywold Barrens row: the sheet, the stand-in
where the sheet is new, weights, bands (`thicket` / `wild`), `low` and `flat` marks, clustering and
any `BARROW_HEX` tint (R26, ADR-0116). Only sheets in the Greywold Barrens' loaded groups (`SCENE_ART`, plus
the resident `nature` and `forest`) or stand-ins for new ones.

Crags are `wild_crag` (stand-in `rock` under the Barrens' grey). The north edge carries the mountain
wall as a kit **run** of `wild_mountain` (stand-in: a close rank of `wild_crag`, then `rock`),
unbroken but for a gate's corridor, all until I-J08ZC-2 lands. The pieces lean cold (ADR-0116).

## Acceptance Criteria

- [ ] The Greywold Barrens' kit matches its R25 row. Every sheet is loaded for that world or is a new sheet
      with a loaded stand-in (test).
- [ ] The planner's property tests pass for the Greywold Barrens with this kit: determinism, thicket
      coverage outside gate corridors, cap, `WILD_SHOWN_MAX`, and the south/east occlusion rule
      (R13) with stand-in frame sizes and with baked ones where they exist.
- [ ] The north edge's run is laid unbroken but for corridors, with stand-ins while unbaked.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/barrens.ts` + `barrens.test.ts` (this issue's alone)

## Blocked By

I-J08ZC-4 (the planner, the registry and the seeded kit file).

## Spec Reference

FS-J08ZC §D R22–R26 (Greywold Barrens row); R13 for its south and east edges; User Stories 12, 13.
