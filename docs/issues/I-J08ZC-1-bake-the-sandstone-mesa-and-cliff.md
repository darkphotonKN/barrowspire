---
id: I-J08ZC-1
status: open
implements: FS-J08ZC
blocked_by: []
labels: [ready-for-agent]
title: "FS-J08ZC slice 1: bake the sandstone mesa and cliff, group wilds_sandstone (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §E R27–R29 (`wild_mesa`, `wild_cliff`; group `wilds_sandstone`)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Art never blocks: every kit entry naming these sheets draws its stand-in
(`desert_outcrop`) until this lands. Baked once and accepted as baked, with no owner look gate.

## What to Build

Two new sheets in code, in `models/desert.js`'s sandstone family (`sandstoneFace`), from `BARROW`
tokens through `palette.js` (ADR-0020, ADR-0021), 2–3 variants each:

- `wild_mesa`: a flat-topped, layered sandstone mesa about 3–4 tiles across, sun-bleached
  (ADR-0116).
- `wild_cliff`: a sandstone cliff face that joins its neighbours side by side into a run (Ain
  Veshan's ring, wired by its own FS).

Both go on a new scene-scoped group `wilds_sandstone`, so no existing atlas reflows. Each has its
`authored:` source. Name the group for the Ashmar Sands in `SCENE_ART.FieldScene` (Ain Veshan's FS
names it for that world). Bake only the new pieces, from the merged tree.

## Acceptance Criteria

- [ ] `wild_mesa` and `wild_cliff` are in the manifest under group `wilds_sandstone` with
      `authored:` sources. No existing sheet changes apart from atlas packing.
- [ ] `SCENE_ART.FieldScene.ashmar_sands` names `wilds_sandstone`.
- [ ] A contact sheet of both pieces exists for the end-of-run review.
- [ ] Bake tool tests and the manifest test: no new failures.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/desert.js` (new builders beside `sandstoneFace`)
- `game-client/tools/bake/page/catalogue.js` (**shared** with I-J08ZC-2: a block of its own)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**: rebake from the merged tree)
- `game-client/src/render/art/sceneArt.ts` (**shared** with I-J08ZC-2: the Sands' line only)
- `game-client/src/render/art/manifest.test.ts` if it pins groups

## Blocked By

None.

## Spec Reference

FS-J08ZC §E R27–R29; R25 (Sands and Ain Veshan rows); User Stories 11, 27, 28.
