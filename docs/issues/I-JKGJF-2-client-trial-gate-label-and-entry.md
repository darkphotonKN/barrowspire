---
id: I-JKGJF-2
status: done
implements: FS-JKGJF
blocked_by: []
labels: [ready-for-agent]
title: "FS-JKGJF slice 2: the client's Room Trial gate: label, one start_dev_room_trial, refusal notice, ignored in production"
---
Implements FS-JKGJF §A (R1, R3, R4, R6, R7)

**Lane: AFK (game-client).** No server change (slice 1 is the server). The wire is fixed by the
FS: gate destination `dev_room_trial`, action `start_dev_room_trial` with an empty payload. Built
against mocks; a live demo needs I-JKGJF-1 on the server.

## What to Build

Mirror the endgame test run's gate (FS-BDRTJ R20, R21, R23) for a third dev gate:

- `GateState["destination"]` gains `"dev_room_trial"`; `FieldDestination` and `fieldOf` exclude
  it, so it is never a field gate (no sign, no `enter_field`).
- `DevDestination` and `DEV_GATE_LABELS` gain it with the label "Room Trial"; `gatesInThisBuild`
  then drops it in a production build with no other change.
- `ActionType.StartDevRoomTrial = "start_dev_room_trial"` with a `Record<string, never>` payload.
- `HubScene.followGates`: stepping into the gate sends one `start_dev_room_trial` (a
  `trialPending` flag, as `endgamePending`), not while the menu or a dialogue is up; the flag
  clears on the refusal and on scene shutdown. A refusal is a `notice` in `spireRefusalCopy`'s
  words, as the endgame gate's is. Success needs no listener: `world_entered` switches the scene.
- If the hub's dev-gate ground check (`hubCover.ts` `HUB_DEV_GATE` / `devGateGround`) must keep
  art off this gate too, extend it to the trial's gate at (160, 1080), arrival (300, 1080).
- Check that leaving a run with no `settlement` message (the trial sends none) returns to the hub
  with no record drawn and nothing waiting on one; fix only if it does not.

## Files expected

- `game-client/src/types/gameState.ts`
- `game-client/src/scenes/hubGates.ts` and its test
- `game-client/src/scenes/HubScene.ts` and its test
- `game-client/src/assets/types/client.ts`
- Maybe: `game-client/src/render/world/hubCover.ts` (+test), `src/ui/uiSceneRecord.ts` (only if
  the no-record return needs a fix)
- Not expected: any server file, `src/api/generated/`

## Acceptance Criteria

- [ ] Dev build: the "Room Trial" label stands at the gate while the hub state has it.
- [ ] Stepping in sends exactly one `start_dev_room_trial` until answered; a refusal shows a
  notice and the next step in asks again.
- [ ] Production build (`NODE_ENV === "production"`): no label, and stepping on the gate sends
  nothing.
- [ ] The gate is never a field gate: no field sign, no `enter_field`.
- [ ] The endgame and dev test room gates behave as before.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green in `game-client`.

## Blocked By

None (demo needs I-JKGJF-1).

## Spec Reference

FS-JKGJF §A R1, R3, R4, R6, R7; §Acceptance Criteria "Client" boxes. User stories 1, 14, 16.
Edge state: server on, client production.

## TDD Approach

- RED: `gatesInThisBuild` drops a `dev_room_trial` gate for `production`; `fieldOf` returns
  undefined for it.
- GREEN: the destination, label and filter entries; then the HubScene send-once test.
