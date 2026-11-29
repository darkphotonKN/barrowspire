---
id: I-0CQS4-1
status: done
implements: FS-0CQS4
blocked_by: [I-KX24C-4, I-T60CR-4]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 1: hidden caches laid, sensed by class, sent once detected, opened and rolled on their own row"
---
Implements FS-0CQS4 §A (R1-R4), §B (R5-R10), §C (R11-R15), §H R45 (`layHiddenCache`)

**Lane: AFK (game-service).** Wire: hidden caches ride `containers` with `kind: "hidden_cache"`,
no new field. **Hotspots:** `loot_tuning.go`, `container_roll.go`, `currency_roll.go` (the KX24C
chain) and `components/container.go`, `run_currency.go` (T60CR-3/-5): this slice goes after them.

## What to Build

- `ContainerKindHiddenCache` (`"hidden_cache"`). `DetectableComponent` gains a sensed mark (a
  hidden cache: detection reach by the seer's class).
- **`layHiddenCache(at point) *ecs.Entity`** (§H R45): stands one shut hidden cache at a world
  point with its sensed `Detectable`, no collision, held in the occupied areas. It reads no
  `dungeonFloor`, so the dev room trial (FS-JKGJF) can call it directly.
- The dungeon floor build lays 1-2 (floor 1) or 1-3 (floors 2+) of them after the traps
  (`HiddenCachesFloor1`, `HiddenCachesDeeper`), each on a wall-adjacent room floor cell off
  doorways, at most one per room, never in the start, a hidden, the stairs or a challenge room,
  through `layHiddenCache`. Put the wall-adjacent spot finder where slice 3 (wall clues) can reuse
  it. A floor of buildings lays none.
- `DetectionSystem`: a sensed detectable is detected within `HiddenCacheSenseCells` (5) of an
  in-play archer or mercenary (`PlayerComponent.Class`), `HiddenCacheNoticeCells` (1) of any other
  delver; every other detectable keeps `DetectionRadius`. Witchlight and Tracker's Eye reveal it
  with no change (check with a test).
- `bayCalls` gains an unopened hidden cache (detected or not), 6 cells, as today's calls.
- `interactFrom` refuses an undetected `Detectable` target as `ErrEntityNotFound` (Far Hand goes
  through it too). The Cutthroats' tip stays secret-door-only (pin with a test).
- The hidden-cache row in `loot_tuning.go` (no items, potion 15%, gold 100% 10-25, diamond 2%,
  fulgurite 0), chosen by `containerKindOf`/`containerRollFor`, rolled by FS-KX24C's draws in
  KX24C §A R10's order, with the gold floor scale and the party bonus. Its gold and gem go to the
  currency seam with the hidden cache as source and the timed open's finisher as taker; its potion
  lands in its item list. Open stays open, rolled once.

## Files expected

- `game-server/game-service/internal/components/container.go`, `components/detection.go`
- `internal/systems/detection.go` (+ `detection_test.go`), `internal/systems/book_reveal.go` (+ test)
- `internal/game/hidden_cache.go` (new: `layHiddenCache`, the floor's laying, the tunables) and
  `hidden_cache_test.go`
- `internal/game/dungeon_floor.go` (the call after `layTraps`), `internal/game/session.go` (the
  detection system's construction; the undetected-target refusal in `interactFrom`)
- `internal/game/loot_tuning.go`, `container_roll.go` (+ tests)
- Not expected: the serializer (its `unseen` already covers it), `types/messages.go`, any client file

## Acceptance Criteria

- [ ] Seeded floors: floor 1 lays 1-2, floors 2+ 1-3, wall-adjacent, off doorways, one per room,
      never in the start, hidden, stairs or a challenge room; a floor of buildings none.
- [ ] `layHiddenCache` on a session with no `dungeonFloor` stands one that is detected, opened and
      rolled as on a dungeon floor; the floor build makes hidden caches only through it.
- [ ] Undetected: in no recipient's `containers`; an interact or Far Hand cast naming it is refused
      not found.
- [ ] An archer or mercenary 5 cells away detects it; a warrior or mage 2 cells away does not, 1
      cell away does; traps and secret doors stay 2 cells for every class; an ally or the hound
      never detects.
- [ ] One member's detection is every member's for the floor's life; a witchlight (3 cells) and
      Tracker's Eye (10) detect it.
- [ ] A standing hound within 6 cells bays toward an unopened one, detected or not; not once open.
- [ ] The Cutthroats' tip never names a hidden cache.
- [ ] A reach starts a 1.5 s timed open; moving cancels; completion opens it; a seeded first open
      rolls the row with a pinned draw count; a second open rolls nothing; it stays `is_open: true`.
- [ ] A solo opener's `run_currency.gold` rises by the rolled gold; a party of three in play splits
      it and gets `currency_plunder` as FS-T60CR says; a gem goes to the opener.
- [ ] `make test` (with lint and check) passes in game-service.

## Blocked By

I-KX24C-4 (the plunder roll, potion bucket, gold and gem draws and party bonus, in its hotspot
files) and I-T60CR-4 (run currency collected and split through the seam).

## Spec Reference

FS-0CQS4 §A R1-R4, §B R5-R10, §C R11-R15, §H R45; user stories 1-10, 26-28; Edge States: two
openers, a broken open, the sensing delver dies, full bags, sensed through a wall, no fitting room.

## TDD Approach

- RED: a mercenary 4.9 cells from a hidden cache detects it on the tick; a mage at 1.5 cells does not.
- GREEN: the sensed mark and the per-class reach in `DetectionSystem`, then the laying, the row and
  the seam call.
