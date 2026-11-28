---
id: I-KHVYR-5
status: open
implements: FS-KHVYR
blocked_by: [I-KHVYR-2]
labels: [ready-for-agent]
title: "FS-KHVYR slice 5: random names per race and gender, and gender-neutral class lore (game-client)"
---
Implements FS-KHVYR §G (Requirements 32–33)

**Lane: agent** (game-client). Phase A.

**Hotspots:** `game-client/src/data/classLore.ts`; `game-client/src/scenes/CharacterCreationScene.ts`
(the name roll only). Serialize with I-KHVYR-6 and I-KHVYR-7.

## What to Build

- A client name table per race × gender (e.g. `src/data/raceNames.ts`), keyed by race id and
  `male` / `female`, seeded with R32's starting lists; a `randomName(race, gender)` that falls back
  to Human's list for a race id with no list. Every name one word, at most 16 characters (a test
  pins both).
- `classLore.ts` loses `randomNames` on every class; the mercenary's `description` becomes R33's
  text. No class copy keeps a gendered pronoun (a test can scan the four descriptions).
- The creator's roll (`getRandomNameForClass`, the initial name and REROLL) draws
  `randomName("human", <the class's old gender>)` from the class defaults table I-KHVYR-2 adds,
  until I-KHVYR-6 makes it follow step 2's race and gender.

## Acceptance Criteria

- [ ] `randomName` returns a name from the race × gender list; an unknown race draws from Human's
      list for that gender.
- [ ] Every listed name is one word of at most 16 characters.
- [ ] `CLASS_LORE` has no `randomNames`; the mercenary's description reads as R33; no class
      description has He, She, his, her, him.
- [ ] REROLL on today's creator still works (a Human name of the class's old gender).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-KHVYR-2 (the class defaults table: each class's old gender).

## Spec Reference

FS-KHVYR §G R32 (names per race × gender, the fallback, the starting lists), R33 (gender-neutral
class lore).

## TDD Approach

- RED: `raceNames` test — `randomName("orc", "female")` is one of Orc female's list; an unknown
  race falls back to Human.
- GREEN: the table and the lookup; then remove `randomNames` and reword the mercenary.
