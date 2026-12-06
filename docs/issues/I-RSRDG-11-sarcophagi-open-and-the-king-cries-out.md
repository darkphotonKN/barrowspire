---
id: I-RSRDG-11
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-5, I-THHST-5]
labels: []
title: "FS-RSRDG slice 11: sarcophagi slide open as the dead climb out, and the mummy-king's cry reads as a dread line (game-client, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §E R35, R36 (the `call` clip and the dread line)

**Lane: agent (AFK). Presentation-only:** skips code-review. Replaces FS-THHST R30–R31's placeholder
draw where the sheets exist, and keeps it where they do not.

## What to Build

- **Sarcophagus (R35):** a `dormant_props` entry with prop `sarcophagus` draws the baked sarcophagus
  (I-RSRDG-13): closed while `occupied`; on turning unoccupied, plays `opening` once, then holds
  `open`; back to closed when occupied again; first seen unoccupied, open with no slide. Without the
  sheet: FS-THHST R30's placeholder box. Dressing sarcophagi are drawn closed and never move;
  `sarcophagus_open` dressing open (shared with I-RSRDG-10's dressing, one look).
- **Rise (R35):** a mummy whose action is `rise` plays its sheet's `rise` clip on the prop's point in
  place of FS-THHST R31's fade, the dust puff kept (reduced motion: the clip, no dust); a sheet with
  no `rise` clip keeps the fade.
- **The cry (R36):** a `mummy_king` whose ability kind is `wake_court` plays its `call` clip and
  shows "The king cries out, and its court stirs." (tone `dread`) through the field's lore slot
  (FS-6J5F3 R8): once per wind-up seen, never repeated while it lasts; a stand-in king shows the
  line without a clip.

## Acceptance Criteria

- [ ] A sarcophagus prop draws closed while occupied, plays opening once on turning unoccupied,
      holds open, closes when occupied again; first seen unoccupied it is open with no slide.
- [ ] Without the sheet the placeholder draws; nothing throws.
- [ ] A `rise` on a sheet with a `rise` clip plays the clip; without one, the fade.
- [ ] A `wake_court` wind-up plays `call` and shows the dread line once per call; a second call later
      shows it again.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/sarcophagus.ts` + test (I-THHST-5's file)
- `game-client/src/render/creatures/monsters.ts` + test (**hotspot**: clip selection)
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: the cry's latch and lore-slot call only)

## Blocked By

- I-RSRDG-5: `wake_court` in the client's types and the `mummy_king` row.
- I-THHST-5: the placeholder sarcophagus and rise this replaces.

## Spec Reference

FS-RSRDG §E R35, R36 (`call`, the line); User Stories 16–17, 22; Acceptance Criteria (client) the
sarcophagus bullet, the `rise` clause of the `MONSTER_LOOKS` bullet, the `wake_court` bullet; Edge
States (a mummy killed while it rises, unbaked art).

## TDD Approach

- RED: the sarcophagus state sequence occupied → unoccupied → occupied, and first-seen-open.
- GREEN: the prop's clip choice.
- RED: one line per wind-up. GREEN: the latch.
