---
id: I-THHST-7
status: done
implements: FS-THHST
blocked_by: []
labels: [ready-for-agent]
title: "FS-THHST slice 7: an engaged boss in a field shows the boss target frame (game-client)"
---
Implements FS-THHST §G (R32, R33)

**Author: agent**

## What to Build

The field scene has no target frame today; runs have one (`TargetFrame`, `ui/targetFrame.ts`)
latched on an engaged boss by `BossEngagement` (`render/creatures/targetPick.ts`, FS-48CTQ
§D.10–11). Bring the boss part into the field scene:

- In a field, an engaged boss shows the boss-style target frame (name, level, health bar),
  latched by `BossEngagement` with the field's players (the local player and the others in the
  state) as the members.
- It lets go when the boss dies, leaves the state, or is back at full health beyond the latch range
  of every player.
- Reuse the run's pieces; do not fork them. Whether the field also gets the normal (non-boss)
  frame is out of scope: only the boss frame is required.

Testable today with no server change: the dev test room's Demon is `boss: true` in a field.

## Acceptance Criteria

- [ ] Field scene test: a boss monster within the latch range of the player shows the boss frame
      with its name, level and health; it clears when the boss dies or is at full health out of range.
- [ ] A non-boss monster in a field shows no frame.
- [ ] Browser check: the dev test room's Demon shows the frame when hit, and clears when walked away from at full health.
- [ ] Run scene target frame tests unchanged.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/scenes/FieldScene.ts` (+ test) (**hotspot**: field scene; also touched by slice 5)
- `game-client/src/ui/targetFrame.ts`, `game-client/src/render/creatures/targetPick.ts` (only if a seam is needed to feed field players)

## Blocked By

None

## Spec Reference

FS-THHST §G R32–R33, §F R28; User Story 15; client Acceptance Criterion 4.

## TDD Approach

- RED: a FieldScene test feeding a state with a damaged `boss: true` monster next to the player asserts the frame shows its name.
- GREEN: a `TargetFrame` and `BossEngagement` in `FieldScene`, fed the field's monsters and players.
