---
id: I-310T5-8
status: open
implements: FS-310T5
blocked_by: [I-310T5-1, I-310T5-2, I-310T5-3, I-310T5-4, I-310T5-5, I-310T5-6, I-310T5-7]
labels: []
title: "FS-310T5 slice 8: the owner's local check of the lore lines, key cells and map marks (game-client, game-service)"
---
Implements FS-310T5 §Acceptance Criteria (Look)

**Lane: human (HITL).** The owner, on his local air stack (game-service with I-310T5-1 and -2),
in a real browser. No code unless the check finds something; a finding becomes a new issue or an
escalation.

## What to Check

A run with a sealed floor (Hidden Key and Lever Order), a challenge room, a captives' cage, a trap,
the hallowed altar and a hidden cache, in a party of two if possible.

## Acceptance Criteria

- [ ] The seal's, challenge rooms', cage's and statuses' messages are lore lines in their tones; none on a green box; poison trembles; the contract, plunder, buy and equip notices are as before. Accept or reject the rewritten words.
- [ ] A locked escape door and an out-of-reach press show the new lines, never the server's words.
- [ ] Each key shows in both members' bags with its icon; the tip reads well; 29 items and a key refuse a pickup; the cell goes when the key is used. Accept or reject the icons.
- [ ] Found objects are marked; glyphs read at normal, enlarged and overlay, at render scale 1 and 2; a dense room stays legible; hover names in normal and enlarged. Accept or reject the glyphs (gallery `map-marks` card).
- [ ] The town's and a field's minimap are unchanged.

## Blocked By

I-310T5-1 … I-310T5-7

## Spec Reference

FS-310T5 §Acceptance Criteria (Look); all user stories.
