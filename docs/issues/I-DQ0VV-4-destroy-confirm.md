---
id: I-DQ0VV-4
status: done
implements: FS-DQ0VV
blocked_by: [I-DQ0VV-3]
labels: [blocked]
title: "FS-DQ0VV slice 4: the destroy confirm owns the screen, holds the player, closes on a hit (game-client)"
---
Implements FS-DQ0VV §C (Requirements 16–25), §G R39, §Vocabulary

**Lane: agent (AFK).** Client only. Fills slice 3's hook with the confirm; Destroy hands the item to
the gear source (a callback the hub and run slices implement), Keep hands nothing.

## What to Build

- New UI-scene piece, e.g. `ui/DestroyConfirm.ts` (+ a pure layout module): centred, the party
  panel's frame (`drawPanelFrame`), popup band over the gear overlay, a full-view blocker under it
  (as `menuPanel`'s). Rows: "Destroy this item?"; the name alone, `palette.rarity[token]` or
  `palette.hudText`, "Name ×N" for a stack, cut with "…" to the inner width, never wrapped; "It is
  lost for good."; [Destroy] [Keep] via `drawHudButton`. No × (R16).
- Keys: Esc = Keep; Enter and every other key nothing (R17). Esc's order: the confirm first, in
  the UI scene's Esc handling (`scenes/UIScene.ts`), before every window and the menu.
- It owns the screen (R18): every press outside it, the corner row (Menu icon included), envelope,
  party frames, invite prompt / ready check, chat entry and tabs, link press, panel keys refused,
  silently; the chat input takes no focus, its draft kept.
- `uiBridge.ts` `UiState` gains one part (the confirm open), reported by the piece and included in
  `uiKey`; `HubScene` and `BarrowspireScene` read it wherever they read `menuOpen` for input
  (movement keys → one `{0,0}` then nothing; resume held keys on close; attacks, casts, holds,
  potion, E/F, M, H, Q refused; aim and reveal holds let go on open) (R18–R19). Nothing open is
  closed.
- The gear stays drawn and inert under it; the dragged cell stays faint (R20).
- Keep / Esc → close, item as before, nothing sent (R21). Destroy → close and call the source's
  destroy callback (R22).
- In a run or a field world *(amended 2026-12-02, FS-DQ0VV R24; was: "Run only")*: on each state
  the UI scene's gear hears (`seen` with the player's own state), a fall in health by `costHealth`
  closes the confirm as Keep, silently (R24). No new bridge message, no wire change.
- Sounds: `dialog_open` on open, `dialog_confirm_heavy` on Destroy, `dialog_cancel` on Keep/Esc,
  none on a hit or a world leaving (R25).
- The confirm closes as Keep, silently, when its world leaves or the run ends (TQZ5J R58), or when
  a state no longer holds the item.
- Fold § Vocabulary's *trash* and *destroy confirm* into `game-client/CONTEXT.md`.

Expected files: new `game-client/src/ui/DestroyConfirm.ts` (+ layout, + tests),
`game-client/src/ui/uiSceneGear.ts`, `game-client/src/scenes/UIScene.ts`,
`game-client/src/ui/uiBridge.ts`, `game-client/src/scenes/HubScene.ts`,
`game-client/src/scenes/BarrowspireScene.ts`, `game-client/src/ui/GearOverlay.ts` (inert while
open), `game-client/CONTEXT.md`. **Hotspots:** `BarrowspireScene.ts`, `HubScene.ts`,
`uiSceneGear.ts`.

## Acceptance Criteria

- [ ] A drop of a free item opens the confirm with the four rows; rarity colour by token; ×N for a stack; a long name cut with "…" on one line.
- [ ] Esc and Keep close it, nothing sent, the item drawn as before; Enter does nothing; Destroy calls the source's destroy once.
- [ ] Open with W held: one `move {0,0}`; pressing WASD / arrows sends nothing more; closed with W still held: `{vx: 0, vy: -1}` on the next frame (hub and run tests, written like the talk hold's).
- [ ] Every key, corner icon press, chat entry, link press and press outside the popup changes nothing while it is open (a guard table test like HubScene.test's D6).
- [ ] Run: a state that costs health closes it as Keep with no notice; a heal, an unchanged health or a clamp to a new max does not.
- [ ] Sounds play per R25; no `item_swap`.
- [ ] `npm test`, `npx tsc --noEmit`, `npm run lint`, `npm run lint:fence` pass.

## Blocked By

I-DQ0VV-3

## Spec Reference

FS-DQ0VV §C R16–R25, §G R39, § Vocabulary, §Edge States ("Item gone while the confirm is open",
"World leaves while the confirm is open", "Stash mode", "Invite prompt or ready check", "A hit and
Destroy close together"); user stories 7–17.

## TDD Approach

- RED: the confirm's layout cuts a 60-character name to the inner width with "…" and colours it by the rarity token.
- GREEN: the layout, then the piece's keys and blocker, then the worlds' guards, then the hit close.
