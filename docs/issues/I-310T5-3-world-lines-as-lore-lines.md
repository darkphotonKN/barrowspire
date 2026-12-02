---
id: I-310T5-3
status: done
implements: FS-310T5
blocked_by: []
labels: [ready-for-agent]
title: "FS-310T5 slice 3: the seal's, challenge rooms', encounters' and statuses' lines become lore lines (game-client)"
---
Implements FS-310T5 §A (Requirements 1–8, the `door_locked` and `too_far` rows excepted)

**Lane: agent (AFK).** Client only.

## What to Build

Every message a Spire object or floor event raises plays through the run's lore lines
(`sayLore`, FS-XWHZP), never the HUD notice:

- `sealLines.ts`: `SealReplies` and `SealWatch` return lore lines (`LoreLine`, text and tone) with
  R6's tones; "Sealed. X holds it." / "Sealed." rewritten as R6 says. The shrine still turns.
- `challengeLines.ts` (`ChallengeWatch`): the reliquary key taken, `hope`.
- `encounterLines.ts`: `EncounterWatch` (cage key taken, rewritten, `hope`; pilgrims lost,
  `dread`) returns lore lines; on an `interact` reply every encounter reason is a `lore` line in its
  existing words, while `cast_skill`'s stays the HUD notice (`encounterReplyNotice`, `refused`).
- `statusLines.ts` (`StatusWatch`): Poisoned and Blessed rewritten, `dread` and `hope`.
- `loreCopy.ts`: the seal and encounter reasons stop mapping to `null`; one interact reply raises
  at most one lore line and never a HUD notice; `lever_down`, `door_open`, `altar_prayed`,
  `altar_burned` and the empty frame stay silent.
- `BarrowspireScene.ts`: the `interact` handler (~4405–4415) and the watch call sites (~5934,
  ~6026–6027, ~6061) say lore lines; the contract, currency, buy, equip and drink sites keep
  `showNotification`. On a floor change the arrival's seal line is said after FS-XWHZP R15's clear
  (R8).

The copy stays one pure table per source. The `SealNotice` type may remain for the contract's HUD
lines or be renamed; the developer's call.

Expected files: `game-client/src/ui/{sealLines,challengeLines,encounterLines,statusLines,loreCopy}.ts`
and their `.test.ts`, `game-client/src/scenes/BarrowspireScene.ts` (the sites above only).
Hotspot: `BarrowspireScene.ts` (one writer per wave).

## Acceptance Criteria

- [ ] Each watch returns R6's text and tone for its event, nothing on a first broadcast but an arrival's seal line, the transition rules unchanged.
- [ ] An `interact` reply with a seal reason, `portcullis_shut` or an encounter reason raises one R6 lore line and no HUD notice; the silent reasons raise nothing.
- [ ] A `cast_skill` reply with an encounter reason still raises the HUD notice on the `refused` backing.
- [ ] Poisoned and pilgrims lost are `dread`; seal progress, keys taken and Blessed `hope`; the rest `lore`.
- [ ] A floor change onto a sealed floor shows its arrival line after the clear.
- [ ] Contract, currency, buy, equip, drink and bag-full messages still raise the HUD notice.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-310T5 §A R1–R8 (all rows but `door_locked`, `too_far`); user stories 1–16, 44.

## TDD Approach

- RED: `sealLines.test.ts`: `SealWatch.see` on a stage rise returns `{ text: "The first seal breaks. Another holds.", tone: "hope" }`.
- GREEN: the watches return `LoreLine`s; then the reply tables, then the scene's call sites.
