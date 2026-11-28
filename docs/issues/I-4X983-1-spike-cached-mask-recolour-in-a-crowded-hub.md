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

_(recorded 2026-11-29 from the spike's report; the experiment is deleted, nothing kept)_

**The cached recolour does not fit. I-4X983-4 builds the shader** (charter default D4's fallback;
FS-4X983 D4, R14 and R17 corrected to say so).

| Mechanism, 20 distinct appearances | Added memory | Main-thread time | Verdict |
|---|---|---|---|
| (a) cached, whole atlas page per key | 642 MB | CPU recolour 21 to 69 ms each | over the 165 MB budget |
| (b) cached, masked frames only | 335 MB | as (a) | over the 165 MB budget |
| (c) shader, the mask sampled in the draw | about 106 MB of masks on the GPU (per layer, not per appearance; today's base pages are 101.8 MB decoded) | about +0.3 ms per frame on Metal, 20 figures on screen | **the build** |

How to build it (for I-4X983-4):

- **A custom batch handler** set on each layer's sprite through `sprite.customRenderNodes`. **Not
  a Filter:** a Filter per figure cost about 7× the frame time.
- **Masks are single-channel R8 textures**, 1 byte per pixel, uploaded by a raw `texImage2D` with
  `UNPACK_ALIGNMENT` 1 and the **same `flipY` as the colour page**. A mask page is laid out frame
  for frame like its colour page (same page size and frame rects), so the shader samples the mask
  at the colour UV in the same draw. Sampled `NEAREST`, with fixed region values (skin, hair,
  brows; 0 untouched). Told to the I-4X983-2 child mid-run.
- **The target tones are per-vertex attributes** of their own: the tint attribute is already in
  use (other players draw tinted `vellumDark`). Warm the shader at boot so the first figure costs
  no compile hitch.
- **Base tones bake at the light end** of each race's shades: the ratio recolour clips highlights
  when it recolours a tone upward (I-4X983-5, FS-4X983 R10).
- R15 holds: a recolour to the baked tone gives identical pixels; another tone keeps the shading.

Gotchas and follow-ups:

- The seam along the mutual holdouts at fractional render scales (1.37 and 1.5): I-4X983-3 must
  test it (added to its criteria).
- Re-measure the masks once real sheets bake (I-4X983-2, -5).
- ADR-0057 (masks through `maskInView`) does not apply: these are recolour masks sampled by a
  shader, not display masks.
- The budget itself was not changed.
