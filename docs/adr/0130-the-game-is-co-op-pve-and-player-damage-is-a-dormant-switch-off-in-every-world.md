# ADR-0130: The game is co-op PvE, and player damage is a dormant switch, off in every world

Status: accepted
Date: 2026-12-14
Scope: `game-server/game-service` (whether a player's hit can land on another player, in any
world type), `game-client` (how other players are presented). Not player-player collision, which
FS-77AB6 R13 and FS-0XMCP R26–31 own.
Specified by: [FS-77AB6](../specs/77AB6-monsters-and-combat.md) §Requirements 12 and 40, its
Decisions ("PvP removed but dormant") and Rejected alternatives ("Keeping PvP alongside
monsters"); [FS-X2F2H](../specs/X2F2H-field-worlds-and-gentle-meadows.md) D9 ("No PvP in
fields").
Records after the fact: the decision was made in the FS-77AB6 scoping session (2026-10-08) and
restated per world in the specs above. No ADR held it until now. This ADR records it and changes
nothing.
Related: [ADR-0036](0036-buildings-have-an-exterior-and-an-interior.md) (accepts a visual-only
leak because "No PvP exists"), [ADR-0118](0118-the-class-book-and-the-roll-work-in-every-world-but-the-town.md)
(Recall's party guard in shared worlds).

## Context

Barrowspire began as a PvP extraction game: delvers raced each other to the escape and the run
ranked them by finishing position. FS-77AB6 brought monsters, levels and a demon boss, and with
them a choice between three shapes:

- **Co-op PvE.** Players fight monsters together. Difficulty comes from the world and is
  legible: nameplates show level and elite status.
- **PvPvE.** Monsters, and players who may also kill each other. This is the classic
  extraction-game tension, at the cost of balancing two kinds of threat at once.
- **Pure PvP.** The old game, with monsters as decoration.

The game has since grown in a co-op direction. There is a persistent hub, then shared field
worlds full of strangers (FS-X2F2H, FS-JMQ16). Runs start without waiting for a full party
because "a missing player makes it harder, not void" (FS-K2HKP). XP flows through the kill
record, there are hired allies and an archer's wolf, and class-book pages such as Recall act on
the party. In a co-op world, each of these is a small, bounded feature. Each one would need
anti-griefing rules if players could hurt each other.

Even so, the owner wanted the option kept open. The PvP code was a working combat path, not dead
weight, and deleting it would mean rewriting it if PvP ever returned.

Recorded without adversarial review: no `challenge-me` pass was run on this decision.

## Decision

1. **Barrowspire is co-op PvE for now.** No player's hit lands on another player in any world:
   escape runs, the town, fields or interiors.
2. **Player damage is a switch, not a deletion.** `systems.PlayerDamage` is set when a world is
   built, from `constants.RunPlayerDamage` (`false`), and passed to the `CombatSystem`, the
   projectile system and monster area attacks. `CanHit` is the one place it is read. While it is
   off, a player-on-player hit is discarded with no damage, no crit roll and no cooldown spent,
   and projectiles pass through players. The code behind the switch is kept and tested on: one
   test turns it on to prove the formula still lands on players.
3. **A client never sends the setting.** It is fixed at world build. Turning PvP on is a code or
   config change, never a player action.
4. **Features built from here assume co-op, and say what happens in a PvP world where it
   matters.** FS-X2CMM already does this: in a world with player damage on, no book effect
   becomes a weapon against players, Recall and ally pages stay within the party, and the wolf
   is still spared. Any feature that could hurt or move another player follows the same pattern.

## Consequences

- One rule for players: other players are allies. The client treats every other player as an
  ally (FS-77AB6 R40) and builds no hostile-player presentation.
- Shared worlds with strangers need only light guards against nuisance, not combat rules.
  ADR-0036 can accept that a curious player reads game-state from behind a wall. ADR-0118 needs
  only one Recall guard. Shared containers go to whoever reaches them first, and that race is
  the only contest between players.
- The extraction-game tension of a rival player at the escape is gone. Runs lean entirely on
  monsters, floors and the clock for pressure.
- PvP-era leftovers stay parked rather than removed: `end_game`'s `position` ranking and the
  per-player match stats in stats-service, commented out with a PvE TODO.
- Dormant code has a cost. Every new combat path has to route through `CanHit` with the switch,
  or it would bypass PvP-off when PvP is off and fail to honour it when PvP is on. The one test
  that runs with the switch on is the only guard against bit-rot.
- **What reopening it takes.** Bringing PvP back supersedes this ADR and needs, at least: where
  it applies (opt-in arenas, flagged field zones, or PvPvE delves), which turns the single
  constant into a per-world setting; hostile-player presentation and targeting on the client; a
  griefing review of every party-scoped feature (Recall, allies, draughts, shared XP); and a
  rethink of end-of-run ranking and stats.
- Rejected: **PvPvE now** (two threat models to balance while the monster loop was new; FS-77AB6
  rejected it "for now"); **deleting the PvP code** (a working path the owner may want back);
  **PvP in fields only** (FS-X2F2H D9: sharing a field is meant to be co-operative).
- Reviewers can treat as a violation of this ADR: a hit path that resolves player damage without
  going through `CanHit`, a world built with player damage on and no superseding decision, or a
  client message that can set the switch.
