---
id: I-W7RM2-9
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-1, I-6J5F3-1, I-6J5F3-2]
labels: []
title: "FS-W7RM2 slice 9: the Road's eleven lore objects and Brother Wend at the wayside shrine, with the resident's clearance (game-service + game-client)"
---
Implements FS-W7RM2 §E (R21–R22); §D R19

**Lane: agent (AFK).** Data on FS-6J5F3's lore-object and resident mechanisms (I-6J5F3-1,
I-6J5F3-2), end to end: the server places them, the client says them. The props and Wend's sheet
are slices 7 and 10 (art never blocks): until they land, lore objects and the resident draw with
FS-6J5F3's fallback.

## What to Build

1. **Eleven lore objects** (R21): the keys of R21's table at their places on the Road (each within
   200 px of a road, the shrine's at the waystation), none on a keep-out. Server: a key and a point
   each in the Road's layout. Client: the lore-object table gains the eleven entries (prop key from
   slice 7, line verbatim from R21, tone `lore`).
2. **Brother Wend** (R22): the Road's one field resident on slice 1's reserved waystation site
   beside the shrine near the main fork, facing the road; appearance `road_pilgrim`; never
   targeted or attacked, no shop, no quest, no memory. Client: his telling (role *"Pilgrim of the
   Wayside"*, R22's six passages verbatim, *Go on* / *Farewell*, from the first every time) and a
   `BESPOKE_FOLK_SHEETS` entry for `folk_road_pilgrim` in the folk sheets' group (R32's Wend part).
3. **The resident's clearance** (R19): no spawn point and no camp post within 700 px of Wend (a Road
   test, whatever slice 6 has laid); `ResidentSpawnClearance` rises from 400 to **450** (a tune of
   FS-6J5F3 R27's constant), and FS-6J5F3's placement tests pass over the Road using slice 1's
   reachability origin.

## Acceptance Criteria

- [ ] The eleven keys stand at their places, each within 200 px of a road (the shrine's at the waystation), none on a keep-out, all reachable from the origin (server tests).
- [ ] Clicking each shows its R21 line; out of range gives the shared `too_far` line (client test).
- [ ] Wend stands at the shrine, cannot be targeted, and E opens his telling: role and six passages, *Go on* / *Farewell*, from the first every time.
- [ ] `ResidentSpawnClearance` is 450; no spawn point or camp post within 700 px of Wend; FS-6J5F3's placement tests pass over every field place.
- [ ] `make test` in game-service; `npm test` / lint / lint:fence / tsc in game-client pass.

## Files expected

- `game-server/game-service/internal/game/wayfarers_road_map.go` + `_test.go`
- the constant `ResidentSpawnClearance` where I-6J5F3-2 lands it (`monster_tuning.go` or `common/constants`: **hotspot**)
- the client lore-object table and residents' telling table as I-6J5F3-1 / I-6J5F3-2 land them (`loreCopy.ts`, `fieldResidents.ts`)
- `game-client/src/render/art/hubFolk.ts` or wherever `BESPOKE_FOLK_SHEETS` lives

## Blocked By

- I-W7RM2-1: the map, the waystation site, the reachability origin.
- I-6J5F3-1: lore objects in fields.
- I-6J5F3-2: residents who talk, `ResidentSpawnClearance`.

## Spec Reference

FS-W7RM2 §E R21–R22, §D R19, §F R32 (Wend's sheet entry); User Stories 21, 22, 23, 24, 34; Acceptance Criteria 13 (resident clearance), 14, 15, 16; Edge States "Talking to Brother Wend mid-fight", "Clicking a lore object out of range".

## TDD Approach

- RED: the Road's layout has the eleven keys within 200 px of a road; Wend at the waystation with no spawn within 700 px.
- GREEN: the placements, then the client tables.
