---
id: I-6J5F3-3
status: done
implements: FS-6J5F3
blocked_by: [I-6J5F3-2]
labels: []
title: "FS-6J5F3 slice 3: the town building placed in a field as a walk-in hut, and Old Mosswick's hut (game-service + game-client)"
---
Implements FS-6J5F3 §C (R19–R24), §D (R26, R28, R29), §E (R32)

**Lane: agent (AFK).**

## What to Build

Server: `FieldLayout` gains `Buildings` of the very type `hubBuildings` uses (rename allowed, e.g.
`townBuilding`); `InitialFieldMapObjects` walls each with the hub's own cut (`addHubBuilding`,
`outerWalls`, `streetDoorGap`, `partitionWalls`), one house id, recording its walls as occupied.
`hub_town_golden_test.go` passes without `-update`. Layout tests over every field place: a resident
inside a building is more than `NPCInteractRange` from each outer wall rect and reachable from its
door (R26); the door ground rect (gap width + 2 × `PlayerRadius`, 120 deep) is inside the map and
clear of obstacles, walls, other buildings and every gate's range (R28); a building overlaps no
obstacle or building, holds no spawn point or chest, and is 200 px from every gate and arrival (R29).
The Meadows gains a 240 × 240 hut at (140, 40), door south, round Old Mosswick.

Client: in the field scene, a house id carried by more than one wall is a building (`housesFrom`);
its walls are drawn through the one `BuildingView` in the town house look with its door gap and
baked roof, the roof lifting while the player is inside, the indoor blackout outside, and what
stands inside (the resident and his plate, players, monsters, lore objects, dressing) hidden while
the roof is on (FS-B0H2D R20). Building walls never get keep-out dressing, and the keep-out
dressing, tree stands, verges and scatter avoid each building's footprint (eave included) and door
ground. One hut kit (a cot, a stool, a pot, hanging herbs from existing baked props, the
developer's call) placed relative to the hut's rect as found from the walls (e.g.
`src/render/world/hutKit.ts`). Walking through the door changes no world.

## Files

- `game-server/game-service/internal/game/hub_map.go` **(hotspot: the building type and its cut
  become shared; the town's output must not change)**, `field_place.go`, `meadows_map.go`
  **(hotspot)**, the field layout rules test.
- `game-client/src/scenes/FieldScene.ts` **(hotspot; I-JMQ16-7 no longer reworks `drawObstacles`/`drawGround`, re-scoped 2026-12-05)**, `src/render/world/fieldDressing.ts`
  and `treeStands.ts` (the exclusion), new `src/render/world/hutKit.ts`,
  tests beside each (a scene test that a multi-wall house id becomes a building and a single-wall
  one stays a keep-out).

## Acceptance Criteria

- [ ] A field channel walls each layout building with the hub's own cut, one house id, walls occupied; the town golden is unchanged.
- [ ] Layout tests hold R26, R28 and R29 over every field place; the Meadows holds the hut round Old Mosswick.
- [ ] In the field a multi-wall house id draws as a town building; the roof lifts inside; outside goes dark; Mosswick and his plate hide under the roof from outside; no tree or rock stands on it or its door ground; its kit stands by its footprint.
- [ ] Talking to Mosswick works from inside; from outside the wall he is out of range.
- [ ] `make test` and `make check` green; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-6J5F3-2 (Old Mosswick stands where the hut goes; R26 is tested on him; same files).

## Spec Reference

FS-6J5F3 §C R19–R24, §D R26, R28–R29, §E R32; user stories 14–17, 19, 23, 26.

## TDD Approach

- RED: a field built from a layout with one south-door building sends five walls under one house id with a door gap a run door wide, identical to the hub's cut of the same rect.
- GREEN: the shared building type and cut in the field build; then the client's building split, the building view, the dressing exclusion and the kit.
