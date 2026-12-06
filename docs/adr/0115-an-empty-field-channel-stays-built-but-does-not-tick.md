# ADR-0115 — An empty field channel stays built but does not tick

Status: accepted
Date: 2026-12-05
Scope: `game-server/game-service` (field world tick loop: monster AI, movement, combat, respawn
timers)
Specified by: FS-JMQ16 (linked field worlds and interiors, draft)
Refines: [ADR-0030](0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md)
("always on, like the hub"): the channel is still built at boot and kept for the pod's life, but it
sleeps while empty. Not a supersession; the channel model stands.
Reverses: [FS-X2F2H](../specs/X2F2H-field-worlds-and-gentle-meadows.md) D21 ("an empty field stays
awake")

## Context

Scoping session for the field-world expansion (owner-approved under a charter, 2026-12-05).
Recorded without adversarial review.

ADR-0030 has each pod create its field worlds at boot and keep them "always on, like the hub", and
left open whether an empty field should sleep; FS-X2F2H D21 resolved that to the charter default:
it stays awake. With two fields that cost little. The expansion adds about 13 field worlds per pod
(new zones, four castle floors, tomb levels; ADR-0113). Most are empty most of the time, and every
awake one burns pod CPU on monster AI, movement and respawn timers for nobody.

## Decision

**A field channel with no player in it stays built but does not tick.** It skips monster AI,
movement, combat and respawn timers. It **wakes on the first arrival** and sleeps again when the
last player leaves.

## Consequences

- Idle CPU per pod scales with occupied fields, not with the number of fields; the expansion's
  extra worlds cost memory, not ticks.
- Respawn timers keep wall time while a field sleeps: on waking, every respawn that fell due while
  it slept fills at once, so a player walking in finds the zone populated. The catch-up is a
  bookkeeping pass, not a tick: no AI, movement or combat runs while the field is empty.
- Arrival into a sleeping field must not show a frozen first frame: the world wakes before the
  arriving player's first snapshot.
- ADR-0030's "always on" now reads "always built"; its header carries `Amended by: ADR-0115`, its
  body is untouched (append-only).
