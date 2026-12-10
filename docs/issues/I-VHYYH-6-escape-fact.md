---
id: I-VHYYH-6
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-5]
labels: [blocked]
title: "FS-VHYYH slice 6: an escape from the Spire advances an escape objective (game-service)"
---
Implements FS-VHYYH §B Requirements 11, 13

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

Publish `run_escaped` once for a delver at the point their escape is settled (`settleEscape`). A death publishes nothing.

## Acceptance Criteria

- [x] An escape advances a `run_escaped` objective by one.
- [x] A death, and a delver removed while in play, advance nothing.
- [x] A delver settled once publishes once.
- [x] Tests pass

## Blocked By

I-VHYYH-5

## Spec Reference

FS-VHYYH §B Requirements 11, 13: R11 (`run_escaped`), R13.

## TDD Approach

- RED: two delvers, one escapes and one dies, only the first's objective advances.
- GREEN: the publish line.
