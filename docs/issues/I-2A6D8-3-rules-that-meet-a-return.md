---
id: I-2A6D8-3
status: done
implements: FS-2A6D8
blocked_by: [I-2A6D8-1]
labels: [ready-for-agent]
title: "FS-2A6D8 slice 3: once-per-floor only on a first arrival, the fallen lie where they fell, a failed purchase goes back on a kept shelf (game-service)"
---
Implements FS-2A6D8 §E

**Lane: agent (AFK), server work In under the hidden-escape charter.** game-service only. No wire
change (`LeftBehind` already reaches the serializer).

## What to Build

- Once-per-floor readiness (§E R26): `settlePartyOnNewFloor` readies a Guardian's Last Stand
  (`LastStandSpent` removed) and once-per-floor pages (`systems.ReadyBookForNewFloor`) only when the
  floor arrived on has never been visited this run, never on a return.
- The fallen (§E R29): the delver records the floor they fell on (on `PlayerComponent`, set where
  the elimination marks them); at every arrival `LeftBehind` = fallen and that floor ≠ the floor
  arrived on. Their transform is never moved (the formation reads only the living), so back on that
  floor the body lies where it fell.
- A purchase's release (§E R27): `releaseReserve` finds the merchant on the live floor or, after a
  floor change, in the store through the kept-floor lookup, and puts the ware back in his kept
  stock.
- Tests only, no code change expected (they assert the rules hold): the contract stays lost and
  killing the mark on return settles nothing (§E R28); a floor's carried key counts toward the bag
  only while the party stands on its floor (§E R31); allies stay behind and are there on return,
  statuses carry (§E R30); Floor Attributes follows the floor stood on (§E R32). A test that finds
  one of these not holding is a finding: report it, do not widen the slice silently.

Expected files: `game-server/game-service/internal/game/{session,purchase,kept_floors}.go`,
`internal/components/player.go`, the elimination path that marks the fallen (where
`IsEliminated` is set, `internal/systems/` or `internal/game/`), tests (`kept_floors_rules_test.go`,
`contract_test.go`, `bag_capacity_test.go`, purchase tests). **Hotspot: `session.go`**
(`settlePartyOnNewFloor` ~4000), also edited by I-2A6D8-1 and I-2A6D8-2: not in the same wave as
either.

## Acceptance Criteria

- [ ] Arriving on a visited floor leaves Last Stand spent and a used once-per-floor page used;
      arriving on a new floor readies both.
- [ ] A delver who fell on floor 2 is left behind on floor 3 and, back on floor 2, is not left
      behind and lies at the spot they fell.
- [ ] A purchase whose debit fails after the party left the merchant's floor restores the ware's
      `Left` on the kept merchant; the stock is right on return.
- [ ] A contract lost by leaving the mark's floor stays lost; the mark killed on return settles
      nothing and grants no Contract Settled.
- [ ] A reliquary key carried on floor 2 counts toward the bag on floor 2, not on floor 3, and
      again on floor 2.
- [ ] A hired ally left on floor 2 is there on return; poison, Blessing and Contract Settled carry.
- [ ] `make test`, `make lint` and `make check` in game-service are green.

## Blocked By

I-2A6D8-1 (the store and its lookup). Its tests drive the floor change down directly; it does not
need I-2A6D8-2.

## Spec Reference

FS-2A6D8 §E R26–R33; user stories 14, 15, 17, 19, 20, 24.

## TDD Approach

- RED: a Guardian with Last Stand spent on floor 2: change up to 3 (readied), spend it, change down
  to 2: assert still spent.
- GREEN: the first-arrival test in `settlePartyOnNewFloor`.
