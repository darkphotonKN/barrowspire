---
id: I-JMQ16-9
status: done
implements: FS-JMQ16
blocked_by: [I-JMQ16-8]
labels: []
title: "FS-JMQ16 slice 9: an interior field is drawn dark and torch-lit, its doors and stairs read as gates (game-client)"
---
Implements FS-JMQ16 §H (R33 doors and stairs, R34, R37 looks), §E R21, Decision log D6, D7, D16

**Lane: agent (AFK).** Presentation, but not styling-only: it decides which field ids are interiors
and how gates between them are drawn, so code-review stays.

## Files owned

- `game-client/src/render/world/fieldLook.ts`: an interior look (the tower interior's ambient from
  FS-8RBQY, no mist, black beyond the map) and the set of interior field ids, with the cellars in it;
  `fieldLook` returns it for them.
- `game-client/src/scenes/FieldScene.ts` **(hotspot)**: the player's own light in an interior, as the
  run lights its delver; doors and stairs drawn from the gate's two ends (a door where one side is
  an interior, stairs where both are), with the run's stairs art where it is baked and the ground
  ring without art. Only the look/light setup in `create` and the gate drawing.
- `game-client/src/render/lighting/` only if the player light needs a small export.
- Tests beside each (`lighting.test.ts`, `fieldLook` tests, FieldScene tests).

## What to Build

A field whose id is an interior is drawn dark: the tower interior ambient, a light around the
player, no daylight mist, black past the map's edge. Outdoor fields are unchanged. A gate between an
outdoor field and an interior reads as a door, one between two interiors as stairs; neither has a
label. The cellars are interiors.

## Acceptance Criteria

- [ ] `fieldLook("dev_cellar_1")` and `("dev_cellar_2")` are the interior look; the Meadows and the
      Forest keep theirs.
- [ ] The interior ambient is darker than a run's by relative luminance (as the tower's test states).
- [ ] An interior scene has a light at the player; an outdoor one has none beyond today's.
- [ ] A gate from cellar 1 to cellar 2 is drawn as stairs, from the dev room to cellar 1 as a door,
      neither labelled; without art each is ringed.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass.

## Blocked By

I-JMQ16-8.

## Spec Reference

FS-JMQ16 §H R33, R34, R37, §E R21; Acceptance Criteria "Client" (interior bullet); Edge States
"Interior with no art yet"; user stories 3, 4, 5, 14.

## TDD Approach

- RED: `fieldLook` of a cellar id has the tower ambient; a gate-kind function returns `stairs` for two
  interiors and `door` for one.
- GREEN: the interior look, the id set, the gate kind and its drawing.
