# ADR-0113 — Interiors and floors outside the Spire are field worlds joined by gates

Status: accepted
Date: 2026-12-05
Scope: `game-server/game-service` (field worlds, gates, the world switch), `game-client` (the
field scene, gate and door transitions)
Specified by: FS-JMQ16 (linked field worlds and interiors, draft); used by FS-94CK3 (the Greywold
Barrens and Castle Varnhold) and FS-RSRDG (the Ashmar Sands and its tombs)
Builds on: [ADR-0030](0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md)
(a field world is a per-replica channel entered by a local world switch)
Related: [FS-B0H2D](../specs/B0H2D-enterable-town-buildings-and-the-inn.md) (town buildings: a door
gap and a lifted roof inside the hub world)

## Context

Scoping session for the field-world expansion (owner-approved under a charter, 2026-12-05). The
expansion adds buildings a player goes *into* outside the Spire: Castle Varnhold, four floors high,
in the Greywold Barrens, and three desert tombs in the Ashmar Sands. The game already has two ways
to show an inside:

1. **The town's roof-lift building** (FS-B0H2D): the building sits in the hub world; its roof hides
   while the player is inside so the furnished room shows. One floor, same world, same plane.
2. **A separate world** reached by a world switch, as every field world is (ADR-0030).

A multi-floor building in one world puts its floors in one plane: floor 2 has to sit somewhere, and
seen from outside the castle's upper storeys have to be modelled as exterior art. A third shape, all
interiors as offset regions inside one large world, grows the world's walls and its broadcast area
and isolates nothing.

## Decision

**An interior or a floor outside the Spire is its own field world.** A castle floor or a tomb level
is a field world like any other: a per-replica channel on every pod (ADR-0030). It is entered
through a **door gate** in its parent field; **stairs are a gate** to the next floor's world. Gates
use the existing local world switch.

Small single-room huts inside a field may still use the town's roof-lift building in the field's
own world; this ADR is about multi-floor buildings and dungeon-like interiors.

## Consequences

- **"Outside goes black" for free.** An interior world holds only the interior; nothing outside
  needs hiding or drawing.
- **No exterior modelling of upper floors.** The castle's outside is one exterior piece in the
  Barrens; each floor is laid flat in its own world.
- **Fixed, hand-laid floors** (see ADR-0117), each a world of its own size.
- **Reuses the world switch.** No new transition mechanism; gates gain a target world and a
  landing point, and a field may have several gates.
- **More channels per pod.** Each floor and tomb level is one more always-built world on every pod;
  the idle cost of that is addressed by ADR-0115.
- **Crossing has a seam.** Moving floor to floor is a world switch, not a walk; the client shows the
  transition. How a crossing carries the player's state is ADR-0114.
- Rejected: **town-style roof-lift interiors** for multi-floor buildings (floors overlap in one
  plane, upper floors' exteriors would need modelling); **offset regions inside one big world**
  (walls and broadcast grow, no isolation).
