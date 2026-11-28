---
id: I-4X983-1
status: open
implements: FS-4X983
blocked_by: []
labels: [ready-for-agent]
title: "FS-4X983 slice 1 (Phase A): spike: the cached mask recolour against a 20-player hub (game-client)"
---
Implements FS-4X983 §C (Requirements 14, 15, 17, 18)

**Phase A. Lane: agent (AFK). Run with `/spike`, not `/develop`: throwaway, nothing is kept.** No
server change. This is the FS's first issue by charter default D4.

## What to Build

A minimal experiment that answers one question: **does recolouring by a baked mask, once per
(sheet, appearance) into a cached texture, hold a hub of 20 players within budget, and how should
the copy be made?**

- Stand up 20 player figures in a throwaway Phaser 4 scene, each a different (body sheet, skin
  shade) and (head layer, skin shade, hair colour) key. Use today's class sheets as stand-in body
  pages and a crop of their heads as stand-in head layers; fake a mask (any region marking is fine:
  the cost is the copy, not the mask's accuracy).
- Measure, in headless Chrome on WebGL: the decoded memory the cached textures add (GPU texture
  bytes, and the JS heap if a canvas is used), and the time each recolour holds the main thread.
- Compare at least: (a) recolouring a whole atlas page copy; (b) recolouring only the masked
  frames' pixels into a smaller texture drawn as an overlay; (c) the shader approach (mask sampled
  per draw), for its per-frame cost with 20 figures on screen.
- Check R15: a recolour to the baked tone gives identical pixels; shading is kept on another tone.

Budget (FS-4X983 R17, a reading to confirm): the added memory no more than today's four resident
class groups decoded (about 165 MB), and no recolour holding the main thread past 50 ms.

## Acceptance Criteria

- [ ] `## Answer` below records the measured memory and time per mechanism for 20 distinct
      appearances, and which mechanism Phase A builds (I-4X983-4), with the exact Phaser 4 calls and
      any gotcha (texture ownership, freeing on scene shutdown, `roundPixels`, trim offsets).
- [ ] If the cached recolour breaks the budget, the answer names the shader approach as the build,
      per charter default D4; if the budget itself looks wrong, it is reported, not changed.
- [ ] The experiment is deleted; the working tree has no trace of it.
- [ ] Anything that reads as an architectural constraint is reported for an ADR, not decided here.

## Files expected to touch

None kept. Read: `game-client/src/render/art/phaser.ts`, `library.ts`, `character.ts`,
`public/art/manifest.json`.

## Hotspots

None (throwaway).

## Blocked By

None

## Spec Reference

FS-4X983 §C R14, R15, R17, R18; Decisions D4; User Stories 5, 27. Feeds I-4X983-4.

## Answer

_(written by the spike)_
