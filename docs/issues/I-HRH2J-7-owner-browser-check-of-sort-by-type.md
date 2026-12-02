---
id: I-HRH2J-7
status: done
implements: FS-HRH2J
blocked_by: [I-HRH2J-5, I-HRH2J-6]
labels: []
title: "FS-HRH2J slice 7: Nick's browser check of sorting the bag by type in town, at the stash, in the tower and in a field (game-client)"
---
Implements FS-HRH2J §Change: Sort by type (§Acceptance Criteria)

**Lane: human (HITL).** Nick, in a real browser, on `feat/gear-bag-sort`, with auth, gateway, items
and game running. No code unless the check finds something; a finding becomes a new issue or an
escalation.

## What to Check

Town (plain inventory, at the stash chest, at the Smith's forge), then a Spire run with gear
checked out and a few finds picked up, then a field world.

## Acceptance Criteria

- [ ] The button sits right of "BAG", the `N / 30` count still at the row's right end, and nothing else in the panel has moved; accept or reject its size (20 px) and its picture (three shortening bars).
- [ ] Off, lit under the pointer, and on (lit, outlined) read apart at render scale 1 and 2; resting on it shows "Sort by type"; accept or reject the look of "on".
- [ ] Press it: weapons, armour (head, chest, gloves, legs), rings, consumables; rarer first; same-named potions side by side. Press again: the bag as it was.
- [ ] With sorting on, hover several cells: each tip is the item drawn there. Right-click or `E` one: that item is worn. Shift-compare, and Ctrl+Alt (Cmd+Option) + click: the item under the pointer.
- [ ] With sorting on, drag an item to the trash: the confirm names the item you dragged; Destroy removes that one. While the confirm is open the sort button does nothing; during a drag too.
- [ ] At the stash chest: one press sorts both sides; move items both ways: each lands in its group; no button by "STASH". A listed item (if one is in the bag) keeps its mark in its new cell.
- [ ] At the forge: lay an item with sorting on; its faint cell is its sorted cell and a press there takes it back.
- [ ] Tower and field: pick up a find with sorting on: it appears in its group at once, with its unsafe mark; a chest's or corpse's contents are not sorted.
- [ ] Reload the page, and go town → tower → town: the choice is kept. In a private window it starts off and still works.
- [ ] The toggle sounds fit.
- [ ] Accept or reject every v1 pick listed in the charter report (size and place, the picture, the "on" look, the sounds, working under a loading line, case-blind names).

## Blocked By

I-HRH2J-5, I-HRH2J-6

## Spec Reference

FS-HRH2J §Change: Sort by type: §Acceptance Criteria, §Edge States.

> Owner check, 2026-12-02: tried in the browser on `feat/gear-bag-sort`, "測好了目前沒問題". The boxes above were not ticked one by one.
