---
id: I-S7HGK-10
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-1, I-S7HGK-2, I-S7HGK-3, I-S7HGK-4, I-S7HGK-5, I-S7HGK-6, I-S7HGK-7, I-S7HGK-8, I-S7HGK-9]
labels: [blocked]
title: "FS-S7HGK slice 10: owner browser check of the notice board"
---
Implements FS-S7HGK §Acceptance Criteria (owner browser check)

**Author: human (HITL)**

## What to Build

Nothing. The owner plays the board on local feat/quests after restarting game-service and the client. To see a rollover and a repeat without waiting for midnight, move the period by its tunable (a short period length or a shifted rollover hour) on the local server.

## Acceptance Criteria

- [ ] The board stands at the corner south-west of the store, among its grass, clear of the stall and signpost, and looks like posts holding a board with pinned notices.
- [ ] Its marks: "!" while the player's own posting has something, "?" with one ready.
- [ ] Its card: "Notice Board", no portrait, "New notices are pinned at dawn.", the rows in order (ready, in progress, available, done faint), "Leave".
- [ ] "Posted by <name>" on the offer card and in the log.
- [ ] A level 1–4 character sees tier one, a level 5+ character tier two; three of different kinds.
- [ ] Accept, play and turn in at least a kill, a delivery and a collect; gold and potions arrive.
- [ ] A rollover: the mark and an open card change without a relog; a held quest stays; a done one is offered again in the next period and pays again.

## Blocked By

I-S7HGK-1 to I-S7HGK-9

## Spec Reference

FS-S7HGK §Acceptance Criteria, the owner browser check.
