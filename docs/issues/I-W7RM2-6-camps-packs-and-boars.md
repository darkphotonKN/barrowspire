---
id: I-W7RM2-6
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-1, I-W7RM2-4, I-THHST-1, I-X2F2H-13]
labels: []
title: "FS-W7RM2 slice 6: seven bandit camps, four wolf packs and ten lone boars on the Road, with camp spots that name their creature and elite rule (game-service)"
---
Implements FS-W7RM2 §D (R16–R18, R20); §B R8 (camp and loose-point distances to the arrivals)

**Lane: agent (AFK).** Populates slice 1's reserved sites with slice 4's bandits, the Meadows' wolf
(I-X2F2H-13) and boar. The camp mechanism is FS-THHST's (I-THHST-1); this slice adds one thing to
it, a spot that names its own creature and elite rule (R16), as FS-THHST's first consumer to need
it.

> Coordination: `field_place.go` and `field_population.go` are hotspots shared with every THHST and
> zone slice: add the two optional spot fields only, never reshape `FieldCamp`. A spot naming
> neither rolls exactly as FS-THHST R3 says, so the Meadows' dens and every other camp are
> unchanged.

## What to Build

1. **Camp spots name their creature and elite rule** (R16): a camp member spot gains an optional
   archetype (stands that archetype at every spawn and respawn) and an optional elite rule
   (`FieldEliteAlways`, a never-elite rule, used in place of the place's `StandardElites`). A spot
   naming neither is unchanged. Level stays the place's band.
2. **Seven bandit camps** (R16): the bandit camp stamp (slice 1) placed on the seven reserved
   sites, each re-dressed (its `camp_fire` keep-out, 1–2 `tent` keep-outs) with R16's make-up:
   camps 1–2 cutthroat + archer; 3–4 cutthroat x2 + archer; 5 cutthroat + archer + brute; 6
   cutthroat x2 + archer + brute; 7 cutthroat + archer x2 + brute. The brute's spot is always
   elite, every other spot never elite. Posts within 140 px of the fire; each camp centre 250–500
   px from the nearest road centre line. Group respawn 180 s (FS-THHST). Each bandit takes its look
   from slice 4's helper at every spawn and respawn.
3. **Four wolf packs** (R18): the Meadows' den stamp on the four reserved den sites, packs of 2–3
   (10 wolves), each den naming the wolf as its creature and **no band of its own**, so its wolves
   roll in the Road's 8–12. Group respawn 180 s.
4. **Ten lone boars** (R18): loose spawn points for the place's boar table, elite at
   `FieldEliteRolled`, respawn at `WayfarersRoadRespawnDelay` (90 s), at least 500 px apart.
5. **Spacing tests** (R8, R17, R18): camp and den centres at least 1100 px apart (camps and dens
   alike); no loose point within 600 px of a camp or den centre; no camp centre within 600 px and
   no loose point within 400 px of any arrival point or reserved road-end arrival site; no spawn
   point or post in a road corridor (slice 1's test, now over real placements). Spawns stay
   outside 700 px of the reserved waystation site (slice 9 holds that test with the resident in
   place, R19).
6. **The field rules hold** (R20): one test that a bandit's kill credits the killing blow and
   leaves a 30 s killer-first pile, and that the brute drops as `EliteMonsterDrop`; no new code
   for death or the journey.

## Acceptance Criteria

- [ ] Seven camps hold R16's make-up exactly, 21 bandits and 3 brutes; every brute spawns elite and no campmate does, across respawns.
- [ ] Four dens hold 10 wolves, every wolf at level 8–12; ten boars on loose points, 8–12, standard elite roll.
- [ ] Every spacing in What to Build 5 holds by test; the wall budget (200) still holds with the camps' keep-outs.
- [ ] Camps and packs respawn as a group 180 s after their last member dies; boars at 90 s.
- [ ] A spot naming no archetype and no elite rule rolls as before: the Meadows' and the dev yard's camp tests pass unchanged.
- [ ] `make test` in `game-server/game-service` passes.

## Files expected

- `game-server/game-service/internal/game/wayfarers_road_map.go` + `_test.go`
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: two optional spot fields)
- `game-server/game-service/internal/game/field_population.go` + test (**hotspot**: honour the spot's archetype and elite rule; call the look helper)
- `game-server/game-service/internal/game/field_stamps.go` (**shared hotspot**: only if the camp stamp needs a member-spot option)
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: only if a never-elite rule constant is needed)

## Blocked By

- I-W7RM2-1: the map and its reserved sites.
- I-W7RM2-4: the bandit archetypes, sheets and look helper.
- I-THHST-1: camps that pull and respawn as one.
- I-X2F2H-13: the wolf archetype, the den stamp, a camp with no band of its own.

## Spec Reference

FS-W7RM2 §D R16–R18, R20, §B R8; User Stories 10, 11, 14, 15, 16, 17, 18, 19; Acceptance Criteria 5 (camp/loose distances), 11, 12, 13 (loose point to camp); Edge States "Pulling one camp member", "A camp half-killed, the player leaves", "Arriving while a camp is mid-fight", "Empty Road".

## TDD Approach

- RED: a camp spot naming `bandit_brute` with `FieldEliteAlways` stands an elite brute on every respawn; a spot naming nothing rolls from the place.
- RED: the Road's population counts and spacing tests.
- GREEN: the spot fields, then the placements.
