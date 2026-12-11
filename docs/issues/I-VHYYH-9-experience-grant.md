---
id: I-VHYYH-9
status: done
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 9: experience granted once per key outside a run (character-service)"
---
Implements FS-VHYYH §F Requirement 42

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

A new character-service entry: under the member's token, keyed by the caller's key and the character, adding the amount once per key, answering a replayed key as a success that added nothing, and returning the character's level and experience. Levels follow the existing rule. A new numbered migration if the key needs its own table; the run grant's table is not edited.

## Acceptance Criteria

- [x] A grant adds the experience and raises the level as the run grant would.
- [x] A replayed key adds nothing and still answers with the level and experience.
- [x] A character that is not the member's live character is refused.
- [x] Experience at the level cap is accepted and the level does not change.
- [x] The run grant keyed by session and character behaves as before.
- [x] Tests pass

## Blocked By

None

## Spec Reference

FS-VHYYH §F Requirement 42: R42; story 17.

## TDD Approach

- RED: the same key twice adds once.
- GREEN: the keyed insert and the level recompute.
