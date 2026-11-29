---
id: I-8RBQY-5
status: done
implements: FS-8RBQY
blocked_by: [I-8RBQY-4]
labels: [blocked]
title: "FS-8RBQY change slice 5: the floor's walls take its tint"
---
Implements FS-8RBQY §Change: A colour per floor (P9, walls)

**Lane: AFK (game-client).** No server change. **Styling only: no `/code-review`, no tests
written or run** (Kranti's styling rule, whole change). Verification is the build plus looking.
**Hotspot:** `BarrowspireScene.ts` (serialize after I-8RBQY-4; see its hotspot list).
`floorLights.ts` is not touched.

## What to Build

A tower floor's stone is one colour: the wall pieces and posts of a dungeon floor
(`buildDungeonWalls` → `addWallPieces`), and the perimeter wall where one is drawn
(`addPerimeter`), are multiplied by the same floor tint the ground carries from I-8RBQY-4. The
builders take an optional tint (absent: drawn as baked, so the hub, the exterior theme and fields
are unchanged). Wall lights (sconces, slits) keep their colours. Nothing else is tinted: doors,
stairs, the escape door and the way out, chests, dressing, drop piles, characters, monsters,
markers and effects. A wall fading over the player keeps its tint (the fade is alpha). The wall
shadows painted into the ground already take the ground's tint.

## Acceptance Criteria

- [ ] On a tower floor the wall pieces, posts and (where drawn) perimeter carry the floor's tint;
      with no tint they draw exactly as before.
- [ ] Wall light colours, doors, stairs, containers, dressing and characters are untinted.
- [ ] `npx tsc --noEmit`, `npm run lint` and `npm run lint:fence` pass; `git diff -- game-server/`
      is empty.
- [ ] Looking: on floors 1, 3 and 6 the walls and ground read as one stone; a wall fading over the
      delver keeps its colour.

## Blocked By

I-8RBQY-4 (the floor's tint on `FloorLook`; both edit `BarrowspireScene.ts`)

## Spec Reference

FS-8RBQY §Change: A colour per floor: P9 (walls and perimeter), Edge States "wall fade", "no
manifest".

## Files expected

- `game-client/src/render/world/scene.ts` (`addWallPieces`, `addPerimeter` take an optional tint)
- `game-client/src/scenes/BarrowspireScene.ts` (`buildDungeonWalls` and the perimeter build pass
  the floor's tint)
