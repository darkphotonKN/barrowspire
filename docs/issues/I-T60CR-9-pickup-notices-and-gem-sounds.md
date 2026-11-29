---
id: I-T60CR-9
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-4, I-T60CR-7]
labels: [ready-for-agent]
title: "FS-T60CR slice 9: pickup notices from currency_plunder, and a diamond's and fulgurite's own sound and glint"
---
Implements FS-T60CR §F R27–R28, R31

## What to Build
- `SocketManager.ts` routes `currency_plunder {taker, gold, gem?, yours}` to the run scene.
- A pure copy module (e.g. `src/ui/currencyLines.ts`), lore voice, the client's words: taker gold,
  sharer share, taker gem, another's gem, gold and gem in one notice; gold 0 and no gem shows nothing.
  "pouch" for run gold, never "purse". No emoji.
- The notice shows as a run HUD notice, as the encounter notices do.
- Two code-synthesised recipes in `gameplaySfx.ts` / `gameplaySounds.ts`: a diamond find and a
  stronger fulgurite find. Gold plays no new sound. The notice's gem icon (slice 7) glints once, a
  fulgurite glint brighter and longer (tween, no new art).

Files: `game-client/src/utils/class/SocketManager.ts`, `src/ui/currencyLines.ts` (+ test), the run
scene's notice hookup (`src/scenes/BarrowspireScene.ts` or the HUD notice it uses),
`src/audio/gameplaySfx.ts`, `src/audio/gameplaySounds.ts` (+ tests).

## Acceptance Criteria
- [ ] Each `currency_plunder` shows one notice with words for the taker, a sharer and another's gem
- [ ] A message with gold 0 and no gem shows nothing
- [ ] A diamond plays its own sound and glints; fulgurite a stronger sound and a brighter, longer glint; gold no new sound
- [ ] No copy calls the pouch a purse
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` pass

## Blocked By
I-T60CR-4 (the message), I-T60CR-7 (the icons)

## Spec Reference
FS-T60CR §F R27, R28, R31. User stories 7, 9, 12–14.

## TDD Approach
- RED: `currencyLine({taker: "Grimm", gold: 5, yours: false})` reads the sharer line with 5; `{gold: 0}` is null
- GREEN: the copy table, then the routing and the sounds
