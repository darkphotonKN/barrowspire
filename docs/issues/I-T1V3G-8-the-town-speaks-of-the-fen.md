---
id: I-T1V3G-8
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-1]
labels: []
title: "FS-T1V3G slice 8: the town and the landing page speak of the Fen, not the Forest (game-client copy, PRESENTATION-ONLY)"
---
Implements FS-T1V3G §F R39

**Lane: agent (AFK). Presentation-only: skips /code-review.**

## What to Build

- `townLines.ts`: the Alewife's, the Smith's and the Gravedigger's Forest lines become R39's.
- `app/page.tsx`: "west the Forlorn Forest" → "west the Forlorn Fen".
- Any other player-facing string naming the Forest (search) names the Fen. The place card and gate
  label are slice 1's.

## Acceptance Criteria

- [x] No player-facing string in `game-client/src` names the Forest (comments and the `forest` bake group aside).
- [x] The three town lines read exactly as R39.
- [x] `npm test`, lint: no new failures.

## Files expected

- `game-client/src/scenes/townLines.ts` (+ test if lines are asserted), `game-client/src/app/page.tsx`

## Blocked By

I-T1V3G-1 (the Fen exists behind the gate).

## Spec Reference

FS-T1V3G §F R39; story 18.
