# FS-0CQS4: Hidden finds and the reveal key

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Delve layout" (hidden caches · wall clues · secret shortcuts between rooms); `game-client/SPECIFICATION.md` "### Escape run" (hold to outline interactables · hidden caches, wall clues and shortcuts) → this FS · Related: [FS-5FZ4J](5FZ4J-sealed-floors.md) (secret doors, detection, the 2 s search, lore pieces), [FS-X2CMM](X2CMM-class-books.md) (Witchlight, Tracker's Eye, the hound's bay, Far Hand), [FS-9TR4A](9TR4A-challenge-rooms.md) (the locked reliquary's key a wall clue points at), [FS-KX24C](KX24C-scarce-plunder.md) (the plunder roll a hidden cache rolls), [FS-T60CR](T60CR-run-currencies.md) (how its gold and gems are carried), [FS-R82P4](R82P4-top-boss-way-out.md) (the way out the reveal key outlines), [FS-SRA9J](SRA9J-fog-of-war-and-minimap.md) (regions, fog, the minimap) · Related ADRs: [ADR-0035](../adr/0035-a-party-is-the-universal-instance-roster-ephemeral-and-locked-inside.md), [ADR-0060](../adr/0060-the-floor-map-is-sent-once-and-snapshots-are-cut-per-recipient.md), [ADR-0063](../adr/0063-fog-of-war-is-client-presentation-shared-by-the-party.md), [ADR-0092](../adr/0092-a-floors-way-up-never-needs-a-class-a-book-page-or-a-second-delver.md) · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Hidden cache", "Sensing", "Wall clue", "Secret shortcut"; [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) "Reveal key"

> Promoted `--from-thread` on 2026-11-29 from the 2026-11-29 scope-it session's raw notes and the
> approved slow-crawl-rewards charter. **(owner)** marks Kranti's words or approval in the notes;
> **(charter default)** a default approved under that charter, with its reason; **(promotion
> default)** what neither settled and this promotion picked, as the smaller v1. Numbers are
> starting values (`Tunes FS-0CQS4`). Code citations are against the working tree at `39f8cc9f`.
> Words: always **hidden cache** (a bare "cache" is the party cache) and **secret shortcut** (a bare
> "shortcut" keeps its ADR-0092 sense), per `game-service/CONTEXT.md`.

## Summary

Four small finds make a slow crawl pay. **Hidden caches** are loose stones in a room's wall
holding a little gold, sometimes a potion, rarely a diamond; nobody sees one until a delver comes
near it, and **archers and mercenaries sense them from much farther** **(owner)**. **Wall clues**
are scratched marks that point the way to something hidden on the floor. **Secret shortcuts** are
cracked walls between two rooms far apart by corridor, found and searched like a secret door. And
for everyone, **holding Left Alt outlines every interactable in view** that the client already
has, Baldur's Gate style **(owner)**: it shows nothing the server has not sent.

## Bounds

Agents build both lanes under this FS (the charter puts server work in). Issues under this FS may
**not**:

- touch `internal/matchmaker`, `internal/match_queue` or their wiring;
- start backend services;
- add a migration, change any schema, or change the HTTP contract: everything rides the WebSocket
  game state, the floor map and the interact reply (no `openapi.yaml` or generated client change);
- send a hidden cache, a secret shortcut or anything they conceal before the party detects it;
- add baked art, a sheet or a contact sheet, or run `/variants`: every look reuses an existing
  sprite (tint, scale, glow) in its own look module behind the renderer (charter Bounds: light
  visuals);
- edit `SPECIFICATION.md` files or `CONTEXT.md` (both read true since lock).

## Requirements

### §A. Hidden caches: where they stand (game-service)

1. **Count.** Each dungeon floor lays hidden caches: uniform **1–2 on floor 1, 1–3 on every floor
   above** (`HiddenCachesFloor1`, `HiddenCachesDeeper`). **(charter default: "caches 1–2 floor 1,
   1–3 deeper", so the first floor teaches the find and later floors pay a little more.)** A
   floor of buildings (`layBuildings`), a field, the hub, the dev test room and the dev room trial
   lay none, except that the dev room trial lays one hidden cache of its own (FS-JKGJF R13)
   **(promotion default: the find is about a dungeon room's walls; stage-6 reconcile, 2026-11-30:
   FS-JKGJF R13 now has the trial lay a hidden cache and a wall clue)**.
2. **Where.** Each hidden cache stands on a room floor cell 4-adjacent to a wall (a rock cell),
   off the room's doorways, clear of what is already placed (the occupied-area check
   `placeFixture` uses), at the cell's centre: a "loose stone in the wall" **(owner)**. Never in
   the start room, a hidden room, the stairs room, a challenge room (FS-9TR4A) or a challenge's
   claimed helper room (the locked reliquary's key room; the vault's winch room is ordinary and
   may hold one), and at most one per room **(promotion default: a find you spawn beside, or one
   behind a seal or a challenge, is not a find; one per room spreads them)**. **A hidden cache is
   a find in the wall, not a room's contents (owner, 2026-11-29):** FS-KE075's room-contents rules
   (§Change: Room variety R77, R78, R81) count a room's rolled containers only, so a hidden cache
   does not count against them and may stand in a quiet, role-free or ordinary room. A floor with
   fewer fitting rooms than its count lays fewer, logged at debug.
3. **Laid late.** Hidden caches are laid after the traps, last of the ground but the wall clues
   (§C R22), so every earlier floor-build draw keeps its seeded value **(promotion default)**.
4. **It is a container** (a coffer opened like a sack, not a room's rolled contents, R2) of a new kind, `hidden_cache` (`ContainerKindHiddenCache`), with a
   `DetectableComponent` at its spot marked **sensed** (R6). It does not collide **(promotion
   default: it is in the wall; a body never stands on it)**.

### §B. Hidden caches: detection, sensing and reveals (game-service)

5. **Never sent until detected,** as a trap is (FS-5FZ4J §D R30): the serializer's `unseen`
   already keeps an undetected `Detectable` off the wire. **Detection is per party:** one delver's
   detection is every member's, for the floor's life, as for traps and secret doors (the run is
   one party, ADR-0035).
6. **Sensing.** A hidden cache is detected from the tick an in-play delver's body centre comes
   within **5 cells** of its spot if the delver's class is **archer** or **mercenary**
   (`HiddenCacheSenseCells`), and within **1 cell** for every other class
   (`HiddenCacheNoticeCells`). **(owner, charter default: "sensing 5 cells (archer, mercenary)";
   a passive class trait, not a page: the mercenary has no detect page.)** Sensing reaches hidden
   caches only: a trap or a secret door keeps its 2-cell `DetectionRadius` for every class. A
   hired ally, a captive and the hound never detect (`BodyKind.Detects`).
7. **Witchlight and Tracker's Eye reveal hidden caches** in their reach (3 cells of a burning
   witchlight, 10 of the archer), as they reveal traps and secret doors (FS-X2CMM §J R49): the
   hidden cache is detected and marked revealed. **(charter default: "Witchlight + Tracker's Eye
   reveal caches": they reveal hidden things.)** The container wire entry carries no `revealed`
   field **(promotion default: the client draws a sensed and a revealed hidden cache alike)**.
8. **The hound bays at hidden caches:** a hidden cache not yet opened, detected or not, joins
   `bayCalls` (`book_reveal.go`) beside the shut secret door and the waiting ambush, within the
   same 6 cells. **(charter default: "hound bays at them".)** A bay reveals nothing, as today.
9. **The Cutthroats' tip still names a secret door only** (`revealNearestSecretDoor`); it never
   names a hidden cache or a secret shortcut **(promotion default: the tip reveals "the hidden
   room", FS-4EC7Z §D R14)**.
10. **An undetected hidden cache is no target.** An interact or a Far Hand cast naming one is
    refused as not found (`ErrEntityNotFound`), as an undetected secret door is. **(stage-6 reconcile, 2026-11-30: the check lives in
    `interactFrom` (`session.go`), which refuses any undetected Detectable (`ErrUndetected`), a
    Far Hand cast included; it is not in `reachBarrier`.)**

### §C. Hidden caches: opening and what they hold (game-service)

11. **Opened like a sack.** A living delver's interact in reach of a detected, shut hidden cache
    starts the run's timed open (`TimedOpenDuration`, 1.5 s, the FS-MQYEX rules: moving, a hit or
    an attack breaks it). Far Hand works a detected one as it works a sack (`farHandWorks` accepts
    a container) **(promotion default: no new rule; it is a coffer)**.
12. **Its plunder is FS-KX24C's roll on a hidden-cache row,** rolled once on its first open:
    | Row | Items | Potion | Gold chance · range | Diamond | Fulgurite |
    |---|---|---|---|---|---|
    | hidden cache | none | 15% | 100% · 10–25 | 2% | 0 |
    **(charter default: "gold always 10–25 floor-scaled, potion 15%, diamond 2%".)** The row lives
    in `loot_tuning.go` beside FS-KX24C's rows, rolled by FS-KX24C's draws (`currency_roll.go`, its
    potion bucket) in FS-KX24C §A R10's draw order: no item draw, the potion chance, the size on a
    hit, no gold-chance draw (chance 1), the gold amount, no fulgurite draw, the diamond chance.
    The gold takes the gold floor scale and the party bonus as every gold amount does (FS-KX24C
    §A R6, §C R14) **(promotion default: one gold rule for every source)**.
13. **Held as run currency, picked up with a click.** Its gold and gem go through FS-KX24C's one
    currency seam with the hidden cache as the source, and lie in it as for any coffer (FS-T60CR §B
    R8, owner 2026-11-30): a click takes each into the taker's pouch, the gold split among the
    living party on the floor, the gem to whoever takes it, with the `currency_plunder` notice
    (FS-T60CR §B R7–R11). This FS adds nothing to that path.
14. **The potion lies in it** as an item, taken as from a sack (`ContainerView`), bag space and all.
15. **A looted hollow stays.** Opened, it stays open for the floor's life, still sent, never rolled
    again (`HasBeenOpened`), empty or holding a potion nobody took. **(owner, edge cases.)**

### §D. Wall clues (game-service)

16. **What a clue points at.** A wall clue points at one real target on its floor: a **hidden
    room** (at its secret door's first cell), a **hidden cache**, or, on a floor holding a locked
    reliquary (FS-9TR4A), **the reliquary's key** (where FS-9TR4A lays it). Never pure lore.
    **(charter default: "wall clues always point at a real target", so reading one always pays.)**
17. **How many.** At most **2 a floor** (`WallCluesMax`), one per target: the floor's targets are
    shuffled and walked until `WallCluesMax` clues are laid, a target with no eligible room or spot
    (R18) skipped, except that a floor's reliquary key, when there is
    one, is always taken first. **(charter default: "max 2/floor"; promotion default: as many as
    the targets allow, since every floor has hidden caches to point at; the key always gets one,
    since FS-9TR4A's notes have a clue point the way to it; stage-6 reconcile, 2026-11-30: built as
    a walk of the shuffled targets until 2 are laid, so a target R18 cannot place is skipped and
    the next is tried.)** A floor with no target lays none.
18. **Where a clue stands.** On a free room floor cell 4-adjacent to a wall (§A R2's spot rule) in
    the eligible room nearest its target, straight line from the room's centre cell to the target;
    eligible is any room that is not a hidden room, not the stairs room, not a challenge room and
    not the room holding the target. A target with no eligible room gets no clue, logged at debug.
19. **It is a lore piece** of a new kind, `wall_clue` (`LoreWallClue`), riding `seal_pieces` beside
    the mural and the shrine (`lorePieceState`), always sent, never detected or concealed: anyone
    finds it by walking by **(owner: "found by everyone through the usual proximity")**. It wakes
    nothing and breaks nothing.
20. **Read on interact,** in reach, by a living delver: the reply is
    `{ "success": true, "reason": "wall_clue", "target": "hidden_room" | "hidden_cache" |
    "reliquary_key", "toward": { "x", "y" } }`, `toward` the unit vector in world axes from the
    clue to its target, rounded to two places. **(owner: "read on interact (lore-line style)";
    promotion default: a direction, never a distance or a position.)** It reads the same for the
    floor's life, after its target is found, opened or taken.
21. **No timed read, no cooldown** beyond the interact's own.
22. **Laid last** of the floor build, after the hidden caches and FS-9TR4A's challenge rooms and
    key, so every target stands when the clues are drawn.

### §E. Secret shortcuts (game-service, `internal/levelgen` and the floor build)

23. **Odds.** A dungeon floor holds a secret shortcut at **40%** (`SecretShortcutFloorChance`), at
    most one **(charter default: "secret shortcut on 40% of floors, one")**, drawn with the floor
    before its layout (`drawFloor`), as the last draw there. A floor of buildings has none.
24. **The passage.** The layout (`levelgen`) carves it when asked: a straight run of rock cells,
    one cell wide, 1 to `SecretShortcutMaxRockCells` (starting **3**) long, horizontal or vertical,
    between a floor cell of room A and a floor cell of room B, neither a doorway. It is its own
    corridor region and is reported on the layout (`DungeonLayout.Shortcut`: the two rooms, the
    passage cells, its region and segments), server-only as the hidden rooms are.
25. **Far apart by corridor.** The walk between the passage's two end cells over the floor's
    walkable cells, the passage left out, is at least `SecretShortcutMinWalkCells` (starting
    **24**) and at least 4 × the passage's length. Of every candidate the layout takes the one
    that saves the most walk (walk minus length), ties by the lower room indices: no draw
    **(promotion default: deterministic, so seeded layouts move only by R23's draw)**. A floor asked
    for one with no candidate has none, logged at debug.
26. **Never where it would skip something.** Neither room is a hidden room or the stairs room
    behind its gate, and neither is a challenge room: FS-9TR4A's challenge-room pick skips a secret
    shortcut's two rooms. **The way up never depends on it:** both rooms are already joined by the
    floor's corridors, so it only saves walking (ADR-0092 untouched). **(owner.)**
27. **A barrier of its own kind,** `secret_shortcut` (`BarrierSecretShortcut`), over every passage
    cell, laid shut and undetected, with a `DetectableComponent` whose spots are the passage's end
    cells: it blocks bodies and monster paths while shut, as a secret door does (FS-5FZ4J §F R36).
28. **Found and searched like a secret door** **(owner)**: detected within the 2-cell
    `DetectionRadius` of an end cell by any delver of any class, revealed by Witchlight and
    Tracker's Eye, never sent until detected; a living delver's interact in reach of a detected
    shut one starts the 2 s search (`SearchDuration`, `TimedTargetSearch`); the first to complete
    opens it for everyone for the floor's life. An open one's interact is refused quietly
    (`door_open`). Far Hand never works it (a barrier, as today). The hound does not bay at it
    **(promotion default: the bay list grows by the hidden cache only, the charter's line)**.
29. **Hidden from the floor map until open.** While shut, the floor map leaves the passage's
    region out (as a shut secret door's cells are cut, `shownRegions`), so it reads as rock on the
    client and is off the minimap. On the tick it opens, the floor map is published and sent to
    every member again, now with the passage, which then shows on the minimap like any corridor
    **(owner: "once open, a passage for everyone and on the minimap")**. Monsters path through it
    from then on.
30. **On the wire,** a detected secret shortcut rides `barriers` as a secret door does: `kind:
    "secret_shortcut"`, its cells, `open`, `revealed`.

### §F. The reveal key (game-client)

31. **Hold Left Alt** (`KeyboardEvent.code === "AltLeft"`) in a Spire run to outline every
    interactable in view; letting go removes the outlines. Not rebindable; Right Alt does nothing.
    **(charter default: "hold Left Alt, not rebindable": the one free key under the left hand.)**
    The run scene stops the browser's own Alt behaviour (the menu bar's focus) while it holds the
    keyboard. Fields and the hub have no reveal key **(promotion default: CONTEXT.md's "held down in
    a run")**.
32. **For everyone, client-only.** Every class has it **(owner: "everyone gets the
    convenience; the classes get the range")**. It sends nothing to the server and draws only what
    the latest game state already holds: it reveals nothing the server has not sent.
33. **What it outlines,** each while the state says it can still be worked: a shut container, and
    an open one still holding items (chests, sacks, drop piles, hidden caches); doors; the switch;
    the escape door; the stairs; the shut gate; levers and the bridge lever still up, unlit
    braziers, the stair key; lore pieces (the mural, a shrine, wall clues); a detected shut secret
    door or secret shortcut; the tome and the altar; the hallowed altar while it can be prayed at;
    the merchant; a living peaceful encounter NPC; a shut cage and its key; a draught; and **the
    way out** (FS-R82P4: it is an interactable) **(promotion default: what E can act on; a
    pressure plate, a stone block, a trap and the fountain take no E and are not outlined)**.
34. **In view** means on the camera and, on a floor whose map carries regions, standing in a
    region whose exploration state is **visible** (ADR-0063, ADR-0090). On a floor without regions
    (a floor of buildings), on the camera is enough. **(owner edge case: "only what is in view".)**
35. **The look:** a thin outline in the palette's interactable amber (`palette.interactable`, a
    token) round each outlined thing's drawn shape, or round its cells for a barrier. **(charter
    default: "outline = thin tint from palette tokens".)** The look lives in its own module so it
    swaps without touching the logic; the list of what is outlined is one pure function over the
    game state.
36. **It never changes play:** movement, attacks, casts, E and the pointer work the same while it
    is held. The outlines follow each new state (a chest opened mid-hold loses its outline if it
    empties).
37. **It clears** when the window loses focus or is hidden, when the menu opens, when chat takes
    the keyboard, and on a floor change or a scene stop; it shows again only on a fresh press.
38. **The controls panel** (H) lists it: "Hold Left Alt · Show what you can use".

### §G. The client's hidden finds (game-client)

39. **A hidden cache** draws once its `containers` entry arrives (`kind: "hidden_cache"`): the
    sack's sprite and frames (`closed`, `open`), tinted to the wall's stone (`palette.wall`) and
    scaled to about 0.7, standing, sorted and occluded as a sack is. Its open frame is the looted
    hollow. Its look lives in its own module. **(charter Bounds: reuse a sprite.)**
40. **E opens it** as a sack is opened: it joins the nearest-in-reach chest choice
    (`nearestReach`), the timed open's ring, and the container view on open. Far Hand's aim names
    it as a chest (`aimInteractables`).
41. **A secret shortcut** draws as a secret door does: its cracks over the wall pieces at its cells
    while detected and shut (`seal.ts`, `cracksLook`), and nothing once open (the floor map then
    carries the passage, so the walls and the fog redraw from it). **E searches it** in reach as a
    secret door is searched. The minimap shows it only once open, through the floor map.
42. **A wall clue** draws as a lore piece of its own kind: the mural's sprite, scaled to about 0.5
    and tinted pale (vellum), in its own look entry (`sealLooks.ts`). **E reads it** in reach, as a
    shrine is read.
43. **A wall clue's line** is a lore line (tone `lore`, the default) from the reply's `target` and `toward`,
    `toward` named as the nearest of eight screen directions through the run's projection
    ("north" is up on the screen): hidden room "Scratches on the stone point {dir}. Something lies
    behind the wall that way."; hidden cache "A crude mark points {dir}. A loose stone, perhaps.";
    reliquary key "A key is scratched into the stone, its teeth pointing {dir}." A `target` the
    client does not know reads the hidden room's line. **(promotion default: the copy; Kranti may
    retune it; stage-6 reconcile, 2026-11-30: the tone is `lore` as built, `clueLines.ts`, the
    other tones being `dread` and `hope`; `waiting` is not a tone.)**
44. **The pickup notice and the pouch** for a hidden cache's gold and gems are FS-T60CR's (the
    `currency_plunder` notice, the pouch counter); this FS adds none.

### §H. One lay call per kind (game-service)

45. **Each find kind stands through one session method that places one of it at a given place**,
    callable without a generated dungeon floor (`generateDungeonFloor`, `layDungeon`), so the dev
    room trial (FS-JKGJF), which builds its floor its own way, can call it directly. The floor build
    picks the places (§A R2, §D R18, §E R24-R25) and calls the same method; no kind has a second
    way to be made. **(coordinator note for FS-JKGJF, 2026-11-29.)**
    - **`layHiddenCache(at point) *ecs.Entity`**: stands one shut hidden cache at `at` (a world
      point), with its sensed `DetectableComponent` (R4, R6), rolled on its first open as §C says.
    - **`layWallClue(at point, target point, kind clueTarget) *ecs.Entity`**: stands one wall
      clue at `at` that points at `target`, its kind one of `hidden_room`, `hidden_cache`,
      `reliquary_key` (R19-R20).
    - **`laySecretShortcut(cells []components.Cell, cellSize float64) *ecs.Entity`**: stands one
      shut, undetected `secret_shortcut` barrier over the given passage cells, its detection spots
      at the two end cells' centres (R27-R28). Carving the passage, and keeping it off the floor map
      while shut (R29), are the floor builder's: a dungeon floor does both through its layout and
      `shownRegions`; a floor built another way (the trial's) makes its passage walkable and sends
      its own map.
    None of the three reads `dungeonFloor`, the layout or a floor-build draw; each takes its place
    as given and holds it in the occupied areas when it has a footprint.

## User Stories

1. As an archer, I want to sense hidden caches from several cells away, so that my class has a
   reason to sweep a room's walls.
2. As a mercenary, I want the same sense for loose stones, so that a sellsword's eye for coin shows
   in the barrow.
3. As a warrior or a mage, I want to find a hidden cache by walking right past it, so that a
   careful crawl pays me too.
4. As a party, we want a hidden cache one of us senses to show for all of us, so that the archer's
   find is the party's find.
5. As a delver, I want a hidden cache to hold a little gold every time, so that finding one always
   pays something.
6. As a delver, I want a hidden cache now and then to hold a potion, and rarely a diamond, so that
   some finds excite.
7. As a party, we want a hidden cache's gold split among the living on the floor, as any coffer's
   is, so that who opens it does not matter.
8. As a delver, I want an opened hidden cache to stay as a looted hollow, so that I know it is done.
9. As a delver with Witchlight or Tracker's Eye, I want my page to reveal hidden caches in its
   reach, so that the page that finds hidden things finds these too.
10. As an archer with my wolf out, I want it to bay at a hidden cache nearby, so that it hints
    where to look.
11. As a delver, I want a wall clue to point at something real, so that reading one is never a
    waste.
12. As a delver, I want a wall clue to tell me which way to look, not where exactly, so that I
    still have something to find.
13. As a delver without Pick the Lock, I want a wall clue to point the way to the reliquary's key,
    so that I have a way into the reliquary without the page.
14. As a delver, I want wall clues to be few, so that each one feels like a discovery.
15. As a delver, I want to find a cracked wall between two far rooms and search it open, so that I
    can cut a long walk short.
16. As a party, we want a searched-open secret shortcut to stay open for everyone and show on the
    minimap, so that we all use it.
17. As a solo delver of any class, I want the way up never to need a secret shortcut, so that
    missing one never strands me.
18. As a delver, I want a secret shortcut never to skip a seal, a challenge or a hidden room's
    door, so that those keep their cost.
19. As any delver, I want to hold Left Alt to outline everything I can use in view, so that I
    never miss a lever, a coffer or a pile in a dark room.
20. As a delver, I want the outline to show the way out after the top boss falls, so that I find
    the free escape at a glance.
21. As a delver, I want the reveal key to show only what my game already knows, so that it is a
    convenience, never a cheat that finds hidden things for me.
22. As a delver, I want the outline to cover only what is in view, so that it does not light up
    rooms the fog still hides.
23. As a delver, I want the reveal key to change nothing about how I move or fight while I hold it,
    so that I can hold it mid-fight.
24. As a delver who alt-tabs, I want the outlines to clear when the window loses focus, so that
    they never stick on.
25. As a delver, I want the controls panel to tell me about the reveal key, so that I learn it
    exists.
26. As a delver in a party, I want a teammate's detection of a hidden cache, a secret shortcut or a
    clue to reach me, so that we share what the floor shows.
27. As Kranti, I want undetected hidden caches and secret shortcuts never sent, so that a modified
    client cannot list them.
28. As Kranti, I want every number (counts, sense cells, odds, the passage limits, the row) to be a
    named tunable, so that a retune is values only.
29. As Kranti, I want each look in its own module behind the renderer, so that a new look later
    swaps in without touching the logic.

## Acceptance Criteria

### Server (`game-service`)

- [ ] Over seeded floors, floor 1 lays 1–2 hidden caches and floors 2+ 1–3, each on a
  wall-adjacent room cell off doorways, at most one per room, never in the start, a hidden, the
  stairs or a challenge room or a reliquary's key room; a floor of buildings lays none. A cache
  may stand in a quiet or role-free room and is not counted against FS-KE075's R77, R78 or R81
  (owner, 2026-11-29).
- [ ] An undetected hidden cache is in no recipient's `containers`; an interact or a Far Hand cast
  naming it is refused not found.
- [ ] An archer or a mercenary 5 cells from a hidden cache detects it; a warrior or a mage 2 cells
  from it does not, and 1 cell from it does; a trap's and a secret door's detection stays 2 cells
  for every class; a hired ally or the hound beside it detects nothing.
- [ ] Once one member detects it, every member's state carries it as `kind: "hidden_cache"`, for
  the floor's life.
- [ ] A witchlight within 3 cells, or Tracker's Eye within 10, detects a hidden cache.
- [ ] A standing hound within 6 cells of an unopened hidden cache bays toward it, detected or not;
  not once it is opened.
- [ ] The Cutthroats' tip never reveals a hidden cache or a secret shortcut.
- [ ] Interacting with a detected shut hidden cache in reach starts a 1.5 s timed open; moving
  cancels it; completing it opens it.
- [ ] A seeded first open rolls the hidden-cache row: no item, a potion at 15%, gold 10–25 × the
  gold floor scale (and the party bonus), a diamond at 2%, never fulgurite; the draw count is
  pinned; a second open rolls nothing.
- [ ] The opener's gold and gem reach the currency seam with the hidden cache as the source: a
  solo opener's `run_currency.gold` rises by the rolled gold; in a party of three in play, the
  split and the `currency_plunder` messages follow FS-T60CR.
- [ ] An opened hidden cache stays in the state, `is_open: true`.
- [ ] A floor lays at most 2 wall clues, each pointing at a real target on that floor; a floor
  with a reliquary always has one pointing at its key; a floor with no target has none.
- [ ] A wall clue stands wall-adjacent in the eligible room nearest its target, never in a hidden,
  stairs or challenge room or the target's own room, and rides `seal_pieces` as `kind:
  "wall_clue"`, sent with no detection.
- [ ] Reading a wall clue in reach replies `reason: "wall_clue"`, its `target` kind and a unit
  `toward` within 0.01 of the clue-to-target direction; out of reach is refused as any interact.
- [ ] Over the 1 000-seed layout test, a floor asked for a secret shortcut either has none or one
  whose passage is straight, one cell wide, 1–3 cells long, between two rooms neither hidden nor
  the stairs room, whose walk without it is at least 24 cells and 4 × its length; every layout
  still validates.
- [ ] About 40% of seeded dungeon floors are asked for a secret shortcut; floors of buildings never.
- [ ] A shut secret shortcut blocks bodies and monster paths; it is not on the wire until a delver
  comes within 2 cells of an end; then it rides `barriers` as `secret_shortcut`.
- [ ] A 2 s search on a detected one opens it for everyone; the floor map is sent again with the
  passage region; before that the floor map leaves it out; an open one's interact is refused
  `door_open`; Far Hand is refused.
- [ ] FS-9TR4A's challenge-room pick never chooses a secret shortcut's room.
- [ ] `layHiddenCache`, `layWallClue` and `laySecretShortcut` each stand one working find on a
  session with no `dungeonFloor` (a test world), detected, opened, read or searched as on a
  dungeon floor; the dungeon floor build makes each kind only through them.
- [ ] `make test` (and `lint`, `check`) green in `game-server/game-service`.

### Client (`game-client`)

- [ ] Holding Left Alt in a run outlines, in `palette.interactable`, every listed interactable on
  the camera in a visible region; letting go clears them; Right Alt does nothing.
- [ ] The pure list function returns each kind of §F R33 when it can be worked and leaves out
  plates, blocks, traps, the fountain, open empty containers, levers down, an open secret door.
- [ ] A state carrying `way_out` has the way out outlined under the key.
- [ ] Nothing in an explored-but-not-visible or unexplored region is outlined; on a floor of
  buildings everything on the camera is.
- [ ] Blur, the menu opening, chat focus and a floor change clear the outlines.
- [ ] The key sends no message to the server.
- [ ] The controls panel lists "Hold Left Alt · Show what you can use".
- [ ] A `hidden_cache` container draws the sack's frames tinted and scaled; E in reach starts its
  timed open; Far Hand's aim names it; an open one shows the open frame.
- [ ] A detected shut `secret_shortcut` barrier draws the secret door's cracks; E in reach sends
  the interact; once open no cracks draw.
- [ ] A `wall_clue` piece draws the mural's sprite scaled and tinted; E reads it; the reply's line
  names the screen direction for `toward` and the target's copy; an unknown target reads the hidden
  room's line.
- [ ] Each look (reveal outline, hidden cache, wall clue) is in its own module.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

## Edge States

- **Two delvers open the same hidden cache.** Both timed opens run; the first to finish completes
  it for both and is the taker (FS-MQYEX R16–R17); the split is FS-T60CR's.
- **The opener dies or is hit mid-open.** The timed open breaks; the hidden cache stays shut and
  detected.
- **The delver who sensed a hidden cache dies.** It stays detected for the party.
- **A hidden cache's potion and full bags.** The potion stays in the hollow, as in a sack, for
  anyone to take later; so does any gold or gem not yet taken.
- **A hidden cache sensed through a wall** from the next room. It is detected (detection is by
  distance, as today) and drawn; the reveal key outlines it only once its region is visible.
- **A hidden cache in a quiet room, or a floor whose room roll holds no spare container.** Allowed
  **(owner, 2026-11-29)**: a hidden cache is a find in the wall, not a room's contents, so FS-KE075
  R77, R78 and R81 do not count it; the room stays quiet and the floor's rolled containers keep
  their count.
- **A floor with no fitting room for a hidden cache.** Fewer are laid; the clues still point only at
  what stands.
- **A wall clue whose target is already found** (a hidden room open, a cache looted, the key lifted)
  reads the same; it is a scratch on the wall.
- **A wall clue pointing at a hidden room's secret door** the party has not detected: the clue tells
  only a direction; the door is still found and searched as ever.
- **A reliquary on a floor whose key lies in a hidden room** (if FS-9TR4A lays it there): the clue
  points at the key; its direction leads to the hidden room's wall.
- **No reliquary on the floor:** no clue targets a key, and the reply never says `reliquary_key`.
- **A secret shortcut opened while a monster stands at one end.** It paths through from the next
  repath, as through an opened secret door.
- **A secret shortcut found from one end only.** Either end's detection detects the whole passage;
  a search from either end opens it.
- **A reconnect** receives the floor map as it stands (the passage present only if open) and the
  detected finds on its next state.
- **The reveal key held during a floor change** clears; holding it into the new floor needs a fresh
  press.
- **The reveal key in a dark room under blackout or fog:** an interactable in a visible region is
  outlined even where the light is low; one in an unexplored region is not.
- **The reveal key while dead or escaped and spectating:** it works on what the scene draws,
  presentation only.
- **A client from before this FS:** reads an unknown `hidden_cache` kind as a chest
  (`placedKind`), an unknown barrier kind and an unknown lore kind as its fallback; old clients and
  new servers ship together, so this is a dev-only mismatch.
- **A server from before this FS:** sends no new kind; the reveal key still outlines today's
  interactables.

## Out of Scope

- What carrying, splitting, banking and the pickup notice do with a hidden cache's currency:
  FS-T60CR's. The plunder roll's machinery: FS-KX24C's.
- The locked reliquary, its key and where the key lies: FS-9TR4A's. This FS only points at it.
- A detect-hidden-things book page, or sensing anything but hidden caches.
- Hidden caches, clues or secret shortcuts on floors of buildings, in fields, in the hub, the dev
  test room or the dev room trial.
- A distance in a wall clue, a clue that marks its target on the minimap, pure-lore clues.
- More than one secret shortcut a floor; a secret shortcut into a hidden, stairs or challenge room.
- Rebinding the reveal key; a toggle mode; outlining traps, plates, blocks or the fountain; a
  per-kind outline colour; a label or tooltip under the key.
- Revealing anything the server has not sent; any server-side fog or visibility rule.
- New baked art, sheets, contact sheets, `/variants`.
- `SPECIFICATION.md`, `CONTEXT.md`, the HTTP contract, any schema or migration.
- `internal/matchmaker`, `internal/match_queue`.

## Change: The Spire's objects speak → FS-310T5
