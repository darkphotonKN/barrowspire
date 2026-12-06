---
id: I-RSRDG-14
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-1]
labels: []
title: "FS-RSRDG slice 14: bake the desert creatures: the sun-dried husk, the dust ghost and the jackal, re-toned from bodies we have (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §F R41, R44 (group `sands`)

**Lane: agent (AFK). Presentation-only:** skips code-review. Fills the sheet names I-RSRDG-1 pointed
`MONSTER_LOOKS` at (`creature_sun_husk_base`, `creature_jackal_base`, `creature_dust_ghost_base`).

## What to Build

- **Husk:** the zombie (`forlorn.js`) re-toned through `variantTones.js`: sun-dried leather skin, a
  sand-bleached shroud, no moss; same rig and clips.
- **Dust ghost:** the ghost re-toned sand-pale with a dust-brown wisp, its translucence kept.
- **Jackal:** the archer's wolf (`hound.js`, quadruped rig) re-proportioned leaner, longer ears, a
  thin tail, toned sand and tawny, hostile ember eyes. If the Meadows' hostile wolf (I-X2F2H-14)
  has been baked first, re-tone that wolf instead.
- 8 directions, the source bodies' clips; group `sands`; `authored:` sources.

## Acceptance Criteria

- [ ] Three sheets in the manifest under `sands` with sources, 8 directions and clips; no existing
      sheet changes apart from atlas packing.
- [ ] Each re-tone passes the variant-tone test's rule against its source (`variantTones.test.mjs`).
- [ ] A contact sheet exists for the owner.
- [ ] Bake tool tests and `npm test`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/characters/variantTones.js` + test, `forlorn.js`, `hound.js` (a leaner option only), `cast.js` (**shared**)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**)
- `game-client/src/render/art/sceneArt.ts` (the `sands` group for the Sands)

## Blocked By

- I-RSRDG-1: the client rows that name these sheets.

## Spec Reference

FS-RSRDG §F R41, R44; User Stories 10, 31; Acceptance Criteria (art) manifest, re-tone and
contact-sheet bullets for the desert creatures.
