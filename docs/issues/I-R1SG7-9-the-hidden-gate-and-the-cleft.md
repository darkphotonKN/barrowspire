---
id: I-R1SG7-9
status: open
implements: FS-R1SG7
blocked_by: [I-R1SG7-6]
labels: []
title: "FS-R1SG7 slice 9: the Sands' hidden gate draws nothing, and its cleft's cliffs as wild_cliff (game-client)"
---
Implements FS-R1SG7 §H R35–R36, R38

**Lane: agent (AFK). `/code-review` on.** Client only; the server's gate is an ordinary gate.

## What to Build

- **Hidden gate (R38):** a pure table of hidden gates by world and destination (in `scenes/fieldGates.ts`
  beside `gateKind` / `gateSign`), holding `ashmar_sands` → `ain_veshan`; `FieldScene.drawGates` skips
  a hidden gate: no signpost, no words, no ring, no pool. Crossing is unchanged. Check the field map
  (`ui/fieldMap.ts` `roadGaps`): the cleft, well inside the map, opens no edge gap; if it would, keep
  hidden gates out of it.
- **The cliffs (R35):** `SANDS_LOOK` dresses a `cliff` keep-out as a run of `wild_cliff` pieces along
  its rect's long side, standing tall; `desert_outcrop` stands in until `wild_cliff` is baked
  (I-J08ZC-1; the Sands loads `wilds_sandstone` from that slice).
- The heaped dunes need nothing new (the Sands' golden, rewritten by I-R1SG7-5).

## Acceptance Criteria

- [ ] `isHiddenGate("ashmar_sands", "ain_veshan")` is true and false for every other pair; a hidden gate draws no signpost, words, ring or pool (draw helper test); every other gate draws as before.
- [ ] The Sands' field map draws no edge gap for the cleft gate.
- [ ] A `cliff` keep-out plans a run of `wild_cliff` along its long side when baked, `desert_outcrop` when not.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/scenes/fieldGates.ts` + test
- `game-client/src/scenes/FieldScene.ts` (**hotspot**: `drawGates`)
- `game-client/src/render/world/fieldLook.ts` (**hotspot**: `SANDS_LOOK`'s `cliff`) and the keep-out dressing planner (`fieldDressing.ts`) + tests
- `game-client/src/ui/fieldMap.ts` + test, only if the edge-gap check needs it

## Blocked By

I-R1SG7-6 (`ain_veshan` in `FieldId`).

## Spec Reference

FS-R1SG7 §H R35–R38; User Stories 1–3, 27.

## TDD Approach

- RED: the hidden-gate table test, then the draw helper skipping it.
- GREEN: the table and the skip; then the `cliff` run.
