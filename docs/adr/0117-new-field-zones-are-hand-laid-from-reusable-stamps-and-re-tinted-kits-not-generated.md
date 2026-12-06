# ADR-0117 — New field zones are hand-laid from reusable stamps and re-tinted kits, not generated

Status: accepted
Date: 2026-12-05
Scope: `game-server/game-service` (field layouts as data), `game-client` (baked art kits and their
tints)
Applies to: FS-W7RM2, FS-94CK3, FS-RSRDG, FS-T1V3G (drafts)
Related: [ADR-0030](0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md)
("a generated field has its own seed and layout per pod"),
[FS-3QHQZ](../specs/3QHQZ-forlorn-forest-and-branching-trails.md) (the branching-trail generator),
[ADR-0020](0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) (baked art)

## Context

Scoping session for the field-world expansion (owner-approved under a charter, 2026-12-05). The
expansion adds the Wayfarers' Road, the Greywold Barrens with Castle Varnhold, the Ashmar Sands with
three tombs, and the Forlorn Fen, which replaces the generated Forlorn Forest. These zones carry
fixed landmarks, lore objects, residents and field bosses that must sit where they were designed.
A generated layout cannot place them, and under ADR-0030 each pod would draw a different map. The
maps are also big, and both tokens and art are costly to spend per zone.

## Decision

**New field zones are hand-laid, from reusable stamps and re-tinted kits.** A **stamp** is a
reusable layout piece (a camp, a ruin, a dune cluster, a castle room, a corridor, a tomb chamber)
placed as data. Art re-tints existing baked kits and adds new pieces only where a zone needs them.

**The branching-trail generator (FS-3QHQZ) stays in code**, but no zone uses it once the Forlorn
Fen replaces the Forest.

## Consequences

- Landmarks and lore sit where designed, and every pod's channel of a zone is the same map.
- Big maps come cheaply by composing stamps; a new zone is mostly data.
- Re-tinting keeps the art budget down; the north/south tints follow ADR-0116.
- A dead generator stays in the codebase until someone decides to remove it.
- Hand-laid maps do not vary between visits; replay variety must come from monsters, loot and
  respawns, not layout.
- Rejected: **generated layouts per pod** (landmarks can't be placed; every pod differs).
