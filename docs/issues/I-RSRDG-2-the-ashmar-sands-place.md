---
id: I-RSRDG-2
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-1, I-JMQ16-1, I-X2F2H-12, I-6J5F3-1, I-6J5F3-2]
labels: []
title: "FS-RSRDG slice 2: the Ashmar Sands, a hand-laid desert field built from stamps, with its creatures, lore objects, Ishra and its golden file (game-service + game-client copy)"
---
Implements FS-RSRDG §A (R1–R3, R5–R9), §G R45 (Ishra's entry and telling), §H.1, §H.3

**Lane: agent (AFK).** The Sands is built at boot with **no gates** (legal under FS-JMQ16 R4) until
I-RSRDG-3 pairs its north gate with the Road and I-RSRDG-6 / -7 / -8 pair the tomb doors. Lay the
whole plan now (the three mastabas with their door points and arrival points kept clear) so later
slices only add gates.

> Coordination: lay from the shared stamp data in `internal/game/field_stamps.go` (I-X2F2H-12) and
> add the desert stamps there, never in the map file; keep-out kinds are values of the wall's
> optional `dressing` that I-X2F2H-12 puts on the wire (never a second kind field). Sands-only
> placements live in `ashmar_sands_map.go`. The reachability origin is FS-W7RM2 R12's place field
> (I-W7RM2-1 adds it; if this lands first, add it, the hub gate's arrival staying the default).

## What to Build

- **The place (R1):** `FieldAshmarSands FieldID = "ashmar_sands"`, `AshmarSands() FieldPlace`, 6000 ×
  4800 (`constants.AshmarSandsMapWidth/Height`), levels 12–16, drop 0.65, respawn 90 s, field stat
  factor, `FieldEliteRolled`, prefixes "Sunbaked", "Old", "Great", each a named constant; added to
  `FieldPlaces`; no gates and no hub gate; reachability origin (3000, 240) (R8).
- **Desert stamps (R2):** dune cluster, outcrop, bone field, statue, obelisk, mastaba (its keep-out
  and the door point and arrival point recorded for the tomb slices), oasis; each a function of an
  origin returning kinded keep-outs, spawn points, dressing and lore objects offset to it.
- **The layout (R3, R5–R8):** no roads; the oasis at about (3000, 1300) with **Ishra** as the field
  resident (FS-6J5F3 §B entry: name "Ishra", appearance `lantern_bearer`, a point on the pool's south
  bank); ten lore objects with §H.1's keys; 28 spawn points ≥ 350 px apart, none within 450 px of
  (3000, 240) or of any mastaba's arrival point (160 px south of its door), none within 500 px of the
  oasis centre; creature table husk 5, jackal 3, dust ghost 2; ≤ 150 keep-outs.
- **Kinds, dressing and the golden (R9):** keep-out `dressing` kinds `outcrop`, `statue`, `obelisk`,
  `stele`, `mastaba`, `water`, `palm`; `FieldLayout` gains non-blocking dressing entries
  (`{x, y, look}`, never an entity, never on the wire): `dune`, `dune_ripple`, `bones`, `scrub`,
  `reeds`, ≤ 160. If a sibling zone has added the dressing-entry list, reuse it. A Go test writes
  `game-client/src/render/world/ashmarSands.golden.json` (map size and dressing entries only),
  holds the layout to it, `-update` rewrites it (`hub_town_golden_test.go`'s pattern).
- **Client copy (`Content: FS-6J5F3`):** FS-6J5F3 R5's lore table gains the ten §H.1 keys with their
  lines and tones, each with an interim look from existing baked sheets (headstone for the steles
  and the well-stone, a standing stone for the statues and the obelisk, `bonePile` for the bones;
  I-RSRDG-9 repoints them to the desert kit); Ishra's telling (role "The lantern-bearer", the six
  §H.3 passages in order) in FS-6J5F3 R17's table; the key mirror (R31) lists the ten keys.

## Acceptance Criteria

- [ ] The Sands builds at boot with §A R1's values and passes FS-JMQ16 R4's check with no gates.
- [ ] It is laid from placed stamps, the dune cluster placed more than once; two `Layout()` calls are
      equal and share nothing.
- [ ] Budgets and spacing as §A R7–R9, asserted; no spawn point inside a keep-out; every keep-out
      inside the map; no road data.
- [ ] Reachability: (3000, 240), each mastaba's door and arrival point, every lore object and Ishra
      are reachable on foot from the reachability origin (40 px flood fill).
- [ ] FS-6J5F3 §D's placement tests pass over the Sands (resident clearance with the dust ghost's
      aggro, lore reach, unique keys).
- [ ] A Sands wall serializes its `dressing` kind; the golden matches and `-update` rewrites it.
- [ ] Client: each §H.1 key resolves to a look and its line; Ishra's telling has her role and six
      passages; the mirror test holds the ten keys.
- [ ] `make test`, `make lint`, `make check` in game-service; `npm test`, lint, `npx tsc --noEmit` in
      game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_place.go` (**hotspot**: `FieldID` const, `FieldPlaces`, dressing entries on `FieldLayout`, reachability origin)
- `game-server/game-service/internal/game/ashmar_sands_map.go` (new) + `ashmar_sands_map_test.go`, `ashmar_sands_golden_test.go`
- `game-server/game-service/internal/game/field_stamps.go` + test (**shared hotspot** with I-X2F2H-12, I-W7RM2-1, I-T1V3G-1)
- `game-server/game-service/internal/game/monster_tuning.go` (Sands constants; **hotspot**)
- `game-server/game-service/common/constants/game.go` (map size)
- `game-client/src/render/world/ashmarSands.golden.json` (generated)
- `game-client/src/ui/` lore table beside `loreCopy.ts` and the residents' lines table (as I-6J5F3-1/-2 land them) + their tests

## Blocked By

- I-RSRDG-1: the creature table's archetypes.
- I-JMQ16-1: a place declares a gate list (the Sands declares none yet, in the new shape).
- I-X2F2H-12: `field_stamps.go` and the wall's `dressing` kind on the wire.
- I-6J5F3-1, I-6J5F3-2: the lore-object and resident layout entries and their client tables.

## Spec Reference

FS-RSRDG §A R1–R3, R5–R9, §G R45 (layout entry, telling), §H.1, §H.3; User Stories 2–9, 28, 30, 32;
Acceptance Criteria (server) bullets 1–4, 6, the `dressing` half of the wire bullet, the golden;
(client) the §H and Ishra bullet for the Sands' keys.

## TDD Approach

- RED: `AshmarSands()` values; budget, spacing and reachability tests over its layout.
- GREEN: stamps and the hand-laid placements.
- RED: golden comparison; a Sands wall's `dressing` in the serializer. GREEN: the writer, the kinds.
- RED: the client mirror lists the ten keys. GREEN: the table entries.
