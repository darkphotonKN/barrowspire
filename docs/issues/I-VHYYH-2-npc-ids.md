---
id: I-VHYYH-2
status: open
implements: FS-VHYYH
blocked_by: []
labels: []
title: "FS-VHYYH slice 2: every hub and field NPC has a stable NPC id in map data and on the wire (game-service + game-client type)"
---
Implements FS-VHYYH §A Requirement 7

**Author: human (hand-coded, human lane). Agent: tests only.**

## What to Build

Each NPC in the hub and in a field gets a stable NPC id in its map data, apart from its display name and its function, and the id is sent with the NPC's state. The client's `NPCState` type gains the field. Nothing reads it yet.

## Acceptance Criteria

- [ ] Every hub and field NPC has a non-empty NPC id, unique within its world.
- [ ] The id is on the wire in the NPC's state and in the client's type.
- [ ] Renaming an NPC's display name does not change its id.
- [ ] Existing NPC behaviour, markers and dialogue are unchanged.
- [ ] Tests pass

## Blocked By

None

## Spec Reference

FS-VHYYH §A Requirement 7: R7; story 30.

## TDD Approach

- RED: a test that every placed NPC has a unique non-empty id.
- GREEN: the ids in map data and the field on the wire.
