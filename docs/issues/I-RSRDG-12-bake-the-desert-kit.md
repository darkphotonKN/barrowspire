---
id: I-RSRDG-12
status: done
implements: FS-RSRDG
blocked_by: []
labels: [ready-for-agent]
title: "FS-RSRDG slice 12: bake the desert kit: mastaba, obelisk, half-buried statue, stele, palm, reeds, scrub, dunes, sandstone outcrop and bleached bones (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §F R39, R44 (group `desert`)

**Lane: agent (AFK). Presentation-only:** skips code-review. Art never blocks: I-RSRDG-9 draws
stand-ins until this lands; the owner reviews the contact sheet after.

## What to Build

New `models/desert.js`, built in code from `BARROW` tokens through `palette.js` (ADR-0020,
ADR-0021): the mastaba with its sunken doorway (big; the door gate's frame), obelisk, half-buried
statue (a king's head and shoulders out of the sand), carved stele (also used in the tombs), palm,
reeds, dry scrub, dune mound and dune ripple (low, walk-over). Re-tints, not new models: the
sandstone outcrop (baked `rock` under a sand tint) and the bleached bones (`bonePile` under a pale
tint). All in group `desert`, each with its `authored:` source; sheet names match what I-RSRDG-9's
look and lore table name. Bake only the new pieces, from the merged tree.

## Acceptance Criteria

- [ ] Each piece is in the manifest under group `desert` with its `authored:` source; no existing
      sheet changes apart from atlas packing.
- [ ] A contact sheet of the kit exists for the owner.
- [ ] Bake tool tests and `npm test` (manifest test): no new failures.

## Files expected to touch

- `game-client/tools/bake/page/models/desert.js` (new), `tools/bake/page/catalogue.js` (**shared**), `tools/bake/bake.mjs`
- `game-client/public/art/*`, `public/art/manifest.json` (**shared**, rebake from the merged tree)
- `game-client/src/render/art/manifest.test.ts`

## Blocked By

None.

## Spec Reference

FS-RSRDG §F R39, R44; User Stories 5, 31; Acceptance Criteria (art) manifest and contact-sheet
bullets for the desert kit.
