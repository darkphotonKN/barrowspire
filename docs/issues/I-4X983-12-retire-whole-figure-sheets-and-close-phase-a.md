---
id: I-4X983-12
status: done
implements: FS-4X983
blocked_by: [I-4X983-3, I-4X983-4, I-4X983-6, I-4X983-10, I-4X983-11]
labels: [blocked]
title: "FS-4X983 slice 12 (Phase A): retire today's 12 whole-figure player sheets, measure the budget, browser check (closes Phase A)"
---
Implements FS-4X983 §I (Requirements 44-46), §J (Requirement 47)

**The FS's last slice. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. When
this closes, FS-4X983's work is done: the looks were picked before the bake (FS-4X983 P1-P3,
Appendix A) and baked once by I-4X983-5 and -6, so no pause and no further content pass follows.
*(Corrected 2026-11-29 by the restructure, Kranti's "Variants now, slim art": this replaces "when
this closes, Phase A is done and the pause begins".)*
*(Corrected 2026-11-29 by escalation E5, Kranti: the 12 whole-figure sheets are kept as an
on-demand fallback, not retired; more art size is acceptable so long as it costs only startup
loading, never lag or frame time. The title's "retire" now means taking them out of the boot set.
FS-4X983 E5, R44-R46.)*

## What to Build

1. **Whole figures on demand (R44, E5).** Keep the 12 whole-figure sheets as a fallback. Each
   class's first page, `<stem>-0` holding `char_<stem>_base`, becomes its own on-demand group
   `<stem>_whole` (`WHOLE_FIGURE_ART`), out of the boot set. The run preloads `mercenary_whole`
   for the merchant's and the encounters' stand-ins (FS-9JV5K R26, FS-4EC7Z R36, now run-scoped);
   monsters size against `char_knight_base_m` (the same crown, 80, and scale, 1.5). The R41
   composite tests keep running against the kept sheets.
2. **Budget (R45, R46).** Record `public/art` size against 141 MB (the 241 MB cap, soft from E5
   on), the boot download, resident pages and decoded size, and the full bake time. Over the cap:
   recorded, not a stop.
   *(Corrected 2026-11-29 by escalation E5: this replaces "Retire: delete the 12 sheets, their
   manifest entries and atlases, and the transitional path" and "Over the cap: stop and
   escalate".)*
3. **Browser check.** The hub with 20 players of mixed class, look, gender and race (memory and
   frame time recorded); a field; a run with a party of four (busts); the main menu; the creator at
   ×1.5; a spec look landing mid-scene; a failed head fetch (blocked in devtools); a backfilled
   character looks as today on its base look; the female knight bareheaded and the male knight
   helmed; an Erfanthan's oxblood irises read as a little red and never as a hostile's glow, in a
   lit room and a dark one.

## Acceptance Criteria

- [ ] Each class's whole figure is on its own on-demand group `<stem>_whole`, none in the boot set; the run preloads `mercenary_whole`; monsters size against `char_knight_base_m`; manifest and scene-art tests pass *(corrected 2026-11-29 by E5: this replaces "no `char_*` whole-figure player sheet and no transitional path remain")*.
- [ ] `public/art`'s size against the 241 MB soft cap, the boot download and decoded size, and the bake time are recorded on this issue *(corrected 2026-11-29 by E5: this replaces "within 241 MB")*.
- [ ] Every browser-check item above passes, with the hub's memory and frame time recorded.
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/cast.js`, `catalogue.js`
- `game-client/public/art/` (deletions), `manifest.json`
- `game-client/src/render/art/animationSelect.ts`, `manifest.test.ts`, `sceneArt.test.ts`

## Hotspots

`public/art/manifest.json` and the class atlases; `cast.js`; `animationSelect.ts`.

## Blocked By

- I-4X983-3, I-4X983-4, I-4X983-6, I-4X983-10, I-4X983-11: every
  other slice of this FS (I-4X983-5 through -6).

## Spec Reference

FS-4X983 §I R44-R46, §J R47-R50; Decisions D6, D8, P3, E5; User Stories 11, 23.

> Status audit, 2026-12-02: shipped; checked against the code on main. commit 8f57e765 (as corrected by E5: kept on demand, not deleted). game-client/src/render/art/sceneArt.ts:378-390 WHOLE_FIGURE_ART (<stem>-0 -> <stem>_whole), :445 atlasGroup, :54 BarrowspireScene preloads mercenary_whole; sceneArt.test.ts:56-87,448-455; render/creatures/monsters.ts:65 PLAYER_REFERENCE_SHEET = "char_knight_base_m". Budget recorded in docs/specs 4X983 R45/R46 "As built" (299.9 MiB 
