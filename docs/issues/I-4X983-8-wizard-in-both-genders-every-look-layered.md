---
id: I-4X983-8
status: closed
implements: FS-4X983
blocked_by: [I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 8 (Phase A): the wizard in both genders: the male wizard build, and wizard, Spellwarden, Pyromancer layered with each race's default head (game-client bake)"
---
Implements FS-4X983 §G (Requirements 35-37), §A, §B (Requirements 1-13), §H (Requirements 40-42)

**Closed: merged into I-4X983-6 by the 2026-11-29 restructure.**

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Art never blocks:
the male wizard is built with a working look; Kranti picks it at the pause (Phase B, I-4X983-13).

> Coordination: I-4X983-6 to -9 each rebake into `public/art/` and `catalogue.js`. Run them one
> after another, or rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The male wizard (R35).** A build of the other gender for the wizard (`classStyles.js`), on the
   class's gear, clip set, sheet scale and frame box: builds differ by gender as today's do (the
   wizard's narrower shoulder, drawn waist and bust, or the men's broader frame). Every clip passes
   the leg and cloak guards.
2. **Every look, both genders, layered (R1-R13, R36):** wizard, Spellwarden, Pyromancer, male and female: 6 body sheets in all; the new name rule (R11) gives e.g. `char_wizard_base_m` (the female base was split in I-4X983-5). Head gear stays on the body: all three bareheaded (R3, R4).
3. **Each race's default head on every look and gender (R25, R40):** the gear looks' heads one per
   race × gender, hair off; the bareheaded looks' heads in each race's default style. The default
   heads go in the look's own group (the resident `wizard` group, or `wizard_<spec>`).
4. **The spec looks' hair (R42).** The Pyromancer: the player's hairstyle replaces her topknot with its ring and pins (R42); the Spellwarden keeps the wizard's rule (the player's hairstyle)

Today's whole-figure sheets of the wizard stay until I-4X983-12.

## Acceptance Criteria

- [ ] For the wizard's base look in its gender today, the composite with the Human default head
      matches today's sheet within the named tolerance (R41).
- [ ] Every body sheet passes the guards on every clip, with no new `KNOWN_CLIPPING` entry.
- [ ] The dark-room floor (FS-1J1CB R10) holds on each composite's back.
- [ ] Seams are clean on the contact sheet: the Spellwarden's long staff swung across the face, the brazier held up, the hair fall over the gown.
- [ ] Every head layer shares its body's frame box and has its mask (manifest tests).
- [ ] Every non-player sheet is byte-identical; `--check` clean.
- [ ] Contact sheet: each look × gender × race, every clip × 8 directions, seam close-ups, ×1.5.
- [ ] `public/art` size and bake time recorded (R45, R46); over 241 MB stops and escalates.
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/classStyles.js`, `cast.js`, `mageLooks.js, mageKit.js`, `clearance.js` (tests only, if a build needs a measured allowance)
- `game-client/tools/bake/page/catalogue.js`, `lib/contact.mjs`
- `game-client/src/render/art/manifest.test.ts`, `sceneArt.ts` (the look's group contents)
- `game-client/public/art/wizard-*.png, wizard_spellwarden-*.png, wizard_pyromancer-*.png`, `manifest.json`

## Hotspots

`cast.js`, `classStyles.js`, `catalogue.js`, `public/art/manifest.json` and the wizard's atlases
(shared with I-4X983-6 to -9 and every later bake).

## Blocked By

- I-4X983-5: the race heads and the working appearance.

## Spec Reference

FS-4X983 §G R35-R37, §A R1-R5, §B R6-R13, §E R24-R25, §H R40-R42; Decisions D2, D7; User Stories 2, 6-8, 12-15.

## TDD Approach

- RED: manifest tests for the six body sheets and their heads; the base-look composite test.
- GREEN: the build, the looks' split, the bake.
