---
id: I-8RZ51-34
status: done
implements: FS-8RZ51
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RZ51 slice 34: the Confessor's card at a price above 0, the price read as it opens and kept with its reset id (game-client)"
---
Implements FS-8RZ51 §Change: Reset price by points spent, §P-D (P14, P15, P17)

**Author: agent.** The card already shows whatever price the state says and already keeps one
price with one reset id (`passiveResetCommands.ts`), so this slice is expected to pin that with
tests at a price above 0 and correct the comments that say the price comes from the level; a
production change only if a test shows the behaviour missing. Client only: if it seems to need a
server change, say so and stop.

## Files it expects to touch

- `game-client/src/ui/passiveResetCommands.test.ts`: the price sent, and re-sent, at a price
  above 0
- `game-client/src/scenes/HubScene.test.ts`: the price card opening at the latest state's price;
  an open card keeping its price while the state's moves
- `game-client/src/types/gameState.ts`: the `passive_reset_price` comment (points spent, not the
  level)
- `game-client/src/scenes/confessorCards.ts`, `game-client/src/ui/passiveResetCommands.ts`,
  `game-client/src/scenes/HubScene.ts`: comments, and code only if a test fails

## What to Build

Tests that: with `passive_reset_price: 12` the price card reads "Price: 12 gold" and [Yes] sends
`{ reset_id, price: 12 }`; a state with a higher price between two openings makes the second
opening show and send the higher price under a new reset id; a state with another price while
the card is open leaves the card's price as it opened, and a second [Yes] after a `failed`
refusal re-sends the same id and the same price. Nothing else on the card changes: copy, reasons,
the 10 s wait, the disabled [Unlearn my path].

## Acceptance Criteria

- [ ] FS-8RZ51 §Change: Reset price by points spent §Acceptance Criteria, "Client", the first
      three lines.
- [ ] No comment in `game-client/src` still says the reset price is worked out from the level.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence` and `npx tsc --noEmit` green.

## Blocked By

None.

## Spec Reference

FS-8RZ51 §Change: Reset price by points spent: P14, P15, P17, §Edge States (a point spent while
the price card is open). User stories 2, 3.

## TDD Approach

- RED: a state with price 12, the price card opened, then a state with price 13 and a `failed`
  refusal: the second [Yes] sends price 12 with the first id.
- GREEN: expected to pass as written; if not, keep the offer's price with its id.
