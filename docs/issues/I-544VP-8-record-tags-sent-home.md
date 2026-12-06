---
id: I-544VP-8
status: done
implements: FS-544VP
blocked_by: []
labels: [ready-for-agent]
title: "FS-544VP slice 8: the settlement record tags a sent item \"Sent home\" (game-client)"
---
Implements FS-544VP §E R32–R33 (the record's `sent_home`)

**Lane: agent (AFK).** Wire per FS-544VP §D R24; fixtures in tests.

## What to Build

- The record's carried `ItemState` gains `sent_home?: boolean` (`src/ui/settlement.ts` parsing).
- `SettlementRecord.ts` draws a small "Sent home" tag beside such an item among the carried ones,
  in the record's existing style and tokens, on both outcomes (a dead delver's record shows it).

Expected files: `game-client/src/ui/settlement.ts`, `game-client/src/ui/SettlementRecord.ts`, tests
beside them. No overlap with slices 6 and 7 beyond reading `ItemState`.

## Acceptance Criteria

- [ ] A carried item with `sent_home: true` shows the "Sent home" tag; others do not.
- [ ] A `died` record with a sent item lists it under carried with the tag.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-544VP §E R32–R33, §D R24; user story 19.
