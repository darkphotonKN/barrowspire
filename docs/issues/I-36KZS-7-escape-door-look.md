---
id: I-36KZS-7
status: done
implements: FS-36KZS
blocked_by: []
labels: [ready-for-agent]
title: "FS-36KZS slice 7: the escape door as an arched barrow doorway set into its chamber's back wall, locked and unlocked, baked from code (game-client art)"
---
Implements FS-36KZS §G (Requirements 38-40)

**Lane: agent (AFK).** Art, behind the renderer; never blocks the chain. The door's `locked` and
`open` states are already on the wire, so this slice needs no server change. Visual calls are the
developer's (the owner's standing art rule); a working look first, the final look picked with
`/variants` in parallel.

## What to Build

- A model authored in code for the bake (ADR-0020, ADR-0021): an arched barrow doorway sized for
  the chamber's fixed shape (FS-36KZS §B R10, 3 cells wide, the door on the back row's middle
  cell). Locked: a stone slab in the arch, dim runes, an iron bar. Unlocked: the slab sunk, runes
  lit, cold light spilling onto the chamber floor. Open: as today's `open` frame's role. Baked into
  the `escape_door_x` sheet's states (`tools/bake/page/catalogue.js`, a model under
  `tools/bake/page/models/`), replacing today's free-standing door; regenerate the manifest and
  sheets with the bake tool, never by hand.
- The scene (`updateEscapeDoors`, `BarrowspireScene.ts`): the door sits against its back wall:
  the facing is read from the region grid (the rock neighbour of the door's cell opposite the
  chamber's open side); a short unlock animation (bar drops, slab sinks, runes light) the first
  time this client sees the door already unlocked (the frame it first comes into view with
  `locked: false`, once per client per run), and also when `locked` turns false while the door is
  drawn (only possible in the room trial). R39: charter default, coordinator ruling 2026-12-05,
  since the unlock never happens on screen (the switch and the door are on different floors and
  the party moves together).
- `wayOut.ts` keeps reading the open frame.
- Dev gallery: a card showing locked, unlocked, open and the unlock animation.

Expected files: `game-client/tools/bake/page/catalogue.js`, a new model under
`tools/bake/page/models/`; the baked output under `public/art/` (manifest and sheet); 
`src/scenes/BarrowspireScene.ts` (`updateEscapeDoors`, `createEscapeDoorTextures` fallback), or a
new `src/render/world/escapeDoor.ts` it calls (+ test); `src/render/world/wayOut.ts` only if the
frame name changes; `src/dev/gallery/` (a card, registration, `families.ts` if tracked). Hotspot:
`BarrowspireScene.ts`.

## Acceptance Criteria

- [x] The door shows its locked look from `locked: true`, unlocked from `false`, and the open look when it opens; the way out still reads the open frame.
- [x] The door's facing follows the chamber's back wall on all four sides (a pure function over the region grid, tested).
- [x] The first frame the door comes into view unlocked plays the unlock animation, once per client per run; seen again, the unlocked look shows still.
- [x] A door first seen locked plays nothing; `locked` turning false while drawn plays the animation once.
- [x] Reduced motion swaps to the unlocked frame with no animation.
- [x] The gallery card shows every state.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-36KZS §G R38-R40; user stories 20, 21, 26, 28.

## TDD Approach

- RED: `escapeDoor.test.ts`: a door on the middle cell of a chamber's back row whose rock neighbour is north faces south; the same for the other three sides.
- GREEN: the facing, the states and animation, then the model and bake.
