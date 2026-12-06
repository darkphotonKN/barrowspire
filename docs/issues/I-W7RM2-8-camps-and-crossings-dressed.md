---
id: I-W7RM2-8
status: done
implements: FS-W7RM2
blocked_by: [I-W7RM2-2, I-W7RM2-7]
labels: []
title: "FS-W7RM2 slice 8: camps dressed by their keep-out kinds, the fire lighting its pool, and bridges and fords at the golden crossings (game-client, presentation-only)"
---
Implements FS-W7RM2 §F (R28, R30: the `camp_fire` and `tent` kinds and the crossings)

**Lane: agent (AFK). Presentation-only: skips code-review.** Replaces slice 2's crossing
placeholders with slice 7's sheets and dresses the camps slice 6 lays on the wire. Testable on
fixture walls before slice 6 lands; seen live once it has.

## What to Build

1. **Camp kinds** (R28, R30): a `camp_fire` keep-out draws as the campfire, a `tent` keep-out as a
   tent, its variant (canvas | hide) from its position. Round each fire, 1–3 crates (the town's)
   and a bedroll, placed from the fire's position and the field's seed alone, so
   every camp differs and every client draws a camp the same (FS-JMQ16 R35 and wall nearness are
   struck 2026-12-05: walls arrive whole once per arrival; position seeding stays this slice's choice).
2. **The fire's light** (R28): each campfire is a light source on the field light-map, its flame the
   existing torch flame, pooling softly against the Road's daylight.
3. **Crossings** (R30): at each golden crossing the client lays a plank bridge or a ford's
   stepping stones (by the crossing's `bridge` | `ford`) across the stream's gap, replacing slice
   2's placeholder. The ruined bridge is a lore object (slice 9), not a crossing dressing.
4. Unknown kinds keep the size rule in `WAYFARERS_LOOK` (unchanged from slice 2).

## Acceptance Criteria

- [x] A `camp_fire` wall draws the campfire with its light; a `tent` wall a tent whose variant is fixed by its position (vitest).
- [x] A camp's crates and bedroll are the same on two clients and on a second arrival of its walls (vitest, seeded).
- [x] Every golden crossing draws its bridge or ford.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

## Files expected

- `game-client/src/render/world/fieldDressing.ts` + test (**hotspot**: the two kinds, camp extras, crossings)
- `game-client/src/render/world/fieldLook.ts` (**hotspot**: only if `WAYFARERS_LOOK` names the camp pieces)
- the field light-map (`floorLights.ts` or wherever field lights are laid) + test
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: only if the light source needs wiring)

## Blocked By

- I-W7RM2-2: the Road's look, the golden mirror and the placeholder crossings.
- I-W7RM2-7: the tent, campfire, bedroll, bridge and ford sheets.

## Spec Reference

FS-W7RM2 §F R28, R30; User Stories 10, 25; Acceptance Criteria 17 (walls dressed by kind, camps dressed, the fire lighting its pool); Edge States "Nearness culling".

## TDD Approach

- RED: `dressWall({ dressing: "tent", ... })` returns a tent whose variant is stable for its rect; the camp extras for a fire rect are deterministic.
- GREEN: the kind table entries, the seeded extras, the light.
