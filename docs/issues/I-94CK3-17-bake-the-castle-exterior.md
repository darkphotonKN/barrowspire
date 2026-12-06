---
id: I-94CK3-17
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 17: bake Castle Varnhold's exterior pieces: curtain segments, round towers, the gatehouse and the keep's mass (game-client bake)"
---
Implements FS-94CK3 §E R24, §J R57, R59

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Never blocks
slice 5, which draws stand-ins until these land.

## What to Build

- In the Spire's masonry and stone (the tower kit's stone, `spire_facade`'s doorway idiom) at castle
  scale: crenellated curtain wall segments along x and along y (160 px long, two variants each), a
  round corner tower, the gatehouse (twin drum towers round a dark arch, portcullis raised, a lantern
  each side: the only amber), the keep's lower mass and inner roofs. No piece taller than the logical
  view's height above its base: the upper castle is cut off by the frame, never squat.
- A new on-demand group `castle_exterior`; occlusion fade works on each piece as FS-9PN7X's do.

## Acceptance Criteria

- [ ] The pieces exist in the manifest under `castle_exterior`; no shipped atlas changed.
- [ ] Bake tests for any new model pass; piece heights within the frame bound.
- [ ] A contact sheet for the owner.

## Files expected to touch

- `game-client/tools/bake/page/models/spire.js` / `tower.js` / `architecture.js` (or a new `castle.js` + test)
- `game-client/tools/bake/page/catalogue.js`, `game-client/public/art/` (generated), the manifest (**shared bake files**)

## Blocked By

None.

## Spec Reference

FS-94CK3 §E R24, §J R57, R59; D5; Acceptance Criteria (look) "castle exterior pieces".
