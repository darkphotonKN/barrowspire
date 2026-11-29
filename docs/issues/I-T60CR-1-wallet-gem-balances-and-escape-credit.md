---
id: I-T60CR-1
status: done
implements: FS-T60CR
blocked_by: []
labels: [ready-for-agent]
title: "FS-T60CR slice 1: wallet's diamond and fulgurite balances, the escape credit verb and the balance read"
---
Implements FS-T60CR §D R20–R24

## What to Build
wallet-service gains the two non-trade balances and the Account verb that credits all three
currencies, and its read returns them. No consumer yet (slice 2 calls the verb).

- Migration `000010`: `accounts.diamonds` and `accounts.fulgurite`, `BIGINT NOT NULL DEFAULT 0`, each
  with `CHECK (>= 0)`; down drops both. Update `docs/schema/accounts.md`.
- Domain (`domain/account/account.go`): `Diamonds`, `Fulgurite` on the Account and in
  `ReconstituteParams`; `NewAccount` births them at 0; `Reconstitute` answers `ErrCorruptAccountState`
  on a negative gem balance. A verb `CreditEscape(gold, diamonds, fulgurite)`: each ≥ 0 and at least
  one > 0, else a new `ErrInvalidAmount` in `errors.go`; adds all three in one change.
  Gems are never touched by holds, Withdraw, Debit or any marketplace path.
- Repository (`account_repository.go`): load and save the two columns under the existing OCC `Save`.
- Read: `query/get_account_query.go` selects both (LEFT JOIN and GROUP BY kept), `dto/account_dto.go`
  carries them, `common/api/proto/wallet/wallet.proto` `GetAccountResponse` gains `diamonds` and
  `fulgurite` (new field numbers), `make gen` in `game-server/common` and the generated Go committed
  with it, `grpc/handler.go` maps them.
- DDD-lite: SQL only in the repository and the query; the handler only maps.

Files: `game-server/wallet-service/migrations/000010_*`, `internal/account/domain/account/account.go`
(+ `errors.go` if needed, tests), `internal/account/repository/account_repository.go` (+ test),
`internal/account/query/get_account_query.go`, `internal/account/dto/account_dto.go`,
`internal/account/grpc/handler.go` (+ test), `game-server/common/api/proto/wallet/wallet.proto` and its
generated Go, `game-server/wallet-service/docs/schema/accounts.md`.

## Acceptance Criteria
- [ ] After the migration every account reads diamonds 0, fulgurite 0; the columns refuse a negative value
- [ ] `CreditEscape` refuses a negative amount and an all-zero credit, and adds gold, diamonds and fulgurite in one save otherwise
- [ ] Reconstituting an account with a negative gem balance answers `ErrCorruptAccountState`
- [ ] `GetAccount` returns `diamonds` and `fulgurite`, a hold-less account included
- [ ] No hold, debit, withdraw or marketplace path reads or writes the gem balances
- [ ] `make test` passes in wallet-service; the opt-in DB tests cover the migration and the save

## Blocked By
None

## Spec Reference
FS-T60CR §D R20–R24. User stories 4, 18, 19, 22.

## TDD Approach
- RED: `CreditEscape(10, 1, 0)` on a fresh account leaves gold 10, diamonds 1, fulgurite 0; `CreditEscape(0, 0, 0)` is refused
- GREEN: the fields, the verb, then the repository and the read
