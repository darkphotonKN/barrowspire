# FS-2A6D8: Kept floors and stairs down

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (floors kept for the run's life · climb back down to a kept floor); `game-client/SPECIFICATION.md` "### Escape run" (stairs down to a kept floor) → this FS · Also the change FS for: [FS-F6F88](F6F88-multi-floor-delves.md) (a left floor is kept, not cleared; floors are no longer one-way), [FS-SRA9J](SRA9J-fog-of-war-and-minimap.md) (a floor's explored fog is kept for the run, not reset on a floor change), [FS-9JV5K](9JV5K-wandering-merchant.md) (a failed purchase's ware goes back to the kept merchant's stock after a floor change), [FS-X2CMM](X2CMM-class-books.md) (a once-per-floor page is ready again only on a floor's first arrival, not on every climb), [FS-E1ZDG](E1ZDG-specializations.md) (Last Stand is ready again only on a floor's first arrival, not on every climb); each carries `## Change: Kept floors and stairs down → FS-2A6D8` · Siblings (same scoping session, 2026-12-05): [FS-36KZS](36KZS-mystery-walls-and-the-hidden-escape.md) (the hidden escape, whose missed switch this makes recoverable), [FS-544VP](544VP-send-a-run-find-home.md), [FS-JKGJF](JKGJF-dev-room-trial.md) `## Change: Every variant in the trial` (depends on this FS) · Related: [FS-F6F88](F6F88-multi-floor-delves.md) (floor change in place, the party climbs together), [FS-5FZ4J](5FZ4J-sealed-floors.md) (seals, gates, the floor build), [FS-4EC7Z](4EC7Z-dungeon-encounters.md) (allies stay behind on a climb, the contract), [FS-SRA9J](SRA9J-fog-of-war-and-minimap.md) (fog and minimap), [FS-M8CSE](M8CSE-spire-height-and-the-climb.md), [FS-MQYEX](MQYEX-timed-container-opening.md) (a timed interact ends with its floor) · Related ADRs: [ADR-0120](../adr/0120-a-runs-floors-persist-for-its-life-and-the-party-moves-between-floors-together.md) (a run's floors persist for its life; the party moves between floors together), [ADR-0060](../adr/0060-the-floor-map-is-sent-once-and-snapshots-are-cut-per-recipient.md) (the floor map is sent on every arrival), [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md)

> Promoted `--from-thread` on 2026-12-05 from the draft's own scoping notes, under the
> `hidden-escape` charter. The owner (Kranti) approved the charter whole ("lock it, and make all
> decisions from here on yourself, build it"); nothing was asked of anyone.
>
> **Markers.** **(owner)** is what Kranti said. **(charter default: <reason>)** is one of the
> draft's locked defaults, approved with the charter. **(promotion default: <reason>)** is what
> the notes left open, settled here as the smaller v1 after reading the code. Code citations are
> against the tree at `53bb467b`.
>
> **One default adjusted to the code** (reported to the coordinator, not routed around silently):
> the notes and ADR-0120 Decision 2 say a kept floor's layout "is regenerated from the seed and
> depth (free)". It is not free in this code: a floor's seed is drawn from the session's advancing
> `spawnRand` stream (`generateDungeonFloor`, `dungeon_floor.go`), its seals and hidden rooms are
> drawn for the delvers alive at its build, its fixtures are placed by the same stream, and its nav
> grid changes as barriers open (FS-5FZ4J §D R22). ADR-0120's own consequence covers this ("any part
> of a floor's build that draws from a stream not derived from them, or depends on what happened
> earlier in the run, ... must move into stored state"), so this FS keeps the built layout with the
> floor (§A R3). The outcome the owner chose, a return restores the floor exactly, is unchanged.

## Summary

Today a floor change wipes the run's one ECS world and builds the next floor fresh, so a floor once
left is gone and the climb is one-way. After this feature every floor the party visits is kept for
the run's life: leaving a floor freezes it, and coming back, down a new flight of **stairs down** or
back up the stairs, finds it exactly as it was left: the dead still dead, the opened chests still
open, the gate still up, the monster left at half health still at half health where it stood. The
party still moves as one, gathered at the stairs whichever way it goes, and the client remembers how
much of each floor the party had explored.

Why (owner): with one escape door and one switch a run on different floors (FS-36KZS), a party that
climbs past the switch is stuck with a locked door, and "being stuck isn't fun".

## Bounds

- **May touch:** `game-service` `internal/game/` (the floor change in `session.go`:
  `climbStairs`, `requestFloorChange`, `applyRequestedFloorChange`, `regenerateFloor`,
  `settlePartyOnNewFloor`, `persistentEntityIDs`, `buildFloor`, `layBuildings`; a new
  `kept_floors.go` beside it; `dungeon_floor.go` `layDungeon` / `placeFixtures` for the stairs down;
  `party_spawn.go`; `factory.go` `CreateStairsEntity`; `purchase.go` `releaseReserve`;
  `floor_map.go`), `internal/ecs/manager.go` (re-adding an existing entity),
  `internal/components/` (`stairs.go`, `floor.go`, `player.go`), `internal/serializer/` and
  `internal/types/` (the state's `stairs_down` and `floor_change`), and their tests. `game-client`: the
  run scene's floor change and fog (`src/scenes/BarrowspireScene.ts`), `src/stores/gameStore.ts`,
  `src/ui/floor.ts`, `src/types/gameState.ts`, `src/render/world/stairs.ts` (or a sibling for the
  stairs down), the minimap marks (`src/ui/minimapMarks.ts`, `src/ui/minimap.ts`), the art pipeline
  (`tools/bake/page/catalogue.js`, `src/render/art/manifest.ts`) and their tests; `game-client/CONTEXT.md`
  "Fog of war" entry.
- **May not touch:** the matchmaker (`internal/matchmaker`, `internal/match_queue`), settlement,
  the proto, the gateway, generated code, any HTTP contract, the existing text of any FS or ADR. No
  new colour token (ADR-0013). No sourced art (ADR-0021). The run keeps one active world (ADR-0120
  Decision 4); no mutable state is shared across worlds (game-service CLAUDE.md).

## Requirements

### §A. The kept-floor store (game-service)

1. A run session holds a **kept-floor store**: the floors the party has left this run, keyed by
   depth, at most one entry per floor of the run's Spire height (at most 10). It belongs to its
   session alone; no other world reads or writes it **(charter default: smaller v1, one active
   world)**.
2. **Entities are moved, not snapshotted (promotion default: ids survive, every component is kept
   without per-component code, and it is the cheapest).** Leaving a floor removes each of its floor
   entities from the live entity manager and holds the same entity, with every component as it
   stands, in that floor's store entry. Returning re-adds those same entities to the live manager.
   An entity's id is therefore the same after any number of round trips, and whatever names an
   entity by id (the client's caches, the contract's mark, a purchase's merchant, the escape door
   and switch of FS-36KZS) still names it. The ECS gains one way to re-add an existing entity to a
   manager; nothing else in `internal/ecs` changes.
3. **The floor's built layout is kept with it (promotion default: see the note above; ADR-0120's
   consequence clause).** A store entry also holds the floor's per-floor session state as left: its
   dungeon layout (`dungeon`, nil on a floor of buildings), its nav grid with every barrier as it
   stood, its floor pool, its size and cell size, its occupied placement areas, and whatever
   per-floor escape door and switch ids the session holds at the time (FS-36KZS decides their
   shape; the store keeps whatever per-floor field exists). A return restores each, so the floor's
   map, the interest cut, the monster AI's grid and straight moves read the floor as it was left.
4. A floor entity is defined as today, by exclusion (`persistentEntityIDs`): anything that is not a
   delver, not an item a delver wears or carries, and not the run-level entity. Delvers and the
   run-level entity never enter the store.
5. **What a delver's cast or attack set down does not persist (promotion default: it is the party's
   moment, not the floor's state; a frozen one would outlive its timer across floors, and the
   archer's hound is one per archer).** Book effects (witchlights, runes, draughts, the archer's
   hound), projectiles in flight, burning trails and arrow rains are removed at the floor change as
   today ("None climbs"), never stored.
6. **A stored floor is frozen** **(charter default: smaller v1, one active world)**: it is never
   ticked, never broadcast, never in `GetAllEntities`, and never counted by the end rule, the
   party, interest or the snapshot. Every floor clock in this code is advanced by the tick's
   delta on its own component (trap ages, encounter clocks, a corpse's burst fuse, cooldowns), so a
   frozen floor resumes on return exactly where it stopped; a floor entity must never read wall-clock
   time.
7. The store offers a lookup of an entity on a kept floor by id, for run-wide effects that act on a
   floor the party is not on. In this FS its user is a purchase's release (§E R27); FS-36KZS may use
   it for a switch that unlocks a door on another floor.
8. The run's floor component counts the party's **floor changes** (`FloorChange`; renamed from
   `arrival` 2026-12-06, coordinator ruling under the charter: Arrival already names a handoff's
   connection): 1 once the first floor stands, one more at every floor change either way. Its depth
   comment ("It only ever goes up") no longer holds and says so.

### §B. Leaving a floor

9. A floor change still waits for the loop, between ticks, and still names the stairs it was asked
   from (FS-F6F88 §Requirements 16, 21): a request whose stairs no longer stand in the live manager
   (they are on a floor the party has already left, now stored) is dropped, not a second change.
   The stairs' kind says the direction: up or down.
10. At the change, in this order: the delver-set effects of R5 are removed; every other floor entity
    and the per-floor session state go into the store under the floor's depth; the interaction rate
    caches reset (as today); the party is readied (as today: no attack aimed at the old floor, no
    dash or roll running on, velocity zero); then the floor arrived at is restored (§C) or built.
11. A timed interact in progress (search, channel, open, force) ends with nothing at the floor
    change, as today: its target is gone from the live world (FS-MQYEX). Back on the floor, the
    container stands as it was before the reach, and a new reach starts from zero.
12. Monsters left mid-fight freeze where they stand, with their health, their quarry and their
    cooldowns, and resume on return **(charter default: smaller v1)**.

### §C. Arriving: restore or build

13. **Only a floor never visited in this run is generated** **(charter default)**. Going up to a
    floor with a store entry, or down to any floor (every floor below has one), restores it: its
    entities re-enter the live manager, its per-floor session state is put back, a fresh monster AI
    is made over its kept grid, the floor component's depth and cell size are set to it, and its
    store entry is emptied (it is live again). Nothing is generated, rolled, spawned or refilled.
14. **Nothing respawns and nothing rerolls** on a return **(charter default: backtracking can never
    farm)**: no monster is added or healed, no container refilled, no loot rolled, no seal, trap,
    secret door, mystery wall, fountain, altar, merchant stock, encounter or challenge reset.
15. Restored, as left: monsters alive with their health or dead, corpses and drop piles, containers
    opened or not and what is left in them, items on the ground, seals broken or not and the gate
    open or shut, traps detected or sprung, secret doors, secret shortcuts and mystery walls opened,
    the fountain's pool, the encounter's progress, captives and hired allies, the challenge room,
    the merchant's stock, the switch pulled, altars spent, the tome and its altar, the top floor's
    way out and its boss (FS-R82P4) **(charter default)**.
16. **The party is set down beside the stairs that lead back the way it came (charter default:
    stairs down stand at the arrival point; promotion default for the exact spot).** Going down, the
    living party stands in formation in the floor's stairs-up room, as near the stairs up as free
    walkable ground allows, clear of the walls and of the stairs' own footprint. Going up, it stands
    in the floor's arrival room, beside its stairs down, as on a first arrival. On a floor of
    buildings, the formation goes to the nearest free spot to those stairs by the occupied-area
    check. A room with no free spot gets the formation on its centre, loudly, as today.
17. A kept monster is never moved or removed to make room for the party: arriving into a fight the
    party left is the frozen floor's honest state.
18. The floor map is re-published from the restored floor and sent to every recipient on the loop,
    before the floor's first broadcast, as on any arrival (ADR-0060, `sendFloorMap`). Its regions
    are the floor's shown regions as left (every hidden room and chamber opened stays shown).
19. A floor never visited is built by today's floor build step (`buildFloor`) unchanged except for
    the stairs down (§D).

### §D. Stairs down (game-service)

20. **Stairs down stand on every floor above the run's first floor** **(charter default)**, at its
    arrival point: on a dungeon floor in its start room, placed with the floor's fixtures (off the
    doorways, through the free check) before the party's formation, so the formation keeps clear of
    them and the monsters keep clear of both; on a floor of buildings, at the nearest free spot to
    the party's formation by the occupied-area check. Like the stairs up, they may not silently fail
    to place (FS-F6F88 §Requirements 7): a room with no free spot gets them on its centre, loudly.
21. **The run's first floor has none** **(charter default)**: floor 1 of a normal run, and the
    endgame test run's first floor (`startFloor()`, floor 6 by its plan).
22. The stairs down are a stairs entity of their own kind (a direction on the stairs component), so
    whatever already treats stairs as stairs (a monster keeps clear, Far Hand refuses them, the
    reveal key outlines them) treats them the same.
23. **The party moves together** **(charter default; ADR-0120 Decision 5)**: taking the stairs
    down needs every living, non-escaped delver within the stairs' interact range, checked at the
    moment of interaction, the same rule and the same `party_not_gathered` refusal (with `missing`)
    as going up (FS-F6F88 §Requirements 17–22). Out of range is refused as for the stairs up.
24. A seal never holds the stairs down: a floor's seals hold only its way up (FS-5FZ4J §B R12).
25. A room trial builds its own floors (FS-JKGJF); placing a trial floor's stairs down is FS-JKGJF
    §Change: Every variant in the trial's to do. The store and the floor change of §A–§C apply to a
    trial floor unchanged.

### §E. Rules that meet a return

26. **Once-per-floor readiness comes back only on a floor's first arrival (charter default:
    backtracking can never farm).** A Guardian's Last Stand (FS-E1ZDG R12) and a once-per-floor page
    (FS-X2CMM §A R8) are made ready again when the party arrives on a floor never visited in this
    run, never on a return. Bouncing between two floors refreshes nothing.
27. A purchase whose debit fails after the party left the merchant's floor puts the reserved ware
    back in the merchant's kept stock through the store's lookup (R7); today it is lost because the
    floor is gone (`releaseReserve`, FS-9JV5K §B).
28. **The contract keeps FS-4EC7Z §E R20 unchanged:** leaving the mark's floor with the mark alive
    loses the contract, and a lost contract stays lost. The mark stays on its kept floor as left;
    killing it on a return settles nothing.
29. **A fallen delver lies on the floor they fell on** **(charter default: the run's death rules are
    unchanged; their body stays on that floor as left)**. The delver records the floor they fell on;
    they are left behind (`LeftBehind`) exactly while the party stands on another floor, and back on
    that floor their body lies where it fell. Their record, settlement and the end rule are
    unchanged.
30. **Hired allies keep FS-4EC7Z's rule** **(charter default)**: they stay behind on a floor change,
    and are there, kept, on return. Delvers' statuses (poison, Blessing, Contract Settled) carry
    across floors as today.
31. **A floor's party key belongs to its floor (promotion default: no code change; a key never
    leaves its floor today either).** The stair key, the reliquary key and the cage key are state of
    their floor's seal, challenge and captives; each shows carried and takes its bag space
    (FS-310T5 §F R30) only while the party stands on its floor, and is carried again on return.
32. The **Floor Attributes** unique (`systems/gear.go`, floors climbed = depth − 1) reads the floor
    the party stands on, as today: going down lowers it, climbing back raises it (promotion
    default: unchanged code, and the bonus can never exceed the highest floor reached).
33. Settlement is unaffected: it reads the run, not its floors. The matchmaker is untouched.

### §F. The wire

34. The run's state carries `stairs_down`: the stairs down on the party's floor, each as a stairs
    entry is (`entity_id`, `position`), absent in the hub and the fields, an empty list on a floor
    that has none. `stairs` stays the way up only, so its empty list still marks the top floor
    (`isTopFloor` in `src/ui/floor.ts`).
35. The run's state and every `floor_map` carry `floor_change`: the run's floor-change count (R8).
    The client tells a floor change and a late frame apart by it, not by the floor number, since a
    floor change may now go down. This is a WebSocket field; no HTTP contract changes.

### §G. The client: going down, both ways of changing floor, per-floor fog

36. The stairs down are drawn at their server position, one per `stairs_down` entry, diffed by
    `entity_id` like the stairs up, with their own look (§H) and the code-drawn placeholder until
    the baked art exists.
37. The interact key reaches the stairs down at the same range as the stairs up and sends the same
    interact; the server decides whether the party has gathered. The `party_not_gathered` and
    out-of-range refusals read as they do for the stairs up. Hover and the minimap name them
    "Stairs Down" (copy is a starting value); the minimap marks them with a glyph of their own
    beside the stairs-up mark, once their region is explored, as it does the stairs up.
38. **A floor change is a change of `floor_change`, either way.** A broadcast or floor map with a
    higher `floor_change` than the one held leaves the old floor (`leaveFloor`) and builds the
    arrived one, with the same veil and floor card a climb plays today, naming the floor arrived on. A frame or a map
    with a lower `floor_change` is late and dropped, whatever its floor number (replacing the
    floor-number checks in `handleGameStateUpdate`, `climbed()` and `receiveFloorMap`).
39. **Each floor's explored fog is kept for the run** **(charter default)**. Leaving a floor keeps
    its exploration under its floor number; arriving on a floor with a kept exploration carries it
    onto the re-sent map's grid (as a secret door's re-sent map is carried today), so every region
    explored before is explored again at once and the minimap shows it. A floor never visited starts
    unexplored, as today. The memory belongs to the run being played and is dropped when the scene
    leaves that run; a reconnect starts over, as today.
40. A kept floor's entities reappear by the same ids. Each is drawn as the broadcast says it stands
    now: a dead monster as a corpse, an opened chest open, a sprung trap sprung, an opened secret
    door open. No fall, opening, reveal or spring animation is replayed for a state the client is
    seeing for the first time since the floor change.
41. `game-client/CONTEXT.md` "Fog of war" says fog is kept per floor for the run, and resets on
    reconnect only.

### §H. Stairs-down art (art never blocks)

42. The stairs down get a working look first: a code-drawn placeholder (`stairs_down`), readable as
    a way down and distinct from the stairs up at a glance, shipped with §G.
43. A baked prop (`stairs_down`, built in code by the art pipeline, never sourced; ADR-0021) beside
    `stairs_spiral` in its own small piece, with its pool light. The scene falls back to the
    placeholder when the baked art is missing. Nothing waits on it.

### §I. What changes in the owning FSs

44. **FS-F6F88 (multi-floor delves) changes:**
    - §Requirements 10 ("Floor entities are cleared") becomes: floor entities leave the live world
      at a floor change and are kept in the store under their floor (§A R2, §B R10); only the
      delver-set effects of R5 are removed.
    - §Requirements 12's "items left on the ground or in a chest are lost" becomes: they stay on
      their floor and are there on return (§C R15). Carried items persist as before.
    - §Requirements 13 ("Per-floor bookkeeping resets") becomes: the occupied-area list, the escape
      door and switch ids and every reference to a floor entity are kept with their floor and put
      back on return (§A R3); the interaction rate-limit caches and each delver's attack state
      still reset (§B R10).
    - Its Out of Scope line "Going back down, revisiting a floor, or keeping per-floor state.
      Floors are one-way and disposable (§2)" no longer holds: the party goes down by the stairs
      down (§D) and a revisited floor is restored (§C). The "freshly laid out" floor of its user
      story 17 holds only for a floor never visited (§C R13, R19).
    - Its floor depth "only ever goes up" no longer holds (§A R8); the client's floor change is a
      change of `floor_change`, not a higher floor number (§G R38), replacing its late-frame rule that
      drops a lower floor's frame or map (FS-KE075 §H.40–§H.41).
    - Its gather rule (§Requirements 17–22) holds for both directions (§D R23).
45. **FS-SRA9J (fog of war and minimap) changes:**
    - §B.6 ("Resets: a floor change (a new floor map) and a fresh run scene start over") becomes: a
      fresh run scene (reconnect, re-entry) starts over; a floor change keeps the floor left's
      exploration and restores a visited floor's on arrival (§G R39). Its user story 14 ("the fog
      to start fresh") holds for a floor never visited.
    - Its acceptance line "A floor change and a fresh scene reset exploration" becomes: a fresh
      scene resets exploration; a floor change to a visited floor restores it.
    - The minimap of a visited floor shows its kept exploration, and marks the stairs down (§G
      R37).
46. **FS-9JV5K (wandering merchant) changes:**
    - §B Requirements 12's "a refusal releases nothing (there is no stock left to release)" no
      longer holds: the merchant's floor is kept, so a refused purchase puts the reserved ware back
      in his kept stock after a floor change (§E R27). A success still grants the bag ware on the
      floor the buyer stands on, as before.
    - The `## Change: Pouch and potion sizes at the merchant` line P8 "After a floor change the
      stock is not released (R12)" is superseded by §E R27 the same way: the stock is released into
      the kept floor, and the pouch share is still restored to the buyer.
    - §B Requirements 11's "if the floor still stands" now always holds while the run lives (§A),
      and its Edge States line "The merchant's floor is changed by the party mid-purchase. §B R12."
      reads against R12 as changed here.
47. **FS-X2CMM (class books) changes:**
    - §A R8's "A **once per floor** page is spent until the party climbs, and climbing makes it
      ready" becomes: a once-per-floor page is made ready again when the party arrives on a floor
      never visited in this run, by climbing; climbing or going down to a kept floor does not make
      it ready (§E R26). R8 is an *[owner]* line, and R26 narrows it as a **charter default**
      (reason: no farming by stairs, so bouncing between two floors refreshes nothing). The owner
      may overrule it. Its cooldowns counted in simulation time across floors, and its once per
      delve pages, are unchanged.
    - Its acceptance line "once-per-floor resets on climbing" becomes: once-per-floor resets on
      arriving at a floor never visited in the run, not on a return to a kept floor.
    - Its Edge States line "Floor change during a cast: … once-per-floor uses reset" reads the same
      way: they reset only when the floor arrived on is a new one.
48. **FS-E1ZDG (specializations) changes:**
    - §C R12's "ready again each time the run's party moves up to a new floor" means a floor never
      visited in this run: climbing to one readies Last Stand; climbing or going down to a kept
      floor does not (§E R26). Its once-per-visit rule for worlds with no floors is unchanged.
    - Its Guardian acceptance line "After the party moves up a floor, Last Stand saves them again"
      becomes: after the party arrives on a floor never visited in the run, Last Stand saves them
      again; after a return to a kept floor, a spent Last Stand stays spent. Its user story 10
      ("back on each new floor") holds as written.

## User Stories

1. As a delver, I want to walk back down to a floor we left, so that a switch we missed is not the
   end of the run.
2. As a delver, I want a floor I return to to be exactly as I left it, so that what we did there
   still counts.
3. As a delver, I want the monsters we killed to stay dead when we come back, so that the way back
   is safe ground.
4. As a delver, I want a monster we fled at half health to still be at half health, so that leaving
   a fight is a real choice, not a reset.
5. As a delver, I want the chests we opened to stay open and empty, so that I know where we have
   been.
6. As a delver, I want the gate we opened and the seal we broke to stay that way, so that climbing
   back up is never blocked a second time.
7. As a delver, I want the stairs down to stand where we arrived on a floor, so that I always know
   the way back.
8. As a delver, I want to arrive at the stairs up when I go down, so that I can climb straight back
   if I only went down for one thing.
9. As a delver, I want the whole party to gather at the stairs down before we go, so that nobody is
   left on another floor.
10. As a delver, I want to be told who is missing when the party has not gathered, so that I know
    whom to wait for.
11. As a delver, I want the map of a floor I come back to to show what we had already explored, so
    that I do not have to explore it twice.
12. As a delver, I want the minimap to mark the stairs down, so that I can find my way back.
13. As a delver, I want items I dropped on a floor to still be there on my return, so that I can
    leave something and come back for it.
14. As a delver, I want our hired ally left on a floor to be there when we return, so that we can
    pick them up again.
15. As a delver, I want a fallen teammate's body to lie where they fell, so that the floor tells
    what happened.
16. As a delver, I want the fountain we drank dry to stay dry, so that the game is honest about
    what is spent.
17. As a delver, I want stair-hopping never to refresh my once-per-floor abilities, so that nobody
    gains by bouncing between floors.
18. As a delver, I want nothing to respawn or refill when I return, so that backtracking is a way
    back, not a farm.
19. As a delver, I want my poison, Blessing and Contract Settled to carry across floors, so that
    going down does not wash them away.
20. As a delver, I want a key we were carrying on a floor to be ours again when we return there, so
    that a half-finished challenge can be finished.
21. As a delver on the endgame test run, I want no stairs down on the run's first floor, so that
    there is no way down to a floor that never existed.
22. As a delver, I want the climb's veil and floor card when I go down too, so that a floor change
    reads the same either way.
23. As a delver who reconnects mid-run, I want to rejoin on the floor the party stands on, so that
    a kept floor never confuses where I am.
24. As a run's party, I want a purchase that failed after we left the merchant's floor to go back on
    his shelf, so that his stock stays honest.
25. As the developer, I want a floor entity's id to be the same after a round trip, so that the
    client and run-level references never need translating.
26. As the developer, I want every component a floor entity carries kept without code per
    component, so that a new fixture is kept on return without anyone remembering to store it.
27. As the operator, I want a run to keep at most one entry per floor, so that kept floors cost a
    bounded amount of memory.
28. As the developer, I want a left floor frozen and never ticked, so that a run stays one active
    world with one loop.

## Acceptance Criteria

- [ ] A run whose party climbs from floor 2 to 3 and walks down again stands on floor 2 with the
      same entity ids it left, every component value equal to the moment of leaving (a test
      compares them), and floor 3 is held in the store.
- [ ] Leaving floor 2 with a monster at half health mid-chase and returning after any time shows
      it at the same health, position and cooldowns; a trap's age and a corpse's burst fuse
      resume from where they stopped.
- [ ] A return adds no entity that was not there at leaving; no container, merchant, fountain,
      seal, trap, encounter, challenge or altar state differs.
- [ ] Climbing back up to a visited floor restores it; only a floor never visited is built
      (`buildFloor` runs once per depth per run, which a test counts).
- [ ] The store holds at most one entry per depth and empties an entry when its floor is live; the
      live manager never holds two floors' entities in one broadcast.
- [ ] Book effects, the archer's hound, projectiles, burning trails and arrow rains present at
      leaving are gone on return.
- [ ] Every floor above the run's first has stairs down in its start room (a floor of buildings:
      beside the formation); floor 1, and the endgame test run's floor 6, have none.
- [ ] Taking the stairs down with a delver out of range is refused `party_not_gathered` with
      `missing`; gathered, the party stands in formation beside the floor below's stairs up.
- [ ] Climbing up into a kept floor sets the party beside its stairs down.
- [ ] A floor change request whose stairs are on a stored floor is dropped, not applied.
- [ ] A sealed floor's seal never refuses the stairs down.
- [ ] Arriving on a visited floor does not ready Last Stand or a once-per-floor page; arriving on a
      new floor does.
- [ ] A contract lost by leaving the mark's floor stays lost; killing the mark on return settles
      nothing.
- [ ] A delver who fell on floor 2 is left behind on floor 3 and lies where they fell on floor 2
      again.
- [ ] A failed purchase's ware released after a floor change is back in the kept merchant's stock.
- [ ] A floor's carried key counts toward the bag only while the party stands on its floor.
- [ ] The state carries `stairs_down` and `floor_change`; `floor_map` carries `floor_change`; `stairs` on the
      top floor is still an empty list.
- [ ] The client draws the stairs down (placeholder first), reaches them with the interact key,
      names them on hover and the minimap, and marks them on the minimap.
- [ ] Going down on the client leaves the old floor and builds the one arrived on, with the climb's
      veil and floor card; a late frame or map with a lower `floor_change` is dropped.
- [ ] Returning to a floor on the client shows every region explored before as explored at once,
      the minimap included; a new floor starts unexplored.
- [ ] Reappearing entities draw in their current state with no replayed fall, open, reveal or
      spring.
- [ ] `game-client/CONTEXT.md` "Fog of war" says fog is kept per floor for the run.
- [ ] `make test` in game-service, `npm test`, `npm run lint`, `npm run lint:fence` and
      `npx tsc --noEmit` in game-client are green.

## Edge States

- **Leaving mid-fight:** the monsters freeze where they are and resume on return; the party may
  arrive back into that fight beside the stairs.
- **A timed interact at the change:** it ends with nothing (FS-MQYEX); on return the container is
  as before the reach.
- **A sealed floor whose gate was opened:** it stays open on return; the stairs up stay climbable.
  The seal never holds the stairs down.
- **The top floor:** its way out (FS-R82P4) and its boss state are kept like anything else; it has
  stairs down and no stairs up (its empty `stairs` list still marks it the top).
- **A delver who died on a floor:** the death rules are unchanged; the body lies on that floor as
  left and is left behind elsewhere.
- **A delver escapes, then the party goes down:** the escaped are out of play and never counted by
  the gather check, as for the stairs up.
- **A delver mid-reconnect at the gather check:** still has an entity, so still counts until the
  reconnection timeout removes it (FS-F6F88), either direction.
- **A reconnect after a floor change:** the seat is on the live floor; the client asks for the map
  and gets the live floor's, whose `floor_change` it accepts; its fog starts over.
- **Two delvers press the stairs down and the stairs up on the same tick:** the first applied
  change moves the party; the other's stairs are now stored, so it is dropped.
- **A purchase in flight across a change:** its release finds the merchant in the store; a debit
  that succeeds hands the ware to the buyer as today.
- **A key carried, then the party leaves:** the key stays with its floor and its bag space frees;
  on return it is carried again.
- **The endgame test run:** no stairs down on its first floor (6), so it never reaches floors 1–5.
- **A floor of buildings (generation failed):** it is kept and restored like a dungeon floor; its
  stairs down stand beside the formation.
- **A run ends while floors are stored:** the store is dropped with the session; settlement reads
  the run and its delvers only.
- **Memory:** at most one entry per floor, at most 10 a run; the entries are the floors' own
  entities and layout, held already today while a floor is live.

## Out of Scope

- A party split across floors, or a left floor simulated while the party is elsewhere (ADR-0120
  Decisions 4–5; several worlds a run).
- Regenerating a returned-to floor fresh, or any respawn, reroll or refill on return.
- Placing a room trial's stairs down (FS-JKGJF §Change: Every variant in the trial).
- The escape door and switch's placement across floors (FS-36KZS), and the altar (FS-544VP).
- A fog memory that survives a reconnect.
- Any change to settlement, the matchmaker, the proto, the gateway or an HTTP contract.
- Persisting kept floors beyond the run's life or across pods.
