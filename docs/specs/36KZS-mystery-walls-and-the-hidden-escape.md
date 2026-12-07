# FS-36KZS: Mystery walls and the hidden escape

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (mystery walls hiding chambers in rooms · a run's escape door and switch hidden on separate floors · reward chambers behind mystery walls); `game-client/SPECIFICATION.md` "### Escape run" (mystery walls found, outlined and opened · the escape door's locked and unlocked looks) → this FS · Also the change FS for: [FS-F6F88](F6F88-multi-floor-delves.md) (every floor's own escape door and switch, R23), [FS-5FZ4J](5FZ4J-sealed-floors.md) (§A R6-R8, where the escape door and switch stand); each carries `## Change: The hidden escape → FS-36KZS`, and §H below states exactly what changes in each · Siblings (same scoping session, 2026-12-05): [FS-2A6D8](2A6D8-kept-floors-and-stairs-down.md) (kept floors and stairs down), [FS-544VP](544VP-send-a-run-find-home.md) (the altar of transferring light), [FS-JKGJF](JKGJF-dev-room-trial.md) `## Change: Every variant in the trial` (lays every chamber kind; lands after this FS) · Related: [FS-R82P4](R82P4-top-boss-way-out.md) (the other way out), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) (hidden caches, the reveal key, secret shortcuts), [FS-MQYEX](MQYEX-timed-container-opening.md) (timed interacts), [FS-9JV5K](9JV5K-wandering-merchant.md) (the merchant), [FS-9TR4A](9TR4A-challenge-rooms.md) (the draw-and-drop roll), [FS-KE075](KE075-floor-1-dungeon.md) (the floor build, §B R17 fallback, §Change: Room variety), [FS-XWHZP](XWHZP-spire-messages-as-lore-lines.md) / [FS-310T5](310T5-spire-objects-speak.md) (lore lines, map marks), [FS-BDRTJ](BDRTJ-dev-test-room.md) (the endgame test run's first floor) · Related ADRs: [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0060](../adr/0060-the-floor-map-is-sent-once-and-snapshots-are-cut-per-recipient.md), [ADR-0061](../adr/0061-floor-layout-conventions-later-floors-follow.md), [ADR-0062](../adr/0062-monsters-path-on-the-floor-cell-grid-with-a-star.md), [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md), [ADR-0120](../adr/0120-a-runs-floors-persist-for-its-life-and-the-party-moves-between-floors-together.md) (a missed switch is recoverable by going back down) · Vocabulary: [`game-server/game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) (mystery wall, mystery chamber, reward chamber, timed open, search), [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) (timed open, lore line, map mark) · Surface: game-service and game-client. No proto, gateway, HTTP contract or generated-code change: the new values ride existing WebSocket fields (§F R33).

> Promoted `--from-thread` on 2026-12-05 from this draft's scoping notes, under the
> `hidden-escape` charter (owner, 2026-12-05: "lock it, and make all decisions from here on
> yourself, build it"). Nothing was asked of anyone.
>
> **Markers.** **(owner)** is Kranti's own call in the scoping session. **(charter default:
> reason)** is a default proposed in the session and carried by the charter approval.
> **(promotion default: reason)** is a gap the notes left open (their *Open* list or an
> acceptance-level question), settled here as the smaller v1. Every number and line of copy is a
> starting value (tune freely). Visual calls are delegated (the owner's standing art rule): a
> working look first, the final look picked with `/variants` in parallel; art never blocks the
> logic. Code citations are against the tree at `53bb467b`.

## Summary

A Spire run has two ways out: beat the top boss (FS-R82P4), or find the escape door. Today every
floor 2+ has its own escape door and switch standing in plain rooms, and Left Alt outlines both,
so the escape door is easy. After this change a run has **one escape door and one switch, on two
different floors**, the switch always lower, and **both stand hidden in mystery chambers**. A
**mystery wall** is a section of a room's wall, any room but the start and the stairs room, that
a delver detects by walking within 2 cells; Left Alt then outlines it, and a 5 s timed interact
grinds it open for the whole party, showing the small chamber behind. Pulling the switch wakes the
run's door with a lore line heard across the barrow. Some floors also hold a **reward chamber**,
a mystery wall hiding the wandering merchant or a better chest, on top of everything else the
floor rolled. The escape door itself becomes an arched barrow doorway set into its chamber's back
wall, locked and unlocked.

Why (owner): the escape door should be "consistently fun AND challenging", the switch and door
"never on the same floor", "one per run is nice", "both hidden, split floors"; a reward chamber is
a "double dip"; the door should "fit the theme... not a floating door... look like it's in the
environment... two variants, locked and unlocked".

## Bounds

- **May touch:** game-service (`internal/levelgen`, `internal/game`, `internal/components`,
  `internal/systems`, `internal/serializer`) and game-client (`src/types`, `src/scenes`,
  `src/render/world`, `src/ui`, `src/dev/gallery`, the bake catalogue under `tools/bake`), and
  their tests.
- **May not touch:** proto, the API gateway, any HTTP contract or generated code, items-service,
  the matchmaker and `match_queue` (Kranti's), the room trial's build (FS-JKGJF's change owns it),
  the kept-floor store and stairs down (FS-2A6D8 owns them; §A R6 names the one seam this FS
  needs from it), and the existing text of any shipped FS.

## Requirements

### §A. The run's escape plan (game-service)

1. **One escape door and one switch a run, on two different floors** (owner: "never on the same
   floor", "one per run is nice"). They are drawn once, when the run's height is rolled
   (`InitialSystems`, `internal/game/session.go`), and held on the run-level entity beside the
   tome and hallowed-altar plans (an **escape plan**: the door's floor, the switch's floor, and
   whether the switch has been pulled). Nothing on the wire names either floor before the thing
   on it is found, nor after (promotion default: the notes' own default; the client is never told
   where the door is).
2. **The door's floor** is drawn uniformly from floor 2 to the top, never floor 1 (charter
   default: keeps FS-5FZ4J R6's intent that floor 1 can't be farmed for an exit). The top floor
   may hold it, beside the boss's way out.
3. **The switch's floor** is drawn uniformly from floor 1 to the floor below the door's (charter
   default: a single climb always solves it, so the escape works before FS-2A6D8's stairs down
   land; kept floors only make a missed switch recoverable, they are not needed to win). Floor 1
   may hold the switch, never the door. At the minimum height of 3: the door on floor 2 or 3, the
   switch on a floor below it.
4. **The endgame test run** (FS-BDRTJ), which begins on its plan's first floor, draws the door
   from the floor above its first floor (at least floor 2) to the top, and the switch from its
   first floor to the floor below the door's; a run whose first floor is its top has neither
   (promotion default: a switch below the first floor could never be reached). The room trial
   keeps its own unlocked door as today (FS-JKGJF's change owns it).
5. **Pulling the switch unlocks the run's door** and marks the plan pulled, for the run's life
   (charter default). It is refused as today once pulled. The switch handler no longer reads a
   per-floor door id (`exitDoorEntityID`, `switchEntityIDs` in `session.go`): it writes the plan,
   and unlocks the escape door on the floor in play if one stands there (none under §A R1, kept
   only so a fallback floor and the room trial stay sound).
6. **The door's lock is the plan's.** The escape door is laid locked unless the plan is pulled.
   Whenever the party arrives on the door's floor, built fresh or kept (FS-2A6D8, ADR-0120), the
   door's lock is set from the plan before the first state is sent, so a party that climbed past
   an unfound switch, went down, pulled it and came back finds the door unlocked (promotion
   default: one rule for both arrivals). Until FS-2A6D8 lands the door's floor is always built
   after the switch's, so the build path alone meets it.
7. **A run-wide lore line** marks the pull: "Far off, stone grinds on stone. A way out has woken."
   (charter default; barrow voice, `hope` tone, tune freely). The party moves between floors
   together (ADR-0120), so every member in play is on the switch's floor and sees the switch flip;
   the client raises the line on that flip (§F R36), as it raises today's switch line. No server
   string is added.
8. **A floor of buildings places what it owes** (charter default: FS-5FZ4J R1's amended rule, so a
   fallback never strands the party). A floor whose dungeon could not be generated (FS-KE075 §B
   R17, `layBuildings` in `session.go`) lays the escape door only when it is the door's floor
   (locked by R6) and the switch only when it is the switch's floor, both in the open as today,
   and neither otherwise. It lays no mystery wall and no reward chamber.

### §B. Mystery chambers in the layout (`internal/levelgen`)

9. **A mystery chamber** is a small fixed-shape alcove carved into the rock behind one of a room's
   wall sections, outside the room's rect, joined to the room only through that section, its
   **wall row** (charter default: not an existing room; the generator reserves the rock). It is
   not a room: it takes no role, no room index, and rolls no contents.
10. **Its shape** (promotion default: the notes left the dimensions open; one shape for every
    chamber, so the escape door's art is made for it (owner) and no chamber's size tells what it
    holds): `ChamberWidth` = 3 cells along the room's wall by `ChamberDepth` = 3 cells deep, the
    row against the room being the wall row; so 3 x 2 cells (240 x 160 px at 80 px cells) inside
    once open. Both are named constants.
11. **Where it may go.** Its wall row stands on the 3 rock cells directly behind 3 floor cells of
    the host room that lie in a straight line along one side, none a doorway nor a secret
    shortcut's mouth. Every cell of the chamber is rock on the layout as built. The ring of cells
    one cell round it lies inside the grid, and the host room's own floor is allowed anywhere in
    it: the ring's row along the room is the room's floor, its two corners included whenever the
    room runs on past the wall row. Any other region's cell is not allowed, neither in the ring
    nor 8-adjacent to it: no other room, corridor, passage, chamber or secret shortcut's passage
    within two cells of the chamber. So every room, corridor, passage and chamber keeps its own
    shell. (clarified 2026-12-05, coordinator ruling under the charter: the literal wording
    admitted only 3-cell-wide rooms)
12. **Which room** (owner: "without a giveaway... not fixed so it's not easy to guess"): never the
    start room or the stairs room (charter default), never a hidden room (promotion default:
    FS-5FZ4J R7's owner rule keeps the door and switch out of hidden rooms, a hidden room is no
    room roll the owner listed, and a find never nests inside another find), and at most one
    chamber a room (promotion default). Of the rooms that can take one (R11), the host is drawn
    uniformly, then its wall row uniformly among the host's fitting spots. A room's roll, kind or
    role never weighs the draw.
13. **Asked for, not decided.** The game asks the generator for an **owed** chamber (the floor is
    the door's or the switch's) and, separately, for a **reward** chamber (§E). An owed chamber
    is required: an attempt where no room can take it fails validation and is retried, as every
    role is (FS-5FZ4J R8); exhausting both seeds falls back to a floor of buildings (§A R8). A
    reward chamber is added after the floor is planned: the generator runs again on the same seed
    with `RewardChamber` set, which by R14 returns the same layout with the chamber carved last,
    and that result is kept only when it came from the same attempt, no planned piece stands on
    the chamber's front cells (the host room's floor cells before its wall row, §C R24), and the
    floor's pit-ringed dais is not in its host room. Otherwise (the layout does not generate
    again, comes back on another attempt, has no room that can take one, or the plan blocks it)
    the floor has no reward chamber, as a secret shortcut may have none (FS-0CQS4 §E R24); its
    absence is logged at debug, the floor is built as planned and the roll is not retried. Either
    way the floor's plan and its rolls are the ones made without the chamber (§E R32). (amended
    2026-12-06, coordinator ruling under the charter: asking before generation moved ~5% of
    floors' planned pieces)
14. **Carved last, on a stream of its own.** Chambers are carved after the secret shortcut
    (`buildDungeon`, `internal/levelgen/dungeon.go`), the owed one first, each its own region
    appended after the layout's regions, of kind `corridor` (promotion default: the client draws
    corridor floor with no room dressing; a `room` region would break the room-is-region-i+1 rule
    and invite dressing). The host and spot draws come from a source seeded from the attempt's
    seed apart from the layout's own, so asking for a chamber moves nothing else of an attempt
    that already passes: rooms, edges, regions, doorways, distances, barred rooms and roles stand
    as they would without it. The layout reports each chamber: its host room, its cells, its wall
    row (a cell rect one cell thick), its region id, and whether it is owed or a reward. Server
    only, as the roles are.
15. **The layout's shell walls hide a shut chamber.** The layout carries its shell walls both
    ways: as the floor with every chamber carved, and as the floor with every chamber left rock.
    Which the game lays as collision and which it sends is §C R22.
16. **The generator proves it** (FS-5FZ4J R8): validation asserts R9-R14 for every chamber, and
    that the stairs and hidden rooms are still dead ends behind their barriers. The 1 000-seed
    property test is extended: every floor asked for an owed chamber has exactly one that meets
    R9-R14, a reward chamber when asked meets them too, and a layout asked for no chamber is the
    layout of the same seed as before this change.
17. **The escape door and switch roles retire.** `Roles.EscapeDoor`, `Roles.Switch`,
    `DungeonParams.EscapeDoor` and `Roles.HasEscapeDoor` go (`internal/levelgen/roles.go`,
    `dungeon.go`); `fixedRoles` counts the start and the stairs only, and `rectangularRooms` no
    longer keeps the two rooms plain. FS-5FZ4J R7's "far from the stairs" rule retires with them
    (§H). Seeded floors move: the 1 000-seed property test and any golden layout are re-cut.

### §C. The mystery wall (game-service)

18. **A mystery wall** is a barrier of a new kind, `mystery_wall`, laid over a chamber's wall row
    (`layBarrier`, `internal/game/seal.go`): it blocks bodies and monster paths while shut, as a
    secret door does (FS-5FZ4J §D R22). It is a new mechanic beside the corridor secret door, not
    a replacement (owner: "Keep both").
19. **Detection** (owner: "walking nearby holding alt will reveal the highlight"): undetected until
    an in-play delver's body centre is within 2 cells (160 px) of any of its cells' centres, then
    detected for the run (the `DetectionSystem` radius secret doors and traps use, not a hidden
    cache's class sensing). **Nothing of it is on the wire before detection** (charter default:
    the secret door's rule, no wallhack): the barrier is not sent, the chamber's region is not on
    the floor map, nothing standing in the chamber is sent (§C R21, R22).
20. **Opening it** (owner: "maybe just 5 seconds for now"): an interact on a detected, shut mystery
    wall, in reach, starts a **timed interact** of `MysteryWallDuration` = **5 s** on the FS-MQYEX
    rules: moving, a hit, attacking, leaving reach, going out of play or a floor change cancels it
    (charter default: the extraction-game standard, one delver works it while the others guard).
    Its target kind is `shift` (a new `TimedTargetKind`, `internal/components/timed_open.go`). One
    timed interact a player; the first to complete opens the wall for everyone, and every other
    delver's on it ends that tick (FS-MQYEX §Requirements 16-17). An interact on an open mystery
    wall is refused quietly with reason `door_open`, as on an open secret door. Far Hand never works
    it (it works no barrier, `farHandWorks`).
21. **Everything in a chamber is concealed by its wall** until it opens (`ConcealedComponent`, as
    `conceal` does for a hidden room): the escape door, the switch, the merchant, a reward chest.
    An interact on a concealed thing is refused as not found.
22. **The floor map while shut.** Until the wall opens, the floor map's regions leave out the
    chamber's region, its wall row included, so the wall row reads as rock to the client's fog,
    walls and minimap; and the shell walls the floor map sends are the floor's with the chamber
    left rock (R15), so no wall rect outlines it and none is missing at the wall row. Collision on
    the server is the carved shell plus the shut barrier, so no body can enter.
23. **On completion** the wall opens for everyone, for the floor's life (charter default): the
    barrier opens (bodies and monster paths pass, the floor grid gains the chamber's cells,
    ADR-0062), what it concealed is sent from that tick, and every member is sent the floor map
    again, now with the chamber's region and the carved shell (`publishFloorMap` and
    `sendFloorMap`, as `openSecretDoor` does, FS-5FZ4J R37). The client raises the lore line
    "You have shifted the balance of magick in the air." on the opening (§F R35; owner wording,
    close to it).
24. **The chamber stays clear and empty of the floor's rolls.** The host room's floor cells before
    the wall row are kept clear as a doorway is (`newDungeonFloor` marks them, as it marks a
    shortcut's mouths), so no fixture, container, seal piece, challenge piece, hidden cache, wall
    clue, trap or monster is placed on them and the wall is never blocked. No monster, trap,
    container, dressing or hidden cache is placed in a chamber: its region is excluded from every
    placement, as a shortcut's passage is from the corridor monsters
    (`internal/game/dungeon_population.go`). Monsters may path into it once open.
25. **What leaves it alone** (charter default: smaller v1): the class book pages and the
    Cutthroats' tip that reveal secret doors never reveal a mystery wall (they select secret doors
    by kind, `isSecretDoor`); wall clues (FS-0CQS4 §D) never point at one (promotion default: a
    clue would be the giveaway the owner ruled out); the minimap marks a detected shut one as it
    marks a secret door (§F R34).

### §D. The escape door and switch in their chambers (game-service)

26. **The switch's floor holds one owed chamber, holding the switch; the door's floor holds one,
    holding the escape door** (owner: "Both hidden, split floors"). No other floor holds either,
    and no floor holds both.
27. **Where each stands in its chamber** (promotion default: a fixed spot, so the art fits the
    shape, owner): the escape door on the middle cell of the chamber's back row, against the back
    wall, its look set into that wall (§G); the switch on the same cell. Both are laid with the
    floor's other fixtures, before the containers (`layDungeon`, `internal/game/dungeon_floor.go`),
    and held in the occupied areas.
28. **The escape door works as today once reached**: locked, an interact is refused with reason
    `door_locked` (its lore line, FS-310T5); unlocked, it opens and the delver escapes. Escaping
    still follows the run-end rule (FS-F6F88 R24).
29. **Room contents** no longer have switch or escape-door role rooms (`isRoleRoom`,
    `internal/game/room_contents.go`): the rooms that held them are ordinary and roll. A chamber
    is not a room (R9), so it takes no roll and claims none.

### §E. Reward chambers (game-service)

30. **A reward chamber** (owner: a "double dip") is a mystery chamber holding one of two things
    (owner): the wandering merchant (FS-9JV5K's NPC and stock, met behind a wall, the tome offer
    included) or a better chest (FS-5FZ4J R39, `layBetterChest`), on the chamber's back-row middle
    cell (R27; the merchant by the respite's fixture search over the chamber when that cell does
    not fit him).
31. **The roll** (charter default; reference: merchant 33%, challenge 60%, shortcut 40%): floors 2
    to the top minus 1 roll `RewardChamberFloorChance` = **25%**; half the time the merchant, half
    the better chest (`RewardChamberMerchantShare` = 0.5). When the floor's own merchant roll
    drew the merchant (`floorDraw.merchant`), the chamber holds the chest (charter default). Floor
    1 and the top floor roll none.
32. **Additive** (owner, explicit): the roll is drawn on a source of its own, seeded from the
    floor's generation seed and depth, apart from the session's spawn source and the room
    contents' stream. With the roll on or off, the floor's planned set is identical: its seals,
    its respites, the encounter, the challenge kind and rooms, and every room's contents.
    Placements laid after the chamber may shift: a merchant reward draws the session's spawn
    source while it is laid (the tome offer), and the chamber's front cells are kept clear (§C
    R24), so the containers, traps, hidden caches, wall clues and monsters laid after it may stand
    elsewhere. It sits inside a room that already rolled its content and takes no room's roll and
    no encounter, challenge or merchant slot, so a floor's expected finds go *up* by its chance;
    every other room's roll on the floor stays as it was (the challenge rooms' draw-and-drop
    pattern, FS-9TR4A §A R2-R3). A floor may hold both its owed chamber and a reward chamber, in
    different rooms (R12). (amended 2026-12-06, coordinator ruling under the charter: asking
    before generation moved ~5% of floors' planned pieces)

### §F. Client: mystery walls found, outlined and opened (game-client)

33. **The wire** (promotion default: the notes left it open; new values in existing fields, no new
    field, no proto):
    | Where | What | Notes |
    |---|---|---|
    | `barriers[]` | a detected mystery wall: `kind: "mystery_wall"`, its `entity_id`, its wall row's `cells`, `open` | sent once detected, as a secret door; never before |
    | `current_player.timed_open.target_kind` | `"shift"` while a delver works a mystery wall | `duration` 5 |
    | `floor_map` | unchanged shape; the chamber's region (kind `corridor`) arrives in the re-sent map when its wall opens | §C R22-R23 |
    | `escape_doors[]`, `switches[]` | unchanged | sent once their chamber opens; `locked` as the plan has it |
    `BarrierKind` gains `mystery_wall`; `TimedTargetKind` gains `shift`.
34. **Found and outlined.** A detected, shut mystery wall is a reveal target (the reveal key lists
    every detected shut barrier that is not a pit or a portcullis, `revealTargets.ts`, so it needs
    no new rule) and Left Alt outlines its cells like a chest or a switch (owner). The minimap
    marks it in the secret-door family while it is shut (`minimapMarks.ts`), named "Shifting
    wall" on hover (tune freely). An opened one has no mark: its chamber is on the map.
35. **Opened.** The interact on it sends the usual interact; while the player works it, the timed
    interact's own progress bar shows, as a chest's timed open and a search show theirs (charter
    default: the owner asked for a clear bar, "we need this clear too like a bar"; the timed
    interact's progress bar is the existing one, and a timed open is not a countdown, FS-B3NDZ).
    On the wall's `open` turning true the client raises the lore line "You have shifted the
    balance of magick in the air." (`lore` tone; one line however many members worked it).
36. **The switch's line** becomes the run-wide line of §A R7 ("Far off, stone grinds on stone. A
    way out has woken.", `hope` tone), raised on the switch's `is_activated` flip as today
    (`loreCopy.ts` `switch_thrown`). The escape door's locked refusal keeps its line.
37. **The mystery wall's look** (charter default): a section of the floor's wall in its wall theme,
    with a hairline seam once detected (nothing before: an undetected wall is rock and drawn as
    rock); while the player works it, dust sifting and cracks spreading across it (amended: a
    teammate's timed interact is not on the wire, FS-MQYEX R19, so another member working the wall
    shows only its seam on this screen; showing it would need a server change); on opening, the
    section sinks into the floor (a short animation), then the chamber shows with the re-sent
    floor map. Under reduced motion: no dust and no sink, the section is simply gone. The look is
    its own module behind the renderer: a working look drawn in code first, swappable without
    touching the logic, never a gate (§G R40). A dev gallery card shows it shut, detected, worked
    and opening.

### §G. Client: the escape door's looks (game-client)

38. **The escape door** (owner: "fit the theme... not a floating door... look like it's in the
    environment... two variants, locked and unlocked"; charter default for the look): an arched
    barrow doorway set into the escape chamber's back wall, made for the chamber's fixed shape
    (§B R10). **Locked**: a stone slab in the arch, dim runes, an iron bar across. **Unlocked**:
    the slab sunk, the runes lit, cold light spilling out of the arch onto the chamber's floor.
    The `open` look (a delver going through) stays.
39. **The unlock animation** (charter default, coordinator ruling 2026-12-05: the unlock never
    happens on screen, since the switch and the door are on different floors and the party moves
    together): a short opening animation (bar drops, slab sinks, runes light) plays **the first
    time a delver sees the escape door already unlocked**: on the frame the door first comes into
    the client's view in the unlocked state, once per client per run. It also plays when the state
    changes from locked to unlocked while the door is drawn (only possible in the room trial). A
    door first seen locked plays nothing until it is next seen unlocked; after the animation has
    played once, the unlocked look shows still.
40. **Baked and built in code** (ADR-0020, ADR-0021): the door's frames are baked from a model
    authored in code (`tools/bake`) as its own sheet, `escape_door_arch`, one set of states per
    wall facing, set into the chamber's back wall (a door facing north or west stands in a
    cut-away south or east front wall, and is drawn over that low wall as part of it). The free-standing `escape_door_x` sheet
    stays for a door with no back wall (a floor of buildings, R8), and the way out's tinted open
    frame (`wayOut.ts`) keeps reading it (amended: the arch sits beside the free-standing door
    rather than replacing it). A working look lands first; the final look is picked with `/variants` in parallel. Art
    never blocks the chain: the logic issues ship against the working look.

### §H. What changes in FS-F6F88 and FS-5FZ4J

41. **FS-F6F88**: R23 "Escape works on every floor" and its story 12 become: escape works on the
    run's one door floor, once the switch on a lower floor is pulled (§A). Its acceptance criteria
    "always 1 locked escape door and 1 switch" and "the escape door and switch work on every floor"
    are superseded by §A R1, R8 and §D R26. Clearing the floor's escape door and switch ids on a
    floor change is moot: the ids go (§A R5).
42. **FS-5FZ4J**: R6 becomes "floor 1 never holds the escape door; it may hold the switch". R7 (the
    escape door far from the stairs, the switch among the far rooms) retires: the door and switch
    stand in owed chambers drawn uniformly (§B R12); its owner rule "a seal never blocks the escape
    door or the switch" holds, since neither stands in the stairs room or a hidden room and a
    chamber never blocks its room (§B R11, §C R24). R8's proof gains the chambers (§B R16).

## User Stories

1. As a delver, I want the escape door hidden somewhere in the run, so that escaping is a find I earn rather than a walk to an outlined door.
2. As a delver, I want the switch and the door on different floors, so that escaping asks me to explore more than one floor.
3. As a delver, I want the switch always below the door, so that one climb can always solve the escape.
4. As a delver, I want the door never on floor 1, so that a run can't be ended at once at the start.
5. As a delver, I want a lore line across the barrow when the switch is pulled, so that I know a way out has woken even though the door is elsewhere.
6. As a delver, I want the door already unlocked when I reach its floor after pulling the switch, so that the pull carries across floors.
7. As a delver who climbed past an unfound switch, I want to be able to go back down, find it and return to an unlocked door (once kept floors land), so that a missed switch is not a dead end.
8. As a delver, I want to notice a strange wall section only when I walk close to it, so that searching rooms pays off.
9. As a delver, I want Left Alt to outline a detected mystery wall like a chest or a switch, so that I can tell what I found.
10. As a delver, I want opening a mystery wall to take 5 seconds and show a bar, so that the opening reads clearly and costs some risk.
11. As a delver, I want moving or being hit to cancel the opening, so that my party has to guard me while I work it.
12. As a party, I want one completed opening to open the wall for everyone, so that we don't each open it.
13. As a delver, I want the wall to sink and the chamber to appear on my map, so that the find feels physical.
14. As a delver, I want a lore line when a wall opens, so that the moment lands in the barrow's voice.
15. As a delver, I want mystery walls in rooms of any kind, so that no room kind gives the wall away.
16. As a delver, I want some floors to hide a merchant or a better chest behind a wall, so that searching walls pays even when the escape is elsewhere.
17. As a delver, I want a reward chamber to be extra to what the floor already holds, so that finding one is a bonus, not a trade.
18. As a delver, I want the merchant behind a wall to sell what the wandering merchant sells, so that meeting him there is the same good luck.
19. As a delver, I want a chest rather than a second merchant when the floor already has one, so that a find is never a duplicate.
20. As a delver, I want the escape door to look like a barrow doorway built into the rock, so that it belongs in the world.
21. As a delver, I want the locked and unlocked door to look different, so that I can tell at a glance whether the switch is pulled.
22. As a player of any class, I want a mystery wall to open for one delver alone, so that a solo run can still escape (ADR-0092's spirit).
23. As the owner, I want nothing of a mystery wall or its chamber on the wire before detection, so that the wire is no map of hidden things.
24. As the owner, I want the generator to prove every chamber fits and blocks nothing, so that no floor is ever broken by one.
25. As the owner, I want a fallback floor of buildings to place the door or switch it owes in the open, so that a failed generation never strands a party.
26. As the owner, I want the chamber shape fixed, so that the door's art can be made once for it.
27. As the owner, I want the chances and the opening time as named tunables, so that a playtest can retune them.
28. As the owner, I want the art in its own issues behind the renderer, so that the look never blocks the logic.
29. As a developer, I want chambers carved on a stream of their own, so that the rest of a seeded layout stays reproducible.
30. As a developer, I want the switch to write a run-level plan rather than a per-floor door id, so that the unlock survives floor changes.

## Acceptance Criteria

### game-service (Go tests next to the code)

- [x] A run's escape plan names one door floor in 2..top and one switch floor in 1..door-1, drawn once at `InitialSystems`; over many seeds every pair in range appears and none outside it (min height 3 included).
- [x] The endgame test run's plan draws from its first floor up; a run whose first floor is its top has no plan, and no floor lays a door or switch.
- [x] Only the door's floor lays an escape door, only the switch's floor a switch, each in that floor's owed chamber, on the chamber's back-row middle cell; no floor lays both.
- [x] Pulling the switch marks the plan pulled and is refused once pulled; a door floor built after the pull lays its door unlocked; one built before (a kept floor re-entered, once FS-2A6D8 lands) is unlocked on arrival before the first state is sent.
- [x] A floor of buildings lays the door only on the door's floor (locked by the plan) and the switch only on the switch's floor, and no mystery wall; on any other floor neither.
- [x] `GenerateDungeon` asked for an owed chamber returns exactly one meeting R9-R14 or fails the attempt; asked for a reward chamber returns one meeting them or none; asked for none returns the same layout as before this change for the same seed (property test, 1 000 seeds).
- [x] No chamber's host is the start room, the stairs room or a hidden room; no room hosts two; the stairs and hidden rooms remain dead ends behind their barriers (property test).
- [x] Asking for a chamber leaves the attempt's rooms, edges, regions before the chamber, doorways, distances, barred rooms and roles unchanged (asserted on seeds where both pass).
- [x] `Roles` has no escape door or switch; the start and stairs are the only fixed roles; room contents treat the former switch and door rooms as ordinary.
- [x] A mystery wall is not serialized, its chamber's region is not on the floor map, and nothing in the chamber is sent, until a delver's body centre is within 160 px of a wall cell's centre; from that tick it is sent to every member, for the floor's life.
- [x] The floor map's shell walls while a wall is shut equal the floor's walls with the chamber left rock; after it opens, the carved shell and the chamber's region.
- [x] An interact on a detected shut mystery wall in reach starts a 5 s `shift` timed interact; moving, a hit, attacking, leaving reach, going out of play and a floor change each cancel it; the first to complete opens it once, every other delver's on it ends that tick.
- [x] On completion the barrier opens, bodies and monster paths pass, concealed things are sent, and every member receives the floor map again with the chamber.
- [x] An interact on an open mystery wall is refused quietly with `door_open`; on a concealed thing in a shut chamber, not found; Far Hand cannot target the wall.
- [x] The host room's floor cells before the wall row hold no fixture, container, seal piece, challenge piece, hidden cache, wall clue, trap or monster; a chamber holds no rolled monster, trap, container or hidden cache.
- [x] Book pages and the Cutthroats' tip that reveal secret doors never reveal a mystery wall; wall clues never point at one.
- [x] Floors 2..top-1 roll a reward chamber at 25% on its own stream: over many seeds the observed rate is within tolerance, floor 1 and the top never roll one, and a floor's planned set (its seals, respites, encounter, challenge kind and rooms, every room's contents, and its merchant draw) is identical with and without it; placements laid after the chamber may stand elsewhere (R32).
- [x] A floor that rolls a reward chamber keeps it only when the generator, run again on the same seed with `RewardChamber`, returns the same attempt with the chamber added, no planned piece holds its front cells, and the pit-ringed dais is not in its host room; otherwise the floor has none, logged at debug, and is the floor as planned (R13).
- [x] A reward chamber holds the merchant or a better chest at 50/50, the chest whenever the floor drew its own merchant; the merchant behind the wall offers FS-9JV5K's stock.

### game-client (vitest)

- [x] `BarrierKind` knows `mystery_wall` and `TimedTargetKind` knows `shift`; an unknown kind still parses.
- [x] A detected shut mystery wall is a reveal target with its cells; an open one is not.
- [x] The minimap marks a detected shut mystery wall in the secret-door family, named on hover; none once open.
- [x] A `shift` timed interact shows the timed interact's progress bar for its duration, as a search does.
- [x] A mystery wall's `open` turning true raises its lore line once; the switch's flip raises the run-wide line.
- [x] The mystery wall look swaps without touching the reveal, the marks or the bar; under reduced motion it plays no dust and no sink.
- [x] The escape door shows its locked and unlocked looks from `locked`, and the open look when it opens; the way out still reads the open frame.
- [x] The unlock animation plays on the first frame the door comes into view unlocked, once per client per run, and when `locked` turns false while it is drawn; never for a door seen locked.

### Look (judged on the gallery cards and a screenshot, not tests)

- [x] The mystery wall reads as part of the room's wall until detected, then shows a seam; it sinks on opening.
- [x] The escape door reads as an arched doorway built into the chamber's back wall, not a floating door, locked and unlocked distinct at a glance.

## Edge States

- **The switch's wall is never found:** the door stays locked. The party can take the top boss's way out (FS-R82P4), die by choice (FS-9K8EZ), or, once FS-2A6D8 ships, go back down and look again.
- **The door's floor is reached first** (only possible once stairs down land): its door is locked; it stays locked until the pull, and is unlocked when the party next arrives (§A R6).
- **Working a wall while monsters arrive:** a hit cancels the timed interact; another delver may start their own. Nothing is sent for a cancel; the next state shows no timed open.
- **Two delvers work the same wall:** each holds their own timed interact; the first to complete opens it, the other's ends the same tick.
- **The worker dies, escapes or goes out of play mid-work:** the timed interact cancels; the wall stays shut and detected.
- **A floor change while working:** cancels it (the floor-change rule). On a kept floor (FS-2A6D8) the wall's detected and open state is kept with the floor; a shut wall's progress is not.
- **A chamber in a seal-piece room, a challenge room or the encounter's room:** the chamber lies outside the room's rect and the floor cells before its wall are kept clear, so the room's pieces, doorways and paths are untouched; the generator proves it.
- **A layout where no room can take the owed chamber:** the attempt fails and is retried; both seeds failing falls back to a floor of buildings that places the door or switch in the open.
- **A reward chamber the floor cannot take** (no room can host it, the layout comes back on another attempt, or the planned floor holds a piece on its front cells or the dais in its host room): it is dropped, logged at debug; the floor is built as planned, its rolls unchanged, and the roll is not retried (R13).
- **A reward chamber on a floor whose merchant roll drew the merchant but could not place him:** the chamber still holds the chest (the rule reads the draw, not the placement).
- **Monsters and an open chamber:** monsters may path into it (ADR-0062 grid gains its cells); none spawn there.
- **A delver standing in the chamber when the floor is left:** the party moves together; nothing special.
- **The top floor holds the door:** both the boss's way out and the escape door may stand; either ends a delver's run as today.
- **Disconnected and reconnecting:** the reconnect is sent the floor map as it stands (with any opened chamber) and the state as it is; a detected wall is sent again.
- **Unauthorized interact:** an interact naming an undetected wall's id or a concealed thing's is refused as not found; the client never had the id.
- **Height 3:** door on 2 or 3, switch on 1 or 2 below it.
- **A run that falls back on the door's floor:** the door stands in the open, locked by the plan; the switch's floor is unaffected.

## Out of Scope

- Kept floors and stairs down (FS-2A6D8); this FS only states the arrival rule it needs (§A R6).
- The room trial's chambers and its door (FS-JKGJF `## Change: Every variant in the trial`).
- The altar of transferring light (FS-544VP).
- Class book pages, the Cutthroats' tip and wall clues revealing mystery walls (v1: none do).
- Mystery walls in corridors, in the start room, the stairs room or a hidden room.
- Any change to the corridor secret door, hidden rooms or secret shortcuts.
- A minimap mark or any hint naming the door's or the switch's floor.
- A non-cancellable grind (rejected for the timed interact).
- More than one escape door or switch a run; a key or second mechanism for the door.
- Final art: the working looks ship first; the final looks are picked with `/variants` alongside.
- Any proto, gateway, HTTP contract or generated-code change.
