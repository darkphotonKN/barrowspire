---
id: I-544VP-7
status: done
implements: FS-544VP
blocked_by: [I-544VP-6]
labels: [ready-for-agent]
title: "FS-544VP slice 7: E at the altar opens the pick, Send offers the find, and the offering's bar and lines (game-client)"
---
Implements FS-544VP §E R28–R31

**Lane: agent (AFK).** Wire per FS-544VP §D R22–R23; tests use fixtures.

## What to Build

- An E target **Send home** on the altar in reach (BarrowspireScene's reaches, as the merchant's
  `openWares`), for a delver in play. Before opening: `sent_home` → the `already_sent` line; no bag
  item with `unsafe: true` → the client-only `nothing_to_send` line; neither opens anything (R28).
- The pick panel on the UI scene (ADR-0084–0086), modelled on the wares panel (`uiSceneWares.ts`,
  `wares.ts`): titled "Altar of Transferring Light", the line "Send one find home. It leaves you
  now and waits in your stash.", one row per eligible bag item in bag order (icon, name in its
  rarity colour, item tip on hover, **Send**). ×, Esc or leaving reach closes it and sends nothing.
  Send sends `interact { entity_id, item_id }` and closes (R29), a typed request through
  `uiBridge.ts`.
- `openBar.ts`: `offer` → *"Offering…"* (R30).
- `loreCopy.ts`: `sent_home` turning true → the hope line; `already_sent`, `not_sendable` and the
  client's `nothing_to_send` → their lore lines, copy exactly as R31.
- Panel colours from tokens only (ADR-0013); copy per `docs/design-guideline.md`.

Expected files: `game-client/src/scenes/BarrowspireScene.ts`, new `src/ui/uiSceneOffering.ts` and
`src/ui/offering.ts` (with a panel builder beside `WaresPanel`), `src/ui/uiBridge.ts`,
`src/ui/openBar.ts`, `src/ui/loreCopy.ts`, the UI scene that hosts the wares slot, tests beside
them. **Hotspot:** `BarrowspireScene.ts`, `uiBridge.ts` and `loreCopy.ts` (FS-36KZS adds
mystery-wall lines there too).

## Acceptance Criteria

- [x] E on the altar opens the pick listing exactly the bag items with `unsafe: true`, in bag order.
- [x] Send sends `interact` with `entity_id` and `item_id` and closes; ×, Esc and leaving reach
      close it and send nothing.
- [x] `sent_home` set or no unsafe bag item: E shows the matching line, opens nothing, sends nothing.
- [x] `offer` shows "Offering…"; `sent_home` turning true shows the hope line once; the two
      refusals show their lines.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

I-544VP-6 (the parsed altar and `sent_home`)

## Spec Reference

FS-544VP §E R28–R31; Edge States (no eligible item, already sent, interrupted); user stories 10–16.
