---
id: I-R1SG7-3
status: open
implements: FS-R1SG7
blocked_by: []
labels: [ready-for-agent]
title: "FS-R1SG7 slice 3: bake the desert robe build (sand, indigo, ochre) and Tamsa the Keeper of the Spring (game-client bake tool)"
---
Implements FS-R1SG7 §J R43, §G R30

**Lane: agent (AFK). `/code-review` on.** Art never blocks: until these land the town's residents
are the default villager (`folkLook`'s fallback). Baked once and accepted as baked.

## What to Build

On **appended folk pages** (`lib/pack.mjs` `appendPage`), so folk-0 keeps its bytes:

- **`folk_resident_robe`**: a third resident build for `resident(build, palettes)` in
  `characters/folk.js`, on the folk rig: an ankle-length robe, a head wrap with a tail over the
  shoulder, a sash, sandals. Three new palettes appended to `FOLK_PALETTES` (`fabrics.js`), so the
  existing palettes keep their seeds: **`sand`**, **`indigo`**, **`ochre`**. Clips idle and walk
  (`FOLK_ANIMATIONS`); `sand` is the plain clips, the others `idle_<palette>` / `walk_<palette>`.
  The appearances `sand_robe`, `indigo_robe`, `ochre_robe` then resolve through `folkLook` unchanged.
- **`folk_spring_keeper`** (Tamsa, appearance `spring_keeper`): the robe build re-dressed, an undyed
  pale linen robe, a long head-veil, a cord at the waist in a water tint, a shallow copper bowl held
  in both hands. Bespoke: add `spring_keeper: "folk_spring_keeper"` to `BESPOKE_FOLK_SHEETS`
  (`src/render/art/hubFolk.ts`) with its `hubFolk.test.ts` case, as I-RSRDG-16 did for Ishra.

## Acceptance Criteria

- [ ] `folk_resident_robe` (palettes sand, indigo, ochre) and `folk_spring_keeper` are in the manifest
      on appended folk pages with `authored:` sources; folk-0's bytes are unchanged; existing palettes' frames unchanged.
- [ ] `folkLook` gives `folk_resident_robe` / `indigo` for `indigo_robe`, and `folk_spring_keeper` for
      `spring_keeper` once baked, the default villager before (hubFolk tests).
- [ ] A contact sheet of the three robe palettes and Tamsa beside the knight for scale, 8 directions,
      idle and walk; path reported.
- [ ] Bake tool tests, manifest test, `npm test`, lint, fence, tsc: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/characters/folk.js`, `characters/fabrics.js`
- `game-client/tools/bake/page/catalogue.js` (**shared**: a block of its own)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**: rebake from the merged tree)
- `game-client/src/render/art/hubFolk.ts` + `hubFolk.test.ts`

## Blocked By

None.

## Spec Reference

FS-R1SG7 §J R43, §G R30, §D R17 (appearances); User Stories 9, 25, 26, 34.

## TDD Approach

- RED: the `hubFolk.test.ts` cases for `indigo_robe` and `spring_keeper`.
- GREEN: the BESPOKE entry, then the bake.
