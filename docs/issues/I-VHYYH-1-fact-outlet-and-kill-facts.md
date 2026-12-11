---
id: I-VHYYH-1
status: done
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 1: the fact outlet, and kills published as facts to the delvers experience credits (game-service)"
---
Implements FS-VHYYH §B Requirements 10–12, 18

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

One in-process fact outlet that gameplay publishes to and a consumer subscribes to once (ADR-0122). An adapter subscribed to `Session.SubscribeKills` turns each kill record into `monster_killed` facts, one per character credited: in a run every delver in play, in a field the killer alone; a kill with no player killer or by a hired ally credits no one. The fact carries `monster`, `elite`, `boss`, `champion`, `top_boss`. Combat is not edited. An import test fails when any package but the startup wiring imports the quest package (the pattern of `internal/levelgen`'s import test).

## Acceptance Criteria

- [x] A consumer subscribed to the outlet receives a `monster_killed` fact for every delver in play when a monster dies in a run, and none for a delver dead, escaped or left behind.
- [x] In a field the fact goes to the killer alone.
- [x] A kill by a hired ally, or with no player killer, publishes nothing.
- [x] The fact's attributes match the kill record.
- [x] A consumer runs on the world's loop and the outlet never blocks it.
- [x] `internal/systems/combat.go` is unchanged.
- [x] The import test fails on a forbidden import of the quest package.
- [x] Tests pass

## Blocked By

None

## Spec Reference

FS-VHYYH §B Requirements 10–12, 18: R10, R11 (`monster_killed`), R12, R18; stories 32–34.

## TDD Approach

- RED: a run with two delvers in play and one dead, a monster dies, a recording consumer sees two facts.
- GREEN: the adapter and the outlet.
