---
id: I-J08ZC-7
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 7: dead trees, reeds and black pools past the Fen's edge (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §D R22–R26 (Forlorn Fen row of R25)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Draws stand-ins for any new sheet that is not baked yet; never waits on a bake issue.

## What to Build

Fill the Forlorn Fen's edge kit in `render/world/edgeKits/fen.ts`, the empty file I-J08ZC-4
seeded and already registered. Use the pieces in FS-J08ZC R25's Forlorn Fen row: the sheet, the stand-in
where the sheet is new, weights, bands (`thicket` / `wild`), `low` and `flat` marks, clustering and
any `BARROW_HEX` tint (R26, ADR-0116). Only sheets in the Forlorn Fen's loaded groups (`SCENE_ART`, plus
the resident `nature` and `forest`) or stand-ins for new ones.

The black pools are flat overlay patches of the Fen's own water material (R9; I-J08ZC-4's patch
kind). Read the material from `FEN_LOOK`/`fenDressing.ts` without changing either.

## Acceptance Criteria

- [ ] The Forlorn Fen's kit matches its R25 row. Every sheet is loaded for that world or is a new sheet
      with a loaded stand-in (test).
- [ ] The planner's property tests pass for the Forlorn Fen with this kit: determinism, thicket
      coverage outside gate corridors, cap, `WILD_SHOWN_MAX`, and the south/east occlusion rule
      (R13) with stand-in frame sizes and with baked ones where they exist.
- [ ] Black pools are flat patches of the Fen's water, never sprites, and never on a gate road.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/edgeKits/fen.ts` + `fen.test.ts` (this issue's alone)

## Blocked By

I-J08ZC-4 (the planner, the registry and the seeded kit file).

## Spec Reference

FS-J08ZC §D R22–R26 (Forlorn Fen row); R13 for its south and east edges; User Stories 9, 13.
