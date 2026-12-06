---
id: I-RSRDG-8
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-6, I-JMQ16-3]
labels: []
title: "FS-RSRDG slice 8: the Tomb of the Nine Kings, two deep levels joined by stairs, entered from the Sands' far south door, with Hakar below (game-service + game-client wiring)"
---
Implements FS-RSRDG §B R10–R17 (`tomb_nine_kings_1`, `tomb_nine_kings_2`), §A R4 (the south door), §E R37 (their entries), §H.2 (their four keys)

**Lane: agent (AFK).** Same shape as I-RSRDG-7; serialize with it on `tombs_map.go`,
`field_place.go` and the golden.

## What to Build

- **Two places (R10):** `tomb_nine_kings_1` and `tomb_nine_kings_2`, both levels 18–19, 1800 × 1400
  with the tomb factors, interior, in `FieldPlaces`; reachability origins as R13.
- **Levels (R11, R13–R17):** laid from the kit with R14's counts and clearances, R15's containers,
  R17's braziers and budgets; the upper level includes a collapsed passage (its rubble carries
  `tomb_nine_collapse`); two burial chambers on each level's way through.
- **Hakar (R16, R25):** the lower level's king's chamber: boss point `mummy_king`, "Hakar, First of
  the Nine", level 20, 15 min, 420 px chamber with its 4–6 slots.
- **Gates (R4, R12):** the Sands' south door at (3000, 4500) ↔ the upper hall's door; stairs down ↔
  stairs up, arrivals as R12. The door's arrival point 160 px south stays inside the 4800 px map.
- **Lore (§H.2):** `tomb_nine_thrones`, `tomb_nine_collapse` (upper), `tomb_nine_oath`,
  `tomb_nine_dais` (lower, at the king's dais); client entries and mirror.
- **Golden:** both ids in `tombs.golden.json`.
- **Client wiring (R37):** both ids in `FieldId`, `FIELD_SIZE` and the interior set; names "Tomb of
  the Nine Kings", "Tomb of the Nine Kings, Lower Hall".

## Acceptance Criteria

- [ ] Both levels build with R10's values; boot passes FS-JMQ16 R4 with the door and stair pairs.
- [ ] Each level's budgets, counts, clearances, braziers and reachability, asserted; Hakar's chamber
      holds exactly its 4–6 slots.
- [ ] A body walks Sands → upper → lower → upper → Sands, landing at each named arrival point, no
      settlement; a body dying below rises at the stair landing.
- [ ] Golden matches; client ids, sizes and names as above; the four keys resolve; mirror holds.
- [ ] `make test`, `make lint`, `make check`; `npm test` / lint / tsc: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/tombs_map.go` + test, `tombs_golden_test.go`
- `game-server/game-service/internal/game/ashmar_sands_map.go` + test (the door)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**, levels only)
- `game-client/src/render/world/tombs.golden.json` (generated)
- `game-client/src/types/gameState.ts`, `src/render/world/fieldLook.ts` (interior set), field size / name tables, the lore table + tests

## Blocked By

- I-RSRDG-6: the tomb kit, the tomb golden and the tomb test helpers.
- I-JMQ16-3: respawn at the way in (the stair landing).

## Spec Reference

FS-RSRDG §B R10–R17 (Nine Kings rows), §A R4 (south door), §E R37, §H.2 (four keys); User Stories
12, 20, 24–25; Acceptance Criteria (server) the journey and lower-level respawn bullets for this
tomb.

## TDD Approach

- RED: the two-level journey test. GREEN: the places and the stair pair.
