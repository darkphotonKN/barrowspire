---
id: I-6J5F3-4
status: done
implements: FS-6J5F3
blocked_by: []
labels: [ready-for-agent]
title: "FS-6J5F3 slice 4: Old Mosswick's look, a bespoke hermit folk sheet built in code (game-client art)"
---
Implements FS-6J5F3 §E (R35), §B (R14)

**Lane: agent (AFK). Presentation-only: skips code-review** (the owner's standing rule for styling
work). Art never blocks the chain: nothing waits on this slice; until it lands the hermit is the
default villager.

## What to Build

A bespoke folk sheet `folk_hermit`, authored in `tools/bake` from the folk body as the Confessor's
and the Quartermaster's are (ADR-0020, ADR-0021): a hooded, patched robe in moss and earth tints and
a staff, idle and walk clips, the developer's call. Baked into `public/art` with its manifest
entry. `BESPOKE_FOLK_SHEETS` in `src/render/art/hubFolk.ts` maps the appearance `hermit` to it, so
`folkLook` draws any resident whose appearance is `hermit` from it (and the default villager while
the sheet is missing, as today). A contact sheet for the owner's look.

## Files

- `game-client/tools/bake/page/characters/folk.js` (and whatever the bake reads beside it), the
  baked `game-client/public/art/folk_hermit*` and `manifest.json`.
- `game-client/src/render/art/hubFolk.ts` and its test.

## Acceptance Criteria

- [ ] The bake produces `folk_hermit` with idle and walk clips; the manifest lists it.
- [ ] `folkLook({ function: "", appearance: "hermit" })` gives `folk_hermit` when the sheet exists, the default villager when it does not (test).
- [ ] A contact sheet of the hermit beside a town villager is left for the owner's look.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None (the appearance name is fixed by the spec; slice 2 sets it on the server).

## Spec Reference

FS-6J5F3 §E R35, §B R14; user story 18.

## TDD Approach

- RED: `hubFolk.test.ts`: appearance `hermit` with a `folk_hermit` sheet present resolves to it.
- GREEN: the `BESPOKE_FOLK_SHEETS` entry; then the bake.
