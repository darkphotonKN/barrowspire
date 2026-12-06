# ADR-0120 — A run's floors persist for its life, and the party moves between floors together

Status: accepted
Date: 2026-12-05
Scope: `game-server/game-service` (the run session's floor change and floor build), `game-client`
(the per-floor fog it keeps for a run)
Realized by: [FS-2A6D8](../specs/2A6D8-kept-floors-and-stairs-down.md) (kept floors and stairs
down), and makes recoverable the missed switch of
[FS-36KZS](../specs/36KZS-mystery-walls-and-the-hidden-escape.md) (the hidden escape)
Builds on: [ADR-0060](0060-the-floor-map-is-sent-once-and-snapshots-are-cut-per-recipient.md) (the
floor map is sent on every arrival), [ADR-0092](0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md)
(a floor's way up never needs a class, a page or a second delver)

## Context

A run is one ECS world. Today a floor change wipes that world and generates the next floor fresh:
`climbStairs` → `requestFloorChange` → `buildFloor` in `internal/game/session.go`. Nothing of a
left floor survives, so a floor once left can never be returned to, and the climb is one-way.

On 2026-12-05 the owner scoped the hidden escape (FS-36KZS): one escape door and one switch a run,
each in a mystery chamber, on two different floors, the switch always lower. A party that climbs
past an unfound switch then holds a door it can never unlock. The owner asked whether the party
could "go up and down freely, cuz being stuck isn't fun", and chose descent as its own capability
(FS-2A6D8) over parking it.

Going down needs the floor below to still be the floor the party left. Three shapes were weighed:

- **Regenerate the floor below fresh on return.** Free to build, but it rerolls monsters and loot,
  so backtracking becomes a farm.
- **Keep every visited floor live**, simulated while the party is elsewhere, so a party may also
  split across floors. That needs several worlds a run, each with its own loop and its own cut of
  the party.
- **Keep every visited floor frozen**, one active world, the party always together. The floor's
  layout cannot be regenerated: its seed comes from the session's advancing `spawnRand` stream,
  its seals and hidden rooms are drawn for the delvers alive at the build, its fixtures come from
  that same stream, and its nav grid changes as barriers open. So a kept floor holds its built
  layout and its live entities, and nothing of it is built again.

The owner went straight from scoping to a charter ("lock it, and make all decisions from here on
yourself, build it"), which carried the third.

Recorded without adversarial review: no `challenge-me` pass; approved under the 2026-12-05 charter.

## Decision

1. **A run's floors persist for its life.** When the party leaves a floor, its world state is
   stored; when the party comes back, by the stairs down or by climbing back up, that floor is
   restored exactly as it was left. Only a floor never visited in this run is generated.
2. **A kept floor stores its built layout and its live entities; nothing is regenerated.** The
   layout is kept as built: the dungeon, the nav grid as it now stands, the floor pool, the
   occupied areas and the size. The entities are moved out of the run's entity manager and back
   in, the same pointers with the same ids, never snapshotted to data: monsters (alive with their
   health, or dead), containers and what is left in them, items on the ground, seals and gates,
   traps detected or sprung, secret doors and mystery walls opened, the fountain's pool, the
   encounter's progress, the switch pulled, altars spent, and hired allies left behind.
3. **Nothing respawns and nothing rerolls.** A return never adds a monster, refills a container or
   rolls loot again. Backtracking can never farm.
4. **A left floor is frozen.** It is not simulated while the party is elsewhere: monsters left
   mid-fight resume where they stood. A run still has one active world at a time.
5. **The party moves between floors together.** Going down needs every in-play delver gathered at
   the stairs down, the same rule as going up (FS-F6F88). A party split across floors is not
   possible.

## Consequences

- A missed switch is no longer a dead end: the party walks back down to it. The hidden escape does
  not depend on this (the switch is always lower, so one climb can solve it); this only makes the
  miss recoverable.
- The floor change stops being "wipe and build". The session gains a per-run store of kept
  floors, keyed by depth, at most 10 entries a run (the tallest Spire), each one floor's built
  layout and its entities (FS-2A6D8 §A R3).
- Nothing about a floor's build needs to be reproducible: the advancing `spawnRand` stream, the
  delvers alive at the build and the barriers opened since all stay baked into what was kept.
- Entity ids survive a round trip, since the same entities come back; the client may key what it
  holds by id across a return.
- Every piece of floor state held outside the floor's entities (on the session rather than on a
  component) must join the kept floor, or it silently resets on return. Things that are a delver's, not a floor's (statuses, the Altar of
  Transferring Light's one sending a run), stay on the delver.
- The floor map is re-sent on every arrival as today (ADR-0060). The client keeps each floor's
  explored fog for the run, so a return shows what was already seen.
- Leaving a floor cancels a timed interact in progress (FS-MQYEX), as any floor change does.
- One active world a run keeps the session's tick, interest cut and broadcast unchanged. The cost
  is that a split party is ruled out; lifting that would need several worlds a run and a new
  decision superseding Decisions 4 and 5.
- Settlement is unaffected: it reads the run, not its floors. The matchmaker is untouched.
