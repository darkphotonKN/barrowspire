---
id: I-JMQ16-8
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-2]
labels: []
title: "FS-JMQ16 slice 8: the field scene walks through any gate into the next field, with signposts naming where roads lead (game-client)"
---
Implements FS-JMQ16 §H (R31–R33, R36, R37), Decision log D5, D6, D16, D25

**Lane: agent (AFK).** Needs the server's `leave_field { to }` (I-JMQ16-2) for a live check; unit
tests do not.

## Files owned

- `game-client/src/scenes/FieldScene.ts` **(hotspot; also I-JMQ16-7 and I-JMQ16-9)**:
  `followEntrance`, `leave`, `drawEntrance` (generalised to every gate) and the refusal handler
  only. Do not touch `drawObstacles` / `drawGround` (I-JMQ16-7).
- `game-client/src/assets/types/client.ts`: `leave_field: { to?: string }`; `FieldId` gains
  `dev_cellar_1`, `dev_cellar_2`.
- `game-client/src/scenes/fieldRefusals.ts`: `unknown_gate`, the new `not_at_gate` and `fallen`
  words (the fallen line on the fallen panel too, if it names the road home).
- `game-client/src/ui/placeCard.ts`: cards for the cellars ("The Cellar", "The Deep Cellar").
- `game-client/src/scenes/hubGates.ts` or a new shared module: one display-name table by field id,
  used by signposts and cards.
- `game-client/src/scenes/FieldScene.ts` `FIELD_SIZE`: the cellars at 900 × 600.
- Tests beside each.

## What to Build

Every gate in a field's state is a way out. Stepping into a gate's range (server-reported position,
`gateAt` / `gateEdges`) sends one `leave_field { to: gate.destination }` (the nearest gate when two
overlap) and nothing more until `world_entered` or a refusal. A field→field `world_entered` restarts
the field scene for the new field through `switchWorld`; the arrival card names it. The road home
keeps its "The road home" signpost; a gate to another outdoor field gets a signpost with that field's
display name; a gate where either side is an interior (a door or stairs) has no signpost or label
(the interior set is slice 9's; until then treat the cellars as interiors by id). Refusals show the
client's words.

## Acceptance Criteria

- [ ] Entering a gate's range sends one `leave_field` with that gate's destination as `to`; no second
      until answered; after a refusal, leaving and re-entering the range sends again.
- [ ] With two gates in range, the nearest one's destination is sent.
- [ ] A `world_entered` for another field while in a field restarts the scene for that field with
      nothing of the old one left (views, walls, gates, fallen panel), at the new field's size.
- [ ] Signposts: "The road home" for `hub`, the destination's display name for another outdoor
      field, none for a door or stairs.
- [ ] Refusal words: `unknown_gate` "That way is shut.", `not_at_gate` "Walk to the gate first.",
      `fallen` "You have fallen. You will rise where you came in."
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

## Blocked By

I-JMQ16-2.

## Spec Reference

FS-JMQ16 §H R31–R33, R36, R37; Acceptance Criteria "Client" (gate, restart, signpost bullets); user
stories 1, 13, 14, 20, 21.

## TDD Approach

- RED: a FieldScene test with a state carrying two gates; move the reported position into one; assert
  one `leave_field { to }` with its destination.
- GREEN: generalise `followEntrance` and `leave`; then signposts and copy.
