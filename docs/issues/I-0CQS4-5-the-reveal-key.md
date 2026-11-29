---
id: I-0CQS4-5
status: done
implements: FS-0CQS4
blocked_by: [I-R82P4-2]
labels: [ready-for-agent]
title: "FS-0CQS4 slice 5: hold Left Alt to outline every interactable in view, the way out included"
---
Implements FS-0CQS4 §F (R31-R38)

**Lane: AFK (game-client).** Client-only, no server change, no message sent. **Hotspot:**
`BarrowspireScene.ts` (shared with FS-R82P4 and others): keep the logic in its own modules.

## What to Build

- A pure `revealTargets(state, cell)` (Phaser-free, like `aimInteractables.ts`): every
  interactable of §F R33 that can still be worked, each with its id, kind and drawn place: shut
  containers and open ones still holding items (any kind, through `placedKind`), doors, the switch,
  the escape door, the stairs, the shut gate, levers and the bridge lever still up, unlit braziers,
  the stair key, lore pieces (mural, shrine, and any lore kind, so slice 8's `wall_clue` needs no
  change here), detected shut secret doors (and any secret barrier kind slice 7 adds), the tome and
  the altar, the hallowed altar while prayable, the merchant, living peaceful encounter NPCs, shut
  cages and their keys, draughts, and **the way out** (`way_out`, from I-R82P4-2). Never plates,
  blocks, traps, the fountain.
- In view: on the camera, and on a floor with regions in a region the exploration says is
  `visible`; on a floor without regions, on the camera.
- The outline look in its own module (`render/world/revealLook.ts`): a thin `palette.interactable`
  outline round each sprite's drawn shape, or round a barrier's cells.
- The key: `AltLeft` held (by `KeyboardEvent.code`, an event, never an added Phaser key), Right Alt
  ignored, not rebindable; the browser's Alt default prevented in the run scene; cleared on blur,
  hidden, the menu opening, chat taking the keyboard, a floor change and the scene stopping; shows
  again only on a fresh press. Outlines follow each new state. Nothing else about input changes.
- The controls panel row: "Hold Left Alt" / "Show what you can use".

## Files expected

- `game-client/src/scenes/revealTargets.ts` (new) + `revealTargets.test.ts`
- `game-client/src/render/world/revealLook.ts` (new) + test; a small drawn set beside it if needed
- `game-client/src/scenes/runActions.ts` (the key's entry), `game-client/src/ui/controlsPanel.ts` (+ test)
- `game-client/src/scenes/BarrowspireScene.ts` (bind, clear, draw per state) + `BarrowspireScene.test.ts`
- Not expected: any server file, `types/gameState.ts` beyond what I-R82P4-2 added, the field or hub scenes

## Acceptance Criteria

- [ ] `revealTargets` lists each §F R33 kind when it can be worked and leaves out plates, blocks,
      traps, the fountain, open empty containers, levers down, open secret doors.
- [ ] A state with `way_out` lists it.
- [ ] Held Left Alt outlines, in `palette.interactable`, what is listed on the camera in a visible
      region; nothing in an explored or unexplored region; on a floor of buildings all on camera.
- [ ] Letting go, blur, the menu, chat focus and a floor change clear the outlines; Right Alt does
      nothing; no socket message is sent.
- [ ] The controls panel lists the key.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-R82P4-2 (`way_out` on the client state and the way out's drawn set)

## Spec Reference

FS-0CQS4 §F R31-R38; user stories 19-25; Edge States: held through a floor change, blackout and
fog, dead or escaped, a server from before this FS.

## TDD Approach

- RED: `revealTargets` on a fixture state with a shut chest, an open empty sack, a lever down and a
  `way_out` returns the chest and the way out only.
- GREEN: the pure list, then the look, then the scene's key.
