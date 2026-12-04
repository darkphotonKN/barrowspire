---
id: I-8RZ51-35
status: done
implements: FS-8RZ51
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RZ51 slice 35: the gear overlay's gold line is read again when a reset lands (game-client)"
---
Implements FS-8RZ51 §Change: Reset price by points spent, §P-D (P16)

**Author: agent.** Client only, no new endpoint and no new socket message: the read is the one
FS-7TGZ3 already makes (`GET /api/wallet/account` through `PurseReader`, `HubGear.refreshPurse`).
FS-7TGZ3 carries a stub pointing at this Change.

## Files it expects to touch

- `game-client/src/scenes/HubScene.ts`: `seePassives`, where a waiting reset is seen landed
  (the card closed, "Your points are returned."): say so to the gear piece
- `game-client/src/ui/gearPieces.ts`: read the purse again on that word, beside the mailbox
  Take's (`hub.refreshPurse()`, FS-7TGZ3 R9)
- whatever carries the word from the town to the UI scene's gear piece, following the mailbox
  Take's precedent (a counter in a store the piece watches) or the existing typed interface
  between the world and the UI scene (ADR-0084–0086); no new request shape if a store will do
- tests beside each (`HubScene.test.ts`, the gear pieces' test)

## What to Build

On the state that ends a waiting reset as landed, the hub's gear overlay reads its purse line
again, open or closed, exactly as after a mailbox Take that carried gold. A refusal, a lapsed
wait, and a state with empty ranks while no reset waits read nothing. A failed read shows "—"
as any other. The reset card itself shows no gold.

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: Reset price by points spent §Acceptance Criteria, "Client": the state
      that lands a waiting reset reads the purse line once more, with the gear overlay open and
      with it closed; a refusal, a lapse and a state with empty ranks while no reset waits read
      nothing.
- [ ] The read is `PurseReader.refresh` through `HubGear.refreshPurse`; no new API client method
      and no change under `src/api/generated`.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` green.

## Blocked By

None.

## Spec Reference

FS-8RZ51 §Change: Reset price by points spent: P16, §Edge States (the gold line's read fails, the
gear panel closed when the reset lands). User story 9. FS-7TGZ3 R8, R9, R12.

## TDD Approach

- RED: a waiting reset, then a state with empty ranks: the gear piece's purse is read once.
- GREEN: the word from `seePassives` to the gear piece.
