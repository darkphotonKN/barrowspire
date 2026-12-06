---
id: I-X2F2H-15
status: done
implements: FS-X2F2H
blocked_by: [I-X2F2H-12, "FS-6J5F3 §lore objects (a placed layout entry with a key and a prop look, read in range as a lore line)"]
labels: []
title: "FS-X2F2H slice 15: five lore objects in the Meadows: a toppled shrine, three boundary stones and a shepherd's grave (game-service + game-client)"
---
Implements FS-X2F2H §Change: A sprawling Meadows

**Lane: agent (AFK).** Content on FS-6J5F3's lore-object mechanism, plus their props. The props
are built in code in the bake tool; art never blocks (contact sheet to the owner after).

## What to Build

1. **Placement** (R79, R80): the five lore objects as FS-6J5F3 layout entries in the Meadows, with
   their keys: `meadows_toppled_shrine` (in slice 12's shrine-ruin stamp), `meadows_boundary_stone_west`,
   `_north`, `_east` (near those edges; the east one beside the track to the east gate),
   `meadows_shepherd_grave` (on a slight hill north of the pond). None within 200 px of a spawn
   point; each reachable.
2. **Lines** (R79, W9): each key's line and tone exactly as R79's table, in FS-6J5F3's one lore
   content table (wherever it keeps field lore; FS-310T5's `loreCopy.ts` pattern).
3. **Props** (R87): re-use or re-tint FS-6J5F3's / the town's props (gravestone, stele, statue)
   where one fits; build only what none does (the face-down harvest shrine with its cracked bowl;
   the grave mound with a crook laid across it). Into the Meadows' scene art.
4. **Contact sheet** of any new prop for the owner, after.

## Acceptance Criteria

- [ ] The Meadows' place holds the five lore objects with their keys, none within 200 px of a spawn point, all reachable from the west arrival (server test).
- [ ] Each key returns R79's line and tone (client test); reading one in range raises that lore line; out of range gives FS-310T5's `too_far` line.
- [ ] Each lore object draws its prop; new sheets in the manifest with an `authored:` source.
- [ ] `make test` and the client checks: no new failures.

## Files expected

- `game-server/game-service/internal/game/meadows_map.go`, `meadows_map_test.go` (**hotspot**)
- FS-6J5F3's field lore content table on the client (e.g. `game-client/src/ui/loreCopy.ts` or its own table) + test
- `game-client/tools/bake/page/models/props.js`, `catalogue.js`, `public/art/*` (**shared hotspot**: rebake from the merged tree)
- `game-client/src/render/art/sceneArt.ts` (only if a new group is needed)

## Blocked By

- I-X2F2H-12: the map plan and the shrine-ruin stamp.
- FS-6J5F3 §lore objects: the placeable lore object and its read path.

## Spec Reference

FS-X2F2H §Change: A sprawling Meadows: §L R79–R80, §O R87; M1, W9.

## TDD Approach

- RED: the Meadows' lore objects, keys, clearances.
- RED: the client lines table for the five keys.
- GREEN: placement, lines, props.
