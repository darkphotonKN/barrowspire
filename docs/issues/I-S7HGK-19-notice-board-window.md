---
id: I-S7HGK-19
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-18]
labels: [ready-for-agent]
title: "FS-S7HGK slice 19: the notice board window opened by E in place of the board's card: tabs, countdown, notices in their rarity colours and states, the empty line, closing (client)"
---
Implements FS-S7HGK §Change: The notice board window (Requirements W6–W13, W16–W19)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **Opening** (W6, W16): E within talk range of the board opens the notice board window instead of the card; every other NPC's card is unchanged. The world (`HubScene`) says it opens and holds the player still while it is up, as a card does; the window is a UI-scene window (ADR-0084, ADR-0086 1.1) reading the quest store itself (ADR-0085 D2), opened through a typed bridge request or show, as the dialogue card's `showDialogue` is. Panel frame and title "Notice Board" (`drawPanelFrame`, `drawPanelTitle`), the windows' sounds, no new sound.
- **A Phaser-free model** (new, e.g. `ui/noticeBoardModel.ts`): the shown tab's notices from the shipped pure functions (`boardRows` for the order and states, `boardTabs` for the tabs' marks, `BOARD_TAB_EMPTY`, `boardCountdown` / `msUntilTimeLeftChanges`), moved out of `questTalk.ts` if that is cleaner but never rewritten; each notice's tilt and paper (fresh or yellowed) fixed by its quest id; its state (available, taken, ready, done); its rarity colour token; the chosen notice (W13: the tab's first on open and on a tab flip, the first again when the chosen one leaves).
- **Drawing** (W7, W8, W11, W12): the wooden board, the papers askew, name (fitted, rarity colour, dark ink stroke) and summary (wrapped), the pin head, wax seal and border in `palette.rarity[rarity]`; never a rarity fill. Taken and Done stamps, the ready glow and "?" in the quest marks' colour; Done faded. The empty tab's faint line. At least six notices on the board, then pages at its foot (W10). Drawn in code; ADR-0080 for any icon.
- **Tabs and countdown** (W9): the two tabs with their marks at the top, Tab or a press flips them, the countdown beside them to the shown tab's rollover, redrawn just past each whole minute while open; none without `board_rollovers`.
- **Choosing** (W13): a press lights a notice. The details pane itself is I-S7HGK-20: here the pane's area shows the chosen quest's name and rarity word only.
- **Keys and life** (W16–W18): E, Esc (a place in `escapeOrder.ts`) and the close mark close it; the other windows' keys and icons refused under it as under a card (`blockers()`); it closes as its world leaves; it redraws on every store change; it stands in the windows' band with its own ground (`uiGround`).
- **Retire the card's board code** that no longer runs: the board entry of `NPC_DIALOGUE`, `QuestTalk`'s board page (`boardPage`, the board tab state, the countdown timer), `DialogueTab` and the card's Tab key and tab drawing, the `faint` register if nothing else uses it. Keep every pure function the window reads, with its tests.
- **Design guideline** (W8): add the notice to the canvas places for rarity colour in `game-client/docs/design-guideline.md` ("UI Chrome" and "The rarity ramp is exempt …"), never a fill, never alone.
- **Gallery** (W19): the quests family gains a notices card: each rarity, and each state, drawn by the window's own notice drawing.

Until I-S7HGK-20 lands, a notice cannot be accepted or turned in from the window (the board's card is gone). Build 20 straight after.

## Acceptance Criteria

- [x] E at the board opens the window (no card); E at any other NPC opens its card as before.
- [x] Model tests: a mixed daily and weekly view gives each tab's notices in R22's order with their states; tab marks "?" / "!" per tab; an empty tab gives its line; the chosen notice rules of W13; tilt and paper the same for the same quest id across calls.
- [x] Each notice's pin, seal, border and name use `palette.rarity` of its rarity; the paper uses no rarity colour (a drawing test over a recording Graphics, as the log's panel tests).
- [x] Taken, ready (glow and "?"), Done (faded) drawn as W11.
- [x] The countdown follows the shown tab and is redrawn on the minute; absent without `board_rollovers`.
- [x] E, Esc and × close it; the player sends no movement while it is open; J and I are refused under it; leaving the town closes it.
- [x] No dead board code left in `questTalk.ts`, `telling.ts`, `uiSceneDialogue.ts`, `npcDialogue.ts`; every other NPC's card tests unchanged.
- [x] The gallery's quests family shows the notices card; the guideline names the notice.
- [x] Client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- new `game-client/src/ui/noticeBoardModel.ts`, `noticeBoardLayout.ts`, `NoticeBoardPanel.ts`, `uiSceneNoticeBoard.ts` (+ tests)
- `game-client/src/scenes/UIScene.ts`, `game-client/src/ui/uiBridge.ts`, `game-client/src/ui/escapeOrder.ts` (+ tests)
- `game-client/src/scenes/HubScene.ts` (E on the board, held still, blockers), `HubScene.test.ts`
- `game-client/src/scenes/questTalk.ts`, `telling.ts`, `game-client/src/ui/uiSceneDialogue.ts`, `npcDialogue.ts` (+ tests: the card's board code retired)
- `game-client/src/dev/gallery/questCards.ts`, a new notices sheet beside `questMarksSheet.ts`, `QuestsPanel.tsx`
- `game-client/docs/design-guideline.md`

## Blocked By

I-S7HGK-18 (rarity and summary in the golden and `QuestDef`)

## Spec Reference

FS-S7HGK §Change: The notice board window: W6–W13, W16–W19 (W10's order from R22; W9 from X20–X22). Acceptance Criteria "The window" 1–4, 7–9. Edge States: across a rollover, no `board_rollovers`, more notices than the board shows, the town left, a long name.

## TDD Approach

- RED: `noticeBoardModel.test.ts` the mixed-cadence view's notices per tab, in order with states, and the chosen-notice rules; `HubScene.test.ts` E at the board asks for the window and opens no card.
- GREEN: the model over the shipped pure functions, the bridge's open, the panel's drawing; then retire the card's board code.
