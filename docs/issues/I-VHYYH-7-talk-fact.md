---
id: I-VHYYH-7
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-2, I-VHYYH-5]
labels: [blocked]
title: "FS-VHYYH slice 7: talking to an NPC advances a talk objective (game-service)"
---
Implements FS-VHYYH §B Requirements 11, 14

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

A new inbound message by which the client reports that the player opened an NPC's dialogue, carrying the NPC id. The server publishes `npc_talked` when that NPC is in the player's world within talk range of their body, in the hub and in a field. A report failing either check is dropped with no reply. Dialogue itself stays client-side.

## Acceptance Criteria

- [x] A report in range advances an `npc_talked` objective naming that NPC.
- [x] A report out of range, or naming an NPC not in the player's world, does nothing and gets no reply.
- [x] Repeated reports count until the objective's count and no further.
- [x] Works in the hub and in a field.
- [x] Tests pass

## Blocked By

I-VHYYH-2, I-VHYYH-5

## Spec Reference

FS-VHYYH §B Requirements 11, 14: R11 (`npc_talked`), R14.

## TDD Approach

- RED: a report from 81 units away publishes nothing.
- GREEN: the handler and the range check.
