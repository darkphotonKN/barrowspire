---
id: I-KHVYR-4
status: open
implements: FS-KHVYR
blocked_by: [I-KHVYR-3]
labels: [ready-for-agent]
title: "FS-KHVYR slice 4: race, gender and appearance on current_player and other_players (game-service, game-client types)"
---
Implements FS-KHVYR §E (Requirements 23–25)

**Lane: agent** (game-service, game-client types). Phase A.

**Hotspots:** `game-service/internal/types/game.go` (`PublicPlayerState`);
`game-service/internal/serializer/state_serializer.go`; `game-client/src/types/gameState.ts`.
Serialize with I-KHVYR-3.

## What to Build

- `PublicPlayerState` gains `Race string json:"race,omitempty"`, `Gender string
  json:"gender,omitempty"` and `Appearance *AppearanceState json:"appearance,omitempty"` with
  `AppearanceState{Hairstyle int json:"hairstyle"; HairColour int json:"hair_colour"; SkinShade
  int json:"skin_shade"}`, so `current_player` and every `other_players` entry carry them, in every
  world (R23).
- The serializer fills them from the character the body was seated from (the session's record of
  the player's `CharacterInPlay`, or a small component set at seating; implementer's choice), never
  from a client. A character in play with no race sends none of the three.
- No race bonus on the wire (R24).
- game-client: `PublicPlayerState` in `src/types/gameState.ts` gains optional `race`, `gender`,
  `appearance{hairstyle, hair_colour, skin_shade}`, documented as mirroring the Go type. Nothing
  draws them (FS-4X983 does).

## Acceptance Criteria

- [ ] A seated Orc female with picks 2/3/2 appears in her own `current_player` and in another
      recipient's `other_players` with `race: "orc"`, `gender: "female"`, `appearance:
      {hairstyle: 2, hair_colour: 3, skin_shade: 2}`, in the hub, a field and a run.
- [ ] A body whose character in play has no race sends no `race`, `gender` or `appearance`.
- [ ] No field carries the race bonus.
- [ ] `gameState.ts` mirrors the fields as optional.
- [ ] `make test` green in game-service; `npm test`, `npx tsc --noEmit` green in game-client.

## Blocked By

I-KHVYR-3 (`CharacterInPlay` carries the choices).

## Spec Reference

FS-KHVYR §E R23–R25.

## TDD Approach

- RED: serializer test — a seated character's `current_player` and `other_players` entry carry
  race, gender and appearance.
- GREEN: the struct fields and the serializer fill.
