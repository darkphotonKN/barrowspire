---
id: I-4X983-4
status: open
implements: FS-4X983
blocked_by: [I-4X983-1, I-4X983-3, I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 4 (Phase A): skin and hair recoloured by mask, cached per sheet and appearance, freed with the scene (game-client)"
---
Implements FS-4X983 §C (Requirements 14-18)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Build the
mechanism I-4X983-1's `## Answer` chose: the cached recolour (charter default D4), or the shader
fallback if the spike found the cache over budget. R15's output is the same either way.

## What to Build

1. **The recolour (R14, R15).** Body sheets keyed by (body sheet, skin shade); head layers by
   (head layer, skin shade, hair colour). Each region of the mask maps the baked tone to the target,
   keeping shading; brows take the hair colour darkened (FS-67QQY's rule). One cached texture per
   key, shared by every figure in the scene with that key; nothing per frame.
2. **Targets from the one table (R16).** Read the per-race shades and colours from the table
   I-4X983-5 created (tokens only, ADR-0013).
3. **Lifetime (R18).** The scene that made a texture owns it and frees it, frames and animations
   first, at shutdown. `UIScene`'s busts recolour into their own textures, freed with the bust.
4. **Wired through the compositor.** The resolution keys from I-4X983-3 pick the cached texture;
   the stand-in head (I-4X983-10) is recoloured too.

## Acceptance Criteria

- [ ] Recolouring to a layer's baked tones gives identical pixels (test).
- [ ] Recolouring to another race's shade changes only mask pixels, keeps their relative shading,
      and leaves gear, tusks, eyes and mouth unchanged (test).
- [ ] Two figures with one key share one texture; a scene's shutdown frees all of its textures, and
      none survives into the next scene (tests on a fake texture manager).
- [ ] A browser check in the hub with 20 distinct appearances records memory and the longest
      recolour, within R17's budget or with the shader fallback in place.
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
