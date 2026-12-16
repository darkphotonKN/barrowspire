---
id: I-J08ZC-2
status: done
implements: FS-J08ZC
blocked_by: []
labels: [ready-for-agent]
title: "FS-J08ZC slice 2: bake the grey crag, the mountain mass and the low hill, groups wilds_north and wilds_hills (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §E R27–R29 (`wild_crag`, `wild_mountain`, `wild_hill`; groups `wilds_north`, `wilds_hills`)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Art never blocks: the Barrens' and the Road's kit entries draw their stand-ins (`rock` under
the Barrens' grey, a `bush`/`rock` cluster) until this lands. Baked once and accepted as baked, with
no owner look gate.

## What to Build

A new `models/wilds.js`, built in code from `BARROW` tokens through `palette.js` (ADR-0020,
ADR-0021), 2–3 variants each:

- `wild_crag`: a grey stone crag about 2–3 tiles across, frost-touched (ADR-0116: the north is
  cold).
- `wild_mountain`: a mountain mass about 6–8 tiles across and tall, snow on its upper faces, that
  joins its neighbours side by side into a wall (the Barrens' north-edge run).
- `wild_hill`: a low grassy hill about 4–6 tiles across and under a tile high, grassed in the
  outdoor ground family so the world's tint reads on it.

`wild_crag` and `wild_mountain` go on a new scene-scoped group `wilds_north`, and `wild_hill` on
`wilds_hills`, so no existing atlas reflows. Each has its `authored:` source. Name `wilds_north` for
the Greywold Barrens and `wilds_hills` for the Wayfarers' Road in `SCENE_ART.FieldScene`. Bake only
the new pieces, from the merged tree.

## Acceptance Criteria

- [ ] The three sheets are in the manifest under their groups with `authored:` sources. No existing
      sheet changes apart from atlas packing.
- [ ] `SCENE_ART.FieldScene.greywold_barrens` names `wilds_north`, and `wayfarers_road` names
      `wilds_hills`.
- [ ] A contact sheet of the three pieces exists for the end-of-run review, with two mountains side
      by side to show the join.
- [ ] Bake tool tests and the manifest test: no new failures.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/wilds.js` (new)
- `game-client/tools/bake/page/catalogue.js` (**shared** with I-J08ZC-1: a block of its own)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**: rebake from the merged tree)
- `game-client/src/render/art/sceneArt.ts` (**shared** with I-J08ZC-1: the Barrens' and Road's lines only)
- `game-client/src/render/art/manifest.test.ts` if it pins groups

## Blocked By

None.

## Spec Reference

FS-J08ZC §E R27–R29; R25 (Road and Barrens rows), R26; User Stories 10, 12, 27.
