---
id: I-94CK3-5
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-4, I-JMQ16-8]
labels: []
title: "FS-94CK3 slice 5: the Barrens drawn: cold grey ash, broken roads, ruins and the castle's modular exterior placed from the wire, fading where it hides you (game-client)"
---
Implements FS-94CK3 §J (R49 Barrens name, R50–R53 outdoors), §E (R24–R26), §K R60 (client side)

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Draws from
stand-ins where slices 16 and 17 have not baked yet; nothing waits on art.

## What to Build

- **The look** (R50): a `FIELD_LOOKS` entry for `greywold_barrens`: the outdoor ground tinted
  grey-brown ash with sparse muted-green grass patches, a cold grey daylight ambient (still daylit:
  markers keep the field outline), `tree_dead`, `tree_dead_snag`, `rock` on groves and rocks, a grey
  ash mist drifting fast (the wind, visual only), a cold grey past the edge.
- **Name** (R49): "The Greywold Barrens" in the field display-name table I-JMQ16-8 lands.
- **Roads** (R51): broken paving along the golden's road polylines (the tower's `ground_flags` in
  patches with ash between), a dirt ring round the castle; the road table held to the golden.
- **Outdoor keep-outs by kind** (R52): `ruin` as crumbled wall, `watchtower`, `statue`, `cairn` as
  their props, groves as dead trees; stand-ins until slice 16's `barrens` group is baked.
- **The castle exterior** (R24–R26): pieces placed from the wire's rects by kind, no mirrored table:
  a curtain rect lined with curtain segments (x and y, 160 px) on its four sides, a tower rect takes
  a round tower, the gatehouse rect the gatehouse; the keep's lower mass and inner roofs fill the
  footprint; nothing drawn taller than the logical view's height above its base. The hiding pieces
  fade by FS-9PN7X's occlusion rule when the player stands behind. Stand-ins until slice 17.

## Acceptance Criteria

- [ ] `fieldLook("greywold_barrens")` returns the Barrens look; an unknown id still falls back.
- [ ] The road table matches the golden (vitest).
- [ ] Every castle footprint rect has pieces on its perimeter and none off it (vitest).
- [ ] A piece between camera and player fades; the player's marker and nameplate stay visible.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/fieldLook.ts` + test
- `game-client/src/render/world/fieldDressing.ts` + test (dressing by kind)
- a new `game-client/src/render/world/castleExterior.ts` + test, a new `barrensRoads.ts` + test
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: one writer at a time)
- the field display-name table (as I-JMQ16-8 lands it)

## Blocked By

- I-94CK3-4: the place and the golden.
- ~~I-JMQ16-7: walls arrive by nearness and are drawn as they arrive.~~ (dropped 2026-12-05: walls arrive whole once per arrival, FS-JMQ16 Amendment 2026-12-05, and the field scene already draws them once; nothing here waits on I-JMQ16-7)
- I-JMQ16-8: the field display-name table.

## Spec Reference

FS-94CK3 §J R49–R53, §E R24–R26, §K R60; D5, D16; User Stories 3–6; Acceptance Criteria (client)
"`fieldLook`", "road … tables match the golden", "castle footprint rect has pieces".

## TDD Approach

- RED: a curtain rect 1 400 × 1 000 yields segments covering its four sides and none inside. GREEN: the placement.
- RED: the road table equals the golden's polylines. GREEN: the table.
