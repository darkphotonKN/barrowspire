# FS-KX24C: Scarce plunder

> Status: draft · SPECIFICATION.md: none of its own: a change FS spanning several capabilities. It changes container counts and contents ([FS-KE075](KE075-floor-1-dungeon.md), treasure rooms and `ContainerRolls`), monster drops ([FS-4R9M9](4R9M9-item-levels-affixes-and-uniques.md)), the hidden room's better chest ([FS-5FZ4J](5FZ4J-sealed-floors.md)) and sacks ([FS-1D6BX](1D6BX-sacks-and-per-kind-container-views.md)); each carries `## Change: Scarce plunder → FS-KX24C` · Related: [FS-T60CR](T60CR-run-currencies.md) (the gold and gem rolls this FS sizes), [FS-9TR4A](9TR4A-challenge-rooms.md) and [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (the new reward places), [FS-P9G8R](P9G8R-drink-health-potions.md) §Change: Potion sizes, [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (fields derive their rates from these tables) · Related ADRs: [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session (the "slow crawl, slow rewards" pass). Kranti's
direction: the game is slower now (pace, roll, closer camera, harder rooms), so rewards should be
slow too. No Diablo or Path of Exile loot explosions despite the top-down look. Nothing farmable:
a delver must not be able to drop in, farm one room and escape.

### What today does (measured 2026-11-29, from the code)

- A chest is never empty (`ChestEmptyChance = 0.0`) and holds a uniform 2–4 items. Half of those
  are consumables, which today means the two health potions, so a chest averages about 1.5 potions.
  A sack is empty 80% of the time, otherwise 1 item (`loot_tuning.go:174-200`,
  `container_roll.go:83-89`). The type split is weapon 20, armor 30, consumable 50
  (`session.go:3081-3085`).
- Each floor has 3–4 treasure rooms, each with one guarded chest (`levelgen/dungeon.go:74-92`,
  `levelgen/roles.go:154-161`). The ordinary room roll gives a container 18% of the time
  (`room_contents.go:41-83`): about 1.5–2 ordinary containers a floor. Hidden rooms add a better
  chest 60% of the time on floor 2+. That is roughly 5–6 chests, about 15 items, per floor before
  any monster drops.
- Monster drop chance (`loot_tuning.go:237-290`): ghoul row 0.08, troll row 0.15, elite 0.50, boss
  1.0 for 2–3 items, Vorsk 1.0 for 3–4. The floor factor is ×(1 + 0.05 × max(0, floor−5)). A
  Blessing gives ×1.10.
- Fabled per item: Vorsk 0.003, Daa'gon 0.004, other bosses 0.002 (floor ≥6), elites 0.001
  (floor ≥6), guarded treasure chests 0.001 × floor factor (floor ≥6). Normal monsters 0.
  **Kranti: "certain creatures have a chance to drop Fabled, that remains."**

### Decisions

- **Separate buckets.** Every loot source rolls independently for: items, potions, gold, and a
  special-currency slot (diamond and fulgurite, FS-T60CR). Items are no longer the only thing in
  a chest, and potions are no longer part of the item-type split. **Kranti's words: "max is 2
  items, x potions, x gold. Chance for nothing but some gold probably is the most likely."**
- **Item cap outside bosses: 2.** No container or ordinary monster ever gives 3. Lean towards
  "if any": most of the time 0, sometimes 1, very rarely 2. Multiple items only at bosses and
  special endgame cases ("endgame meters can be higher"). A boss still drops 2–3 (Vorsk 3–4),
  so staying for the boss is worth it.
- **Fewer chests, tied to effort.** Treasure rooms go from 3–4 a floor to 1, still guarded. The
  ordinary room's "container" outcome rolls only sacks or urns, never a chest. Chests appear
  in reward places: the guarded treasure room, challenge rooms (FS-9TR4A), hidden rooms
  (FS-5FZ4J), plus the encounter's better chest and the boss.
- **Reward chests are better.** A chest earned by a challenge or a secret: always gold, 1 item
  usually, 2 sometimes, one rarity step up (as the hidden room's better chest does today).
- **Monster drops rarer** so killing isn't farming. Gold drops more often than items.
- **Potions: an extra roll of their own, kept rare.** "Sometimes there's still the odd potion."
  The merchant and the fountain become the reliable healing (FS-9JV5K §Change, FS-5FZ4J
  fountains unchanged). Potion size weights reuse the rarity weights (FS-P9G8R §Change: Potion
  sizes).
- **Party bonus.** Each extra party member raises gold and drop rates by **+20%**, up to 2 extra
  (the party cap of 3), so **+40% at 3**. Kranti: "that makes it more worth it. But not double,
  or it's too easy to have people boost others." Gold is split among the party, so each member of
  a full party gets 1.4 / 3 ≈ 0.47 of what a solo delver would: grouping isn't a gold farm. The
  bonus multiplies on top of the Blessing and the floor factor. Open: does it count members alive
  at the roll, or the roster at the floor's build? (lean: alive on the floor at the roll, matching
  the gold split).
- **Fields follow the scarcity, with no gold.** The Meadows and the Forest keep deriving their
  rates from these tables (FS-X2F2H), so they turn scarce too. They never roll gold or gems: death
  there costs nothing, so currency there would be farmable.

### Starting numbers (tuning, approved as a shape on 2026-11-29; values are play-test fodder)

| Source | Gold | Items | Potion | Gem slot |
|---|---|---|---|---|
| Sack / urn (the only ordinary-room container now) | often, a little | almost never | sometimes | never |
| Guarded treasure-room chest (1 a floor) | almost always | 0: 50%, 1: 45%, 2: 5% | sometimes | diamond rare |
| Reward chest (challenge, hidden room, encounter) | always, more | 1: 85%, 2: 15%, +1 rarity | sometimes | diamond rare |
| Fodder / brute / elite | 25 / 40 / 80% chance, small | 2 / 5 / 25% (was 8 / 15 / 50) | rare extra | elite: diamond very rare |
| Top boss, Blood Demon, Vorsk | a hoard | 2–3 as today (Vorsk 3–4), Fabled odds kept | none | diamond likely-ish, fulgurite rarest |

- The gold scale (how much a "little" and a "hoard" is) is open: aim for a floor's gold to buy
  roughly one merchant potion, so buying healing is a real choice. Prices live in FS-9JV5K.
- Fabled odds are kept as today's constants, on every source that has them.

### Alternatives considered

- **Keep 3–4 treasure rooms, just empty the chests more often.** Rejected: an empty chest after a
  guarded fight feels worse than fewer chests. Fewer, better containers instead.
- **Loosen (2 treasure rooms, 0/1/2 at 30/60/10) or tighten (65/33/2, monster items 1/3/15).**
  Both shown; Kranti took the middle shape with the stricter "max 2" rule.

### Edge cases raised

- A floor whose rolls give no items at all: fine, intended. Gold is the "not empty" filler.
- A floor that loses its treasure room to the 1-a-floor cap: the farther-half rule in
  `levelgen/roles.go` still picks it.
- The guarded chest's `container_guarded` refusal and the 1.5 s timed open are unchanged.
- The Blessing's +10% drops stays and stacks with the party bonus.
- Elite odds rise with depth (0.03 + 0.02 × (floor−1), cap 0.25), so deeper floors still pay more.

### Open questions

- The party bonus's head count (alive at the roll vs roster at the floor's build).
- The exact gold amounts against merchant prices.
- Does the dev Endgame test run (`dev_endgame_run.go`) keep today's rates for testing, or follow?

### Lane

All server work (game-service `loot_tuning.go`, `container_roll.go`, `levelgen` params,
`monster_drops.go`): Kranti's lane unless he hands it over at slicing.
