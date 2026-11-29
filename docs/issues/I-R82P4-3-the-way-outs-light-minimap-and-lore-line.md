---
id: I-R82P4-3
status: done
implements: FS-R82P4
blocked_by: [I-R82P4-2]
labels: [blocked]
title: "FS-R82P4 slice 3: the way out's light, its minimap mark and the lore line when it opens"
---
Implements FS-R82P4 §E (R18 the light, R20, R21, R23)

**Lane: AFK (game-client).** No server change. **Hotspot:** `BarrowspireScene.ts` (after slice 2),
`floorLights.ts` (FS-8RBQY §Change: A colour per floor also works in the floor's lighting; keep
this to the new kind).

## What to Build

The way out stands in a light pool of its own fixed-light kind (`way_out`), added to the floor's
lights when it opens mid-floor and removed with it, and, like the stairs pool, never dropped by the
fixed-light budget. Its pool's colour and radius live in the way out's look module. The minimap
shows it with the escape door's fixture. On a transition from no `way_out` to one, against the
previous broadcast only, a `hope` lore line says "It falls. A way out opens where it lay." once;
the first broadcast after a connect, reconnect, restart or floor change is the baseline and says
nothing (FS-XWHZP's `turnedOn` rule).

## Files expected

- `game-client/src/render/world/floorLights.ts` (`FixedLightKind` gains `way_out`, kept out of the
  drop order) and `floorLights.test.ts`
- `game-client/src/render/world/wayOut.ts` (its light source) and `wayOut.test.ts`
- `game-client/src/ui/loreCopy.ts` (a `way_out_opened` event and its line) and its test
- `game-client/src/scenes/BarrowspireScene.ts` (light add/remove with the set; the minimap fixture;
  the opening check with its baseline reset beside `previousEscapeDoorOpened`) and
  `BarrowspireScene.test.ts`
- Not expected: any baked art or sheet, any server file

## Acceptance Criteria

- [ ] The way out's light is on the floor while it stands, of kind `way_out`, and survives a
      budget that drops every other kind; it goes when the way out goes.
- [ ] The minimap lists the way out as an `escape-door` fixture at its position.
- [ ] The lore line (tone `hope`) plays once on an absent-to-present transition, never on a first
      broadcast that already carries `way_out`, and not again while it stays.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-R82P4-2

## Spec Reference

FS-R82P4 §E R18 (the light), R20, R21, R23; user stories 9, 10; Edge States: mid-reconnect (the
baseline says nothing).

## TDD Approach

- RED: `budgetLights` over the cap keeps a `way_out` light; the lore check says the line on
  `undefined → absent → present` once and nothing on a first broadcast with it present.
- GREEN: the kind, the light source, the lore event, then the scene wiring.
