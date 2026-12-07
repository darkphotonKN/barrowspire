---
id: I-544VP-5
status: done
implements: FS-544VP
blocked_by: []
labels: [ready-for-agent]
title: "FS-544VP slice 5: bake the Altar of Transferring Light, the altar's transferring look, and its colour token (game-client art)"
---
Implements FS-544VP §F (R34–R36)

**Lane: agent (AFK). Art never blocks:** slice 6 draws a stand-in until this lands.

## What to Build

- `BARROW.transferLight` in `src/utils/theme.ts`: a pale moonlit silver-blue, its own hue, used by
  the altar only (R35). The design guideline records it beside the hallowed altar's colours.
- `models/interactables.js`: `ALTAR_LOOKS` gains `transferring`; `altar(state, "transferring")`
  recolours the same model (cool pale stone, silvered top, a soft held light over the top in place
  of candles), not a copy; export the light's model-space point as `HALLOWED_CANDLES` is exported.
- `catalogue.js`: a `transfer_altar` sheet, one state `lit`, in the hallowed altar's group (~1019),
  its light from `transferLight`. Add it to the contact review; pin it in the manifest test; show
  it in the gallery where the hallowed altar is shown (FS-1819Q).
- Decide the look; record the calls in the closing note.

Expected files: `game-client/src/utils/theme.ts`,
`game-client/tools/bake/page/models/interactables.js`, `game-client/tools/bake/page/catalogue.js`,
`game-client/tools/bake/lib/contact.mjs` if the group list needs it, `game-client/public/art/`
(baked output and manifest), the `src/render/art/` manifest tests,
`game-client/docs/design-guideline.md`, the gallery card file if needed. Not `BarrowspireScene.ts`
or `gameState.ts`.

## Acceptance Criteria

- [x] `npm run bake` produces `transfer_altar` (`lit`) with its light; `npm run bake -- --check`
      passes.
- [x] The look is the altar model's `transferring` look, colours from tokens only (fence green).
- [x] A contact sheet is written under `tools/bake/review/`; its path is reported.
- [x] The design guideline records `transferLight`.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-544VP §F R34–R36.

## Closed (2026-12-06)

Baked as `transfer_altar` (`lit`) in the resident `sealed` group, on that group's third page
(`public/art/sealed-2.png`, `appendPage: 2`) so `sealed-0` and `sealed-1` keep their bytes; the
page joins `RESIDENT_ART_PAGES` (32 resident pages now). Modelled as
`altar("lit", "transferring")` in `game-client/tools/bake/page/models/interactables.js`, the
altar's third look beside `consecration` and `hallowed`, not a copy. Contact sheet:
`game-client/tools/bake/review/contact-sealed-2x.png`. The art calls, for slice 6:

- **The token.** `BARROW.transferLight` `#c0d0f4`: a pale moonlit silver-blue, bluer than the
  tree's `silver` and of low chroma (not the cyan the guideline forbids), more than 30 apart from
  every other token. Recorded in the design guideline's restricted-hue table and in a paragraph
  on the altar's looks.
- **The look.** Cool pale stone (slate and vellum, touched with transferLight), silver banding
  the slab and inlaid in the front cross, still water in the basin catching the light, two low
  silver bosses where the candles stood. No candles: a soft light held in the air over the basin
  with three dim motes about it, self-lit and casting no shadow.
- **Same frame.** The altar model at its own scale: the sheet's frame is 70 × 54, the Altar of
  Consecration's own (pinned within 4 px, as the hallowed altar's is).
- **Its light.** Declared in the manifest at the held light's point (`TRANSFER_LIGHT`, exported
  as `HALLOWED_CANDLES` is): `transferLight`, radius 150, flicker 0.08 (near steady: a held light,
  not a flame). The client lights it always; the sheet has one state.
- **The gallery.** The hallowed altar had no sprite card (only its minimap glyph, under
  "Fountain, altar"), so a new tracked family, **Altar looks** (`src/dev/gallery/altarLooks.ts`,
  `AltarLooksPanel.tsx`), shows every baked state of each of the altar model's looks by name.
  The minimap mark stays slice 6's.
- **For the owner's review.** At 1× the held light is a small bright point (about 3 px) over the
  basin; on the floor the altar reads mostly by its code-drawn light (FS-544VP R26; the sheet's declared light is not read at runtime). If it should read as a bigger
  orb, grow the `light` sphere in `altar(…, "transferring")` and re-bake: the frame has room within
  the pinned 4 px.
