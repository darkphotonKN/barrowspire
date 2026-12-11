---
id: I-S7HGK-20
status: done
implements: FS-S7HGK
blocked_by: [I-S7HGK-19]
labels: [ready-for-agent]
title: "FS-S7HGK slice 20: the notice board window's details pane: details, rewards with item tips, Accept and Turn in with their refusals (client)"
---
Implements FS-S7HGK §Change: The notice board window (Requirements W14, W15)

**Author: agent (the owner asked for the notice board to be built by agents, game-server included, 2026-12-11; this Change likewise, 2026-12-12)**

## What to Build

- **The pane** (W14): for the chosen notice, top to bottom: name in its rarity colour and its rarity word; "Posted by <name>" (`postedBy`); time left while held in progress or ready (`timeLeftLabel`, redrawn on the minute with the countdown); description; objectives (label and count; while held `n / count`, met in the safe tone, a collecting objective's source line, an `in_order` quest's steps up to the current one, as `questLogModel` already words them); rewards: gold beside the coins icon, each reward item's icon (`itemIcon({ name })`) with its quantity and, on hover, the bag's item tip (`buildItemTip` over an `itemView` built from the reward's name; `generic` and the name alone for an item the client cannot place). The pane scrolls under the wheel when longer than its height, as the quest log's (`detailScroll`).
- **The action** (W15): "Accept" for an available notice, "Turn in" for a ready one, none for in progress or done (read only). Sent from the window through the quest commands the card used (`questsPort`'s `accept` with the store's `sentAccept`, and `turnIn`; ADR-0085 Decision 3), held inert until a new list or a new refusal answers, as `QuestTalk.send` / `redraw` judged it. A refusal of `accept_quest` / `turn_in_quest` for this quest stands under the button in the server's words; cleared when another notice is chosen or the window closes (as `QuestTalk.closed` clears a card's). A success keeps the window open; the notice's state follows the list (Taken, Done, or gone while paying out).
- Pure parts (the pane's lines, the button for a state, the waiting rule) in the window's model, tested without Phaser.

## Acceptance Criteria

- [x] Pane model: an available, an in-progress, a ready and a done board quest each give W14's lines in order; Posted by only with a poster; time left only while held and with `board_rollovers`.
- [x] Reward items: a Superior Heal Potion reward shows its potion icon and a tip with its size and heal; an unknown name shows `generic` and its name.
- [x] Accept sends `accept_quest` once and is inert until answered; Turn in likewise `turn_in_quest`; neither for in progress or done.
- [x] A `log_full` refusal's words stand under Accept; `bag_full` under Turn in; choosing another notice or closing clears them; the notice keeps its state.
- [x] After a successful accept the window stays open and the notice wears Taken once the list lands; after a turn-in, Done.
- [x] Client vitest, lint, lint:fence, `tsc --noEmit` green.

## Expected files

- `game-client/src/ui/noticeBoardModel.ts`, `NoticeBoardPanel.ts`, `noticeBoardLayout.ts`, `uiSceneNoticeBoard.ts` (+ tests)
- reads `game-client/src/scenes/questPort.ts`, `game-client/src/ui/questLogModel.ts`, `itemTip.ts`, `boardTimeLeft.ts`, `game-client/src/items/itemView.ts`, `game-client/src/render/art/itemIcons.ts` (extract a shared helper only where the log and the pane would otherwise copy each other)

## Blocked By

I-S7HGK-19 (the window and its chosen notice)

## Spec Reference

FS-S7HGK §Change: The notice board window: W14, W15. Acceptance Criteria "The window" 5–6. Edge States: a turn-in racing the withdrawal, a full bag, a full log, paying out, a reward item the client cannot place, the window closed with an Accept unanswered, an Accept on a posting that left.

## TDD Approach

- RED: the pane model's lines for a held `in_order` board quest with progress; the action model's Accept → held → refused → words → cleared on choosing another.
- GREEN: the pane's lines and the action over `questsPort`; then the drawing and the reward tips.
