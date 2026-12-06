---
id: I-94CK3-14
status: done
implements: FS-94CK3
blocked_by: [I-94CK3-4, I-6J5F3-1, I-6J5F3-2]
labels: []
title: "FS-94CK3 slice 14: the Barrens' nine lore objects and the Gatewarden's shade, a translucent talk-only resident at the castle door (game-service + game-client)"
---
Implements FS-94CK3 §I (R46 the Barrens' nine, R47, R48 client wiring); Content: FS-6J5F3

**Lane: agent (AFK).** Mechanisms are FS-6J5F3's; this slice is content plus one optional alpha.
The shade's sheet is slice 16's bake: a stand-in draws until then.

## What to Build

- **Lore objects** (R46): `barrens_milestone`, `barrens_oath_stone`, `barrens_toppled_king`,
  `barrens_helm_cairn`, `barrens_banner`, `barrens_watchtower`, `barrens_letter`,
  `barrens_chapel_bell`, `barrens_wildflowers` at their reserved points in the Barrens' stamps (key +
  point); client lore table rows (look, line verbatim from §I's table), the headstone fallback for a
  look not yet baked.
- **The Gatewarden** (R47): a resident entry "Gatewarden" at (2 600, 2 820), talk only, never attacked
  or targeted, ≥ `ResidentSpawnClearance` from every spawn point; role "Shade of the gate"; its five
  passages in the resident lines table, the Elder's way.
- **Translucent** (R48): the client's resident table gains an optional alpha, unset for every other
  resident; the Gatewarden 0.7, its sheet through `BESPOKE_FOLK_SHEETS`.
- **Golden:** lore objects and the resident join `varnhold.golden.json`; if slice 5 has landed,
  update the client's lore-prop placement table in the same change.

## Acceptance Criteria

- [x] Every Barrens lore object is placed, keyed and answers with its line.
- [x] The Gatewarden stands at (2 600, 2 820), talks through his five passages, is never targetable
      or attackable, and clears every spawn point.
- [x] He renders at 70% alpha; every other resident's alpha is unchanged.
- [x] `make test` in game-service; `npm test` / lint / tsc in game-client: no new failures.

## Files expected to touch

- `game-server/game-service/internal/game/barrens_map.go` + test, `varnhold.golden.json` (generated)
- `game-client/src/ui/fieldLore.ts` + test (as I-6J5F3-1 lands it)
- `game-client/src/scenes/fieldResidents.ts` + test (as I-6J5F3-2 lands it), resident lines table
- `game-client/src/render/art/hubFolk.ts` (`BESPOKE_FOLK_SHEETS`)

## Blocked By

- I-94CK3-4: the Barrens and its reserved points.
- I-6J5F3-1: lore objects in fields.
- I-6J5F3-2: residents who talk.

## Spec Reference

FS-94CK3 §I R46–R48; D17; User Stories 2, 24–26; Acceptance Criteria (server) "every lore object …
the Gatewarden", (client) "the Gatewarden's passages … render translucent"; Edge State "Talking to the
Gatewarden mid-fight".

## TDD Approach

- RED: the Barrens' layout carries the nine keys; the resident is named "Gatewarden" at (2 600, 2 820). GREEN: the entries.
- RED: the resident table's Gatewarden row has alpha 0.7; Mosswick's has none. GREEN: the optional field.
