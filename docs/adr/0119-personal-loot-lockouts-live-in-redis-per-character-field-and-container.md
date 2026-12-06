# ADR-0119 — Personal loot lockouts live in Redis, per character, field and container

Status: accepted
Date: 2026-12-06
Scope: `game-server/game-service` (where a personal container's lockout is kept, who decides an
open, what happens when that store is away), `game-client` (only that a personal container's look
is the recipient's own). Not which containers are personal or their loot tables (FS-RSRDG).
Specified by: [FS-RSRDG](../specs/RSRDG-the-ashmar-sands-and-its-tombs.md) `§Change: Tomb loot
2026-12-06`.
Builds on: [ADR-0113](0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md)
(the tombs are field worlds), [ADR-0115](0115-an-empty-field-channel-stays-built-but-does-not-tick.md)
(an empty field channel does not tick), [ADR-0114](0114-a-field-journey-settles-once-when-the-player-leaves-the-linked-fields.md)
(a body crosses gates and pods as a journey).

## Context

The owner asked for a few tomb urns and the open sarcophagus in a burial chamber to be lootable
as personal loot, the MMO default: each character rolls their own loot when they open one, nobody
else sees it taken or empty, and the same character cannot open it again until a lockout has
passed (15 min for an urn, 30 for a sarcophagus, tunable).

Every other container in the game is shared: one roll, held on the container entity, taken by
whoever reaches it first, its restock clock on the entity. A per-character lockout cannot live on
the entity. A field channel is one of several pods' copies of the field (FS-X2F2H), a body is
handed between channels and pods as it crosses gates or travels with a party (ADR-0114), and an
empty channel stops ticking (ADR-0115), so an in-memory lockout would be wrong on another pod,
forgotten on a handoff and frozen while nobody is in the field. A database row per open would hold
across all of that but needs a migration, a sweeper for expired rows and a round trip on the
character's critical path for state that is worthless once it expires.

The pod already holds one go-redis client shared by the party store, presence, the hub occupancy
index and chat (FS-NCC9J), and Redis is already a hard dependency of the pod's boot. Decided by
the owner's brief ("the industry default"). Recorded without adversarial review: no
`challenge-me` pass was run.

## Decision

1. **One Redis key per lockout:** `loot:lock:<character id>:<field id>:<container name>`, the
   container named by its stable name in the hand-laid layout (never the entity's per-boot uuid).
   It is written with a TTL equal to the lockout and never deleted by the game: it expires.
2. **The open is claimed atomically:** `SET key 1 NX PX <lockout ms>` in one script that answers
   either "claimed" or the key's remaining PTTL. Claimed, the character rolls their own loot; not
   claimed, the open is refused as spent with the time left. A double click, two channels or two
   pods racing the same character's open get one roll between them.
3. **Redis decides; nothing else does.** A pod's, channel's or party's memory of who opened what
   only draws the state (which containers look spent to whom) and dedupes a click already in
   flight. It never grants or refuses an open on its own.
4. **Fail closed.** When Redis cannot answer the claim (an error or a timeout), the open is refused
   with a "try again" reason and nothing is rolled. A missed roll is a retry; a granted one with no
   lockout behind it is a duplicate the owner did not ask for.
5. **Off the tick.** The claim, and the read of a character's lockouts as their body arrives in a
   field that has personal containers, run on their own goroutine with a short timeout; the answer
   comes back to the world through its intent queue, as a wallet debit's does ([ADR-0093](0093-an-in-run-purchase-debits-the-wallet-over-grpc-at-the-moment-of-sale-off-the-tick-idempotent-per-purchase.md)). The tick
   never waits on Redis.
6. **The lockout outlives the loot.** A character's rolled but untaken items are theirs only while
   their body is in that channel and the lockout runs: leaving the field, crossing a gate, a
   disconnect, or the lockout ending lets them go. The lockout itself stands in Redis regardless.

## Consequences

- A lockout holds across pods, field channel moves, party travel, sleeps and restarts of a channel
  with no game code to sweep it; Redis TTL is the cleaner.
- Redis becomes a gameplay dependency for these containers, not only a social one: if Redis is
  down they do not open. Shared chests and every other container are untouched by it.
- A Redis flush or failover that loses keys lets characters loot early once. Accepted: the loot is
  field-tier, and persistence across a Redis loss is not worth a database table.
- One extra round trip per personal open, and one pipelined read per arrival in such a field.
- Untaken personal loot vanishes when its owner leaves; nothing is mailed, banked or dropped.
- A future personal container elsewhere (a field chest made personal, a boss's personal chest)
  reuses the same key shape and store; this ADR is not tomb-specific.
