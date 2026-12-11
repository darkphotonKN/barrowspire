---
id: I-S7HGK-21
status: open
implements: FS-S7HGK
blocked_by: [I-S7HGK-18, I-S7HGK-19, I-S7HGK-20]
labels: [blocked]
title: "FS-S7HGK slice 21: owner browser check of the notice board window, with the first Change's checks"
---
Implements FS-S7HGK §Change: The notice board window (Acceptance Criteria, owner browser check); FS-S7HGK §Change: Board quests expire at the rollover; weekly quests (Acceptance Criteria, owner browser check)

**Author: human (HITL)**

## What to Build

Nothing. The owner plays on local feat/quests after restarting game-service, notification-service and the client, the rollovers moved by their tunables for the check. This one check covers both Changes. It supersedes I-S7HGK-17's card items (the card's lines, "New notices in …" under them, its sections or tabs and its rows), which describe a card the board no longer opens; I-S7HGK-17's other items are repeated here, so ticking this one ticks those too. When this one is ticked, I-S7HGK-17 is closed with it.

## Acceptance Criteria

The window (§Change: The notice board window)

- [ ] E at the board opens a window in the middle: a wooden board, papers pinned askew, fresh and yellowed.
- [ ] Each notice's pin, seal, border and name in its rarity's colour; the eighteen rarities and summaries read right (drafts for the owner's review).
- [ ] Daily and Weekly tabs with their "?" / "!", the countdown beside them; the empty line on an empty tab.
- [ ] A notice taken wears Taken, a ready one glows with "?", a done one is faded with Done.
- [ ] A notice chosen shows its details on the right: Posted by, time left, objectives, rewards with item tips on hover.
- [ ] Accept and Turn in from the window; a refusal's words in it; **the window stays open after a success** (decide: keep it open, or close it as the card did).
- [ ] E, Esc and × close it; the player stands still while it is open.

From the first Change (§Change: Board quests expire at the rollover; weekly quests), carried over from I-S7HGK-17

- [ ] The tracker and the log's pane show "Daily · … left" / "Weekly · … left" on held board quests, counting down.
- [ ] A weekly quest taken, played and turned in; its Done notice stays until the weekly rollover.
- [ ] At a rollover: an in-progress board quest leaves the tracker, the log and the window without a relog; a ready one not turned in arrives as a "Withdrawn: <quest>" letter, and Take puts the gold in the wallet and the items in the stash.
- [ ] The six weekly quests' names, lines and amounts read right.

## Blocked By

I-S7HGK-18, I-S7HGK-19, I-S7HGK-20
