---
id: I-KHVYR-1
status: open
implements: FS-KHVYR
blocked_by: []
labels: [ready-for-agent]
title: "FS-KHVYR slice 1: the race table and the race catalogue read, GET /api/races (character-service, common proto, api-gateway)"
---
Implements FS-KHVYR §A (Requirements 1–7), §C (Requirements 14–15, 18), §API surface

**Lane: agent** (character-service, game-server/common, api-gateway). Phase A.

**Hotspots:** `game-server/common/api/proto/character/character.proto` + its generated Go;
`game-server/api-gateway/openapi.yaml` + `game-client/src/api/generated/`. Serialize with
I-KHVYR-2.

## What to Build

- **character-service migration `000006_create_races_table`** (up and down): table `races` with
  the columns and checks of R3 (`id VARCHAR(32)` primary key, `name`, `lore`, the four
  `*_bonus SMALLINT NOT NULL DEFAULT 0 CHECK (≥ 0)`, `hairstyles` / `hair_colours` /
  `skin_shades SMALLINT NOT NULL CHECK (> 0)`, `position SMALLINT NOT NULL UNIQUE`), seeded with the
  four rows of R4 and R5's lore **verbatim**. Down drops the table.
- **character-service domain:** a `Race` model (id, name, lore, bonus attributes, three counts); the
  repository's `ListRaces` (SQL only here, `ORDER BY position`); the service's `ListRaces`; the
  handler maps it.
- **Proto (R14, this slice's half):** `Attributes`, `Race`, `ListRacesResponse`, and
  `rpc ListRaces(google.protobuf.Empty) returns (ListRacesResponse)`. `make gen` in
  `game-server/common`; commit the regenerated Go. Never hand-edit it.
- **api-gateway:** `CharacterClient` gains `ListRaces`; a typed op `list-races`, `GET /api/races`,
  under the `characters` tag with `protect` and `securedOp` like the other character ops, errors
  401/500/503, body `RaceList{races: Race[]}` with `Race{id, name, lore, bonus{strength, agility,
  intelligence, vitality}, hairstyles, hairColours, skinShades}` (§API surface). The gateway
  passes the catalogue through and decides nothing.
- `make openapi client` in `game-server/api-gateway`; commit `openapi.yaml` and the generated
  client with the handler. Additive only.
- **game-client:** `src/utils/api.ts` gains `listRaces()` (typed from the generated client). No UI.

## Acceptance Criteria

- [ ] Migration up creates and seeds `races` exactly as R3–R5; down drops it.
- [ ] `ListRaces` returns human, orc, dusk_elf, erfanthan in that order with seeded bonuses
      (1/1/1/1, 3/0/0/2, 0/2/3/0, 0/3/0/2), counts 3/4/3 and lore verbatim.
- [ ] `GET /api/races` answers 200 with the four, camelCase; 401 with no token; 503 when
      character-service is unavailable.
- [ ] Generated Go and the generated contract and client are regenerated, not hand-edited;
      `make openapi-diff` and `make openapi-breaking` are green (no break).
- [ ] Repository DB test for `ListRaces` written (opt-in, `docs/db-tests-guide.md`); run if a DB
      is at hand, otherwise say so in the PR notes.
- [ ] `make test` green in character-service and api-gateway; `npx tsc --noEmit` green in
      game-client.

## Blocked By

None.

## Spec Reference

FS-KHVYR §A R1–R7 (the races, the seed, the lore, the catalogue order), §C R14–R15, R18 (proto,
the route, generation), §API surface (`list-races`, `RaceList`, `Race`, `Attributes`).

## TDD Approach

- RED: service test — `ListRaces` returns the repository's races in order; gateway typed test —
  `GET /api/races` maps a `ListRacesResponse` to camelCase `RaceList`, and 401 without a token.
- GREEN: migration, repository, service, handler, proto + `make gen`, gateway op +
  `make openapi client`.
