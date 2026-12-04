---
id: I-8RZ51-36
status: open
implements: FS-8RZ51
blocked_by: [I-8RZ51-32, I-8RZ51-33, I-8RZ51-34, I-8RZ51-35]
labels: [blocked]
title: "FS-8RZ51 slice 36: browser check, the reset's price by points spent, the gold taken and the gold line, in the real game (HITL)"
---
Implements FS-8RZ51 §Change: Reset price by points spent, §Acceptance Criteria (browser check), §Edge States

**HITL.** The owner, in the game on the merged branch; agents never start the backends. Before
it: restart game-service, then the client. No migration, and character-service and
wallet-service are unchanged, but wallet-service must be running: gold now really moves. The
account needs a few gold in its purse.

This check takes over step 3 ("Price: 0 gold") and step 8 (the local `ResetGoldPerLevel` edit) of
I-8RZ51-31; the rest of I-8RZ51-31 stands.

## Steps

1. **The price is the points.** In town with N points spent (count them on the tree, P), talk to
   the Confessor, [Unlearn my path]: "Price: N gold" on its own line.
2. **It follows a spend.** [No], spend one more point on the tree, [Unlearn my path] again:
   "Price: N+1 gold".
3. **A specialization counts one.** On a character holding a specialization, the price still
   equals the points spent.
4. **Gold is taken once, and the line follows.** Open the gear panel and note the gold under the
   bag. With the panel still open, [Yes]: the card closes, "Your points are returned.", the tree
   shows every point unspent, and the gold under the bag drops by exactly the price without
   reopening the panel.
5. **Nothing spent.** Talk to him again: [Unlearn my path] is greyed out.
6. **Too little gold.** On an account holding less gold than the price: [Yes] says "Your purse is
   too light for this penance.", the gold and the tree are unchanged.
7. **Level does not matter.** Two characters of different levels with the same number of points
   spent read the same price.
8. **Optional, a stale card.** Open the price card, spend a point from the tree with the card
   still up (if the tree opens over it), then [Yes]: "The price has changed." [No], [Unlearn my
   path]: the new price.

## Blocked By

I-8RZ51-32, I-8RZ51-33, I-8RZ51-34, I-8RZ51-35.

## Spec Reference

FS-8RZ51 §Change: Reset price by points spent §Acceptance Criteria (browser check), §Edge States.
User stories 1–5, 8, 9.
