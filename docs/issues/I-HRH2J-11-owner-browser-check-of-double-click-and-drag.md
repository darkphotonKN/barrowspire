---
id: I-HRH2J-11
status: done
implements: FS-HRH2J
blocked_by: [I-HRH2J-8, I-HRH2J-9, I-HRH2J-10]
labels: []
title: "FS-HRH2J slice 11: Nick's browser check of double-click and drag in town, at the stash, at the forge, in the tower and in a field (game-client)"
---
Implements FS-HRH2J §Change: Double-click and drag (§Acceptance Criteria)

**Lane: human (HITL).** Nick, in a real browser, on `feat/gear-bag-sort`, with auth, gateway, items
and game running. No code unless the check finds something; a finding becomes a new issue or an
escalation.

## What to Check

Town (plain inventory, at the stash chest, at the Smith's forge), then a Spire run with gear
checked out and a few finds picked up, then a field world. Once with Sort by type off, once on.

## Acceptance Criteria

- [ ] Double-click a bag item: worn, the old one in the bag. Double-click a worn item: in the bag. A single click does nothing and nothing feels delayed. Accept or reject the 350 ms.
- [ ] Right-click and `E` still do the same things.
- [ ] At the stash chest: double-click sends an item across, either way; nothing is worn there.
- [ ] At the forge: double-click lays an item and takes it back.
- [ ] In a run: double-click an antidote drinks it.
- [ ] Ctrl+Alt (Cmd+Option) + click twice quickly links twice and wears nothing.
- [ ] Drag a bag item: the slots it fits light up. Drop on one: worn. Drop on a wrong slot or on nothing: back where it was. Accept or reject the lit look.
- [ ] Drag a ring onto ring 2 with ring 1 empty: it lands in ring 1 (the rule; choosing the slot needs the backend). Say if this is acceptable for now.
- [ ] Drag a worn item onto the bag, anywhere on the grid: taken off. With a full bag: "Your bag is full." and it stays worn.
- [ ] At the stash chest: drag a bag item anywhere onto the stash: stored. Drag a stash item anywhere onto the bag: taken out. The grid under the pointer is outlined. Worn gear dropped on the stash goes back. Accept or reject the outline, and the drop area being the grid only (not the header or the whole panel).
- [ ] At the stash chest, a bag item dropped on a slot it fits is worn (G19, owner 2026-12-02). At the forge it is not worn (v1 pick): accept, or ask for wearing by drag there.
- [ ] In a run, an antidote dragged onto a consumable slot is worn, not drunk (v1 pick G21): accept or reject.
- [ ] With Sort by type on: each double-click and drag acts on the item under the pointer, and a moved item appears in its group.
- [ ] Drag to the trash is as before, and only bag items light it.
- [ ] With the destroy confirm open, double-click and drag do nothing.
- [ ] Dragging across the world, and releasing there, never attacks, casts or walks.
- [ ] In town while a change is saving (the busy line), double-click and drag wait as right-click does.
- [ ] The hint under the bag reads "Double-click, right-click or E: ..." in each mode and fits its room.
- [ ] Tower and field: drag to wear and take off work; the swap sound plays once per change and never on a miss.
- [ ] Accept or reject every v1 pick listed in the charter report.

## Blocked By

I-HRH2J-8, I-HRH2J-9, I-HRH2J-10

## Spec Reference

FS-HRH2J §Change: Double-click and drag: §Acceptance Criteria, §Edge States.

> Owner check, 2026-12-02: tried in the browser on `feat/gear-bag-sort`, "測好了目前沒問題". The boxes above were not ticked one by one.
