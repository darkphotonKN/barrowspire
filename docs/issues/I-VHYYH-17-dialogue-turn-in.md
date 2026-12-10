---
id: I-VHYYH-17
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-16, I-VHYYH-10]
labels: [blocked]
title: "FS-VHYYH slice 17: a ready quest turned in from its NPC's dialogue (game-client)"
---
Implements FS-VHYYH §G Requirement 55 (ready row)

**Author: agent**

## What to Build

A row per held quest ready to turn in to this NPC, opening a card with the turn-in line and the quest rewards, with turn in and not now. Turn in sends the command; a refusal (a full bag among them) shows the server's words under the line and leaves the card up.

## Acceptance Criteria

- [x] A ready quest shows its row at its turn-in NPC only.
- [x] Turn in sends the command; on done the row is gone.
- [x] `bag_full` shows its words on the card and the quest stays ready.
- [x] While the command is in flight the choice cannot be sent twice.
- [x] Tests pass

## Blocked By

I-VHYYH-16, I-VHYYH-10

## Spec Reference

FS-VHYYH §G Requirement 55 (ready row): R55 (second bullet); stories 14, 15.

## TDD Approach

- RED: the turn-in choice is disabled while pending.
- GREEN: the card and its pending flag.
