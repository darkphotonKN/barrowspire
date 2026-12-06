---
id: I-T1V3G-1
status: done
implements: FS-T1V3G
blocked_by: [I-X2F2H-12]
labels: []
title: "FS-T1V3G slice 1: the hub's west gate leads to the hand-laid Forlorn Fen and the Forest is gone (game-service + game-client wiring)"
---
Implements FS-T1V3G §A, §F (R36–R38, R40)

**Lane: agent (AFK).** The foundation slice: the Fen's whole map as layout data, behind the hub's
re-pointed west gate, with the Forest removed end to end. Later slices add to `fen_map.go`
(lore, the hut, patrols) and give it its look and its own dead.

> Coordination: uses the shared stamp type (`internal/game/field_stamps.go`) and the keep-out
> `dressing` kind that I-X2F2H-12 lands; add `ruin` as one more value of that optional string, never
> a second mechanism. `field_place.go` is a hotspot (FS-JMQ16, FS-6J5F3, FS-THHST, X2F2H slices
> all extend it): keep this slice's change there to `FieldPlaces()` and the removed Forest id.

## What to Build

1. **The Fen place** (R1–R3): `FieldForlornFen = "forlorn_fen"`, `ForlornFen()` in a new
   `internal/game/fen_map.go`, 4 000 × 3 200 (`constants.FenMapWidth/Height`), the entrance on the
   east edge at mid-height, arrival 140 px in. `FieldPlaces()` takes no layout and returns the
   Meadows and the Fen.
2. **The layout from stamps** (R2, R4, R5, R7–R10): every region of R5 laid from placed stamps;
   bog water keep-outs carry `dressing: "water"`, the chapel ruin's `dressing: "ruin"`, dead
   stands none. 24 standard spawn points, 3 elite points (one per lurker pool), 4 chests
   restocking at 300 s. Reserve the hut island (R26) and the eleven lore points (R32) as empty
   ground clear of spawns; slices 6–7 fill them.
3. **The dressing golden** (R6): the layout carries the boardwalk strips (rect, axis), wisp points,
   grave-row and drowned-house dressing points; `TestForlornFen_DressingMatchesTheGolden` writes
   `game-client/src/render/world/fenDressing.golden.json` (with map size, entrance, arrival) and
   holds `fen_map.go` to it.
4. **Interim creatures**: the table is ghost 0.6 / plain zombie 0.4 and elite points roll from it
   (always elite) until slice 2 lands the Fen's own dead. Band 8–12, stat 0.75, drop 0.5, respawn
   60 s (`FenRespawnDelay` as the place's `RespawnDelay`), `FieldEliteRolled`, barrow prefixes (R13, R17).
5. **The gate** (R36): the hub gate at (40, 580) gets `GateDestinationFen = "fen"`, same arrival.
6. **Server removal** (R37): `forest_map.go`, `forest_population.go`, `ForlornForest()`,
   `FieldForlornForest`, `GateDestinationForest`, the `Forest*` population constants, the boot's
   `levelgen.Generate` call, `WithBootSeed` and `bootOptions.seed/forestParams`; their tests
   removed or retargeted at the Fen. Keep `internal/levelgen`, `levelgen.ForestParams`,
   and the `zombie` / `ghost` archetypes. (Corrected 2026-12-06: `constants.ForestMap*` was never
   read and was deleted; FS-T1V3G R37 amended.)
7. **Client wiring** (R18, R36, R38): `FieldId` names `forlorn_fen` (no `forlorn_forest`);
   `FIELD_SIZE.forlorn_fen` 4 000 × 3 200; `FIELD_IDS` `fen` → `forlorn_fen`; the gate unions
   (`GateState.destination`, `hubKeepOut` `GateDestination`) say `fen`; `FIELD_NAMES.fen` "The
   Forlorn Fen"; `PLACE_CARDS.field.forlorn_fen` (R39's words); `SCENE_ART.FieldScene.forlorn_fen`
   `["fodder"]` (corrected 2026-12-06: `forest` is resident, not a scene group; FS-T1V3G R28 amended); `FIELD_LOOKS.forlorn_fen` is the existing `FOREST_LOOK` as an interim
   (slice 4 replaces it). Every test fixture naming the Forest id is retargeted.

## Acceptance Criteria

- [ ] `FieldPlaces()` builds the Meadows and the Fen only (plus the dev room when on); boot never calls `levelgen.Generate`; no `forlorn_forest` or `GateDestinationForest` remains in game-service source.
- [ ] Fen size, entrance on the east edge, arrival outside the entrance range and clear of walls by `PlayerRadius`.
- [ ] Two `Layout()` calls are equal; mutating one does not change the next; built from placed stamps.
- [ ] Keep-outs ≤ 200; every keep-out inside the map; at least one `water` and one `ruin`.
- [ ] Flood fill (20 px grid, `PlayerRadius` clearance) from the arrival reaches every open sample, every spawn point, chest, reserved lore point and the hut island's door side; every boardwalk strip's ends open onto walkable ground.
- [ ] 24 standard + 3 elite spawn points and 4 chests; spacing 220, 400 from arrival, clear of walls, none in the reserved hut island's clearance.
- [ ] The golden test passes and the JSON is the one it writes.
- [ ] Serializer: a Fen water wall sends `dressing: "water"`, a ruin wall `"ruin"`, a stand wall nothing.
- [ ] `enter_field { field: "forlorn_fen" }` at the west gate seats the player at the Fen arrival; `forlorn_forest` is refused `unknown_field`.
- [ ] Client: walking into the west gate (labelled "The Forlorn Fen") sends `forlorn_fen`; the Fen draws at 4 000 × 3 200 with the interim look; no `forlorn_forest` key in client source.
- [ ] `make test` (game-service) and `npm test`, lint, `npx tsc --noEmit` (game-client): no new failures.

## Files expected

- `game-server/game-service/internal/game/fen_map.go` + `fen_map_test.go` + `fen_golden_test.go` (new; **hotspot** for slices 6, 7, 9)
- `game-server/game-service/internal/game/field_stamps.go` (only generic stamps; **shared** with the zone FSs)
- `game-server/game-service/internal/game/field_place.go` (**hotspot**), `monster_tuning.go` (Fen constants; **hotspot**), `hub_map.go`, `internal/components/gate.go`
- `game-server/game-service/internal/game/forest_map.go`, `forest_population.go` + tests (deleted)
- `game-server/game-service/internal/gameserver/fields.go`, `forest_boot_test.go` (retargeted), `hub_gates_test.go`, `internal/serializer/gate_test.go`, `internal/game/gate_test.go`, `hub_map_test.go`
- `game-server/game-service/common/constants/game.go` (Fen map size)
- `game-client/src/render/world/fenDressing.golden.json` (written by the Go test)
- `game-client/src/assets/types/client.ts`, `src/types/gameState.ts`, `src/scenes/hubGates.ts`, `src/render/world/hubKeepOut.ts`, `src/scenes/FieldScene.ts` (`FIELD_SIZE`; **hotspot**), `src/render/world/fieldLook.ts`, `src/render/art/sceneArt.ts`, `src/ui/placeCard.ts`, and the tests naming the Forest id

## Blocked By

I-X2F2H-12 (FS-X2F2H §Change: A sprawling Meadows §J: the shared stamp type and the `dressing`
kind on the wire). Not blocked by FS-JMQ16: nearness culling and sleep apply when they land.

## Spec Reference

FS-T1V3G §A R1–R10, §B R13, R17 (interim table), §F R36–R38, R40; stories 1–3, 8, 9, 15–17, 19, 21, 23, 25–27.

## TDD Approach

- RED: Fen size/entrance/arrival; the layout's equality and stamp origin; the keep-out budget; the flood fill; the spawn and chest counts and clearances; the golden.
- RED: `FieldPlaces()` has no Forest; the hub west gate's destination is `fen`; `enter_field forlorn_forest` → `unknown_field`.
- GREEN: `fen_map.go`, the gate, the removal, the client id and gate wiring.
