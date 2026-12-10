# ADR-0122 — Gameplay facts leave through one in-process outlet, and quests only subscribe

Status: accepted
Date: 2026-12-11
Scope: `game-server/game-service` (how the quest module learns what happened in the game, and
which way the dependency runs). Not which facts exist or what they carry (FS-VHYYH).
Specified by: [FS-VHYYH](../specs/VHYYH-quests.md).
Builds on: [ADR-0121](0121-quests-are-a-module-in-game-service-that-owns-its-own-tables.md).

## Context

The first half (one-way dependency, subscription) was pressed on repeatedly in scoping; the
choice of one shared outlet over one subscription point per kind was not challenged.

The owner's requirement is that quests do not become logic added all over the game. game-service
already has the shape this needs for one kind of event: a run's kill records reach in-process
consumers through `Session.SubscribeKills` (FS-77AB6 §Requirements 29). Experience, drops, the
way out and unique effects subscribe there, and combat knows none of them.

Kills are the only such point. Talking to an NPC, escaping, opening a chest and buying have none.
Copying the kill pattern once per kind would mean an interface, a list and a publish function for
each, and the quest module subscribing to each.

## Decision

1. Gameplay code states **facts**: a kind, who did it, a few attributes, a count. It publishes a
   fact where the thing is certain to have happened and knows nothing of who listens.
2. All kinds of fact leave through one in-process outlet. A consumer subscribes once and receives
   every kind.
3. The quest module is a consumer of that outlet and nothing else. No package imports the quest
   package; a lint rule enforces it.
4. Kills are not re-published by combat. An adapter subscribes to `Session.SubscribeKills` and
   turns each kill record into a fact. Combat is not edited.
5. Facts and commands are different paths. A player taking, abandoning or turning in a quest
   sends a command to the quest module; that is not a fact.
6. A consumer runs synchronously on the world's own loop, as a kill consumer does, and must not
   block.

## Consequences

- A new quest of an existing kind is a data entry. A new kind of fact costs one publish line in
  the feature it belongs to, once.
- The outlet is not the quests' own: achievements, statistics or tutorial prompts can listen to
  it later without the game changing.
- A fact's attributes are loosely typed. A misspelt kind or attribute is not caught by the
  compiler; kinds and attribute names need constants and tests, and quest definitions are
  validated against them at startup (ADR-0121).
- Two event shapes exist side by side, kill records and facts, joined by the adapter.
- A feature that never publishes its fact is invisible to quests, and nothing warns of it.
