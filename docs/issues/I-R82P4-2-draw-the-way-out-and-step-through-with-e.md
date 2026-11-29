---
id: I-R82P4-2
status: done
implements: FS-R82P4
blocked_by: []
labels: [ready-for-agent]
title: "FS-R82P4 slice 2: the client draws the way out and E steps through it"
---
Implements FS-R82P4 §E (R18 the frame and tint, R19, R22-R24)

**Lane: AFK (game-client).** No server change: the wire is pinned in FS-R82P4 §D R17
(`way_out: {entity_id, position}`, absent until it opens), so this slice is built and tested
against fixtures and needs slice 1 only for a live run. **Hotspot:** `BarrowspireScene.ts`, shared
with other charter items; keep the logic in its own module.

## What to Build

`ClientGameState` gains an optional `way_out`. A new world module holds the way out's look (the
escape door's `open` frame from the `escape_door_x` art, `WAY_OUT_TINT`, pale) and a small set
that, given each state, adds, moves or removes the one way out, tested without a canvas the way
`respites.ts` is. The scene draws it at the broadcast position, stood and occluded as the escape
door is, and removes it when a state drops it (run end, world change). E in reach (60 px) sends
`interact` with its `entity_id`, and is **last** in E's order: after every door, switch, the escape
door, stairs, summoning piece, draught, respite, encounter, and every chest, sack and drop pile. No
on-screen prompt. Stepping through plays what the escaped state already plays; nothing new.

## Files expected

- `game-client/src/types/gameState.ts` (`WayOutState`; `way_out?: WayOutState` on `ClientGameState`)
  and `gameState.test.ts`
- `game-client/src/render/world/wayOut.ts` (new: the look constants and the drawn set; its
  `nearby(at)` for E) and `wayOut.test.ts`
- `game-client/src/scenes/BarrowspireScene.ts` (update from state, the E order, clear on a world
  change) and `BarrowspireScene.test.ts`
- Not expected: `floorLights.ts`, the minimap, `loreCopy.ts` (slice 3), any baked art or sheet

## Acceptance Criteria

- [ ] A state with `way_out` draws the escape door's open frame, tinted, at its position; one
      without draws none; a later state without it removes the sprite.
- [ ] E in reach of the way out alone sends `interact` with its `entity_id`; with a drop pile or
      chest also in reach, E reaches that instead; out of reach, E sends nothing for it.
- [ ] The look (frame, tint) lives in `wayOut.ts`; the scene reads it from there.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None (the wire is pinned in the FS; slice 1 is needed only to see it in a live run)

## Spec Reference

FS-R82P4 §E R18 (frame, tint, own module), R19, R22, R23, R24; user stories 2, 4, 5, 13, 20, 22;
Edge States: a client from before this FS, a server from before it.

## TDD Approach

- RED: the set given a state with `way_out` holds one at its position; given a later state without
  it, none; `nearby` is the entity id within 60 px and null beyond.
- GREEN: the module, then the scene's update and the E order.
