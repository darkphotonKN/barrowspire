---
id: I-8RZ51-28
status: done
implements: FS-8RZ51
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RZ51 slice 28: the Confessor becomes a function NPC, amber nameplate and the generic sigil (game-service map, game-client)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §U-E (U30), §API surface (NPC)

**Author: agent; server lane by the charter for the map entry.** The marker only; his card is
slice 29.

## Files it expects to touch

- `game-server/game-service/internal/components/npc.go`: `NPCFunctionConfessor = "confessor"`
- `game-server/game-service/internal/game/hub_map.go`: the fixed-resident entry gains a function,
  set for the Confessor alone, his place, look and facing unchanged
- `game-server/game-service/internal/game/hub_map_test.go`: fixed residents' function `""` except
  him by name; FS-MRZH7's clearance test over every NPC with a function (town golden unchanged)
- `game-client/src/types/gameState.ts`: `NPCState["function"]` gains `"confessor"`
- `game-client/src/render/art/hubFolk.ts` and its test: `FUNCTION_NPC_SHEETS.confessor =
  "folk_confessor"`
- the client's NPC marker tests (where FS-MRZH7's amber nameplate and sigil and the Quartermaster's
  over-roof marker are tested; find by `markerFunction`)

## What to Build

The Confessor carries function `confessor` on the wire. The client draws him in `folk_confessor`
with the amber function nameplate at 13 px and the existing generic sigil, the marker over the
chapel's roof while his body hides under it. No new baked art. Until slice 29, talking to him still
opens his telling (no `NPC_DIALOGUE` entry yet).

## Acceptance Criteria

- [ ] The Confessor's NPC carries function `confessor`, appearance `confessor`, at his current
      place; every other fixed resident's function is still `""`; the town golden is unchanged.
- [ ] FS-MRZH7's clearance test covers him.
- [ ] He draws with the amber nameplate, the generic sigil and `folk_confessor`; his marker shows
      over the chapel's closed roof.
- [ ] `make test` in game-service; `npm test`, `npm run lint`, `npm run lint:fence`,
      `npx tsc --noEmit` in game-client, all green.

## Blocked By

None.

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor: U30, §Acceptance Criteria "Confessor (game-service
map)" and the client's first line. User story 2.
