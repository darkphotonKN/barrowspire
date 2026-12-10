---
id: I-VHYYH-15
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-2, I-VHYYH-12]
labels: [blocked]
title: "FS-VHYYH slice 15: an exclamation mark over an NPC with a quest for the player, a question mark where one is ready to turn in (game-client)"
---
Implements FS-VHYYH §G Requirement 54

**Author: agent**

## What to Build

Over each hub and field NPC: an exclamation mark when a quest it gives is available to the character, a question mark when a held quest is ready to turn in to it; ready wins; a quest in progress shows none. The player's own, read from the quest store by NPC id, drawn in the style of the function NPC marker (FS-MRZH7).

## Acceptance Criteria

- [x] The exclamation mark shows over the giver of an available quest and nowhere else.
- [x] The question mark shows over the turn-in NPC of a ready quest; it wins over the exclamation mark.
- [x] No marker for a quest in progress or one not available.
- [x] Markers change when the quest list changes, without a reseat.
- [x] The function NPC marker is unchanged.
- [x] Tests pass

## Blocked By

I-VHYYH-2, I-VHYYH-12

## Spec Reference

FS-VHYYH §G Requirement 54: R54; stories 1, 13.

## TDD Approach

- RED: a pure function from the store and an NPC id to a marker kind, ready over available.
- GREEN: the function and its draw.
