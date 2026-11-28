---
id: I-4X983-14
status: closed
implements: FS-4X983
blocked_by: [I-4X983-12, I-4X983-13]
labels: [blocked]
title: "FS-4X983 slice 14 (Phase B, pure art): the Human's picked hairstyles, hair colours and skin shades"
---
Implements FS-4X983 §H (Requirements 39, 43), §J (Requirements 49, 50)

**Closed: merged into I-4X983-5 (its bake on every look into I-4X983-6) by the 2026-11-29 restructure.**

**Phase B: pure art. Lane: agent (AFK). Verified by a bake check and a contact sheet, with no
`/code-review`** (R50). No server change.

> **Blocked by the variants pick (charter pause)**, not only by I-4X983-12 and -13: Kranti picks the
> Human's 3 hairstyles, 4 hair colours and 3 skin shades in a `/variants` round after Phase A
> closes. Do not start until the pick is recorded here. Starting set, by text (FS-4X983 R39):
> shades fair, today's tone, weathered brown; hairstyles cropped, tied at the nape, long loose; colours flax, brown, dark, grey.
>
> Coordination: every Phase B slice rebakes into `public/art/` and edits the per-race table. Run
> them one after another, or rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The table (R16).** The Human's 3 shades, 4 colours and 3 hairstyle slugs in their picked order,
   each colour a `BARROW` token or blend; the default (index the backfill and Phase A use) unchanged.
2. **The hairstyles.** Each picked style in its male and female form (a male form may carry its
   beard; a female form never), built in code from the picked variant (never a committed variants
   worktree), baked as head layers on all 8 bareheaded looks × 2 genders and on the knight's and the
   archer's preview bodies, into the look × gender × Human head groups (R26). The gear looks need
   none (R4).
3. **Colours and shades** are recolour targets only: no bake per colour or shade (R14).

## The pick

_(recorded at the pause)_

## Acceptance Criteria

- [ ] Bake check: `npm run bake -- --check` clean after the bake; manifest tests pass (every head
      layer shares its body's frame box and has its mask); every non-player sheet, every body sheet
      and every other race's head byte-identical.
- [ ] Contact sheet: every Human hairstyle × gender × bareheaded look, every clip × 8 directions, in
      each colour and shade, with seams and ×1.5, matching the pick; Human's default appearance still draws today's figure on every class's base look in its gender today (R41), and the dark-hair question (R41's flag: `hairDark` and `raven` as one "dark" or two entries) is settled by the pick.
- [ ] Every shade and colour of the table draws for the Human on every look (a short browser check
      or the dev gallery).
- [ ] `public/art` within 241 MB, size and bake time recorded; over that stops and escalates.

## Files expected to touch

- the per-race table under `game-client/src/data/`
- `game-client/tools/bake/page/characters/anatomy.js` or a hairstyles module beside it, `fabrics.js`, `catalogue.js`
- `game-client/public/art/head_*` atlases, `manifest.json`

## Hotspots

The per-race table, `catalogue.js`, `public/art/manifest.json` (shared by I-4X983-14 to -17).

## Blocked By

- **The variants pick (charter pause): the Human's hairstyles, hair colours and skin shades.**
- I-4X983-12: Phase A closed.
- I-4X983-13: the picked new-gender bodies, which these heads are baked on.

## Spec Reference

FS-4X983 §H R39, R41, R43, §E R26, §J R48-R50; Decisions D8, S4, S5; User Stories 1, 3, 22, 28.
