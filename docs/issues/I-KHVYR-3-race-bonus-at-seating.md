---
id: I-KHVYR-3
status: open
implements: FS-KHVYR
blocked_by: [I-KHVYR-2]
labels: [ready-for-agent]
title: "FS-KHVYR slice 3: the character in play carries race, gender and appearance, and the race bonus is added at seating (game-service)"
---
Implements FS-KHVYR §D (Requirements 20–22), §H (Requirement 35)

**Lane: agent** (game-service). Phase A.

**Hotspots:** `game-service/internal/types/game.go` (`CharacterInPlay`);
`game-service/internal/game/session.go` (`buildBodyLocked`); `internal/game/class_growth.go`.
Serialize with I-KHVYR-4. **Never touch** `internal/matchmaker/`, the match-queue code or
`internal/queuemetrics/` (the matchmaker is Kranti's).

## What to Build

- `types.CharacterInPlay` gains `Race`, `Gender`, `Appearance` (three picks) and `RaceBonus` (four
  attributes), with JSON tags, so the queue entry, the run handoff (`internal/handoff`) and the
  field visit carry them as they carry `PassiveRanks`, with no change to the code that carries the
  struct.
- `grpc/character` `toCharacterInPlay` fills them from the character read (`race`, `gender`,
  `appearance`, `race_bonus`).
- **Seating (R21):** where the body's class config is built (`buildBodyLocked`, via
  `classAtLevel`), add the race bonus to `Class.Stats` once, after the level growth. In-run
  level-up (`kill_experience.go`) is untouched: growth only. Every seat path (town, field, run,
  handoff) goes through the same build.
- Check every place that copies or rebuilds a `CharacterInPlay` (e.g. the passive spend's raise,
  the hub's character switch, `characterOf` in fields) keeps the new fields.
- No race table, no catalogue cache, no validation of a race in game-service; nothing a client
  sends sets any of them (R22).

## Acceptance Criteria

- [ ] An Orc warrior is seated at level 1 at Str 11 / Agi 4 / Int 2 / Vit 11, and at level 5 at
      19 / 4 / 2 / 19.
- [ ] A Human mage is seated at level 1 at 3 / 4 / 10 / 4.
- [ ] A level-up in a run adds the class growth alone.
- [ ] The bonus is in `StatsComponent`, not `PassiveBonusComponent`, and applies in the town, a
      field and a run (session tests per world type).
- [ ] A `CharacterInPlay` round-trips through the queue entry's and the handoff's JSON with race,
      gender, appearance and bonus intact (test on the serialized form), and `git diff` shows no
      file under `internal/matchmaker/` or the match-queue code changed.
- [ ] An all-zero bonus seats with nothing added.
- [ ] `toCharacterInPlay` maps the four new fields (client test).
- [ ] `make test` (lint and check included) green in game-service.

## Blocked By

I-KHVYR-2 (the proto's `race`, `gender`, `appearance`, `race_bonus` on `Character`).

## Spec Reference

FS-KHVYR §D R20–R22 (carried with the character in play, added once at seating, no catalogue in
game-service), §H R35 (the matchmaker untouched).

## TDD Approach

- RED: `classAtLevel`-level test (or a seating test) — an Orc warrior at level 5 has Str 19, Vit 19.
- GREEN: the struct fields, the client mapping, the bonus added in the body build.
