---
id: I-8RZ51-30
status: done
implements: FS-8RZ51
blocked_by: []
labels: [ready-for-agent]
title: "FS-8RZ51 slice 30: losing every rank and the specialization shows from one state to the next (game-client)"
---
Implements FS-8RZ51 §Change: A reset at the Confessor, §U-E (U36)

**Author: agent.** State-driven, so it needs no server: fixtures of a state with ranks and a
specialization followed by one with none.

## Files it expects to touch

Find each by the named class or module; tests first, fixes only where a test fails.

- the tree overlay model and its test (`game-client/src/ui/passiveTreeModel.ts`, R41): every point
  unspent, no node held
- the character panel's Passives group (R44) and its test
- the ability bar's key 3 (`tree_ability_cost` absent, FS-Q18Q3) and its test
- `NameplateTitle` (FS-E1ZDG §K.41) and its test: the title comes down, own and others'
- `SpecLooks` and the spec aura (FS-1J1CB) and their tests: re-dressed to the base class sheet,
  aura gone, own and others'

## What to Build

Tests that each of those follows the loss of every rank and the specialization from one state to
the next, for the player and for a party member they see, and the smallest fix where one does not.

## Acceptance Criteria

- [ ] The client line "From one state to the next after a reset …" of FS-8RZ51 §Change: A reset at
      the Confessor §Acceptance Criteria, each part with its own test.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Blocked By

None.

## Spec Reference

FS-8RZ51 §Change: A reset at the Confessor: U36, §Edge States (a party member watching, the tree
opened at once). User stories 8, 12, 15.
