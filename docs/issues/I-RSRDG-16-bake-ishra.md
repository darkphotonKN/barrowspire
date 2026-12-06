---
id: I-RSRDG-16
status: done
implements: FS-RSRDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-RSRDG slice 16: Ishra the lantern-bearer's look, a bespoke folk sheet built in code (game-client art, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §G R45 (her look)

**Lane: agent (AFK). Presentation-only:** skips code-review. Until it lands, Ishra (placed by
I-RSRDG-2 with appearance `lantern_bearer`) draws as the default villager.

## What to Build

A bespoke folk sheet `folk_lantern_bearer` on the folk rig (`folk.js`, as I-6J5F3-4 builds Old
Mosswick's): a woman in a long sand-coloured robe and a dark head wrap, a hand lantern lit at her
side (the flame baked; she casts no light), idle clip, 8 directions, `authored:` source. Register it
in `BESPOKE_FOLK_SHEETS` under appearance `lantern_bearer`.

## Acceptance Criteria

- [ ] The sheet is in the manifest with its source; `folkLook("lantern_bearer")` names it; no
      existing sheet changes apart from atlas packing.
- [ ] A contact sheet exists for the owner.
- [ ] Bake tool tests and `npm test`: no new failures.

## Files expected to touch

- `game-client/tools/bake/page/characters/folk.js` + `folk.test.mjs`, `cast.js` (**shared**)
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**)
- `game-client/src/render/art/hubFolk.ts` + test (`BESPOKE_FOLK_SHEETS`)

## Blocked By

None. (I-6J5F3-4 also edits `folk.js` and `hubFolk.ts`; serialize with it if both run.)

## Spec Reference

FS-RSRDG §G R45 (look); User Stories 7, 31; Acceptance Criteria (art) manifest and contact-sheet
bullets for Ishra.
