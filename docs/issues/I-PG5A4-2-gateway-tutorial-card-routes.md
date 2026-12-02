---
id: I-PG5A4-2
status: done
implements: FS-PG5A4
blocked_by: [I-PG5A4-1]
labels: [ready-for-agent]
title: "FS-PG5A4 slice 2: the gateway's member tutorial-card routes, contract and client regenerated"
---
Implements FS-PG5A4 §D (Requirements 21–22, 29), §API surface (REST)

**Lane: agent (AFK), by the owner's override (charter item 2, D3).** api-gateway, plus the
regenerated client file in game-client. Generated code is never hand-edited (`docs/contract-guide.md`).

## What to Build

Two typed huma operations in the member group, the member taken from the token
(`commonauth.IdentityFromCtx`), never the path or a body:

- `GET /api/member/tutorials` (`list-my-seen-tutorial-cards`) → `200 { seen: string[] }`.
- `POST /api/member/tutorials/{cardId}/seen` (`mark-tutorial-card-seen`) → `204`, `DefaultStatus:
  http.StatusNoContent` as the mailbox's mark-read; `cardId` carries `pattern:"^[a-z][a-z0-9_]{0,63}$"`
  so a bad id is `422 · VALIDATION_FAILED` at the boundary.

Errors per §API surface: `401 · UNAUTHENTICATED`, `404 · NOT_FOUND` (gRPC `NotFound`), `500 ·
INTERNAL_ERROR`, `503 · SERVICE_UNAVAILABLE` (auth-service unreachable), through the group's existing
error mapping (`guard`). The gateway's auth `Client` gains the two calls and the handler's `AuthClient`
interface (the consumer owns it) gains them; test fakes gain them too.

Then `make openapi client` in `game-server/api-gateway`; commit `openapi.yaml` and
`game-client/src/api/generated/schema.d.ts` with the routes. `make gates` passes (no breaking change:
additions only).

Expected files:
- `game-server/api-gateway/internal/gateway/auth/typed.go` (two `register…` funcs, registered with the group)
- `game-server/api-gateway/internal/gateway/auth/wire.go` or `model.go` (the `{ seen }` body)
- `game-server/api-gateway/internal/gateway/auth/client.go`, `handler.go` (`AuthClient`)
- `game-server/api-gateway/internal/gateway/auth/typed_tutorials_test.go` (new)
- `game-server/api-gateway/openapi.yaml` (regenerated), `game-client/src/api/generated/schema.d.ts` (regenerated)
- `game-server/api-gateway/SPECIFICATION.md` "## HTTP surface → downstream" reference table, if it lists member routes

## Acceptance Criteria

- [ ] `GET /api/member/tutorials` answers the token member's ids; none → `{ "seen": [] }`.
- [ ] `POST /api/member/tutorials/welcome/seen` → `204`, again → `204`.
- [ ] `POST /api/member/tutorials/Bad-Id/seen` → `422 · VALIDATION_FAILED` without calling auth-service.
- [ ] No token → `401`; auth-service down → `503 · SERVICE_UNAVAILABLE`; `NotFound` → `404 · NOT_FOUND`.
- [ ] The member id never comes from the request.
- [ ] `openapi.yaml` and `schema.d.ts` regenerated, not hand-edited; `make gates` and `make test` green in `game-server/api-gateway`.

## Blocked By

I-PG5A4-1 (the RPCs and the regenerated proto).

## Spec Reference

FS-PG5A4 §D R21–R22 (read once, mark on the button: the routes they use), R29 (two routes); §API
surface (REST); ADR-0111 3; user story 22.

## TDD Approach

- RED: a typed-route test with a fake `AuthClient` asserting the list body and the mark's `204`, and the `422` on a bad id with the fake never called.
- GREEN: the two operations and the client calls.
