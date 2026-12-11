---
id: I-JSMBB-7
status: open
implements: FS-JSMBB
blocked_by: [I-JSMBB-1, I-JSMBB-2, I-JSMBB-3, I-JSMBB-4, I-JSMBB-5, I-JSMBB-6]
labels: [blocked]
title: "FS-JSMBB slice 7: owner browser check of quest items"
---
Implements FS-JSMBB §Acceptance Criteria (owner browser check)

**Author: human (HITL)**

## What to Build

Nothing; the owner plays both demo quests on local feat/quests after restarting game-service and the client.

## Acceptance Criteria

- [ ] The letter: "Received: Sealed Letter." on accept, in the Quest tab with its tip; "Sealed Letter handed over." at the Confessor; gone from the tab; turned in at the Herbwife.
  - The plain "Sealed Letter handed over." (without the ready line) cannot show with the shipped letter quest, whose delivering step is its last; it rests on unit tests (questNotices.test, SocketManager.test).
- [ ] The hides: Gentle Meadows boars give hides at about 60%, "Boar Hide: n / 5" lines, the log's source line, the tab's ×N stack and tip; a relog keeps them; turned in at the Ploughman, gone.
- [ ] The tabs: opens on Bag, none at the stash or the forge; quest items do nothing when clicked or dragged.
- [ ] The three new icons look right.

## Blocked By

I-JSMBB-1 to I-JSMBB-6

## Spec Reference

FS-JSMBB §Acceptance Criteria, last item.
