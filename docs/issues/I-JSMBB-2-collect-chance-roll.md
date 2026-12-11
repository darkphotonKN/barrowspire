---
id: I-JSMBB-2
status: open
implements: FS-JSMBB
blocked_by: [I-JSMBB-1]
labels: [blocked]
title: "FS-JSMBB slice 2: a kill rolls each holder's collect chance (game-service)"
---
Implements FS-JSMBB §B Requirements 7–14

**Author: agent (the owner asked for every FS-JSMBB slice, game-server included, to be built by agents, 2026-12-11)**

## What to Build

In the quest module's counting (`progress.go`, `countLocked`), a fact matching a collecting objective that is not met (and, in an `in_order` quest, is the current step) rolls the objective's collect chance once per unit of the fact's count; each hit raises progress by one up to the count; a miss counts nothing, sends nothing and leaves the objective unadvanced. The roll is per character, as kills are already credited (one fact per credited character). The random source is injected into the quest module so tests force hits and misses; production uses a real source. No loot modifier touches it. Everything after a raise (send, periodic save, save at once on met, ready to turn in) is the existing path. A turn-in stays judged on the server's progress.

## Acceptance Criteria

- [ ] Forced hit: a matching kill raises the collecting objective by one and its progress is sent; forced miss: nothing moves, nothing is sent.
- [ ] A kill fact of count 3 rolls three times.
- [ ] A met collecting objective takes no roll; in an in_order quest, a collecting objective that is not the current step takes no roll.
- [ ] Two characters credited with one run kill, both holding the quest, each roll; a field kill rolls for the killer alone (as kills are credited).
- [ ] A kill outside the objective's place filter rolls nothing.
- [ ] Non-collecting objectives count exactly as before (existing tests unchanged and green).
- [ ] A turn-in with fewer than the count is refused.
- [ ] game-service `make test` and the quest package under `-race` green.

## Blocked By

I-JSMBB-1

## Spec Reference

FS-JSMBB §B R7–R14. User stories 3–6, 26, 27. Edge States: several quests or objectives collecting from one kill, in_order, a kill at turn-in, a crash between saves.

## TDD Approach

- RED: progress_test with a forced-hit roller expecting +1 on a collecting objective; then a forced-miss roller expecting no advance.
- GREEN: an injected roller consulted for collecting objectives in countLocked.
