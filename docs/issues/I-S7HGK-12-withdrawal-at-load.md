---
id: I-S7HGK-12
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-11]
labels: [ready-for-agent]
title: "FS-S7HGK slice 12: an ended board quest counts nothing and is withdrawn at load; a ready one paid by a withdrawal letter (game-service)"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Requirements X7–X14; X10's load)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **Counting stops** (X8): `countLocked` skips a held board quest whose completion number is below its cadence's current period by the module's clock.
- **Store** (`Store` interface, `Repository`): withdraw an in-progress row (DELETE conditional on in progress under that completion number); withdraw a ready row with its letter in one transaction (lock the row, apply only while ready under that completion, `CreateOutboxTx` the `mail.letter.requested` on `mailbox.events`, delete the row). Each answers whether it applied.
- **The withdrawal letter** (X12), beside `owedGoldLetter` in `mailbox_letter.go`: title "Withdrawn: <quest name>", body "The notice for <quest name> came down at the rollover before you handed it in. Its pay is enclosed here.", gold (if > 0) with no `credit_key`, each reward item as a `LetterRequestedTemplate` enclosure, expiry 9999-12-31T23:59:59Z, source `game.quest`; outbox id = event id = UUIDv5 of `quest:<character>:<quest>:<completion>` in a new fixed namespace. A ready quest with nothing to enclose is withdrawn with no letter.
- **At load** (X10): in `load`, under the guard, after the kept tracker's save and the store load, withdraw every held board quest whose period has ended (in progress: delete; ready: letter + delete; paying out, done, void: untouched), forget them in the tracker, then send the list and finish owed. A failed kept-tracker save skips the withdrawal for this seat.
- **Turn-in wins if first** (X14): no change to turn-in; prove the race with the conditional writes.

## Acceptance Criteria

- [ ] A fact after the rollover advances no quest of the ended period; a quest accepted in the new period advances.
- [ ] Loading a character with ended board quests: in-progress rows gone (and their quest items), a ready row gone with exactly one outbox row whose payload is X12's letter; paying-out, done and void rows untouched; the list sent after carries none of the withdrawn.
- [ ] The letter's id is the UUIDv5 of the reward key; writing it twice (a retried load) leaves one outbox row / one letter.
- [ ] A row moved to paying out before the withdrawal: no letter, no delete. A withdrawal first: `BeginPayout` finds nothing ready.
- [ ] A kept tracker whose save fails is not withdrawn.
- [ ] Repository tests against the DB (`make test-db` style, as `repository_payout_test.go`) for both withdrawals; game-service `make test` green.

## Expected files

- `game-server/game-service/internal/quest/progress.go` (`countLocked`), `progress_test.go`
- `game-server/game-service/internal/quest/repository.go`, `repository_test.go` (or a new `repository_withdraw_test.go`)
- `game-server/game-service/internal/quest/mailbox_letter.go` (`withdrawalLetter`), its test
- `game-server/game-service/internal/quest/module.go` (`Store`, `load`), `state.go` (ended-period check), a new `withdraw.go` if it reads better, with `module_test.go` fakes

## Blocked By

I-S7HGK-11

## Spec Reference

FS-S7HGK §Change: Board quests expire at the rollover; weekly quests: X7–X14, X10 (load). Acceptance Criteria "Withdrawal". Edge States: offline across rollovers, turn-in at the rollover's second, delivery withdrawn, ready with no reward, void quest. ADR-0128 Decisions 1–4.

## TDD Approach

- RED: `progress_test.go` a fact after the rollover on a fake clock counts nothing for the ended quest; a module test loading a store holding one in-progress, one ready, one paying-out, one done ended board quest.
- GREEN: the period check in counting, the store methods, the letter, the withdrawal in `load`.
