---
id: I-W7RM2-2
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-1, I-JMQ16-8, I-X2F2H-12]
labels: []
title: "FS-W7RM2 slice 2: the Road drawn: lush green ground, dirt roads from the golden, the stream as running water, its place card (game-client, presentation-only)"
---
Implements FS-W7RM2 §F (R23–R26, R29, R30, R33); §B R7

**Lane: agent (AFK). Presentation-only: skips code-review.** The Road's look end to end over
slice 1's map. Bridges and fords draw as plain placeholders until slice 7's sheets land; camps are
slice 8.

## What to Build

1. **Tables** (R23): `FieldId` gains `wayfarers_road`; `FIELD_SIZE` 6400 x 4000, held to the golden
   by vitest; `FIELD_LOOKS.wayfarers_road`; `SCENE_ART.FieldScene.wayfarers_road: ["wildlife"]`
   (slice 5 appends `bandits`); `PLACE_CARDS.field.wayfarers_road`; the display-name table from
   I-JMQ16-8 gains "The Wayfarers' Road" (R33).
2. **`WAYFARERS_LOOK`** (R24): the Meadows' ground family tinted a richer, deeper green (less
   vellum lift), the Meadows' daylight, a deeper green-grey beyond, open-country `dressing` (oaks
   and pines in copses, bushes). Held by the existing field-marker readability test.
3. **Roads** (R25): `WAYFARERS_ROADS`, the golden's polylines as 160 px dirt rects, a mirror held to
   the golden by vitest, passed to `GroundLayer` `paths`, fading at the map edge.
4. **The stream** (R26, R30): `water` keep-outs take the Meadows' pond dressing, laid along each
   rect so a chain reads as one stream with continuous banks across joins; extend the pond
   dressing to runs if it only fits a single pool. At each golden crossing, a placeholder bridge or
   ford (slice 7's sheets replace it by name).
5. **Size rule** (R30): walls without a kind dress as copse / cluster / rock in this look.
6. **Signposts at the road ends** (§B R7, R6; §F R29): a signpost stands at each golden road end
   on the map edge (west, north, south). Where a gate stands there on the wire its label is
   FS-JMQ16 R33's, the destination's display name; a road end with no gate yet keeps a bare
   signpost and nothing happens there (Edge States, "A gate whose destination is not built yet").
   The display-name table gains "Gentle Meadows" for `gentle_meadows` if I-JMQ16-8 has not put it
   there; "The Ashmar Sands" is I-RSRDG-3's and "The Greywold Barrens" FS-94CK3's.

## Acceptance Criteria

- [ ] A `world_entered` for `wayfarers_road` draws the Road at 6400 x 4000 in `WAYFARERS_LOOK`, and its place card reads "The Wayfarers' Road" / "Many walked this road. Fewer walk it now."
- [ ] `FIELD_SIZE.wayfarers_road` and `WAYFARERS_ROADS` match the golden (vitest).
- [ ] Every golden road is laid as dirt; every `water` wall draws as stream; adjacent water rects share a continuous bank.
- [ ] A signpost stands at each edge road end; with a gate on the wire it reads the destination's name, without one it is bare.
- [ ] Two clients dress the same walls identically (seeded by position; FS-JMQ16 R35 is struck 2026-12-05, but position seeding stays this slice's choice).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

## Files expected

- `game-client/src/assets/types/client.ts` (`FieldId`)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: `FIELD_SIZE` only)
- `game-client/src/render/world/fieldLook.ts` + test (**hotspot**: `WAYFARERS_LOOK`)
- `game-client/src/render/world/fieldDressing.ts` + test (**hotspot**: water runs, crossings)
- `game-client/src/render/world/wayfarersRoad.ts` + test (new: the golden's typed mirror, `WAYFARERS_ROADS`)
- `game-client/src/render/art/sceneArt.ts` (**hotspot**: `SCENE_ART`)
- `game-client/src/ui/placeCard.ts`, the I-JMQ16-8 display-name table

## Blocked By

- I-W7RM2-1: the golden and the walls.
- ~~I-JMQ16-7: walls drawn as they arrive (`drawObstacles`).~~ (dropped 2026-12-05: walls arrive whole once per arrival, FS-JMQ16 Amendment 2026-12-05, and the field scene already draws them once; nothing here waits on I-JMQ16-7)
- I-JMQ16-8: the display-name table and field→field scene restart.
- I-X2F2H-12: the client's dressing-by-kind and the pond's water dressing.

## Spec Reference

FS-W7RM2 §F R23–R26, R29, R30, R33, §B R7; User Stories 3, 4, 5, 7, 25; Acceptance Criteria 17 (ground, roads, stream; camps are slice 8), 19 (place card, gate labels).

## TDD Approach

- RED: `fieldLook("wayfarers_road")` is `WAYFARERS_LOOK`; `WAYFARERS_ROADS` equals the golden's polylines.
- GREEN: the look, the mirror, the water-run dressing.
