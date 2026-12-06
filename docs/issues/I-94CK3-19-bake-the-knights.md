---
id: I-94CK3-19
status: done
implements: FS-94CK3
blocked_by: []
labels: [ready-for-agent]
title: "FS-94CK3 slice 19: bake the Undead Knight, its elite and Sir Corvane on the shared humanoid rig (game-client bake)"
---
Implements FS-94CK3 §G R37, §H R45, §J R59

**PRESENTATION-ONLY: skips code-review** (standing order). **Lane: agent (AFK).** Never blocks
slices 2 and 13, which draw stand-ins until these land.

## What to Build

- **The knight** (R37): a new builder `characters/knight.js` on the shared rig (ADR-0021): a skull with
  ember eyes under an open-faced great helm; rust-pitted plate reusing the warrior kit's plate where
  it fits; a tattered tabard (oxblood field, a pale tower); arming sword and heater shield. Clips:
  idle (shield up, still), walk (a measured march), attack (a chop over the shield), death (to its
  knees, then down, the eyes going out). Elite: blackened steel, tall crest, torn half-cape, brighter
  eyes. Sheets `creature_undead_knight_base`, `creature_undead_knight_elite`, group `undead_knight` (corrected 2026-12-06 by the coordinator's
  ruling: `knight` is the player knight class's resident group; FS-94CK3 R37 amended).
- **Sir Corvane** (R45): the builder at boss tier (~2.0×), a crown-helm of iron spikes, a long
  tattered cape, a broadsword; a `charge` clip (shield lowered, a driving rush), the attack swept wide.
  Sheet `creature_knight_lord_base`, group `knight_lord` (on demand).

## Acceptance Criteria

- [ ] The sheets exist in the manifest under their groups; no shipped atlas changed.
- [ ] Bake tests for the builder and clips pass (the `charge` clip present on the lord only).
- [ ] A contact sheet for the owner.

## Files expected to touch

- `game-client/tools/bake/page/characters/knight.js` (new) + `knight.test.mjs`, `characters/cast.js`,
  `characters/warriorKit.js` (reuse only), `characters/clips.js`
- `game-client/tools/bake/page/catalogue.js`, `game-client/public/art/` (generated), the manifest (**shared bake files**)

## Blocked By

None.

## Spec Reference

FS-94CK3 §G R37, §H R45, §J R59; D10, D12; Acceptance Criteria (look) "the knight, elite knight and knight-lord".
