---
id: I-S7HGK-9
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-2, I-S7HGK-3, I-S7HGK-8]
labels: [ready-for-agent]
title: "FS-S7HGK slice 9: the board's card lists today's postings with their state, and Posted by (client)"
---
Implements FS-S7HGK §E Requirements 20, 21, 22; §Amends FS-VHYYH (R55)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11)**

## What to Build

**The board's card rows (R22).** In order, reusing `questTalk`'s row kinds and labels:
1. `ready` rows, "<name> (ready to turn in)", the existing label, opening the turn-in card;
2. `progress` rows for every held board quest, one from an earlier period included, "<name> (in progress)", opening the in-progress card with objective progress;
3. `offer` rows for each available posting, "<name>", opening the offer card;
4. a new `done` row kind, one per id in the store's `board_done`, "<name> (done)", drawn faint, taking no press and sending nothing.

Every other NPC's card keeps its FS-VHYYH R55 rows and order. An accept that succeeds still closes the conversation.

**Posted by (R21).** A board quest with a poster shows "Posted by <npcName(poster)>" under its name on the offer card and in the quest log's pane. A plain notice shows none.

**The mark (R20).** A question mark for a ready board quest, else an exclamation mark for an available posting in the player's own list, else none. The existing `questMarkKind` should already do this: check it with a board test.

## Acceptance Criteria

- [ ] The board's rows come in the order ready, in progress, available, done, with the labels above; a done row is faint and its press does nothing and sends nothing.
- [ ] A held board quest not in today's posting still has its in-progress row.
- [ ] "Posted by the Cottar" (for example) under the name on the offer card and in the log pane; none for a plain notice.
- [ ] The board's mark is a question mark for a ready board quest, else an exclamation mark for an available one, else none.
- [ ] A fresh list redraws an open card's rows and the mark.
- [ ] vitest, lint, lint:fence and `tsc --noEmit` green.

## Expected files

- `game-client/src/scenes/questTalk.ts` (board row order, `done` kind), `questTalk.test.ts`
- `game-client/src/stores/questStore.ts` (`board_done` selector), `questStore.test.ts`
- `game-client/src/scenes/HubScene.ts` (the board's card uses the board rows)
- `game-client/src/ui/uiSceneDialogue.ts` (a faint, unpressable choice, if the card has no such register yet)
- `game-client/src/ui/questLogModel.ts`, `game-client/src/ui/QuestLogPanel.ts` (Posted by), with tests
- `game-client/src/render/markers/quest.test.ts` (a board case)

## Blocked By

I-S7HGK-2 (poster in the golden), I-S7HGK-3 (`board_done` on the wire), I-S7HGK-8 (the board's card)

## Spec Reference

FS-S7HGK §E R20–R22; amends FS-VHYYH R55. Acceptance Criteria "Definitions" 4, "The list, the push, the card" 3–5. User stories 2, 3, 11, 13, 14.

## TDD Approach

- RED: `questTalk` test for the board's row order with a done row; questLogModel test for Posted by.
- GREEN: the board row builder, the `done` kind, the log line.
