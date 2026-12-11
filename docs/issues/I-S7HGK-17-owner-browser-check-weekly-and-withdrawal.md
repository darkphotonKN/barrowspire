---
id: I-S7HGK-17
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-11, I-S7HGK-12, I-S7HGK-13, I-S7HGK-14, I-S7HGK-15, I-S7HGK-16]
labels: [blocked]
title: "FS-S7HGK slice 17: owner browser check of time left, weekly quests and withdrawal at the rollover"
---
Implements FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Acceptance Criteria, owner browser check)

**Author: human (HITL)**

## What to Build

Nothing. The owner plays on local feat/quests after restarting game-service, notification-service and the client. To see rollovers without waiting, move the daily and weekly periods by their tunables (a short length, or a shifted offset) on the local server. This check supersedes I-S7HGK-10's "a held quest stays" line: under this Change a held quest is withdrawn at its rollover.

## Acceptance Criteria

- [ ] The tracker and the log's pane show "Daily · … left" / "Weekly · … left" on held board quests, counting down.
- [ ] The board's card: "New notices are pinned at dawn.", "New notices in …", a "Daily" and a "Weekly" section in R22's order, "Leave".
- [ ] A weekly quest taken, played and turned in; its done row stays faint until the weekly rollover.
- [ ] At a rollover: an in-progress board quest leaves the tracker and log without a relog; a ready one not turned in arrives as a "Withdrawn: <quest>" letter, and Take puts the gold in the wallet and the items in the stash.
- [ ] The six weekly quests' names, lines and amounts read right (drafts for the owner's review).

## Blocked By

I-S7HGK-11 to I-S7HGK-16
