---
id: I-4X983-12
status: open
implements: FS-4X983
blocked_by: [I-4X983-3, I-4X983-4, I-4X983-6, I-4X983-7, I-4X983-8, I-4X983-9, I-4X983-10, I-4X983-11]
labels: [blocked]
title: "FS-4X983 slice 12 (Phase A): retire today's 12 whole-figure player sheets, measure the budget, browser check (closes Phase A)"
---
Implements FS-4X983 §I (Requirements 44-46), §J (Requirement 47)

**Phase A, last slice. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. When
this closes, Phase A is done and the charter's **pause** begins: a `/variants` round in which Kranti
picks each race's 3 hairstyles, 4 hair colours and 3 skin shades, and the four new-gender bodies
(R48). The pause is not an issue.

## What to Build

1. **Retire (R44).** Delete the 12 `char_<stem>_base` / `char_<stem>_<spec>` whole-figure sheets,
   their manifest entries and atlases, and the transitional whole-figure path in the resolution
   rule (I-4X983-3). Run the R41 composite tests one last time first, then move them onto a stored
   reference (or drop them, as the test explains) since the old sheets are gone.
2. **Budget (R45, R46).** Record `public/art` size against 141 MB (241 MB cap) and the full bake
   time. Over the cap: stop and escalate to Kranti.
3. **Browser check.** The hub with 20 players of mixed class, look, gender and race (memory and
   frame time recorded); a field; a run with a party of four (busts); the main menu; the creator at
   ×1.5; a spec look landing mid-scene; a failed head fetch (blocked in devtools); a backfilled
   character looks as today on its base look.

## Acceptance Criteria

- [ ] No `char_*` whole-figure player sheet and no transitional path remain; manifest tests pass.
- [ ] `public/art` is within 241 MB; the size and bake time are recorded on this issue.
- [ ] Every browser-check item above passes, with the hub's memory and frame time recorded.
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/cast.js`, `catalogue.js`
- `game-client/public/art/` (deletions), `manifest.json`
- `game-client/src/render/art/animationSelect.ts`, `manifest.test.ts`, `sceneArt.test.ts`

## Hotspots

`public/art/manifest.json` and the class atlases; `cast.js`; `animationSelect.ts`.

## Blocked By

- I-4X983-3, I-4X983-4, I-4X983-6, I-4X983-7, I-4X983-8, I-4X983-9, I-4X983-10, I-4X983-11: every
  Phase A slice.

## Spec Reference

FS-4X983 §I R44-R46, §J R47-R48; Decisions D6, D8; User Stories 11, 23.
