# ADR-0107 — A layered player figure draws unrounded and is nudged onto the backing pixel as one

Status: accepted
Date: 2026-11-29
Scope: `game-client` only: `src/render/viewport/layered.ts` (`drawAsOne`, `backingNudge`,
`LAYER_ROUND_MODE`) and every place that draws a layered player figure (body sheet + head layer)
or a silhouette copy of one. Not whole-figure sprites, which keep `ROUND_MODE`.
Amends: [ADR-0057](0057-the-client-runs-phaser-4-pixel-rounding-by-vertex-round-mode-masks-by-the-mask-filter.md)
Pixel rounding ("Every game object renders with `vertexRoundMode = "fullAuto"`"): the two layers
of a shown layered figure render with `off` instead, under the opt-out its Consequences allow.
Realizes part of: [ADR-0105](0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md)
Decisions 1 and 4 (two layers, one figure) · [FS-4X983](../specs/4X983-layered-player-figures.md)
R19, R20, built in I-4X983-3

## Context

Recorded without adversarial review. The FS-4X983 charter run made this call under review, with
no challenge-me pass.

ADR-0105 makes a player figure two baked layers: a body sheet and a head layer, cut against each
other by mutual holdouts so they meet on a seam. Both share one frame box, but each frame is
trimmed to its own pixels, so the body's quad and the head's quad have different offsets inside
that box.

ADR-0057 rounds every game object with `vertexRoundMode = "fullAuto"`, and Phaser 4 rounds each
quad's corners on their own. Where a trim offset is a whole number of backing px (zoom 1, 1.5 and
2) both quads round to the same mapping and register exactly. The world camera runs at render
scale × 1.2 (ADR-0103's `WORLD_ZOOM`), so fractional zooms such as 1.37 are common, and there the
body and head round independently and land up to 0.98 backing px apart. A fringe opens or doubles
along the seam the holdouts cut. The I-4X983-1 spike found it; I-4X983-3's acceptance criteria
hold the seam at 1.37 and 1.5.

ADR-0057's goals still have to hold for these figures: no shimmer on a still frame (FS-ZAJMH R4),
and parity at render scales 1, 1.5 and 2. Its Consequences already name the way out for an
object that rounding hurts: "`off`, set in `src/render/viewport` with a reason".

Alternatives considered:

- **Keep `fullAuto` on both layers.** Rejected: the seam is the defect being fixed.
- **`off` with no nudge.** Rejected: the figure would sit on sub-px positions and shimmer as it or
  the camera moves, against FS-ZAJMH R4.

## Decision

1. **A shown layered figure's two layers render with `vertexRoundMode = "off"`**
   (`LAYER_ROUND_MODE`), under one shared transform: same position, origin and scale.
2. **The figure as a whole is put on the backing px instead.** On the scene's `prerender` event
   both layers move by the same sub-px nudge (`backingNudge`, never more than half a backing px
   either way) that puts the top-left of the shared frame box on a backing px of the main camera.
   On the scene's `render` event the nudge is undone, so game logic never sees it.
3. **Where rounding each corner was already exact (zoom 1, 1.5, 2), the corners land where
   rounding put them;** elsewhere the two layers keep one mapping and meet without a seam.
4. **While the head layer is hidden** (a look with no layered bake, drawn as a whole figure), the
   body goes back to `ROUND_MODE` and is not nudged.
5. **The opt-out lives only in `src/render/viewport/layered.ts`.** Call sites wire a figure with
   `drawAsOne(scene, body, head)` and never set `vertexRoundMode` themselves.
6. **A silhouette copy of a layered figure gets the same one-pair treatment,** its two layers
   nudged together under one shared mask (`maskInView`), not one mask per layer.
7. **Whole-figure sprites keep `ROUND_MODE`.** Hub residents, NPCs, monsters and every other game
   object are unchanged.

## Consequences

- **A second rounding mechanism.** Besides `fullAuto`, the client now has a per-frame position
  change made between Phaser's `prerender` and `render` events. Code-review should see any new
  user of `LAYER_ROUND_MODE` or a hand-made prerender nudge as a change to this ADR.
- **It rests on assumptions a Phaser upgrade must re-check,** alongside ADR-0057's two mask
  workarounds:
  - the camera scroll sits on the 1/zoom grid at prerender (`keepOnPixelGrid`, ADR-0056);
  - the figure is not flipped;
  - its parent containers are unscaled and unturned (`backingNudge` reads only their offsets);
  - Phaser keeps the `prerender` → `cameras.render` → `render` order, so the nudge is in place
    for the draw and gone after it.
  If any one fails, the nudge lands the frame box off the backing px and the figure shimmers or
  the seam returns.
- **The seam holds at every zoom,** not only the whole and half steps, so the world's 1.2 factor
  and render scales such as 1.37 need no special case.
- **The nudge moves the figure up to half a backing px** from where `fullAuto` would have drawn
  it at fractional zooms. It is the same size of shift rounding already makes, applied to the
  whole figure instead of to each corner.
- **Each layered figure adds a `prerender` and a `render` listener** to its scene, removed when
  its body is destroyed.
