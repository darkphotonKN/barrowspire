---
id: I-9TR4A-5
status: done
implements: FS-9TR4A
blocked_by: []
labels: [ready-for-agent]
title: "FS-9TR4A slice 5: the client draws the locked reliquary and its key, Pick the Lock aims at it, the force bar and key line"
---
Implements FS-9TR4A §F (R38 reliquary and key, R39 locked_chest, R40, R41), against §E R31, R32, R34, R35

**Lane: AFK (game-client).** No server change: the wire is pinned in FS-9TR4A §E, so this slice is
built and tested against fixtures and needs slices 1-2 only for a live run. **Hotspot:**
`BarrowspireScene.ts` and `types/gameState.ts` (I-R82P4-2, I-T60CR-8). Keep the logic in its own
modules.

## What to Build

- **Types:** `ContainerState.locked?`, `SealPieceKind` gains `reliquary_key` (and `winch`, for slice 6
  to draw), `ClientGameState.reliquary_key_carried?`, `TimedTargetKind` gains `force`.
- **Looks (R38):** a new `render/world/challengeLooks.ts` holding the locked reliquary (the chest's
  look, iron tint while `locked`) and the reliquary key (the stair key's look, brass tint). The chest
  and seal-piece renderers read them from there. No new art.
- **Aim (R39):** `AimTargetKind` gains `locked_chest`. `aimInteractables` names a shut locked
  container `locked_chest` and never `chest`. Pick the Lock's `targets` become `["cage",
  "locked_chest"]` in `data/classBooks.ts`.
- **E (R40):** the key by the seal-piece reach, a locked reliquary by the chest reach (sends
  `interact`, as any chest).
- **Lines (R41):** "Forcing…" for `force` in `ui/openBar.ts`. A transition line module (or a case in
  `ui/sealLines.ts`) gives "A small iron key. Some lock on this floor wants it." (tone `waiting`) when
  `reliquary_key_carried` turns true against the previous broadcast, never on a baseline.

## Files expected

- `game-client/src/types/gameState.ts` (+ test)
- `game-client/src/render/world/challengeLooks.ts` (new, + test), `render/world/chest.ts`,
  `render/world/seal.ts` or `sealLooks.ts` (read the key's look; do not move existing looks)
- `game-client/src/data/classBooks.ts`, `scenes/aimInteractables.ts` (+ test)
- `game-client/src/ui/openBar.ts` (+ test), `ui/challengeLines.ts` (new, + test) or `ui/sealLines.ts`
- `game-client/src/scenes/BarrowspireScene.ts` (wire the line module, if new)
- Not expected: baked art, sheets, the gallery's contact sheets

## Acceptance Criteria

- [ ] A chest with `locked` draws with the iron tint, and the same chest without it draws plain.
- [ ] A `reliquary_key` piece draws the stair key's look tinted. Taken (absent), it is gone.
- [ ] Pick the Lock aims at a locked chest and a shut cage. Far Hand does not aim at a locked chest
      but still aims at a plain shut one.
- [ ] E in reach of the key or the locked chest sends `interact` with its `entity_id`.
- [ ] The open bar reads "Forcing…" for `target_kind: "force"`.
- [ ] The key line plays once on a false→true transition and not on a first broadcast already
      carrying it.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None (the wire is pinned in the FS)

## Spec Reference

FS-9TR4A §F R38-R41 (reliquary parts), §E R31, R32, R34, R35. User stories 3-7, 26. Edge States: a
client from before this FS.

## TDD Approach

- RED: `aimInteractables` on a state with a locked chest yields one `locked_chest` and no `chest`.
  The line module given (false, true) yields the line, and (baseline true) none.
- GREEN: the types, the looks module, then aim, bar and line.
