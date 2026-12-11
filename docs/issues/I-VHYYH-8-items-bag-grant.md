---
id: I-VHYYH-8
status: done
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 8: an idempotent, all-or-nothing item grant into a character's bag (items-service)"
---
Implements FS-VHYYH §F Requirement 40

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

A new items-service entry modelled on `GrantItems` and landing in the bag: under the member's token, keyed by the caller's grant id, into the named character's bag, all or nothing, refused with a bag-full reason when the items do not all fit (the bag's cap is items-service's), answering a replayed key with the first grant's items and none new, and leaving a refused key free to be used again. The `.proto` is edited and the Go regenerated together.

## Acceptance Criteria

- [x] A grant puts every item in the named character's bag.
- [x] A grant that does not all fit puts none and answers with the bag-full reason.
- [x] A replayed grant id answers with the first grant's item ids and mints nothing.
- [x] A refused grant id can be granted again once there is room.
- [x] A grant id used by another member is refused.
- [x] A character that is not the member's is refused.
- [x] Tests pass

## Blocked By

None

## Spec Reference

FS-VHYYH §F Requirement 40: R40; story 15.

## TDD Approach

- RED: 29 items in the bag, a grant of two is refused whole and the bag still holds 29.
- GREEN: the use case under the account lock.
