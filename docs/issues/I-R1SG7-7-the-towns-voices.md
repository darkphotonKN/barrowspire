---
id: I-R1SG7-7
status: open
implements: FS-R1SG7
blocked_by: [I-R1SG7-4]
labels: []
title: "FS-R1SG7 slice 7: the town's voices: five residents' tellings, six lore lines, Nim drawn small and Ishra's one line (game-client)"
---
Implements FS-R1SG7 §F R21–R24, §G R31–R32, §D R19 (client test)

**Lane: agent (AFK). `/code-review` on.** Content under FS-6J5F3's tables (`Content: FS-6J5F3`),
written in FS-R1SG7 §F; plus one small option (`scale`).

## What to Build

- `ui/fieldLore.ts`: the six `veshan_*` entries, looks and lines exactly as §F R21 (the shaft's
  stone tinted dark from a `BARROW_HEX` token). The mirror test holds every server key.
- `scenes/fieldResidents.ts`: Tamsa, Kemmat, Master Ferrand, Old Yessa and Nim, roles, facings and
  passages exactly as §F R22 (one to six each). **Ishra's sixth passage** gains its two closing
  sentences (§F R23); she still has six.
- `FieldResidentLines.scale` (optional, as `alpha`): Nim 0.72, applied to the figure and its name
  plate's height where the field draws residents; the dialogue bust is cut as any resident's.
- `data/npcNames.ts`: the five ids' words (§F R24).
- A test: two residents in reach, E opens the nearest one's telling (FS-6J5F3 R7, the cap lift's
  client half).

## Acceptance Criteria

- [ ] Every §F R21 key resolves to its look and line; the lore mirror test passes with the six keys.
- [ ] Each §F R22 resident has its role, facing and passages verbatim; every resident still has one to six passages.
- [ ] Ishra's sixth passage reads §F R23 verbatim; she has six passages.
- [ ] Nim draws at 0.72 (unit test on the residents' draw helper); no other resident sets `scale`.
- [ ] With two residents in reach, E answers the nearer.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

## Files expected to touch

- `game-client/src/ui/fieldLore.ts` + `fieldLore.test.ts`
- `game-client/src/scenes/fieldResidents.ts` + `fieldResidents.test.ts`
- the field residents' drawing module (`fieldResidentsOnScene`'s file) for `scale`, and its test
- `game-client/src/data/npcNames.ts`
- the field reach test (`reachInField`'s) for the two-in-reach case

## Blocked By

I-R1SG7-4 (the server keys the lore mirror test holds).

## Spec Reference

FS-R1SG7 §F R21–R24, §G R31–R32, §D R19; User Stories 3, 8–19, 22, 26, 31.

## TDD Approach

- RED: the mirror test with the six server keys; then the two-in-reach test.
- GREEN: the table entries, then `scale`.
