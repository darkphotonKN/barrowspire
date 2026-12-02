---
id: I-DQ0VV-6
status: done
implements: FS-DQ0VV
blocked_by: [I-DQ0VV-2, I-DQ0VV-4]
labels: [blocked]
title: "FS-DQ0VV slice 6: Destroy in a run sends destroy_item and waits for a state without the item (game-client)"
---
Implements FS-DQ0VV §E (Requirement 31), §C R22

**Lane: agent (AFK).** Client only; the action is slice 2's.

## What to Build

- `EquipmentHud.ts`: the confirm's Destroy callback marks the item destroying (faint, inert) and
  asks the world to send `destroy_item {item_entity_id}` (a world-play message, ADR-0085 Decision
  1: through the bridge's typed request, as equip is). Not told as a wear (`item_swap`).
- The run (`BarrowspireScene.ts`) answers the request by sending the message, and routes the
  `destroy_item` reply: `success: false` (any reason) clears the item's destroying mark with no
  notice; `success: true` needs nothing.
- `EquipmentHud`'s state reconcile: a state without the item ends its destroying mark (it is gone);
  the run's end drops every mark.
- `FieldScene.ts` sends and routes it the same way: a field world destroys too. *(Amended
  2026-12-02, owner, FS-DQ0VV R36; was: "No trash in a field (slice 3); `FieldScene` needs no
  answer.")*

Expected files: `game-client/src/ui/EquipmentHud.ts` (+ test), `game-client/src/ui/uiSceneGear.ts`,
`game-client/src/ui/uiBridge.ts` (the request kind), `game-client/src/scenes/BarrowspireScene.ts`
(+ test). **Hotspots:** `BarrowspireScene.ts`; shares `uiSceneGear.ts` with slice 5.

## Acceptance Criteria

- [ ] Destroy in a run or a field world (amended 2026-12-02) sends exactly one `destroy_item` with the item's entity id; the item draws faint until a state without it, then it is gone.
- [ ] A `destroy_item` refusal (`not_in_run` or `item_not_found`) draws the item as before, with no notice.
- [ ] The run's end clears a pending mark; no `item_swap` plays for a destroy.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` pass.

## Blocked By

I-DQ0VV-2, I-DQ0VV-4

## Spec Reference

FS-DQ0VV §E R31, §C R22, §Edge States ("Destroy pressed, then the player dies", "pending pickup",
"Disconnect with a run destroy in flight"); user stories 2, 15, 18, 26.

## TDD Approach

- RED: an EquipmentHud test where Destroy sends one `destroy_item` and the item stays faint until a state without it.
- GREEN: the callback and the reconcile; then the scene's reply routing.
