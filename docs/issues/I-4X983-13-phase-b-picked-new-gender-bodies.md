---
id: I-4X983-13
status: closed
implements: FS-4X983
blocked_by: [I-4X983-12]
labels: [blocked]
title: "FS-4X983 slice 13 (Phase B, pure art): the picked new-gender bodies: female knight and mercenary, male archer and wizard"
---
Implements FS-4X983 §G (Requirement 37), §J (Requirements 49, 50)

**Closed: merged into I-4X983-6 by the 2026-11-29 restructure.**

**Phase B: pure art. Lane: agent (AFK). Verified by a bake check and a contact sheet, with no
`/code-review`** (R50). No server change.

> **Blocked by the variants pick (charter pause)**, not only by I-4X983-12: Kranti picks the four
> new-gender bodies in a `/variants` round after Phase A closes. Do not start until the pick is
> recorded here.
>
> Coordination: every Phase B slice rebakes into `public/art/`. Run them one after another, or
> rebake from the merged tree; never hand-merge `manifest.json`.

## What to Build

Apply the picked builds to `classStyles.js` (the female knight, the female mercenary, the male
archer, the male wizard), port the picked variant's code cleanly (never commit a variants
worktree), and re-bake those 12 body sheets (each class's 3 looks in the new gender) and their heads
(the default heads and the creator's preview body where the class has one).

## The pick

_(recorded at the pause)_

## Acceptance Criteria

- [ ] Bake check: `npm run bake -- --check` clean after the bake; leg and cloak guards pass on every
      clip, no new `KNOWN_CLIPPING` entry; manifest tests pass; every non-player sheet and every
      today's-gender body sheet byte-identical.
- [ ] Contact sheet of the four new-gender classes, every look × race default head, every clip × 8
      directions, seams and ×1.5, approved against the pick.
- [ ] `public/art` within 241 MB, size and bake time recorded; over that stops and escalates.

## Files expected to touch

- `game-client/tools/bake/page/characters/classStyles.js`, the class looks modules if a pick needs it
- `game-client/public/art/` class and spec-look atlases, `manifest.json`

## Hotspots

`classStyles.js`, `public/art/manifest.json` and the class atlases.

## Blocked By

- **The variants pick (charter pause): the four new-gender bodies.**
- I-4X983-12: Phase A closed.

## Spec Reference

FS-4X983 §G R35-R37, §J R48-R50; Decisions D7, D8; User Story 2, 22.
