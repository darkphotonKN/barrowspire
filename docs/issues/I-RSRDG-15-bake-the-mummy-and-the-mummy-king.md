---
id: I-RSRDG-15
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-4, I-RSRDG-5]
labels: []
title: "FS-RSRDG slice 15: bake the mummy, the gilded elite mummy and the mummy-king, with rise and call clips (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §F R42, R43, R44 (groups `tomb`, `mummy_king`)

**Lane: agent (AFK). Presentation-only:** skips code-review. Fills the sheet names I-RSRDG-4 and -5
pointed `MONSTER_LOOKS` at (`creature_mummy_base`, `creature_mummy_elite`,
`creature_mummy_king_base`).

## What to Build

- **The mummy** (new `characters/mummy.js`, shared humanoid rig): wrapped head to foot in linen
  bands (banded texture, loose trailing ends on springs), hunched, arms forward, ember eyes in the
  wrapping's slit; clips `idle`, `walk` (slow shamble), `attack` (two-hand grasp and pull), `death`
  (folds into its wrappings, no gore), `rise` (sits up and steps out over 1.2 s). Fodder band's top.
- **Elite:** the same build re-toned, gilded wrappings and a gold collar.
- **The mummy-king:** the mummy build at boss size with a gold death-mask, striped headdress, gilded
  collar and crook; the mummy's clips plus `call` (arms flung up, head back, held 1.0 s). One sheet
  for all three kings.
- Groups: the mummy and its elite in `tomb`, the king in `mummy_king`; 8 directions; `authored:`
  sources.

## Acceptance Criteria

- [ ] Three sheets in the manifest with sources, 8 directions and clips (the king's `call`, the
      mummy's `rise`); no existing sheet changes apart from atlas packing.
- [ ] The mummy measures inside the fodder band's top, the king inside the boss tier.
- [ ] The elite passes the variant-tone rule against the mummy.
- [ ] A contact sheet exists for the owner.
- [ ] Bake tool tests and `npm test`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/characters/mummy.js` (new) + test, `cast.js` (**shared**), `clips.js` (the `rise`, `call` clips if they need a slot), `variantTones.js`
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**)
- `game-client/src/render/art/sceneArt.ts` (the two groups for the tomb ids)

## Blocked By

- I-RSRDG-4, I-RSRDG-5: the client rows that name these sheets.

## Spec Reference

FS-RSRDG §F R42–R44; User Stories 17, 19, 21, 31; Acceptance Criteria (art) manifest, size-band and
contact-sheet bullets for the mummies.
