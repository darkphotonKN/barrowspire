---
id: I-JSMBB-3
status: done
implements: FS-JSMBB
blocked_by: [I-JSMBB-1]
labels: [ready-for-agent]
title: "FS-JSMBB slice 3: the client derives carried quest items; notices, log and tracker name them (client)"
---
Implements FS-JSMBB §B Requirements 7–9 (as the client reads them); §D Requirements 23–27

**Author: agent**

## What to Build

A pure selector over the quest store (FS-VHYYH R58) and the golden that gives the character's carried quest items, in the quest log's order of quests and each quest's order of items: a delivery item while its quest is in progress or ready and its delivering objective is not met; a collected item with its objective's progress as the count, from 1; nothing for a paying-out, done, void or unheld quest. Notices (`src/ui/questNotices.ts`): "Received: <item name>." on the answer to the player's own accept of a quest with a delivery item (never for a quest list at a seat or reconnect); a collecting objective's line uses its item's name (already its label in the golden); "<item name> handed over." when a delivering objective is met, joined with the ready line when it makes the quest ready. No new sound. The quest log draws a collecting objective's source line under it in smaller type while it is not met; the tracker never does.

## Acceptance Criteria

- [x] The selector: delivery item carried from accept until delivered; collected count equals progress; none for paying-out/done/void quests; ordered like the log.
- [x] "Received: Sealed Letter." on the own accept only; none at a seat or reconnect.
- [x] "Boar Hide: 3 / 5" on a raise; "Sealed Letter handed over." on delivery; joined with the ready line when it makes the quest ready.
- [x] No quest item notice plays a sound; the ready cue still plays.
- [x] The log shows "Boar Hide 3 / 5" with the source line under it until met; the tracker shows the line without the source.
- [x] Client tsc, vitest and lint green.

## Blocked By

I-JSMBB-1

## Spec Reference

FS-JSMBB §B R7–R9 (client reading), §D R23–R27. User stories 1, 2, 7, 8, 14–17. Edge States: accept answered while the arrival card is up, a quest list at a seat or after reconnect.

## TDD Approach

- RED: selector test: an accepted delivery quest yields its delivery item.
- GREEN: the selector over store + golden.
