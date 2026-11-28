---
id: I-4X983-7
status: closed
implements: FS-4X983
blocked_by: [I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 7 (Phase A): the archer in both genders: the male archer build, and archer, Hunter, Shadow Ranger layered with each race's default head (game-client bake)"
---
Implements FS-4X983 §G (Requirements 35-37), §A, §B (Requirements 1-13), §H (Requirements 40-42)

**Closed: merged into I-4X983-6 by the 2026-11-29 restructure.**

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Art never blocks:
the male archer is built with a working look; Kranti picks it at the pause (Phase B, I-4X983-13).

> Coordination: I-4X983-6 to -9 each rebake into `public/art/` and `catalogue.js`. Run them one
> after another, or rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The male archer (R35).** A build of the other gender for the archer (`classStyles.js`), on the
   class's gear, clip set, sheet scale and frame box: builds differ by gender as today's do (the
   wizard's narrower shoulder, drawn waist and bust, or the men's broader frame). Every clip passes
   the leg and cloak guards.
2. **Every look, both genders, layered (R1-R13, R36):** archer, Hunter, Shadow Ranger, male and female: 6 body sheets in all; the new name rule (R11) gives e.g. `char_archer_base_m` (today's char_archer_base is female). Head gear stays on the body: the archer (cowl) and the Shadow Ranger (deep cowl, liripipe): hair off, one head per race × gender; the Hunter bareheaded (R3, R4).
3. **Each race's default head on every look and gender (R25, R40):** the gear looks' heads one per
   race × gender, hair off; the bareheaded looks' heads in each race's default style. The default
   heads go in the look's own group (the resident `archer` group, or `archer_<spec>`).
4. **The spec looks' hair (R42).** The Hunter: the player's hairstyle replaces her loose brown hair (R42); her wolf's-head pelt stays on the body
5. **The creator's preview body (R34).** A bareheaded preview body per gender (no head gear), in
   the clips and facings the creator draws (FS-KHVYR's turning preview: `idle` in all eight facings;
   `attack` facing `se` if the creator keeps today's flourish), with
   hair-on default heads for each race × gender on it. I-4X983-11 wires it into the creator.

Today's whole-figure sheets of the archer stay until I-4X983-12.

## Acceptance Criteria

- [ ] For the archer's base look in its gender today, the composite with the Human default head
      matches today's sheet within the named tolerance (R41).
- [ ] Every body sheet passes the guards on every clip, with no new `KNOWN_CLIPPING` entry.
- [ ] The dark-room floor (FS-1J1CB R10) holds on each composite's back.
- [ ] Seams are clean on the contact sheet: the cowl's rim and the liripipe, the bow and the drawing hand across the face.
- [ ] Every head layer shares its body's frame box and has its mask (manifest tests).
- [ ] Every non-player sheet is byte-identical; `--check` clean.
- [ ] Contact sheet: each look × gender × race, every clip × 8 directions, seam close-ups, ×1.5.
- [ ] `public/art` size and bake time recorded (R45, R46); over 241 MB stops and escalates.
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/classStyles.js`, `cast.js`, `archerLooks.js, archerKit.js`, `clearance.js` (tests only, if a build needs a measured allowance)
- `game-client/tools/bake/page/catalogue.js`, `lib/contact.mjs`
- `game-client/src/render/art/manifest.test.ts`, `sceneArt.ts` (the look's group contents)
- `game-client/public/art/archer-*.png, archer_hunter-*.png, archer_shadow_ranger-*.png`, `manifest.json`

## Hotspots

`cast.js`, `classStyles.js`, `catalogue.js`, `public/art/manifest.json` and the archer's atlases
(shared with I-4X983-6 to -9 and every later bake).

## Blocked By

- I-4X983-5: the race heads and the working appearance.

## Spec Reference

FS-4X983 §G R35-R37, §A R1-R5, §B R6-R13, §E R24-R25, §H R40-R42; Decisions D2, D7; User Stories 2, 6-8, 12-15.

## TDD Approach

- RED: manifest tests for the six body sheets and their heads; the base-look composite test.
- GREEN: the build, the looks' split, the bake.
