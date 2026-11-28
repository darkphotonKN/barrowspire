---
id: I-4X983-5
status: open
implements: FS-4X983
blocked_by: [I-4X983-2]
labels: [blocked]
title: "FS-4X983 slice 5 (Phase A): race heads (ears, tusks) and one working appearance per race, on the mercenary and the wizard (game-client bake)"
---
Implements FS-4X983 §H (Requirements 38-41), §C (Requirement 16)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Art never blocks:
build a working look; Kranti picks at the pause, after Phase A.

> Coordination: rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The per-race table (R16).** One source, read by the client and the bake (as the bake reads
   the client's theme, `lib/source.mjs`): per race (`human`, `orc`, `dusk_elf`, `erfanthan`), the ordered skin shades, hair
   colours and hairstyle slugs, each colour a `BARROW` token or blend. Phase A fills one entry each:
   the middle shade, a default colour, a default hairstyle (male and female forms).
2. **Ears and tusks (R38).** Opt-in `head()` options: Human round (today's), Orc slightly pointed
   with two small lower tusks over the lip, Dusk Elf long, Erfanthan slight. No change to any
   non-player head.
3. **Default styles (R40, R41).** Human, at the indices FS-KHVYR's backfill writes (R39's fixed
   order): male default = hairstyle 1 (tied at the nape), the mercenary's tied-back hair and trimmed
   beard in `hairDark`; female default = hairstyle 2 (long loose), the wizard's long raven hair, fall
   and face locks; colour 2 (dark), shade 1 (`GEAR.skin`). Each baked in its own tone today, so the
   backfill draws exactly (R41's flag on "dark" stays open for the pause). Each other race: a working default from FS-4X983 §H's list (male and female forms,
   the female beardless), in a working middle shade and default colour.
4. **Bake on the two bareheaded base looks in their genders today:** the mercenary (male, already
   split by I-4X983-2) and the wizard (female: split her here, `char_wizard_base_f`, R41 composite
   test against `char_wizard_base`). Each race's default head on each: 8 head layers.
5. **Contact sheet (R13):** both looks × the four races' heads, every clip × 8 directions, seams
   (the wizard's hair fall over her back, the tusks at the mouth), ×1.5.

## Acceptance Criteria

- [ ] The wizard's composite with the Human default head matches today's sheet within the named
      tolerance; the mercenary's still does.
- [ ] Each race's head draws its ears; the orc's tusks show at play size.
- [ ] Every head layer shares its body's frame box and carries its mask (manifest tests).
- [ ] Every non-player sheet is byte-identical; `--check` clean; guards pass.
- [ ] The table holds tokens only (lint fence) and is read by both the bake and the client.
- [ ] `public/art` size and bake time recorded (R45, R46).
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/anatomy.js` (opt-in ears and tusks), `cast.js`, `fabrics.js`, `face.js` if brows need it
- `game-client/tools/bake/page/catalogue.js`, `lib/source.mjs`, `lib/contact.mjs`
- a new per-race table under `game-client/src/data/` (+ test)
- `game-client/src/render/art/manifest.test.ts`
- `game-client/public/art/wizard-*.png`, `mercenary-*.png`, `manifest.json`

## Hotspots

`anatomy.js` (`head()` shared with every human), `cast.js`, `fabrics.js`, `catalogue.js`,
`public/art/manifest.json`.

## Blocked By

- I-4X983-2: the layered bake pipeline.

## Spec Reference

FS-4X983 §H R38-R41, §C R16, §B R12-R13; Decisions S4-S6, D8; User Stories 1, 6, 11.

## TDD Approach

- RED: the table's shape and token-only test; the wizard composite test.
- GREEN: the table, the race head options, the default styles, the bake.
