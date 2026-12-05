---
id: I-8RZ51-31
status: open
implements: FS-8RZ51
blocked_by: [I-8RZ51-25, I-8RZ51-26, I-8RZ51-27, I-8RZ51-28, I-8RZ51-29, I-8RZ51-30]
labels: [blocked]
title: "FS-8RZ51 slice 31: browser check, a reset at the Confessor in the real game (HITL)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §Acceptance Criteria (browser check), §Edge States

**HITL.** The owner, in the game on the merged branch; agents never start the backends. Before it:
run character-service's new migration, restart character-service and game-service, then the
client.

*(Amended 2026-12-02, FS-8RZ51 §Change: Reset price by points spent: once that Change is merged,
step 3's price reads the points spent, not 0, [Yes] in step 4 takes that gold, and step 8 no
longer applies (`ResetGoldPerLevel` is gone). The price and the gold are checked in I-8RZ51-36.)*

## Steps

1. **Find him.** In town, the Confessor in the chapel wears the amber nameplate and the sigil, and
   the marker shows over the roof from outside.
2. **His card.** Talk to him: "Keeper of the chapel", his line, [Unlearn my path] [Farewell].
   With a fresh character (nothing spent), [Unlearn my path] is greyed out.
3. **The price.** With ranks spent, [Unlearn my path] turns to "Every path unlearned has its
   price." and, on its own line below, "Price: 0 gold". [No] goes back to the first card.
4. **The reset.** On a character holding a specialization: [Yes]. The card closes, "Your points
   are returned." shows, and from the same moment the tree (P) shows every point unspent, the
   Passives group is empty, key 3's slot is gone, the title is gone, the look is the base class
   and the aura is gone. HP/mana bars drop without wounding.
5. **A friend sees it.** A second browser in the party sees the title, look and aura go.
6. **Queued.** Queue for a run, then try: "Leave the queue to reset." Leave the queue: it works.
7. **Spend again.** Spend points right after: they take, and survive a reconnect.
8. **Optional, the charge (local only, never committed).** Set `ResetGoldPerLevel` to a small
   non-zero rate locally, restart game-service: the card shows level × rate, [Yes] takes it from
   the gear panel's gold once; with too little gold, "Your purse is too light for this penance."
   and nothing changes. Revert the constant.

## Blocked By

I-8RZ51-25 to I-8RZ51-30.

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor §Acceptance Criteria (browser check), §Edge States.
User stories 1–15, 17–18.
