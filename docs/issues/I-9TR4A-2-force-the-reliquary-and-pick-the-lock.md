---
id: I-9TR4A-2
status: done
implements: FS-9TR4A
blocked_by: [I-9TR4A-1]
labels: [ready-for-agent]
title: "FS-9TR4A slice 2: forcing the reliquary with its ambush, Pick the Lock opening it, Far Hand refused"
---
Implements FS-9TR4A §B (R17-R19), §E (R35, R37 reliquary_open)

**Lane: AFK (game-service).** **Hotspot:** `game/timed_open.go` and `components/timed_open.go`
(I-KX24C-1, I-T60CR-3 touch the open path). Rebase onto whichever lands first and keep the
force branch in its own function.

## What to Build

- **Force (R17):** a new timed target kind `TimedTargetForce` (`"force"`) of `ReliquaryForceDuration`
  (6.0 s, a timing: not paced). An interact on a locked reliquary with no key carried starts it in
  place of slice 1's stand-in refusal. That refusal goes. FS-MQYEX's cancel rules hold. On
  completion: unlock, open as a timed open completes (`openContainer`), and wake the chest's ambush
  at its spot on the forcer (`wakeAmbush`, 2–4, once). No ambush on a cancel.
- **Pick the Lock (R18):** `pageInteractables[PagePickTheLock]` takes a shut cage or a locked
  reliquary. The cast gate refuses an unlocked one. A new one-method port
  `ReliquaryOpener.OpenReliquary(reliquary, opener uuid.UUID) error` in `PageEntryPoints`
  (`Reliquaries`), which the session supplies (`class_book.go`). The effect routes a reliquary
  there and a cage to `Cages` as today. At completion it unlocks and opens the chest at once: no
  timed open and no ambush. A chest unlocked or opened meanwhile is refused `reliquary_open` with
  nothing spent.
- **Far Hand (R19):** `farHandTarget` (systems) and `farHandWorks` (game) refuse a container while it
  is `Locked`.
- **Wire (R35):** the forcer's `timed_open.target_kind` is `force`.

## Files expected

- `game-server/game-service/internal/components/timed_open.go` (`TimedTargetForce`),
  `internal/systems/timed_open.go` (duration by kind, if it is held there),
  `internal/game/timed_open.go` (the force branch), `internal/game/challenge*.go` (force start and
  completion, `OpenReliquary`)
- `game-server/game-service/internal/systems/book_pick_the_lock.go`, `systems/book.go` (target table,
  cast gate, `PageEntryPoints.Reliquaries`), `internal/game/class_book.go` (supply the port)
- `game-server/game-service/internal/systems/book_far_hand.go`, `internal/game/class_book_far_hand.go`
- Tests: `class_book_pick_the_lock_test.go`, `book_pick_the_lock_test.go`,
  `class_book_far_hand_test.go`, `timed_open_test.go`, `challenge_test.go`

## Acceptance Criteria

- [ ] E on a locked reliquary without the key starts a 6 s `force`. Moving or a hit ends it, and
      nothing wakes.
- [ ] A completed force opens the chest and wakes one 2–4 pack on the forcer. A second force or open
      wakes none. A solo delver can force it.
- [ ] Two delvers forcing together: one completion, one ambush.
- [ ] Pick the Lock on a locked reliquary, completed, leaves it open with no ambush and no timed
      open. On one the key unlocked during the cast, it is refused `reliquary_open` and the
      page is unspent. On an unlocked one at the cast, it is no target. Cages still work as before.
- [ ] Far Hand on a locked reliquary is no target (cast) and `ErrNoFarHandWork` (reach). After
      unlocking, Far Hand opens it.
- [ ] Pick the Lock completing during another delver's force opens the chest, ends the force, and
      wakes nothing.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Blocked By

I-9TR4A-1

## Spec Reference

FS-9TR4A §B R17-R19, §E R35, R37. User stories 3, 5, 6. Edge States: two forcers, Pick during a
force, key taken mid-force.

## TDD Approach

- RED: a fixture floor's reliquary, an interact with no key, then 6 s of ticks gives an open chest
  and an ambush pack in another room. A step at 3 s gives a shut chest and no pack.
- GREEN: the timed kind, the completion branch, then the page port and Far Hand's refusals.
