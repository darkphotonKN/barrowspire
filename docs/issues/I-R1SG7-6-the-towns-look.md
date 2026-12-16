---
id: I-R1SG7-6
status: open
implements: FS-R1SG7
blocked_by: [I-R1SG7-4]
labels: []
title: "FS-R1SG7 slice 6: Ain Veshan drawn: field id, size mirror, AIN_VESHAN_LOOK with its ground patches, kinds and stand-ins, art groups and place card (game-client)"
---
Implements FS-R1SG7 §G R25–R28, R34

**Lane: agent (AFK). `/code-review` on.** Client-only checks; no agent-started backends.

## What to Build

- `FieldId` gains `ain_veshan`; `FIELD_SIZE` 3200 × 2400; a golden reader `render/world/ainVeshan.ts`
  (as `sandsDressing.ts`) exposing the dressing entries and the ground patches; vitest holds
  `FIELD_SIZE` to the golden's `mapSize`.
- **`AIN_VESHAN_LOOK`** in `fieldLook.ts` (§G R26): the Sands' ground and ambient, roadless, no mist;
  keep-outs by kind (`water` the shared water ground at the Sands' tint with `desert_reeds`, `palm`,
  `fountain` playing `flow`, `shrine`, `shaft`, `dovecote`, unknown → `desert_outcrop`) with the
  stand-ins of R26 (`fountain` as water filling its rect, `shrine` `desert_stele`, `shaft`
  `desert_well_stone`, `dovecote` `desert_obelisk`); `goldenDressing` for `crops`, `reeds`, `scrub`.
  If a look entry cannot express "this kind plays an animation", add that option to the props entry.
- **Ground patches:** `paving` (the town house flagstone floor, tinted sandstone) and `tilled` (the
  outdoor grass, tinted irrigated green), both from `BARROW_HEX` tokens, laid through
  `GroundOptions.overlay` as the Fen's are; a look option names the field's patches.
- `SCENE_ART.FieldScene.ain_veshan: ["folk", "desert", ...]` with each of `veshan` and `adobe` that is
  baked by then, moved out of `AWAITING_WORLD_ART` (a bake landing later adds its group itself).
- `PLACE_CARDS.field.ain_veshan`: *"Ain Veshan"* / *"Veshani's spring. It has never once run dry."*
- The town's north gate draws as an ordinary road gate with *"The Ashmar Sands"* (no new code: check).

## Acceptance Criteria

- [ ] `FieldId` has `ain_veshan`; `FIELD_SIZE` matches `ainVeshan.golden.json`; `FIELD_LOOKS`, `SCENE_ART`, `PLACE_CARDS` entries exist.
- [ ] The look: sand ground, the Sands' ambient, no mist, roadless; `paving` and `tilled` patches painted from the golden; dressing drawn by look.
- [ ] Each new kind draws its sheet when baked and its stand-in when not (unit test on the look/plan with sheets present and absent); the fountain plays `flow` when baked.
- [ ] Reduced motion: the fountain shows `flow`'s first frame, as the other looping props do.
- [ ] Every colour from `BARROW_HEX`; the look holds the readability floor test as every field look.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/assets/types/client.ts` (`FieldId`)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: `FIELD_SIZE`, passing the patches as overlay)
- `game-client/src/render/world/fieldLook.ts` (**hotspot**: `AIN_VESHAN_LOOK`, `FIELD_LOOKS`) + test
- `game-client/src/render/world/ainVeshan.ts` + test (new, the golden reader)
- `game-client/src/render/art/sceneArt.ts` + test (**shared** with the bake slices)
- `game-client/src/ui/placeCard.ts` + test

## Blocked By

I-R1SG7-4 (`ainVeshan.golden.json` and the field id on the wire).

## Spec Reference

FS-R1SG7 §G R25–R28, R34; User Stories 5, 7, 23, 28, 35.

## TDD Approach

- RED: `FIELD_SIZE` vs the golden; then a plan test for a `fountain` wall with and without its sheet.
- GREEN: the id and reader, then the look entry by entry.
