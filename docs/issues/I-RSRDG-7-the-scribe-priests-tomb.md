---
id: I-RSRDG-7
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-6, I-JMQ16-3]
labels: []
title: "FS-RSRDG slice 7: the Tomb of the Scribe-Priest, two levels joined by stairs, entered from the Sands' east door, with Ombrel below (game-service + game-client wiring)"
---
Implements FS-RSRDG §B R10–R17 (`tomb_scribe_priest_1`, `tomb_scribe_priest_2`), §A R4 (the east door), §E R37 (their entries), §H.2 (their four keys)

**Lane: agent (AFK).** Reuses I-RSRDG-6's tomb kit, golden and test helpers; adds only placements.
Serialize with I-RSRDG-8 on `tombs_map.go`, `field_place.go` and the golden (same files).

## What to Build

- **Two places (R10):** `tomb_scribe_priest_1` (levels 16–17) and `tomb_scribe_priest_2` (17–18),
  each 1800 × 1400 with the tomb factors, interior, in `FieldPlaces`; each names its way-in
  arrival point as reachability origin (the hall's above, the stair landing's below).
- **Levels (R11, R13–R17):** laid from the kit with R14's counts and clearances, R15's containers,
  R17's braziers and budgets; the upper level's way from hall to stairs down passes two burial
  chambers, the lower level's way from landing to the king's chamber likewise.
- **Ombrel (R16, R25):** the lower level's king's chamber: boss point `mummy_king`, "Ombrel the
  Scribe-Priest", level 20, 15 min, 420 px chamber with its 4–6 slots.
- **Gates (R4, R12):** the Sands' east door at (5100, 2300) ↔ the upper hall's door, arrivals as
  R4 and R12; the upper level's stairs down ↔ the lower landing's stairs up, the up-stairs'
  arrival beside the stairs down.
- **Lore (§H.2):** `tomb_scribe_tablet`, `tomb_scribe_mural` (upper), `tomb_scribe_ink`,
  `tomb_scribe_warning` (lower, by the king's chamber); client entries and mirror.
- **Golden:** both ids in `tombs.golden.json`.
- **Client wiring (R37):** both ids in `FieldId`, `FIELD_SIZE` and the interior set; names "Tomb of
  the Scribe-Priest", "Tomb of the Scribe-Priest, Lower Hall".

## Acceptance Criteria

- [ ] Both levels build with R10's values; boot passes FS-JMQ16 R4 with the door and stair pairs.
- [ ] Each level's budgets, counts, clearances, braziers and reachability, asserted; Ombrel's
      chamber holds exactly its 4–6 slots.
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

FS-RSRDG §B R10–R17 (Scribe-Priest rows), §A R4 (east door), §E R37, §H.2 (four keys); User Stories
20, 24; Acceptance Criteria (server) the journey and lower-level respawn bullets for this tomb.

## TDD Approach

- RED: the two-level journey test. GREEN: the places and the stair pair.
- RED: a death below rises at the landing. GREEN: (should pass once the landing is the way in).
