---
id: I-94CK3-13
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-3, I-94CK3-10, I-THHST-6, I-THHST-7]
labels: []
title: "FS-94CK3 slice 13: Sir Corvane the Oathbound waits on the Keep's dais as a field boss with his charge, and the client draws him at boss tier (game-service + game-client)"
---
Implements FS-94CK3 §H (R38, R39, R42, R43, R45 client mapping), §J R53 (knight-lord look)

**Lane: agent (AFK).** The boss mechanism is FS-THHST's; the charge is slice 3's. Art: slice 19.

## What to Build

- **Archetype** (R38): `knight_lord`, field-only, its sheet holding no HP or damage (FS-THHST §F R25
  takes the Demon sheet's through the champion promotion): interval 1.6, wind-up 0.7, range 70,
  speed 125 × `PaceScale`, defense 18, MR 10, aggro 320, leash 700, and the charge as its ability;
  kill experience base 25 under `BossExperienceMultiplier`. Never in the Spire's roster or pools.
- **Boss point** (R39): on F4, creature `knight_lord`, display name "Sir Corvane the Oathbound", level
  20, at (1 200, 1 560); chamber centre (1 200, 1 100), radius 650; respawn `FieldBossRespawnDelay`.
- **Reset** (R43): FS-THHST §C's: a chamber leash or all targets lost heals him, walks him home
  untouchable and drops a pending charge.
- **Client** (R45, R53): `MONSTER_LOOKS` gains `knight_lord` at boss tier, stand-in the dark warrior
  at boss tier until slice 19 bakes `creature_knight_lord_base`; while his action is `ability` with
  kind `charge` he plays a `charge` clip where the sheet has one (else his attack clip); the boss
  frame shows by I-THHST-7.

## Acceptance Criteria

- [ ] He spawns on F4's dais at level 20 as a boss with the Demon's HP and damage at that level × the
      field factor, and his own sheet's other numbers.
- [ ] He charges per slice 3 and otherwise strikes as the sheet says (one signature move, R42).
- [ ] Pulled outside 650 px he resets to full and drops a pending charge; killed, he respawns after
      15 min and drops the boss row (no `FieldDropsAs` row).
- [ ] The guards fight on when he dies.
- [ ] The client draws him at boss tier with the boss frame; a pending charge picks the charge clip.
- [ ] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/components/monster.go`
- `game-server/game-service/internal/game/monster_tuning.go` (**hotspot**)
- `game-server/game-service/internal/game/varnhold_floors.go` + test (the boss point)
- `game-client/src/render/creatures/monsters.ts` + test (**hotspot**), `game-client/src/render/art/animationSelect.ts` + test
- `game-client/src/types/gameState.ts`

## Blocked By

- I-94CK3-3: the charge.
- I-94CK3-10: F4.
- I-THHST-6: field bosses (boss point, reset, slow respawn, boss row).
- I-THHST-7: the client boss frame.

## Spec Reference

FS-94CK3 §H R38–R45, §J R53; D12, D14; User Stories 21–23; Acceptance Criteria (server) "Sir
Corvane spawns on F4's dais", (client) "the boss plays its `charge` clip"; Edge States "Sir Corvane
mid-charge when his target crosses the great doors", "Boss killed, 15 min respawn pending, F4 asleep".

## TDD Approach

- RED: F4's layout has one boss point named "Sir Corvane the Oathbound", level 20, radius 650. GREEN: the point and sheet.
- RED: a boss reset mid-charge clears the pending ability. GREEN: (FS-THHST's reset covers the new kind).
