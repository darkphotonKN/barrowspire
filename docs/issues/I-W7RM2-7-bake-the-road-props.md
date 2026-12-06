---
id: I-W7RM2-7
status: done
implements: FS-W7RM2
blocked_by: []
labels: [ready-for-agent]
title: "FS-W7RM2 slice 7: bake the Road's props, camp, road and stones, in code, with their contact sheet (bake tool, presentation-only)"
---
Implements FS-W7RM2 §F (R27); §G R37 (the props sheet)

**Lane: agent (AFK). Presentation-only: skips code-review. Art never blocks the chain:** the
client slices draw placeholders until these sheets land, and an owner change is a re-bake.

## What to Build

New props built in code in the bake tool (ADR-0020, ADR-0021, never sourced), Ultima Online
fidelity, `BARROW` colours, reusing the town's kit where it serves (R27):

1. **Camp:** a ridge tent in two re-dressed variants (patched canvas, hide); a campfire (a stone
   ring and logs; its flame is the existing torch flame, the light added client-side in slice 8);
   a bedroll. Crates and the crate stack are the town's (no new bake).
2. **Road:** a milestone; a broken wagon and a set of three burned wagons (the town's cart
   re-dressed: a wheel off, then charred); a notice post (the town's signpost with a nailed sheet);
   a roadside cairn with boots; the ruined bridge (a stone span broken at its middle, both ends
   standing); a whole plank bridge and a ford's stepping stones for the other crossings; a wayside
   shrine (a small roofed stone niche with candle stubs).
3. **Stones:** one standing-stone model re-tinted cold grey (frost-split) and warm ochre
   (sun-warm) (ADR-0116, ADR-0117).
4. **Contact sheet** (R37): every new prop beside the knight for scale, at game scale
   (`tools/bake/lib/contact.mjs`); its path reported for the owner.

Bake only the new pieces (battery mode); key names stable so slices 2, 8 and 9 can name them.

## Acceptance Criteria

- [ ] Each prop above is a catalogue entry built in code and baked into `public/art` with its manifest entry; no sourced asset.
- [ ] Re-dressed props reuse the town's cart and signpost models (one model, parameters), the two stones one model re-tinted.
- [ ] The props contact sheet is written and its path given in the report.
- [ ] Bake-tool tests (`*.test.mjs` beside any new model) pass; `npm test` passes.

## Files expected

- `game-client/tools/bake/page/models/props.js`, `town.js`, `nature.js` (or a new `road.js`) + tests
- `game-client/tools/bake/page/catalogue.js` (**shared bake hotspot**: every zone FS adds entries)
- `game-client/public/art/*` and `public/art/manifest.json` (generated; **shared bake hotspot**)

## Blocked By

None.

## Spec Reference

FS-W7RM2 §F R27, §G R37 (second sheet); User Stories 21, 22, 25, 30; Acceptance Criteria 20 (props).

## TDD Approach

- RED: a catalogue test that the new keys exist with their model and tint parameters.
- GREEN: the models; then one bake of the new pieces and the contact sheet.
