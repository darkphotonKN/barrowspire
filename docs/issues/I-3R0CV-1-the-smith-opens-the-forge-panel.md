---
id: I-3R0CV-1
status: done
implements: FS-3R0CV
blocked_by: []
labels: [ready-for-agent]
title: "FS-3R0CV slice 1: the Smith offers the forge, and the enchanting panel opens"
---
Implements FS-3R0CV §A (R1-R3), §B (R4-R9), §C R16, §D R17

**Lane: AFK (game-client only).** No server, `.proto`, `openapi.yaml` or generated-client change:
the Smith is keyed by the name the server already sends (`Smith`, `hub_map.go`
`hubFixedResidents`), as `TOWN_LINES` is. If the build seems to need a server change, stop and
report it. **Light visuals:** reuse the gear overlay's left-panel chrome, its well and its button
drawing; no new art, no new sound, no gallery card (the gear overlay is not a tracked family).

## What to Build

The Smith's card: every passage of his telling (FS-B0H2D R27, unchanged text) gets an actionable
**Show me the forge** as the first choice, before *Go on* / *Farewell*. The offer is a small table
keyed by resident name (no `NPCState` change); a resident with no entry keeps today's card. Its
`act` asks the UI scene to open the gear overlay in **forge mode**, through a new
`GearMessage` `{ kind: "openForge" }` routed like `openStash` (`uiSceneGear.ts`), with no second
sound (the pick's own sound is the press's one sound).

Forge mode in `GearOverlay` is modelled on stash mode: opens only from closed; the inventory on
the right; the left panel titled `FORGE`, holding one empty well (the anvil) with the line
`Lay an item on the anvil.`, a disabled **Enchant** button in the existing button chrome and the
line `The forge is not yet hot.`. Pressing Enchant does nothing (no request, sound or notice). No
diamond count or price. The forge-mode hint is FS-3R0CV R9's line. `C` is refused while it is
open. Closing (`I`, `B`, `Esc`, the corner icon) ends the mode; the next `I`/`B` opens the plain
overlay. `HubGear.openForge()` loads items, loadout and purse as `openStash()` does, without
drawing the stash. The UI report gains a forge flag beside `stash`, and the town's walk-key hold
reads it as it reads the stash (FS-VPD8Y § Change S6).

Copy lives in one new module (`src/ui/forge.ts`), barrow-delve voice per game-client/CLAUDE.md
Wording.

## Files expected

- `game-client/src/scenes/HubScene.ts` (the name-keyed offer spliced into the Smith's telling; the
  `act`; the walk-key hold reading forge mode) and `HubScene.test.ts`
- `game-client/src/ui/forge.ts` (new: the copy constants, `FORGE_HINT`) and `forge.test.ts`
- `game-client/src/ui/uiBridge.ts` (`openForge` on `GearMessage`; `forge?: boolean` on the report)
- `game-client/src/ui/uiSceneGear.ts` (route `openForge`; report the flag) and `uiSceneGear.test.ts`
- `game-client/src/ui/uiSceneMenu.standin.ts` (stand-in `openForge`)
- `game-client/src/ui/HubGear.ts` (`openForge`, `forgeOpen`; `HubGearPanel` gains them) and
  `HubGear.test.ts`
- `game-client/src/ui/GearOverlay.ts` (forge mode, the left panel) and `GearOverlay.test.ts`
- `game-client/src/ui/gearOverlayLayout.ts` (the forge panel's rects: well, line, button, line)
  and `gearOverlayLayout.test.ts`
- Not expected: `townLines.ts` text, anything under `game-server/`, any sheet or baked art

## Acceptance Criteria

- [ ] The Smith's three passages read as today, each with **Show me the forge** first; the
      Alewife's, a patron's and a wandering resident's cards are unchanged.
- [ ] E/Enter on his card opens forge mode; *Go on* still turns the page; Esc dismisses; one sound.
- [ ] Forge mode shows the inventory right and a left panel titled FORGE with the empty well, its
      line, a disabled Enchant button and "The forge is not yet hot."; no diamonds, no price.
- [ ] Pressing Enchant sends nothing and plays nothing.
- [ ] Forge mode opens only from closed; `C` is refused while it is open; closing ends the mode.
- [ ] Opening loads items, loadout and purse (as the stash's open); the stash is not drawn.
- [ ] The hint in forge mode is R9's line.
- [ ] The walk keys do not move the player while forge mode is open.
- [ ] No file outside `game-client/src/` changes.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None

## Spec Reference

FS-3R0CV §A R1-R3, §B R4-R9, §C R16, §D R17; user stories 1-5, 13, 14, 16-20; Edge States: load in
flight, load fails, the Smith out of reach, leaving the hub with it open.

## TDD Approach

- RED: the Smith's dialogue's first choice is `Show me the forge` with an `act`; another
  resident's has none. `GearOverlay` in forge mode reports `FORGE` as its left title and refuses
  `C`. `uiSceneGear` given `openForge` calls `gear.openForge()` and plays no sound.
- GREEN: the offer table and splice; the bridge message and routing; forge mode and its layout.
