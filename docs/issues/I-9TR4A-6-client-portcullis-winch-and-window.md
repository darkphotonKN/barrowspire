---
id: I-9TR4A-6
status: done
implements: FS-9TR4A
blocked_by: [I-9TR4A-5]
labels: [ready-for-agent]
title: "FS-9TR4A slice 6: the client draws the portcullis and the winch, Heave aims at it, the winch window on the HUD"
---
Implements FS-9TR4A §F (R38 portcullis and winch, R39 portcullis, R40, R41 portcullis_shut, R42), against §E R32, R33, R37

**Lane: AFK (game-client).** Serial after slice 5: it shares `challengeLooks.ts`,
`aimInteractables.ts` and `gameState.ts`. Built against the pinned wire; slice 3 is needed only for
a live run.

## What to Build

- **Types:** `BarrierState.closes_in?`, barrier kind `portcullis`.
- **Looks (R38):** in `challengeLooks.ts`, the portcullis is the gate's look (`gate_x`/`gate_y`, shut
  or open) tinted iron, and the winch is the lever's look tinted dark iron, up or down by `active`.
  The seal renderer reads them for those kinds.
- **Aim (R39):** `AimTargetKind` gains `portcullis`. `aimInteractables` takes `barriers` and names a
  shut portcullis at the middle of its cells. Heave's `targets` become `["stone_block",
  "portcullis"]`.
- **E (R40):** the winch by the seal-piece reach, the portcullis by the barrier reach, as the gate.
- **Lines (R41):** `portcullis_shut` gives "The portcullis will not lift by hand. A winch,
  somewhere." (add it to the reply reasons the seal lines read).
- **Window (R42):** while any barrier carries `closes_in`, the shared countdown (FS-B3NDZ) shows "The
  portcullis holds." and the seconds left, as `ui/sealWindow.ts` does for the braziers, length taken
  from the first value seen. Gone when absent.

## Files expected

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/render/world/challengeLooks.ts` (+ test), `render/world/seal.ts`
- `game-client/src/data/classBooks.ts`, `scenes/aimInteractables.ts` (+ test)
- `game-client/src/ui/sealLines.ts` (+ test), `ui/winchWindow.ts` (new, + test, reusing
  `countdownBar`), the UI scene's HUD wiring
- `game-client/src/scenes/BarrowspireScene.ts` (hand barriers to the aim, the window to the HUD)

## Acceptance Criteria

- [ ] A `portcullis` barrier draws the gate's look tinted, shut or open by `open`.
- [ ] A `winch` piece draws the lever's look tinted, up or down by `active`.
- [ ] Heave aims at a shut portcullis and a stone block, and never at the gate, a secret door, a pit
      or an open portcullis.
- [ ] E in reach of the winch or the portcullis sends `interact` with its `entity_id`.
      `portcullis_shut` shows its line.
- [ ] With `closes_in` set, the countdown shows "The portcullis holds." and whole seconds, draining
      from the first value seen. Without it, nothing shows.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-9TR4A-5

## Spec Reference

FS-9TR4A §F R38-R42 (vault parts), §E R32, R33, R37. User stories 8, 9, 14, 26. Edge States: a
client from before this FS, Heave mid-window (the countdown goes).

## TDD Approach

- RED: the window clock given `closes_in` 19 then 9.5 shows 19 then 10 at half fraction, and given
  none shows nothing. `aimInteractables` with a shut portcullis barrier yields one `portcullis`
  at its middle.
- GREEN: the types, looks, aim, then the clock and the HUD wiring.
