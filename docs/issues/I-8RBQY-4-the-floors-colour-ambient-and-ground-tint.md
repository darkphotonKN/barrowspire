---
id: I-8RBQY-4
status: done
implements: FS-8RBQY
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RBQY change slice 4: each tower floor's colour, its ambient on the light-map and its tint on the ground"
---
Implements FS-8RBQY §Change: A colour per floor (P1–P8, P10, P11)

**Lane: AFK (game-client).** No server change. **Styling only: no `/code-review`, no tests
written or run** (Kranti's styling rule, whole change). Verification is the build
(`npx tsc --noEmit`, `npm run lint`, `npm run lint:fence`) plus looking at floors 1, 2, 3 and 6 in
the running game. **Hotspot:** `BarrowspireScene.ts` (also edited by I-R82P4-2/-3, I-9TR4A-5/-6,
I-0CQS4-5..8, I-T60CR-9). `floorLights.ts` is **not** touched (I-R82P4-3 owns its edit there).

## What to Build

Every tower floor, floor 1 included, gets a colour: a near-neutral tint and an ambient, set by its
floor band (lower: cool and damp, toward `necrotic` / `arcaneDeep`; middle: plain masonry, barely
toward `slateLight`; upper: warm and pale, toward `vellumDark` / `vellum` / `pigmentBone`) and
nudged slightly per floor by a hash of the floor number alone. The table and its resolver live in a
new `render/world/floorColour.ts`; `floorLook` folds the result in, so `FloorLook` carries the
floor's `ambient` and its `ground` carries the `tint` (the existing `GroundLook.tint` multiply,
which the ground layer already honours on repaint).

In the run scene, the light-map's ambient becomes the floor's: set when the floor's look is
resolved from its first broadcast and again on every climb. Fog floors keep ADR-0090: while the fog
stands the ambient is `FOG_FLOOR_AMBIENT` exactly as today, and when the fog goes (`dropFog`) the
ambient returns to that floor's own ambient instead of `this.worldLook.ambient`. The ground's tint
applies on fog floors too.

Tokens only (ADR-0013): every value is `mix` of `BARROW_HEX` tokens with a full-value lift; move
the private `atValue` from `fieldLook.ts` to a shared place (`src/utils/canvasPalette.ts`) so both
can use it. No hex literal, no new token. Every floor's ambient stays no darker than
`TOWER_AMBIENT` and below `FOG_FLOOR_AMBIENT` in luminance (P6). The exterior theme, hub and fields
are unchanged (no bands: the theme's ambient, no tint).

## Acceptance Criteria

- [ ] `floorColour.ts` holds the band colours and nudge in one table and resolves a floor number to
      `{ tint, ambient }`, deterministically (same floor number, same colour) and from tokens only.
- [ ] `floorLook(WORLD_THEMES.tower, n)` returns the floor's `ambient` and a `ground` with its
      `tint`; `floorLook(WORLD_THEMES.exterior, n)` returns the theme's ambient and no tint.
- [ ] Floors without fog show their own ambient; fog floors show `FOG_FLOOR_AMBIENT` while the fog
      stands and the floor's own ambient once it drops; a climb or reconnect shows the floor's
      colour at once, with no fade.
- [ ] `git diff -- game-server/` is empty; no field changes in `src/types/gameState.ts`;
      `floorLights.ts` unchanged.
- [ ] `npx tsc --noEmit`, `npm run lint` and `npm run lint:fence` pass.
- [ ] Looking: floors 1, 3 and 6 lean to their band's mood, floors 1 and 2 differ only just, every
      floor still reads as the same dark tower; the hub and a field look as before.

## Blocked By

None

## Spec Reference

FS-8RBQY §Change: A colour per floor: P1–P6 (the colour and its table), P7–P8 (the light-map's
ambient, fog floors), P9's ground half, P10–P11; Edge States reconnect, climb, fog up/down, missing
floor number, no manifest, dev rooms, concurrent viewers.

## Files expected

- `game-client/src/render/world/floorColour.ts` (new)
- `game-client/src/render/world/worldTheme.ts` (`FloorLook.ambient`, the ground's tint)
- `game-client/src/render/world/fieldLook.ts` and `game-client/src/utils/canvasPalette.ts`
  (`atValue` moved, behaviour identical)
- `game-client/src/scenes/BarrowspireScene.ts` (ambient on floor resolve and climb; `dropFog`
  returns to the floor's ambient)

## Note: known stale assertions

No tests are run for this change, but these existing assertions pin `TOWER_AMBIENT` as a fogless
floor's ambient and will read the old value: `src/scenes/BarrowspireScene.test.ts` (the fog-ambient
block around lines 11334–11363) and possibly `src/render/lighting/lighting.test.ts`'s
tower-vs-fog pin (that one should still hold, by P6). If they are touched, re-point them at the
floor's own ambient (`floorLook(...).ambient`); do not add new tests.
