---
id: I-94CK3-11
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-10, I-JMQ16-9]
labels: []
title: "FS-94CK3 slice 11: the castle floors drawn: tower-kit halls with castle dressing, grand stairs at the stair gates, the lit entry door, each floor named (game-client)"
---
Implements FS-94CK3 §J (R49 floor names, R54–R56, R58), §K R60 (furnishing tables)

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Stand-ins until
slice 18 bakes the `castle` group and the grand stairs.

## What to Build

- **Castle interior entries** (R54): each floor id gets FS-JMQ16's interior look (tower theme,
  FS-8RBQY: masonry partitions, dark torch-lit ambient) with its floor tiles: F1 flags, planks in the
  barracks; F2 flags, dressed stone in the library; F3 dressed stone, planks in the bedchamber; F4
  dressed stone. Wall pieces lean to banners and sconces over cobwebs.
- **Names** (R49): "Castle Varnhold: the Great Hall", "…: the Galleries", "…: the Royal Quarters",
  "…: the Keep" in the display-name table.
- **Walls by kind** (R11, R55): derived `wall` rects as masonry partitions; `pillar` as columns; the
  furniture kinds as their dressing sized to the rect; furnishing slots (no rect) drawn where the
  golden says, never blocking. The furnishing table held to the golden.
- **Stairs and door** (R56): `stairs_grand_up` / `stairs_grand_down` (160 × 120) at each stair gate by
  which way it leads; F1's entry door a lit threshold with a grey daylight spill.
- **Perimeter** (R58): each floor's bounds rung by the tower's perimeter wall pieces; if I-JMQ16-9's
  interior look draws none, turn it on for the castle floors.

## Acceptance Criteria

- [ ] `fieldLook` of each floor id returns its castle interior entry; an unknown id still falls back.
- [ ] Display names read as §J R49.
- [ ] The furnishing table matches the golden (vitest).
- [ ] An up stair draws `stairs_grand_up`, a down stair `stairs_grand_down` (stand-in until baked).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/fieldLook.ts` + test
- `game-client/src/render/world/fieldDressing.ts` + test, a new `castleDressing.ts` + test
- `game-client/src/render/world/stairs.ts` + test
- `game-client/src/scenes/FieldScene.ts` (**hotspot**)

## Blocked By

- I-94CK3-10: all four floors in the golden (so the furnishing table is written once).
- ~~I-JMQ16-7: walls drawn as they arrive.~~ (dropped 2026-12-05: walls arrive whole once per arrival, FS-JMQ16 Amendment 2026-12-05, and the field scene already draws them once; nothing here waits on I-JMQ16-7)
- I-JMQ16-9: the interior look and doors/stairs as gates.

## Spec Reference

FS-94CK3 §J R49, R54–R56, R58, §K R60; D6; User Stories 11–13; Acceptance Criteria (client)
"each floor id returns its castle interior entry", "furnishing … tables match the golden".

## TDD Approach

- RED: the furnishing table equals the golden's slots for F1–F4. GREEN: the table.
