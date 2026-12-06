---
id: I-T1V3G-7
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1, I-6J5F3-2, I-6J5F3-3]
labels: []
title: "FS-T1V3G slice 7: Mother Silt the bog-witch talks in her stilt hut (game-service layout + game-client look and lines)"
---
Implements FS-T1V3G §C R26, §D (R33)

**Lane: agent (AFK).** Content on FS-6J5F3's hut and field-resident mechanisms.

## What to Build

1. **The hut** (R26): an FS-6J5F3 walk-in hut on the Fen's reserved mud island, door facing the
   boardwalk spur, raised on a plank platform with posts showing at its water edges; inside a lit
   small hearth, a stool, a shelf, a barrel.
2. **Mother Silt** (R33): the Fen's field resident inside by the hearth: the town's layered human
   figure, an old stooped woman, loose grey hair, peat-dark shawl, patched skirt, reed basket;
   talk-only, never targeted; her six lines cycling.

## Acceptance Criteria

- [ ] The hut's walls are in the Fen's keep-outs (budget still ≤ 200); its door is reachable from the arrival and faces open ground.
- [ ] Stepping inside lifts the roof; the hearth is lit inside only.
- [ ] Mother Silt is in state at her point, untargetable; talking in range cycles R33's six lines in order.
- [ ] No spawn point inside the hut or within the resident clearance (test).
- [ ] Her figure is on a contact sheet for the owner.
- [ ] `make test` and `npm test`, lint, `npx tsc --noEmit`: no new failures.

## Files expected

- `game-server/game-service/internal/game/fen_map.go` + test (**hotspot**)
- the resident-lines and building-look files FS-6J5F3 names (**shared** with Mosswick, I-X2F2H-16)
- `game-client/tools/bake/page/characters/` folk/cast files (**shared**), `public/art/*` (if a new outfit is baked)

## Blocked By

I-T1V3G-1, I-6J5F3-2 (FS-6J5F3 residents who talk), I-6J5F3-3 (FS-6J5F3 walk-in huts).

## Spec Reference

FS-T1V3G §C R26, §D R33, R34; stories 12, 13, 16.
