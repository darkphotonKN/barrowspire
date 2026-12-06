---
id: I-X2F2H-16
status: done
implements: FS-X2F2H
blocked_by: [I-X2F2H-12, "FS-6J5F3 §huts (the town's roof-lift building placeable in a field layout)", "FS-6J5F3 §residents (a talk-only field resident with a telling)"]
labels: []
title: "FS-X2F2H slice 16: Old Mosswick the hermit, talk-only, in his walk-in hut on the hermit's rise (game-service + game-client)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK).** Content on FS-6J5F3's hut and resident mechanisms: the hut, its
furnishings, Mosswick, his look and his lines. Art built in code; never blocks (contact sheet to
the owner after).

## What to Build

1. **The hut** (R81): an FS-6J5F3 hut on slice 12's reserved hermit's rise in the north: one room,
   a door gap facing open ground, roof lift on entry, a cot, a stool, a cold hearth, herbs from the
   beams.
2. **Old Mosswick** (R82): the Meadows' one resident, standing inside, never attacked or targeted.
3. **His telling** (R82, W9): role "Hermit of the Meadows" and the five passages exactly as R82, in
   FS-6J5F3's resident lines table (the town folk's `townLines.ts` way: *Go on* / *Farewell*, the
   last only *Farewell*, every telling from the first).
4. **His look** (R83): the town's layered human figure (ADR-0105) in his own outfit: old, long grey
   beard, patched moss-green hooded cloak over undyed wool, a walking staff. Baked in the bake tool.
5. **The hut's look** (R88): FS-6J5F3's building in a field-hut look: wattle-and-daub walls, low
   weathered thatch, one small window.
6. **Contact sheet** of Mosswick and the hut for the owner, after.

## Acceptance Criteria

- [ ] The Meadows' place holds the hut with its door facing open ground and reachable from the west arrival, and Mosswick inside it; no spawn point within 500 px and no den within 800 px of it (server test).
- [ ] Monsters never target Mosswick; a player's attack never hits him (server test).
- [ ] Talking to him shows his role and the five passages in order with *Go on* / *Farewell* (client test).
- [ ] The hut draws with the field-hut look and lifts its roof when the player steps in; Mosswick draws in his outfit.
- [ ] New sheets in the manifest with an `authored:` source.
- [ ] `make test` and the client checks: no new failures.

## Files expected

- `game-server/game-service/internal/game/meadows_map.go`, `meadows_map_test.go` (**hotspot**)
- FS-6J5F3's resident lines table (e.g. `game-client/src/scenes/townLines.ts` or a field sibling) + test
- `game-client/src/render/world/buildingLooks.ts` + test (the field-hut look)
- `game-client/tools/bake/page/characters/folk.js` / `cast.js`, `models/building.js`, `catalogue.js`, `public/art/*` (**shared hotspots**: rebake from the merged tree)

## Blocked By

- I-X2F2H-12: the map plan and the reserved rise.
- FS-6J5F3 §huts and §residents.

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §M R81–R83, §O R88; M2, W5, W9.

## TDD Approach

- RED: hut and resident on the Meadows' place, clearances, untargetable.
- RED: Mosswick's lines in the table.
- GREEN: placement, lines, looks.
