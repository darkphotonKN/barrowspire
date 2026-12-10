---
id: I-VHYYH-18
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-12]
labels: [blocked]
title: "FS-VHYYH slice 18: notices for progress, a quest ready to turn in, and what a turn-in gave (game-client)"
---
Implements FS-VHYYH §G Requirement 57

**Author: agent**

## What to Build

Notice lines in every world: an objective's label and new progress when it advances; that a quest is ready to turn in when it becomes so; what a turn-in gave.

## Acceptance Criteria

- [ ] A progress message shows the label and `n / count`.
- [ ] The message that makes a quest ready shows the ready line, not a second progress line.
- [ ] A turn-in's result shows its gold, experience and items.
- [ ] Notices show in the hub, a field and a run with each world's notice look.
- [ ] Tests pass

## Blocked By

I-VHYYH-12

## Spec Reference

FS-VHYYH §G Requirement 57: R57; stories 5, 16.

## TDD Approach

- RED: the text built for a progress change that meets the last objective is the ready line.
- GREEN: the text builders and the push.
