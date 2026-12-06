---
id: I-94CK3-16
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 16: bake the Barrens: the fallen re-tints, the outdoor props and the Gatewarden's shade, in the barrens group (game-client bake)"
---
Implements FS-94CK3 §D R21 (re-tint recipes), §I R48 (the shade's sheet), §J R52, R59

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Art never blocks
the chain: the client draws stand-ins until these land; contact sheets go to the owner after.

## What to Build

- **Fallen re-tints** (R21, D4): BARROW-token recipes in a table beside `VARIANT_TONES` (its own export,
  outside the roster's deepening rule): the soldier the zombie model (`forlorn.js`) with its shroud
  rust brown over ash-grey rot; the ghoul bone ash-grey with rust-black rags. Sheets
  `creature_fallen_soldier_base`, `creature_fallen_ghoul_base`. No new geometry.
- **Outdoor props** (R52): crumbled wall pieces sized to the ruin stamp's rects (x and y), the ruined
  watchtower (120 × 120), toppled statue, helm cairn, banner on a broken pole, oath stone, fallen
  bell, wildflowers, grass tuft. Reuse a milestone or bones-with-a-letter another FS already baked.
- **The Gatewarden's shade** (R48): the town's human figure in a gatewarden's mail, tabard and
  halberd, the Forest ghost's pale recipe, idle only.
- All in a new on-demand group `barrens`, so no shipped atlas reflows.

## Acceptance Criteria

- [ ] The sheets and props exist in the manifest under `barrens`; no shipped atlas changed.
- [ ] Bake tests (`*.test.mjs`) for any new recipe or builder pass.
- [ ] A contact sheet for the owner (fallen re-tints, props, shade).

## Files expected to touch

- `game-client/tools/bake/page/characters/variantTones.js` (or a new `fallenTones.js`) + test,
  `characters/cast.js`, `characters/folk.js`
- `game-client/tools/bake/page/models/props.js` / `nature.js`, `game-client/tools/bake/page/catalogue.js`
- `game-client/public/art/` (generated), the art manifest (**shared bake files**: one baker at a time)

## Blocked By

None.

## Spec Reference

FS-94CK3 §D R21, §I R48, §J R52, R59; D4, D17; Acceptance Criteria (look) "contact sheets".
