---
id: I-VHYYH-14
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-13]
labels: [blocked]
title: "FS-VHYYH slice 14: the quest log's corner icon, marked while a quest is ready (game-client)"
---
Implements FS-VHYYH §G Requirements 52, 53

**Author: agent**

## What to Build

A quest log icon at the left end of the corner row, a bronze knockout through `knockout.ts` (ADR-0080), labelled with its key, toggling the log. It carries the ember mark while any held quest is ready to turn in. First shape: a half-unrolled parchment with lines of writing, no wax seal or ribbon; if it reads like the "Take a Contract" page icon or the settlement record scroll beside them, an open book. A contact sheet of the icon beside those two is produced for the owner.

## Acceptance Criteria

- [ ] The icon stands in every world and toggles the log; a refused press plays the error sound.
- [ ] Its label names the key.
- [ ] The ember mark shows exactly while a held quest is ready to turn in.
- [ ] The other corner icons keep their places.
- [ ] The contact sheet exists.
- [ ] Tests pass

## Blocked By

I-VHYYH-13

## Spec Reference

FS-VHYYH §G Requirements 52, 53: R52, R53; stories 10, 11.

## TDD Approach

- RED: the corner row's specs include the new icon last on the left with its mark from the store.
- GREEN: the knockout and wiring.
