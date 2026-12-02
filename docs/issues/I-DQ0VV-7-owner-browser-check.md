---
id: I-DQ0VV-7
status: done
implements: FS-DQ0VV
blocked_by: [I-DQ0VV-5, I-DQ0VV-6]
labels: []
title: "FS-DQ0VV slice 7: Nick's browser check of destroying a bag item in town, in the tower and in a field (game-client)"
---
Implements FS-DQ0VV §Acceptance Criteria

**Lane: human (HITL).** Nick, in a real browser, on `feat/gear-destroy-item`, with auth, gateway,
items and game running. No code unless the check finds something; a finding becomes a new issue or
an escalation.

## What to Check

Town (plain inventory, at the stash chest, and at the Smith's forge), then a Spire run with gear
checked out from town and a few finds picked up. Then escape one run and die in another.

## Acceptance Criteria

- [ ] The trash sits right of the bag's last cell, on its row, a cell in size, clear of the gold line and the hint, and the bag grid has not moved (amended 2026-12-02, R2); it reads as a bin; accept or reject its look.
- [ ] Resting on it shows "Drag an item here to destroy it."; accept or reject the words.
- [ ] A drag shows a translucent ghost; the trash lights under it; releasing elsewhere does nothing; a worn slot or a stash cell does not drag; right-click, E, Shift-compare and Ctrl+Alt (Cmd+Option) + click behave as before.
- [ ] The confirm: "Destroy this item?", the name in its rarity colour on one line (try a long Fabled name and a stack), "It is lost for good.", [Destroy] [Keep]; Esc keeps, Enter does nothing.
- [ ] While it is open nothing else answers (WASD, I/B/C, Q, E, F, the corner icons, Enter, clicks on the world); with W held you stop, and walk on when it closes.
- [ ] Town: Destroy removes the item; reopen the inventory: still gone. A listed item (if one is still in a bag) says "A listed item cannot be destroyed.".
- [ ] Tower: get hit with the confirm open: it closes as Keep. Destroy a checked-out item and a find; escape: the record says "Destroyed" for the checked-out one, and it is gone in town. Repeat with a death: gone too.
- [ ] Field world *(amended 2026-12-02; was: "no trash")*: the trash, the drag, the confirm and a hit's close work as in the tower; destroy a checked-out item, go back to town through the gate: it is gone.
- [ ] The sounds (dialog open, heavy confirm, cancel) fit; at render scale 1 and 2 the trash and the confirm read cleanly.
- [ ] Accept or reject every v1 pick listed in the charter report (the hover label, the bin, silent refusals, the "Destroyed" mark). *(Amended 2026-12-02: field worlds left this list; the owner decided them, R36.)*

## Blocked By

I-DQ0VV-5, I-DQ0VV-6

## Spec Reference

FS-DQ0VV §Acceptance Criteria, §Edge States.

## Result

2026-12-02: Nick checked it in the browser on `feat/gear-destroy-item` (items, gateway, game and
client from the worktree): "刪除似乎沒問題". No finding.
