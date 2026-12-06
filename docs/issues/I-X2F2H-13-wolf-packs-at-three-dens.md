---
id: I-X2F2H-13
status: done
implements: FS-X2F2H
blocked_by: [I-X2F2H-12, "FS-THHST §camps (a camp that aggroes, resets and respawns as one, naming its creature and its own level band)"]
labels: []
title: "FS-X2F2H slice 13: the wolf, in packs of 3, 2 and 3 at three dens in the Meadows, each an FS-THHST camp (game-service + game-client)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK).** The wolf's server side and its dens, end to end with the den's dressing. The
wolf's baked sheet is slice 14 (art never blocks): until it lands the client draws a wolf with the
fallback monster look.

> FS-W7RM2 re-levels this wolf for the Road: keep the archetype and sheet generic, no
> Meadows-only constant on it.

## What to Build

1. **Archetype `wolf`** (R75, W4): `components.MonsterArchetypeWolf = "wolf"`; its sheet beside the
   boar's (HP 30, damage 6, attack interval 1.0 s, wind-up 0.35 s, range 45, move 165 x
   `PaceScale`, defense 1, MR 0, aggro 240, leash 500); `killExperienceBase` 10; `FieldDropsAs`
   wolf → ghoul. Field factor and elite multipliers apply through the existing paths.
2. **Three dens** (R76, R78, W2, W3, W5): a den stamp (a `den` keep-out with its camp points round
   its mouth) placed on slice 12's reserved sites: packs of 3, 2 and 3. Each is an FS-THHST camp
   naming the wolf and band 2–4; elites at the place's rule (floor-1 chance), field prefixes. The
   place's creature table stays boar-only.
3. **Group respawn** (R77, M5): 180 s after the last member dies, by FS-THHST's camp timer.
4. **Client den dressing** (R86): `den` dresses as a rock overhang with a dark hollow and old bones
   at its mouth (re-use `rock` / bone pieces; a new baked piece only if none fits).

## Acceptance Criteria

- [ ] The wolf's sheet, kill-XP base and drop reference are W4's; a field wolf's stats are the sheet x 0.75 at its level (elite multipliers on top); an elite wolf is named with a field prefix.
- [ ] Three dens of 3, 2 and 3; every wolf's level in 2–4; no wolf at a standard spawn point; the boar table and band unchanged.
- [ ] No den within 600 px of either arrival point or 800 px of the hut site; dens at least 900 px apart; every camp point reachable from the west arrival.
- [ ] Striking one wolf aggroes its pack; the pack respawns together 180 s after its last member dies (exercised on the Meadows' place).
- [ ] Client: a `den` keep-out draws the den dressing; a `wolf` draws the fallback look without error until slice 14.
- [ ] `make test` and the client checks: no new failures.

## Files expected

- `game-server/game-service/internal/components/monster.go`, `internal/game/monster_tuning.go` (**hotspot**, other zone FSs add archetypes)
- `game-server/game-service/internal/game/meadows_map.go`, `meadows_map_test.go` (**hotspot**)
- FS-THHST's camp data / population files as it lands them (likely `field_population.go`, `field_place.go`: **hotspots**)
- `game-client/src/render/world/fieldDressing.ts` + test, `fieldLook.ts`

## Blocked By

- I-X2F2H-12: the map plan, the reserved den sites, the `dressing` kind.
- FS-THHST §camps: the camp mechanism (group aggro, reset, group respawn, a camp's creature and band).

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §K R75–R78, §O R86 (den); M3, M5, W2–W5.

## TDD Approach

- RED: the wolf's sheet / XP / drop-as test; den count, sizes, bands and clearances on the Meadows' place.
- RED: a camp test on the Meadows' place: one hit aggroes all, the group returns 180 s after the last death.
- GREEN: archetype, den stamp, camps.
