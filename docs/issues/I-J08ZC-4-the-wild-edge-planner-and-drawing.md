---
id: I-J08ZC-4
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-3]
labels: []
title: "FS-J08ZC slice 4: the wild-edge planner, the edge-kit registry and drawing the wild edge in the hub and every outdoor field (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §C R9–R21, §D R22–R23

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block.

## What to Build

- **The planner (R10–R16),** `render/world/wildEdge.ts`, pure (no Phaser). Its inputs are the
  world's size, the camera's reach box, an `EdgeKit`, the world's gates, keep-clear rects and the
  world seed. It returns standing pieces (sheet, stand-in, variant index, foot, side, band,
  `wildDusk` shade) and flat pieces. It picks every choice by `tileHash` over a lattice
  (never `Math.random`). It plants the thicket (`THICKET_DEPTH` 160) densely, then thins to a floor
  (0.04 per square tile at 960 px) out to the reach. It applies the south/east `FRONT_SETBACK` and
  overlap rule (R13) from frame sizes it is given, so tests can pass stand-in or baked sizes. It
  opens a corridor for every gate within `GATE_EDGE` (120) of an edge (R14), keeps every foot out
  of keep-clear rects (R15), and holds `WILD_CAP` (1 600 standing / 2 400 flat) by thinning the
  farthest first (R16). It lays kit **runs** along one side at a fixed pitch beyond the thicket,
  broken only by corridors (R22).
- **The kit shape and registry (R22–R23):** the `EdgeKit` type, and `render/world/edgeKits/index.ts`
  mapping `"hub"` and each outdoor `FieldId` to its kit. Seed one file per world (`hub.ts`,
  `meadows.ts`, `fen.ts`, `road.ts`, `sands.ts`, `barrens.ts`), each an **empty** kit, so slices
  5–10 each fill only their own file. A world with no entry, or an empty kit, gets the ground only.
  Leave no Ain Veshan entry: its FS adds it.
- **Flat pieces (R9):** painted into the ground chunks under the same darkening, in two kinds: a
  sheet stamped as a decal, or a patch of a ground overlay material (so the Fen's black pools are
  only a kit entry).
- **Drawing (R11, R17–R20),** in FieldScene and HubScene: plan once with the first state (FieldScene,
  beside `drawGround`; the hub from its own gate data and keep-clear rects, built in I-J08ZC-5), and
  stand each piece with `addProp`, tinted `wildDusk` and sorted by its foot. Put them in a
  `ChunkVisibility` over the world's ground `ChunkGrid`, updated as the camera moves. Add them to
  the scene's `outdoors` (R19). Never make them pickable, lit or occluders (R3). A missing sheet
  draws the stand-in, else skip and name it once (R20). Tear everything down with the scene.

## Acceptance Criteria

- [ ] Planner tests against a fixture kit: the same plan twice; every foot outside the map and
      inside the reach; thicket coverage (no 1.5-tile gap outside corridors); thinning to the floor;
      caps hold, farthest thinned first; gate corridors empty of standing feet, and a door opens
      none; keep-clear rects empty; a run laid unbroken but for a corridor.
- [ ] Occlusion property (R13) over a fixture: within `FRONT_SETBACK` on the south and east only
      `low` pieces; no frame overlaps a player's drawn box anywhere on those edges.
- [ ] A camera sweep over the chunk grid at the logical view never shows more than
      `WILD_SHOWN_MAX` (400) standing pieces for any world with the fixture kit.
- [ ] The registry has an entry for the hub and each of the five outdoor fields, each an empty kit
      in its own file. A world with no entry draws ground only. Interior worlds plan nothing.
- [ ] Missing sheet → stand-in; both missing → skipped, named once; nothing throws (scene harness
      or unit test on the draw helper).
- [ ] Wild pieces join `outdoors` and the chunk visibility, and never the occluders, lights or
      pointer targets.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/wildEdge.ts` + `wildEdge.test.ts` (new)
- `game-client/src/render/world/edgeKits/index.ts` (new) and the six seeded kit files (new, empty)
- `game-client/src/render/world/scene.ts` (flat pieces into the ground chunks) + test
- `game-client/src/render/world/index.ts` (barrel)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: plan, draw, chunk update)
- `game-client/src/scenes/HubScene.ts` (**hotspot**: plan, draw, chunk update)

## Blocked By

I-J08ZC-3 (`wildDusk`, and the ground running on, which this draws over).

## Spec Reference

FS-J08ZC §A R2–R3; §C R9–R21; §D R22–R23; User Stories 3, 4, 14, 15, 18–22, 25, 26, 29, 30.

## TDD Approach

- RED: determinism, then thicket coverage, on a 2 000 × 2 200 world with a two-piece fixture kit.
- GREEN: the lattice and hash; then corridors, setback, caps and runs, one test each.
