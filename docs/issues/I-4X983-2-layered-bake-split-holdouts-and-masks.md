---
id: I-4X983-2
status: done
implements: FS-4X983
blocked_by: []
labels: [ready-for-agent]
title: "FS-4X983 slice 2 (Phase A): the layered bake: body sheet and head layer as mutual holdouts, with masks, on the mercenary (game-client bake)"
---
Implements FS-4X983 §A, §B (Requirements 1-13)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply.

> Coordination: every bake slice of this FS (2, 5, 6 and 12) writes `catalogue.js`, `cast.js` and
> `public/art/`. Rebake from the merged tree; never hand-merge `manifest.json`. *(Corrected
> 2026-11-29 by the restructure: slices 7-9 and 13-17 are merged into 5 and 6.)*

## What to Build

The bake pipeline for a layered figure, proven on **one look**: the mercenary's base look, male,
with the Human default head (today's tied-back `hairDark` hair and trimmed beard). The whole-figure
`char_mercenary_base` stays in the manifest beside it for now (R44's transitional path).

1. **The split (R2-R4).** `dress()` / the builders tag each piece as body or head layer: skull,
   face shell, ears, tusks, hair pieces and beard on the head; everything else, all head gear
   included, on the body. A hair-off option for head layers under gear (used by I-4X983-6/7).
2. **Mutual holdouts (R6, R7).** Bake each layer with the other's meshes writing depth and shadow
   but no colour. The body's holdout is the shared skull only. Lighting and self-shadow as the whole
   figure (R5); the ground shadow on the body only.
3. **One frame box (R8).** The head layer shares the body's frame size, anchor, scale and trim grid;
   its frames are cut to the head's pixels and the cut recorded; an all-held-out frame is recorded
   empty.
4. **Masks (R9).** Skin, hair and brow regions per frame, aligned with each layer, in the same
   group. Pick the form (own frame set or a channel) and record it in the manifest schema and
   `validateManifest` (`src/render/art/manifest.ts`).
5. **Names and manifest (R11).** `char_mercenary_base_m` (body) and its Human default head layer;
   the manifest marks layer kind and the head's body. The body stays in the resident `mercenary`
   group; the head goes with it (R25).
6. **The composite test (R41).** A bake test composites body + head (head over body, unrecoloured)
   and matches `char_mercenary_base` frame for frame within a named seam tolerance.
7. **Contact sheet (R13).** `lib/contact.mjs`: the composite beside today's sheet, every clip × 8
   directions at game scale, seam close-ups (the sword across the face, the beard over the collar)
   and ×1.5.

## Acceptance Criteria

- [ ] Manifest tests: the body and head share frame size, anchor, scale and trim grid; each has its
      mask; the schema validates the new fields and rejects a head layer without its body.
- [ ] The composite matches today's mercenary sheet within the named tolerance (bake test).
- [ ] A seam test shows no head pixel where the sword is nearer and no body hole where the skull is.
- [ ] Leg and cloak guards pass on every clip of the body sheet; no new `KNOWN_CLIPPING` entry.
- [ ] Every other sheet is byte-identical after the bake; `npm run bake -- --check` is clean.
- [ ] `public/art` size and bake time recorded on this issue (R45, R46).
- [ ] `npm test` and lint: no new failures versus the branch point.

## As built

Recorded for R45, R46 and R14's re-measure. The mask form and the R5 reading are in FS-4X983 R9,
R14, R15 and R5 (integrator correction 2026-11-29).

- **Size (R45).** `public/art` grew 143930 KiB → 148418 KiB (+4.4 MiB): `mercenary-1.png`
  4.37 MB, `mercenary-1_mask.png` 39 KB. Well inside the 241 MB cap.
- **Bake time (R46).** The baseline `--check` took 583.6 s. After the change `--check` took
  855.3 s and the writing bake 1444 s, on a machine loaded by other agents. The layered sheets
  themselves add about 40 s (body 18 s, head 22 s). Peak RSS 6.3 GB.
- **Determinism.** `npm run bake -- --check` after the bake reports "no changes".
- **GPU mask memory (R14).** `mercenary-1`'s mask is 1876×4040 at 1 byte/px, about 7.6 MB as R8.
  The full re-measure across real body and head sheets comes at I-4X983-5.
- **Composite (R41).** Against `char_mercenary_base`: 0.33% of pixels differ by more than 32
  levels (worst frame 1.6%). Seam faults at 64 levels: at most 1 px in any frame (limit 4).
- **Risk for I-4X983-6.** The bake holds every frame as base64 in one Node heap (4 GB limit).
  About 24 bodies plus about 232 heads need streaming writes or `--max-old-space-size`.

## Files expected to touch

- `game-client/tools/bake/page/characters/look.js`, `cast.js`, `anatomy.js` (opt-in options only), `rig.js` if tagging lives there
- `game-client/tools/bake/page/baker.js` (holdout and mask passes), `catalogue.js`, `main.js`
- `game-client/tools/bake/bake.mjs`, `lib/trim.mjs`, `lib/pack.mjs`, `lib/contact.mjs` and their tests
- `game-client/src/render/art/manifest.ts`, `manifest.test.ts`
- `game-client/public/art/mercenary-*.png`, `manifest.json` (baked, additive)

## Hotspots

`public/art/manifest.json` and atlases; `catalogue.js`; `cast.js`; `look.js`; `anatomy.js`
(`head()` is shared with every human: changes must be opt-in); `manifest.ts`.

## Blocked By

None

## Spec Reference

FS-4X983 §A R1-R5, §B R6-R13, §H R41; Decisions D1-D3; User Stories 11, 14, 15, 24, 25, 29.

## TDD Approach

- RED: manifest validation for a head layer (shared frame box, mask, its body).
- RED: composite-equals-today test on `char_mercenary_base` frames.
- GREEN: the split, holdout passes, masks, packing.
