---
id: I-PG5A4-3
status: done
implements: FS-PG5A4
blocked_by: []
labels: [ready-for-agent]
title: "FS-PG5A4 slice 3: the tutorial card: one UI-scene piece that owns the screen without pausing, its two cards, a gallery card (game-client)"
---
Implements FS-PG5A4 §A (Requirements 1–9), §B (R10–R15), §C (R18–R20), §E (R30, R32–R33, R35–R36), §F (R37)

**Lane: agent (AFK).** game-client only; needs no server (the seen-state is slice 4). Art is built in
code, never sourced. `docs/design-guideline.md` decides the look; tokens only (ADR-0013), the canvas
palette (ADR-0025).

## What to Build

The reusable card, its queue and its screen ownership, with the two v1 cards as catalogue entries and
a gallery card to judge them. No trigger yet: a card is shown by asking the UI scene to (a
`tutorialDue(id)`-style entry on the bridge), which slices 4 and 5 call.

1. **Catalogue** (`src/ui/tutorialCards.ts`): `{ id, title, words, picture, button }` entries for
   `reveal_key` and `welcome` with §E's copy (starting values). The Left Alt card's key label reads
   `RUN_ACTIONS.reveal.label` from `src/scenes/runActions.ts`, never
   typed again.
2. **Pictures drawn in code** (`src/ui/tutorialPictures.ts`): the Alt key cap beside a floor patch
   and a chest outlined in `REVEAL_TINT` (`src/render/world/revealLook.ts`; reuse its outline
   approach where it fits), and the Spire over a low line of the town's roofs. Each draws into a fixed
   box through a small stage interface so it is tested without a canvas (as `RevealStage`).
3. **The piece** (`src/ui/TutorialCard.ts`): framed panel, title, picture, words, one button, the dim
   behind; centred over every HUD piece and panel; fades in/out (~200/150 ms); the button takes no
   press until fully in; click or Enter presses; Esc and a click on the dim do nothing; interface
   sounds as the other panels (FS-WDM0X).
4. **The UI scene module** (`src/ui/uiSceneTutorial.ts`, wired in `src/scenes/UIScene.ts`): a
   first-come queue holding each card once, never stacked, a ~300 ms beat between cards; a due card
   waits while the menu slot is filled, the destroy confirm is open, the player is typing, or the world
   reports it holds cards (a new optional `WorldBlockers.tutorial`, which the worlds set in slices 4
   and 5 while their arrival card plays); a standing card survives a world switch. On the press it
   calls an `onPressed(id)` hook (slice 4 marks there).
5. **Screen ownership** (`src/ui/uiBridge.ts`): `UiState.tutorial?: boolean`; `screenOwned(ui)` reads
   it, so HubScene, FieldScene and BarrowspireScene, the roll and tree-ability keys and the chat,
   party, book and mailbox guards all wait without a change of their own; a card opening lets an aim
   or a held Left Alt go as `confirmOpened` does (extend that rule or add its twin, and make sure each
   world's existing let-go path hears it).
6. **Gallery**: `tutorial-cards` added to `FAMILIES` in `src/dev/gallery/families.ts`, and a panel
   showing both cards at their in-game size (`src/dev/gallery/TutorialCardsPanel.tsx`, a sheet module
   beside it if the panel follows the Phaser-sheet pattern, wired in `Gallery.tsx`).

Expected files: `src/ui/{tutorialCards,tutorialPictures,TutorialCard,uiSceneTutorial}.ts` + tests,
`src/ui/uiBridge.ts` (+ `uiBridge.test.ts`), `src/scenes/UIScene.ts`,
`src/dev/gallery/{families.ts,Gallery.tsx,TutorialCardsPanel.tsx}` (+ a sheet module),
`src/utils/canvasPalette.ts` only if a named token is missing (name by what it is). Does **not** touch
BarrowspireScene.ts, GearOverlay.ts or minimap.ts (FS-310T5's hotspots). `uiBridge.ts` and `UIScene.ts`
may be touched by FS-310T5 slices too: check the wave plan.

## Acceptance Criteria

- [ ] The gallery lists `tutorial-cards` and shows both cards; `families.test.ts` passes.
- [ ] Both cards are catalogue entries drawn by one piece; their pictures are code, no image file added; the chest's outline is `REVEAL_TINT`.
- [ ] While a card stands `screenOwned(ui)` is true (unit test), and a world's key, press and hold guards refuse (one test per world through its existing guard, or the guard's shared function).
- [ ] An aim or Left Alt hold in progress is let go when a card opens.
- [ ] Click or Enter presses the button and calls `onPressed(id)`; Esc and a dim click do nothing; no press before the card is fully in.
- [ ] Two due cards show one after the other; a card due while the menu, the destroy confirm, typing or `WorldBlockers.tutorial` holds the screen opens after.
- [ ] A world switch leaves a standing card standing.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green in game-client.

## Blocked By

None (no server call in this slice).

## Spec Reference

FS-PG5A4 §A R1–R9, §B R10–R15, §C R18–R20, §E R30, R32–R33, R35–R36, §F R37; user stories 4–9,
12–13, 16–19, 23–24.

## TDD Approach

- RED: `screenOwned({ menuOpen: false, tutorial: true })` is true; a queue test that two `due` calls show one card, then the other after the first's press.
- GREEN: the `UiState` member, the queue, then the piece and pictures against their stage fakes.
