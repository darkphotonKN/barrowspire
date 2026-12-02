---
id: I-DQ0VV-5
status: done
implements: FS-DQ0VV
blocked_by: [I-DQ0VV-1, I-DQ0VV-4]
labels: [blocked]
title: "FS-DQ0VV slice 5: Destroy in town sends the REST delete and shows its answer (game-client)"
---
Implements FS-DQ0VV §D (Requirements 29–30), §C R22

**Lane: agent (AFK).** Client only; the endpoint is slice 1's.

## What to Build

- `HubGear.ts`: the confirm's Destroy callback sends `destroyItemInstance(character, id)` through
  the existing `send` (one change at a time, the busy status line while in flight). The item is
  marked destroying on the overlay (faint, inert; slice 3's API), not removed, until the answer.
  It is not a wear or move: `gearChanged` (FS-AND39 R7 `item_swap`) is not told for it.
- Answers (R30), by `ApiError.code`, never `detail`:
  - `204`: the item leaves the local bag; no reload; no notice. In forge mode, a laid item that was
    destroyed empties the anvil silently.
  - `404 · NOT_FOUND`: no notice; reload.
  - `400 · ITEM_NOT_AVAILABLE`: "A listed item cannot be destroyed."; reload.
  - anything else: "Could not change your gear."; reload.
- The town's `HubGear` port wiring in `uiSceneGear.ts`, if the callback needs it.

Expected files: `game-client/src/ui/HubGear.ts` (+ test), `game-client/src/ui/uiSceneGear.ts`,
`game-client/src/ui/forge.ts` only if the anvil's emptying needs a helper.
**Shares** `uiSceneGear.ts` with slice 6: land one before the other, or rebase.

## Acceptance Criteria

- [ ] Destroy in the hub calls the delete once with the character and the instance id; the item is drawn faint until the answer; other changes are ignored meanwhile.
- [ ] `204` removes it with no reload and no notice; a laid anvil item empties the anvil.
- [ ] `404` reloads with no notice; `ITEM_NOT_AVAILABLE` shows the listed line and reloads; any other failure shows "Could not change your gear." and reloads.
- [ ] No `item_swap` for a destroy.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint` pass.

## Blocked By

I-DQ0VV-1, I-DQ0VV-4

## Spec Reference

FS-DQ0VV §D R29–R30, §C R22, §Edge States ("Two tabs, one item", "Listed from another tab", "Forge
mode, the laid item destroyed"); user stories 1, 18, 27.

## TDD Approach

- RED: a HubGear test where Destroy on a bag item calls the fake api's delete and, on resolve, the bag no longer holds it and the load was not called again.
- GREEN: the callback through `send`, then the refusal table.
