# FS-KX24C: Scarce plunder

> Status: work-order · SPECIFICATION.md: none of its own: a change FS spanning several capabilities. It changes container counts and contents ([FS-KE075](KE075-floor-1-dungeon.md), treasure rooms and `ContainerRolls`), monster drops ([FS-4R9M9](4R9M9-item-levels-affixes-and-uniques.md)), the hidden room's better chest ([FS-5FZ4J](5FZ4J-sealed-floors.md)) and sacks ([FS-1D6BX](1D6BX-sacks-and-per-kind-container-views.md)); each carries `## Change: Scarce plunder → FS-KX24C` · Charter: `slow-crawl-rewards` (2026-11-29), its KX24C defaults · Related: [FS-T60CR](T60CR-run-currencies.md) (carries, splits and banks the gold and gems this FS rolls), [FS-9TR4A](9TR4A-challenge-rooms.md) (places reward chests) and [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (caches, with numbers of their own), [FS-P9G8R](P9G8R-drink-health-potions.md) §Change: Potion sizes (the sizes and their weights), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (fields derive their rates from these tables), [FS-BDRTJ](BDRTJ-dev-test-room.md) §Change: Endgame test run · Related ADRs: [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Plunder and run currencies"

> Promoted `--from-thread` on 2026-11-29 from the scope-it notes and the charter's KX24C defaults,
> which the owner approved as proposed. Each default is marked **(charter default)** with its
> reason; a question neither settled is marked **(v1 pick)**, the smaller choice. Lane: all of it is
> game-service server work, built by agents (charter Bounds: "Server work in (agents build it)").

## Summary

The game is slower now, so its rewards are too: no loot explosions, nothing farmable. Every loot
source in the Spire rolls separate **loot buckets** (items, a potion, gold, and a gem slot), and
the common result is a little gold and nothing else. Items cap at 2 outside bosses and are usually
0; chests appear only where effort was spent (one guarded treasure room a floor, reward chests from
secrets and challenges, the encounter); monsters drop items far less often and gold more often. A
party earns a modest bonus, never double. Fields turn scarce with the Spire and never roll gold or
gems.

## Requirements

### A. The plunder roll

1. **Separate buckets.** Every loot source in the Spire (a container on its first open, a kill)
   rolls four independent buckets, in this order: **items**, **potion**, **gold**, **gem slot**.
   The roll's result is one **plunder**: the item entities made (the items, then the potion),
   a gold amount (0 or more) and a gem (none, a diamond or a fulgurite). One plunder per source.
   This is the output FS-T60CR consumes (§E).
2. **The source rows.** Each source rolls one row of §B:
   | Row | Who rolls it |
   |---|---|
   | sack | every sack |
   | chest | every chest that is not a reward chest: the treasure room's chest, guarded or not, and a field's clearing chest (§F) |
   | reward chest | the better chest (`containerKindBetterChest`): a hidden room's, the pilgrim encounter's, and FS-9TR4A's challenge-room chest |
   | fodder | a kill whose archetype takes the ghoul row today (fodder and ranged families, the tower monsters, a turned Cutthroat) |
   | brute | a kill whose archetype takes the troll row today (the brute families) |
   | elite | any elite kill, whatever its archetype |
   | boss | any boss kill but Vorsk's: the top floor's champion, Daa'gon, a Blood Demon |
   | Vorsk | Vorsk's kill |

   The row choice is today's (`containerKindOf`, `monsterDropFor`): a contract's mark still rolls
   nothing, its reward being Contract Settled (FS-4EC7Z §E R19).
3. **Items bucket.** The count is drawn from the row's count weights (§B), then each item rolls as
   today: its type by the row's split, a base its item level allows, its rarity, and its own
   Fabled test. No row outside boss and Vorsk can give more than 2 items.
4. **Consumables leave the item-type splits.** The chest split becomes weapon / armor 20 / 30
   (never a ring, as today); the kill split for fodder, brute and elite becomes weapon / armor /
   ring 30 / 40 / 10; the boss and Vorsk split is unchanged (it had no consumable). An item from
   the items bucket is never a potion.
5. **Potion bucket.** One draw against the row's potion chance; a hit makes exactly one health
   potion. Its **size** is drawn from the session's consumable pool (the health potions; the
   antidote and the Restoring Draught stay apart and are never rolled) by FS-P9G8R §Change:
   Potion sizes' weights: the pool's potions in ascending heal percent take the rarity weights in
   ascending rarity order, Normal, Uncommon, Rare, Runed, as `item_rarities` supplies them. The
   potion is made Normal, with no affixes, required level 1, at any item level, never Fabled and
   never stepped up by a reward chest's rarity step **(charter default: P9G8R, "no roll spread, no
   level req, shown as Normal"; this FS draws the size, P9G8R owns the sizes)**. A pool with no
   potion makes none, logged, and the other buckets still roll.
6. **Gold bucket.** One draw against the row's gold chance (none when the chance is 1); a hit
   draws an integer amount uniform in the row's range, multiplies it by the **gold floor scale**
   `1 + 0.15 × (floor − 1)` and by the party bonus (§C), and rounds it half up to a whole amount,
   at least 1 **(charter default: the gold table; v1 pick: one rounding at the end)**. The gold
   floor scale is its own knob, apart from the floor factor, and applies on every Spire floor.
7. **Gem slot.** At most one gem per source. Fulgurite is tested first, at the row's fulgurite
   chance; on a miss, diamond at the row's diamond chance. A row with a 0 chance draws nothing for
   it. Neither chance takes the floor factor, the Blessing or the party bonus **(v1 pick: gems stay
   fixed so the rarest find is the same for everyone)**.
8. **Kill chances.** A kill's item chance and potion chance are each the row's, times the floor
   factor (`floorFactor`, FS-M8CSE §F R28), times `BlessingDropFactor` for a blessed killer
   (FS-5FZ4J §G R44), times the party bonus, capped at 1 **(charter default: the notes, "the bonus
   multiplies on top of the Blessing and the floor factor")**. A kill's gold chance and a
   container's chances take none of them **(v1 pick: the multipliers stay where they apply
   today; the party bonus reaches gold through its amount)**.
9. **Fabled odds are kept.** Every Fabled constant in `loot_tuning.go` keeps its value and its
   floor rule, per item, on the sources that have one today: Vorsk, Daa'gon, other bosses,
   elites, and the guarded treasure-room chest (`GuardedTreasureFabledChance`, only while guards
   were placed). A reward chest, a sack and an unguarded chest roll none, as today. Kranti:
   "certain creatures have a chance to drop Fabled, that remains."
10. **Draw order is fixed** so a seeded test can pin a roll: for a container, the item count (when
    the row's weights give more than one outcome); for a kill, the item chance (when below 1),
    then, on a hit, the item count (when the row's range has more than one); then, for each item,
    its type draw and its own draws as today; the potion chance (when between 0 and 1), then the
    potion's draws on a hit; the gold chance (when between 0 and 1), the gold amount on a hit; the
    fulgurite chance (when above 0 and the floor is its first), the diamond chance (when above 0
    and no fulgurite). A kill rolls items and potion (`rollKillDrop`), then gold and gem
    (`rollCurrency`), from the same source of draws. *(stage-6 reconcile, 2026-11-30: as built;
    the kill's chance-then-count and the fulgurite's floor gate were left implicit before.)*

### B. The numbers (charter default: the KX24C tables; values are play-test fodder, `Tunes FS-KX24C`)

11. Every number below lives in `loot_tuning.go`, beside the rows it replaces (`ContainerRolls`,
    `MonsterDrops` and the row variables), named per bucket, so a retune is values-only.

| Row | Items (count weights, or chance of one) | Potion | Gold chance · range | Diamond | Fulgurite |
|---|---|---|---|---|---|
| sack | 1 at 5%, else 0 | 10% | 60% · 3–8 | 0 | 0 |
| chest | 0 / 1 / 2 at 50 / 45 / 5% | 25% | 90% · 15–30 | 3% | 0 |
| reward chest | 1 / 2 at 85 / 15%, one rarity step up (`BetterChestRaritySteps`) | 25% | 100% · 25–50 | 5% | 0.02% on floor 6+, else 0 |
| fodder | 1 at 2% (was 8%) | 1% | 25% · 1–4 | 0 | 0 |
| brute | 1 at 5% (was 15%) | 2% | 40% · 3–8 | 0 | 0 |
| elite | 1 at 25% (was 50%) | 5% | 80% · 8–16 | 0.5% | 0 |
| boss | 2–3 always, as today | 0 | 100% · 150–300 | 25% | 0.1% for a top boss (champion, Daa'gon); a Blood Demon 0 |
| Vorsk | 3–4 always, as today | 0 | 100% · 150–300 | 35% | 0.1% |

12. **Elite odds still rise with depth** (`eliteChance`, 0.03 + 0.02 × (floor − 1), cap 0.25),
    untouched, so deeper floors still pay more through more elites, the floor factor and the gold
    floor scale.

### C. The party bonus

13. **+20% per extra member, at most +40%.** The party bonus is `1 + 0.2 × min(2, n − 1)`, where
    n is the delvers in play on the floor at the moment of the roll (`systems.InPlay`: alive, not
    escaped, not left behind), the roller included when in play. A solo delver's is 1; a full
    party of 3's is 1.4 **(charter default: "living party members on the floor at the roll", which
    matches FS-T60CR's gold split; +20% each, max +40%)**. Allies, captives and the hound are not
    delvers and never count.
14. **What it multiplies:** a kill's item and potion chances (R8) and every gold amount (R6),
    after the floor factor and the Blessing. Never a container's item count or potion chance,
    never a gem chance **(v1 pick: the bonus is "gold and drop chance", and drop chance is the
    kill's; container weights stay discrete)**.
15. **Spire only.** A field never takes it, as it never takes the floor factor **(v1 pick: fields
    roll no gold, and their drop factor is their own)**.

### D. Fewer chests, tied to effort

16. **One treasure room a floor.** `DungeonFloor1Params.TreasureRooms` becomes 1–1, and every floor
    that copies it with it. The treasure room is still guarded (`treasureGuards`), still picked from
    the farther half first (`levelgen/roles.go`), and its chest's `container_guarded` refusal and
    timed open are unchanged **(charter default: "1 treasure room a floor")**. The 1 000-seed
    property test is the gate.
16a. **The treasure room is held by a pack of 2–3 elites.** On Spire dungeon floors the one
    treasure room is always guarded by a pack of 2–3 elites, each a rolled monster of the floor's
    pool: `TreasureGuardPackShare` 1.0, `TreasureGuardPackMin` 2, `TreasureGuardPackMax` 3, in
    `monster_tuning.go`. This supersedes FS-KE075 §N R83's guard share (one elite, or two at 25%)
    on Spire dungeon floors **(owner decision, Kranti, 2026-11-29, on I-KX24C-5's escalation: it
    keeps the floor's guard total near what 2–3 treasure rooms gave, a mean of 2.5 against about
    3, and keeps `DungeonMonstersMin` reachable)**.
17. **Ordinary rooms roll sacks only.** A room that rolled a container (`contentContainer`) places a
    sack, always: the Spire draws nothing against `SackShare` there. The room roll's shares
    (`RoomQuietShare`, `RoomMonstersShare`, `DecisionTrapShare`) are unchanged. There is no urn:
    the sack is the only ordinary-room container **(charter default: "no urn: ordinary rooms roll
    sacks only")**. A field's clearing points keep `SackShare` (FS-1D6BX D6, D7).
18. **Chests stand only in reward places:** the treasure room's chest, the hidden room's better
    chest (FS-5FZ4J §F R39, its `HiddenChestShare` unchanged), the pilgrim encounter's better chest,
    and FS-9TR4A's challenge-room chest, which it lays as a better chest (`layBetterChest`) so it
    rolls the reward-chest row. This FS adds no placement of its own beyond R16–R17.

### E. The hand-off to FS-T60CR

19. **Items go where they go today.** A container's plunder items become its item list on its first
    open (`openContainer`); a kill's lay a drop pile where the monster fell (`CreateDropPileEntity`),
    as today. A kill whose plunder holds no item and no potion lays no pile.
20. **Currency goes through one seam.** The plunder's gold and gem, when either is non-zero, are
    handed to one session method with the source (the container entity, or the kill's position and
    killer member). FS-T60CR fills it: the seam holds the currency on its source (the pile a
    currency-only kill needs included) for a delver to pick up with a click, and the take does the
    pouch, the split and the notice (FS-T60CR §B R8, owner 2026-11-30); then the banking. Until it does, the seam logs at debug and
    keeps nothing **(v1 pick: one seam keeps the boundary; T60CR owns how currency is carried,
    split and banked)**.
21. **No new wire field.** This FS sends nothing new to the client: potions reach containers and
    piles as items, as today.

### F. Fields follow the scarcity, with no gold

22. **A field derives from these rows, as today.** A field kill rolls the row `FieldDropsAs` names
    (the elite row for an elite) at the row's item and potion chances times its place's drop factor;
    a field container rolls the sack or chest row's items and potion, then keeps each made item and
    potion at the place's drop factor (`keepEach`). A field rolls **no gold and no gem**, and draws
    nothing for them **(charter default: "fields follow scarcity with no gold/gems": death there
    costs nothing, so currency there would be farmable)**.
23. A field never rolls Fabled, as today (FS-M8CSE §G R33).

### G. Dev runs

24. **The endgame test run follows the new tables.** `dev_endgame_run.go` overrides no drop roll
    and gains none: its floors 6–10 roll §B with the gold floor scale and the floor factor as any
    Spire floor does **(charter default: "dev Endgame test run follows the new tables")**.
25. Whether the dev test room and the dev room trial bank what they roll is FS-T60CR's and
    FS-JKGJF's; this FS rolls their sources as any Spire source.

## User Stories

1. As a delver, I want most containers to hold a little gold and little else, so that an item find
   feels like a find.
2. As a delver, I want a sack to usually give a few coins, so that opening one is still worth the
   stop.
3. As a delver, I want the one guarded treasure room a floor to be the floor's big ordinary chest,
   so that fighting its guards is a choice with a payoff.
4. As a delver, I want a chest earned by a secret or a challenge to always pay gold and at least one
   better item, so that the effort is rewarded.
5. As a delver, I want potions to turn up now and then, not by the stack, so that a potion is
   something to hold on to and the merchant and fountain matter.
6. As a delver, I want a larger potion to be rarer than a small one, so that a big heal is a lucky
   find.
7. As a delver, I want ordinary monsters to drop gold more often than items, so that killing pays a
   little without being a farm.
8. As a delver, I want elites to drop better than fodder, so that the hard fights are worth taking.
9. As a delver, I want a boss to still drop 2–3 items and a hoard of gold, so that staying for the
   boss is worth the risk.
10. As a delver, I want a small chance of a diamond from guarded and reward chests, elites and
    bosses, so that a diamond is exciting.
11. As a delver, I want fulgurite to be the rarest thing in the Spire, so that finding one is a
    story.
12. As a delver on a deeper floor, I want more gold per find, so that climbing pays.
13. As a party of three, I want a modest bonus on gold and kill drops, so that grouping is worth it
    without letting one player boost another.
14. As a solo delver, I want my odds to be the base odds, so that solo play is the baseline the
    numbers are tuned for.
15. As a delver in a field, I want field loot to follow the Spire's scarcity with no gold, so that
    nothing safe can be farmed.
16. As a delver, I want Fabled odds unchanged where they exist, so that the chase items stay
    reachable.
17. As a delver on a floor whose rolls gave nothing, I want that to be normal, so that I am not
    misled into thinking something broke.
18. As Kranti, I want every number in one tuning file per bucket, so that a play test retunes
    values without touching logic.
19. As Kranti, I want the endgame test run to roll the real tables, so that testing it shows what
    players will see.
20. As the FS-T60CR implementer, I want one plunder per source with gold and an optional gem beside
    the items, so that carrying and banking plug in at one seam.
21. As the FS-9TR4A implementer, I want a reward chest to be the better chest kind, so that laying
    one is enough to get the reward-chest roll.
22. As a tester, I want a fixed draw order, so that a seeded roll pins every bucket.

## Acceptance Criteria

- [ ] A sack, a chest, a reward chest and each kill row roll items, potion, gold and gem slot as
      separate draws in R10's order; a seeded test pins each row's buckets.
- [ ] No sack, chest, reward chest, fodder, brute or elite roll ever yields more than 2 items; a
      boss yields 2–3 and Vorsk 3–4.
- [ ] No item from the items bucket is a consumable; chest items split weapon / armor 20 / 30 and
      fodder, brute and elite items 30 / 40 / 10 with rings.
- [ ] A potion hit yields exactly one health potion, Normal, required level 1, its size drawn by the
      rarity weights in heal-percent order; the antidote and the Restoring Draught never roll.
- [ ] A reward chest's items are one rarity step up; its potion is not.
- [ ] Gold amounts are the row's range × `1 + 0.15 × (floor − 1)` × the party bonus, rounded half
      up, at least 1 on a hit; a boss and a reward chest always roll gold.
- [ ] At most one gem per source; fulgurite is tested before diamond; a Blood Demon and a reward
      chest below floor 6 never roll fulgurite.
- [ ] A kill's item and potion chances take the floor factor, the Blessing and the party bonus,
      capped at 1; its gold and gem chances take none.
- [ ] The party bonus is 1.0 solo, 1.2 with two delvers in play on the floor, 1.4 with three; an
      escaped, dead or left-behind delver, an ally and a captive never count.
- [ ] Every Fabled constant is unchanged; the guarded treasure chest still rolls Fabled only on
      floor 6+ and only while guards were placed.
- [ ] Every dungeon floor has exactly one treasure room; the 1 000-seed property test passes.
- [ ] On Spire dungeon floors the treasure room is always held by a pack of 2–3 elites from the
      floor's pool, and every floor's monster total reaches `DungeonMonstersMin` with one treasure
      room (seed 383 included).
- [ ] Every Spire room that rolled a container holds a sack, never a chest; a field's clearing
      points still hold a sack at `SackShare`.
- [ ] A field kill and a field container roll no gold and no gem and draw nothing for them; their
      items and potions follow the rows at the place's drop factor.
- [ ] A container's plunder items become its item list; a kill's lay a pile only when it rolled an
      item or a potion; non-zero gold or gem reaches the one currency seam with the source.
- [ ] The endgame test run's floors roll the new tables with no override in `dev_endgame_run.go`.
- [ ] A contract's mark still rolls nothing.

## Edge States

- **Nothing at all.** A source that rolls no item, no potion, no gold and no gem: a container opens
  empty (it still shows opened), a kill lays no pile. Intended, and the common case for fodder.
- **Gold only from a kill.** No pile from this FS; the seam receives the gold with the kill's
  position and killer (FS-T60CR lays what it needs).
- **No potion in the pool.** The potion bucket makes nothing, logs once per roll, and the gold and
  gem buckets still roll.
- **A pool with fewer sizes than weights.** The first k rarity weights serve k potions; a pool of
  two (today's Lesser and Greater) rolls 1.00 / 0.40.
- **No eligible base at the item level.** An item that cannot be made is skipped and logged, as
  today (`dropLoot`); the other buckets still roll.
- **Party member dies, escapes or is left behind between the floor's start and the roll.** The head
  count is taken at the roll, so they no longer count.
- **A delver alone on the floor while the rest are below or above.** Only delvers in play on this
  floor count; that delver is solo for the bonus.
- **The killer is dead or unknown.** The kill still rolls, unblessed, as today; the party bonus
  still counts who is in play.
- **Capped chances.** An elite on floor 10, blessed, in a party of 3: 0.25 × 1.25 × 1.10 × 1.4 ≈
  0.48, below the cap; any product above 1 is 1.
- **Treasure room guards all fail to place.** The chest is an unguarded chest: it rolls the chest
  row, with no Fabled chance, as today's unguarded chest does.
- **A floor too cramped for its treasure room.** The layout retries as today (`RetryLimit`); the
  property test pins it.
- **One treasure room, and the floor total.** With one treasure room a floor, the floor's monster
  total (its 2–3 treasure guards of R16a, then the top-up, `holdTotal`) must still reach
  `DungeonMonstersMin` (8) on every floor, as FS-KE075's edge state requires; the 1 000-seed
  property test pins it. Seed 383, which ended at 7 with one guard-or-two, is the regression seed.
- **Rounding.** A 1–4 roll at floor 1, solo: 1–4 exactly. A 1 at floor 2 × 1.2: 1.38 rounds to 1.
- **Concurrent opens.** A container rolls once, on its first open, as today; a second opener gets
  the same item list and no second plunder.
- **Fields restocking.** A restocked field chest rolls afresh, as today, still with no gold.

## Out of Scope

- How gold and gems are carried, split, shown and banked, the pouch, and the currency-only kill
  pile (FS-T60CR).
- The potion sizes themselves, their names, heal percents, stacks, icons and migration (FS-P9G8R
  §Change: Potion sizes).
- Merchant prices and stock (FS-9JV5K §Change: Pouch and potion sizes at the merchant).
- Placing challenge rooms and their reward chests (FS-9TR4A); hidden caches and their own numbers
  (FS-0CQS4).
- Fountains (FS-5FZ4J, unchanged) and the dev room trial (FS-JKGJF).
- Any client change: no new wire field, no new art.
- Any schema or contract change: none.
- The party loot rule (FS-V780R).
- The K2HKP matchmaker.
