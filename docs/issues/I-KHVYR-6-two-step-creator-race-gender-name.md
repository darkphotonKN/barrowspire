---
id: I-KHVYR-6
status: done
implements: FS-KHVYR
blocked_by: [I-KHVYR-1, I-KHVYR-2, I-KHVYR-5]
labels: [ready-for-agent]
title: "FS-KHVYR slice 6: the two-step creator: race cards from the catalogue, the gender pick and the name on step 2 (game-client)"
---
Implements FS-KHVYR §F (Requirements 26–30), §G (Requirement 32)

**Lane: agent** (game-client). Phase A.

**Hotspots:** `game-client/src/scenes/CharacterCreationScene.ts` (and its test). Serialize with
I-KHVYR-5 and I-KHVYR-7.

## What to Build

- **Step 1 (R26):** today's class screen with its title, class cards, plinth figure and lore and
  stats panel unchanged; the name row is gone from it; the primary button reads **NEXT**; CANCEL
  goes to the main menu as today.
- **Step 2 (R27):** in the same menu chrome (design guideline; `docs/design-guideline.md`):
  - race cards from `api.listRaces()` (I-KHVYR-1), read once per visit to the scene, in the
    catalogue's order, each with its name; the chosen race's lore and bonus wording (non-zero
    bonuses, Str/Agi/Int/Vit order, "+3 Strength · +2 Vitality") in the panel. Nothing about a race
    from client data;
  - a gender pick: Male · Female;
  - the name field with REROLL (moved from step 1), rolled from `randomName(race, gender)`
    (I-KHVYR-5); a change of race or gender re-rolls only a rolled name, never a typed one;
  - BACK (to step 1, class kept) and CONFIRM CREATION.
  - Step 2 may be the same scene in a second state or a sibling scene; implementer's choice, as
    long as step 1 stays as it is.
- **Starting picks (R29):** Human, the class's old gender, and the class's backfill picks from the
  class defaults table (I-KHVYR-2); carried as the appearance sent until I-KHVYR-7 adds the
  pickers. Changing class on step 1 then NEXT resets gender (and picks) to the new class's starting
  ones unless the player changed them.
- **CONFIRM (R30):** sends class, name, race, gender and appearance through
  `gameStore.createCharacter(name, className, choices)`; a refusal stays on step 2 with
  `creationRefusal`'s line; the spaced-name check runs first as today; success goes to the main
  menu.
- **Catalogue states (Edge States):** loading (race area loading, gender, name and BACK usable,
  CONFIRM waits); failed or empty ("The ledger is out of reach." with RETRY; CONFIRM sends nothing).

## Acceptance Criteria

- [ ] Step 1 shows today's title, cards, figure and panel, no name row, NEXT and CANCEL.
- [ ] NEXT opens step 2 with the class kept; BACK returns with the class kept.
- [ ] Step 2 shows a card per race the catalogue answers, in its order, with the chosen race's lore
      and bonus wording.
- [ ] Step 2 starts at Human and the class's old gender.
- [ ] CONFIRM sends class, name, race, gender and appearance; a `400 · VALIDATION_FAILED` shows
      the creator's own line, "The ledger will not take this hero.", keyed on the code and never
      on the server's detail, and keeps the player on step 2; success goes to the main menu
      *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10
      rule out carrying a downstream reason to the client; FS-KHVYR R16 and R30 are corrected)*.
- [ ] A catalogue failure shows the out-of-reach line and RETRY, and CONFIRM sends nothing.
- [ ] REROLL draws from the chosen race × gender; a typed name survives a race or gender change.
- [ ] Scene tests updated; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`
      green.

## Blocked By

I-KHVYR-1 (`GET /api/races`, `api.listRaces`), I-KHVYR-2 (the create carries the choices; the
class defaults), I-KHVYR-5 (names per race × gender).

## Spec Reference

FS-KHVYR §F R26–R30 (two steps, step 2's contents, the catalogue read, starting picks, confirm),
§G R32 (the name roll follows race and gender), §Edge States (catalogue empty, slow or failed).

## TDD Approach

- RED: scene or step-model test — with a stubbed catalogue, step 2's race order and bonus wording
  ("+3 Strength · +2 Vitality" for orc); confirm passes race, gender and the class's picks.
- GREEN: the step state, the race cards and panel, the gender pick, the moved name row.
