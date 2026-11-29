---
id: I-KHVYR-2
status: done
implements: FS-KHVYR
blocked_by: [I-KHVYR-1]
labels: [ready-for-agent]
title: "FS-KHVYR slice 2: race, gender and appearance on character create and read, with the backfill (character-service, common proto, api-gateway, game-client api)"
---
Implements FS-KHVYR §B (Requirements 8–13), §C (Requirements 14, 16–19), §F (Requirement 31), §API surface

**Lane: agent** (character-service, game-server/common, api-gateway, game-client data/api). Phase A.

**Hotspots:** `character.proto` + generated Go; `openapi.yaml` + `game-client/src/api/generated/`;
`game-server/.oasdiff-ignore`; `game-client/src/stores/gameStore.ts`,
`src/characters/roster.ts`, `src/utils/api.ts`. Does **not** touch `CharacterCreationScene.ts`.

## What to Build

- **character-service migration `000007_add_race_gender_appearance_to_characters`** (up and
  down): add `race_id VARCHAR(32) REFERENCES races(id)`, `gender` with
  `CHECK (gender IN ('male','female'))`, `hairstyle`, `hair_colour`, `skin_shade SMALLINT` each
  `CHECK (≥ 0)`; backfill **every** row (live and soft-deleted) per R10's table (warrior male
  0/2/1, mercenary male 1/2/1, archer female 1/2/1, mage female 2/2/1, any other male 0/2/1, all
  `human`); then `SET NOT NULL`. Down drops the five columns.
- **Model:** `Character` gains `RaceID`, `Gender`, `Appearance` (three picks) and `RaceBonus`
  (four attributes, `db:"-"` or joined); `CharacterCreate` gains `Race`, `Gender`, `Appearance`.
- **Repository:** create writes the five columns; every read (create's return, list, get, the row
  the passive spend and experience grant return) joins `races` for the bonus. A race lookup for
  the service's check (`GetRace`). An FK violation on insert maps to `ErrInvalidInput` (the
  unknown-race refusal; `commonhelpers.WrapDBErr` pattern).
- **Service (R11):** after the class check, before the name checks: race exists, gender is `male`
  or `female`, each pick in `0 ≤ pick < count`; refusals are `ErrInvalidInput` with R11's reasons
  ("No such people.", "A hero is a man or a woman.", "No such hairstyle for that people." and
  alike). Nothing written on a refusal. No call changes the choices after the create (R12).
- **Proto (R14, this slice's half):** `Appearance`; `CreateCharacterRequest` gains `race`,
  `gender`, `appearance`; `Character` gains `race`, `gender`, `appearance`, `race_bonus`. Handler
  maps both ways. `make gen`; commit the generated Go.
- **api-gateway:** `CharacterCreate` gains required `race` (string), `gender` (string),
  `appearance{hairstyle, hairColour, skinShade}` (required members, no unknown members); the
  create passes them through; `Character` gains required `race`, `gender` (enum male/female),
  `appearance`; no race bonus on the public read (R17). Update the create op's description.
  `make openapi client`; commit both.
- **The deliberate break (R19):** `make openapi-breaking` flags the new required request members
  of `POST /api/characters`; add one line per member to `game-server/.oasdiff-ignore` in its
  documented format (method + path + message, lowercased), with a comment naming FS-KHVYR R16.
- **game-client, keeping the build green:**
  - one client table of the class defaults (R10, e.g. `src/data/classDefaults.ts`: per class the
    old gender and the three backfill picks, race `human`), the one source for R29 and R31;
  - `api.createCharacter(name, className, choices)` sends race, gender and appearance;
  - `gameStore.createCharacter(name, className, choices?)` defaults `choices` to the class's
    defaults, so the creator scene compiles and works unchanged until I-KHVYR-6;
  - the legacy local import (`roster.ts`) sends the class's defaults (R31);
  - `fromServer` and the client `Character` carry `race`, `gender`, `appearance`.

## Acceptance Criteria

- [ ] Migration up adds the columns with FK and checks, backfills live and soft-deleted rows per
      R10, and leaves them `NOT NULL`; down drops them.
- [ ] A create with `orc`, `female`, 2/3/2 is made, and create, list and get return those choices
      and `race_bonus` 3/0/0/2.
- [ ] An unknown race, gender `other`, a pick of −1, or a pick equal to its race's count is
      `InvalidArgument` with R11's reason, logged server-side, and writes nothing; through the
      gateway, `400 · VALIDATION_FAILED` with the gateway's generic detail, exactly as a spaced name
      is today, and no R11 reason in the body; no new cross-service mechanism carries the reason
      (FS-KHVYR R16) *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and
      FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*.
- [ ] A gateway create missing `race`, `gender`, `appearance` or an `appearance` member is `422 ·
      VALIDATION_FAILED` and never calls character-service.
- [ ] An unknown class still reads "unknown class"; a spaced name with good choices is refused as
      today.
- [ ] Gateway list and get return `race`, `gender`, `appearance`, no bonus.
- [ ] Generated Go, contract and client regenerated, not hand-edited; `make openapi-breaking`
      green with only R16's members allowlisted, each commented with FS-KHVYR.
- [ ] Client: the store's create without choices sends the class's defaults; the legacy import
      sends the class's defaults (roster test); `fromServer` maps the three fields.
- [ ] Repository DB tests for the backfill, the create and the joined read written (opt-in); run if
      a DB is at hand, otherwise say so.
- [ ] `make test` green in character-service and api-gateway; `npm test`, `npm run lint`,
      `npx tsc --noEmit` green in game-client.

## Blocked By

I-KHVYR-1 (the `races` table the FK references, and the proto's `Attributes`).

## Spec Reference

FS-KHVYR §B R8–R13 (columns, gender, backfill, validation, fixed forever, the bonus on the read),
§C R14, R16–R19 (proto, required members, the public read, generation, the allowlisted break),
§F R31 (the legacy import), §API surface (`create-character`, `list-my-characters`,
`get-character`, `CharacterCreate`, `Character`, `Appearance`).

## TDD Approach

- RED: service test — a create with a pick equal to the race's count is refused with
  "No such hairstyle for that people." and the repository's create is never called.
- GREEN: model, service checks, repository columns and join, proto + `make gen`, gateway +
  `make openapi client`, allowlist, client adapter.
