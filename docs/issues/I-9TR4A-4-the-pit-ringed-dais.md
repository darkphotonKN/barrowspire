---
id: I-9TR4A-4
status: done
implements: FS-9TR4A
blocked_by: [I-9TR4A-3]
labels: [ready-for-agent]
title: "FS-9TR4A slice 4: the pit-ringed dais: ledge round the rim, Levitate crosses, Far Hand's pile at the caster's feet"
---
Implements FS-9TR4A §A (R4 dais, R9 layDais), §D (R27-R30), §E (R36)

**Lane: AFK (game-service).** Needs `Spare` from slice 3. **Hotspot:** `game/timed_open.go` (the
dais completion branch). Keep it in `challenge_dais.go` and call it from the open's completion.

## What to Build

- **`daisFits(d) (dais BarredRoom, ok)` and `layDais(d, dais) error` (R4, R9, R27):** callable
  without the draw (the room trial calls `layDais` directly). A spare dead end whose room is
  `ShapeRectangle`, at least 5 wide and 6 deep in the Chasm's frame (`chasmFrameOf`), with the chest
  within 6 cells of the apron's cell at u = c. The lay reads that frame: apron row v = 0; island
  (c, D−3), c = ⌊W/2⌋; ledge column u = L (L = 0 or W−1 on the challenge stream) from v = 1 to D−1,
  then row v = D−1 from L to c, then the spur (c, D−2); every other v ≥ 1 cell pit, laid as
  `BarrierPit` rects; spike plates (undetected traps, on top of the floor's count) on every other
  ledge cell along its walk, from the first. The better chest goes on the island. Hold the room's
  ground through the occupied-area check, as `digChasm` does, so nothing else lands on it. Register
  the dais in the draw's kind list.
- **Far Hand's pile (R30):** when a dais chest's open completes for a delver whose body centre is
  beyond 60 px of the chest, its rolled item ids move into a new `CreateDropPileEntity` at that
  delver's feet, and the chest stays open with an empty list. Currency collection, if FS-T60CR has
  landed, stays the opener's as on any open. Other chests are unchanged.
- **Levitate (R29):** no code. A test holds that an afloat delver crosses the dais pits and one whose
  afloat ends over them is set down on a bank.
- **A census (report only):** over many seeds, how often each kind fits and is drawn. Put the dais
  share in the PR or report, since spare plain rectangles may be rare.

## Files expected

- `game-server/game-service/internal/game/challenge_dais.go` (new), `challenge.go` (kind list),
  `timed_open.go` (call the dais branch on completion), `challenge_tuning.go` (dais minimums if not
  reusing levelgen's)
- Tests: `challenge_dais_test.go` (shape: the only walkable route from the apron to the island is
  the ledge, spikes on alternate ledge cells, pits shut), a Far Hand pile test beside
  `class_book_far_hand_test.go`, a Levitate crossing test beside `class_book_levitate_crossing_test.go`,
  the census in `challenge_test.go`
- Not expected: any `systems/book*` change, client files

## Acceptance Criteria

- [ ] `layDais` on a hand-built 5×6 and an 8×7 plain dead end gives an island reachable from the apron
      only along the ledge, alternate ledge cells holding undetected spike plates, every other cell
      a shut pit.
- [ ] A shaped room, or one under 5×6, does not fit.
- [ ] A delver with no page walks the ledge to the chest and opens it. A Levitating delver crosses
      the pits. An afloat that ends over the pit sets the delver down on a bank.
- [ ] Far Hand opening the dais chest from the apron lays its items in a drop pile at the mage's
      position and leaves the chest open and empty. Opened from beside it, the items stay in the
      chest.
- [ ] The census reports each kind's share. All three kinds appear over the sampled seeds.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Blocked By

I-9TR4A-3

## Spec Reference

FS-9TR4A §A R4, R9, §D R27-R30, §E R36. User stories 15-18, 23. Edge States: Levitate ends mid-pit,
the pile on a spike cell, full bags, opened from the spur.

## TDD Approach

- RED: a BFS over the laid dais's walkable cells from the apron reaches the island only through
  ledge cells. A Far Hand completion from 4 cells off yields a pile at the mage.
- GREEN: the frame and the lay, then the completion branch.
