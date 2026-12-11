---
id: I-JSMBB-1
status: done
implements: FS-JSMBB
blocked_by: []
labels: [ready-for-agent]
title: "FS-JSMBB slice 1: quest items in the quest definition, validated and exported in the golden (game-service + client)"
---
Implements FS-JSMBB §A Requirements 1–6; §E Requirement 29

**Author: agent (the owner asked for every FS-JSMBB slice, game-server included, to be built by agents, 2026-12-11)**

## What to Build

A quest definition (YAML under `internal/quest/definitions/`) may list its quest items (id, name, description, icon key). An `npc_talked` objective may `delivers` one; a `monster_killed` objective may `collects` one, with a `chance` in (0, 1] and a `source` line, and then writes no label: its label is the item's name. Startup refuses every fault of R4, naming the file and the fault, the same way load.go refuses others today. The quest-item icon set (`scroll`, `gem`, `skull`, `generic`, `hide`, `pouch`, `key`) is a constant the server validates against. The golden (`game-client/src/data/quests.golden.json`, regenerated with `go test ./internal/quest -run TestDefinitions_MatchTheGolden -update`) carries the items, `delivers`/`collects`, the collecting objective's label as the item's name and its source line, never the chance. The client's quest types and validator (`src/data/quests.ts`) accept the new fields; a client test holds every shipped quest item's icon to the baked plain-icon set. No shipped quest gains items in this slice (that is slice 6).

## Acceptance Criteria

- [x] A fixture definition with a delivery item and a collecting objective loads; its Definition exposes the items, what each objective delivers or collects, the chance and the source line.
- [x] Each R4 fault (blank name/description, unknown icon, duplicate id, dangling delivers/collects, delivers on a non-talk / collects on a non-kill objective, chance without collects and the reverse, chance out of range, a label on a collecting objective, a missing/blank source line or a source line elsewhere, an item named by no objective or by two) stops the load with the file and fault named.
- [x] The golden carries items, delivers/collects, the collecting label and the source line, and no chance; the golden test passes after regeneration.
- [x] The client validator accepts the new golden and rejects a malformed item; the icon test passes.
- [x] game-service `make test` green; client `npx tsc --noEmit`, vitest and lint green.

## Blocked By

None

## Spec Reference

FS-JSMBB §A R1–R6 (definitions, startup faults, golden), §E R29 (icon set). User stories 20–24.

## TDD Approach

- RED: load_test case for a definition with a delivery item and a collecting objective, expecting the parsed items.
- GREEN: the definition file structs, Definition fields and validation in load.go.
