# ADR-0121 — Quests are a module in game-service that owns its own tables

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (where the quest system lives, what it stores, where quest
definitions come from). Not what a quest is or how it plays (FS-VHYYH).
Specified by: [FS-VHYYH](../specs/VHYYH-quests.md).
Builds on: [ADR-0015](0015-hub-and-runs-share-one-process-and-one-connection.md) (hub and runs
share one process and one connection), [ADR-0023](0023-one-postgres-instance-database-and-role-per-service.md)
(a database and a role per service).
Related: [ADR-0083](0083-character-service-owns-passive-ranks-and-the-spend-rule-is-one-shared-package.md)
(character-service owns passive ranks: the pattern not followed here),
[ADR-0122](0122-gameplay-facts-leave-through-one-in-process-outlet-and-quests-only-subscribe.md),
[ADR-0123](0123-a-quests-rewards-are-paid-items-first-then-under-one-derived-key-and-finished-at-the-players-next-connection.md).

## Context

Challenged with `/challenge-me` on 2026-12-11.

The owner asked for a quest system that runs through the whole game and "works on its own,
instead of logic added everywhere". Three homes were weighed.

- A new quest-service fed by outbox → AMQP → inbox gives the hardest boundary, a process
  boundary. Progress would reach the screen about a second late (the outbox relay polls), and the
  owner rejected any visible delay: a kill must count when it happens.
- A split, with a quest-service owning quests and a tracker in game-service counting, shows
  progress at once but puts quest knowledge in two places with a sync between them.
- character-service, which already owns passive ranks, is closest to how traditional MMOs keep
  quest progress with the character. It still leaves the counting in game-service.

Traditional MMOs keep the quest system inside the game server: counted in-process, defined as
data loaded at startup, saved with the character. game-service differs from them in one way: it
has no domain tables. Its only migration is the outbox; durable player state lives in the
services that own it.

The owner does not need to add quests without a restart.

## Decision

1. The quest system is a module inside game-service, in its own package, entered only by
   gameplay facts (ADR-0122) and by the player's quest commands (take, abandon, turn in).
2. The module owns its own tables in game-service's database, the first domain tables
   game-service has. They hold two things: each character's quest state, and the rewards owed at
   a turn-in (ADR-0123). No other package reads or writes them.
3. Quest definitions are data files in the repository, read into memory at startup. Startup
   validates every definition and refuses to start on an error. Definitions are not stored in the
   database. Adding a quest is a file, a commit and a restart.
4. Progress is counted in memory on the tick the fact happens and shown at once. It is saved
   periodically, at once when an objective is met, and always before the player leaves a world,
   so the pod that seats the character next loads what the last one counted. Saving never blocks
   the game loop.
5. A shipped quest's objectives are not edited; a changed quest ships under a new id. The
   in-progress state of a removed quest is void.

## Consequences

- A kill shows on the quest log in the tick it happens, and there is no second copy of progress
  to reconcile.
- game-service stops being a service without domain data. Its database gains migrations, and its
  connection pool carries regular writes for the first time; the pool's size has to be checked
  against that load.
- A crash loses the counts since the last save, a few seconds at most, except the count that met
  an objective.
- The boundary inside the process is kept by rule and by lint, not by the compiler: no package
  may import the quest package (ADR-0122).
- Facts from other services (a marketplace sale, a level-up) are out of reach until game-service
  gains an AMQP consumer; it has only a sender today.
- Adding a quest restarts game-service, which ends runs in progress.
- Moving quests to their own service later is not a goal of this design.
