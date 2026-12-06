---
id: I-RSRDG-13
status: done
implements: FS-RSRDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-RSRDG slice 13: bake the tomb kit: sandstone masonry and glyph panels, the sarcophagus with its opening clip, canopic jars, burial urn, gold heap and rubble (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §F R40, R44 (group `tomb_kit`)

**Lane: agent (AFK). Presentation-only:** skips code-review. Art never blocks: I-RSRDG-10 and
I-RSRDG-11 draw stand-ins until this lands; the owner reviews the contact sheet after.

## What to Build

New `models/tomb.js`: sandstone-block wall pieces cut as the tower's masonry is (`tower.js`
`masonry`, `partitionWall` with a sandstone stone material), plus a glyph-panel wall piece (rows of
glyphs in low relief); the sarcophagus (a carved stone coffin, a painted lid) with clips `closed`,
`opening` (the lid slides aside over ~0.6 s) and `open`, one sheet for dormant slots and dressing
alike; canopic jars (four lidded jars); burial urn (closed, open); gold heap (coins and a cup; the
glint is the client's); rubble (the tower's `rubble` under a sand tint). Braziers reuse `props.js`
`brazier`. All in group `tomb_kit` with `authored:` sources; sheet names match what I-RSRDG-10's
wall-sheet option and I-RSRDG-11's sarcophagus name. Bake only the new pieces.

## Acceptance Criteria

- [ ] Each piece is in the manifest under `tomb_kit` with its `authored:` source and clips (the
      sarcophagus's three); no existing sheet changes apart from atlas packing.
- [ ] A contact sheet of the kit exists for the owner.
- [ ] Bake tool tests and `npm test` (manifest test): no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/tomb.js` (new), `tools/bake/page/catalogue.js` (**shared**), `tools/bake/bake.mjs`
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**)
- `game-client/src/render/art/manifest.test.ts`

## Blocked By

None.

## Spec Reference

FS-RSRDG §F R40, R44; User Stories 15–16, 31; Acceptance Criteria (art) manifest and contact-sheet
bullets for the tomb kit.
