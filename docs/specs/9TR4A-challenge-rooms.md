# FS-9TR4A: Challenge rooms

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (challenge rooms); `game-client/SPECIFICATION.md` "### Escape run" (challenge rooms) → this FS · Related: [FS-X2CMM](X2CMM-class-books.md) (the pages that get new targets; it carries `## Change: Challenge rooms → FS-9TR4A`, and this FS specifies those targets), [FS-5FZ4J](5FZ4J-sealed-floors.md) (the ambush, the chasm's pits and ledge, traps, barriers and the Braziers window these reuse), [FS-KE075](KE075-floor-1-dungeon.md) (room roles and the room roll), [FS-KX24C](KX24C-scarce-plunder.md) (the reward chest's roll, R18), [FS-T60CR](T60CR-run-currencies.md) (currency collected on an open), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (wall clues, which may point at the reliquary's key), [FS-JKGJF](JKGJF-dev-room-trial.md) (lays one room of each kind), [FS-MQYEX](MQYEX-timed-container-opening.md) (timed opens), [FS-TAGWA](TAGWA-exploration-pace.md) R15 (travel budgets) · Related ADRs: [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md), [ADR-0099](../adr/0099-movement-pace-is-one-scale-on-every-travel-speed-and-never-on-timings.md), [ADR-0061](../adr/0061-floor-layout-conventions-later-floors-follow.md) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Challenges and hidden finds", "Reward chest"

> Promoted `--from-thread` on 2026-11-29 from the 2026-11-29 scope-it session's raw notes and the
> approved slow-crawl-rewards charter. **(owner)** marks Kranti's words or approval in the notes;
> **(charter default)** a default approved under that charter, with its reason; **(promotion
> default)** what neither settled and this promotion picked, as the smaller v1. Numbers are
> starting values (tuning). Code citations are against the working tree at `39f8cc9f`.

## Summary

Some floors hold one **challenge room**: an optional room with a **reward chest** in it, never on
the way up. There are three kinds. The **locked reliquary** is a chest under a lock. The
**portcullis vault** keeps its chest behind a portcullis. The **pit-ringed dais** stands its chest
on an island in a pit. Any one delver of any class can get the chest by a slower, costlier way: find
the key or force the lock, pull a winch and run, walk a spiked ledge. The matching class page skips
that cost: Pick the Lock, Heave, Levitate or Far Hand. No room is class-only. **(owner)**

## Bounds

Agents build both lanes under this FS: the charter puts server work in. Issues under this FS may
**not**:

- touch `internal/matchmaker`, `internal/match_queue` or their wiring;
- start backend services;
- add a migration, change any schema, or change the HTTP contract: everything rides the WebSocket
  game state (no `openapi.yaml` or generated client change);
- add baked art, a sheet or a contact sheet, or use `/variants`. Every look reuses an existing
  sprite (tint, scale, glow), and lives in its own module behind the renderer (charter Bounds:
  light visuals);
- build wall clues (FS-0CQS4's) or the room trial (FS-JKGJF's). This FS exposes what they need;
- edit `SPECIFICATION.md`, `CONTEXT.md` or another FS (the thin lines and the vocabulary have been
  accurate since lock).

## Requirements

### §A. The draw (game-service)

1. **At most one challenge room a floor, on 60% of floors 1..top−1.** **(charter default: "≤1 a
   floor on 60% of floors 1..top−1"; it keeps the effort-paid chests scarce, FS-KX24C.)** A floor
   with stairs (`hasStairs`) draws `ChallengeFloorChance` (**0.6**). On a hit it lists the kinds
   that **fit** its layout (R4) and picks one uniformly. If no kind fits, the floor holds none.
   The top floor, a fallback floor of buildings, the hub, the fields and the dev test room never
   hold one. The endgame test run's dungeon floors below its top draw as any floor does. **A Spire
   floor's draw is unchanged: it still draws at most one challenge. The floor's challenge record,
   though, holds a list of plans, so the room trial's one floor can carry several (R11).
   (owner, 2026-11-29: the code kept one plan a floor, so a second lay errored or overwrote the
   first.)**
2. **Its own stream.** The draw and every placement draw it makes use a stream of the layout's seed
   and depth (`challengeStream`), apart from the session's spawn source, as the room contents roll
   uses its own (`roomContentsStream`, `room_contents.go`). So the floor's room-contents roll is
   unchanged by the draw, and the levelgen layout is identical but for `spare` (R5). The rolls after
   a challenge do shift where it took a monster or sack room: a challenge room rolls no content
   (R3), so the population, containers and traps of a floor that holds one differ from the same
   seed without it. **(promotion default: seeded floors outside a challenge stay as they were.)** **(stage-6 reconcile, 2026-11-30: the first draft also promised the population and containers
   unchanged and pinned-floor tests passing, which cannot hold; it was narrowed to the contents roll,
   I-9TR4A-1.)**
3. **When it plans.** The floor build plans the challenge after the seals, respites and encounter
   are planned and before the room contents roll (`planContents`, `dungeon_floor.go:187`), in
   rooms none of theirs. The **challenge room** then counts as a role room (`isRoleRoom`): it rolls
   no content, no monster, no container and no trap. The reliquary's key room counts as claimed
   (`isClaimed`): it holds its piece and nothing rolled. **The vault's winch room is not claimed.**
   It stays an ordinary room: monsters may roll there, and it counts toward the FS-KE075
   population top-up like any ordinary room. Only the winch spot itself is reserved, kept clear
   and reachable. **(owner, 2026-11-29, after the I-9TR4A-3 escalation: a vault plus a claimed
   winch room starved the population minimum, seed 52 giving 6 < 8 monsters; a guarded winch also
   fits the room.)** **(charter default: no guards in challenge rooms.)**
4. **What fits.** An **ordinary room** here is one that is no role room, no claimed room, not the
   start room, and neither of a secret shortcut's two rooms (FS-0CQS4 §E R26, which names them
   through a `dungeonFloor` helper of its own, I-0CQS4-2). Whichever of the two lands second wires
   the skip in.
   - **Reliquary:** an ordinary room for the chest, and another ordinary room for the key.
   - **Vault:** a **spare dead end** (R5) for the vault, and an ordinary room whose winch spot is
     within the winch's walk band of the portcullis (R20).
   - **Dais:** the first spare dead end that fits, in room order (R5; stage-6 reconcile, 2026-11-30), whose room is a plain rectangle (`ShapeRectangle`), at least 5 cells
     wide along its doorway wall and 6 deep from it (the Chasm's own minimum,
     `levelgen/barred_room.go:7`), with its island chest within Far Hand's reach (6 cells) of an
     apron cell (R27).
   Fitting is judged before anything is laid, so a kind that does not fit is never half-built.
5. **Spare dead ends come from the generator.** The dungeon layout gains `Spare []BarredRoom`:
   every barrable room (`barrableRooms`, `levelgen/dungeon.go:348`) that holds no role and is
   neither the stairs room nor a hidden room, with its barrier and barrier segments, in room order.
   Computing it draws nothing, so every layout's other output is unchanged. A spare dead end is a
   dead end by the generator's rule, so it is never on the way between two other rooms. ADR-0092
   binds only the way up, so it does not bind a challenge room, but every kind still has a real
   one-delver way in (R7).
6. **Never the start room, from floor 1 up.** **(owner)** A challenge room can be on floor 1.
7. **A real way in for one delver of any class, with no page.** **(owner; ADR-0092's spirit; its
   last bullet allows an optional reward to be easier with a page.)** For each kind that way is
   stated below and held by a test. Pages, a second delver, an ally or the hound may make it faster
   or safer.
8. **Tuning sits on the world's floor tuning.** `challengeFloorChance` and `forcedChallengeKind`
   join `floorTuning` (`seal_tuning.go:31`), defaulting to `ChallengeFloorChance` and
   `ForcedChallengeKind` (`""`). A test overrides them on its own world, and a local build forces a
   kind by setting the constant. A forced kind that does not fit leaves the floor without one and
   logs a warning.
9. **Each kind has its own lay function, callable without the draw.** The room trial (FS-JKGJF)
   builds its floor without `generateDungeonFloor` or `layDungeon`, so each kind's lay is a
   function of a dungeon floor and the rooms it is given. It needs no floor draw, no stream state
   and no room contents plan:
   - `layReliquary(d, room, keyRoom)`: the locked chest in `room`, its key in `keyRoom`;
   - `layVault(d, vault levelgen.BarredRoom, winchRoom)`: the chest in the vault room, the
     portcullis over the vault's barrier cells, the winch in `winchRoom`;
   - `layDais(d, dais levelgen.BarredRoom)`: the pits, ledge, spike plates and island chest.
   Each returns an error when a spot or shape is missing and lays nothing in that case. The floor
   build's plan (R1–R4) only chooses the rooms and then calls the same function, so a trial's room
   and a drawn room are one build. The fit rule for each kind (R4) is its own function too
   (`reliquaryFits`, `vaultFits`, `daisFits`), and the trial may call it.
10. **The chest is a reward chest.** Every challenge room's chest is laid by `layBetterChest`
    (`hidden_room.go:213`), so it rolls FS-KX24C's reward-chest row (FS-KX24C R18: always gold,
    1 item at 85% or 2 at 15%, one rarity step up, its potion and gem chances). This FS adds no
    roll of its own. `layBetterChest` returns the entity it laid, so a kind can mark it.
11. **The challenge is floor state.** Each challenge room is one floor entity carrying a
    `ChallengeComponent` (its kind, its chest, and its portcullis or key state), as a seal is
    (`components/seal.go`). A floor change clears it with the rest of the floor. **A floor's
    challenge record holds a list of plans, not one. Only the room trial (FS-JKGJF R13) ever holds
    more than one; a Spire floor holds at most one (R1). Every challenge lookup checks every plan:
    whether a room is a challenge room, the reliquary's key room, claimed rooms and the reliquary
    key (R3, R15). Laying a second, different kind on a floor is allowed; laying the same kind
    twice on a floor is not, and neither is laying a kind into a room another plan holds: a plan's
    helper room (the vault's winch room, the reliquary's key room) is held against the other kinds.
    The lay returns an error and lays nothing (R9). (owner, 2026-11-29; stage-6 reconcile, 2026-11-30:
    was "the same room twice", aligned to what is built, I-JKGJF-4, and FS-JKGJF's edge state.)**
12. **No monster stands in a challenge room at the build.** The population, the containers and the
    traps all read the room as a role room (R3). An ambush never spawns in a challenge room
    (`ambushRooms`, `ambush.go:180`, leaves them out beside the start, stairs, hidden and respite
    rooms), so no pack lands behind a portcullis or on a dais ledge. **A floor's boss (the demon or
    blood demon placement, FS-KE075 §C R18-20 and FS-VHGE7 R10) is never placed in a challenge
    room: it takes the farthest room that is not a challenge room.** This holds for every kind,
    a forced reliquary included. **(owner, 2026-11-29, after the I-9TR4A-3 escalation: the vault
    takes spare dead ends, which are usually the far rooms the boss is drawn to.)** Monsters that
    wander in later are not stopped. The winch room is not a challenge room here (R3), so it may
    hold monsters.

### §B. The locked reliquary (game-service)

13. **A reward chest under a lock.** The reliquary is a better chest marked `Locked` on its
    container, standing at a fixture spot in its room. It carries an `AmbushComponent` (R17).
14. **Its key lies in another room.** **(charter default: "key in another room as run state like
    the Hidden Key's".)** The **reliquary key** stands at a fixture spot in the key room. It is in
    the open, not behind a secret door, and sent on the wire as any piece is (R40). An interact in
    reach takes it: the key entity leaves the world, and the floor records that **the party carries
    the reliquary key** (`KeyCarried` on the challenge). That is party-wide floor state, as the
    Hidden Key's is (FS-5FZ4J §E R32): not a bag item, kept when the delver who took it dies, gone
    with the floor. Taking it wakes nothing. **(promotion default: the key path's cost is the time
    spent finding it. FS-0CQS4's clue is what makes that time shorter.)**
15. **A clue can point at it.** The floor exposes the key's room and spot once planned
    (`d.reliquaryKey() (room int, at point, ok bool)`, false on a floor without one or once it is
    taken), and the key entity carries `ChallengePieceComponent{Kind: reliquary_key}`. FS-0CQS4's
    wall clue targets it through these. This FS builds no clue. The floor also answers
    `d.isChallengeRoom(room) bool`, true for the challenge room itself (the key's room is a claimed
    room; the winch's room is an ordinary room, R3). Both check every plan on the floor (R11). FS-0CQS4 lays its hidden caches and wall clues after the challenge
    rooms and the key, never in a challenge room, and reads both accessors (I-0CQS4-4).
16. **With the key, an interact opens it.** An interact on a locked reliquary while the party
    carries its key **unlocks** it (`Locked` false, for good) and starts the delver's usual timed
    open (FS-MQYEX, 1.5 s) in the same press. From then on it is an ordinary shut reward chest.
17. **Without the key, anyone can force it.** **(charter default: "forcing = 6 s timed interact +
    seal-sized ambush".)** An interact on a locked reliquary while no key is carried starts a timed
    interact of a new kind, **force** (`TimedTargetForce`), lasting `ReliquaryForceDuration`
    (**6.0 s**). It follows the FS-MQYEX rules: moving, a hit, an attack, leaving reach or another
    delver finishing first ends it. The duration is a timing, not a travel budget, so it does not
    scale with pace (ADR-0099). When the force completes, the chest unlocks and opens on that tick,
    exactly as a timed open's completion opens it. The same tick wakes the reliquary's ambush at the
    chest on the forcer, by FS-5FZ4J §B R14's rules (2–4 monsters, `AmbushSizeMin..Max`, the
    nearest room by walk that qualifies, at most one brute). That is the seals' own size rule: it
    takes no living count, so a solo forcer faces the same pack. **(promotion default: the
    ambush comes on completion, not at the start, so a mistaken E press can be undone by stepping
    away and costs nothing.)** The ambush wakes once in the floor's life.
18. **Mercenary: Pick the Lock opens it at once, with no ambush.** **(charter default.)** Pick the
    Lock's targets become a shut cage **or a locked reliquary** (FS-X2CMM §J R55). Its 4 s cast
    stays as it is. At completion the world's open-reliquary entry point (a one-method port the
    page owns, `ReliquaryOpener.OpenReliquary(reliquary, opener)`, supplied in `PageEntryPoints`
    beside `Cages`) unlocks and opens the chest on that tick, with no timed open after the cast and
    no ambush. A reliquary that was unlocked or opened during the cast refuses at completion
    (`reliquary_open`), and nothing is spent, as a cage its key opened is refused (`cage_open`).
    At the cast, a reliquary already unlocked is no target.
19. **Far Hand never works a locked reliquary.** `farHandTarget` and `farHandWorks` refuse a
    container while it is `Locked`. Far Hand is no lock pick, and no page forces from afar. Once
    unlocked it is a shut chest like any other, and Far Hand may open it.

### §C. The portcullis vault (game-service)

20. **The winch stands in a nearby room.** The **winch** is a lever-like piece
    (`ChallengePieceComponent{Kind: winch}`) at a fixture spot in the winch room. That room is the
    ordinary room, nearest first by walk, whose winch spot's 4-neighbour walk in cells to the
    nearest portcullis cell lies within `WinchWalkMinCells`..`WinchWalkMaxCells` (**6..15**). 15
    cells is 60% of the walk the group window allows at full pace (10 s × 200 px/s ÷ 80 px), and 6
    keeps the run from being trivial. **(promotion default.)** None in the band means the vault
    does not fit. The winch room stays an ordinary room (R3): it is not claimed, monsters may roll
    there and it counts toward the population top-up. Only the winch spot is reserved, kept clear
    and reachable, so nothing rolled stands on it or walls it off. **(owner, 2026-11-29.)**
21. **A portcullis shuts the vault.** The vault's chest stands at a fixture spot in its room. A
    barrier of the new kind **portcullis** (`BarrierPortcullis`) covers the spare dead end's
    barrier cells, shut from the build. Like every barrier it blocks bodies and monster paths while
    shut (FS-5FZ4J §D R22). It is never the stairs gate, and nothing here touches the gate.
22. **Pulling the winch opens it for a window.** An interact with the winch in reach opens the
    portcullis and starts its **window**: `WinchWindow` = **10 s / `PaceScale`** (about 19 s), or
    `WinchWindowSolo` = **15 s / `PaceScale`** (×1.5, about 28.6 s) when one delver is in play at the
    pull. The window is sized at the pull, as the Braziers window is (`brazierWindow`). It is a
    travel budget, so it scales with pace (ADR-0099, FS-TAGWA R15). **(charter default.)** Pulling
    the winch while the window runs restarts the window, resized for who is in play. The winch wakes
    no ambush.
23. **It drops when the window has run out and the way is clear.** On each tick after the window
    has run out, the portcullis shuts if no delver in play stands in the vault room and no body
    (delver, ally, hound, monster) stands over its cells. Otherwise it holds until the first tick
    that is true. A delver inside therefore holds it open and is never shut in, and it never drops
    on a body. The window running out does not wait on a disconnected delver who is outside.
    **(promotion default: it needs no inside release, and nobody is ever trapped.)** Once shut, the
    winch can be pulled again any number of times.
24. **Warrior: Heave lifts it for good.** **(charter default.)** Heave's targets become a stone
    block **or a portcullis that is shut or held open on a running winch window** (FS-X2CMM §J R52).
    **(owner, 2026-11-29: "Yes, per R24"; stage-6 reconcile, 2026-11-30: the first sentence said only "a shut portcullis".)** Range is still adjacent (1.5 cells), measured to
    the portcullis's middle as for any door-backed target (`TargetMiddle`). Its 2 s cast and cost
    stay as they are. At completion the world's lift entry point (a one-method port,
    `PortcullisLifter.LiftPortcullis(portcullis, lifter)`, supplied in `PageEntryPoints`) opens the
    portcullis for the floor's life. Any window stops, and it never drops again. A portcullis already
    open for good refuses at completion (`portcullis_open`) with nothing spent. One open on a window
    is still a target, and Heave makes it permanent. Heave never targets the gate, a secret door or a
    pit.
25. **The portcullis refuses a hand.** An interact on a shut portcullis is refused with reason
    `portcullis_shut`. An interact on an open one is refused `door_open` (as a secret door's is,
    `hidden_room.go`). Far Hand works neither the portcullis nor the winch: neither is in its target
    list. **(promotion default: the winch is not a Far Hand lever in v1.)**
26. **The way for anyone is the winch and a walk;** the solo window keeps it solvable by one.

### §D. The pit-ringed dais (game-service)

27. **The shape.** **(charter default: "chasm ledge pieces round the rim".)** The dais room is read
    in the Chasm's frame (`chasmFrameOf`): across (u, 0..W−1) along its doorway wall, deep (v,
    0..D−1) from it. Then:
    - the **apron**, row v = 0, stays walkable;
    - the **island** is the one cell (c, D−3), c = ⌊W/2⌋, and the chest stands on it;
    - the **ledge** is one cell wide and walkable: the side-wall column u = L (L = 0 or W−1, drawn on
      the challenge stream) from v = 1 to v = D−1, then the far-wall row v = D−1 from L to c, then
      the spur cell (c, D−2) onto the island;
    - every other cell with v ≥ 1 is **pit**, laid as pit barriers (`BarrierPit`) rect by rect.
      These are shut for good: no bridge, no lane;
    - **spike plates** go on every other ledge cell along its walk from the apron, starting with its
      first (v = 1). They are traps like any (FS-5FZ4J §D), added on top of the floor's count,
      undetected until detected, as the Chasm's ledge spikes are.
    The only walkable way from the apron to the island is the ledge. The chest is within 6 cells of
    the apron's cell at u = c (D ≤ 7, so it always is; the fit still checks it).
28. **The way for anyone is the ledge.** The existing trap rules apply unchanged: the spikes hit
    whoever steps on them armed and undetected, and detection, Tracker's Eye's reveal, Hardened and
    the dodge roll's untouchable window apply as they do anywhere. **(owner: "where the roll's
    i-frames save a careless step".)**
29. **Mage: Levitate crosses.** No change. Afloat, a delver walks shut pits as open ground and fires
    no trap. An afloat that ends over a pit sets the delver down on the nearest bank
    (`setDownOffPit`, `systems/book_levitate.go`). **(owner: the pit's normal rule, as the
    chasm's.)**
30. **Mage: Far Hand opens it from the edge, and the loot lands at the mage's feet.** **(charter
    default: "Far Hand empties the chest into a drop pile at the caster's feet"; owner lean: "at
    the rim, by the caster, so nobody has to cross".)** Far Hand on the shut dais chest starts the
    mage's timed open where the mage stands, as today. When a dais chest's open completes for a
    delver beyond interact reach of it (60 px, body centre to chest), its rolled items, potion
    included, move into a new drop pile (`CreateDropPileEntity`) at that delver's feet, and the
    chest stands open and empty. Its held currency moves into that pile with the items, for a
    take by a click (FS-T60CR §B R8; owner, 2026-11-30). A dais chest opened from beside it keeps its items, as any chest does.
    Only the dais chest empties this way. **(promotion default: other chests Far Hand opens keep
    today's behaviour.)**

### §E. The wire (game-service → client)

31. **A locked reliquary is a chest with `locked: true`** on its `ContainerState`, which is absent
    once it unlocks. Its `kind` stays `chest`.
32. **The pieces ride `seal_pieces`,** as lore pieces do (`lorePieceState`): kind `reliquary_key`
    (until taken) and kind `winch`, whose `active` is true while its portcullis stands open,
    whatever opened it.
33. **The portcullis rides `barriers`** with kind `portcullis`, its cells and `open`, plus
    `closes_in`: the seconds left of a running window, absent otherwise. It is also absent while
    the portcullis is held after its window, and once it is lifted for good. A portcullis held open
    after its window ran out (open, no `closes_in`, not lifted for good) is not a Heave target: Heave
    refuses it `portcullis_open`, as it does one lifted for good. **(charter (coordinator) default,
    the owner may revisit; stage-6 reconcile, 2026-11-30, I-9TR4A-3.)**
34. **`reliquary_key_carried: true`** is on the game state while the party carries the floor's
    reliquary key, beside `cage_key_carried`, and absent otherwise.
35. **The forcer's timed open** carries `target_kind: "force"`.
36. **The dais** needs no new wire: its pits are `pit` barriers, its spikes are traps (sent once
    detected), and its chest is a chest.
37. **New interact reply reasons:** `portcullis_shut`. Page refusal reasons: `reliquary_open`,
    `portcullis_open`.

### §F. The client

38. **Its looks reuse existing sprites, each in one module** (`render/world/challengeLooks.ts`) so a
    look swaps without touching logic. **(charter Bounds.)**
    - The locked reliquary is the chest's look with a cold iron tint while `locked`, and the
      ordinary chest look once it unlocks.
    - The reliquary key is the stair key's look tinted brass.
    - The winch is the lever's look tinted dark iron, up or down by `active`.
    - The portcullis is the gate's look (`gateLook`, `gate_x`/`gate_y`, shut or open) tinted iron.
    - The dais uses the pits, traps and chest the client already draws.
39. **The pages aim at the new targets.** `aimInteractables` names a locked reliquary as
    `locked_chest`, and never as `chest`, so Far Hand does not aim at it. It names a portcullis as
    `portcullis`, at the middle of its cells, while it is shut or held open on a winch window
    (`closes_in` set, R24). One open with no `closes_in` is not named. Pick the Lock's targets are `["cage",
    "locked_chest"]` and Heave's are `["stone_block", "portcullis"]` (`data/classBooks.ts`).
40. **E works them as it works their kin.** E on the reliquary key and the winch goes through the
    seal-piece reach, E on a locked reliquary through the chest reach (it sends `interact`; the
    server picks unlock or force), and E on a portcullis through the barrier reach (gate-like).
41. **Lines.**
    - `portcullis_shut` gives "The portcullis will not lift by hand. A winch, somewhere."
    - `reliquary_key_carried` turning true gives "A small iron key. Some lock on this floor wants it."
      (tone `waiting`), once, against the previous broadcast only. The first broadcast after a
      connect, reconnect or floor change is the baseline (FS-XWHZP's rule).
    - The force bar reads "Forcing…" (`ui/openBar.ts`).
    - `reliquary_open` and `portcullis_open` reuse the page refusal's generic line.
42. **The winch window on the HUD.** While any portcullis carries `closes_in`, the shared countdown
    (FS-B3NDZ) shows "The portcullis holds." with the seconds left, as the Braziers window does
    (`ui/sealWindow.ts`). Every member sees it.

## User Stories

1. As a delver, I want some floors to hold a room with a reward chest off the way up, so that
   effort off the main path pays.
2. As a solo delver of any class, I want a real way into every challenge room, so that I never walk
   past a chest I can see but can never have.
3. As a mercenary, I want Pick the Lock to open a locked reliquary quietly, so that my page is worth
   carrying.
4. As a non-mercenary, I want to find the reliquary's key elsewhere on the floor, so that patience
   opens the chest without a fight.
5. As a delver in a hurry, I want to force the reliquary open, so that I can take the chest now and
   pay with a fight.
6. As a delver who pressed E on the reliquary by mistake, I want stepping away to cancel the force
   with nothing woken, so that a slip costs nothing.
7. As a party, we want the key one of us took to count for all of us, so that whoever reaches the
   reliquary can open it.
8. As a warrior, I want Heave to lift a portcullis for good, so that my page opens the vault for
   the whole party.
9. As a non-warrior, I want a winch that holds the portcullis up for a while, so that a quick walk
   gets me in.
10. As a solo delver, I want the winch window wider, so that one body can make the run.
11. As a delver at any pace, I want the winch window to scale with pace, so that the walk it allows
    stays the same.
12. As a delver inside the vault, I want the portcullis never to shut me in, so that I can always
    leave.
13. As a delver in the doorway, I want the portcullis never to drop on me, so that it never crushes
    or traps a body.
14. As a delver, I want the winch window on the HUD, so that I can pace the run.
15. As a mage, I want Levitate to carry me over the dais pit, so that my page is the safe way across.
16. As a mage, I want Far Hand to open the dais chest from the edge with the loot landing at my feet,
    so that nobody has to cross.
17. As a non-mage, I want a spiked ledge round the rim to the island, so that I can reach the chest
    by care and a well-timed roll.
18. As an archer, I want Tracker's Eye to reveal the ledge's spikes, so that my class helps here too.
19. As a delver, I want no monsters waiting in a challenge room, so that the room's cost is the
    challenge itself.
20. As a delver, I want each challenge chest to roll as a reward chest, so that it is worth the
    effort.
21. As a delver, I want a challenge room never to block the way up, so that it stays optional.
22. As the FS-0CQS4 implementer, I want the reliquary key's room and spot exposed, so that a wall
    clue can point at it.
23. As the FS-JKGJF implementer, I want each kind's lay function callable on a given room, so that
    the room trial lays one of each without the floor draw.
24. As a developer, I want a forced challenge kind in a local build, so that I can test a kind
    without luck.
25. As a party with the matching class, I want anyone to be able to use the room the page opens, so
    that the page's saving is shared.
26. As Kranti, I want every look in its own module, reusing existing sprites, so that a new look
    later swaps in without touching logic.

## Acceptance Criteria

### Server (`game-service`)

- [ ] Over many seeds, floors 1..top−1 hold a challenge room at about 60% less the floors where no
      kind fits. No Spire floor holds two (the room trial's floor holds one of each kind, R11). The top floor, a fallback floor of buildings and the dev test
      room hold none.
- [ ] A floor's room-contents roll is the same with the challenge draw on or off (its own stream),
      and the levelgen layout is identical but for `spare`. A floor that holds a challenge room
      differs in what its other rooms hold, as the room takes a monster or sack room (R3).
      **(stage-6 reconcile, 2026-11-30.)**
- [ ] The challenge room is never the start room, rolls no content, and has no monster, container
      or trap but its own. The reliquary's key room holds nothing rolled. The vault's winch room is
      an ordinary room: monsters may roll there, it counts toward the population top-up, and only
      its winch spot is kept clear and reachable (seed 52 with a vault meets the population
      minimum).
- [ ] No ambush, from a seal or a reliquary, spawns in a challenge room.
- [ ] A floor's boss is never placed in a challenge room, of any kind including a forced
      reliquary. It takes the farthest room that is not a challenge room.
- [ ] No challenge room, key room or winch room is a secret shortcut's room (once FS-0CQS4's helper
      exists). `d.reliquaryKey()` and `d.isChallengeRoom()` answer as R15 says.
- [ ] `levelgen` layouts carry `Spare`: dead ends that are neither role, stairs nor hidden rooms,
      each with its barrier. Every other output field is unchanged for the same seed.
- [ ] `layReliquary`, `layVault` and `layDais` each lay their kind into given rooms of a dungeon
      floor with no floor draw or room contents plan, and lay nothing and return an error when a
      spot or shape is missing. `reliquaryFits`, `vaultFits` and `daisFits` are callable alone.
- [ ] Every challenge chest is a better chest (`Better` true), laid by `layBetterChest`.
- [ ] Reliquary: taking the key removes it, sets `reliquary_key_carried`, and wakes nothing. An
      interact with the key carried unlocks the chest and starts a 1.5 s timed open. Without the key
      it starts a 6 s `force`, which moving or a hit ends. A completed force opens the chest and
      wakes one 2–4 pack on the forcer, once. A solo delver can force it.
- [ ] Pick the Lock on a locked reliquary opens it at its completion with no ambush. If the chest
      was unlocked or opened during the cast, it is refused `reliquary_open` with nothing spent. An
      unlocked reliquary is no target at the cast.
- [ ] Far Hand on a locked reliquary is refused at the cast (`farHandTarget`) and in the reach
      (`farHandWorks`). After unlocking, it opens it.
- [ ] Vault: the winch room's winch is 6–15 cells by walk from the portcullis. Pulling it opens the
      portcullis for `10 / PaceScale` s, or `15 / PaceScale` with one delver in play. Pulling again
      restarts the window. When the window ends with nobody in the vault room and nothing on its
      cells, it shuts. With a delver inside or a body on its cells, it holds until clear.
- [ ] Heave on a portcullis in reach, shut or open on a winch window, lifts it for good: any
      window's close is cancelled and it stays open. Heave on the gate, a secret door or a pit is no
      target. A portcullis already lifted for good refuses
      `portcullis_open`.
- [ ] An interact on a shut portcullis is refused `portcullis_shut`. Far Hand targets neither the
      portcullis nor the winch.
- [ ] Dais: the only walkable path from the apron to the island is the ledge. Every other ledge cell,
      from the first, holds an undetected spike plate. The pits are shut pit barriers. The chest is
      within 6 cells of the apron.
- [ ] A delver with no page reaches the dais chest along the ledge. A Levitating delver crosses the
      pits. An afloat that ends over a pit sets the delver down on a bank.
- [ ] Far Hand opening the dais chest from beyond 60 px lays its items in a drop pile at the mage's
      feet and leaves the chest open and empty. Opened from beside it, the items stay in the chest.
- [ ] The wire carries `locked`, `seal_pieces` kinds `reliquary_key` and `winch` (with `active`),
      barrier kind `portcullis` with `closes_in` only while a window runs, `reliquary_key_carried`,
      and timed `target_kind: "force"`.
- [ ] `forcedChallengeKind` forces that kind wherever it fits. One that does not fit leaves the floor
      without a challenge room and logs a warning.
- [ ] `make test` (and `lint`, `check`) green in `game-service`. `make test` green in `levelgen`'s
      module if separate.

### Client (`game-client`)

- [ ] A chest with `locked` draws the chest look tinted iron. Without `locked` it draws as any chest.
- [ ] `reliquary_key` draws the stair key's look tinted. `winch` draws the lever's look tinted, up or
      down by `active`. A `portcullis` barrier draws the gate's look tinted, shut or open.
- [ ] All new looks live in `render/world/challengeLooks.ts`, and the scene reads them from there.
- [ ] Pick the Lock aims at cages and locked chests, Heave at stone blocks and at portcullises shut
      or carrying `closes_in` (never one open without it), and Far Hand never at a locked chest.
- [ ] E in reach sends `interact` for the key, the winch, a locked reliquary and a portcullis.
- [ ] `portcullis_shut` shows its line. The key-carried line plays once on a transition and never
      on a baseline broadcast. The open bar reads "Forcing…" for `force`.
- [ ] While a portcullis carries `closes_in`, the shared countdown shows "The portcullis holds." and
      the seconds left. Without it, the countdown is gone.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Edge States

- **No kind fits a hit floor** (no spare dead end, no second ordinary room). The floor holds none and
  nothing is logged above debug, except for a forced kind (R8).
- **The farthest room is a challenge room.** The boss skips it and takes the farthest room that is
  not a challenge room (R12). **(owner, 2026-11-29.)**
- **A vault floor and the population minimum.** The vault takes a room that held monsters, so
  the floor keeps `DungeonMonstersMin` through FS-KE075's widened top-up
  ([§Change: The top-up reaches the minimum on any room mix](KE075-floor-1-dungeon.md#change-the-top-up-reaches-the-minimum-on-any-room-mix)),
  which may place monsters in any room but the start room, a hall or a challenge room.
  **(owner, 2026-11-29.)**
- **A monster rolled in the winch room.** It is allowed (R3). It may stand near the winch, but the
  winch spot itself is kept clear and reachable. **(owner, 2026-11-29.)**
- **Two delvers force the reliquary at once.** The first to finish completes it for both (FS-MQYEX).
  One ambush wakes.
- **Pick the Lock completes while someone is forcing.** The chest opens and the force ends because
  its target is open. No ambush wakes.
- **The key is taken while someone is forcing.** The force goes on and completes as a force, with
  its ambush. The forcer can step away and press E again to use the key instead.
- **The delver who took the key dies.** The party still carries it (floor state). If the whole party
  dies, the run ends as ever.
- **The reliquary is opened before the key is found.** The key can still be taken and does nothing.
  `reliquary_key_carried` still shows.
- **The winch is pulled by one delver and another runs in.** That is the point: anyone can use the
  window. The page saves only its own class's cost. **(owner)**
- **The winch puller disconnects.** The window runs out on its timer. A disconnected delver's body
  inside the vault still counts as in play while their entity stands, and holds the gate.
- **An ally or the hound is left inside after its delver leaves.** The portcullis drops on its rule
  (no delver inside, its cells clear). The ally or hound waits inside until the next lift.
- **A monster wanders into the open vault.** It is a body like any. On the portcullis cells it holds
  the gate. Inside the room, it does not.
- **Heave mid-window.** The portcullis open on a winch window is a Heave target (R24). Heave lifts
  it for good: the window's close is cancelled, it stays open and `closes_in` goes.
- **Levitate ends mid-pit.** The delver is set down on the nearest bank (R29).
- **Far Hand opens the dais chest and the mage's feet are on a spike cell or the ledge.** The pile is
  laid where the mage stands, as any pile lands.
- **Bags full when the dais pile lands.** It is a drop pile: it waits, as every pile does.
- **The dais chest is opened by a delver on the spur, beside it.** Its items stay in the chest
  (within reach).
- **A floor change mid-window or mid-force.** Everything is floor state and goes with the floor.
- **A client from before this FS.** It ignores `locked`, the unknown seal-piece and barrier kinds and
  `closes_in`. Its delvers can still force or use a key by E on the chest, and pull a winch it may
  not draw. A server from before it sends none of these.
- **A floor holds several plans (the room trial only).** A second lay of a different kind adds a
  plan; every lookup checks every plan (R11). A second lay of a kind already laid, or into a room another plan holds
  (a winch or key room included), is refused with an error and lays nothing. **(stage-6 reconcile,
  2026-11-30.)** **(owner, 2026-11-29.)**
- **The room trial (FS-JKGJF)** lays each kind by its lay function. The trial's own settlement rules
  apply (it never banks).

## Out of Scope

- Wall clues and the reveal key (FS-0CQS4), the room trial's floor and gate (FS-JKGJF).
- The reward chest's contents and rates (FS-KX24C), currency collection and banking (FS-T60CR).
- The trap gauntlet room. **(owner: offered, not taken this pass, parked.)**
- Class-only rooms. **(owner: rejected.)**
- An archer room. **(owner: the archer's value is sensing and Tracker's Eye.)**
- Guards in a challenge room. **(charter default: none.)**
- Far Hand on the winch, and Far Hand forcing a reliquary. Other chests' Far Hand behaviour.
- A lock on any chest but the reliquary, or locked doors.
- An inside release lever for the vault: R23 makes one unnecessary.
- A minimap marker for any challenge piece. A new glyph, baked art or a sheet.
- `SPECIFICATION.md`, `CONTEXT.md`, the HTTP contract, any schema or migration.
- `internal/matchmaker`, `internal/match_queue`.

## Change: The Spire's objects speak → FS-310T5
