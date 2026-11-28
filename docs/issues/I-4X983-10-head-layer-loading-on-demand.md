---
id: I-4X983-10
status: open
implements: FS-4X983
blocked_by: [I-4X983-3, I-4X983-4]
labels: [blocked]
title: "FS-4X983 slice 10 (Phase A): head-layer loading: head groups on demand, the race's default head as stand-in, own heads preloaded (game-client)"
---
Implements FS-4X983 §E (Requirements 24-30)

**Phase A. Lane: agent (AFK).** No server change. Tests and `/code-review` apply. Changes FS-1J1CB
§C's group shape (ADR-0105 amends ADR-0088).

## What to Build

1. **Group contents (R24, R25).** Base looks' bodies (both genders) and their default heads stay in
   the resident class groups; a spec look's group holds both genders' bodies and its default heads.
   `SPEC_LOOK_ART` and its stand-in (the base look's body and the race's default head) follow.
2. **Head groups (R26).** `sceneArt.ts` names one group per class look × gender × race by the R26
   rule, carrying that race's other hairstyles; the gear looks (the male knight, the Guardian, the
   archer and the Shadow Ranger) have none, but the female knight is bareheaded and has hers
   (FS-4X983 D2's exception, R4). Scene-scoped, in no scene's set.
3. **Fetch from the snapshot (R26).** A world fetches a head group the first time a snapshot carries
   a player who needs it, in sight or not; one fetch per group. Extend `SpecLooks` (or a sibling the
   three world scenes share) to see race, gender and appearance per body.
4. **Stand-in and swap (R27, R23).** Until the group is in, the race's default head, recoloured to
   the player's shade and colour; on landing, re-dress between one frame and the next.
5. **Preloads (R28).** The world's preload adds the own character's head group beside its spec-look
   group (`withOwnLook`); the main menu and the creator preload the head groups of the characters
   they show.
6. **Eviction, failure, cancel (R29)** by ADR-0059 and ADR-0071 Decision 5, unchanged.
7. **Coverage (R30).** The coverage test holds every head group's stand-in to its body's group.

The head groups fill as the picks bake: I-4X983-5 on the mercenary and the wizard, I-4X983-6 on
every other look. Test with a fixture manifest that has non-default hairstyles, so this slice does
not wait on either bake. *(Corrected 2026-11-29 by the restructure: there is no Phase B; the
groups are not empty until then.)*

## Acceptance Criteria

- [ ] A snapshot with a player whose head group is not in fetches it once; two such players are one
      fetch; the figure draws the race's default head, recoloured, then swaps on landing (tests).
- [ ] The own character's head group is in the world's preload; menus preload the heads they show.
- [ ] The next scene's completed preload evicts head groups it does not hold, animations first.
- [ ] A failed head fetch keeps the stand-in, warns once, and retries only in a later scene.
- [ ] A spec look landing mid-scene keeps the player's race and appearance.
- [ ] The coverage test passes for every head group the rule names.
- [ ] `npm test`, lint, `lint:fence`, `tsc --noEmit`: no new failures versus the branch point.

## Files expected to touch

- `game-client/src/render/art/sceneArt.ts`, `specLooks.ts`, `phaser.ts` (on-demand), `evict.ts` (+ tests)
- `game-client/src/scenes/HubScene.ts`, `FieldScene.ts`, `BarrowspireScene.ts`, `MainMenuScene.ts`, `CharacterCreationScene.ts` (preload sets)

## Hotspots

`sceneArt.ts` (every on-demand group), `specLooks.ts`, the three world scenes' preload, and
`CharacterCreationScene.ts` (shared with FS-KHVYR).

## Blocked By

- I-4X983-3: the resolution rule and the compositor.
- I-4X983-4: the stand-in head is recoloured.

## Spec Reference

FS-4X983 §E R24-R30; Decisions D5; User Stories 16, 17, 21.

## TDD Approach

- RED: `SpecLooks`-style fetch-once and stand-in tests on a fixture manifest with head groups.
- RED: `withOwnLook` adds the own head group; the coverage test.
- GREEN: the table rule, the fetch, the swap.
