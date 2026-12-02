---
id: I-PG5A4-1
status: done
implements: FS-PG5A4
blocked_by: []
labels: [ready-for-agent]
title: "FS-PG5A4 slice 1: auth-service keeps a member's seen tutorial cards (table, two RPCs, proto regenerated)"
---
Implements FS-PG5A4 §D (Requirements 25–28), §API surface (gRPC)

**Lane: agent (AFK), by the owner's override "do the whole thing, including the server work"
(charter spire-objects-speak item 2, D3, 2026-12-02).** auth-service and `game-server/common` only.
ADR-0111 is the constraint: an opaque card-id set per member, idempotent mark.

## What to Build

auth-service answers which tutorial cards a member has seen and marks one seen, over two new RPCs.

1. **Proto** (`game-server/common/api/proto/auth/auth.proto`): `rpc ListSeenTutorialCards(ListSeenTutorialCardsRequest) returns (ListSeenTutorialCardsResponse)`
   (`{ member_id }` → `{ repeated string card_ids }`) and `rpc MarkTutorialCardSeen(MarkTutorialCardSeenRequest) returns (MarkTutorialCardSeenResponse)`
   (`{ member_id, card_id }` → `{}`). Regenerate with `make gen` in `game-server/common`; never
   hand-edit `auth.pb.go` / `auth_grpc.pb.go`; commit them with the `.proto`. `Handler` embeds
   `UnimplementedAuthServiceServer`, and the other services' auth clients (game-service, items-service,
   payment-service, api-gateway) only gain methods, so nothing else needs to change to build.
2. **Migration** (the next free number at build time, today `000015`):
   `member_tutorial_cards (member_id UUID NOT NULL REFERENCES members(id) ON DELETE CASCADE, card_id TEXT NOT NULL, seen_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (member_id, card_id))`, with its down.
3. **Layering (CLAUDE.md DDD-lite):** the handler parses `member_id` and formats the reply; the
   member service owns the card-id shape rule (`^[a-z][a-z0-9_]{0,63}$`, R25) and calls the
   repository; the repository alone holds the SQL: `SELECT card_id ... WHERE member_id = $1` and
   `INSERT ... ON CONFLICT (member_id, card_id) DO NOTHING` (keeps the first `seen_at`, R26). A
   foreign-key violation on the mark (no such member) translates to a sentinel via
   `commonhelpers.WrapDBErr` and answers `NotFound`; a bad UUID or a card id outside the shape
   answers `InvalidArgument`. Log with `slog`. Trace wrappers follow the package's `*_trace.go`
   pattern if the repository's other methods have them.
4. **Spec record:** add the two RPCs to `game-server/auth-service/SPECIFICATION.md` "## gRPC —
   AuthService contract" (the reference section, not a thin line).

Expected files:
- `game-server/common/api/proto/auth/auth.proto`, `auth.pb.go`, `auth_grpc.pb.go` (regenerated)
- `game-server/auth-service/migrations/0000NN_create_member_tutorial_cards.{up,down}.sql`
- `game-server/auth-service/internal/member/handler.go` (two methods, the `Service` interface)
- `game-server/auth-service/internal/member/service.go` (or a new `tutorial_cards.go` beside it: the shape rule, list, mark)
- `game-server/auth-service/internal/member/repository.go` (+ `repository_trace.go` if traced)
- tests: `internal/member/tutorial_cards_test.go` (service, fakes), an opt-in DB test for the repository (`docs/db-tests-guide.md`)
- `game-server/auth-service/SPECIFICATION.md` (gRPC contract section)

## Acceptance Criteria

- [ ] `ListSeenTutorialCards` answers the member's card ids; none → an empty list.
- [ ] `MarkTutorialCardSeen` inserts once; a second mark succeeds and keeps the first `seen_at`; two racing marks leave one row.
- [ ] A card id outside `^[a-z][a-z0-9_]{0,63}$` or a member_id that is not a UUID → `InvalidArgument`; a mark for a missing member → `NotFound`.
- [ ] The service never checks a card id against a list (ADR-0111 2).
- [ ] SQL only in the repository; the handler only parses, calls and formats.
- [ ] Deleting a member deletes its rows (DB test).
- [ ] Generated Go regenerated with `make gen`, not hand-edited; every service that imports `common` still builds.
- [ ] `make test` green in `game-server/auth-service`; the DB test passes under the opt-in DB run.

## Blocked By

None

## Spec Reference

FS-PG5A4 §D R25 (shape only), R26 (idempotent), R27 (table), R28 (two RPCs, layering); §API surface
(gRPC); ADR-0111; user stories 20, 21.

## TDD Approach

- RED: a service test that marks `welcome` twice through a fake repository and lists `["welcome"]`; one that refuses `Welcome!` with `InvalidArgument`.
- GREEN: the shape rule in the service, the repository's upsert and list, the handler's two methods.
