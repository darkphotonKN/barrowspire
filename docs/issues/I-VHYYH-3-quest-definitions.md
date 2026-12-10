---
id: I-VHYYH-3
status: done
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 3: quest definitions read and validated at startup, the three sample quests, and the client's golden file (game-service)"
---
Implements FS-VHYYH §A Requirements 1–6, 8, 9; §H Requirement 61

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

Quest definitions as data files in game-service, one per quest, read into memory at startup: id, name, description, giver, turn-in NPC, prerequisites, objectives (fact kind, filter, count, label), quest rewards, quest lines (offer and turn-in required, in-progress optional). Startup validates every definition and refuses to start, naming the file and the fault. The three sample quests from the Warden. A Go test writes the client's golden file from the definitions and fails when it differs (`-update` rewrites it), as the passive tree's does.

## Acceptance Criteria

- [x] game-service starts with the three sample definitions in memory.
- [x] Each fault of R6 stops startup with the file and the fault named: duplicate id, unknown NPC id, unknown fact kind or attribute, unknown archetype or NPC in a filter, unknown item template, a prerequisite naming no quest, a prerequisite cycle, no objective, a count below 1, more item slots than a bag holds, a missing required quest line.
- [x] The turn-in NPC defaults to the giver.
- [x] The golden file holds id, name, description, giver, turn-in NPC, objective labels and counts, quest rewards and quest lines, and the Go test fails when it is stale.
- [x] The kill sample names an archetype that spawns on the Spire's first floor; the escape sample requires the kill sample.
- [x] Tests pass

## Blocked By

I-VHYYH-2

## Spec Reference

FS-VHYYH §A Requirements 1–6, 8, 9; §H Requirement 61: R1–R6, R8, R9, R61; stories 28, 29, 31, 38.

## TDD Approach

- RED: table tests, one broken definition per fault, each refused with its reason.
- GREEN: the loader and validator.
