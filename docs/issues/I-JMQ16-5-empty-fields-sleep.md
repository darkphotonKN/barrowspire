---
id: I-JMQ16-5
status: done
implements: FS-JMQ16
blocked_by: []
labels: [ready-for-agent]
title: "FS-JMQ16 slice 5: an empty field sleeps, and wakes with its timers caught up (game-service)"
---
Implements FS-JMQ16 §F (R23–R26), Decision log D12, D13

**Lane: agent (AFK).** Independent of slices 1–4. Build D13. (Records 2026-12-06: ADR-0115's
Consequences was corrected to match D13, so the FS's *Default in tension* note is struck.)

## Files owned

- `game-server/game-service/internal/game/session.go` **(hotspot, 4,200 lines; shared with
  I-JMQ16-2)**: `advanceTick` / `manageGameLoop` only: a field with no player body skips the step
  and the broadcast and notes when it fell asleep; the first tick with a body credits the slept wall
  time and steps.
- `game-server/game-service/internal/game/field_sleep.go` (new): the sleep/wake bookkeeping and the
  catch-up, with an injectable clock for tests.
- `game-server/game-service/internal/game/field_population.go`: a catch-up of `refillIn` by the slept
  time, rolling due points under the delver-exclusion rule.
- `game-server/game-service/internal/game/forest_chests.go`: chest restock catch-up.
- `game-server/game-service/internal/game/field_drops.go`: pile age catch-up (lifetime and
  reservation).
- Corpse lifetime catch-up wherever `MonsterCorpseLifetime` is counted for field monsters.
- Tests beside each.

## What to Build

A field world with no player body does nothing on its ticks: no system steps and nothing is sent.
On the first tick a body is in it, the wall time it slept is credited once to its timers (spawn
refill, chest restock, pile age and reservation, corpse lifetime), then the tick steps and
broadcasts as usual, so the arriving player's first state is the caught-up world. AI, movement and
combat are never caught up. Sleep and wake each log once at debug level with the field and time
slept. The hub and runs never sleep.

## Acceptance Criteria

- [ ] A field with no player body: monster positions, spawn countdowns, chest restocks and pile ages
      are unchanged across many ticks, and nothing is broadcast.
- [ ] Slept longer than a dead monster's respawn delay: the monster stands again on the waking tick,
      before the arriving player's first state. Slept for less: it fills when the remaining waking
      time runs out.
- [ ] A pile slept past its lifetime is gone on the waking tick; one slept past the killer-first
      window is anyone's.
- [ ] A spawn point due on wake within the exclusion radius of the arriving body waits, as at any
      time.
- [ ] A field whose players are all fallen stays awake.
- [ ] Hub and run ticks are unchanged with nobody in them.
- [ ] `make test` passes in `game-server/game-service`.

## Blocked By

None.

## Spec Reference

FS-JMQ16 §F R23–R26; Acceptance Criteria "Sleep"; Edge States "Sleeping field with a dropped pile",
"A spawn point due on wake beside the arrival point", "Last player leaves on a tick", "Everyone in a
field fallen"; user stories 15, 16, 23.

## TDD Approach

- RED: a field session with a fake clock: kill a spawn point's monster, remove the last body, advance
  the clock past the respawn delay with ticks, seat a body, run one tick, assert the point holds a
  monster and the first broadcast carries it.
- GREEN: the sleep gate in `advanceTick` and the population catch-up; then piles, chests, corpses.
