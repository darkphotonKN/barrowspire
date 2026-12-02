---
id: I-PG5A4-6
status: open
implements: FS-PG5A4
blocked_by: [I-PG5A4-1, I-PG5A4-2, I-PG5A4-3, I-PG5A4-4, I-PG5A4-5]
labels: []
title: "FS-PG5A4 slice 6: the owner's local check of the tutorial cards and their seen-state (game-client, api-gateway, auth-service)"
---
Implements FS-PG5A4 §Acceptance Criteria

**HITL: the owner's.** Run on his local air stack (never an agent-started backend), after the
auth-service migration has run there.

## What to Check

1. The gallery's `tutorial-cards` card: the look of both cards (D1: "make it nicely"), the Alt key
   cap and the amber outline, the Spire picture.
2. A fresh account: first character into the town sees the welcome after the arrival card; the world
   behind is dimmed, clicks and keys do nothing, Esc does nothing, the button or Enter closes it.
3. That account's first run: the first chest or detected trap in view raises the Left Alt card;
   monsters keep acting under it.
4. A second character, a reload and another browser: neither card shows again.
5. The copy (§E R33, R35) and the open points listed under the FS's *Open for the owner*.

## Acceptance Criteria

- [ ] The owner accepts the look, the copy and the behaviour, or files what to change.

## Blocked By

I-PG5A4-1 … I-PG5A4-5.

## Spec Reference

FS-PG5A4 §Acceptance Criteria, *Open for the owner*.
