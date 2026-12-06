---
id: I-6J5F3-5
status: done              # VOID 2026-12-05: closed with no code, see the note below
implements: FS-6J5F3
blocked_by: []
labels: []
title: "VOID: FS-6J5F3 slice 5: under the field's nearness cut, a hut's walls are sent whole and residents and lore objects come and go cleanly (game-service + game-client)"
---
Implements FS-6J5F3 §F (R36–R38)

> **VOID 2026-12-05 [coordinator ruling, charter].** Walls are static map geometry: a field sends
> its walls whole, once per arrival, and never cuts them by nearness (FS-JMQ16 Amendment
> 2026-12-05: D26, R30a–R30c; R28 struck). A hut can no longer arrive half-cut, so the house-id
> grouping this slice built has nothing to guard. FS-6J5F3 R37 is void and R38's wall clause is
> restated (FS-6J5F3 Amendment 2026-12-05). What is left is already covered elsewhere: residents
> and lore objects are cut by nearness in I-JMQ16-6 (built, its tests cover `npcs` and
> `seal_pieces`); a resident dropping out of state closes their card in I-6J5F3-2; lore objects
> drawn and dropped as they come and go in I-6J5F3-1; a hut set in the building view with the
> field's walls in I-6J5F3-3. `status: done` is the archive (the status enum has no void); no
> code was written for this slice. The original text is kept below for the record.

**Lane: agent (AFK).** Lands after FS-JMQ16's field cut (I-JMQ16-6 cuts NPCs and `seal_pieces`;
I-JMQ16-7 cuts walls by rectangle and keeps every wall the client has drawn).

## What to Build

Server: in a field, the wall cut of FS-JMQ16 §G R28 treats a building as one: for walls whose house
id is carried by more than one wall, when any of them is near a recipient, every wall of that house
id is sent. A field obstacle (its own house id) is still judged alone. Residents (`npcs`) and lore
objects (`seal_pieces`) are cut as I-JMQ16-6 cuts them; tests confirm the cut covers both kinds.

Client: the field scene sets a building in its building view the first time its walls arrive
(whole) and keeps it, as it keeps walls; lore objects and residents are drawn when they arrive and
dropped when they leave the state; a card open on a resident who leaves the state closes (already
built in slices 1 and 2: this slice proves it under the cut).

## Files

- `game-server/game-service/internal/serializer/state_serializer.go` **(hotspot: the field wall
  cut written by I-JMQ16-7)** and its field interest test.
- `game-client/src/scenes/FieldScene.ts` **(hotspot)** and its test.

## Acceptance Criteria

- [ ] A recipient near one corner of a hut gets all of its walls; one far from it gets none; an obstacle beside it is judged alone.
- [ ] A resident and a lore object 1700 px from the only body are left out, 1500 px away sent (the I-JMQ16-6 rule, covered here for both kinds).
- [ ] Client: a hut whose walls first arrive in a later state is drawn whole then and kept; a resident leaving the state drops and closes his open card; a lore object leaving the state is no longer drawn.
- [ ] `make test` and `make check` green; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

- I-6J5F3-3 (huts exist).
- I-JMQ16-6 and I-JMQ16-7 (FS-JMQ16 §G: the field's nearness cut of NPCs, `seal_pieces` and walls,
  and the client keeping walls as they arrive).

## Spec Reference

FS-6J5F3 §F R36–R38; user story 20; edge state "a hut's walls only partly near".

## TDD Approach

- RED: in a field, a recipient 1500 px from a hut's west wall and 1700 px from its east wall is sent both.
- GREEN: the house-id grouping in the field wall cut; then the client test of a late-arriving hut.
