# ADR-0118 — The class book and the roll work in every world but the town

Status: accepted
Date: 2026-12-06
Scope: `game-server/game-service` (which worlds take a page cast and a `roll`, what a page's
effects and limits mean outside a run, and Recall's guard), `game-client` (where `K`, the book
icon and Space are live). Not the pages' numbers or the roll's numbers.
Specified by: [FS-X2CMM](../specs/X2CMM-class-books.md) `§Change: Owner review 2026-12-06`,
[FS-7P736](../specs/7P736-dodge-roll.md) `§Change: Owner review 2026-12-06`.
Supersedes: the "runs only" charter defaults of FS-X2CMM (Decisions "Runs only", §A R4, §F R32,
§G R36, story 29, the wire table's "run only", Out of Scope "Pages in the hub or the fields") and
FS-7P736 (R1, R6, R13, the acceptance lines naming the hub or a field, Out of Scope "Rolling in the
hub or a field"). Those were charter defaults, not ADRs, so no ADR is superseded.
Precedent: [ADR-0082](0082-passive-points-are-spent-only-in-town-and-take-effect-at-the-next-seating.md)
(the town is the one world set apart for passive spending).
Builds on: [ADR-0113](0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md)
(interiors are field worlds), [ADR-0030](0030-ability-aiming-is-client-presentation-the-server-holds-resolved-casts.md)
(the server judges every cast).

## Context

The owner played the areas-development build on 2026-12-06. The class book (FS-X2CMM) and the
dodge roll (FS-7P736) were built for escape runs only, under charter defaults whose reasons were
"the pages answer Spire floors" and "the hub and fields have no fights to dodge". The
areas-development charter then added fields and interiors that are full of fights: the Wayfarers'
Road's bandit camps, the Greywold Barrens and Castle Varnhold, the Ashmar Sands and its tombs.
A player who can roll and read pages on a Spire floor, and then cannot in a castle or a tomb with
the same monsters at the same pace, meets a rule with no reason they can see.

The town is different. It is the safe, social world where nothing attacks and players gather;
rolling and casting there would only be noise. ADR-0082 already sets the town apart as the one
world where passive points are spent; this decision sets it apart the other way.

Decided by the owner at the review ("the class book and the roll work in every world but the
town", "more pages will come"). Recorded without adversarial review: no `challenge-me` pass was
run.

## Decision

1. **The town (world type `hub`) is the one world that refuses the class book and the roll.**
   A page cast and a `roll` are refused there as they were outside a run before: silently, nothing
   spent. `K`, the corner row's book icon and Space are inert there.
2. **Every other world takes them**: fields, interiors (Castle Varnhold's floors, the tombs, the
   cellars, every interior field world under ADR-0113) and escape runs. The world-type test is
   "not the hub", never "is a run", so a world type added later takes pages and the roll unless a
   decision says otherwise.
3. **A page whose effect means little outside a run may still be cast.** No page is withheld
   from a field for being weak there (a Far Hand with no lever in reach, a reveal with no trap to
   find). The book is the same book in every world; more pages will come, and a per-page world
   list is not kept.
4. **One guard: Recall never pulls a player who is not in the caster's party.** In a run every
   delver is the caster's party, as today. In any other world Recall pulls only living players in
   the caster's world who are members of the caster's party as the session knows it; if the
   session does not know the caster's party membership, Recall is refused, nothing spent. A field
   is shared with strangers, and a pull that moves someone who never agreed to it is the one page
   effect that could be used on another player against their will.

## Consequences

- One rule for players: "you can't do it in town". Fields and interiors feel like the same game
  as the Spire.
- Pages tuned against a run (once per floor, cooldowns sized to a 6–10 minute floor) now run in
  worlds with no floors. The FS change defines what a floor means outside a run; the tuning is
  revisited if a page proves too strong in the open fields.
- Book effects and book states now exist in shared, long-lived worlds with strangers in them, so
  they are cut per recipient there as every field entity is.
- Recall needs party membership in a field. The session's party cache supplies it; a cache that
  does not know the caster makes Recall refuse rather than guess. A stale cache can refuse a
  Recall that would have been fine; it can never pull a stranger.
- Rejected: **runs only** (the old default: the new fields and interiors are fight worlds, and the
  rule read as arbitrary there); **a per-page list of worlds** (a table to keep for every new page,
  for effects that are harmless when weak); **pages everywhere including town** (noise in the safe
  social world, and nothing to fight).
- Reviewers can read a world test of `== run` on a page cast, its cast-time counting, book effects
  or the roll as a violation of this ADR.
