---
id: I-2A6D8-6
status: done
implements: FS-2A6D8
blocked_by: [I-2A6D8-4]
labels: [ready-for-agent]
title: "FS-2A6D8 slice 6: the stairs down as a baked prop beside the spiral stairs (game-client art)"
---
Implements FS-2A6D8 §H R43

**Lane: agent (AFK).** game-client art only. **Art never blocks:** nothing depends on this issue;
the placeholder from I-2A6D8-4 ships without it.

## What to Build

- A baked prop `stairs_down` built in code by the art pipeline (never sourced; ADR-0021), beside
  `stairs_spiral` in `tools/bake/page/catalogue.js` and the manifest (`src/render/art/manifest.ts`),
  with its pool light: a way down into the floor (treads descending into dark), readable at a glance
  as the opposite of the spiral up, in the run's palette (no new colour token, ADR-0013).
- The scene draws it at the stairs down's position, sorted by its footprint like the spiral, with
  its pool through the floor's light budget; it falls back to the `stairs_down` placeholder when the
  baked art is missing, as the stairs up do (`!this.art?.has(...)`).
- The visual call is delegated (the owner's standing art rule): decided here, judged after on the
  gallery card and a screenshot.

Expected files: `game-client/tools/bake/page/catalogue.js`, `src/render/art/manifest.ts` (+
`manifest.test.ts`), the baked output the pipeline writes, `src/scenes/BarrowspireScene.ts` (the
stairs-down drawing beside the spiral's ~5803), the dev gallery entry if the spiral has one.
**Hotspot: `BarrowspireScene.ts`** (one small region).

## Acceptance Criteria

- [ ] The manifest lists `stairs_down` with a light; its manifest test passes.
- [ ] The scene draws the baked prop when present and the placeholder when not.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` are green.

## Blocked By

I-2A6D8-4 (the stairs-down set and its placeholder fallback).

## Spec Reference

FS-2A6D8 §H R43.
