---
id: I-R1SG7-1
status: open
implements: FS-R1SG7
blocked_by: []
labels: [ready-for-agent]
title: "FS-R1SG7 slice 1: bake the fountain, the shrine, the dry shaft and the dovecote, group veshan (game-client bake tool)"
---
Implements FS-R1SG7 §J R41

**Lane: agent (AFK). `/code-review` on** (FS-R1SG7 header). Art never blocks: every `fountain`,
`shrine`, `shaft` and `dovecote` keep-out draws its stand-in (§G R26) until this lands. Baked once
and accepted as baked; the contact sheet goes to the end-of-run review, never a gate.

## What to Build

Four props in code in a new `tools/bake/page/models/veshan.js`, from `BARROW` tokens through
`palette.js` (ADR-0020, ADR-0021), in the desert kit's sandstone family (`models/desert.js`), on a
new scene-scoped group **`veshan`** so no existing atlas page changes its bytes:

- `veshan_fountain`: a three-tiered round stone basin about 5 tiles across at its foot, lip worn
  smooth; water spilling tier to tier and brimming in the foot basin. Animation **`flow`**: a looped
  run of about 8 frames. No light, glow or sparkle.
- `veshan_shrine`: a small domed sandstone niche, Veshani veiled inside, an offering bowl of petals
  and lamp stubs before her.
- `veshan_shaft`: a mud-brick ring round a dark hole, a rope windlass, a heap of pale dry spoil.
- `veshan_dovecote`: a tall whitewashed mud-brick tower pierced with nesting holes, clean.

Each sheet's footprint matches its keep-out (§C R10: fountain 200 × 200, shrine 120 × 70, shaft
80 × 80, dovecote 60 × 60), so what blocks is what is drawn. Until the town's `SCENE_ART` line exists
(I-R1SG7-6), list `veshan` in `AWAITING_WORLD_ART`; if that line already exists when this lands, name
`veshan` in it instead. Bake only the new pieces, from the merged tree.

## Acceptance Criteria

- [ ] The four sheets are in the manifest under group `veshan` with `authored:` sources;
      `veshan_fountain` has a looping `flow` animation. No existing atlas page changes its bytes.
- [ ] `veshan` is in `AWAITING_WORLD_ART` or the town's `SCENE_ART` line; the scene-art coverage test passes.
- [ ] A contact sheet of the four (the fountain's `flow` frames laid out) exists; its path is reported.
- [ ] Bake tool tests and the manifest test: no new failures.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/veshan.js` (new)
- `game-client/tools/bake/page/catalogue.js` (**shared** with every bake slice: a block of its own)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**: rebake from the merged tree)
- `game-client/src/render/art/sceneArt.ts` (**shared**: `AWAITING_WORLD_ART` or the town's line)

## Blocked By

None.

## Spec Reference

FS-R1SG7 §J R41, §G R26 (the kinds these draw for and their stand-ins), §C R10 (footprints); User Stories 7, 10, 16, 17, 34.

## TDD Approach

- RED: a manifest test expecting the four `veshan` sheets and `flow` on the fountain.
- GREEN: the builders, the catalogue block, the bake.
