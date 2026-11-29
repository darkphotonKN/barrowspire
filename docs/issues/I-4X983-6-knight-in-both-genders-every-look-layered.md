---
id: I-4X983-6
status: open
implements: FS-4X983
blocked_by: [I-4X983-5]
labels: [blocked]
title: "FS-4X983 slice 6 (pure bake): bake every class look in both genders with the picked heads: knight, archer, wizard and mercenary, base and 2 spec looks each, layered, with the knight's and the archer's bareheaded preview bodies (game-client bake)"
---
Implements FS-4X983 §A, §B, §G, §H (Requirements 1-13, 34-37, 40-43)

**Pure bake work. Lane: agent (AFK). Verified by a bake check and a contact sheet, with no
`/code-review`** (R50's rule for pure art). No server change. Rewritten by the 2026-11-29
restructure (Kranti, "Variants now, slim art"): one issue for every class, baked once with the
picked heads and the picked bodies; there is no working look and no Phase B re-bake. Absorbs the
closed I-4X983-7, -8, -9 and -13. The file keeps its old name (issue files are never renamed).

> Coordination: this is one long bake into `public/art/`, `catalogue.js` and `cast.js`. It may run
> class by class, but one bake at a time, from the merged tree; never hand-merge `manifest.json`.

## What to Build

1. **The four new-gender bodies (R35, D7, P1), as picked (`## The pick`, FS-4X983 Appendix
   A.1).** They reuse the existing builds under each class's own gear, clip set, sheet scale and
   frame box (`classStyles.js`): the female knight and the female mercenary on `WIZARD_BUILD`
   with the female cues, the female knight **bareheaded** (helm off, the coif as the Berserker's
   mail mantle); the male archer on `MERCENARY_BUILD` under the cowl; the male wizard on
   `KNIGHT_BUILD` in the re-cut gown. Every clip passes the leg and cloak guards.
2. **Every look in both genders, layered (R1-R13, R36):** knight, Guardian, Berserker; archer,
   Hunter, Shadow Ranger; wizard, Spellwarden, Pyromancer; mercenary, Duelist, Sellsword; male and
   female: 24 body sheets, of which I-4X983-2 and -5 made two (`char_mercenary_base_m`,
   `char_wizard_base_f`). Names by R11 (e.g. `char_knight_base_f`, `char_archer_base_m`).
3. **The heads (R4, R25, R26, R40).** Head gear stays on the body (D2): the male knight (nasal
   helm, coif), the Guardian (great helm, both genders), the archer (cowl, both genders) and the
   Shadow Ranger (deep cowl, liripipe, both genders) get one hair-off head per race × gender. The
   female knight is D2's exception: bareheaded, so she gets every picked hairstyle like any bare
   look. Every bareheaded look gets every picked hairstyle per race × gender, from I-4X983-5's
   builders, at its base tones (the light end, R10). Default heads go in the look's own group
   (the resident class group or `<class>_<spec>`); the rest in the head groups R26 names.
4. **The spec looks' hair (R42).** The Berserker, the Hunter, the Pyromancer and the Sellsword draw
   the player's hairstyle, not their own: the Berserker's iron rings and the Pyromancer's ring and
   pins go with their hair; a female Berserker is beardless (R36); the Hunter's wolf's-head pelt
   stays on the body.
5. **The bareheaded preview bodies (R34)** for the male knight and for the archer in both
   genders (three; the female knight is bareheaded already), with no head gear, in the clips and facings the creator draws (FS-KHVYR's turning preview: `idle` in all
   eight facings; `attack` facing `se` if the creator keeps today's flourish), with hair-on heads
   for every picked hairstyle per race × gender. I-4X983-11 wires them into the creator.

About 268 head layers in all, -5's 24 among them (bareheaded looks 204 with the female knight's
12, gear look × gender pairs 28, preview bodies 36), near R45's estimate: watch the budget as each
class lands. *(Corrected 2026-11-29 for the pick: was 272 with the female knight helmed.)* Today's whole-figure sheets stay until
I-4X983-12.

## The pick

Recorded 2026-11-29 from the `/variants` round (each body on its class's rig, today's
whole-figure bake). Kranti: "female all choose the slim one with faces shown, except archer make
the male and female both hidden, only bulk and chest difference"; "it applies to all". **The
build values are in FS-4X983 Appendix A.1**, the source to port from; the round's working files
are disposable. The heads are recorded on I-4X983-5.

| Body | Pick | Build | In game |
|---|---|---|---|
| female knight | `fknight_A_bare` (A) | `WIZARD_BUILD` + the female cues (waist 0.76, neck 0.85, hands 0.9, jaw 0.88, bust) | **bareheaded:** the helm off, the coif pushed down to the Berserker's mail mantle, face and hair shown. The male knight keeps today's helm. |
| female mercenary | `fmerc_A` (A) | `WIZARD_BUILD` + the female cues | bareheaded as the class is, no beard |
| male archer | `marcher_B` (B) | `MERCENARY_BUILD` | **hooded**, face hidden. The archer is hooded in both genders; they differ by bulk and chest only. |
| male wizard | `mwiz_B` (B) | `KNIGHT_BUILD` | the gown re-cut for a male frame: a fuller top, a straighter fall, the scapular's arc 0.62, the girdle low on the hips |

- *(Reading, flagged for Kranti: the bareheaded rule covers the knight's base look. The female
  Guardian keeps the great helm, since the helm is that look (FS-4X983 User Story 8); the
  Berserker is bareheaded in both genders already; the Shadow Ranger stays hooded in both, as
  the archer does.)*
- Each passed the round's leg-through-garment check on idle and walk only; every clip's guards
  are this slice's.
- The female knight changes D2 for her base look, R4's count and R34's preview bodies (three, not
  four): FS-4X983 corrected 2026-11-29.

## Acceptance Criteria

- [ ] Bake check: `npm run bake -- --check` clean after the bake; leg and cloak guards pass on every
      clip of every body sheet, with no new `KNOWN_CLIPPING` entry; manifest tests pass (every head
      layer shares its body's frame box, carries its mask and names its body); every non-player
      sheet byte-identical.
- [ ] R41: for each class's base look in its gender today, the Human default composite (I-4X983-5's
      test pass at today's tones) matches today's sheet within the named tolerance.
- [ ] The dark-room floor (FS-1J1CB R10) holds on each composite's back.
- [ ] Contact sheet: every look × gender × race × hairstyle (one head per race × gender on the gear
      looks) and the three preview bodies, every clip × 8 directions, at game scale and ×1.5, approved
      against the pick. Seam close-ups: the Guardian's helm edge and eye slit, the sword and shield
      across the face, the Berserker's two axes; the cowl's rim and the liripipe, the bow and the
      drawing hand across the face; the female knight's hair over the mail mantle and the sword
      and shield across her bare face; the Spellwarden's staff across the face, the brazier held up,
      the hair fall over the gown; the curved sword, the parry's raised blade, the beard over the
      collar; the Orc's tusks under the knight's helm; the Dusk Elf's long ears clearing the cowls
      and helms through the holdout; every back-hung style at `nw` and `n` against the cloaks,
      the Hunter's quiver, the gowns and the mantles (R39b); the male wizard's re-cut gown and
      the male archer's chest under the cowl.
- [ ] `public/art` within 241 MB; the size and the full bake time recorded on this issue (R45, R46).
      Over the cap stops and escalates to Kranti.
- [ ] `npm test` and lint: no new failures versus the branch point.

## Files expected to touch

- `game-client/tools/bake/page/characters/classStyles.js`, `cast.js`, `warriorLooks.js`, `archerLooks.js`, `archerKit.js`, `mageLooks.js`, `mageKit.js`, `mercLooks.js`, `mercKit.js`, `clearance.js` (tests only, if a build needs a measured allowance)
- `game-client/tools/bake/page/catalogue.js`, `lib/contact.mjs`
- `game-client/src/render/art/manifest.test.ts`
- `game-client/public/art/` every class and spec-look atlas, `head_*` atlases, `manifest.json`

## Hotspots

`cast.js`, `classStyles.js`, `catalogue.js`, `public/art/manifest.json` and every class atlas.

## Blocked By

- I-4X983-5: the per-race table, the picked hairstyle builders and base tones, the race heads.

## Spec Reference

FS-4X983 §G R35-R37, §A R1-R5, §B R6-R13, §E R24-R26, §F R34, §H R39b, R40-R43, §I R45-R46, §J R50;
Decisions D1, D2, D7, P1; Appendix A.1; User Stories 2, 6-8, 9, 12-15, 22.

## As built

Round 2, after Kranti's budget call (E5: keep today's 12 whole-figure sheets, art cap ~300 MiB as
du measures it; E3: share heads, quantize head pages, stream the bake).

- **What baked.** 27 body sheets (every look in both genders, and the three preview bodies) and
  220 head layers: the bare looks' 12 per gender, the gear looks' 4 (hair off), the male knight's
  preview 12. The Sellsword draws the mercenary's heads and the archer's preview bodies the
  Hunter's (cast.js `HEAD_OWNERS`). Their heads are listed again under the wearing look's names
  (`head_mercenary_sellsword_m_<race>_<style>`, `head_archer_preview_<g>_...`): the same manifest
  entry, frames on the owner's pages, `body` naming the owner's body sheet. The borrowing body
  names the owner in `heads`. 268 head sheets in the manifest, 48 of them borrowed names.
- **Art on disk.** `public/art` is 299.9 MiB (du), under the 300 MiB cap by 0.1 MiB. The head
  layers' pages and their masks are 31.3 MiB on 76 head-only pages, each quantized to 256
  colours (lib/quantize.mjs; small saturated clusters keep entries of their own, so the
  Erfanthan's oxblood iris holds its colour).
- **Bake time and heap.** The writing bake took 3701 s (62 min) by bake.mjs's clock, in three
  browsers. Peak heap was 3695 MiB (from 7050 MiB before streaming). The `--check` after it took
  4355 s (run beside the review and the test suite) and found no change.
- **R41.** Knight 0.11% (worst 0.68%, 0 fault px); archer 0.07% (worst 0.71%, 0); wizard 1.05%
  (worst 2.73%, 2); mercenary 0.33% (worst 1.60%, 1).
- **Dark-room floor on the composites.** 108 composites (each body with each race's default
  head, recoloured to that race's default). The male archer's sit at the floor (0.0221 to 0.0222
  against the female archer's 0.0222, which sets it), and the female archer's preview body with
  the Orc's dark default hair reads 0.0220. Flagged, not fixed.
- **Guards.** The female knight's cloak is let out (flare x2.4, chain drag 0.5) and the male
  archer's cloak drags 0.06 further; the male wizard's gown follows the legs at 0.55. No new
  `KNOWN_CLIPPING` entry.
