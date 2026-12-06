---
id: I-94CK3-15
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-10, I-6J5F3-1]
labels: []
title: "FS-94CK3 slice 15: the castle's twelve lore objects, from the feast on F1 to the oath book by the throne (game-service + game-client)"
---
Implements FS-94CK3 §I (R46 the floors' twelve); Content: FS-6J5F3

**Lane: agent (AFK).** Content only.

## What to Build

- **Lore objects** (R46): `varnhold_high_table`, `varnhold_altar`, `varnhold_muster_roll` (F1);
  `varnhold_chronicle`, `varnhold_portraits`, `varnhold_bare_racks` (F2); `varnhold_cradle`,
  `varnhold_letters`, `varnhold_war_map` (F3); `varnhold_plaque`, `varnhold_window`,
  `varnhold_oath_book` (F4), each a lore entry on its cell in the floor plan, clear of door gaps and
  routes; client lore table rows with §I's lines verbatim and their looks (headstone fallback until
  slice 18 bakes the castle dressing).
- **Golden:** the floors' lore objects join `varnhold.golden.json`; if slice 11 has landed, update its
  table in the same change.

## Acceptance Criteria

- [ ] Every castle lore object is placed on its floor and cell, keyed, and answers with its line.
- [ ] The kit's clearance helper passes with the lore entries in.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/varnhold_floors.go` + test, `varnhold.golden.json` (generated)
- `game-client/src/ui/fieldLore.ts` + test

## Blocked By

- I-94CK3-10: all four floors.
- I-6J5F3-1: lore objects in fields.

## Spec Reference

FS-94CK3 §I R46; User Story 24; Acceptance Criteria (server) "every lore object in §I is placed".

## TDD Approach

- RED: F4's layout carries `varnhold_oath_book` in the throne room. GREEN: the entries, floor by floor.
