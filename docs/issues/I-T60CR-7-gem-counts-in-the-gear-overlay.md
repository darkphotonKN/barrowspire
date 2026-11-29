---
id: I-T60CR-7
status: done
implements: FS-T60CR
blocked_by: [I-T60CR-1]
labels: [ready-for-agent]
title: "FS-T60CR slice 7: the wallet read's two new fields, through the contract to gem counts in the gear overlay, with the currency icons"
---
Implements FS-T60CR §E R25, §F R29–R31, §API surface

## What to Build
- Gateway: `internal/gateway/wallet/wire.go` `WalletAccount` gains `diamonds` and `fulgurite` (int64,
  `doc` strings per §API surface, no `omitempty`), `walletAccountFromProto` maps them. `make openapi
  client` in `game-server/api-gateway`; commit `openapi.yaml` and `game-client/src/api/generated/` with
  it, never hand-edited (`docs/contract-guide.md`).
- Client icons: gold, diamond and fulgurite icons in their own art file (e.g.
  `src/render/art/currencyIcons.ts`), simple code-built art or the existing `coins`/`gem` icons with a
  tint, scale or glow; no baked sheet; canvas palette tokens only. Gallery cards under item-icons.
- Gear overlay: beside the purse line, the banked diamond and fulgurite counts with their icons, from
  the same `get-wallet-account` read at the same moments (`purse.ts` `PurseReader`); "—" for each when
  the read fails, a 404 included, no notice. DOM/canvas side per the design guideline.

Files: `game-server/api-gateway/internal/gateway/wallet/wire.go`, `typed_test.go`,
`game-server/api-gateway/openapi.yaml`, `game-client/src/api/generated/schema.d.ts`,
`game-client/src/render/art/currencyIcons.ts` (+ test), `src/ui/purse.ts` (+ test), `src/ui/GearOverlay.ts`,
`src/ui/gearOverlayLayout.ts` (+ tests), `src/dev/gallery/ItemIconGrid.tsx` or `itemIconCells.ts`.

## Acceptance Criteria
- [ ] `GET /api/wallet/account` answers `{gold, heldGold, availableGold, diamonds, fulgurite}`, zeros present
- [ ] `openapi.yaml` and `schema.d.ts` are regenerated in this change and `make openapi-diff` passes
- [ ] The gear overlay shows diamonds and fulgurite beside the purse line, and "—" for each on a failed read
- [ ] The three icons live in their own art file and show in the dev gallery under item-icons
- [ ] `make test` in api-gateway; `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` in game-client

## Blocked By
I-T60CR-1 (the gRPC fields)

## Spec Reference
FS-T60CR §E R25; §F R29, R30, R31; §API surface. User stories 18, 19, 27.

## TDD Approach
- RED: `purseView`'s gem companion for `{diamonds: 2, fulgurite: 0}` shows 2 and 0; for no account shows "—" twice
- GREEN: the wire fields, the regenerated client, then the overlay
