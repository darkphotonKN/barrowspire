---
id: I-VHYYH-6
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-5]
labels: [blocked]
title: "FS-VHYYH slice 6: an escape from the Spire advances an escape objective (game-service)"
---
Implements FS-VHYYH §B Requirements 11, 13

**Author: human (hand-coded, human lane). Agent: tests only.**

## What to Build

Publish `run_escaped` once for a delver at the point their escape is settled (`settleEscape`). A death publishes nothing.

## Acceptance Criteria

- [ ] An escape advances a `run_escaped` objective by one.
- [ ] A death, and a delver removed while in play, advance nothing.
- [ ] A delver settled once publishes once.
- [ ] Tests pass

## Blocked By

I-VHYYH-5

## Spec Reference

FS-VHYYH §B Requirements 11, 13: R11 (`run_escaped`), R13.

## TDD Approach

- RED: two delvers, one escapes and one dies, only the first's objective advances.
- GREEN: the publish line.
