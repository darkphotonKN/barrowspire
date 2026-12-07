---
id: I-544VP-6
status: done
implements: FS-544VP
blocked_by: []
labels: [ready-for-agent]
title: "FS-544VP slice 6: the client draws the Altar of Transferring Light with its light and marks it on the minimap (game-client)"
---
Implements FS-544VP §E R26, R27, R33 (`transfer_altar`, `sent_home` parsing)

**Lane: agent (AFK).** Built against the wire FS-544VP §D pins; fixtures in tests, no server
needed.

## What to Build

- `gameState.ts`: run state `transfer_altar?: { entity_id; position }`; player state
  `sent_home?: boolean`.
- Draw it from the `transfer_altar` sheet (`lit`) at its position, depth-sorted as props, beside
  the hallowed altar's drawing (`render/world/respites.ts`, `sealLooks.ts`); a stand-in until
  I-544VP-5's sheet is in the manifest. Its fixed light from `transferLight` (`floorLights.ts`), in
  the hallowed altar candles' place in the light cap's drop order.
- A minimap mark once seen, named "Altar of Transferring Light" on hover (`minimapMarks.ts`,
  FS-310T5 §C–§D).
- It goes with its floor, as the hallowed altar does.

Expected files: `game-client/src/types/gameState.ts`, `src/render/world/respites.ts`,
`src/render/world/sealLooks.ts`, `src/render/world/floorLights.ts`, `src/ui/minimapMarks.ts`,
`src/scenes/BarrowspireScene.ts` (the drawing hook-up only), tests beside them. **Hotspot:**
`BarrowspireScene.ts` and `gameState.ts` are edited by the FS-36KZS and FS-2A6D8 client slices.

## Acceptance Criteria

- [x] The parser keeps `transfer_altar` and `sent_home`.
- [x] The altar draws at its position with its light; a stand-in when the sheet is absent.
- [x] The minimap marks it once seen, with its hover name.
- [x] It goes with its floor.
- [x] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None (I-544VP-5's art swaps in when it lands)

## Spec Reference

FS-544VP §E R26, R27, R33; user story 23.
