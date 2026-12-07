---
id: I-JKGJF-9
status: done
implements: FS-JKGJF
blocked_by: []
labels: [ready-for-agent]
title: "FS-JKGJF slice 9: a party enters the room trial through FS-BJNYC's party entry at the trial gate (game-service, game-client)"
---
Implements FS-JKGJF §Change: Every variant in the trial, §E (R23-R26), R43

**Lane: agent, server work In by the charter (no human label).** Independent of every sibling FS
and of the other slices: it does not touch `dev_room_trial.go`. **Shared file:** `server.go`
(`CreateRoomTrial`, `createRun`) is also touched by I-JKGJF-10; merge one after the other.
**Not touched:** `internal/matchmaker`, `internal/match_queue`, `internal/partystore` and its
Redis structure, proto, any new wire action or payload.

## Files it expects to touch

- `game-server/game-service/internal/gameserver/hub.go`: the `ActionStartDevRoomTrial` case and
  `startRunOfOne` / `roomTrialDoor`: a party member (the party cache, `inParty`) at the trial is
  handed to party entry instead of refused `partyEntersTogether`; the off check, the
  no-character answer and the resume stay ahead of it
- `game-server/game-service/internal/gameserver/party_entry.go`: `enter` / `entered` take the gate
  (the Spire's door or the trial's gate: its `at` check and its build); `readyCheck` remembers it;
  `buildRun` builds by it; `partyEntryWorlds` gains the trial's gate check and a multi-member
  trial build
- `game-server/game-service/internal/gameserver/server.go`: `CreateRoomTrial` takes the roster
  (each member seated on a copy at `progression.MaxLevel`), still through `createRun` with
  `game.NewRoomTrial`
- `game-server/game-service/internal/gameserver/party_entry_test.go`, the hub's trial tests
  (`dev_room_trial` tests under `internal/gameserver`), and any fake of `partyEntryWorlds`
- `game-client/src/scenes/HubScene.ts` (and its test): the trial gate's pending
  `start_dev_room_trial` is also cleared by `party_ready_check` and by a `party_notice` whose code
  is in `PARTY_ENTER_REFUSALS`
- Not expected: `internal/game/*` (the session already seats every member through
  `seatGearLocked`'s trial branch), `game-client/src/ui/PartyReadyCheck.ts`,
  `partyReadyCheckLayout.ts`, `partyNotice.ts` (their words stay FS-BJNYC's, R26)

## What to Build

`start_dev_room_trial` from a party member, with the trial on, runs FS-BJNYC's party entry with
the trial's gate in place of the Spire's door: the same refusals in the same order as
`party_notice` codes (`not_member`, `not_leader`, `locked`, `too_few`, `checking`, `not_at_gate`,
`not_in_town`, `unavailable`), the same ready check, the same gear read and party re-read, and on
the last accept one trial session for the whole roster, remembered in `partyRuns` so the lock and
succession hold. The ready check carries its gate; one open check per party from either gate.
`party_enter` at the Spire's door is unchanged. Every member is seated as one delver is (own
class, level 20 on a copy, worn gear read, nothing checked out) and nothing settles for any of
them. Client: the gate's one-ask wait ends on any of the answers above.

## Acceptance Criteria

- [x] Off: a party leader's `start_dev_room_trial` is `Unknown action`; no ready check, no session.
- [x] On, leader of a party of 2+ all in the town at the trial gate: the ready check opens for
      every member; all accept; one trial session holds the roster; each member gets
      `world_entered`; no queue or matchmaker write.
- [x] Each refusal at the trial gate is its `party_notice` code, in party entry's order.
- [x] A party's open check from the Spire's door refuses a trial press `checking`, and the other way
      round.
- [x] Every member of a party trial: own class, level 20, worn gear, no `CheckOutRunGear`; escape,
      death, forfeit and the run's end settle nothing for any of them (no `ApplyRunProgress`,
      `PublishSettlement`, `PublishMatchComplete`).
- [x] Spire party entry, solo Spire run and solo trial: their existing tests green, unchanged.
- [x] Client: with a trial ask pending, `party_ready_check` or a party-entry refusal clears it; the
      next step into the gate sends one `start_dev_room_trial` again.
- [x] `make test` (and `make lint`, `make check`) green in `game-server/game-service`; `npm test`,
      `npm run lint`, `npx tsc --noEmit` green in `game-client`.

## Blocked By

None.

## Spec Reference

FS-JKGJF §Change: Every variant in the trial: C8, R23-R26, R43; ACs "Off: ... from a party
leader", "On, a leader of a party", "party entry's refusals", "A Spire party entry ...", "Every
member of a party trial", "Client: after a party member"; Edge States: production client, ready
check fails, lone leader, leader drops.

## TDD Approach

- RED: a hub test where a two-member party's leader at the trial gate sends
  `start_dev_room_trial` and expects a `party_ready_check`, not `Your party enters together.`
- GREEN: route the party member into `partyRegistry.enter` with the trial's gate.
