---
id: I-T60CR-8
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-3, I-T60CR-7]
labels: [ready-for-agent]
title: "FS-T60CR slice 8: the pouch counter beside the potion square on the run HUD"
---
Implements FS-T60CR §F R26, R31

## What to Build
- `src/types/gameState.ts`: `run_currency?: {gold, diamonds, fulgurite}` on the own player state.
- A pure view (e.g. `src/ui/pouchCounter.ts`): gold always (0 included); a diamond or fulgurite count
  only while above 0; hidden in the hub and the fields and once the player has died or escaped; a
  state without `run_currency` reads as 0.
- Drawn beside the ability bar's potion square (FS-Q18Q3), with slice 7's icons, through the ability
  bar's layout. Canvas palette tokens only. Copy says "pouch", never "purse".

Files: `game-client/src/types/gameState.ts`, `src/ui/pouchCounter.ts` (+ test), `src/ui/AbilityBar.ts`,
`src/ui/abilityBarLayout.ts` (+ test), `src/ui/abilityBarTip.ts` if the counter gets a tip.

## Acceptance Criteria
- [ ] In a run the counter shows the gold icon and the pouch's gold beside the potion square, 0 included
- [ ] A gem icon and count appear only while that count is above 0
- [ ] Hidden in the hub, the fields, and once dead or escaped
- [ ] A state without `run_currency` shows 0
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass

## Blocked By
I-T60CR-3 (the wire field), I-T60CR-7 (the icons)

## Spec Reference
FS-T60CR §F R26, R31. User stories 5, 6.

## TDD Approach
- RED: the view for `{gold: 0, diamonds: 1, fulgurite: 0}` in a run shows gold 0 and one diamond mark, no fulgurite
- GREEN: the pure view, then the layout slot
