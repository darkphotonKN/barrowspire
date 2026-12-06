---
id: I-RSRDG-9
status: done
implements: FS-RSRDG
blocked_by: [I-RSRDG-2, I-RSRDG-3, I-X2F2H-12]
labels: []
title: "FS-RSRDG slice 9: the Sands looks hot and bright: pale sand, dunes and bones from the golden, walls dressed by kind, heat shimmer (game-client, PRESENTATION-ONLY)"
---
Implements FS-RSRDG §E R32

**Lane: agent (AFK). Presentation-only:** skips code-review. Draws with stand-ins where the desert
kit (I-RSRDG-12) is not yet baked; never waits on it.

## What to Build

- **`FIELD_LOOKS.ashmar_sands`** in `fieldLook.ts`: the outdoor ground sheets tinted sun-pale sand
  (vellum toward amber-bright), lifted; no trails; a hot bright ambient (relative luminance ≥ the
  Meadows'); the mist layer recoloured a pale warm haze, low alpha, quicker drift (heat shimmer); a
  pale sand haze beyond the edge (FS-KSD6K); every colour from `BARROW_HEX` tokens; held to the
  readability floor against its lit ground.
- **Walls by kind** (FS-X2F2H R74's kind-first dressing, drawn once with the field's walls): `outcrop` the baked rock
  under a sandstone tint; `statue`, `obelisk`, `stele`, `mastaba`, `palm` their desert-kit sheets;
  `water` the shared water dressing (FS-W7RM2 R26). No kind or an unknown one: a sandstone outcrop.
- **Golden dressing:** a client reader for `ashmarSands.golden.json`'s dressing entries, drawn at
  their points by look: `dune` and `dune_ripple` low and under bodies, `bones`, `scrub`, `reeds`.
  A look with no sheet draws nothing.
- **Lore looks:** repoint the ten §H.1 keys' looks in FS-6J5F3 R5's table to the desert kit (stele,
  statue, obelisk, bleached bones, a squat stele as the well-stone), stand-in until baked.
- **Scene art:** the `desert` group named for the Sands in `SCENE_ART.FieldScene` (or its field
  equivalent), so the kit loads when baked.

## Acceptance Criteria

- [ ] `fieldLook("ashmar_sands")` is the Sands look: no trails, the shimmer, the haze; its ambient's
      relative luminance ≥ the Meadows'; it passes the readability floor.
- [ ] Each wall kind takes its dressing; no kind or unknown takes the sandstone outcrop; nothing
      throws without art.
- [ ] Every golden dressing entry draws at its point; dunes sort under bodies; two clients plant the
      same plan.
- [ ] The ten keys name desert-kit looks; with the kit unbaked they draw the art loader's stand-in.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/render/world/fieldLook.ts` + test
- `game-client/src/render/world/fieldDressing.ts` + test (kind table), a new `sandsDressing.ts` (golden reader) + test
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: wire the golden dressing in, look setup only)
- `game-client/src/render/art/sceneArt.ts`
- the lore table beside `src/ui/loreCopy.ts` (looks only)

## Blocked By

- I-RSRDG-2: the golden and the kinds. I-RSRDG-3: the client knows `ashmar_sands`.
- ~~I-JMQ16-7: walls drawn as they arrive.~~ (dropped 2026-12-05: walls arrive whole once per arrival, FS-JMQ16 Amendment 2026-12-05, and the field scene already draws them once; nothing here waits on I-JMQ16-7). I-X2F2H-12: kind-first wall dressing on the client.

## Spec Reference

FS-RSRDG §E R32; User Stories 3–5, 10; Acceptance Criteria (client) the Sands-look bullet and the
Sands half of the dressing bullet; Edge States (unbaked art, unknown kind).

## TDD Approach

- RED: `fieldLook("ashmar_sands")` luminance against the Meadows'. GREEN: the look.
- RED: the kind table and the golden reader. GREEN: the dressing.
