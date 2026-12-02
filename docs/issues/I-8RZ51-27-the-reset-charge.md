---
id: I-8RZ51-27
status: done
implements: FS-8RZ51
blocked_by: [I-8RZ51-26]
labels: [blocked]
title: "FS-8RZ51 slice 27: the reset's charge, an idempotent wallet debit before the reset and a credit back if it fails (game-service)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §U-C (U9–U20), U27, §API surface

**Author: agent, server lane by the charter.** The charge path, built and tested behind a test
price; the rate stays 0, so live nothing moves. **wallet-service is not touched**: if `Debit` or
`Credit` turns out to lack something, stop and report, do not change it.

## Files it expects to touch

- `game-server/game-service/grpc/wallet/client.go` and its test: `Credit(ctx, amount, key)` with
  the same error kinds as `Debit` (`creditError`)
- `game-server/game-service/internal/gameserver/passive_reset.go` and `passive_reset_test.go`: the
  `ResetPurse` consumer interface (`Debit`, `Credit`), the key
  `passive-reset:<character id>:<reset id>`, debit → reset → refund, the refund's own 3 s context,
  the stage log helper in the merchant's format (U20), the refusal words and reasons of U13, U15, U16
- `game-server/game-service/internal/gameserver/fields.go`, `server.go`: an option giving the
  server the purse (as `WithWallet` gives runs theirs)
- `game-server/game-service/config/routes.go`: pass the wallet client as the purse
- `game-server/game-service/internal/gameserver/handler.go` (or `server.go`): reuse `asMember` and
  the record's token for the two calls

## What to Build

With a price above 0, after slice 26's checks: `Debit(price, key)` as the member; success (applied
or not) → the reset; not enough gold → "Your purse is too light for this penance."
(`not_enough_gold`); a definite non-debit → "Could not reset. Try again." (`failed`); unknown →
"Your purse did not answer. Try again." (`purse_unanswered`), Warn "outcome unknown" line, nothing reset. After the
debit: reset NotFound / InvalidArgument (`types.ErrResetRefused`) / `cleared = false` (applied or
not: a known id answers `cleared` as recorded) → `Credit(price, key)` on its own
context, "Could not reset. Your gold is returned." (`refunded`) or "Nothing to unlearn."; credit
failing → Warn "charged but not reset" line, "Could not reset. Try again."; reset unknown → no credit, Warn "outcome unknown" line, the ranks re-read, "Could not
reset. Try again.". Price 0 makes no wallet call. No server retries. At a price above 0 nothing is
refused as "Nothing to unlearn." before the calls, so the same id re-sent retries a failed refund
*(amended 2026-12-02, review)*.

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: A reset at the Confessor §Acceptance Criteria, "Socket and charge", every
      charge line (the debit as the member with the key, before the reset; each debit outcome; each
      reset outcome after a debit; the refund on its own context; convergence of a re-sent id;
      wallet-service, ledger, marketplace and gateway untouched).
- [ ] The convergence test: fakes keeping their own per-key dedup; the same reset id re-sent after
      each step's answer is lost ends charged ≤ 1, reset ≤ 1, refunded ≤ 1.
- [ ] *(Amended 2026-12-02, review)* A stale-record refund whose credit failed lands on the same id
      re-sent, the record emptied or not; a re-send after the record gained ranks still refunds;
      a known id answered `cleared = true` is never refunded.
- [ ] *(Amended 2026-12-02, review)* A line's level and `price` are the server's price, never the
      client's word.
- [ ] U20: every stage of a priced reset writes one slog line through one helper in the wandering
      merchant's format (`purchase.logged`, `internal/game/purchase.go`), fields first in this
      order: `session_id`, `member_id`, `reset_id` (the key), `character_id`, `level`, `price`,
      then `stage`. Info "Reset charged", "Reset applied", "Reset refused" (with `reason`), "Reset
      re-sent with the same id" (the player's re-send is the retry; the server never retries),
      "Reset refunded"; Warn "Reset outcome unknown" (`step`, `error`) and "Reset charged but not
      reset" (`why`, `error`), carrying what support needs to make it good. *(Amended 2026-12-02,
      review: and the re-read's "Reset re-synced" (Info, Debug at price 0) and Warn "Reset re-sync
      failed".)* Price 0 writes only
      applied/refused, at Debug.
- [ ] A test captures the log of one priced reset end to end (charged → applied; charged → refused
      → refunded; unknown → re-sent → applied) and finds every line by its `reset_id`; no line
      carries the bearer token.
- [ ] `make test` green in game-service.

## Blocked By

I-8RZ51-26 (the action, the reset, the guard and the refusal shape).

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor: U9–U20, U27, §Edge States (wallet down, not enough
gold, refund fails, double press, modded replay, restart between debit and reset, character
deleted), §API surface (debit, refund). User stories 17–20, 22, 25, 26.

## TDD Approach

- RED: with a test price of 20, a reset calls the fake purse's `Debit(20, "passive-reset:<c>:<r>")`
  before the fake character-service's reset.
- GREEN: the orchestration. Then one RED/GREEN per outcome row.
