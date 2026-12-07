---
id: I-544VP-2
status: done
implements: FS-544VP
blocked_by: [I-544VP-1]
labels: [ready-for-agent]
title: "FS-544VP slice 2: offer one bag find at the altar, a 2 s timed interact that takes it out of the run and records it on the body (game-service)"
---
Implements FS-544VP §B (R8–R15), §D R22–R23 (`sent_home`, `offer`, `item_id`, refusals)

**Lane: agent (AFK), charter.** game-service only. WS contract only (ADR-0004); no proto.

## What to Build

- `PlayerSessionInteractPayload` gains optional `item_id` (`omitempty`), threaded through
  `interactOrTake` / `interactFrom` to the altar's handler (`types/messages.go`; `session.go`
  interact dispatch beside `isHallowedAltar`, ~2397).
- `reachTransferAltar(playerID, delver, reach, altar, itemID)` in `transfer_altar.go`, after
  `delverInPlay` and `inReachOf` as today: refuse `already_sent` when the body has a sent-home
  record; refuse `not_sendable` when `item_id` is missing or does not name an item entity in this
  delver's `ItemIDList` with `Unsafe` and no `InstanceID` (R8, R11). Refusals go through
  `sendRefusalToPlayer` on `interact`. A pass starts the timed interact.
- `components.TimedTargetOffer = "offer"`; `TimedOpenComponent` gains the offered item's entity id
  (zero for every other kind). `TimedOpenSystem` completes `offer` per delver: FS-MQYEX R16's
  shared-target end does not apply to it (`completedOn` keyed by target for the other kinds only),
  so two delvers at one altar both complete (R13). Duration 2 s, the prayer's (R12).
- `advanceTimedOpens` case `offer` → `completeOffering(delverID, altar, itemID)`: re-check R8 and
  R9; on a pass remove the item from the bag and its entity from the world, and add the
  **sent-home record** component to the body holding `extractedItemFrom(item)` (its presence spends
  the use); info log (R14). On a fail do nothing.
- Player state `sent_home: true` (`omitempty`) beside `blessed` (`types/game.go` ~72, serializer).

Expected files: `game-server/game-service/internal/game/transfer_altar.go` (+ tests),
`internal/game/session.go` (interact dispatch and payload threading only),
`internal/types/messages.go`, `internal/types/game.go`, `internal/components/timed_open.go`,
new `internal/components/sent_home.go`, `internal/ecs/entity.go`, `internal/systems/timed_open.go`,
`internal/game/timed_open.go`, `internal/serializer/state_serializer.go`. **Hotspot:** `session.go`
is edited by FS-2A6D8 (floor change) and FS-36KZS; this slice touches only the interact path.

## Acceptance Criteria

- [x] An interact with a bag find's `item_id` starts a 2 s `offer`; move, hit or attack cancels it,
      nothing sent, use not spent.
- [x] Completion: item gone from bag and world, bag count −1, body holds the record, state
      `sent_home: true`, `timed_open` gone.
- [x] `not_sendable`: no `item_id`, a worn item, a safe item, another delver's item, a non-item
      entity. `already_sent`: a second sending at any altar. Dead, escaped, spectating and
      out-of-reach: refused as any interact. Nothing changes on a refusal.
- [x] Two delvers offering at one altar at once both complete.
- [x] An item equipped, destroyed or drunk mid-offering: not sent, use not spent.
- [x] Container, search, pray and force timed opens behave exactly as before (existing tests green).
- [x] The record and `sent_home` survive a floor change and a reconnect.
- [x] `make test`, `make lint`, `make check` green.

## Blocked By

I-544VP-1 (the altar entity)

## Spec Reference

FS-544VP §B R8–R15, §D R22–R23; Edge States (no eligible item, already sent, interrupted, item
changes, two delvers, disconnect during the offering); user stories 2, 4–9, 12, 13, 17, 21.

## TDD Approach

- RED: a seated delver with one unsafe find beside an altar sends `interact {entity_id, item_id}`;
  after 2 s of ticks the bag is one shorter and the body has the record.
- GREEN: the payload field, the handler, the `offer` kind and its completion.
