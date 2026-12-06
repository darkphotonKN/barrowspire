---
id: I-T1V3G-3
status: done
implements: FS-T1V3G
blocked_by: []
labels: [ready-for-agent]
title: "FS-T1V3G slice 3: bake the Fen's kit: bog water, drowned trees, reeds, wisps, the fallen bell and the drowned saint (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-T1V3G §C (R20, R22, R23, R25, R28)

**Lane: agent (AFK). Presentation-only: skips /code-review** (owner rule for styling work). Art
is built in code in the bake tool (ADR-0020, ADR-0021), never sourced; the owner reviews the
contact sheet after, and it never blocks the chain.

> Coordination: `catalogue.js`, `bake.mjs`, `public/art/*` and `manifest.json` are shared by every
> zone FS's bake slice (wolf, bandits, castle, tomb kits). Pack the Fen in its own `fen` group so
> no existing atlas reflows; rebake from the merged tree.

## What to Build

New sheets in group **`fen`**, authored in `tools/bake/page/models/` (reuse `nature.js` builders):

- `ground_bog_water` (R20): ground sheet, 2–3 variants: still black-green water, duckweed flecks,
  a faint pale sheen; tiles seamlessly; no wall face.
- `tree_drowned` (R22): the dead tree's model, roots splayed, a dark waterline on the trunk, wet
  bark; 2 variants.
- `reeds` (R20, R31): low clump, 3 variants, unlit.
- `wisp` (R23): a small pale cold mote with a soft halo; declared light `necrotic`, radius 150,
  flicker 0.25.
- `fallen_bell` (R25): a bronze bell on its side, verdigris, half sunk.
- `drowned_saint` (R25): a weathered wayside saint sunk to the chest, arms worn, a heap of peat
  and bone at the base.

All colours from `BARROW` tokens; grave materials, cold, nothing amber but nothing arcane-green
(the safe channel) either.

## Acceptance Criteria

- [ ] The six sheets are in the manifest under group `fen`; every existing atlas's bytes are unchanged.
- [ ] `wisp` declares its light; the manifest test passes.
- [ ] The sheets are on a contact sheet for the owner.
- [ ] Bake tool tests (`node --test`) and `npm test`, lint: no new failures.

## Files expected

- `game-client/tools/bake/page/models/nature.js` (or a new `fen.js`), `tools/bake/page/catalogue.js` (**shared**), `tools/bake/bake.mjs`
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**, rebake from merged tree)
- `game-client/src/render/art/manifest.test.ts`

## Blocked By

None.

## Spec Reference

FS-T1V3G §C R20, R22, R23, R25, R28; stories 2, 14, 22.
