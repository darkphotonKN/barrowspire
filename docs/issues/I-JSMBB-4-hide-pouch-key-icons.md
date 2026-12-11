---
id: I-JSMBB-4
status: open
implements: FS-JSMBB
blocked_by: []
labels: [ready-for-agent]
title: "FS-JSMBB slice 4: hide, pouch and key plain item icons, baked (client)"
---
Implements FS-JSMBB §E Requirements 28–30 (the icons)

**Author: agent**

## What to Build

Three new plain item icon models in `game-client/tools/bake/page/models/items.js`, `hide` (a folded or stretched boar hide), `pouch` (a tied leather pouch) and `key` (an iron key), in the existing plain icons' style (centred in the fixed square slot, same light and shadow, same scale feel as `scroll`/`gem`/`skull`). Bake them with the existing bake tool, add them to the plain icon list the client loads, so the dev gallery's item icons family shows them.

## Acceptance Criteria

- [ ] `hide`, `pouch` and `key` are modelled, baked and loaded with the plain icons.
- [ ] The gallery's item icons family shows them; a contact sheet image of the three beside `scroll`, `gem`, `skull` is saved for the owner (docs/art/).
- [ ] Existing icon tests updated; client tsc, vitest and lint green.
- [ ] The owner's look at them (rides on I-JSMBB-7).

## Blocked By

None

## Spec Reference

FS-JSMBB §E R28, R29 (the set), R30 (the icons family). User story 24.
