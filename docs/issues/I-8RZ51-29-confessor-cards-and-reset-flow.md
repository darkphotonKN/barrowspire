---
id: I-8RZ51-29
status: done
implements: FS-8RZ51
blocked_by: [I-8RZ51-26, I-8RZ51-28]
labels: [blocked]
title: "FS-8RZ51 slice 29: the Confessor's two cards, the price line and the reset from [Yes] (game-client)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §U-E (U31–U35, U37, U38), §API surface (reset, own state)

**Author: agent.** The client half of the reset.

## Files it expects to touch

- `game-client/src/types/gameState.ts`: `passive_reset_price?: number` on the own player state
- `game-client/src/assets/types/client.ts` (or wherever `spend_passive_point` is typed): the
  `reset_passive_tree { reset_id, price }` outbound message
- `game-client/src/scenes/HubScene.ts`: the `confessor` entry in `NPC_DIALOGUE` (or a module beside
  `game-client/src/ui/townLines.ts` it imports), the second card, the wait, the notice
- `game-client/src/ui/npcDialogue.ts` / `uiSceneDialogue.ts` and tests, only if the card needs a
  disabled actionable choice or a redraw-with-words it lacks today
- a small reset-commands module beside `game-client/src/ui/passiveTreeCommands.ts` (send, claim the
  refusal, read its `reason`) and its test
- tests beside each

## What to Build

His first card (role "Keeper of the chapel", the line, [Unlearn my path] [Farewell], no [Listen]),
[Unlearn my path] disabled with no ranks or no `passive_reset_price`. The second card: "Every path
unlearned has its price.", a blank line, "Price: N gold", [Yes] [No]; opening it mints a UUID reset
id. [Yes] sends `reset_passive_tree { reset_id, price }` once and waits: empty ranks close the card
with "Your points are returned."; a refusal redraws the card with the server's words, [Yes]
re-enabled (same id) only for `failed` and `purse_unanswered`; 10 s closes it. Refusals are always
claimed. No reset control on the tree overlay.

## Acceptance Criteria

- [ ] Every "Client" line of FS-8RZ51 §Change: A reset at the Confessor §Acceptance Criteria from
      "Talking to him opens U31's card" to "The tree overlay has no reset control".
- [ ] A test that two presses of [Yes] send one message, and that a `failed` refusal's retry carries
      the same `reset_id` while a reopened card carries a new one.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-8RZ51-26 (the action and `passive_reset_price` on the wire), I-8RZ51-28 (his function
`confessor`, the key of his card).

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor: U31–U35, U37, U38, §Edge States (double press, the tree
opened at once, disconnect while waiting, price changed, card open while a spend lands). User
stories 3–6, 13, 14, 20.
