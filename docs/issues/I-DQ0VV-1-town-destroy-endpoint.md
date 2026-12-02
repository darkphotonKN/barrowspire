---
id: I-DQ0VV-1
status: done
implements: FS-DQ0VV
blocked_by: []
labels: [ready-for-agent]
title: "FS-DQ0VV slice 1: destroy a town bag item over REST (items-service, items.proto, api-gateway, generated client)"
---
Implements FS-DQ0VV §D (Requirements 26–28), §API surface (REST `destroy-item-instance`, gRPC `DestroyItemInstance`)

**Lane: agent (AFK), by the owner's charter Bounds (2026-12-02).** Backend slice; the client only
gains the generated types and one `utils/api.ts` call.

## What to Build

One working endpoint, from the RPC to the generated client.

- `items.proto`: `rpc DestroyItemInstance(DestroyItemInstanceRequest) returns (DestroyItemInstanceResponse)`,
  request `item_instance_id`, `character_id` (no caller field; comment as the move's), empty response.
  **Edit the `.proto`, then `make gen` in `game-server/common`**; never hand-edit the Go under
  `common/api/proto`.
- items-service, DDD-lite (handler parses and formats, service holds the rules, SQL only in the
  repository):
  - handler: identity from context (`Unauthenticated`), id parse (`InvalidArgument`),
    `refuseCharacterCheck`, refusal → `refusal.GRPCStatus()`, `ErrNotFound` → `NotFound`, as
    `MoveItemInstance` (handler.go ~1262).
  - service: `ensureCharacterOwned`; one transaction under `LockAccountTx`; read the placement
    owner-scoped (`ItemPlacementTx`); missing, held by another character, or not in `BAG` →
    `ErrNotFound`; worn in any of the owner's loadouts (`wornByOwner`) → `ITEM_WORN`; status not
    `AVAILABLE` → `ITEM_NOT_AVAILABLE`; then the delete. One `slog` Info line per destroy (member,
    character, instance id, template id, rarity) (R27). No outbox, no event (R27). *(Amended
    2026-12-02, as built, FS-DQ0VV R27; was: "…, rarity, quantity)": `item_instances` has no
    quantity column, one row is one item.)*
  - repository: a conditional hard `DELETE FROM item_instances WHERE id AND owner_member_id AND
    character_id AND location='BAG' AND status='AVAILABLE'`; zero rows → `ErrNotFound`. The loadout
    FK's `ON DELETE SET NULL` stays as it is. **No migration.**
- api-gateway: `DELETE /api/items/instances/{id}` with required query `character_id` (uuid), a typed
  huma operation beside `registerMoveItemInstance` in `internal/gateway/item/typed.go`; `204`, no
  body; its own error list (401, 400, 404, 422, 500, 503) and a description naming the refusals by
  code, as the move's does. `client.go` / `model.go` gain the call. The gateway decides no rule.
- **Regenerate the contract**: `make openapi client` in `game-server/api-gateway`; commit
  `openapi.yaml` and `game-client/src/api/generated/` with the handler change. Never hand-edit them.
- game-client `src/utils/api.ts`: `destroyItemInstance(characterId, id)` through the generated client,
  throwing `ApiError` with the code as the move's call does.

Expected files: `game-server/common/api/proto/items/items.proto` (+ regenerated Go),
`game-server/items-service/internal/items/{handler,service,repository}.go` and tests,
`game-server/api-gateway/internal/gateway/item/{typed,client,model}.go` and tests,
`game-server/api-gateway/openapi.yaml`, `game-client/src/api/generated/schema.d.ts`,
`game-client/src/utils/api.ts`, `game-server/items-service/SPECIFICATION.md` and
`game-server/api-gateway/SPECIFICATION.md` (no edit beyond the lines already added; tick nothing).

## Acceptance Criteria

- [ ] The caller's own character's `AVAILABLE`, unworn bag item is deleted, the whole row (stack); the loadout is untouched.
- [ ] A stash item, another member's item, an item held by another character, a missing id and a second destroy of the same id each answer `NotFound` → `404 · NOT_FOUND`.
- [ ] A character not the caller's answers as the move's `refuseCharacterCheck` does.
- [ ] A worn item → `400 · ITEM_WORN`; a `LISTED`, `PENDING_SETTLEMENT` or `IN_RUN` item → `400 · ITEM_NOT_AVAILABLE`; nothing is deleted.
- [ ] A malformed id or missing `character_id` → `422 · VALIDATION_FAILED`; items-service down → `503`.
- [ ] No outbox row is written; one `slog` line is logged (no quantity, amended 2026-12-02); no migration file is added.
- [ ] `openapi.yaml` and `src/api/generated/` are regenerated, not hand-edited; the oasdiff ratchet passes (an added operation).
- [ ] `make test` in items-service (and the opt-in DB tests for the repository's conditional delete, docs/db-tests-guide.md) and api-gateway pass; `npx tsc --noEmit` passes in game-client.

## Blocked By

None

## Spec Reference

FS-DQ0VV §D R26–R28, §API surface (REST and gRPC rows), §Edge States ("Two tabs, one item", "Listed
from another tab", "A sold relic destroyed by its buyer"); user stories 28–31.

## TDD Approach

- RED: a service test where a worn bag item is refused `ITEM_WORN` and still exists; then the happy delete.
- GREEN: the service rules over a fake repository; then the repository's conditional delete under the DB tests; then the handler and gateway mapping tests.
