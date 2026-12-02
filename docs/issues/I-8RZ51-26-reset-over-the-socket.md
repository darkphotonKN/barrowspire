---
id: I-8RZ51-26
status: done
implements: FS-8RZ51
blocked_by: [I-8RZ51-25]
labels: [blocked]
title: "FS-8RZ51 slice 26: reset_passive_tree over the game socket at price 0, the price in the hub state, the record and body emptied (game-service)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §U-D (U21–U29), U2, U12, §API surface

**Author: agent, server lane by the charter.** The whole reset end to end at price 0, with no
wallet call. The charge itself is slice 27.

## Files it expects to touch

- `game-server/game-service/common/constants/game.go`: `ActionResetPassiveTree = "reset_passive_tree"`
- `game-server/game-service/internal/gameserver/passive_reset.go` (new) and `passive_reset_test.go`:
  `Server.ResetPassiveTree`, the payload parse (`reset_id` UUID, `price` whole ≥ 0), the refusals
  with words and reason codes (U24, U25), `passiveResetTimeout` (6 s), the price function the
  server is built with (default `passivetree.ResetPrice`), `takeResetRanks` (replace, never merge)
- `game-server/game-service/internal/gameserver/passive_spend.go`: the per-member passive-write
  guard (U28) taken by the spend too
- `game-server/game-service/internal/gameserver/hub.go`: dispatch off the loop, a refusal helper
  carrying `reason` (as `refuseField`)
- `game-server/game-service/internal/gameserver/server.go`: `PassiveResetter` in `CharacterReader`
- `game-server/game-service/grpc/character/client.go` and its test: `ResetPassiveRanks`
- `game-server/game-service/internal/game/session.go` (or a sibling): a body ranks replace that
  re-runs `ApplyPassiveBonus` downward (cap current at the new max, HP ≥ 1)
- `game-server/game-service/internal/game/specialization.go` and its test: the inverse of
  `gainedSpecialization` (Sellsword parry max back to 3, charges capped; Berserker price returned)
- `game-server/game-service/internal/types/messages.go`, `internal/serializer/state_serializer.go`:
  `passive_reset_price` on `current_player`, HUB world only
- `game-server/game-service/internal/components/metrics/prom.go`: the known action

## What to Build

`reset_passive_tree { reset_id, price }` from the connection's player: refused, with nothing called,
outside the HUB world, while queued, with nothing held (at price 0 only), with a malformed payload,
or when `price` differs from the server's price at the HUB body's level, from the one price
function the wire shows too *(amended 2026-12-02, review)*. Otherwise, under the member's passive-write guard and
within 6 s, `ResetPassiveRanks` with the reset id; on success every record copy playing that
character takes the answered ranks (replaced) and the HUB body is replaced and re-bonused, the
specialization's one-off changes undone. Unknown or failed: "Could not reset. Try again."
(`failed`), and an unknown outcome re-reads the ranks once on its own 3 s context (record and body
replaced; a Warn line if unanswered) *(amended 2026-12-02, review)*; `cleared = false` (applied or
not, as recorded): record takes the ranks answered, "Nothing to unlearn.". The hub state carries
`passive_reset_price`.

**Before this slice closes**, the orchestrator runs `record-decision` for the ADR amending
ADR-0083's Consequences (ranks fall at a reset; game-service serialises a member's passive writes).
That ADR is not written by `develop`.

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: A reset at the Confessor §Acceptance Criteria, "Socket and charge", every
      line that holds at price 0 (the price-0 reset, queued, not in town, nothing held, malformed,
      price changed, off the loop, replace not merge, the HUB body, the spend race, the price on
      the wire, the metrics).
- [ ] No wallet call is made at price 0 (the server has no wallet in these tests).
- [ ] Every refusal is `{ action, error, payload: { reset_id, message, reason } }` with U25's code
      and the reset id it answers (empty when it cannot be read) *(amended 2026-12-02, review)*.
- [ ] `make test` (lint and check included) green in game-service.

## Blocked By

I-8RZ51-25 (the RPC and the price function).

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor: U2, U12, U21–U29, §Edge States (queued, mid-spend race,
nothing spent, character-service down, double press, Sellsword, low HP, ready check), §API surface
(reset, own state). User stories 7–16, 24.

## TDD Approach

- RED: a hub test where `reset_passive_tree` with ranks held leaves `current_player.passive_ranks`
  empty on the next state.
- GREEN: the action, the call, the record and body replace.
