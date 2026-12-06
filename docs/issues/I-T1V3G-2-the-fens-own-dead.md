---
id: I-T1V3G-2
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1]
labels: []
title: "FS-T1V3G slice 2: the Fen's own dead: drowned zombies among the ghosts and a mire lurker in every pool (game-service + game-client stand-in looks)"
---
Implements FS-T1V3G §B

**Lane: agent (AFK).** The Fen's creature table and its two new archetypes, end to end, drawn with
stand-in looks until slice 5 bakes their sheets (art never blocks the chain).

## What to Build

1. **`EliteCreatures`** (R11, R12): `FieldPlace` gains `EliteCreatures []FieldCreature`; an elite
   spawn point rolls its archetype from it at every spawn and respawn when set, else from
   `Creatures` (the Meadows unchanged). Standard points always roll from `Creatures`.
2. **`drowned_zombie`** (R14): new archetype, the zombie's stat sheet, "Drowned Zombie", kill XP
   15, `FieldDropsAs` → ghoul.
3. **`mire_lurker`** (R15): new archetype, HP 150, damage 18, interval 2.2, wind-up 0.8, range 60,
   speed 80 × PaceScale, defence 8, MR 3, aggro 200, leash 420; "Mire Lurker"; kill XP 30;
   `FieldDropsAs` → troll.
4. **The Fen's table** (R11, R16): standard points ghost 0.6 / drowned zombie 0.4
   (`FenGhostShare`); `EliteCreatures` the mire lurker alone. The plain zombie leaves every field
   table (it stays an archetype).
5. **Client** (R27): `MonsterArchetype` adds `drowned_zombie` and `mire_lurker`; `MONSTER_LOOKS`
   gives them stand-ins: `drowned_zombie` the zombie sheet with a water-dark `tint`, fodder tier;
   `mire_lurker` ~~the troll sheet~~ the zombie body with a peat `tint`, brute tier, both on the
   on-demand group `fen_dead` (corrected 2026-12-06 as built: the `creatures` group holding the
   troll is not loaded in the Fen). Slice 5 swaps in the baked sheets.

## Acceptance Criteria

- [ ] Over many seeded rolls a Fen standard point rolls ghost ≈60 % and drowned zombie ≈40 %, never the plain zombie or the lurker.
- [ ] Every Fen elite point holds an elite mire lurker at every spawn and respawn; a Meadows elite point still rolls from `Creatures`.
- [ ] The two sheets, names, kill XP rows and drop references match R14–R15; neither archetype is in any Spire pool or roster.
- [ ] A lurker's slam winds up 0.8 s before it lands.
- [ ] Client: both archetypes draw (stand-in looks) at their tiers; the monster-look coverage test passes.
- [ ] `make test` and `npm test`, lint, `npx tsc --noEmit`: no new failures.

## Files expected

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**: X2F2H wolf, W7RM2 bandits, THHST also add rows)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**), `field_population.go` (**hotspot**, THHST placements also extend it), `fen_map.go`
- `game-client/src/types/gameState.ts`, `src/render/creatures/monsters.ts` + test

## Blocked By

I-T1V3G-1.

## Spec Reference

FS-T1V3G §B R11–R17; stories 4–7.

## TDD Approach

- RED: an elite point with `EliteCreatures` rolls only from it; one without rolls from `Creatures`.
- RED: the Fen's standard table shares; the two new sheets and XP rows.
- GREEN: the field, the archetypes, the rows, the client looks.
