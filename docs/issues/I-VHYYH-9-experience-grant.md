---
id: I-VHYYH-9
status: open
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 9: experience granted once per key outside a run (character-service)"
---
Implements FS-VHYYH §F Requirement 42

**Author: human (hand-coded, human lane). Agent: tests only.**

## What to Build

A new character-service entry: under the member's token, keyed by the caller's key and the character, adding the amount once per key, answering a replayed key as a success that added nothing, and returning the character's level and experience. Levels follow the existing rule. A new numbered migration if the key needs its own table; the run grant's table is not edited.

## Acceptance Criteria

- [ ] A grant adds the experience and raises the level as the run grant would.
- [ ] A replayed key adds nothing and still answers with the level and experience.
- [ ] A character that is not the member's live character is refused.
- [ ] Experience at the level cap is accepted and the level does not change.
- [ ] The run grant keyed by session and character behaves as before.
- [ ] Tests pass

## Blocked By

None

## Spec Reference

FS-VHYYH §F Requirement 42: R42; story 17.

## TDD Approach

- RED: the same key twice adds once.
- GREEN: the keyed insert and the level recompute.
