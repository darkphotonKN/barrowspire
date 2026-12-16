---
id: I-J08ZC-11
status: done
implements: FS-J08ZC
blocked_by: [I-J08ZC-3, I-J08ZC-4]
labels: []
title: "FS-J08ZC slice 11: the design guideline says an outdoor world's edge is its wild edge (game-client docs, PRESENTATION-ONLY)"
---
Implements FS-J08ZC §F R30

**Lane: agent (AFK). Presentation-only:** no `/code-review` gate (FS-J08ZC header; the owner's
standing rule). Owner look checks are deferred to the end-of-run review and never block. Docs only.

## What to Build

Amend `game-client/docs/design-guideline.md`, dated and citing FS-J08ZC as earlier amendments do
(e.g. *"(Edge tint replaced by the wild edge, FS-J08ZC, YYYY-MM-DD.)"*):

- "Outside the map is dark": in an outdoor world, outside the map is its **wild edge**. Its own
  ground runs on, darkening at most ~35%, under wilderness from its own kit, and nothing past the
  edge covers a player. Only interior worlds and runs are dark there.
- "Field worlds may be daylit instead": drop the flat tint per field and the fade into it. Say past
  a field's edge its ground and road run on into its own wilderness (ADR-0131).

Earlier text is replaced in the guideline's usual way, keeping the dated trail; no FS is edited.

## Acceptance Criteria

- [ ] Both passages are amended, dated, and cite FS-J08ZC and ADR-0131. No passage still promises a
      flat tint past an outdoor world's edge.
- [ ] Terms match `game-client/CONTEXT.md` (**outdoor world**, **wild edge**, **edge kit**).

## Files expected to touch

- `game-client/docs/design-guideline.md`

## Blocked By

I-J08ZC-3, I-J08ZC-4 (so the guideline describes what was built).

## Spec Reference

FS-J08ZC §F R30; Supersession row for FS-KSD6K R19.
