---
id: I-4X983-4
status: done
implements: FS-4X983
blocked_by: [I-4X983-1, I-4X983-3, I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 4 (Phase A): skin and hair recoloured by mask, cached per sheet and appearance, freed with the scene (game-client)"
---
Implements FS-4X983 §C (Requirements 14-18)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Build the
mechanism I-4X983-1's `## Answer` chose: the cached recolour (charter default D4), or the shader
fallback if the spike found the cache over budget. R15's output is the same either way.

**Build the shader recolour** (2026-11-29): the spike I-4X983-1 found the cached recolour does not fit (335-642 MB for 20 appearances); per its findings, a custom BatchHandler via `sprite.customRenderNodes` (not a Filter), single-channel R8-format masks uploaded through raw `texImage2D` with `UNPACK_ALIGNMENT` 1 and the same flipY, the tones as per-vertex attributes (the tint attribute is already taken), and the shader warmed at boot.

## What to Build

1. **The recolour (R14, R15), in the shader.** A body sheet draws with its skin shade; a head
   layer with its skin shade and hair colour, passed as per-vertex attributes. Each region of the
   R8 mask (sampled `NEAREST` at the colour UV) maps the baked tone to the target, keeping
   shading; brows take the hair colour darkened (FS-67QQY's rule). No recoloured copy of any page.
   *(Corrected 2026-11-29: the spike's answer, I-4X983-1; this replaces "one cached texture per
   key".)*
2. **Targets from the one table (R16).** Read the per-race shades and colours from the table
   I-4X983-5 created (tokens only, ADR-0013).
3. **Lifetime (R18).** A mask texture loads and frees with its colour page, in the same group;
   none outlives it. `UIScene`'s busts draw the recoloured composite into their own textures,
   freed with the bust.
4. **Wired through the compositor.** The resolution keys from I-4X983-3 give each layer its
   tones; the stand-in head (I-4X983-10) is recoloured too.

## Acceptance Criteria

- [ ] Recolouring to a layer's baked tones gives identical pixels (test).
- [ ] Recolouring to another race's shade changes only mask pixels, keeps their relative shading,
      and leaves gear, tusks, eyes and mouth unchanged (test).
- [ ] Two figures with different appearances on one layer share its colour page and mask (no copy);
      a mask is freed with its colour page, and none survives into the next scene (tests on a fake
      texture manager).
- [ ] A browser check in the hub with 20 distinct appearances records the masks' GPU memory
      (about 106 MB expected) and the frame time the shader adds (about +0.3 ms expected).
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/src/render/art/` (a recolour module, `character.ts`, `library.ts`, `phaser.ts`, `evict.ts`, + tests)
- `game-client/src/ui/bustPortrait.ts`
- the per-race table from I-4X983-5 (read only)

## Hotspots

`character.ts`, `library.ts`, `phaser.ts`, `evict.ts` (shared art lifecycle code).

## Blocked By

- I-4X983-1: which mechanism to build.
- I-4X983-3: the compositor and resolution keys.
- I-4X983-5: the per-race tables and the first non-human tones to recolour to.

## Spec Reference

FS-4X983 §C R14-R18; Decisions D4; User Stories 3, 5, 7, 27.

## TDD Approach

- RED: identity at the baked tone; mask-only change at another tone.
- RED: cache sharing and scene-shutdown freeing.
- GREEN: the recolour, the cache, wiring.
