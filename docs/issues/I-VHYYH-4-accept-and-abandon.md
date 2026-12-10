---
id: I-VHYYH-4
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-3]
labels: [blocked]
title: "FS-VHYYH slice 4: a character accepts and abandons quests, stored, with the quest list sent to the client (game-service)"
---
Implements FS-VHYYH §C Requirements 19–22, 25–27; §D Requirements 28, 30, 31; §E Requirement 36

**Author: human (hand-coded, human lane). Agent: tests only.**

## What to Build

The quest tables (new numbered migrations; only the quest package touches them), quest state, and the accept and abandon commands as inbound messages handled off the message hub's loop under a per-member guard. Accept checks availability, talk range of the giver in the same world, and the cap of 20. Abandon works from anywhere for a quest in progress or ready. Refusals answer on the action with words and a reason code. The quest list (held quests with state and progress; ids of available quests) is sent when a character is seated in any world and after every command that changes something.

## Acceptance Criteria

- [ ] Accept at the giver, in range, with prerequisites met, stores the quest in progress at 0.
- [ ] Accept is refused with `unknown_quest`, `not_available`, `not_here` or `log_full` as fits, and stores nothing.
- [ ] Abandon removes the state in the hub, a field and a run; the quest is available again.
- [ ] Abandon of a quest not held answers `not_held`.
- [ ] A second quest command of the same member while one runs answers `busy`.
- [ ] The quest list arrives at a seat in the hub, a field and a run, and after an accept or abandon.
- [ ] A quest that is not available is not in the list.
- [ ] Quest state is not in the tick snapshot.
- [ ] No quest database call runs on a world's loop or the message hub's loop.
- [ ] Tests pass

## Blocked By

I-VHYYH-3

## Spec Reference

FS-VHYYH §C Requirements 19–22, 25–27; §D Requirements 28, 30, 31; §E Requirement 36: R19–R22, R25–R28, R30, R31, R36; stories 2, 3, 18, 20–23, 26.

## TDD Approach

- RED: accept out of range answers `not_here` and stores nothing.
- GREEN: the command, the range check and the repository.
