---
id: I-J08ZC-5
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 5: pine and oak woods and rocks round the town, keep clear of the hub's existing past-edge dressing, old trees on the same darkening (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §D R22–R26 (Hub row of R25)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Draws stand-ins for any new sheet that is not baked yet; never waits on a bake issue.

## What to Build

Fill the hub's edge kit in `render/world/edgeKits/hub.ts`, the empty file I-J08ZC-4
seeded and already registered. Use the pieces in FS-J08ZC R25's Hub row: the sheet, the stand-in
where the sheet is new, weights, bands (`thicket` / `wild`), `low` and `flat` marks, clustering and
any `BARROW_HEX` tint (R26, ADR-0116). Only sheets in the hub's loaded groups (`SCENE_ART`, plus
the resident `nature` and `forest`) or stand-ins for new ones.

Also the hub's own, since only this slice touches it:

- Build the hub's keep-clear rects for the planner (R15): `HUB_APRONS`, the Spire facade's footprint
  and drawn frame, the east road's fences, the daylight pool on the road east, and a tree's radius
  round each `HUB_BEYOND_EDGE` spot. Its gates are the west trail, the east road and the Spire.
- The `HUB_BEYOND_EDGE` trees take `wildDusk` in place of `EDGE_DUSK`, which goes (R31).

## Acceptance Criteria

- [ ] The hub's kit matches its R25 row. Every sheet is loaded for that world or is a new sheet
      with a loaded stand-in (test).
- [ ] The planner's property tests pass for the hub with this kit: determinism, thicket
      coverage outside gate corridors, cap, `WILD_SHOWN_MAX`, and the south/east occlusion rule
      (R13) with stand-in frame sizes and with baked ones where they exist.
- [ ] No standing foot falls in any hub keep-clear rect, and the facade's top is still never on
      screen (FS-0XMCP R16).
- [ ] `EDGE_DUSK` is gone, and the old trees are tinted by `wildDusk` (test on the tint helper).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/hub.ts` + `hub.test.ts` (this issue's alone)
- `game-client/src/render/world/hubKeepOut.ts` + test (the keep-clear rects)
- `game-client/src/scenes/HubScene.ts` (**hotspot**: `dressTheGates`' tint only)

## Blocked By

I-J08ZC-4 (the planner, the registry and the seeded kit file).

## Spec Reference

FS-J08ZC §D R22–R26 (Hub row); R13 for its south and east edges; User Stories 7, 13, 17.
