---
id: I-T1V3G-5
status: done
implements: FS-T1V3G
blocked_by: [I-T1V3G-2]
labels: []
title: "FS-T1V3G slice 5: bake the drowned zombie and the mire lurker (game-client bake tool, PRESENTATION-ONLY)"
---
Implements FS-T1V3G §C (R27–R30)

**Lane: agent (AFK). Presentation-only: skips /code-review.** Built in code on the shared
humanoid rig (ADR-0021), never sourced; contact sheet to the owner after; never blocks the chain.

> Coordination: `cast.js`, `forlorn.js`, `public/art/*` and `manifest.json` are shared with every
> zone's creature bake (wolf, bandits, knights, mummies). Pack in group `fen_dead`; rebake from the
> merged tree.

## What to Build

1. **`creature_drowned_zombie_base`** (R29): the zombie's build in `forlorn.js` with a new
   waterlogged tone set (as `ASH_TONE`): bloated blue-grey-green skin, weed for moss, a shroud
   soaked near-black. Same rig and clips; tones only.
2. **`creature_mire_lurker_base`** (R30): a bog-body peat-king: hunched, long-armed, leathery
   peat-black skin tight over the bones, reeds and dripping mud, a tarnished bronze circlet askew,
   ember-red eyes the one emissive. Clips: slow lumbering walk dragging weed; idle; attack with
   both arms raised high, held, then an overhead slam (wind-up reads at 0.8 s); hit; death sinking
   into the mud. Brute tier, 1.3–1.5× a player.
3. **Client**: `MONSTER_LOOKS.drowned_zombie` and `.mire_lurker` point at the baked sheets (drop the
   stand-in tints); `SCENE_ART` `fen_dead` holds them.

## Acceptance Criteria

- [ ] Both sheets bake in group `fen_dead`; no existing atlas reflows.
- [ ] The lurker measures in the brute band; the zombie in the fodder band (tier tests).
- [ ] The art coverage test passes for the Fen's scene groups.
- [ ] Both are on a contact sheet (8 directions × each clip) for the owner.
- [ ] Bake tests and `npm test`, lint: no new failures.

## Files expected

- `game-client/tools/bake/page/characters/forlorn.js`, a new `mireLurker.js`, `cast.js` (**shared**), `variantTones.js` (if the tone set is measured there)
- `game-client/public/art/*`, `manifest.json` (**shared**)
- `game-client/src/render/creatures/monsters.ts` + test, `src/render/art/sceneArt.ts`

## Blocked By

I-T1V3G-2 (the archetypes on the wire and their stand-in looks).

## Spec Reference

FS-T1V3G §C R27–R30; stories 5–7, 22.
