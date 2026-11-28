# FS-R82P4: The top boss's way out

> Status: draft · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (the top boss's fall opens a way out); `game-client/SPECIFICATION.md` "### Escape run" (the way out at the fallen top boss) → this FS · Related: [FS-M8CSE](M8CSE-spire-height-and-the-climb.md) (the Spire's height and its top floor), [FS-C8VM7](C8VM7-tiered-enemy-roster-and-floor-pools.md) (champion bosses), [FS-KX24C](KX24C-scarce-plunder.md) (the boss's hoard), [FS-T60CR](T60CR-run-currencies.md) (banking at escape), [FS-QPDKN](QPDKN-resolved-delver-spectate-and-leave.md), [FS-GV8WN](GV8WN-settle-on-resolve.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti: "if you can beat the final boss at the top,
you do get a free escape. That's something that we probably haven't done before and haven't
established as a rule. So let's put that in."

### What today does

- The Spire's height is rolled per run (3–10, weights 35/23/15/10/7/5/3/2). The top floor has no
  stairs. Heights 3–9 keep a champion there; height 10 keeps Daa'gon.
- Escape is only through the escape door, on every floor 2+, the top included. It starts locked and
  the floor's switch unlocks it (`session.go:2466-2556`).
- Killing the top boss grants nothing toward escape: only drops and XP.

### Decisions

- **The top floor's boss falling opens a way out where it fell** (recommended, accepted). Living
  delvers can loot the hoard first, then step through when ready. Stepping through is an escape in
  every respect (banks finds and currency, counts as escaped). It skips the switch and the escape
  door; the door stays as the other way.
- **Only the top floor's boss counts**: the champion or Daa'gon. A Blood Demon or a summoned Vorsk
  on a lower floor opens nothing.
- **The rule**: beating the Spire's top earns a free escape. Worth stating in the FS summary as the
  rule Kranti asked to establish.

### Alternatives considered

- **Instant escape on the kill, hoard auto-collected into bags.** Rejected: no time to loot, and
  bag capacity makes auto-collect messy.

### Edge cases raised

- A delver who died in the fight: dead is dead; the way out is for the living.
- The way out stays open until the run ends, so a delver can wander back to finish a chest.
- A party member arriving on the top floor after the kill can use it.
- Monsters still alive on the floor after the kill: they stay; the way out doesn't clear them.
- The boss dying to an ally or the hound still opens it.

### Open questions

- Its look: a lit stair, a breach in the wall, a portal of the Spire's own light? (art, picked via
  /variants, never blocking).
- Does it open the instant the boss dies or after a short beat (a death animation)?
- Fallback "floor of buildings" top floors: same rule, the way out at the body.

### Lane

The way out's entity, interaction and escape are game-service (Kranti's lane); its look and prompt
are the client (agent lane).
