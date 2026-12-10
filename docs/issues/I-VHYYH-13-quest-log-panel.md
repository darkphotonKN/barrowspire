---
id: I-VHYYH-13
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-12]
labels: [blocked]
title: "FS-VHYYH slice 13: the quest log, opened with J in every world (game-client)"
---
Implements FS-VHYYH §G Requirements 48–51, 60

**Author: agent**

## What to Build

A UI-scene panel (ADR-0086 D1) toggled with J in the hub, a field and a run; refused while typing, under a dialogue card and after a run's end. It lists each held quest with name, description, objectives as `n / count`, quest rewards, the ready mark with the turn-in NPC, the paying-out line, held / cap, and an empty state. Abandon behind a confirm sends the abandon command. Esc closes it in the escape order; it has a depth in the window band and plays the panel sounds the tree uses. The run's controls panel lists J.

## Acceptance Criteria

- [ ] J opens and closes the log in all three worlds; not while typing; not under a dialogue card.
- [ ] The log shows every item of R49 and its empty state.
- [ ] Abandon asks first, sends the command, and the quest leaves the log when the list returns.
- [ ] A paying-out quest has no controls.
- [ ] Esc closes the log in order; the open and close sounds play.
- [ ] The controls panel lists J.
- [ ] Tests pass

## Blocked By

I-VHYYH-12

## Spec Reference

FS-VHYYH §G Requirements 48–51, 60: R48–R51, R60; stories 9, 12, 18, 19, 25.

## TDD Approach

- RED: the slot's toggle is refused under a dialogue blocker.
- GREEN: the slot and the panel.
