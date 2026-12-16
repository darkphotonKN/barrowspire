---
id: I-R1SG7-4
status: open
implements: FS-R1SG7
blocked_by: []
labels: [ready-for-agent]
title: "FS-R1SG7 slice 4: the town of Ain Veshan as a field place, gateless: layout, ground patches, residents (cap to 8), lore objects and golden (game-service)"
---
Implements FS-R1SG7 §A, §C, §D, §E

**Lane: agent (AFK), game-service by the charter. `/code-review` on.** No HTTP, RPC, proto,
migration or WebSocket field; nothing under `internal/matchmaker` or `internal/match_queue`.

## What to Build

- **The place (§A R1–R5):** `FieldAinVeshan = "ain_veshan"`, `constants.AinVeshanMapWidth/Height`
  (3200 × 2400), `AinVeshan()` in a new `internal/game/ain_veshan_map.go`, a fixed `LayoutProvider`
  laid fresh from stamps on every call, added to `FieldPlaces()`. **No gates yet** (the pair is
  I-R1SG7-5); `Origin` (1600, 240). Empty creature table, no level band, no factors.
- **New dressing kinds (§C R10):** `fountain`, `shrine`, `shaft`, `dovecote` in `components/wall.go`.
- **Ground patches (§C R11):** `FieldGroundPatch` (rect + look, `paving` | `tilled`) and
  `FieldLayout.Ground`, offset by `LayStamps`; never an entity, never sent.
- **The layout (§C R9–R14)** at the FS's starting points: the `paving` plaza, the fountain, shrine,
  shaft and dovecote keep-outs, two `water` channel runs with 120 px crossing gaps, about 16 palms,
  four `tilled` plots, seven 240 × 240 huts (doors facing the plaza, the hub's own wall cut), and
  `crops` / `reeds` / `scrub` dressing (at most 120). Stamps where a piece repeats (a channel run, a
  plot with its crops), in `field_stamps.go` if shared, else the map file.
- **Residents (§D R17–R19):** the five of the table, talk-only, ids frozen; **`MaxFieldResidents = 8`**
  replaces the `<= 1` in `TestFieldLayouts_AtMostOneTalkOnlyResident` (supersedes FS-6J5F3 R13); the
  `FieldLayout` comment follows. Other fields' content unchanged.
- **Lore objects (§E R20):** the six keys at their points, two inside their huts.
- **Golden (§C R15):** `ain_veshan_golden_test.go` writes map size, ground patches and dressing to
  `game-client/src/render/world/ainVeshan.golden.json` (reuse `dressingGolden`, extended with a
  `ground` list only for this file) and holds the layout to it; `-update` rewrites it.
- **Budgets and tests (§C R16):** declare 120 in `fieldWallBudgets`; the FS-6J5F3 §D placement tests
  run over the town (they iterate `FieldPlaces()`); a town test for the reach flood from the origin to
  every lore object, resident, hut door and plot, the fountain's 60 px clear ring, no spawns of any
  kind, and the dressing budget.
- `game-service/CONTEXT.md` already has **Ground patch**; keep code names to it.

## Acceptance Criteria

- [ ] An `ain_veshan` channel builds at boot, 3200 × 2400, with no gates; two channels hold equal, unshared layouts.
- [ ] No spawn point, elite point, camp, patrol, boss, dormant slot, chest or personal container; empty creature table.
- [ ] One fountain, shrine, shaft and dovecote keep-out with their kinds; two channel runs of `water` with crossing gaps; ~16 palms.
- [ ] One `paving` and four `tilled` ground patches, offset by `LayStamps`; no other field lays any; none is an entity.
- [ ] Seven huts walled by the hub's cut; `hub_town_golden_test.go` passes without `-update`.
- [ ] Five residents per §D R17; `MaxFieldResidents` is 8 and every other field lays the one it did; NPC ids unique.
- [ ] Six lore objects per §E R20; FS-6J5F3 §D R25–R31 tests pass over the town.
- [ ] Every lore object, resident, hut door and plot reachable from (1600, 240); the fountain's ring open; ≤120 walls built; ≤120 dressing.
- [ ] `TestAinVeshan_MatchesTheGolden` holds `ainVeshan.golden.json`; the file is written by `-update`.
- [ ] `make test`, `make lint`, `make check` green in `game-server/game-service`.

## Files expected to touch

- `game-server/game-service/internal/game/ain_veshan_map.go` + `ain_veshan_map_test.go` (new)
- `game-server/game-service/internal/game/ain_veshan_golden_test.go` (new), `ashmar_sands_golden_test.go` (only if the golden type is shared there)
- `game-client/src/render/world/ainVeshan.golden.json` (new, generated)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**: id, `FieldGroundPatch`, `FieldPlaces`, the comment)
- `game-server/game-service/internal/game/field_stamps.go` + test (`LayStamps` offsets ground patches; any shared stamp)
- `game-server/game-service/internal/game/field_layout_test.go` (the cap), `field_place_test.go` (wall budget)
- `game-server/game-service/internal/game/field_residents.go` (`MaxFieldResidents`)
- `game-server/game-service/internal/components/wall.go` (four kinds)
- `game-server/game-service/common/constants/game.go` (map size)

## Blocked By

None.

## Spec Reference

FS-R1SG7 §A R1–R5, §C R9–R16, §D R17–R19, §E R20; User Stories 5–8, 10–17, 20–24, 32, 35, 36.

## TDD Approach

- RED: `TestAinVeshan_IsBuiltAtBootWithNoSpawns`, then the cap test at 8 with a 9-resident fixture failing.
- GREEN: the place, then the layout piece by piece, each placement test going green; the golden last.
