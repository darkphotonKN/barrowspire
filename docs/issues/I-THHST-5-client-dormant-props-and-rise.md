---
id: I-THHST-5
status: done
implements: FS-THHST
blocked_by: [I-THHST-4]
labels: []
title: "FS-THHST slice 5: the field scene draws sarcophagi shut or opened and the dead rising out of them (game-client)"
---
Implements FS-THHST §G (R30, R31, R33), §E′

**Author: agent**

## What to Build

- **Types (R22, R23):** `MonsterAction` gains `rise`; `ClientGameState` gains optional
  `dormant_props` (`entity_id`, `prop`, `position`, `occupied`).
- **The prop (R30):** the field scene draws each dormant prop where the state places it: a
  placeholder sarcophagus built in code (paint kit, `palette` tokens, no raw hex), lid shut while
  `occupied`, pushed aside while not, switching live. Depth-sorted with the field's props, not a
  pointer target. Zone FSs replace the look later.
- **The rise (R31):** a monster whose action is `rise` draws on its point rising over 1.2 s (low and
  faint to full, a small dust puff at the start), nameplate from the first frame; a monster first
  seen after its rise draws normally; reduced motion drops the dust.
- If the prop is a reusable visual piece in a tracked gallery family, add its `/dev/gallery` card.

## Acceptance Criteria

- [ ] Parsing a state with and without `dormant_props` / `rise` works; existing state tests unchanged.
- [ ] An occupied prop draws shut, an unoccupied one opened, and the switch follows the state.
- [ ] A `rise` monster draws rising over 1.2 s with its nameplate from the first frame; reduced motion has no dust.
- [ ] Browser check in the dev test room's yard: walk up to a sarcophagus, see it open and the occupant rise.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/scenes/FieldScene.ts` (+ test) (**hotspot**: field scene)
- `game-client/src/render/creatures/monsters.ts` (+ test) (the rise)
- a new `game-client/src/render/world/sarcophagus.ts` (+ test), beside `chest.ts` / `sack.ts`

## Blocked By

- I-THHST-4: the wire fields.

## Spec Reference

FS-THHST §G R30, R31, R33, §E′ R22–R23; User Stories 10, 11, 13; client Acceptance Criteria 1–3.

## TDD Approach

- RED: a scene test feeding a state with one occupied prop asserts one shut sarcophagus drawn; flip `occupied` and assert opened.
- GREEN: a dormant-prop layer in `FieldScene` like `FieldPiles`.
