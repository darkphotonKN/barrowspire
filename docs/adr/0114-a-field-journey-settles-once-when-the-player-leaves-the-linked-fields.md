# ADR-0114 — A field journey settles once, when the player leaves the linked fields

Status: accepted
Date: 2026-12-05
Scope: `game-server/game-service` (field world switch, settlement through the match-end outbox,
death and respawn in fields)
Specified by: FS-JMQ16 (linked field worlds and interiors, draft)
Builds on: [ADR-0030](0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md),
[ADR-0113](0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md)
Related: [FS-X2F2H](../specs/X2F2H-field-worlds-and-gentle-meadows.md) §B and §F (a field *visit*
settles on every leave through `MatchEndedEvent` + `ItemsExtractedEvent` with `world_type = "field"`)

## Context

Scoping session for the field-world expansion (owner-approved under a charter, 2026-12-05).
Recorded without adversarial review.

FS-X2F2H settles a field *visit* on every leave: a snapshot of body, satchel and XP goes through the
match-end outbox, and the next world's body is built afresh from items-service. That was fine with
one gate in and out of each field. ADR-0113 links fields to each other and turns floors into worlds,
so a single trip can now be Meadows → Wayfarers' Road → Greywold Barrens → castle floors 1 to 4. If
every crossing settled, that trip would settle six or more times and re-read the loadout each time,
and one items-service hiccup would refuse entry halfway up a staircase.

The standard pattern is a persistence boundary at leaving the system and an in-process transfer
inside it.

## Decision

1. **Crossing between linked field worlds is an in-process transfer.** Moving through a gate, door
   or stairs between field worlds on the same pod carries the in-memory body, satchel and XP tally
   across. No settlement, no items-service read.
2. **A journey settles once,** through the existing match-end outbox (FS-X2F2H §F, `world_type =
   "field"`), only when the player leaves the linked fields: on return to the hub, on a disconnect,
   or on leaving for the roster. The **journey** replaces the per-field *visit* as the unit that
   settles (one id per journey, minted on leaving the hub).
3. **Death respawns at the way in** the player last used on that world (the gate, door or stairs
   they entered it by), not at a fixed field entrance.

## Consequences

- One settlement and one loadout read per trip, however many worlds it crosses; a crossing cannot
  fail on items-service.
- A pod crash or a lost connection mid-journey loses more unsettled gain than a per-field visit
  did (the whole journey's, not one field's). Accepted: field death costs nothing, and nothing
  carried in was at risk (ADR-0030).
- FS-X2F2H's "settles on every leave" is narrowed: a leave *to another linked field* is not a
  leave. The settle-exactly-once race rule (whichever of leave, disconnect, `leave_hub`,
  `enter_hub` removes the body first settles) still holds, now per journey.
- character-service still keys XP grants on `(session_id, character_id)`; the journey id plays the
  visit id's role, so it must be fresh per journey.
- Respawn needs each body to remember its last way in per world.
