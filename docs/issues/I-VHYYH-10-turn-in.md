---
id: I-VHYYH-10
status: done
implements: FS-VHYYH
blocked_by: [I-VHYYH-5, I-VHYYH-8, I-VHYYH-9]
labels: [blocked]
title: "FS-VHYYH slice 10: a ready quest is turned in for its items, gold and experience, each given once (game-service)"
---
Implements FS-VHYYH §C Requirement 24; §F Requirements 38, 39, 41–44, 46, 47

**Author: agent (the owner asked for every slice to be built by agents, 2026-12-11)**

## What to Build

The turn-in command: the quest must be ready and the body within talk range of the turn-in NPC. Items are granted first into the bag in one call; a full bag refuses the turn-in with `bag_full` and nothing changes. When the items have landed (or there are none) the quest becomes paying out with its owed rewards stored in one transaction; gold is credited through wallet's keyed credit and experience through the new character-service entry; each landed reward is recorded; with none owed the quest is done. Every call carries the key derived from character, quest and completion number (ADR-0123). A call of unknown outcome before paying out answers `try_again`; after it, the reward stays owed. The level gained shows on the member's records and live body. The client is sent the quest list and what was given. Every stage is logged by the key.

## Acceptance Criteria

- [x] A turn-in gives every item, the gold and the experience exactly once, and the quest is done.
- [x] A full bag gives nothing and the quest stays ready to turn in.
- [x] Out of range answers `not_here`; a quest not ready answers `not_ready`.
- [x] A repeated turn-in after an item grant of unknown outcome gives no second item.
- [x] A reward call of unknown outcome is never followed by a different kind of call for that reward.
- [x] A quest with no item reward goes straight to paying out.
- [x] A level gained shows in the hub without a reseat.
- [x] Done quests are never available again.
- [x] Tests pass

## Blocked By

I-VHYYH-5, I-VHYYH-8, I-VHYYH-9

## Spec Reference

FS-VHYYH §C Requirement 24; §F Requirements 38, 39, 41–44, 46, 47: R24, R38, R39, R41–R44, R46, R47; stories 14–17, 27, 35.

## TDD Approach

- RED: the items client answers bag full, the quest is still ready and no gold was credited.
- GREEN: the ordered payout.
