---
id: I-4X983-6
status: open
implements: FS-4X983
blocked_by: [I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 6 (Phase A): the knight in both genders: the female knight build, and knight, Guardian, Berserker layered with each race's default head (game-client bake)"
---
Implements FS-4X983 §G (Requirements 35-37), §A, §B (Requirements 1-13), §H (Requirements 40-42)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Art never blocks:
the female knight is built with a working look; Kranti picks it at the pause (Phase B, I-4X983-13).

> Coordination: I-4X983-6 to -9 each rebake into `public/art/` and `catalogue.js`. Run them one
> after another, or rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The female knight (R35).** A build of the other gender for the knight (`classStyles.js`), on the
   class's gear, clip set, sheet scale and frame box: builds differ by gender as today's do (the
   wizard's narrower shoulder, drawn waist and bust, or the men's broader frame). Every clip passes
   the leg and cloak guards.
2. **Every look, both genders, layered (R1-R13, R36):** knight, Guardian, Berserker, male and female: 6 body sheets in all; the new name rule (R11) gives e.g. `char_knight_base_f` (today's char_knight_base is male). Head gear stays on the body: the knight (nasal helm, coif) and the Guardian (great helm): hair off, one head per race × gender; the Berserker bareheaded (R3, R4).
3. **Each race's default head on every look and gender (R25, R40):** the gear looks' heads one per
   race × gender, hair off; the bareheaded looks' heads in each race's default style. The default
   heads go in the look's own group (the resident `knight` group, or `knight_<spec>`).
4. **The spec looks' hair (R42).** The Berserker: the player's hairstyle replaces his long hair and braided beard with its iron rings (R42); a female Berserker is beardless (R36)
5. **The creator's preview body (R34).** A bareheaded preview body per gender (no head gear), in
   the clips and facings the creator draws (FS-KHVYR's turning preview: `idle` in all eight facings;
   `attack` facing `se` if the creator keeps today's flourish), with
   hair-on default heads for each race × gender on it. I-4X983-11 wires it into the creator.

Today's whole-figure sheets of the knight stay until I-4X983-12.

## Acceptance Criteria

- [ ] For the knight's base look in its gender today, the composite with the Human default head
      matches today's sheet within the named tolerance (R41).
- [ ] Every body sheet passes the guards on every clip, with no new `KNOWN_CLIPPING` entry.
- [ ] The dark-room floor (FS-1J1CB R10) holds on each composite's back.
- [ ] Seams are clean on the contact sheet: the Guardian's helm edge and eye slit, the sword and shield across the face, the Berserker's two axes.
- [ ] Every head layer shares its body's frame box and has its mask (manifest tests).
- [ ] Every non-player sheet is byte-identical; `--check` clean.
- [ ] Contact sheet: each look × gender × race, every clip × 8 directions, seam close-ups, ×1.5.
- [ ] `public/art` size and bake time recorded (R45, R46); over 241 MB stops and escalates.
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/classStyles.js`, `cast.js`, `warriorLooks.js`, `clearance.js` (tests only, if a build needs a measured allowance)
- `game-client/tools/bake/page/catalogue.js`, `lib/contact.mjs`
- `game-client/src/render/art/manifest.test.ts`, `sceneArt.ts` (the look's group contents)
- `game-client/public/art/knight-*.png, knight_guardian-*.png, knight_berserker-*.png`, `manifest.json`

## Hotspots

`cast.js`, `classStyles.js`, `catalogue.js`, `public/art/manifest.json` and the knight's atlases
(shared with I-4X983-6 to -9 and every later bake).

## Blocked By

- I-4X983-5: the race heads and the working appearance.

## Spec Reference

FS-4X983 §G R35-R37, §A R1-R5, §B R6-R13, §E R24-R25, §H R40-R42; Decisions D2, D7; User Stories 2, 6-8, 12-15.

## TDD Approach

- RED: manifest tests for the six body sheets and their heads; the base-look composite test.
- GREEN: the build, the looks' split, the bake.
