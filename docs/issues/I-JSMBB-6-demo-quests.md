---
id: I-JSMBB-6
status: done
implements: FS-JSMBB
blocked_by: [I-JSMBB-1, I-JSMBB-2, I-JSMBB-4]
labels: [ready-for-agent]
title: "FS-JSMBB slice 6: the letter and boar hide demo quests (game-service)"
---
Implements FS-JSMBB §F Requirements 31–33

**Author: agent (the owner asked for every FS-JSMBB slice, game-server included, to be built by agents, 2026-12-11)**

## What to Build

Two new definitions under `internal/quest/definitions/`, with descriptions, objective notes, in-progress and talk lines, in the shipped quests' voice: the Herbwife's sealed letter (in_order: carry the Sealed Letter, icon `scroll`, to the Confessor, the step that delivers it; return to the Herbwife, who turns it in; gold) and the Ploughman's boar hides (5 Boar Hides, icon `hide`, from boars killed in the Gentle Meadows, collect chance 0.6, source line "Dropped by boars in the Gentle Meadows.", description ending with a "Where:" line; gold). Ids, NPC ids and the Meadows place filter as the existing definitions and goldenKnown use them (the Ploughman's NPC id may need adding to the golden's known set). Regenerate the golden; extend samples_test and config quests_test (count 7).

## Acceptance Criteria

- [x] Both load at startup; samples tests cover their shape (delivers on the Confessor step, collects with chance 0.6 and the source line, place filter Meadows only).
- [x] Golden regenerated; client tests that count or list shipped quests updated.
- [x] game-service `make test` green; client vitest green.

## Blocked By

I-JSMBB-1, I-JSMBB-2, I-JSMBB-4

## Spec Reference

FS-JSMBB §F R31–R33. User story 28.
