---
id: I-S7HGK-1
status: done
implements: FS-S7HGK
blocked_by: []
labels: [ready-for-agent]
title: "FS-S7HGK slice 1: the notice board stands in the hub as a fixed NPC (game-service)"
---
Implements FS-S7HGK §A Requirements 1–3

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

A new NPC function `notice_board` (`components.NPCFunctionNoticeBoard`) and one more `hubNPCs` entry: NPC id `notice_board`, name "Notice Board", at (1125, 555), created by `CreateFunctionNPCEntity` (no wander region, no velocity, never listening, no facing). `game.NPCIDs()` lists it with no change. The state broadcast carries its function as it does the Elder's.

Existing hub tests change in two places only (owner): add "Notice Board" to the `ElementsMatch` of `functionNPCsIn` in `TestHubResidents_QuartersClearOfFunctionNPCs_KeepTalkRangePlusMargin`, and to "the function NPCs" map in `TestHubLayout_NothingButTheChapelAndItsPeople_Moved`. A new test holds R1's clearances for the board: more than 120 from every lane from the spawn to a gate, at least 120 from every quarter and from the Elder, and more than 80 from every wall. No other map data moves. The hub town golden (`hubTown.golden.json`) skips `hubNPCs` by name, so it should not change. Check that, and do not hand-edit it.

## Acceptance Criteria

- [x] The hub holds the board at (1125, 555) with NPC id, name and function as above, standing still.
- [x] `NPCIDs()` contains `notice_board`; a quest definition may name it as giver.
- [x] The clearance test passes. The only existing tests edited are the two lists named above.
- [x] `NPCInReach(member, "notice_board")` is true within 80 of it and false beyond.
- [x] game-service `make test` green.

## Expected files

- `game-server/game-service/internal/components/npc.go` (new function constant)
- `game-server/game-service/internal/game/hub_map.go` (the entry)
- `game-server/game-service/internal/game/hub_map_test.go` (the two lists, the new clearance test)
- `game-server/game-service/internal/game/talk_range_test.go` (a board case, optional)

## Blocked By

None

## Spec Reference

FS-S7HGK §A R1–R3; Acceptance Criteria "The board" 1–2. User stories 1, 4, 30.

## TDD Approach

- RED: the board clearance test, and a test that the hub built holds an NPC `notice_board` of function `notice_board` at (1125, 555).
- GREEN: the constant and the `hubNPCs` entry; then the two list updates.
