---
id: I-94CK3-18
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 18: bake the castle dressing and the grand stairs up and down (game-client bake)"
---
Implements FS-94CK3 §J R55, R56, R59

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Never blocks slice
11, which draws stand-ins until these land.

## What to Build

- **Castle dressing** (R55), group `castle`, sized to the server's rects where they collide: long table
  (x and y, 240 × 60), high table, bench, throne (80 × 60 on a drawn dais), chapel altar, bookcase (x
  and y, 200 × 40), reading table, armour stand, weapon rack (x and y), wall banner (Varnhold's
  tower on oxblood, x and y), portrait, lectern, bed, cradle, map table, wall plaque, keep window (a
  cold grey light).
- **Grand stairs** (R56): `stairs_grand_up` (a broad flight of worn treads rising north into shadow
  between balustrades, a sconce at the foot) and `stairs_grand_down` (a broad stairwell falling into
  dark, balustrade on three sides), each 160 × 120.

## Acceptance Criteria

- [ ] The pieces exist in the manifest under `castle`; no shipped atlas changed.
- [ ] Footprints match the server's rect sizes (bake test).
- [ ] A contact sheet for the owner.

## Files expected to touch

- `game-client/tools/bake/page/models/interior.js` / `hall.js` / `props.js` (or a new `castleDressing.js` + test)
- `game-client/tools/bake/page/catalogue.js`, `game-client/public/art/` (generated), the manifest (**shared bake files**)

## Blocked By

None.

## Spec Reference

FS-94CK3 §J R55–R56, R59; Acceptance Criteria (look) "the castle dressing, the grand stairs".
