---
id: I-310T5-2
status: done
implements: FS-310T5
blocked_by: []
labels: [ready-for-agent]
title: "FS-310T5 slice 2: a carried party key takes a bag space in every member's 30 (game-service)"
---
Implements FS-310T5 §F (Requirements 30–32)

**Lane: agent (AFK), by the owner's override "do the server work" (charter B2, 2026-12-02).**
game-service only. No wire change: the key flags already ride the state; nothing is persisted.

## What to Build

The bag's capacity check counts, beside the bag's items, each key the member's party carries on
the member's floor: the stair key (a Hidden Key seal's `KeyCarried` while the seal is unbroken), the
reliquary key (a reliquary challenge's `KeyCarried`), the cage key (the captives' `KeyCarried`).

- One helper (e.g. `internal/game/carried_keys.go`, `carriedKeys(member) int`) derives the count
  the same way `state_serializer.go` derives `key_carried`, `reliquary_key_carried` and
  `cage_key_carried` (~159, ~208, ~787), reading the seal, challenge and captives components of the
  member's floor. Components stay data only; the helper is the behaviour. Optionally the serializer
  reads the same helper so the two cannot drift; if so, its output is byte-identical.
- `bagFull` (`session.go` ~2842) takes the key count, and every caller passes it: pickup
  (`moveItemToSatchel` ~2881), unequip (`handleEquip` ~3021), the purchase's check and delivery
  (`purchase.go` ~366, ~587). At items + keys ≥ `BagCapacity` they refuse `ErrBagFull` /
  `bag_full` as today; an equip swap stays allowed.
- Taking a key (the stair key, the reliquary key, the cage key) never reads the bag: never refused
  for a full bag; the bag may read over 30 and FS-HRH2J R36 holds.
- The hub and the fields carry no key flags: their capacity is unchanged.

Expected files: `game-server/game-service/internal/game/{carried_keys,session,purchase}.go`,
`bag_capacity_test.go` (+ a `carried_keys_test.go`); read only: `internal/components/{seal,challenge,encounter}.go`,
`internal/serializer/state_serializer.go` (touched only if it adopts the helper). Touches `session.go`,
which I-310T5-1 also touches (other regions): not in the same wave.

## Acceptance Criteria

- [ ] 29 items + 1 carried key: pickup, unequip and buy are refused `ErrBagFull` / `bag_full`; nothing moves, the item stays worn or where it lay.
- [ ] 28 items + 1 key: a pickup is taken; 29 items + no key: taken; three keys count three.
- [ ] An equip swap at items + keys = 30 is allowed.
- [ ] A broken Hidden Key seal's key counts none (as the state sends none).
- [ ] Taking each of the three keys with 30 items in the bag succeeds; every item stays.
- [ ] The helper's count equals the serialized flags' count for the member's floor in each case.
- [ ] Hub and field capacity tests pass unchanged; `make test` (and `make lint`, `make check`) green.

## Blocked By

None

## Spec Reference

FS-310T5 §F R30 (the count and its callers), R31 (a key is never refused), R32 (run only, nothing
persisted); user stories 23–25. The client's count is I-310T5-5.

## TDD Approach

- RED: extend `bag_capacity_test.go`'s table with a carried stair key at 29 items: pickup refused.
- GREEN: the helper and `bagFull(bag, keys)` threaded through its callers.
