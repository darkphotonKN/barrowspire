---
id: I-J08ZC-3
status: done
implements: FS-J08ZC
blocked_by: []
labels: [ready-for-agent]
title: "FS-J08ZC slice 3: the ground runs on past every outdoor world's edge, darkening; tint and outdoor fade retired; roads run on (game-client, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §B R5–R8 (and §A R1, R4)

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block.

## What to Build

- **`wildDusk(d)`** in `render/world/ground.ts`: the shade for a point `d` world px outside the map
  (the largest of its four outward distances). It eases by smoothstep from 0 at the edge to
  `WILD_DUSK.most` (0.35) at `WILD_DUSK.over` (800), then holds flat. Both are named constants, the
  one place they are tuned (R6). I-J08ZC-4's pieces and I-J08ZC-5's hub trees use it too.
- **The ground runs on (R5):** in an outdoor world (`!isInteriorField`, and the hub) the ground
  layer paints the world's own ground over the whole camera reach. Its `margin` is the scene's
  camera margin, never less: the hub's is raised from `GROUND_MARGIN`. Past the edge it is shaded
  by `wildDusk`, by any method that holds on every renderer (bands as `planEdgeFade` does, or a
  multiply pass per chunk).
- **Retire the tint and the outdoor fade (R7):** remove `FieldLook.beyond`, its five outdoor values
  and the `INTERIOR_WORLD_LOOK` entry, and their comments. The camera background is
  `BARROW_HEX.pitch` in FieldScene, as it already is in HubScene. Outdoor worlds stop passing
  `fadeEdge: true`. Interior worlds keep it, and `planEdgeFade` stays for them unchanged.
- **Roads run on (R8):** every road or trail reaching an outdoor world's edge (`gateRoads` /
  `planRoadHome`, golden roads ending on the edge, the Barrens' roads) runs on past it in its own
  direction and material, fading into the wild ground over `ROAD_RUN_ON` (320). The hub's
  `HUB_APRONS` fade into the continued ground, not into pitch. The Sands lays none.

## Acceptance Criteria

- [ ] `wildDusk(0) === 0`, it rises monotonically, `wildDusk(d) === WILD_DUSK.most` for
      `d ≥ WILD_DUSK.over`, and it never exceeds 0.35 (test).
- [ ] For each outdoor world, the ground plan covers `projectedBounds(w, h, cameraMargin)`. For each
      interior world, it is exactly as before (existing tests unchanged).
- [ ] `FieldLook` has no `beyond`. FieldScene's camera background is `BARROW_HEX.pitch` in every
      world.
- [ ] A road reaching an edge runs on and fades over `ROAD_RUN_ON`. The Sands lays none. The hub's
      aprons remain (tests on the path planners).
- [ ] Nothing about the minimap changes.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/ground.ts` + test (`wildDusk`, `WILD_DUSK`, `ROAD_RUN_ON`)
- `game-client/src/render/world/scene.ts` + test (ground margin, the darkening past the edge)
- `game-client/src/render/world/fieldLook.ts` + test (drop `beyond`)
- `game-client/src/scenes/fieldGates.ts` + test, `src/render/world/wayfarersRoad.ts` /
  `barrensRoads.ts` + tests (roads run on)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: background and `drawGround` options only)
- `game-client/src/scenes/HubScene.ts` (**hotspot**: the ground's margin only)

## Blocked By

None.

## Spec Reference

FS-J08ZC §A R1, R4; §B R5–R8; Supersession rows for FS-KSD6K R14–R16 and the zones' tint clauses;
User Stories 1, 5, 6, 15, 23, 24.

## TDD Approach

- RED: `wildDusk` at 0, at `over` and past it; a field's ground plan reaching the camera margin.
- GREEN: the function and the outdoor ground options; then drop `beyond` and the outdoor fade.
