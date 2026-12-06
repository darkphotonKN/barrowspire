---
id: I-RSRDG-10
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-6, I-JMQ16-9]
labels: []
title: "FS-RSRDG slice 10: the tombs drawn very dark: sandstone masonry walls, a few braziers, a small torch, gold that glints and burial urns (game-client, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §E R33, R34, R38

**Lane: agent (AFK). Presentation-only:** skips code-review. Stand-ins until the tomb kit
(I-RSRDG-13) is baked; never waits on it. Every tomb id reaches this look as the tomb slices add
them; test with `tomb_veiled_queen` and the id list.

## What to Build

- **The tomb look (R33):** one `FIELD_LOOKS` entry for the five tomb ids: FS-JMQ16 R34's interior
  look with `TOMB_AMBIENT` (the tower's dark sunk further, a faint warm sandstone undertone;
  luminance ≤ 60 % of `TOWER_AMBIENT`'s, never lifted); floor the tower ground tinted to sandstone
  flags; no roofs, no Indoor/Outdoor label.
- **Cut masonry (R33):** a wall-sheet option an interior look names: walls with `dressing` `wall` (or
  none) cut into sandstone-block pieces with glyph panels among them, as `walls.ts` cuts the run's
  (`WallSheets`); Castle Varnhold (FS-94CK3) will name its own sheets through the same option.
  `brazier`, `sarcophagus`, `canopic`, `rubble` keep-outs as their props; golden dressing (`gold`,
  `urn`, `glyph_panel`, `sarcophagus_open`) at its points.
- **Light (R34):** the carried torch at radius 180 in a tomb (260 elsewhere), nothing else about it
  changed; each `brazier` a fixed light (radius 200, amber, flicker 0.6); interactable pools
  (`interactablePool`) at each container and lore object; gate pools at doors and stairs; at most
  12 fixed lights per level counted as things arrive, braziers dropped first, then interactable
  pools, gate pools never; corridors get none; `gold` twinkles above the light-map and casts no
  pool.
- **Burial urns (R38):** a sack in a tomb world draws as a burial urn, closed until opened, then
  open; elsewhere as today.
- **Lore looks:** repoint the ten §H.2 keys' looks to the tomb kit (glyph panel, canopic jars, a
  tablet, an ink bowl, a throne relief, rubble, a stele), stand-in until baked.

## Acceptance Criteria

- [ ] Every tomb id resolves to the tomb look; `TOMB_AMBIENT` ≤ 60 % of `TOWER_AMBIENT`'s relative
      luminance; the torch is 180 in a tomb, 260 elsewhere.
- [ ] A tomb level stamps at most 12 fixed lights; past the cap braziers drop before interactable
      pools; gate pools never drop; no light in a corridor; `gold` adds no light source.
- [ ] A `wall` is drawn as cut sandstone pieces at its rect; the other kinds as their props; golden
      dressing at its points; no art draws the stand-in and throws nothing.
- [ ] A sack in a tomb draws as an urn (closed, then open); a sack in the Meadows draws as today.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/fieldLook.ts` + test
- `game-client/src/render/world/walls.ts` + test (the sheet option)
- `game-client/src/render/world/floorLights.ts` + test (tomb cap and order) and `src/render/lighting/` (torch radius) + tests
- `game-client/src/render/world/fieldDressing.ts`, a new `tombDressing.ts` + test, `sack.ts` (urn look)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: look and light setup only)
- `game-client/src/render/art/sceneArt.ts`; the lore table (looks only)

## Blocked By

- I-RSRDG-6: the first tomb id, its golden and its kinds.
- ~~I-JMQ16-7: walls (and their lights) arrive by nearness.~~ (dropped 2026-12-05: walls arrive whole once per arrival, FS-JMQ16 Amendment 2026-12-05, and the field scene already draws them once; nothing here waits on I-JMQ16-7); braziers' lights are stamped with the walls on arrival. I-JMQ16-9: the interior look and the player's light.

## Spec Reference

FS-RSRDG §E R33, R34, R38; User Stories 13–15, 29; Acceptance Criteria (client) tomb look, light cap,
the tomb half of the dressing bullet, burial urns; Edge States (light cap, a brazier not yet sent,
unbaked art).

## TDD Approach

- RED: `TOMB_AMBIENT` against `TOWER_AMBIENT`; the cap's drop order. GREEN: the look and budget.
- RED: a `wall` cut into sandstone pieces. GREEN: the sheet option.
