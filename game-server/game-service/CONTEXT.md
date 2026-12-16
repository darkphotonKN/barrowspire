# CONTEXT — game-service

Ubiquitous language for the **game-service** bounded context. Populate with `/domain-model`.
One term per line: **Term** — one-line definition. Keep consistent with the code and
this member's `SPECIFICATION.md`.

## The `hub` collision — read this first

**`hub` names two unrelated things in this service, and both keep their name.** This is a known
ambiguity, deliberately tolerated, so it is written down rather than left to bite:

- **HUB** — *a place.* The shared, long-lived world players gather in between runs (**Hub**
  below).
- **message hub** — *a component.* The central WebSocket dispatcher (`messageHub.Run`,
  `internal/gameserver/hub.go`) that routes each connection's messages to the right world.

They have nothing to do with each other. A player is *in* the HUB; a message goes *through* the
message hub.

This collision is not theoretical — it derailed a round of FS-29KSH's scoping, where "do the HUB
and the tower share the same hub?" was asked about the world and answered about the dispatcher.
**When either could be meant, write the full term**: "the HUB world" or "the message hub", never
a bare "the hub". Renaming the dispatcher was considered and not taken.

## Terms

### Worlds

- **World** — one isolated ECS simulation: its own `EntityManager`, its own goroutines, its own
  fixed-timestep tick, no mutable state shared with any other world.
- **World type** — which kind of world: `hub` or `run`. Two types, one client. Gains `field`
  with FS-X2F2H (the client calls this **world kind**, mirroring `world_type` on the wire).
- **Hub** — the shared, long-lived world players occupy between runs. One per deployment,
  server-authoritative, capped. Never call it a lobby, a town, or a village in code.
  - **Town** — the owner's word for the hub, and the lore's (the Elder's tale: "the town needs
    heroes now"). Same world, not a part of it. Fine in conversation, specs and player-facing
    copy ("town buildings", "out of town to the Forest"); code keeps **hub** (`hubBuildings`,
    `HubScene`). A spec that says "town" means the hub world, never a separate place.
- **Run** — a short-lived world built for one match, resolved and torn down. The original
  escape-run game loop. Also called an **instance** where allocation is the subject (ADR-0004);
  prefer **run** for the world and **instance** only for the allocation unit.
  - Discussion in Chinese calls this 塔 ("the tower"). That is conversational shorthand only:
    it names no layer of the system, so it appears in neither code nor UI copy. **run** is the
    server's word and **delve** is the player's; 塔 is neither, and translating it into either
    one of them is a mistake.
- **Session** — the code-level struct owning a world and its loop (`internal/game`). One session
  per world, so a session is now either a hub session or a run session.
  - **`GameSession` in code means exactly this** — `GetGameSession`, `resolveGameSession`,
    `Player.CurrentGameSessionId`. The "Game" is inert: this service holds no other kind of
    session, and these names predate the hub. They cover **both** world types, so
    `GetGameSession` returning the hub is correct, not a bug, and there is no separate hub
    lookup to go looking for. Renaming was considered during FS-29KSH and declined: it touches
    30 sites across four packages to delete a neutral word, and the churn would land on top of
    the hub work in `git blame`.
- **Delve** — the *player-facing* word for entering a run, owned by
  [`game-client/docs/design-guideline.md`](../../game-client/docs/design-guideline.md). Server
  code says **run**; UI copy says **delve**. Do not mix them in one layer. "Delve" stays the
  Spire's own word: a field visit is not a delve.
- **Field world** (world type `field`, FS-X2F2H) — a long-lived world shared like the hub, with
  monsters and loot and **no queue**: anyone walks in through its gate. Not a run: it is not built
  for a match, never resolves, and is never torn down while its pod lives. Death in it costs
  nothing. Its gains settle when the player leaves, through the match-end outbox path as a
  `returned` result, but a field visit is still not a match; do not call it one.
  - **Gentle Meadows** — the easy field, east of the hub: open, hand-laid map, low-level animals.
  - **Forlorn Fen** (FS-T1V3G) — the harder field, west of the hub through its west gate
    (destination `fen`, field id `forlorn_fen`): a hand-laid drowned village of boardwalks, mud
    banks and black water, its ghosts and drowned zombies, the mire lurker as its elite, Mother
    Silt its field resident. It replaced the **Forlorn Forest** (the generated branching trail of
    FS-3QHQZ), which is gone; `forlorn_forest` survives only in old logs. `internal/levelgen` and
    the *Generated layouts* terms below are kept but no field is generated at boot any more.
  - **Dev test room** — a dev-only field for trying builds (FS-BDRTJ). Built only when
    `ENVIRONMENT` is development. Unlike every other field, its visits never settle.
- **Channel** — one pod's copy of a field world (ADR-0030). Every pod runs one channel of each
  field, created at boot; two players on different pods are in different channels of the same
  field. **Collides with the Redis pub/sub channel** (`matchstart:pod:<podID>`, the hub's state
  channel), and since FS-WJGFJ with the **chat channel**: when any could be meant, write "field
  channel", "Redis channel" or "chat channel", never a bare "channel".

### Moving between worlds

- **World switch** — moving a player from one world to another by removing their entity from the
  source world and creating it in the target. Internal to the process; the client neither
  reconnects nor re-authenticates ([ADR-0015](../../docs/adr/0015-hub-and-runs-share-one-process-and-one-connection.md)).
- **World identity** — the `(type, id)` pair a state broadcast carries so the client is *told*
  which world it is in rather than inferring it from the payload's shape.
- **Handoff** — moving a matched player from their pod to the **host pod** by reconnecting: the
  client opens a new socket to the host's pod address, then closes the old one (FS-K2HKP). Only
  across pods; a player already on the host pod gets a world switch instead. The two are never
  interchangeable: a world switch keeps the connection, a handoff replaces it. The destination
  may also be a hub world (*hub handoff*, under *Party* below).
  - **Handoff player** — a matched player on another pod, who will arrive by handoff
    (`ResolvedMatchedPlayers.HandoffPlayers`). Opposite of a **local player**.
  - **Local player** — a matched player already connected to the host pod, seated in the run at
    creation with a world switch (`ResolvedMatchedPlayers.LocalPlayers`).
  - **Arrival** — a handoff player's connection reaching the host, carrying `?session_id=`.
    Seated (`SeatArrival`) or refused with close code `4002`; never served half-seated.
- **Gate** (FS-0XMCP) — a fixed hub location a player walks into to go to a place, entry
  validated by proximity on the server. The **Spire gate** opens the queue panel (queue or solo
  start; the queue and handoff are unchanged); a **field gate** world-switches the player into
  that pod's channel of the field, never a handoff (ADR-0030). Each field has an entrance gate
  back to the matching hub gate. A gate is map data, not an NPC: it replaces the **Delve NPC** as
  the queue's entry point once FS-0XMCP ships.

### Hub population

- **Occupancy cap** — the maximum number of players the hub admits at once. Refusal at the
  door, not a queue. A member whose party's **leader** stands on that pod is admitted up to the
  **travel margin** past it (one full party, `HubTravelMargin`, shared by the whole hub, first
  come); coming home from a field passes it entirely.
- **Concurrency ceiling** — the whole-deployment player limit (50) that ADR-0015's single-process
  decision depends on. Distinct from the occupancy cap even when the numbers coincide: raising
  the ceiling reopens an ADR, raising the cap does not.

### NPCs

- **NPC** — a server-authoritative, non-player entity in the hub. Two kinds, below. Both are
  server-authoritative; only one of them moves.
- **Function NPC** — an NPC that *is* the entry point to a hub function, rather than
  decoration. **Stands at a fixed position** — its placement is map data, not something
  broadcast. Talking to one opens that function. The established pattern for reaching anything
  in the hub; expect more of them.
  - **Delve NPC** — opens the matchmaking queue.
  - **Confessor** — function `confessor`: talking to him offers the **reset** (FS-8RZ51 §Change: A
    reset at the Confessor). Placed and looked as the fixed resident he was (below).
  - **Storekeeper NPC** — the Quartermaster. Has a line and opens nothing since FS-HRH2J: gear
    and the bag open from the gear overlay anywhere, not from an NPC. The function id
    (`NPCFunctionStorekeeper`, `storekeeper`) keeps its name; whether he becomes the stash keeper
    is FS-VPD8Y's call. Stands inside **the Quartermaster's store** once FS-B0H2D ships; his
    function does not change with his place.
  - **Notice board** (FS-S7HGK) — function `notice_board`, NPC id `notice_board`: the board on two
    posts at the street corner south-west of the spawn, by the chapel lane, an NPC that is not a person. It
    never moves, never listens, never faces anyone; talking to it opens its card of **board
    quests**. Always "notice board" in full: a bare "board" collides with the stats
    **leaderboard** and the client's sound board, and "notice" alone is the client's screen line.
- **Ambient NPC** — a resident with no function attached, there to make the place feel
  inhabited. Server-authoritative and broadcast per tick, so every player sees one in the same
  position. Not decoration in the technical sense: it costs broadcast and server-side collision.
  Two kinds, told apart by whether the NPC carries a wander region (`NPCComponent.Wander`):
  - **Wandering resident** — keeps to a **quarter** (`WanderRegion`), walking between random
    points in it. The Cottar, the Herbwife, the Woodcutter, the Bellringer. What "resident" meant
    before FS-B0H2D, and what a bare "resident" still means.
    - **Conversation** (FS-29KSH § Change: A resident stops while a player talks to them) — one
      player's open dialogue card on one wandering resident, as the client reports it with
      `npc_conversation` (open, then closed). The world keeps one per player and ends it on its
      close, the player leaving, the player out of talk range plus the margin, or the cap. Not the
      **talk** a quest counts (`talk_to_npc`, `npc_talked`).
    - **Listening** — a wandering resident with at least one conversation open
      (`NPCComponent.Listening`): stands, their walk kept, turned to the latest talker
      (`npcs[].facing`). Not "paused", which is the stand on arrival in their walk.
  - **Fixed resident** (FS-B0H2D) — an NPC placed at one point and never moving: no quarter, no
    velocity. Map data like a function NPC's place. Every one but the Confessor has function `""`,
    opens nothing and gets no FS-MRZH7 marker; the Confessor has function `confessor`, offers the
    **reset** and carries the function marker (amber nameplate and sigil, and the town minimap's
    lozenge, FS-P0HSP §C.14). The innkeeper, the patrons and the smith; the
    worshippers in the chapel; the mourners in the graveyard, the only ones standing outdoors
    (FS-R4MYX). The Confessor stands among them, the one fixed resident with a function
    (FS-8RZ51 §Change: A reset at the Confessor). Not a new NPC kind on
    the wire: it is the ambient NPC with its wander region left off. Do not call one a "pinned
    NPC" or a "static NPC" in code; **fixed resident** is the term.
  - **Innkeeper** — the fixed resident behind the Inn's counter. Talkable, the longest talk in
    town (client-side lines); sells, rents and pours nothing.
  - **Patron** — a fixed resident standing at the great hall's long table, talkable with a short
    lore line. Never wanders, never leaves, never sits (no sitting pose). Three of them; not a
    crowd system.
  - **Smith** — the fixed resident at the smithy's forge. A lore line; no repairs, no trading.
  - **Confessor** (FS-R4MYX) — stands in front of the chapel's dais, at the head of its aisle
    facing the door, in his own look (`appearance` `confessor`, a bespoke sheet, not a
    `<palette>_<build>`). A function NPC since FS-8RZ51 §Change: A reset at the Confessor
    (function `confessor`, a marker, the **reset**); no longer ambient.
  - **Worshipper** — a fixed resident standing at a chapel pew, facing the altar. Four of them.
  - **Mourner** — a fixed resident standing at a grave in the graveyard, facing its stone. Three
    of them, outdoors: each kept more than talk range from every building wall, out of the lanes
    and clear of every function NPC, so an outdoor fixed resident is safe where it stands.

### Town buildings (FS-B0H2D)

- **Town building** — a walk-in building walled by the town's cut (`townBuilding`,
  `addHubBuilding`): one of the hub's buildings (`hubBuildings`), or a **hut** in a field's layout
  (`FieldLayout.Buildings`, FS-6J5F3 §C). A hut is a town building standing in a field world, in
  that world: its inside is an **interior**, never an **interior world**, and it holds no
  furnishing. Since FS-B0H2D every one is an
  **enterable town building**: walls with a **door gap** in its **door face**, and a room inside a
  player can walk into. Before it they were closed scenery (four walls, FS-29KSH); a closed
  building is no longer a thing the hub has. Server code says **building**; game-client says
  **house** for the same footprint (its `House`, `housesFrom`).
- **Door gap** — the opening cut in a town building's door face, a run door wide. Just a gap:
  **no door entity**, nothing to open, lock or sync. Unlike a run's house (`AddBuilding`), which
  hangs a door in its gap.
- **Door face** (FS-R4MYX, FS-R1SG7 §C R13) — the outer wall a town building's street door is
  cut in: **south** (the default; the store, the Inn, the smithy), **east** (the chapel), **north**
  or **west**. The hub's buildings use only south and east, the two that face the camera in the
  iso view. A field's huts may use any of the four, so a town's doors can face its middle (Ain
  Veshan's huts face its plaza); a door on a north or west face is cut in a wall the camera sees
  from behind. Not the Inn's `DoorOnEastFace`, which says where along its south wall the Inn's
  door stands (against its partition's east face, ADR-0073).
- **Interior** — the inside of an enterable town building, **in the same world**: same session,
  same tick, same broadcast, entered by walking through the door gap. Not a separate world, scene,
  instance or load step, and no world switch. The server keeps no "inside" state; whether a player
  is inside is a client presentation test (the roof lifts). Never call it an "interior world".
- **Furnishing** — a keep-out inside a town building that the furniture stands on: the Inn's
  long table, hall hearth, counter and tables, the smithy's forge, the chapel's pews and altar.
  A server wall carrying its
  building's `house_id`, so it collides like any wall and stays inside its building's footprint.
  Told from the building's own walls by geometry alone: a furnishing touches none of its
  building's four outer edges. It keeps 50 px clear of every wall and furnishing, except the hall
  hearth, built flush into the north wall. Smaller pieces (chairs, stools, shelves, crates, kegs,
  the anvil) are client dressing, with no collision, and are not furnishings. Also a castle hall's
  large furniture (long table, high table, altar dais, bookcase, reading table, throne): a keep-out
  carrying its kind as its dressing, laid only in a `hall` **castle cell** (FS-94CK3 §B R11).
- **Partition** — a wall of a town building's own running right across it, north edge to south
  edge, cut around a centred door gap (`hubPartition`): it makes one building two halls (the
  Inn's **great hall** and **taproom**) under one `house_id` and one roof. Not "rooms": a Room is
  a run floor's chamber. Told by geometry: it reaches the footprint's edges end on, so it is
  neither on the outline (a building wall) nor clear of every edge (a furnishing). Only the Inn has
  one. Not a second building, and not a door: nothing hangs in its gap.
- **The Inn** — the largest town building, two halls split by its partition: the **taproom**
  (the street door opens into it; the innkeeper behind the counter, two small tables) and the
  **great hall** (the long table with the patrons standing at it, the hall hearth at its head).
  No upstairs, no rooms to rent, nothing to buy. A place with people in it.
- **The Quartermaster's store** — the town building the Quartermaster stands in. "Store" is its
  name, not a function: nothing is bought or sold there.
- **Smithy** — the town building with the forge, where the smith stands. Nothing is repaired,
  made or sold.
- **The chapel** (FS-R4MYX) — the stone town building in the map's far south-west, its door on its
  east face: a centre aisle between three **pews** a side, and the **altar** on the dais at the
  west end, the Confessor in front of it. Pews and altar are furnishings. The Confessor offers the
  **reset** there.
- **Graveyard** — the walled strip along the outside of the chapel's south wall, behind a low
  broken wall (FS-R4MYX §Change: The chapel moves to the far left and gains a bell tower; before
  it, the ground west of the chapel). Client dressing only:
  the server holds nothing of it but where the mourners stand. Not a field, not a building.
- **Bell tower** (FS-R4MYX, same Change) — the solid square tower against the chapel's west end,
  centred on its ridge's line: **one wall entity outside the chapel's footprint, with a
  `house_id` of its own**. Not a town building (not in `hubBuildings`: no door gap, no interior,
  nobody in it) and not a furnishing (it stands outside every footprint). Players walk round it.
  The golden records its rect; the client tells it by that rect. Not "the tower" unqualified:
  that is the Spire.
- **Lane** (FS-B0H2D) — a straight walkable corridor, at least 240 px wide, from the hub spawn to
  a gate (the Spire's door, the Forest gate, the Meadows gate) that no wall crosses. Map data's
  promise that nothing blocks the way out of town; tested, not eyeballed. A lane is not the
  client's trodden path (`HUB_PATHS`), which is ground paint.

### Field places and visits (FS-X2F2H, FS-3QHQZ)

- **Field place** — a field as data (`FieldPlace`): everything one channel of it is built from,
  its size, layout provider, entrance and arrival, hub gate, creature table, level band, stat and
  drop factors, respawn delay, elite rule and chest restock delay. One per field, the same for
  every pod; the channel is what a pod builds from it.
- **Layout provider** — what hands a field place its layout for one channel (`LayoutProvider`).
  The Meadows' provider returns a fixed, hand-laid layout; the Forest's returns the one its pod
  generated at boot, and may fail. The seam that lets a hand-laid field and a generated one be
  built the same way.
- **Visit** — one player's stay in a field, from entering through its gate to whichever way out
  removes their body first (`FieldVisit`). What settles when they leave. Not a match and not a
  run, though it settles through the match-end outbox path.
  - **Visit id** — minted fresh on every field entry, and sent as the settlement event's
    `session_id`. Never the channel's own id: character-service keys XP grants on it, so two
    visits to one channel must never share one. The one place a `session_id` does not name a run.
  Once FS-JMQ16 ships, the **journey** (below) replaces the visit as the unit that settles.

### Linked fields, interiors and placed enemies (FS-JMQ16, FS-6J5F3, FS-THHST; ADR-0113, ADR-0114, ADR-0117; locked 2026-12-05, not built)

- **Linked fields** — field worlds joined to each other by gates, so a player walks from one to the
  next without going back to the hub (Meadows → Wayfarers' Road → Greywold Barrens). A field may
  have several gates: the one home to the hub and any number to other fields or interior worlds.
  Every crossing is a world switch on the same pod (ADR-0030), never a handoff.
- **Interior world** — a dark field world entered by a **door** (a gate) from a parent field: a
  castle floor, a tomb level (ADR-0113). Its **stairs** are a gate to the next floor's interior
  world. A field world in every respect (a channel per pod, kill credit, no queue); only its look is
  indoors. Not an **interior** (FS-B0H2D), which is a town building's inside in the hub's own world
  with its roof lifted; a small single-room hut in a field may still be that kind.
- **Way in** — the gate, door or stairs a player last entered a given field world by. Where they
  respawn when they die there (ADR-0114). Remembered per player per world. Not the Spire's **way
  out** (what opens where a top-floor boss fell); the two are not opposites.
- **Journey** — one trip through linked fields, from leaving the hub to coming back (or a
  disconnect, or leaving for the roster). The unit that settles: once, through the match-end outbox
  as a `world_type = "field"` result, under a **journey id** minted on leaving the hub (ADR-0114).
  Crossing between linked fields carries body, satchel and XP tally in memory and settles nothing.
  Replaces the per-field **visit** for settlement; "visit" survives only as loose talk for being in
  one field. *Avoid*: "trip", "expedition", "session" for it.
- **Stamp** — a reusable hand-laid layout piece (a camp, a ruin, a dune cluster, a castle room, a
  corridor, a tomb chamber) placed into a field layout as data (ADR-0117). A field built from stamps
  is still hand-laid: not a **generator layout**. Not the verb in "a stamped chat line" (the time a
  letter carries); the noun is always the layout piece.
- **Camp** — a group of 2-4 monsters placed round a fire that aggro together and respawn together
  (FS-THHST). One unit for pulling and respawn, not four spawn points. Also the name of the stamp
  that lays one out. Its members roll the place's level band unless the camp names its own
  (`FieldCamp.MinLevel`/`MaxLevel`, zero for none: a Meadows den's wolves roll 2–4, FS-X2F2H W2);
  a **camp spot** (`FieldCampSpot`) may name its own creature and elite rule, or roll from the
  camp's or the place's table (FS-W7RM2 §D R16).
- **Patrol route** — a short fixed loop a placed monster walks before it aggros (FS-THHST). Map
  data, not wandering: a patrolling monster always walks the same loop. Not a **quarter** (an
  ambient NPC's wander region).
- **Dormant monster** — a monster hidden in an object (a sarcophagus, a burial urn) that wakes when
  a player comes near (FS-THHST). Untargetable and unseen as a monster until it wakes.
- **Field resident** — a talk-only NPC living in a field world (FS-6J5F3): a lore line or a short
  talk, no function, no marker. Written **field resident** here, because a bare **resident** in
  this service is the hub's wandering resident (under *NPCs*). Fixed or wandering like the hub's.
- **Field boss** — a named boss on a fixed spawn point in a field world, with a long respawn
  (FS-THHST). A **boss** in the `Boss: true` sense (boss drop row, boss XP), but owned by a field,
  not rolled onto a Spire floor; kill credit and the killer-first window apply as to any field kill.
  *Avoid*: "world boss", "mini-boss".
- **Dressing entry** (`FieldDressing`, FS-RSRDG §A R9) — one piece of a field's ground dressing: a
  look at a point (a dune, a ripple, a gold glint) that nothing walks round, never an entity and
  never on the wire; the client draws it from the zone's golden file. Laid by stamps like the rest
  of a layout. Not a keep-out's **dressing kind** (the `dressing` a wall carries on the wire so the
  client draws a pond as water, a ruin as a ruin, FS-X2F2H §J).
- **Ground patch** (`FieldGroundPatch`, FS-R1SG7 §C R11) — a rect of a field's ground painted with
  a look (`paving`, `tilled`): Ain Veshan's plaza and plots. Ground paint like a field road: never
  blocks, never an entity, never on the wire; the client paints it from the zone's golden file. Not
  a **dressing entry** (a look at a point) and not a keep-out.
- **Castle floor plan** (`CastleFloorPlan`, FS-94CK3 §B R10) — a castle floor's bounds tiled by
  **castle cells** on the 40 px grid, plus the **castle doors** between them. Its walls are derived
  from the cells' shared edges less the door gaps, never laid by hand.
- **Castle cell** (`CastleCell`) — one named axis-aligned rect of a castle floor plan, any size on
  the 40 px grid, of kind `room`, `hall`, `corridor`, `stair_hall` or `sealed`; its name unique on
  its floor. Only a `hall` holds pillars and large furniture (furnishings). Not a levelgen **Cell**
  nor the movement hash cell; its `room` kind is a castle chamber, not a dungeon **Room**.
- **Castle door** (`CastleDoor`) — a 120 px gap in the wall two castle cells share, named by the two
  cells and the gap's centre. A gap, not a gate: the castle's doors to other worlds are gates.
- **Decor** (`CastleDecor`) — a non-colliding dressing piece in a castle cell (banner, rug, candle
  stand, lectern), carried in the golden file, never on the wire. FS-94CK3 calls it a "furnishing
  slot". *Avoid*: "furnishing slot" (a **furnishing** collides).

### Generated layouts (FS-3QHQZ, `internal/levelgen`)

- **Layout** — two layers, one word; qualify when either could be meant:
  - **generator layout** (`levelgen.Layout`) — the branching-trail generator's pure output for a
    seed: bounds, wall rects, entrance, trails, dead ends, open cells, seed and attempt. Knows
    nothing of monsters, chests or loot.
  - **field layout** (`FieldLayout`) — what stands on a field's ground: keep-out obstacles,
    standard and elite spawn points, chests. The Forest's field layout is derived from its
    generator layout; the Meadows' is hand-laid.
- **Trail** — one walked path of carved cells in a generator layout, in walk order. The **main
  trail** starts at the entrance mouth; a **branch** sprouts from another trail and records which.
  The trails form a tree: they never join except where one sprouted.
- **Dead end** — where a trail stops. Every trail has exactly one, and every dead end opens into a
  clearing. The main trail's is the deepest.
- **Clearing** — the open round space carved at a dead end. In the Forest each holds either an
  elite spawn point or a chest, and the main trail's always holds an elite. Spawn points for
  ordinary monsters are never placed in one.
- **Spawn point** — a fixed point in a field where one monster stands, and where it respawns after
  dying. Two kinds:
  - **standard spawn point** — on open ground (in the Forest, on the trails); its elite rule is
    the field place's.
  - **elite spawn point** — at a clearing's centre; always elite.
  - **Elite rule** (`FieldElite`) — how a spawn point's monsters come elite, rolled at each spawn
    and respawn: **Rolled** (the Spire's floor-1 chance, the zero value; the Meadows' and the Fen's
    standard points), **Always** (every elite spawn point; a bandit camp's brute), **Never** (a
    bandit camp's other members; once the Forest's trail points). A place's `StandardElites` is
    the rule for its standard points; a camp spot may name its own in place of it (FS-W7RM2 §D R16).
  A spawn point is a point, not a placed object: it is not recorded as an occupied area.
- **Restock** — a field chest emptying and closing a set delay after it was **first opened**
  (`ChestRestockDelay`; 5 minutes in the Forest), so its next opening rolls afresh. What a player
  already took is theirs. Timed from the first open, not from the last item taken.

### Movement pace (FS-TAGWA, ADR-0099)

- **Pace scale** — the one knob every travel speed is multiplied by (`PaceScale`): walks,
  ambles, monster and ally pace, the variant step gain and every projectile. Never a timing or a
  reach. A speed's **full-pace figure** is its number before the scale (the delver's 200). A
  **travel budget** is a timer sized to a walk (the brazier windows, the mark's longest flight):
  its full-pace length over the scale.

### Dungeon floors and the floor map (FS-KE075, ADR-0060, ADR-0061, ADR-0062)

- **Cell** — one square of a generated floor's grid, 80 px a side (`levelgen`). A cell is
  **walkable** or not. Not the movement system's spatial-hash cell (40 px), which is unrelated.
- **Dungeon floor** — a run floor built as rooms and corridors on a cell grid (floor 1 today).
  The other run floors are built by the building generator and have no regions.
- **Region** — one named part of a dungeon floor's walkable cells: a **room** or a **corridor
  segment**. Every walkable cell belongs to exactly one region. Regions have ids, carried on the
  floor map; the client's fog and minimap are built on them.
- **Room** — a region carved as a chamber in a rect of cells, from a 4×4 crypt to an 8×7 hall, its
  floor the rect less its **shape**'s cut cells (FS-KE075 §Change: Room variety).
  In game-service the word means only this; the walls of floors 2–3 make **buildings**.
- **Room shape** — which cells of a room's rect are cut: **rectangle**, **L**, **cross**,
  **pillared** or **cut corners**. A **cut cell** is not walkable; where it touches the floor it is
  shell wall, so a pillar is a wall cell standing on its own. Server-only: the client sees the cells.
- **Room contents** — what a room holds, given when its floor is planned: a role room keeps its role;
  a **claimed decision room** holds a seal's piece, the encounter or its key on the ground; every
  other room is **ordinary** and rolls **quiet**, **monsters** (one or two, or a hall's pack) or a
  **decision** (a trap or a chest or sack). Not a room role.
- **Quiet room** — an ordinary room that rolled quiet: no monster, container or trap, only dressing
  and light. Named on the floor map (`quiet_rooms`). The build's wider "quiet rooms" set
  (`quietRooms`: plates, hidden, respite and encounter rooms, empty of rolled monsters and
  containers) is a different thing; say *rolled quiet room* where both could be meant.
- **Corridor segment** — a region of corridor cells: corridors are cut into segments so that a
  long corridor is not one region.
- **Doorway** — a walkable cell of a room that touches a corridor cell. Always open: a dungeon
  floor has no door entities (v1).
- **Shell wall** — a dungeon floor's wall: the non-walkable cells next to a walkable one (diagonals
  included), merged into axis-aligned rects. Rock deeper than the shell is **void**: no entity, no
  collision, never reached.
- **Room role** — what a room is for on its floor: **start** (the party's spawn), **stairs**,
  **treasure** (a chest and an elite guard), or none. Server-only: never on the wire. The switch
  and escape door are no room's role: they stand in mystery chambers (FS-36KZS).
- **Floor map** — the static description of the current floor sent to a client once (`floor_map`):
  size, cell size, regions (dungeon floors only) and wall rects. Sent on run entry, floor change,
  reconnect and on request. Never per tick.
- **Interest** — the per-recipient cut of a snapshot: on a dungeon floor, monsters, drop piles and
  containers farther than the **interest radius** (1600 px) from the recipient are left out. Party
  members and the floor's fixed interactables are always sent. Not anti-cheat (ADR-0060).
- **Path** — the cell-by-cell route a monster follows on a dungeon floor (A*, ADR-0062). A
  monster's **repath** is its search for a new path.
- **Guarded chest** — a dungeon floor's chest in a treasure room or a hall, which will not open
  while any of its **guards** stands. Its guards are the monsters its room was populated with as
  guards (a treasure room's elites, a hall's pack), fixed at the floor build, never the demon, a
  corridor's monsters or a top-up. A guard **stands** while it is in the world with health above 0,
  wherever it has chased to. Server-only: nothing marks it on the wire (FS-KE075 §J).

### Spire height and the climb (FS-M8CSE, locked, not built)

- **Spire height** — how many floors a run has: rolled once when the run is built, 3 to 10, each
  taller height rarer than the last, and fixed for that run. Server-only: never on the wire. Not
  "tower height": 塔 is shorthand only (see **Run**).
- **Top floor** — the floor whose depth equals the run's Spire height. It has no stairs up. Not a
  fixed floor number: floor 4 is the top of a run of height 4 and an ordinary floor of a taller one.
- **Master Spire** — a run whose Spire height is 10, the rarest roll (about 2%). Its top floor
  holds Daa'gon. It is a height, not a mode: nobody picks or queues for one, it is built like any
  other run, and a party that escapes from floor 2 of one was still in one.
- **Floor factor** — what a Spire floor above the fifth multiplies its kill drop chances and Fabled
  chances by, rising with the floor; 1 on floors 1-5. Spire-only, applied when the roll is made, so
  the drop rows the fields read stay as they are. Not a field's **drop factor**, which scales those
  same rows down for a place and has nothing to do with height.
- **Barrow Thrall** — the Spire's grave-ash recolour of the Forest's zombie: its own archetype in
  the Spire's standard mix, dropping on the ghoul row. A "zombie" is only ever the Forest's.
- **Spire Wraith** — the Spire's bone-white recolour of the Forest's ghost: its own archetype in
  the Spire's standard mix, dropping on the ghoul row. A "ghost" is only ever the Forest's.

### Sealed floors (FS-5FZ4J, ADR-0092)

- **Seal** — what stops a floor's stairs from being climbed until the party breaks it: one puzzle
  rolled per floor from a pool (**Lever Order**, **Weighted Plates**, **Hidden Key**, **Chasm**,
  **Braziers**), two **chained** on floors 8–10 (the second's pieces appear once the first
  breaks). A seal is **broken** once, for the whole party, and stays broken. The top floor has no
  stairs and no seal. Never blocks the escape door. *Avoid*: "lock" (a lock is what Pick the Lock
  opens and a key fits), "puzzle" for the seal itself (the puzzle is how a seal is broken).
- **Seal piece** — one interactable a seal is broken through: a lever, a pressure plate, the stair
  key, the bridge lever, a brazier. Stands on a branch other than the stairs'.
- **Lore piece** — an interactable that tells, never breaks a seal: the Lever Order's **mural**
  (answers the glyph order) and a hidden room's **lore shrine**. Not a seal piece and wakes nothing;
  on the wire it rides `seal_pieces` beside them. *Avoid*: calling the mural a seal piece.
- **Solvable by one** — every seal, gap and hidden room the way up depends on can be passed by one
  living delver of any class with no book page (ADR-0092). A shortcut (a book page, an ally, a
  second delver) is faster, never required.
- **Stone block** — a pushable block on the floor's 80 px cell grid, placed by Weighted Plates
  (always at least one per plate). Walking into it pushes it one cell, slowly; it never moves into
  a wall, another block or a covered plate. A block on a plate holds it.
- **Pressure plate** — a seal piece held down by a body (a delver, a hired ally) or a stone block
  standing on it. Monsters do not hold plates.
- **Trap** — a hazard on a floor cell: **spike plate**, **dart wall**, **fire jet**, **tripwire**
  (wakes an ambush, fires once) or **gas vent** (poisons). Fires when a delver or a hired ally steps
  on it; monsters never trigger one. **Detected** per party: until a party member has detected it,
  the server never sends it to that party's clients. *Avoid*: "hazard" as a code name.
- **Detected** — a trap or secret door one party member has seen (within 2 cells, or revealed):
  from then on it is sent to every member of that party. A detection never un-happens on that
  floor.
- **Poison** — a delver status: 1% of max health a second for 60 s, lethal, refreshed (never
  stacked) by a second poisoning, carried across floors until it runs out or is cured. Cured by
  an **antidote** (FS-9JV5K) or the archer's Brew (FS-X2CMM). Not a monster ability's damage over
  time.
- **Secret door** — a wall cell that opens into a **hidden room**. Shows faint cracks to a delver
  within 2 cells (that is its detection); opened by a **search**. Sent only once detected, as a
  trap is.
- **Hidden room** — a room reached only through a secret door: off the minimap and out of the
  floor map's open regions until its door opens. Holds a better chest (one rarity step up), a lore
  shrine, the hallowed altar or the Hidden Key's key.
- **Search** — holding interact 2 s on a detected secret door: a timed interact (the FS-MQYEX
  rule: moving or taking damage breaks it). Completing it opens the door for everyone.
- **Ambush** — a pack of 2–4 monsters from the floor's pool, **dormant** in a shut alcove or room
  until a **wake** (pulling a lever, lifting the key, lighting a brazier, a wrong lever order, a
  tripwire) sends it at the delver who woke it. Not a top-up and not a guard.
- **Respite** — a moment on a floor where the party can recover: the **healing fountain**, the
  **hallowed altar**, and the wandering merchant (FS-9JV5K).
- **Healing fountain** — a fixture in a room where no monster spawns, on about half of floors 2+:
  heals each delver within 2 cells 4% of max health a second from one shared **pool** (150% of one
  delver's max health), and is **dry** once the pool is spent.
- **Hallowed altar** — the holy recolour of the Altar of Consecration's model (FS-3103M), in about
  30% of delves, at most once: one delver **prays** (a 2 s timed interact) and every living party
  member on the floor gains the **Blessing**. Never the Altar of Consecration: they share a model,
  not a name, a rule or a wire kind.
- **Blessing** — a delve-long delver buff from the hallowed altar: +10% item drop chance and +5%
  class-resource regen. Lost on death, never stacked, never carried out of the run.

### Challenges and hidden finds (FS-9TR4A, FS-0CQS4, FS-R82P4, FS-JKGJF; locked 2026-11-29, not built)

- **Challenge room** — an optional room holding a **reward chest**, never on the way up. Any one
  delver of any class has a real way in; the matching class page skips its cost (an ambush, damage,
  a clock). Kinds so far: the **locked reliquary** (Pick the Lock, or its key, or forcing it), the
  **portcullis vault** (Heave, or a winch lever on a clock) and the **pit-ringed dais** (Levitate or
  Far Hand, or a spiked ledge). Not a seal: a seal stops the stairs, a challenge room stops nothing.
  *Avoid*: "puzzle room", "class room".
- **Hidden cache** — a loose stone or hollow in a wall hiding a little currency, sometimes a potion.
  Detected like a trap (never sent until detected). **Always "hidden cache"**: a bare "cache" here
  is the party cache (Party).
- **Sensing** — a class trait: archers and mercenaries detect hidden caches from about 5 cells,
  everyone else from 1. Passive, not a book page; it reaches hidden caches only. Not **revealed**
  (told by a page or a tip) and not the hound's bay.
- **Wall clue** — scratched marks or a carving on a wall that point at something hidden on the
  floor (a hidden room, a hidden cache, the reliquary's key). Read on interact. A lore piece that
  points; it wakes nothing and breaks nothing.
- **Secret shortcut** — a cracked wall between two rooms far apart by corridor, found and searched
  like a secret door, then open to everyone. It saves walking; it is never the way up's only path.
  Always "secret shortcut": the bare word "shortcut" keeps its ADR-0092 sense (a page, an ally or a
  second delver making a way faster).
- **Way out** — what opens where the top floor's boss fell (the champion, or Daa'gon): stepping
  through is an escape in every respect, without the switch or the escape door. Only the top
  floor's boss opens one. Not the escape door, which stays.
- **Room trial** — the dev-only run of two fixed floors behind its own dev gate, one working copy
  of every kind laid across them (challenges, hidden finds, seals, encounters, mystery chambers,
  the merchant and the altars), entered alone or by a party through party entry (FS-JKGJF §Change:
  Every variant in the trial). Its floors are kept for the run, and floor 2 has stairs down to
  floor 1. It settles nothing. Not the Dev Test Room (a field world) and not the Endgame test run
  (random layouts).

### Mystery walls, the hidden escape and kept floors (FS-36KZS, FS-2A6D8, FS-544VP, ADR-0120; locked 2026-12-05)

- **Mystery wall** — a section of a **room's** wall, never a corridor's, that hides a **mystery
  chamber**. Never in the start room or the stairs room; any other room may hold one whatever it
  rolled, drawn uniformly, so no room kind gives it away. **Detected** like a trap or a secret door:
  undetected until an in-play delver's body centre is within 2 cells, then detected for the run, and
  nothing of it is on the wire before. Opened by a **5 s timed interact** on the FS-MQYEX rules
  (moving, a hit, leaving reach, going out of play or a floor change cancels it); on completion it
  opens for everyone for the floor's life and the floor map is re-sent with the chamber. **Not the
  secret door**: a secret door spans a corridor and opens a hidden room with a 2 s search; a mystery
  wall stands in a room and opens a mystery chamber. Pages that reveal secret doors do not touch
  it (v1). *Avoid*: "channel" for its opening (see **Timed open**), "secret wall".
- **Mystery chamber** — the small fixed-shape alcove carved into the rock behind a mystery wall,
  outside its room's footprint; the generator reserves the rock and proves the shape (FS-5FZ4J R8),
  and it never blocks its room's pieces, doorways or paths. Holds one thing: the switch, the escape
  door, or a reward chamber's content. **Not a room** (it has no role and rolls no contents) and
  not a **hidden room** (which a secret door opens).
- **Reward chamber** — a mystery chamber holding the wandering merchant or a better chest (a
  **reward chest**), half and half, the chest when the floor's own merchant roll already placed
  one. Floors 2 to the top minus 1, 25% a floor. **Additive**: rolled on its own stream inside a room
  that already rolled its contents; it takes no room's roll and no encounter, challenge or merchant
  slot, so a floor's expected encounters go up by its chance. Not a **challenge room** and not the
  reward chest itself (that is what it may hold).
- **The hidden escape** — the run's one **escape door** and its one **switch**, each in a mystery
  chamber, on two different floors: the door's floor drawn from 2 to the top, the switch's always
  lower. Where they stand is the run's **escape plan** (door floor, switch floor, pulled), rolled
  with the run's height and kept on the run-level entity. Pulling the switch unlocks the door for
  the run and raises a run-wide lore line. Replaces
  every floor 2+ having its own pair standing in plain rooms (FS-F6F88, FS-5FZ4J R6-R7); a floor
  that falls back to buildings places what it owes in the open. The escape door's chamber has a
  fixed shape, so the door is drawn set into its back wall. Not the **way out**, the other escape.
- **Altar of Transferring Light** (FS-544VP) — the Altar of Consecration's model, recoloured and
  renamed, on 20% of dungeon floors 2 to the top, at most one a floor, standing in a **quiet
  room** or a container room (additive, as a reward chamber is; never a role, claimed, hidden or mystery-chamber spot),
  drawn on its own stream. Where a delver can **send home** one find. The altar is never spent:
  every delver may use it. On the wire `transfer_altar`. Never the **hallowed altar** or the
  **Altar of Consecration**: they share a model, not a name, a rule or a wire kind. *Avoid*: "the
  altar" bare, "transfer altar" in prose (it is the wire and code key only).
- **Send home** (FS-544VP) — a delver giving one **unsafe find** from their own bag (never worn,
  never run currency, a carried key or a safe item) to the Altar of Transferring Light: an
  `interact` on the altar carrying `item_id`, then the **offering**. On completion the item is taken
  out of the bag and its entity removed, so it is gone for the rest of the run, and a copy rides the
  body in the **sent-home record** until the delver settles, when it lands in their **stash**,
  whatever the outcome. **One sending per delver per run**, across every altar; refused
  `already_sent` after it, `not_sendable` for an item that does not qualify. Design talk says "run
  find"; here it is always an unsafe find.
- **Offering** (FS-544VP) — the 2 s timed interact (FS-MQYEX rules, target kind `offer`) at the
  Altar of Transferring Light, recording the offered item's entity id. Each delver's offering is
  their own: two at one altar each complete, and FS-MQYEX's "first to finish completes it for every
  delver" does not apply. Cancelled like any timed interact (moving, a hit, attacking, leaving
  reach); a cancelled one, or one whose item no longer qualifies at completion, sends nothing and
  spends nothing. Not a **prayer** at the hallowed altar. *Avoid*: "channel" (see **Timed open**).
- **Sent-home record** (FS-544VP) — the component on the delver's body holding the copy of each
  item they sent home (as it would extract: template, stats, rarity, levels, affixes) and marking
  their one use spent. It rides the body like the **consumed record**, across floor changes, kept
  floors and reconnects, and nothing in the world clears it. Every settlement of the delver
  (escape, death, removal, the run's end) carries it, apart from the `held` filter, as the raw
  player state's `SentHome` and the event's `PlayerItems.sent_home`; items-service stores each one
  as a new AVAILABLE stash instance, never refused by the stash cap. On the wire the player state's
  `sent_home: true` says it is set.
- **Kept floor** — a floor the party has visited in this run, whose state the run keeps for its
  life (ADR-0120). It keeps its built layout (the dungeon, the nav grid as it stands, the floor
  pool, the occupied areas, the size) and its live entities, moved out of the run's entity manager
  and back in with the same ids (monsters alive with their health or dead, containers and what is
  left in them, ground items, seals and gates, traps, opened secret doors and mystery walls, the
  fountain's pool, the encounter's progress, the switch, altars spent, allies left behind). Nothing
  of it is regenerated. Returning restores it exactly: nothing respawns, nothing rerolls. Frozen,
  not simulated, while the party is elsewhere. The **stairs down**, standing at the arrival point
  of every floor above the run's first, take the gathered party to the stairs up of the kept floor
  below; climbing back up to a visited floor restores it too. Only a floor never visited is generated. Not a **kept member**.
- **Floor change** — the run's count of floor changes, kept on the floor component
  (`FloorChange`): 1 once the first floor stands, one more at every floor change, up or down. Sent
  as `floor_change` on the run state and every `floor_map`, so the client tells a new floor from a
  late frame by it rather than by the floor number, which may now go down (FS-2A6D8 §A R8, §F
  R35). *Avoid*: "arrival" for it (**Arrival** is a handoff player's connection reaching the host).

### The wandering merchant (FS-9JV5K, ADR-0093)

- **Wandering merchant** — a friendly NPC met on about a third of floors 2+ (never the top), in a
  room where no monster spawns, selling **wares** for account gold. Never attacked, never
  targeted. Not a hub function NPC: he lives in a run and his stock is the run's.
- **Ware** — one line of the merchant's stock: an item template, a price in gold and a count left,
  shared by the party, first come.
- **Purchase** — one delver buying one ware: the stock is **reserved** on the tick, the wallet
  **debit** runs off the tick, and on a later tick the item is granted (success) or the reserve
  released (refusal). Identified by its **purchase key** (run, buyer, the buyer's purchase
  sequence), the debit's idempotency key. A bought item is an unsafe find.
- **Debit** — wallet-service's idempotent gold removal for a purchase (ADR-0093) or a paid
  **reset**, bounded by available gold, reached through an interface game-service owns. Not Withdraw, which takes no
  key. The gold the client shows is its **purse line** (FS-7TGZ3), a read, not this.
- **Antidote** — a consumable item template: drunk from the bag (the `use` action), it ends
  poison at once; refused and not spent when its drinker is not poisoned.
- **Restoring Draught** — a consumable item template the merchant sells: drunk from the bag (`use_item`), it refills half the drinker's class resource max (at least 1). Held apart from the loot pool, as the antidote is (FS-9JV5K §Change: The Restoring Draught).

### Encounters (FS-4EC7Z)

- **Encounter** — a group of humanoid NPCs met on a Spire floor (at most one a floor, about 40% of
  floors 2+, never floor 1 or the top; the room trial's floor 1 holds one of each kind), of one
  **encounter kind**: **Lost Pilgrims** (defend them from a wave; a better chest if one lives),
  **Captives** (caged; freed, they fight beside the party), **Cutthroats** (talk first; half turn
  hostile, the rest reveal the hidden room). An encounter NPC is not a monster until it turns, and
  never a hub NPC.
- **Hired ally** — an encounter NPC fighting on the party's side: hired (FS-X2CMM's Strike a
  Deal) or freed. Follows its **hirer** (the delver who hired it, or who opened the cage for freed captives), fights monsters, holds a
  pressure plate, triggers traps, is targeted by monsters, never climbs. At most 3 a party. Its
  kills give no experience and count as the hirer's for loot.
- **Contract** — the once-a-delve job the mercenary takes (FS-X2CMM's Take a Contract): a **mark**
  spawns on the current floor. **Settled** when the party kills it; **lost** when the party
  climbs with it alive or the mercenary dies.
- **Mark** — the contract's target: a humanoid in a variant look, champion health scaled to the
  party, poison blades, calls three cutthroats once at half health, flees and heals once at a
  quarter. Off the minimap; the mercenary sees only a **heading** (a compass word, refreshed every
  5 s).
- **Contract Settled** — the mercenary's delve-long buff for a settled contract: +15% damage. Lost
  on death. The mercenary who took the contract only.

### Ranged monsters (FS-B4SG9, locked, not built)

- **Ranged monster** — a monster whose sheet carries a **shot**: it closes to its shooting range,
  stands, winds up and looses a projectile, where every other monster walks into reach and strikes.
  Which archetypes shoot is sheet data, never a check on the archetype.
- **Bone Archer** — the first ranged monster (archetype `bone_archer`): the ghoul's skeleton holding
  a bow, frailer than the ghoul, on floor 1 only. It takes the place of some of a floor's ghouls and
  follows the ghoul's elite, experience and drop rules. The owner calls the ghoul "the skeleton";
  in docs and code a **Ghoul** is the melee one and a **Bone Archer** the one with the bow.
- **Line of sight** — a ranged monster's test before it shoots: a straight flight of its projectile
  from where it stands to where its target stands crosses walkable ground only. It gates the shot,
  never aggro, which stays distance-only (ADR-0062 Decision 6).

### The Spire's roster: tiers, families, variants and floor pools (FS-C8VM7, locked, not built)

- **Archetype** — the code key of one monster kind (`MonsterArchetype`, the wire's `archetype`):
  it picks the stat sheet on the server and the look on the client. Every **variant** is an
  archetype; a goblin variant is two (its blade and shield **looks**). Bosses and field creatures
  are archetypes that are not variants.
- **Level tier** — a bucket of monster level: 1-5, 6-10, 11-15, 16-20, 21-25 (endgame), 26+ (deep
  endgame, open-ended). A **floor's tier** is read from its **base level** (party level + the floor
  offset, no spread), never from one monster's level or from the floor number alone. Always say
  "level tier" or "a floor's tier" where the client's **size tier** (fodder / brute / boss, how big
  a look is drawn) could be meant. *Avoid*: a bare "tier" in code names (`tierOf` reads a level).
- **Family** — the variants that share one body (rig) and one **monster role**, and, for the new
  families, one **monster ability**: Ghoul, Skeleton, Troll, Thrall, Ghost, Goblin, Ogre, Dark
  Warrior. The family's first variant (its **step 0**) carries the sheet every step is derived
  from. Not a class (players have classes), not an atlas group.
- **Variant** — a named step in a family with its own sheet and **unlock tier** (Ghast, Cave
  Troll, Goblin Reaver). The five tier-1 variants are today's Spire archetypes (Ghoul, Bone
  Archer, Troll, Barrow Thrall, Spire Wraith). Each step up is stronger on HP, speed, damage and
  defence. **Tiers only add**: a variant once unlocked is never removed from a higher tier.
  *Avoid*: "subtype", "rank" (rank reads as elite), and "variant" for a recolour of a boss rig in
  the bake (the blood demon is its own archetype, not a variant).
- **Monster role** — what a family is for on a floor: **fodder**, **brute** or **ranged**. Pools,
  hall packs and archer slots are built by role. Always "monster role" where a **room role**
  (start, switch, treasure, …) or a dungeon spawn's placement role (hall pack, guard, room,
  corridor) could be meant. "Brute share" is the chance a rolled monster is a brute (it was the
  "troll share").
- **Floor pool** — the 5 variants a Spire floor draws when it is built, from everything unlocked at
  its tier, with at least one brute and two fodder; the floor's standard monsters come only from
  it. Each floor draws its own. On the wire, `enemy_pool` on the floor map (the pool's archetypes,
  never a boss). *Avoid*: a bare "pool", which `item_pool.go` already uses for items, and "mix"
  (the retired fixed 70 / 20 / 10 mix).
- **Archer slot** — a place FS-B4SG9 gives a ranged monster (some rolled room fodder, a hall pack's
  first member). It takes the pool's ranged member, or stays fodder when the pool has none.
- **Dark Warrior cap** — at most one Dark Warrior per 12 monsters on a floor, never more than 4.
- **Monster ability** — a monster's one special move, sheet data like its shot: pounce, volley,
  ground slam, death burst, wail, thrown dagger, rock throw, cleave. It replaces a swing when ready,
  winds up with its area fixed (a **telegraph**), and hits delvers only. On the wire, the
  `ability` action and the `ability` object on a monster's state. Always "monster ability" where a
  class **ability** or **tree ability** (a delver's, below) could be meant. The demon's **slam** is
  not a monster ability: it is the demon's wind-up strike; the Blood Troll's is the **ground slam**.
- **Champion** — the boss of the top floor of a height 3-9 run: a variant unlocked at the floor's
  tier but left out of its pool (from the pool at tier 1), at the demon's old level, with the
  Demon sheet's HP and damage, mitigation × 1.5, drawn at boss size, named "<Name> the <Epithet>".
  A boss, never an elite. *Avoid*: "elite boss", "mini-boss", and "champion" for an elite.

### Bosses (FS-77AB6, FS-VHGE7)

- **Boss** — a monster spawned with `Boss: true`: never an elite, at most one of each kind a
  floor, rolls the boss drop row and the boss experience multiplier. The Spire has two, and three
  once FS-M8CSE adds Daa'gon.
- **Demon** — the green boss (archetype `demon`): guaranteed on the top floor, rare below. With
  FS-M8CSE, a Master Spire's top floor holds Daa'gon in its place.
  With FS-C8VM7 and FS-3103M (locked, not built) it is **Vorsk**, and only ever summoned.
- **Vorsk** — the green demon's name (FS-3103M): archetype `demon` unchanged, display name
  "Vorsk". Never rolled on any floor; it appears only when the party **summons** it. Drops on its
  own row, more than any other boss. "The Green Demon" is its old name.
- **Tome of Filth** — a small hidden book on one floor of about 2% of runs, at most one per run,
  never on the top floor. Interacting takes it: run-level state the party holds, not a bag item;
  never extracted, sold or settled, gone with the run. *Avoid*: "the book item", "tome item".
- **Altar of Consecration** — the altar on a floor above the tome's and below the top, placed in
  every tome run whether or not the tome was taken; altars exist only in tome runs. Interacting
  with the tome burns it; without it, a lore line. Once burned it refuses quietly.
- **Summon** — burning the Tome of Filth at the Altar of Consecration, which spawns Vorsk beside
  the altar, on top of whatever the floor holds. The only way a demon of archetype `demon`
  appears. *Avoid*: "spawn" for this player act (spawning is what population does).
- **Blood Demon** — the red boss (archetype `blood_demon`): never guaranteed, rolled on every run
  floor at odds that climb with the floor; tougher than the demon. "Red demon" in conversation.
  With FS-M8CSE, it does not roll on a Master Spire's top floor.
- **Daa'gon** — the boss of a Master Spire's top floor: the red demon, named, and scaled above the
  Blood Demon that rolls on ordinary floors. Its own archetype on the blood demon's sheet. Only
  ever there. Locked in FS-M8CSE, not built.
- **Slam** — a demon's wind-up move: the roar, then a heavy hit at twice its level damage, rationed
  by a cooldown. On the wire it is the `attack` action.
- **Fire claw** — a demon's regular move: one swipe, no wind-up, its level damage. On the wire it
  is the `claw` action. The fire is presentation only.

### Field combat (FS-X2F2H)

- **Kill credit** — in a field world, the XP and the loot roll of a kill belong to the player who
  lands the killing blow, and to no one else. Not shared, not split by damage dealt.
- **Killer-first window** — the 30s after a field kill during which only the killer may take the
  dropped pile; after it, anyone may. Kill credit decides who rolls the loot; the window decides
  who may pick it up.

### Carried items (FS-HRH2J)

- **Bag** — the ordered list of items a player's body carries but does not wear: the body's
  `ItemIDListComponent.ItemIDs`. Holds at most **bag capacity** items. New items always go on
  the end; nothing reorders it. In code it is still `satchel` / `itemIDList`; say **bag** in
  prose, specs and new names. **Avoid "satchel"**: game-client uses it for a sack's container
  view, which is not the bag. Avoid "inventory" too: that is the wire
  field (`inventory`) and items-service's word for everything an account owns.
- **Bag capacity** — the most items a bag holds: 30 (`BagCapacity`). Enforced on every move that
  grows the bag inside a run or a field world: a pickup into a full bag, and an unequip into a
  full bag, are refused and nothing moves (`ErrBagFull`). An equip that swaps out what a slot
  held is net-zero and allowed at full. Each party key the party carries (stair, reliquary, cage;
  `Session.carriedKeys`, FS-310T5 §F R30) counts toward every member's capacity (`bagFull(bag,
  keys)`), but taking a key is never refused, so a bag can stand over 30. Not enforced in the HUB world, whose gear screen reads
  items-service over REST rather than a body's bag.
- **Worn gear** — what a body has in its equipment slots (`EquipmentComponent`). Never counts
  toward bag capacity.
- **Not the bag:** a **container**'s item list (a chest, sack or drop pile) is the same component on a
  different entity and has no cap here; the **stash** (FS-VPD8Y) is account storage outside any
  world, never seated.
- **Seating checkout** — seating a body checks out its worn and bag items in items-service
  (IN_RUN, ADR-0032) before building it. The bag a body is seated with is the account's
  bag-location items, not every owned item (FS-18Z5F).
- **Safe item** — an item the delver brought into this run or field world (seated with). A dead
  delver's safe items come home.
- **Unsafe find** — an item picked up inside this run, held on the body (bag or worn) until the
  delver escapes. Unsafe follows the item, not the slot: equipping it keeps it unsafe. A dead
  delver's unsafe finds are lost, whether they leave early or wait for the run's end. Field
  death costs nothing, so field finds are never lost (FS-18Z5F).
- **Destroy** (FS-DQ0VV) — a delver removing an item from their bag for good, on purpose
  (`destroy_item`, `PotionSystem.DestroyItem`). In a run or a field world, in play; the hub refuses
  it `not_in_run`. A field visit's settlement carries the consumed ids too (`FieldVisit.ConsumedItemIDs`,
  owner override of FS-DQ0VV §F R36, 2026-12-02). A checked-out item
  joins the **consumed record** (`PotionComponent.Consumed`, FS-P9G8R), whose meaning is "delete
  at settlement", marked `Destroyed`; its id leaves the bag in the same intent, or settlement
  would release it before the delete. A find just goes. Not **drop** (nothing lands on the
  ground; players cannot drop items) and not **consume** (nothing is used). The settlement record
  lists it under `lost` as `destroyed`.
- ~~**Released escapee**~~ — retired 2026-11-04 (FS-GV8WN R17). An escaped delver now settles at
  their escape and may leave like a dead one; nobody is released.
- ~~**Settling**~~ — retired 2026-11-04 (FS-GV8WN R17). The Redis mark and its entry refusals are
  gone. In game-client, "Settling…" is only the settlement record's status line.

### Settlement (FS-GV8WN, ADR-0040)

- **Resolve** — a member leaving active play: escaping, dying (by choice too, or left behind on a
  floor below, which only a dead body can be), or being removed while in play once their grace
  runs out. A **resolved** member is out of play, whether or not they are settled yet. Always
  "resolved member" or "resolved delver": a **resolved cast** (Classes and abilities) is another
  thing.
- **Settlement** — the one write that brings a member's run home: their worn and carried items
  (a death keeps only safe items), the stored items they used up, their experience. Each member
  is settled exactly once: by **their own settlement** the moment they resolve (a pair carrying
  only them, items.extracted partial), or by the run's end for whoever was never settled. Code:
  `settleEscape`, `settleDeath`, `RawSettlement`, `PublishSettlement`. Not the marketplace's
  settlement (a listing's saga).
- **Settled member** — one whose settlement is written or under way (`Session.settled`). Resolved
  but not settled happens only when their body could not be snapshotted; the run's end then
  settles them. The run's end names the settled (`settled_member_ids`) so its release skips them.
- **Pending settlement** — a formatted settlement the **settlement writer** holds until it is
  recorded in the outbox and applied in items-service, each step retried with jittered backoff
  (FS-GV8WN R8, R13). A refused apply is not retried: the recorded copy lands it.
- **Confirmed settlement** — one items-service has applied: the player is sent their settlement
  record again with status confirmed (FS-GV8WN R20). "Pending" and "confirmed" are also the
  record's two statuses on the wire.
- **Settlement writer** — the pod's holder of pending settlements (`settlementWriter`), not a
  session: a session is torn down as usual while its settlements are still pending. Once the pod
  drains, it refuses new ones.
- **Sweep** — the run's end when every member was already settled: an items.extracted with no
  players, naming the settled, and no match.ended (a sweep is no match result). It releases
  orphans, such as gear checked out for a member never seated.
- **Rollback** — what a pod dying before a member's settlement commits means for them: brought-in
  gear back as it was (reclaimed at their next checkout), finds lost, what they used up undone, no
  experience. Nothing runs to make it happen; it is what is left. Say "rollback", never
  "compensation" (that is the marketplace saga's).
- **Kept member** — a resolved member whose drop could not be their leave (no hub to go to) and
  whose grace ran out: kept, body and record, until their run ends (`keptUntilRunEnd`), and back
  into the run if they reconnect before. Already settled; kept only for where they land.

### Containers (FS-4R9M9, FS-1D6BX)

- **Container**: a world entity holding items to be taken (`ContainerComponent`, WS
  `containers[]`). Its **kind** says which: chest, sack or drop pile. All three are taken from
  the same way.
- **Chest**: a container placed at floor or field build time (`ContainerKindChest`). It rolls its
  contents on its first open, and the roll may come up empty. The most generous kind.
- **Sack**: a container placed where a chest would spawn, at the sack share
  (`ContainerKindSack`, wire `"sack"`). It rolls like a chest at lower odds. **Not the bag**, which
  is carried, never placed. Say "sack", never "bag" or "loot bag", for this one.
- **Drop pile**: the container a slain monster leaves holding its kill drop
  (`ContainerKindDropPile`). It is never placed at build time. Its odds are the lowest of the
  three.
- **Personal container** (FS-RSRDG §Change: Tomb loot): a tomb's burial urn or open sarcophagus
  (`ContainerKindUrn`, `ContainerKindSarcophagus`; wire `"urn"`, `"sarcophagus"`) that each
  character loots for themselves. One stands shut for everyone, named in the layout
  (`FieldPersonalContainer`); it never rolls or restocks itself. Every other container is shared.
- **Own copy**: a member's copy of a personal container, open, holding their own roll (or nothing,
  when spent), sent to them alone in place of the shut one, gone when their loot lockout ends or
  their body leaves the world. Never "instance" (that is a run).
- **Loot lockout** (ADR-0119): how long, per character, field and personal container, an open is
  refused after one claimed it (urn 15 min, sarcophagus 30). Kept only in Redis
  (`lootlockout`, key `loot:lock:…`); an own copy only draws it. Say "loot lockout" in full: a bare
  "lockout" is the **Whiff lockout**.
- **Timed open** (FS-MQYEX): the time a player must stand at a shut chest or sack in a run before
  it opens. The server starts it on the reach, counts it on the tick, and ends it: it **completes**
  (the container opens) or is **cancelled** (the player moved, was hit, left reach, or an attack
  or cast of theirs went off; nothing opens). An attack or cast **goes off** when the tick resolves
  it (as a **Resolved cast** is judged) past every refusal (cooldown, cost, pin, a target in
  range, the tree ability held), or a parry raises the stance; "goes off" names that outcome of a
  resolved cast, not a separate thing. A refused one, or what a cast made before the reach still
  does (a projectile, a rain, a trail), cancels nothing (FS-MQYEX §Change: An attack cancels the
  timed open). Each player has their own. **Never "channel"** for this, though design talk calls it
  one: here a channel is a field channel, a Redis channel or a chat channel (see **Channel**).

### Plunder and run currencies (FS-KX24C, FS-T60CR, ADR-0104; locked 2026-11-29, not built)

- **Loot bucket** — one of the independent rolls a loot source makes: **items** (at most 2 outside
  bosses), **potions**, **gold**, and the **gem slot** (at most one diamond or fulgurite). A source
  can come up with gold and nothing else; that is the common case.
- **Reward chest** — a chest earned by a challenge or a secret: a challenge room's, a hidden room's,
  an encounter's. Always gold, usually 1 item, sometimes 2, one rarity step up. The hidden room's
  and the encounter's **better chest** is a reward chest; "better chest" stays the code name for the
  rarity step.
- **Run currency** — gold, a diamond or fulgurite found in the Spire. Unsafe like an unsafe find:
  lost on death, banked to the wallet at escape by one idempotent credit. Never found in a field.
  Not an item: it never takes a bag slot. It lies in its source as loot until a delver picks it
  up with a click (the **take**); opening a source takes nothing (FS-T60CR §B R8).
- **Gem** — a diamond or fulgurite. **Diamond**: rare (about a Runed item's odds, from fewer
  sources), spent only on enchanting at the smithy, never traded or sold. **Fulgurite**:
  lightning-infused stone, rarer than a Fabled item, no use yet, only counted.
- **Pouch** — a delver's run gold, held by the run until they escape (banked) or die (lost). An
  in-run purchase spends the pouch first and debits the wallet for the rest (ADR-0104). **Never
  "purse"**: in game-client the purse is the banked account gold the purse line shows.
- **Party bonus** — +20% gold and drop chance for each extra living party member, up to +40% for a
  party of 3, on top of the floor factor and the Blessing. Gold is then split evenly among the
  party's living delvers on the floor; a gem goes whole to whoever takes it.
- **Potion size** — one of the four health potions, healing 10, 30, 50 or 70% of the drinker's own
  max health, rarer as it grows (the rarity weights reused). A potion has a size, never a rarity:
  *avoid* "rarity", "tier" or "Fabled" for a potion (FS-P9G8R §Change: Potion sizes).

### Quests (FS-VHYYH, ADR-0121, ADR-0122, ADR-0123; locked 2026-12-11, not built)

- **Quest** — a task a character **accepts** from a quest giver, advances by what they do in the
  game, and **turns in** for quest rewards. The character's, never the account's. Every kind of
  quest (a part of a story, a side quest, later a bounty or an achievement) is the same thing with
  different settings; there is no per-kind logic.
- **Quest definition** — what a quest *is*, the same for everyone: its giver, its turn-in NPC, its
  prerequisites, objectives and quest rewards. A data file read at startup, never a database row.
  *Avoid* "quest" alone when the definition is meant and the difference matters.
- **Quest state** — one character's standing on one quest: **in progress**, **ready to turn in**,
  **paying out**, **done**. Stored; the only quest data in the database besides owed rewards.
- **Objective** — one thing a quest asks for: a fact kind, a filter on the fact's attributes, and a
  count. Its **progress** is the count so far. A quest's objectives all count at once unless the
  definition is `in_order`.
- **Quest step** (`in_order`, FS-VHYYH R16) — an objective of a quest done in order. Only the
  **current step**, the first not yet met, counts; a fact that meets it spills nothing into the
  next. Always "quest step" or "current step" where it could be misread: a monster family's
  **step** (a variant, step 0) is another thing. *Avoid* "stage": a turn-in's logged **stages**
  are the reward calls (`turnInStage`).
- **Objective note** (`note`, FS-VHYYH R4) — the words a definition gives each objective for the
  quest log, shown once the objective is met: what happened, and for a quest step what comes next.
  Every objective has one. The met objectives' notes, under the description, are the quest's
  **notes**. **Never "journal"**: the **Hunter's Journal** is the archer's page (game-client).
- **Fact** — a statement that something certainly happened in the game: a kind, who did it, a few
  attributes, a count. Published by the feature it happened in, which knows nothing of who
  listens. The quest module's only source of progress. Not an AMQP event and not a message on the
  wire: a fact never leaves the process.
- **Fact outlet** — the one in-process place every kind of fact is published to and subscribed
  from (ADR-0122).
- **Kill record** — combat's own record of a death (`systems.KillRecord`, FS-77AB6). Not a fact: an
  adapter turns each kill record into one. Combat publishes kill records and nothing else.
- **Quest command** — a player's request to the quest module: accept, abandon, turn in. The
  opposite direction to a fact, and never published as one.
- **Accept** — to take on a quest at its quest giver. **Never "take"**: the **take** is picking run
  currency out of a loot source (FS-T60CR).
- **Quest giver** — an NPC carrying the quest-giver function; a function NPC. The **turn-in NPC** is
  the one a quest is turned in to: the giver unless the definition names another.
- **Turn-in** — handing a ready quest to its turn-in NPC. It grants the items first and is refused
  whole if the bag is full (ADR-0123).
- **Quest reward** — gold, experience or items a quest gives at turn-in. Always "quest reward",
  never bare "reward": a **reward chest** is a chest earned in the Spire, and an encounter has its
  own reward.
- **Paying out** — the quest state after the items have landed and before every quest reward has.
  An **owed reward** is one not yet recorded as landed; owed experience is finished when the player
  next connects, owed gold is **mailed** (ADR-0124).
- **Mailed** (`mailed`) — owed gold sent to the member's mailbox instead of credited again, once the
  turn-in's credit has not landed in its three tries (ADR-0125) or the gold is found owed at a seat: a
  mailbox letter naming the quest ("Owed for <quest>"), its gold carrying the gold's own credit key
  so the claim replays the turn-in's credit rather than paying twice. Requested through the outbox
  (`mail.letter.requested`) in the transaction that marks the gold mailed. Like landed, it no longer
  keeps the quest paying out; only gold is ever mailed. The `quest_rewarded` message's `mailed`
  says how much.
- **Given up** (`given_up`) — an owed reward that will never be paid because its character is gone
  (deleted, or not the member's). Not **owed** (still to be tried) nor **landed** (its call answered
  applied or already applied); like landed, it no longer keeps the quest paying out.
- **Completion number** — which time this character is completing this quest; part of the key every
  reward call carries. 1 for every once-only quest. For a **board quest** it is the **board
  period** the quest was accepted in, so each posting is its own instance (ADR-0127); never assume
  it is 1, or small.
- **Quest line** — what an NPC says about one quest, kept in its definition: the **offer line**
  (the giver, offering it), the **turn-in line** (the turn-in NPC, when it is ready) and the
  optional **in-progress line** (the turn-in NPC, before it is), plus a **talk line** on each
  `npc_talked` objective (the NPC it names, when the player speaks to them about the quest; the
  client reports the talk as the player reaches its last page). Each is one passage or several
  **pages**, shown one at a time; the golden carries every one as its list of pages. Not the NPC's own dialogue, which is the
  client's.
- **Available** — said of a quest a character could accept now: it has a definition, the character
  has no quest state for it, and every prerequisite holds (a board quest: FS-S7HGK R9). A quest that is not available is never
  sent to the client.
- **Quest list** — what the server sends a connection about its character's quests: each held
  quest's state and progress, the ids of the available ones, (`board_done`) the board quests
  done in the current board period of their own cadence, and (`board_rollovers`) the next daily and
  weekly rollover moments. Sent at a seat and after a quest
  command; never in the tick snapshot.
- **NPC id** — an NPC's stable identifier in map data and on the wire, apart from its display name
  and its function. Quest definitions name NPCs by it.
- **Tracker** — the quest module's in-memory copy of a seated character's objectives and progress,
  the thing that counts on the tick. Loaded when the character is seated, saved back, dropped when
  they leave.
- **Quest item** (FS-JSMBB, ADR-0126; locked 2026-12-11, not built) — something a quest has the
  character carry, **derived from the quest's state and progress**, never an item: no item
  instance, no table, nothing in items-service, the bag or the stash. It cannot be used, traded,
  stored or destroyed; it goes with the quest's abandon or turn-in. Two kinds:
  - **Delivery item** — given on accept, carried until the quest step that **delivers** it
    (`delivers`, a talk objective) is met.
  - **Collected item** — the count of a kill objective that **collects** it (`collects`); its
    progress is how many are carried.
    The objective's **source line** (`source`) says where the item comes from.
  *Avoid* "quest loot" and "quest drop": nothing lands in a **drop pile**.
- **Collect chance** (`chance`, FS-JSMBB) — the chance a kill that matches a collecting objective
  raises it by one, rolled once per player credited with the kill who holds the quest. **Never
  "drop chance"**: that is a kill's loot chance, which the **floor factor**, a **blessing** and the
  **party bonus** scale; none of them touch a collect chance.
- **Board quest** (FS-S7HGK, ADR-0127; locked 2026-12-11, not built) — a quest whose giver is the
  **notice board**; it is turned in there too. The board's **pool** is every board quest. Unlike
  every other quest it may be done again: once per **board period**, each posting a fresh instance
  whose completion number is that period. It may use every objective kind and `in_order`, but no
  quest prerequisites; its **level range** is its tier. A town **commission** in the player's words;
  in code it stays a board quest. Its board periods are those of its **cadence**; one not turned in by
  its rollover is **withdrawn** (ADR-0128).
- **Poster** (`poster`) — the NPC who pinned a board quest's notice, shown as "Posted by <name>". A
  board quest with none is a plain notice, the town's own. Not its giver (always the board) and not
  its turn-in NPC.
- **Rarity** (`rarity`, FS-S7HGK §Change: The notice board window; locked 2026-12-12, built by
  I-S7HGK-18) — a
  board quest's authored grade, `common`, `uncommon`, `rare`, `epic` or `legendary`, lowest first: how
  hard the commission is and how well it pays, for the player to read at a glance. Required on every
  board quest, refused on any other. Display data only: the server checks it at startup and writes it to
  the golden, and nothing else reads it; the **posting**'s draw never weighs it. Not an item's
  **rarity tier** (items-service: Normal to Fabled), whose names differ; the client colours both alike
  (game-client's **notice rarity**). Never "difficulty" in code: a **level range** is a board quest's
  tier.
- **Summary** (`summary`, the same Change) — a board quest's one line of at most 60 characters saying
  what the commission asks, written on its notice in the client. Required on every board quest, refused
  on any other, refused over 60 characters or with a line break. Not its **description**, which the
  log and the details read.
- **Level range** (`min_level`, `max_level`) — the levels at which a quest can be available, both
  inclusive, 0 meaning no bound. `max_level` is FS-S7HGK's, for any quest.
- **Commission kind** — what a board quest asks, read from its first objective: `delivery`,
  `collect`, `kill`, `errand` (a talk), `climb` (`floor_passed`) or `wager` (`run_escaped`). Used
  only to keep a day's posting varied; never stored, never sent.
- **Board period** — one span of the board's rotation, from one **rollover** to the next, numbered
  from the Unix epoch, per **cadence**: a day from 00:00 UTC+8, or a **weekly period** from Monday
  00:00 UTC+8 (the offset, zone and length of each are tunables).
  The **period number** names a board quest's instance in its reward keys. *Avoid* "rotation" for
  it in code: rotation is a sprite's turn.
- **Rollover** — the moment one board period ends and the next begins, daily or weekly (the
  **weekly rollover**, Monday 00:00 UTC+8). Each pod withdraws its seated players' ended board quests
  and sends each their own fresh **quest list**. Nothing is scheduled or stored: every pod reads it
  from its clock. A held board quest's rollover is the end of the period it was accepted in.
- **Posting** — the board quests the notice board shows one character in the current board period:
  three drawn from the board quests whose level range holds the character's current level, by the
  period number and the character's id alone, the same on every pod, no two of one commission kind
  while another is left. A **posted quest** is one in it. Only a posted quest can be accepted; a held
  one stays held until its own rollover, when it is **withdrawn**. Each cadence has its own posting:
  the daily posting (three) and the **weekly posting** (one), drawn alike. Not a marketplace **listing**,
  which the client also calls "posted"; never "pinned" (the client's *avoid* for a tracked quest) and
  never "notice" alone (a screen line).
- **Cadence** (`cadence`, FS-S7HGK §Change: Board quests expire at the rollover; weekly quests) — how
  often a board quest is posted anew: `daily` (the default) or `weekly`. It picks the board periods
  that number the quest's instances and the posting it is drawn into. A **daily quest** and a
  **weekly quest** are board quests of those cadences; never a cadence on any other quest. A quest
  that changes cadence ships under a new id (its periods would renumber).
- **Weekly period** — a weekly board quest's board period: seven days from Monday 00:00 UTC+8. Its
  number is about a seventh of a daily period's; both are completion numbers, of different quests.
- **Withdrawn** (withdrawal, ADR-0128) — what becomes of a held board quest at its rollover: in
  progress, its row is deleted with its progress and quest items; ready to turn in, its pay is sent in
  a **withdrawal letter** and its row deleted, unless its **reward was attempted**; paying out, left
  to finish. From its rollover no fact
  counts toward it. Run at the rollover push and, for a character not seated then, at their next
  load. Not **abandoned** (the player's command) and not **given up** (an owed reward never paid).
  *Avoid* "expired" in code for the quest: a mailbox letter expires, a withdrawn quest does not.
- **Reward attempted** (`reward_attempted_at`, ADR-0129) — a ready quest a turn-in has marked before
  calling any service for its reward. A call of unknown outcome may have landed, so it is never
  **withdrawn**: it stays held, ready to turn in, past its rollover, until the player turns it in and
  the same reward keys pay it once. Cleared only by taking the quest again.
- **Withdrawal letter** — the mailbox letter a ready board quest's whole quest reward is sent in when
  it is withdrawn: "Withdrawn: <quest>", gold and item templates claimed under the mailbox's own key
  (no `credit_key`: no reward call was ever made), never expiring, requested through the outbox in the
  transaction that deletes the row, under an id derived from the quest's reward key. Not **mailed**
  owed gold (ADR-0124), which carries the quest's credit key. Always "mailbox letter" or "withdrawal
  letter": a bare "letter" in game-service is a pod-inbox letter.
- *Not a quest:* the mercenary's **contract** and its **Mark** (FS-4EC7Z) are an encounter with its
  own rules. *Avoid* "contract", "mission", "task" and "bounty" for a quest.

### The message hub (the other `hub`)

- **Message hub** — the central WebSocket dispatcher (`messageHub.Run`). Owns which connection's
  messages reach which world, and fans a world's broadcasts back to that world's clients only.
  Always written in full to keep it apart from the HUB world.
- **Connection** — one client's WebSocket to one pod, held across any number of world switches on
  that pod and replaced only by a handoff. Never assume connection and world are the same
  lifetime, nor that a player keeps one connection from queue to run.
- **Held token** — the member's own access token the pod keeps on their record, to read their gear
  from items-service as them when a world seats them. Set at the handshake, replaced by a reconnect
  or by a **renewal** (`renew_token`) carrying a validated access token for the connection's own
  member (FS-ZPX58 §G, ADR-0067). Never logged. A stand-in until a service credential exists
  (I-GV8WN-11).

### Pods (FS-K2HKP)

- **Pod** — one running game-service replica. **pod** is the code's word (`podID`, `PodID`);
  **replica** is fine in prose about scaling. Both mean the same process, never a Kubernetes
  concept beyond that.
- **Pod id** — the pod's identity (`POD_ID`), the key for its liveness and its match-start
  channel. Opaque; never parsed.
- **Pod address** — the WebSocket URL that reaches **this exact pod** (`POD_ADDR`, `podAddr`). Sent
  as `addr` in `world_handoff`. A load-balanced address is wrong here, since it may land on another
  pod.
- **Pod liveness** — the `pod:alive:<podID>` key a pod refreshes about once a second with a 3s
  TTL, and deletes on graceful shutdown. A pod without one is treated as dead: its queued players
  are dropped at pop. Liveness, not a cleanup sweep, because a crashed pod never cleans up.
- **Host pod** — the pod a match's run lives on. Currently the pod of the first popped player.
  Every matched player ends the match connected to it, and returns to *its* HUB world. For a
  party entry the host pod is simply the **leader's pod**, since the whole party has travelled
  there. (A party has no pod of its own: ADR-0037.)
- **Holding pod** (FS-MCYWK) — the pod a player is **present** on (seated, or within its
  reconnect grace), as the **presence index** names it. At most one at a time. Not the host pod:
  a player is held by the host pod only once they arrive there.
- **Landing pod** (FS-MCYWK) — whichever pod the load balancer put a new connection on, before
  any pod has decided anything about it. It may or may not be the holding pod. Only a fresh,
  plain connection has one in this sense: a handoff's arrival goes to the pod address it was
  sent to, never through the balancer.
- **Redirect** (FS-MCYWK) — the landing pod's answer to a connection whose player is present on
  another live pod: it sends one `world_handoff {addr, reconnect: true}` (no `session_id`, no
  `hub`) and closes the socket, having created nothing for them. The client then reconnects to
  `addr`, break-before-make, and the holding pod's own in-place reconnect puts them back where
  they stood. **Not a handoff**: a handoff is make-before-break and the old socket carries a
  player; the landing pod's carries nobody. Decided at the WebSocket handshake, before any
  record exists.
  - **Redirected connection** — one the client opened because a server directed it there,
    marked `redirected=1`: the connection a redirect sends it to, its one fallback to the shared
    address, and a travel's hub handoff connection. Never redirected again; seated where it
    lands.

### Matchmaking (FS-K2HKP)

- **Queue** — the global Redis list (`queue`) of player ids waiting for a match, shared by every
  pod. Not per pod.
- **Queue entry** — what the queue knows about one queued player, held in the `queue:entries`
  hash: their pod id and their character in play. The queue list carries only ids; the entry
  carries everything else.
- **Match start** — the message (`MatchStart`) a pod receives on its own `matchstart:pod:<podID>`
  channel. It comes in two **steps**, in order:
  - **`create`** — matcher to host pod only: build the run from these players.
  - **`handoff`** — host pod to each other involved pod, after the run exists: send these
    players to the host. Never sent by the matcher, so no player can be told to move before
    the run expecting them exists.
- **Session id** — the run's one id, minted when the host creates the session and named
  `session_id` on the wire. There is no separate run id or match id; do not introduce one. The
  one exception: a field visit's settlement carries its **visit id** as `session_id`.

### Seats (FS-K2HKP)

- **Seat** — a matched player's place in a run. A local player's seat is claimed at creation; a
  handoff player's seat is held for them until they arrive or it is released. Membership, not a
  position (see *arrival slot*).
- **Expected player** — a handoff player whose seat is held but not yet claimed. In code, an entry
  in the session's `playersPendingConnection`; the entry, not the arriving connection, carries
  the character they are seated as. Once seated, no longer expected.
- **Seat release** — dropping every unclaimed seat once `SeatReleaseAfter` (15s) has passed since
  the run was created; a later arrival for one is refused. If nobody is in the run at that point,
  the run is shut down. Checked in the tick; nothing waits on it.
- **Arrival slot** — a reserved spawn position in the spawn formation, kept for a handoff player
  so they stand with the others. A *position*, unrelated to whether they hold a seat; a run with
  none left spawns the arrival elsewhere. ("Formation" here is spatial; it has nothing to do with
  *party formation* below, which is players grouping up.)

### Party (FS-R82NV, FS-NCC9J, FS-BJNYC, FS-XGW7H, FS-V780R, FS-988SM; ADR-0037, ADR-0039)

Before these specs, "party" was loose prose for "the players in a run". It is now a thing with
an id. Use **roster** or **the run's players** for the people a run seats; use **party** only
for the group below. The two coincide inside an instance by rule, not by definition.

ADR-0037 (superseding ADR-0034) moved the party off any one pod. Since I-NCC9J-1 a party's
state is in Redis (`internal/partystore`) and each pod keeps a **party cache**; the remaining
FS-NCC9J slices add fan-out across pods, away and removal, and travel.

- **Party** — a named group of players, one **leader** and up to the configured size (2 now, at
  most 4), that enters instances together and talks on its own chat channel. Its state lives in
  **Redis**, not on any pod; its members may stand on **different pods**, and it outlives any one
  pod. It persists until it empties and is never stored in a database. A player is in at most
  one party. A pod *holds players*, never a party.
- **Leader** — the member who may invite, kick, transfer leadership, set the *loot rule*, and
  start a *party entry*. May be on any pod. The creator at first; a random matched player for an
  auto-formed party. When the leader leaves or is removed, the **earliest-joined** remaining
  member succeeds, at once, even inside an instance. Succession is the one party change an
  instance never locks.
- **Leader's pod** — the pod the leader is connected to *at the moment it is asked*: where a
  member's **travel** goes. It moves when the leader does. Not a home: the party's state is in
  Redis whoever leads and wherever.
- **Party pod** — *retired by ADR-0037.* It meant the one pod a party lived on and every member
  had to be connected to. There is no such pod now; say **leader's pod** for where travel goes,
  and **party cache** for a pod's copy of a party. (Still the right word when reading FS-R82NV's
  same-pod build.)
- **Party cache** — a pod's in-memory copy of the parties of the players it holds. Reads
  (frames, panel, party chat audience, field loot allocation) come from it, so the hub loop and a
  world's tick never wait on Redis; writes always go to Redis. Kept current by party letters and
  re-read from Redis on each refresh. Never the source of truth: a stale cache can change what is
  shown, never an outcome.
- **Travel** — a member moving themselves to the village (hub world) of the **leader's pod**, by
  a hub handoff they trigger from the button beside the leader in the party frames, only while
  standing in their own village. The only way party members gather on one pod. Not a world
  switch: a field is still entered by walking in from the same pod's village (ADR-0030).
- **Let go** — what the pod a member travels from does as it sends the handoff: it takes them out
  of the **presence index** and will not hold their old socket for the reconnect grace, so nothing
  routes them back. They stay **present** on that pod, and told their party, until the socket
  closes. **Taken back**: still there on that socket once the handoff's 15 s pass, and found on no
  other pod, so the travel did not take them; they are in the index again.
- **Hub handoff** — a handoff (same mechanic: new socket to the pod address, old one dropped)
  whose destination is a pod's hub world instead of a run: the client enters that hub with
  `enter_hub` once the new socket opens. Used only for a member's **travel**. No longer used on
  invite acceptance. Never used for fields (ADR-0030). Not the **redirect** (under *Pods*), which
  shares the `world_handoff` message but is no handoff.
- **Presence index** — the Redis lookup from a character name, or a player id, to
  `{player id, pod id, pod address, world}`, for **every connected player with a character**, in any world.
  Written by the pod that holds the player, kept alive by TTL, deleted when they leave. Answers
  "is this player online, and where": invites, party fan-out, reconnects and whisper (FS-KCQ06)
  use it. A name with no entry is **offline**. Not a friends list and not a history. A lookup
  query shaped like a uuid is always read as a player id, never a name, so a whisper or invite can
  name a player by id, and a 32-hex-character name can't be found by name (FS-KCQ06, accepted).
- **Pod inbox** — the Redis channel `pod:<podID>:inbox` each pod subscribes to for **letters**
  addressed to one of *its* players from another pod: an invite, a **party update** (which also
  carries the party, versioned, for that pod's party cache), a party notice, or a **party chat
  letter** (`party_chat`: one stamped party chat line and the players there it is for, FS-XGW7H),
  or a **whisper letter** (`whisper`: one stamped whisper and the one player it is for, FS-KCQ06).
  Every letter is at most once. Rides the same
  Redis client and subscriber → hub-loop shape as world chat. Distinct from the **match-start
  channel**, which carries run coordination, and from the chat bus, which carries chat lines. (In
  code, the *courier* is the part of the party registry that sends and reads these letters.)
- **Seated / present** — a player is **seated** on a pod while connected to it and standing in one
  of its worlds: whom it answers by name directly, and whose parties its party cache keeps. A
  player is **present** on a pod while seated there *or* within its reconnect grace: who the pod
  writes into the presence index, and who hears a party update there. "Held" on its own is not
  a term: say seated, or present for the wider sense. The one compound kept is **holding pod**
  (under *Pods*), the pod a player is present on. A player seated on a new connection is read afresh: the pod does not know
  their screen. (Not a **seat**, which is a place in a run.)
- **Shown party** — what a pod last queued for a seated player's connection as a party update: a
  party at a version, or no party. The pod's own record, not something the client reports. After each
  re-read the pod **reconciles**: every player whose shown party differs from what its party cache
  now holds is sent the cache's (reason `sync`). How a removed player whose letter was lost learns
  it (FS-NCC9J R21a).
- **Party invite** — a request from a party to a named player to join, sent by its leader, found
  through the presence index and delivered through the target's pod inbox, wherever they stand.
  It is the party's, not its sender's: it stands through a change of leader, and its answer goes
  to whoever leads now. While open it is a **reserved slot**. Pending until accepted, declined,
  expired (60 s), or **gone** (its party ended first; an accept then hears `party_gone`).
  **Accepting makes the player a member where they stand**, on any pod; nobody moves.
- **Reserved slot** — an open invite counted against the party's size with its members, so the
  party refuses invites beyond its free places and an accept always fits. Freed when the invite
  is declined, expires or is gone. (The client draws it as a skeleton row in the party frames.)
- **Away** — a member whose party record has gone 40 seconds without a refresh, about 30 seconds
  after they dropped (any drop, by design not at once; a drop under 30 seconds never shows it).
  Still a member; removed, with succession if they led, once the record expires after **5
  minutes**. Distinct from **offline** (no presence entry at all).
- **Party entry** — the leader, standing at an instance's gate, taking the whole party into that
  instance. Requires every member in the leader's world on the **leader's pod** (gathered there by
  travel, not at the gate); then a *ready check*; then the run is built from the party exactly as
  `start_solo` builds one for one player, and members are world-switched in. No handoff at entry,
  because everyone has already travelled.
- **Ready check** — the pending request a party entry sends every other member: accept within
  30 s or the entry is cancelled and the party told who declined or timed out. Same shape as an
  invite (sent, awaited, expired), different question.
- **Matched party** (also *auto-formed party*) — the party the host pod creates from **every**
  matched player, local and on other pods, on a random match (`find_game` → `MatchStart`),
  **before it creates the run** and before anyone enters the tower: so matched strangers are a
  party too, leader at random among the **local** players, no invites. If any matched player
  already has a party, the match is **cancelled**: no run, and everyone is told to queue again. A late arrival is entering, not
  joining; one who never connects or closes the tab is a disconnected member, host or not. It
  carries the **matched origin**, which is what sets its lifetime apart: a member leaves it on
  **leaving the run** (dying and leaving, escaping and leaving, leaving early, their reconnect
  grace running out, or their seat being released before they arrived, at which point they count
  as dead), and it ends when its last member leaves. It never outlives its
  run (ADR-0039, FS-988SM). A member who stays to watch after dying or escaping is still a member.
  The opposite is a **pre-formed party** (made by create and invite), which persists after a run.
  A solo run is *not* a party: "every run is a party" is parked (FS-BJNYC Out of Scope).
- **Instance lock** — while a party is inside an instance, leave, kick, transfer and loot-rule
  changes are refused. Disconnecting keeps the run's existing reconnect grace; only when it runs
  out does the player count as dead for that run. A pre-formed party's member remains a member
  regardless; a matched party's member leaves it on leaving the run (FS-988SM).
- **Loot rule** — the party setting that says whose bag a pickup lands in: **random allocation**
  (default; a random living, un-escaped member, redrawn if their bag is full) or **picker keeps**.
  A closed set that later rules extend. Chosen by the leader, locked inside an instance. It
  changes who *receives* a pickup, never what drops or who may click it; drops and coffers stay
  single-copy. Distinct from the field's *killer-first window*, which reserves at drop time.

### Classes and abilities (FS-8AY7S, FS-MAMHR, FS-JTNPR, FS-04EEA, ADR-0030)

- **Roll** (FS-7P736) — a delver's dodge: on `roll {dir_x, dir_y}`, a fixed 200 px tumble over 20 ticks (2/3 s, 300 px/s), swept against walls, through bodies, untouchable while **rolling**; then a 3 s **roll cooldown** (`current_player.roll_cooldown`). Free, no class resource. Refused in the hub, taken in every other world (ADR-0118). Not an ability: it has no attack row and no class.

- **Class** — a character's archetype, by its server id: `warrior`, `mage`, `archer`, `mercenary`
  (FS-MAMHR). The id is the term in code and on the wire. Display names belong to game-client:
  the screen and the art say other things (the warrior is drawn from the *knight* sheet, the mage
  from the *wizard* sheet).
- **Ability** — a class skill a delver casts that is not a left-click attack. A class has two:
  its **class ability**, the right-click one every character has (`dash` (warrior),
  `triple_fireball` (mage), Shadow Shot (archer), the parry stance (mercenary)), and its **tree
  ability** (below), once earned. A bare "ability" means the right-click one, as the code already
  does (`AbilityComponent`, `ability_cost`, `ability_cooldown`); write **tree ability** for the
  other, never a bare "ability". Not every `cast_skill` is an ability: left-click attacks
  (`slash`, `arrow`, `fireball`, `cut`) go out as `cast_skill` too. On the wire, *skill* is the
  message and *ability* is the role.
- **Tree ability** (FS-04EEA, locked, not built) — a class's second ability, granted by holding
  its passive tree's ability node and cast with key 3: **Earthbreaker** (warrior), **Blink**
  (mage), **Arrow Rain** (archer), **Settle the Debt** (mercenary). One per class, named in the
  class config beside the class ability. Resolves like every cast (cooldown, cost in the class
  resource, ADR-0030); a cast by a caster without the node is refused as an unaffordable one is.
  On the wire, `tree_ability_cooldown` and `resource.tree_ability_cost` (FS-Q18Q3). Not a monster
  ability.
- **Class book** (FS-X2CMM) — a class's set of **pages**, by class id, held in the class config
  beside the class ability and the tree ability: the mage's **Spellbook**, the archer's **Hunter's
  Journal**, the mercenary's **The Ledger**, the warrior's **Scars**. The book names are display
  (game-client draws them); the server knows a book only as its class's page table. Every world but the hub (ADR-0118):
  a cast of a page in the hub is refused; fields, interiors and runs take it. Outside a run,
  **Recall** pulls only the caster's party members in the caster's world, and is refused when the
  session does not know the caster's party.
- **Page** (FS-X2CMM) — one entry of a class book: a **book ability** with the level it unlocks
  at, its **target kind**, its **cast time**, its cost in the class resource and its cooldown.
  Unlocked by character level alone (no tree points); the level is checked on every cast. The
  14 pages by id: mage `witchlight`, `far_hand`, `levitate`, `binding_glyph`, `recall`; archer
  `trackers_eye`, `brew`, `call_the_hound`; mercenary `pick_the_lock`, `strike_a_deal`,
  `take_a_contract`; warrior `heave`, `hardened`, `long_night`. The warrior's pages are **scars**
  and their screen names carry it ("Scar of the Gate (Heave)", "Scar of the Pit (Hardened)",
  "Scar of the Long Night (Last Stand)"). **Collides**: *Last Stand* is already the Guardian's
  saving rule (`LastStandSpentComponent`, FS-E1ZDG), so the page's id and its code are
  `long_night`, never `last_stand`; write "the Long Night" for the page.
- **Book ability** (FS-X2CMM) — what a page casts. Goes out as `cast_skill` with the page id as
  the skill id, and resolves like every cast (ADR-0030): refused when locked, in the hub, on
  cooldown, short of cost or out of range, with no effect, no cost and no cooldown. Parallel to
  **tree ability**; never a bare "ability". Does not start the **pin** and is not shortened by
  attack speed.
- **Target kind** (FS-X2CMM) — what a page is aimed at: `ground` (a point within range), `ally`
  (a living teammate, or the caster where the page allows self), `interactable` (a Spire entity
  within range), `self`, `none` (casts on the click). The client arms its reticle by it; the
  server checks the target against it.
- **Cast time** (FS-X2CMM) — the wait, counted by the server, between a book ability's accepted
  cast and its effect. The caster is **casting** while it runs. Moving or taking damage **breaks**
  it: no effect, no cost, no cooldown (the FS-MQYEX rule). Cost and cooldown are taken when it
  completes. One cast at a time: a second page cast while casting is refused. Not a wind-up (a
  monster's) and not the pin.
- **Book cooldown** (FS-X2CMM) — a page's own cooldown: per run, reset at run start, kept across
  floors, sent to the owner beside the other cooldowns (FS-Q18Q3). **Once per floor** resets on
  climbing; **once per delve** never resets inside the run. Outside a run no world switch is a
  floor change: the book's cooldowns and uses, and the roll cooldown, cross a gate with the carried
  body (FS-X2CMM `§Change: Owner review 2026-12-06` OR4).
- **Rune** (FS-X2CMM, Binding Glyph) — the 1.5-cell mark the Binding Glyph page lays on the
  ground for 30 s; the first three monsters to cross it are held as by a **stun**. Write "rune"
  for the thing on the floor, "Binding Glyph" for the page; game-client's *line glyph* is an icon
  term and unrelated.
- **Book effect** (FS-X2CMM) — a thing a page leaves standing in its world (a run, a field) for every player there to see:
  a witchlight, a rune, a draught, a hound. Its own entity (`BookEffectComponent`, kind, time
  left, caster), never a delver or a monster; gone at its time or on a floor change (in a field
  it outlasts its caster's world switch, but the hound goes with the switch). On the wire,
  `book_effects`. FS-X2CMM R34 calls them "world effects"; in code and here, *book effect*.
- **Witchlight** (FS-X2CMM) — the drifting light the page of that name sets down for 20 s; lifts
  fog within 3 cells of it for the party.
- **Draught** (FS-X2CMM, Brew) — the drink the Brew page sets down; any delver drinks it by
  interacting. Heals over time; lasts until drunk or the floor ends. Not a **health potion**
  (carried, key 1).
- **Hound** (FS-X2CMM, Call the Hound) — the archer's summoned beast, a **wolf** to players (FS-X2CMM §Change: The archer's wolf: the page reads *Call the Wolf*; every code, wire and file name stays *hound*): an ally entity for 40 s that
  fights monsters. Not a monster and not a delver: monsters may strike it, it never counts toward
  a floor's clear or a party's roster, and it leaves no body.
  It holds a pressure plate as a delver does (its own body kind, which weighs). It **bays**: every
  few seconds it calls at the nearest shut secret door, or seal piece or tripwire whose ambush has
  not woken, within 6 cells (the **hound's bay**, a point on its wire entry). A bay reveals nothing.
- **Revealed** (FS-X2CMM R49, FS-4EC7Z §D R14) — a trap or secret door the party was told of rather
  than came upon: by a page (Witchlight within 3 cells, Tracker's Eye within 10 of the archer) or the
  Cutthroats' tip. Always detected as well; sent as `revealed: true`. *Avoid*: "revealed" for a plain
  detection.
- **Afloat** (FS-X2CMM, Levitate) — the 8 s state of a delver the Levitate page lifts: cannot
  attack while it runs; walks over a chasm's pits and fires no trap. Ending over a pit, the delver
  is set down on the nearest bank the pit reaches (else the nearest walkable cell).
- **Hardened** (FS-X2CMM) — the 10 s self state the Scar of the Pit sets on the warrior: traps deal
  them nothing and no poisoning takes hold (a poison already running runs on).
- **Long Night** (FS-X2CMM) — the 6 s self state the Scar of the Long Night sets: monsters within
  5 cells turn on the warrior, who takes 30% less damage.
- **Stun** (FS-04EEA; FS-X2CMM) — server state on a monster, applied by Earthbreaker and by a Binding Glyph's **rune**: while it runs the
  monster neither moves, strikes nor starts a wind-up, and a wind-up in progress ends with nothing
  landing; its cooldowns keep counting. A second stun takes the longer, never stacks. On the wire,
  monster `action: "stunned"`. Delvers are never stunned.
- **Volley** (FS-04EEA) — one of an Arrow Rain's five timed falls of arrows into its circle, 0.3 s
  apart; each hits every valid target inside the circle at that moment. **Collides twice**: a
  Wight Archer's `volley` is a **monster ability** (three fanned bone arrows, FS-C8VM7), and the
  mage's triple fireball is called "the volley" in the Wide Volley kicker. Write "Arrow Rain
  volley" or "monster volley" where either could be meant, and "triple fireball" for the mage's.
- **Class resource** — what a class's abilities cost (the class ability and the tree ability):
  **mana** (mage), **stamina** (warrior, archer), **parry charges** (mercenary). One per class.
  Only abilities spend it; left-click attacks are free. Replaces the shared mana pool every class
  had before FS-8AY7S. On the wire the kinds are `mana`, `stamina` and `parry_charges` (never bare
  `parry`).
- **Mana** — the mage's class resource: a big pool that regenerates slowly. "MP" is old HUD
  shorthand, not a separate term.
- **Stamina** — the warrior's and archer's class resource: a small pool that regenerates
  quickly.
- **Parry charge** — the mercenary's class resource: a count from 0 to its max (3; 5 for a
  Sellsword, FS-E1ZDG), gained one per parried strike and never regenerated. Kept until spent, carried across floors, lost on death. **Always
  say "parry charge", never just "charge"**: in this service *charge* already means the warrior's
  dash in flight (`DashComponent`, "a charge in flight").
- **Parry stance** — the mercenary's ability: a short window, opened on the tick its cast
  arrives, in which a monster strike that lands is negated and grants a parry charge.
  Server-authoritative (ADR-0030's exception).
- **Whiff lockout** — the 1.0 s, timed from the close of a parry stance that caught nothing,
  during which it cannot be raised again. A stance that parried starts none.
- **Riposte** — the cleave the mercenary's next left-click becomes once they hold 3 parry
  charges: a wide front arc that hits every enemy in it and spends all three. **Riposte armed**
  is the state of holding 3 parry charges with the riposte not yet thrown. The riposte has no
  skill id: the client sends `cut`, and the server arms it from the parry-charge count. A
  Duelist's arms at 2 and spends 2; a Sellsword's never arms (FS-E1ZDG).
- **Cut** — the mercenary's left-click: a narrow sword cone scaling on the mean of Strength and
  Agility (FS-MAMHR). Not the warrior's `slash`.
- **Shadow Shot** — the archer's ability: one slow, heavy projectile. The client draws the hold
  to aim; the server only sees the release (ADR-0030). The skill id stays `shadow_shot` for every
  archer; game-client shows it as **Heavy Shot** to all but a Shadow Ranger (FS-E1ZDG).
- **Resolved cast** — a cast the server acts on: skill id plus target point, judged on the tick
  against cooldown and cost. Aiming, holding and wind-up before it are client presentation and
  never reach game-service state (ADR-0030).
- **Pin** (attack pin; FS-JS7C8 §Change: Attacking pins the attacker) — the
  short window after a player's attacking cast resolves in which they cannot move or attack: the
  movement system does not walk them (the direction they hold is kept, so they walk on in it as the
  pin ends), and every cast but the parry is refused as if on cooldown. One length for every kind (0.6 s), shortened by worn attack speed. Started by
  every attack row a player casts except the dash; never by the parry, which also works while
  pinned; never by or on a monster, and a monster's hit neither ends nor extends it. Never on the
  wire: the client tracks its own from the casts it sends. A player is **pinned** while it runs.
  Not a cooldown: a cooldown gates one kind's next cast, the pin holds the whole body. Not a fixed
  resident: an NPC is never "pinned". Code: `AttackPin` (was `AttackSlow`).
- *Retired:* **attack slow** (FS-JS7C8 §C) — the slower walk the pin replaced. Do not use the term in
  new prose.

### Races (FS-KHVYR; locked 2026-11-29; server side built da8ff450..e430193f, not yet tested on the owner's stack)

Built: the race table and the catalogue read, create and read with the backfill, the bonus at
seating, the broadcast.

- **Race** — a character's people, picked at creation and fixed forever: `human`, `orc`,
  `dusk_elf`, `erfanthan` (fixed ids, text slugs like `class_id`). character-service's race table owns
  the races, their bonuses and their lore; game-service never keeps its own copy, it takes the
  bonus with the character it seats. Not a **class**: race is who you are, class is what you
  fight as. Every character has one; one created before races is a `human`.
- **Race bonus** — the flat attribute points a race adds to the class base **once, at seating**
  (Human +1 to all four; the others +5 across two). Not grown with level, so it is not
  `ClassGrowth`, and not a **passive bonus**: the tree's is held apart in
  `PassiveBonusComponent`, the race's is part of the base. *Avoid*: "racial", "race stats".
- **Gender** — `male` or `female` on every class. It picks the body build the client draws and
  nothing else: no stat, no rule reads it. Carried in the state broadcast only so others' clients
  draw the figure right.
- **Appearance** — a character's hairstyle, hair colour and skin shade: three picks inside the
  race's ranges, fixed at creation. game-service only carries it in the broadcast; it is
  presentation. *Avoid*: "look" (a look is a specialization's re-dressing, FS-1J1CB) and "skin"
  alone.
- **On the wire** — `race`, `gender` and `appearance {hairstyle, hair_colour, skin_shade}` on
  `current_player` and every `other_players` entry, taken from the seated character, never from a
  client; all three absent for a character in play with no race (`omitempty`). The race bonus is
  never on the wire: it is already in the body's attributes.

### Passive tree (FS-8RZ51, ADR-0082, ADR-0083; tree v2 locked 2026-11-22 in §Change: Tree v2, not built)

character-service owns the ranks and has no CONTEXT.md of its own, so its share of these words is
here. The tree's definition and spend rule are one package, `game-server/common/passivetree`.

- **Passive point** — what a level-up gives to spend on the passive tree: one per level-up from 2
  to 19, two at 20, so **20** in all. Earned from level, never stored: level L has earned `L − 1`
  (20 at level 20). Not attribute points (deferred by FS-BDA7X), and not "skill points".
- **Unspent points** — `earned(level) − Σ ranks held` over the nodes the definition knows (a
  retired id costs nothing): derived, never stored (on the wire, `current_player.passive_points`).
  Points may be saved indefinitely; saving never opens a node that is not reachable. Spent only in
  town (ADR-0082).
- **Passive tree** — a class's **graph** of nodes joined by links, the same shape for every class:
  a trunk from the **root**, an upper and a lower fork into two **sides** each, the tree ability in
  the middle and the specialization pair at the end. 39 ranks for 20 points, and the cheapest path
  to a specialization is 10, so a character never fills even the sides it chose. A rank only
  falls at a **reset**. "Tree" alone is fine here; the client's overlay is the **tree overlay**.
- **Reset** (FS-8RZ51 §Change: A reset at the Confessor) — unlearning a character's whole passive
  tree at the Confessor, in town: every rank goes, the tree ability and the specialization with
  them, and every point is unspent again. Whole, never partial. "Unlearn my path" in copy. Not
  "respec" in code or prose.
- **Reset price** — what a reset costs: `passivetree.ResetPrice(held)` = **points spent** ×
  `ResetGoldPerPoint`, in whole gold, the server's word. The rate is 1. Points spent
  (`passivetree.Spent`) is one for every rank of every node the tree knows, the tree ability and
  the specialization included; the level is no part of it. Worked out from the HUB world body's
  ranks by one price function, which both the frame (`passive_reset_price`) and the reset's check
  read, so the price shown is the price checked. Every send is priced afresh, once (ADR-0112).
- **Reset id** — the UUID the client mints for one offer of a reset and sends with every press of
  it; character-service's idempotency key for the reset, and the root of the wallet key
  `passive-reset:<character id>:<reset id>`. Every log line of a reset carries it.
- **Refund** — the idempotent wallet **Credit** that gives a reset's debit back, under the same
  key, when the reset certainly failed after the debit, or when character-service answers that it
  cleared nothing (`cleared` false, now or as recorded for a known **reset id**). A re-send of the
  same id tries a failed refund again only for a stale record (FS-8RZ51 § Change: Reset price by points spent, P7, P10). Never for a reset whose outcome is unknown: that one
  re-reads the ranks from character-service instead (a **re-sync**).
- **Node** — one place in a passive tree, id `<class>.<slot>` (`warrior.ua1`, `mercenary.t6b`):
  the slot, never the node's name, so a rename never strands a saved rank. Slots like `t2a` or
  `t6b` are permanent labels left from the six-tier shape, not tiers. Its **kind** is traversal,
  kicker, ability or specialization. A class's nodes are only its own. A shipped node id is
  permanent: never renamed or given fewer ranks, and a retired id is never reused.
- **Traversal node** — a 1-rank node that carries a character across the tree, the same four in
  every class: **Vitality** (flat max HP), **Might** (the class's **primary attribute**: Strength,
  Intelligence, Agility; the mercenary's Strength and Agility), **Haste** (attack speed),
  **Fleetness** (move speed). Its bonus sits beside the character's stats like worn gear's. Not
  a "filler" (retired) and not a "basic passive" in prose.
- **Link** — a node's `requires`: the nodes it is reached from, **any of** them held at rank ≥ 1.
  The root has none. The links are the tree's only connection rule; there is no "points spent"
  gate. "Requires" in code, "link" in prose and on the overlay.
- **Reachable** — a node whose link is held and whose **level gate**, if it has one, is met (the
  tree ability's level 10, the specializations' level 20). Refused otherwise as "not reachable
  yet" (`PASSIVE_TIER_LOCKED`, the code kept from v1). The client draws it **closed**.
- **Exclusive group** and **side** — a node may sit on one side of one group (`exclusive {group,
  side}`): `upper`, `lower` and `spec`, each with sides `a` and `b` today. A group may have any
  number of sides. A side is **taken** once any of its nodes is held.
- **Locked side** — every other side of a group once one side is taken: for good, never reachable
  again (`PASSIVE_SIDE_TAKEN`). The client draws it **locked**, with a lock mark. Locked is only
  this permanent case. A node merely not reachable yet is **closed**, never "locked". A side is
  named by its **headline** node, its kicker or its specialization.
- **Rank** — how many points a character holds in one node, 1 to its max (3 for a kicker, 1 for
  every other kind), taken one at a time and in order; on the wire `passive_ranks` (node id →
  rank, nodes at rank ≥ 1). A spend names its **target rank**, which is its idempotency key: a
  target already held is a no-op success. Not a monster's standing (that is **elite**; "rank" is
  avoided for variants) and not game-client's profile **rank** title.
- **Kicker** — a 3-rank node, the second node of each side: R1 and R2 add a stat, R3 adds it again
  **plus** its **kicker rule**, a small rule built only on primitives the game already has (a
  refund, a forced crit, an extra pierce). "The R3 kicker" means the rule; "a kicker" alone means
  the node. Never required: the middle and end of the trunk link from a side's first node.
- **Spend** — taking one rank with one passive point: `spend_passive_point {node_id, rank}` over the
  game socket, checked by game-service and decided again by character-service under a row lock
  (`SpendPassivePoint`). Takes effect at the next seating, except the HUB body, which takes it at
  once (ADR-0082).
- *Retired (tree v2):* **tree tier** (the six rows), **tier gate** ("points spent above"), and
  **filler node** (the 2-rank `t1a`, `t1b`, `t4a`, `t4b`). Do not use them in new prose. "The
  tier-3 node" is the **ability node** (`t3`); "the tier-6 nodes" are the **specialization nodes**
  (`t6a`, `t6b`).

### Specializations (FS-E1ZDG; locked, not built)

- **Specialization** — the strong passive a level-20 character picks with its specialization node, one of
  its class's two, for good: `guardian` / `berserker` (warrior), `spellwarden` / `pyromancer`
  (mage), `hunter` / `shadow_ranger` (archer), `duelist` / `sellsword` (mercenary). Derived from
  the specialization node held, never stored on its own; character-service puts it on the character read,
  game-service seats it and sends it for every player (public, unlike ranks). An unknown id seats
  as none. "Spec" in conversation; not a feature spec. Its **title** and look are game-client's.
- **Last Stand** — the Guardian's: once per floor (once per visit where there are no floors), a
  hit that would take them to 0 HP leaves them at 1 HP with stamina refilled. Only a hit triggers
  it; falling by choice does not.
- **Blood price** — the Berserker's: max HP × 0.67 on the class body (gear and tree on top), for
  +25% attack speed, +10% damage, and a small heal per slash that hits.
- **Arcane Ward** — the Spellwarden's: 25% of each hit's final damage is taken from mana first,
  the rest (and whatever mana cannot cover) from HP. A resource, not an immunity.
- **Spell resistance** — the Spellwarden's 10% less from a magic hit, applied **after** magic
  resistance's mitigation. Not **magic resistance** (the stat and its mitigation): a second,
  later cut. No delver takes magic damage today, so it does nothing yet.
- **Combustion** — the Pyromancer's: a fireball crit on a monster (left-click or triple fireball)
  explodes on every other monster within 60 px for half the crit's damage, magic, unmitigated,
  never a crit and never exploding again. Not the burning trail.
- **Split Shot** — the Hunter's: a left-click arrow that crits a monster fires one **split arrow**
  from it toward the nearest other living monster within 220 px. Shadow Shot never splits.
- **Split arrow** — the projectile Split Shot fires: 60% of an arrow's raw damage, its own crit
  roll, no pierce, never splits. An ordinary `arrow` on the wire.
- Shadow Ranger, Duelist and Sellsword change existing words rather than add new ones: a Shadow
  Ranger's Shadow Shot pierces every target and refunds stamina per monster; a Duelist's
  **riposte** arms at 2; a Sellsword's **parry charge** max is 5, each held one sharpening the cut,
  and it never ripostes.

### Mailbox arrivals (FS-1GZGD amendment 2026-11-04, ADR-0045)

game-service has no mailbox; it only passes on a hint that one changed.

- **Mail arrival** — a message on the Redis channel `mail:arrived`, published by
  notification-service when a mailbox letter is sent: `{"member_id"}` for one player,
  `{"broadcast": true}` for everyone. Every pod subscribes at boot, in world chat's subscriber →
  message hub shape. At most once; anything else on the channel is skipped.
- **`mail_arrived`** — the WebSocket action a pod sends for a mail arrival: to the named player if
  they stand in the HUB world on this pod, or to every player in the HUB world on this pod for a
  broadcast. Never to a player in a run or a field world. No payload; the client asks the
  gateway for the mailbox.
- **Mailbox letter** vs **letter** — here a bare *letter* is a pod-inbox letter (party courier,
  whisper). The in-game mail's letters are always written **mailbox letter**, and game-service
  never holds one; it only requests one, for **mailed** quest gold (ADR-0124).

### Chat (FS-WJGFJ; world chat FS-5SH4G; party chat FS-XGW7H; whisper FS-KCQ06; mute and report FS-4HEG7)

Chat is a relay, not a world concern: a message never enters an ECS world, is never stored, and
is addressed by scope, not by position. Three words here collide with the world vocabulary
above; the rule is to qualify, never to rename.

- **Chat channel** — one of the kinds of talk a message belongs to, carried as a type on the
  message: `area`, `world`, `whisper`, `party`, `trade`. Always written "chat channel" (or the
  qualified form, "area chat", "world chat") because **channel** alone means a field channel
  (ADR-0030) and **Redis channel** means the pub/sub topic. Trade is a reserved type with no
  behaviour yet; a type exists so adding it later changes no envelope.
- **Scope key** — the value that, with the chat channel, names a message's audience: the pod id
  for area, a fixed constant for world, the target's player id for a whisper, the party id for
  party. The pair `(chat channel, scope key)` is the whole address; routing reads nothing else.
- **Area chat** — the chat channel whose audience is **every connection on this pod**, whatever
  world each stands in (ADR-0032). Delivered in-process. "Area" is the player-facing word; it
  does **not** mean a world, a session, or a field channel, and a tower run on the same pod is
  inside the area. Qualify as "area chat" when "area" could read as a place.
- **World chat** — the chat channel whose audience is every player on every pod. Published on a
  Redis channel, delivered by each pod to its own connections. **Not the ECS "world"**: a world
  is a simulation, world chat crosses all of them. Always "world chat", never a bare "world".
- **Party chat** — the chat channel whose audience is the members of one party (scope key = the
  party id), on any pod and in any world, the sender included. Members may be on different pods
  (ADR-0037): the sender's pod reads the audience from its **party cache**, tells the members it
  seats directly, finds the rest with one presence read, and sends each other pod holding any of
  them one **party chat letter** through its pod inbox; that pod hands the line to the players the
  letter names without consulting its own cache. It never touches the chat bus (FS-XGW7H). Always
  open: a sender the cache holds in no party is refused (`no_party`), the channel is never closed
  for them. Replaces ADR-0034's in-process delivery.
- **System line** — a chat line with no sender, carried on a chat channel so it filters with it.
  Rendered as system, never as a member speaking. Distinct from a **chat notice**, which answers
  one sender alone. None is sent yet: party events and loot allocation notices in the party chat
  channel were left out of FS-XGW7H for a later FS.
- **Whisper** — a one-to-one message to one player, addressed by character name and found
  through the **presence index**, on any pod and in any world. The sender's pod delivers it
  itself when the target is seated there; otherwise it sends one **whisper letter** to the
  target's pod inbox, and only that pod delivers it (FS-KCQ06). A name with no presence entry is
  **offline**, and the sender gets one chat notice. Nothing is queued for later.
- **Whisper echo** — the sender's own copy of a whisper they sent, shown as "To Name: …". It
  means the line went out, never that it was read: on the same pod, the target's writer queue took
  it; across pods, the whisper letter was published and at least one pod received it (a receiver
  count above 0, FS-KCQ06 R8a). A line that didn't go out gets `not_online` instead of an echo.
  There is no ack.
- **Item link** — an item shown inside a chat line: a `[Name]` token in the line's text paired
  with an **item snapshot** in the line's `items`, at most three to a line (FS-KBA4Q). The pod
  checks each one's shape, closed sets and sizes and that it pairs with the text, then relays it
  with the line on every chat channel; a line that fails is refused whole (`bad_item_link`).
- **Item snapshot** — the item's data as it stood when the line was sent, supplied by the
  sender's client and rebuilt by the pod from the fields it read. It names no owner, no instance
  and no standing, and the pod never looks the item up: a snapshot is something to read in a tip,
  not server truth about an item. Never stored, never logged (ADR-0033).
- **Chat bus** — the Redis side of chat (`internal/chatbus`): the pub/sub the cross-pod
  channels ride, bytes in and bytes out, knowing nothing about lines. A pod subscribes to the
  world channel at boot and publishes its own world lines to it (FS-5SH4G). Not a store: nothing
  on it is kept (ADR-0033).
- **Relay** — what a pod does with a chat message: receive, resolve the audience from the scope
  key, deliver, forget. The server keeps no history (ADR-0033); "chat history" is a client word.
- **Report** — a player's complaint about one message, carrying its own evidence from the
  client (the message, its neighbours, reporter, reported player, chat channel, time). An HTTP
  call through api-gateway, not a chat message, and not something game-service looks up.
- **Mute** — client-side only. game-service has no notion of a muted player and keeps relaying
  to them; the client hides what it chooses.

