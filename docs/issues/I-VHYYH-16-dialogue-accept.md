---
id: I-VHYYH-16
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-2, I-VHYYH-12]
labels: [blocked]
title: "FS-VHYYH slice 16: quests offered and accepted in an NPC's dialogue, and talks reported (game-client)"
---
Implements FS-VHYYH §G Requirements 55 (available and in-progress rows), 56

**Author: agent**

## What to Build

An NPC's dialogue card gains, after the NPC's own rows, one row per available quest it gives and one per held in-progress quest it is the turn-in NPC of whose definition has an in-progress line. An available row opens a card with the offer line, name, objectives and rewards, with accept and not now; accept sends the command and a refusal's words show under the line with the card left up. An in-progress row opens a card with the in-progress line and progress. The client reports a talk when it opens an NPC's dialogue card, in the hub and in a field. The NPC's own dialogue is untouched.

## Acceptance Criteria

- [x] An NPC with an available quest shows its row; one with none shows its dialogue as today.
- [x] Accept from the card sends the command; on the returned list the row is gone and the log has the quest.
- [x] A refusal's words show on the card.
- [x] Not now closes the card and the quest is still offered.
- [x] An in-progress quest with the line gets a row; one without gets none.
- [x] Opening any NPC's dialogue card sends the talk report with its NPC id.
- [x] The rows redraw when the quest list changes while the card is open.
- [x] Tests pass

## Blocked By

I-VHYYH-2, I-VHYYH-12

## Spec Reference

FS-VHYYH §G Requirements 55 (available and in-progress rows), 56: R55 (first, third bullets), R56; stories 2, 3, 36–38.

## TDD Approach

- RED: the choices built for an NPC id with one available quest end with its row.
- GREEN: the row builder over the store.
