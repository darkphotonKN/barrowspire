---
id: I-RSRDG-6
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-2, I-RSRDG-4, I-RSRDG-5, I-JMQ16-2, I-JMQ16-9]
labels: []
title: "FS-RSRDG slice 6: the tomb kit of stamps and the Tomb of the Veiled Queen, entered by its door from the Sands, with its mummies, sarcophagi, urns, lore and Sethra (game-service + game-client wiring)"
---
Implements FS-RSRDG §B R10–R17 (the tomb kit; `tomb_veiled_queen`), §D R24 (dormant mummies in place), §A R4 (the west door), §E R37 (its entries), §H.2 (its two keys)

**Lane: agent (AFK).** The first tomb, and the kit the other two reuse. Interior world under
ADR-0113. The Scribe-Priest (I-RSRDG-7) and the Nine Kings (I-RSRDG-8) add only their levels.

> Coordination: the tomb kit's stamps go in the shared stamp file (`field_stamps.go`), tomb
> placements in a new `tombs_map.go` (one file for all five levels, or one per tomb; never in
> `ashmar_sands_map.go` beyond the door).

## What to Build

- **Tomb kit (R11):** stamps corridor (140 px between 40 px walls), corridor turn, entrance hall,
  burial chamber (small ~420 × 320, large ~560 × 440), side chamber (~260 × 220), collapsed
  passage, stair landing, king's chamber (~720 × 560), each laying kinded keep-outs (`wall`,
  `brazier`, `sarcophagus`, `canopic`, `rubble`), dressing (`gold`, `urn`, `glyph_panel`,
  `sarcophagus_open`), and, where the stamp has them, spawn points, dormant slots, container
  points, lore object spots and a boss point.
- **The place (R10):** `tomb_veiled_queen`, 1800 × 1400, levels 16–17, drop 0.75, respawn 240 s,
  field stat factor, elites rolled, prefixes "Gilded", "Ancient", "Hollow-eyed"; interior; in
  `FieldPlaces`. Reachability origin: the entrance hall's arrival point (R13).
- **The level (R11, R13–R17):** fixed layout from the kit; the way from the hall to the king's
  chamber passes at least two burial chambers; 3–5 awake mummies, 6–10 dormant slots (prop
  `sarcophagus`, 180 px), 1–2 always-elite points, creature table the mummy only; 3–4 container
  points (field rule: sack at `SackShare`, else chest; restock 600 s after first opened); ≤ 6
  braziers (one per burial chamber, two in the king's chamber, one in the hall, none in corridors);
  ≤ 120 keep-outs; ≤ 60 dressing entries; no spawn point or dormant slot within 400 px of the
  way-in arrival point.
- **Sethra (R16, R25):** the king's chamber holds a boss point: `mummy_king`, display name "Sethra the
  Veiled", level 20, 15 min respawn, chamber radius 420 centred on the stamp, with its 4–6 chamber
  dormant slots.
- **The door pair (R4, R12):** the Sands' west door at the mastaba's doorway (900, 2700),
  destination `tomb_veiled_queen`, arrival 160 px south; the hall's door back to `ashmar_sands`
  arriving there; a player from the Sands arrives inside the hall outside the door's range.
- **Lore (R17, §H.2):** `tomb_queen_mural` (glyph panel, entrance hall) and `tomb_queen_jars`
  (canopic jars, a burial chamber) placed; client table entries with lines, tones and interim looks
  (I-RSRDG-10 repoints them to the tomb kit); mirror updated.
- **Golden (R9):** `tombs.golden.json` keyed by field id (map size and dressing), written by a Go
  test, `-update` to rewrite.
- **Client wiring (R37):** `FieldId` and `FIELD_SIZE` gain `tomb_veiled_queen` (held to the golden),
  in the interior set I-JMQ16-9 lands (dark, door gates); display name "Tomb of the Veiled Queen".
  The tomb look itself is I-RSRDG-10.

## Acceptance Criteria

- [ ] The tomb builds at boot with R10's values and passes FS-JMQ16 R4 with its door pair.
- [ ] Budgets, counts, clearances and brazier placement as above, asserted; every gate, arrival
      point, container point, lore object, dormant slot and the boss point reachable from the way in.
- [ ] Exactly the 4–6 chamber slots lie within Sethra's 420 px chamber.
- [ ] A player walking up to a dormant slot wakes a mummy that rises; killed, its slot is occupied
      again after 240 s (§D R24 through FS-THHST §E).
- [ ] A body walks Sands → tomb → Sands landing at each arrival point, no settlement; a body dying
      in the tomb rises in the entrance hall.
- [ ] Tomb walls serialize their `dressing` kinds; the golden matches.
- [ ] The Sands' placement tests still pass with the door.
- [ ] Client: the id is an interior with its size and name; its two keys resolve; mirror holds.
- [ ] `make test`, `make lint`, `make check`; `npm test` / lint / tsc: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/field_stamps.go` + test (**shared hotspot**)
- `game-server/game-service/internal/game/tombs_map.go` (new) + `tombs_map_test.go`, `tombs_golden_test.go`
- `game-server/game-service/internal/game/ashmar_sands_map.go` + test (the door)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: `FieldID`, `FieldPlaces`)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: tomb constants)
- `game-server/game-service/common/constants/game.go` (tomb size)
- `game-client/src/render/world/tombs.golden.json` (generated)
- `game-client/src/types/gameState.ts`, `src/render/world/fieldLook.ts` (interior set only), field size / name tables, the lore table + tests

## Blocked By

- I-RSRDG-2: the Sands and its mastaba.
- I-RSRDG-4, I-RSRDG-5: the mummy and the mummy-king (and through them FS-THHST's dormant slots and boss points).
- I-JMQ16-2: crossing a gate. I-JMQ16-9: the interior set and door drawing on the client.

## Spec Reference

FS-RSRDG §B R10–R17 (the kit; the Veiled Queen), §A R4 (west door), §E R37, §H.2 (two keys); User
Stories 12–13, 16–19, 21, 24–26, 30; Acceptance Criteria (server) the tomb-level, journey, respawn
and boss-point bullets for this tomb.

## TDD Approach

- RED: the tomb's values; budgets, clearances and the chamber's slot count over its layout.
- GREEN: the kit and the level.
- RED: the Sands → tomb → Sands crossing. GREEN: the door pair.
