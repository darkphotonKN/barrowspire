---
id: I-VHYYH-12
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-3, I-VHYYH-4]
labels: [blocked]
title: "FS-VHYYH slice 12: the client's quest store, fed by the quest messages and the golden file (game-client)"
---
Implements FS-VHYYH §G Requirements 58, 59; §A Requirement 8

**Author: agent**

## What to Build

A client store holding the quest list, updated by the quest list and progress messages routed in `SocketManager`, and a data module reading the golden file for names, descriptions, labels, rewards and quest lines. A client test holds the golden file to its expected shape. The client never counts a fact itself. The message and refusal types follow issue 4's wire names.

## Acceptance Criteria

- [x] The store holds held quests with state and progress, and the available ids, after a quest list message.
- [x] A progress message updates one objective and the quest's state.
- [x] A held quest with no definition in the golden file is dropped from every selector.
- [x] Selectors answer: quests for the log, quests an NPC id offers, quests ready to turn in to an NPC id, any quest ready.
- [x] The golden-file test fails on a malformed file.
- [x] Messages arriving while art loads are held and applied after.
- [x] Tests pass

## Blocked By

I-VHYYH-3, I-VHYYH-4

## Spec Reference

FS-VHYYH §G Requirements 58, 59; §A Requirement 8: R58, R59, R8, R9 (client side).

## TDD Approach

- RED: a quest list then a progress message, the selector shows the new count.
- GREEN: the store and routing.
