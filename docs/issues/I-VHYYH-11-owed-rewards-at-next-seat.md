---
id: I-VHYYH-11
status: open
implements: FS-VHYYH
blocked_by: [I-VHYYH-10]
labels: [blocked]
title: "FS-VHYYH slice 11: rewards still owed are finished when the character is next seated (game-service)"
---
Implements FS-VHYYH §F Requirement 45; §Edge States

**Author: human (hand-coded, human lane). Agent: tests only.**

## What to Build

When a character with a quest paying out is seated in any world, the owed rewards are tried again with that connection's token, off the loop, under the same keys. There is no other retry and no standing worker.

## Acceptance Criteria

- [ ] With a quest paying out and gold owed, the next seat credits it once and the quest becomes done.
- [ ] A reward that already landed and was not recorded is not given twice.
- [ ] A failure at the seat leaves the reward owed for the following seat.
- [ ] The seat itself is never delayed or refused by the retry.
- [ ] The client receives the quest list after the retry changes a state.
- [ ] Tests pass

## Blocked By

I-VHYYH-10

## Spec Reference

FS-VHYYH §F Requirement 45; §Edge States: R45; edge states "Crash while paying out", "A service is down", "The token is rejected"; story 24.

## TDD Approach

- RED: a stored paying-out quest with experience owed, a seat, the experience client is called once with the stored key.
- GREEN: the seat hook.
