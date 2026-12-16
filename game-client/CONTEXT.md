# CONTEXT — game-client

Ubiquitous language for the **game-client** bounded context. One term per line: **Term** —
one-line definition. Keep consistent with the code and this member's
[`SPECIFICATION.md`](SPECIFICATION.md).

## The client is a translation boundary

game-client is where three vocabularies meet, and it is the only context that holds all three:

- **`Member`** — owned by auth-service. The account. Every `/api/member/*` route, `authStore`,
  and the JWT subject.
- **`player` / `game` / `session`** — owned by game-service's WebSocket protocol. `player_id`,
  `current_player`, `other_players`, `find_game`, `game_found`, `session_id`, `end_game`.
- **The lore vocabulary below** — owned here. It is what the **screen says**.

**The lore layer is presentational and stops at the pixel.** Identifiers, types, stores, REST
routes and WS actions keep their existing names; nothing in this glossary renames a field, an
endpoint, or a wire message. The mapping is written down here so the translation is one
documented hop rather than folklore that each new component re-invents.

This is a genuine bounded-context boundary, not a redundancy to clean up: auth-service has no
opinion about barrows, and game-service has no opinion about what a player is called. The
translation belongs to the surface that renders words.

## Terms

- **Player** — a human who plays Barrowspire, on screen and in code alike, so it needs no
  translation (like **Gold**). Scope is deliberately wide: a player is a player in the hub,
  inside a run, and on the leaderboard, whether or not they have ever entered one. Maps to
  `Member` (REST/auth) and `player` (WS). Not a **character**: a player owns characters and
  brings one into a world at a time; the figure on the canvas is the character, the person
  behind it is the player. Replaces **delver** (retired 2026-10-29: it tied the person to one
  kind of place, the Spire, when runs may lead elsewhere) and **operator** (sci-fi residue,
  removed by FS-SWMNW/FS-W6BP1). Neither is kept as a synonym. "Delver" survives only as a
  **rank** title on the profile (member status 1, beside "Warden"): a rank is a title a player
  holds, not the word for the player.
- **Delve** — both the act of entering a run (*"Delve"*, the primary CTA, replacing "Play") and
  the run itself (*"your last delve"*). The player-facing name for what
  [`SPECIFICATION.md`](SPECIFICATION.md) calls an **escape run** and the WS protocol calls a
  **game** / **session**. All three name one thing at different layers; none of them is wrong in
  its own layer. The Spire's own word: a visit to a field world is not a delve.
- **Field world** — a shared, always-open place outside the Spire where players farm XP and
  plunder with nothing at risk: no queue, and death costs nothing (FS-X2F2H). Two are scoped:
  - **Gentle Meadows** — east of the hub: cozy greens, sparse trees, copses and hedgerows past its
    edge (its **wild edge**, FS-J08ZC; once a horizon, then a flat tint); low-level animals.
  - **Forlorn Fen** (FS-T1V3G) — west of the hub (field id `forlorn_fen`, gate destination
    `fen`): a drowned village of boardwalks, mud banks and black water under a low green-grey
    mist; ghosts and drowned zombies, the mire lurker as its elite, Mother Silt in her stilt hut.
    Drawn by `FEN_LOOK`. It replaced the **Forlorn Forest** (FS-3QHQZ's generated trail), which is
    gone; the `forest` art group stays, resident, and its dead trees dress the Fen.
  - **Dev test room** — not one of the two: a dev-only field for trying builds, drawn as the
    Meadows, whose gate a production build ignores (FS-BDRTJ).
- **Linked fields** (FS-JMQ16, locked 2026-12-05, not built) — field worlds joined to each other by
  gates, so a player walks from one into the next without the town in between. A field may have
  several gates. Each crossing is a world switch the client is told about (`world_entered`), the
  same as entering from the town. Server words: [`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md)
  "Linked fields, interiors and placed enemies".
  - **Interior world** — a dark field world entered by a **door** from a parent field: a castle
    floor, a tomb level; its **stairs** lead to the next floor's world (ADR-0113). Drawn by
    `FieldScene` with an indoor look; outside it is simply black. Not an **interior** (below), which
    is a town building's inside in the same world and scene. Write "interior world" in full: a bare
    "interior" is always the town building's inside.
  - **Hut** (FS-6J5F3 §C) — a walk-in building standing in a field world (Old Mosswick's in the
    Meadows, Mother Silt's in the Fen): the server's town building, drawn as a **house** by the
    same code as the hub's (`townBuildingsOnScene`), roof lifting while a player is inside, with
    its own field dressing kit and no furnishing. Same world, same scene: entering it is an
    **interior**, never an **interior world**.
  - **Way in** — the gate, door or stairs the player last came into a field world by; where they
    reappear after dying there (ADR-0114).
  - **Hidden gate** (FS-R1SG7) — an outdoor field gate the client draws with nothing: no signpost,
    no words, no amber ring. It is found only by walking into it, today only in the Ashmar Sands'
    cleft that leads to Ain Veshan. To the server it is an ordinary gate; hiding is the client's
    look alone. The field map still marks it once its cell is charted, as any gate. Not a **hidden
    room** (the Spire's, behind a secret door and off the minimap), and its gate back is not hidden.
  - **Journey** — one trip through linked fields, from leaving the town to coming back; what the
    server settles, once (ADR-0114). Crossing a gate inside a journey is not a settlement.
  - **Field resident** (FS-6J5F3) — a talk-only NPC living in a field. Always "field resident":
    the client's bare "resident" is the art word (*resident group*).
  - **Field boss** (FS-THHST) — a named boss on a fixed spawn point in a field, long respawn;
    drawn and plated as a boss.
  - **Camp**, **patrol route**, **dormant monster** (FS-THHST) — placed-enemy behaviours, server
    rules: 2-4 monsters round a fire that pull and respawn together; a fixed loop walked before
    aggro; a monster hidden in an object (a sarcophagus) until a player comes near. The client draws
    what the state says; it decides none of them.
- **Gate** — a place in the hub a player walks into to go somewhere (FS-0XMCP). The **Spire
  gate** (north, the tower's entrance) opens the gather / go-alone panel; a **field gate** (west
  trail to the Forlorn Fen, once the Forlorn Forest; east road to Gentle Meadows) takes the player into that field. Once
  FS-0XMCP ships, the storyteller no longer opens the queue: he only tells the story. He is the **Elder** (once the Spirewarden), an ordinary townsman by the spawn.
- **Town** — the hub, as the owner and the lore say it (the Elder: "the town needs heroes now").
  The screen may say town; code keeps **hub** (`HubScene`, `HUB_KEEP_OUT`). One world, not a
  district of it.
- **Arrival** — coming into a place the player was not just in: the town, a field, the Spire's
  first floor, or the next floor up on a climb. Not an arrival: a reconnect or a page refresh back
  into the same place, and walking into a town building (FS-PQ2TW, ADR-0075).
- **Arrival card** — what the screen shows on an arrival: the view dark, the place's name over a
  rule and one line, then the view back and the card burned away to ash (its dust and smoke are
  alternates a play may name). The climb's **floor card** is
  the arrival card of a floor; "floor card" stays the word for that one.
- **Lost connection** — the game socket closing when the client did not let it go: a server
  restart or rollout, a network loss, the browser closing it after sleep (FS-R6EYZ). Not a lost
  connection: leaving /game, a handoff or a redirect (the old socket let go on purpose), or a
  `4001` refusal the client is renewing its way past (FS-ZPX58). In code, `onConnectionLost`.
- **Disconnect notice** — the carved panel a lost connection raises while the player is in a
  world (town, field or run): "Disconnected", one line and **Return to menu**, the world dimmed
  and still behind it (FS-R6EYZ). One at a time; it stays through scene changes until pressed.
  The main menu it returns to reconnects.
- **World scene** — one of the three Phaser scenes that draw a world the player stands in:
  `HubScene` (the town), `FieldScene` (a field), `BarrowspireScene` (a run). A world switch
  replaces one with another (`WORLD_SCENES`). Not the main menu or character creation.
- **UI scene** — the one Phaser scene (`UIScene`) drawn over every world scene and under the
  disconnect notice, holding the interface the worlds share: the corner row, the ESC menu with
  OPTIONS, the interface sounds, the town's NPC dialogue card and the worlds' screen notices (phase
  1), the party pieces (phase 2), the gear overlay, the container view, the settlement record and the
  run's controls panel (phase 3) (FS-TQZ5J, ADR-0084, ADR-0086). It outlives world switches and sleeps
  outside the worlds. It and the world scenes talk only through the **UI bridge**, a typed channel:
  the world reports its state, shows its dialogue, says its notices and hands its gear, container and
  record data as plain data; the UI scene reports its own state and sends requests (a dialogue row
  picked is its id, an equip is the item's id). Each window it holds stands a **ground**: an
  interactive rect that draws nothing, so a press on the window stops at the UI scene.
- **Town building** — a building in town a player can walk into (FS-B0H2D): the Quartermaster's
  store, the Inn, the smithy, the chapel (FS-R4MYX). Each has a gap in its **door face** and no
  server door. Drawn as a **house** (rendering terms below); "town building" is the place,
  "house" the drawing.
- **Door face** — the outer wall a town building's door gap is in: south, or east for the chapel
  (FS-R4MYX); the hub uses only these two, which face the camera. A field's **hut** may also face
  north or west, so a town's doors can face its middle (Ain Veshan's huts face its plaza; FS-R1SG7
  §C R13), and the hut kit draws all four. Thresholds, door spurs and the minimap's notch follow it.
- **The Inn** — the town's tavern: one cozy room, the innkeeper behind a counter, patrons at three
  tables, a hearth. Nothing to buy, no rooms to rent, no upstairs.
- **The chapel** — the whitewashed stone church below the square (FS-R4MYX, owner feedback F6):
  pews either side of an aisle from its east door to a **dais** at the west end, the altar on it;
  the **Confessor** stands in front of the dais, at the aisle's head. Dim, lit by two candelabra.
  Nothing offered there yet. It stands at the screen's far left, in the map's south-west, with a
  **bell tower** (rendering terms below) against its west end (FS-R4MYX §Change: The chapel moves
  to the far left and gains a bell tower).
- **Graveyard** — a walled strip along the outside of the chapel's south wall, a small walkway
  between them, where the chapel's roof hides none of it (same Change), behind a low broken
  wall: headstones, fresh mounds, flowers, stone crosses, dead trees, and **mourners** at the
  graves. All of it dressing but the mourners.
- **Innkeeper**, **patron**, **smith**, **Confessor**, **worshipper**, **mourner** — the people in
  the town buildings and the graveyard: game-service's **fixed
  residents** ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) "NPCs"),
  ambient NPCs that never move. Talkable, with lore lines written here, keyed by name; no sigil,
  no function. A patron is drawn at a stool by a table and never walks.
- **The Spire** — the place players descend into. The antagonist-realm and the source of relics.
  Note the article: *the* Spire, never bare "Spire".
- **Barrowspire** — the product. The world entire, not a location within it. Never used as a
  synonym for the Spire.
- **Barrow** — the deep, buried, grave-earth register of the setting. Appears as a modifier
  (*barrow-deep*, *barrow earth*, the *barrow ramp* palette) rather than as a standalone noun for
  a place.
- **Lich Lord** — the ruling antagonist of the Spire. Named sparingly; dread over exposition.
- **Relic** / **plunder** — what a player carries out. `items` on the wire, item cards in the
  marketplace.
- **Settlement record** — the panel that opens when the player resolves (escapes or dies): what
  they carried out (finds marked), what they lost ("Kept by the barrow" for unsafe finds, "Used
  up" for what they drank), experience and level, kills and time, and a status line,
  **Settling…** until items-service confirms, then **Settled**. Toggled by the **Settlement**
  button; while open it holds the return to the town; gone once they leave the tower. It replaces
  the result card: never say "result card". (FS-GV8WN R19–R24)
- **Gold** — the in-game currency, in copy and in code alike (wallet-service and ledger-service
  both use it). One of the few words that needs no translation.
- **Purse line** — the player's gold as the gear and bag panel shows it, under the bag grid:
  the coin icon and the account's total, with "Available X · Held in bids Y" on hover. Read from
  the wallet on every open of the overlay and after a Take that carries gold; "—" when it could
  not be read. Not an item and takes no bag cell. (FS-7TGZ3)

## Chat terms (FS-WJGFJ; world chat FS-5SH4G; party chat FS-XGW7H; whisper FS-KCQ06; mute and report FS-4HEG7; item links FS-KBA4Q)

What the chat window says. Each maps to a game-service chat channel type on the wire; the
protocol words are in [`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) § Chat.

- **Chat window** — the bottom-left panel: **one** stream of every channel's messages, newest at
  the bottom, `Name: text` with no time, keeping 100 lines per channel. It is never cleared by a
  world switch; the player walks from town into the Spire and the lines stay.
- **Fold** — the window folded down to its input row by its button, and unfolded again. It stays
  as the player left it; a folded window still sends, and new lines do not unfold it.
- **Channel picker** — the drop-down at the input row's left, drawn on the canvas: which channel
  the next line goes to. Only the shown channels are listed (Trade is absent); one the server does
  not relay yet is dim and cannot be picked. Tab and Shift+Tab cycle it from the text field.
- **Prefix** — the mark at the start of a line that names its channel: `#` World, `$` Trade,
  `%` Party, `@` Whisper (then a name), none for Area. Picking a channel writes its prefix, and
  typing a prefix picks its channel. A closed channel's prefix is just text.
- **Channel** (on screen) — the kind of talk a line belongs to, told apart by colour, not by tab:
  **Area**, **World**, **Party**, **Whisper**, **Trade**. In client code this is the chat channel
  type; the client has no field-channel concept, so the bare word is safe *here* and only here.
  Trade exists as a filter and a colour before it can carry a message.
- **Area** — the people on the same server as you, wherever they stand: town, a field, or inside
  the Spire (ADR-0032). The window does not say where you are (FS-WJGFJ Amendment 2026-10-31).
- **World** — everyone online, across every server.
- **Party** — the members of your party, wherever each is: any server, town, a field or the Spire.
  Always pickable, party or not; a line sent with no party answers with one system line ("You
  are not in a party."). The client never checks the party itself (FS-XGW7H).
- **Whisper** — a private line to one named player, sent as `@name message`; clicking a sender's
  name pre-fills `@name`. An offline target answers with one system line, and the whisper is gone.
- **Recall** — ArrowUp and ArrowDown in the open input walk back and forth through the player's
  own last 50 sent lines, as a terminal's history; kept for the page's life only.
- **Item link** — an item shown inside a chat line: a `[Name]` token in the line's text paired
  with an **item snapshot** in the line's `items` (FS-KBA4Q). Pairing goes left to right, each
  snapshot taking the first exact token after the pair before it; a token nothing pairs with is
  ordinary text.
- **Item snapshot** — the item's data as it stood when the line was sent. It names no owner, no
  instance and no standing, so a link's tip never says where the item is now.
- **Held link** — an item snapshot the chat input keeps beside the draft, one per link of an item,
  in the order their tokens stand in the text, until the line is sent or the draft dropped. In the
  text field the link is plain `[Name]`; edited inside its brackets it is ordinary text again.
- **Link press** — a left-press with Ctrl+Alt or Meta+Alt held (Control+Option or Cmd+Option on a
  Mac), on an item in the bag, a worn slot or the stash. It writes the item's link at the chat
  input's caret, opening the input if it was closed, and wears, moves and closes nothing. It is the
  one press on a UI piece that does not let go of the chat field.
- **Link tag** — how the chat window draws an item link: the item's name alone, without the
  brackets, in its rarity colour on a faint ground of the same hue. Never split across rows.
- **Channel filter** — the row of tab-shaped toggles above the stream, any combination shown. A toggled-off channel is **hidden**,
  not muted: its lines keep arriving and reappear when toggled on.
- **Mute** — hiding one player: their lines, on every channel, are received and not drawn. The
  ignore list lives in this browser only (ADR-0033).
- **Report** — sending one line, with the lines around it that the window still holds, to the
  server as a complaint. The window is the evidence; the server stores no chat.
- **System line** — a line the client or server emits that no player wrote ("that player is not
  online"). Not a channel; never filtered out.

## Party terms (FS-R82NV; across pods FS-NCC9J, ADR-0037)

- **Party panel** — the carved panel **T** toggles: the members, the leader's crown, and the
  actions the player may use (create, invite, kick, transfer, leave). Not the frames.
- **Party frames** — the column on the left edge, under the resource bars where a world has them
  (a run, a field) and under the level bar in the hub, one frame per member, the player first. A
  frame shows bars only for a teammate in the player's own world; any other
  teammate shows name and class bust alone, so missing bars *are* the "not here" signal. An away
  member is greyed. Not the panel.
- **Skeleton row** — the frame drawn for a **reserved slot** (game-service: an open invite counted
  against the party's size): the invitee's name with a grey pulse where the bust and bars go, no
  countdown, seen by every member. It becomes a real frame on accept and goes on decline or
  expiry. Client word only; the server says *reserved slot*.
- **Travel button** — the button on the leader's frame, labelled **Travel**, that sends the player
  to the town of the leader's server (game-service: *travel*, by a hub handoff). Pressable only in
  the player's own town; greyed in a field, a delve, or while the leader is away; absent when
  already on the leader's server, or when either server is unknown (a leader on no server is
  offline).
- **Invite prompt** — the small carved prompt an incoming invite raises, with Accept, Decline and
  a countdown on the client's own clock. Not the skeleton row (that is the inviting side's view).

## Mailbox terms (FS-1GZGD)

- **Mailbox** — the player's in-game letters, opened from the **envelope** in the town only
  (never in a delve or a field). The screen and the code say mailbox and letter; never "mail",
  "inbox" or "email" (the account's email is a different thing on the web pages). Maps to
  notification-service's Mailbox and `/api/mail/*`.
- **Envelope** — the mailbox's HUD icon at the bottom-right of the town: a **knockout** envelope
  drawn in Phaser (its flap and foot folds cut; FS-7TQN4), or its **line glyph** where the scene
  cannot make the texture, bare (no plate, no seal; FS-J1672), the **corner row**'s Mail icon,
  carrying the **count badge** over it. Not an emoji and not a Heroicon (the HUD is canvas). Its hover label reads
  "Mailbox" (FS-1GZGD § Change, 2026-11-12); outside the town the row shows it greyed,
  "Mailbox · town only".
- **Count badge** (on the envelope; FS-J1672) — the indicator: a small ember badge with the
  count at the envelope's top-right corner while any letter is unread or still holds unclaimed
  enclosures; gone only when everything is read and claimed. The **pulse** is the envelope's few
  glows when a newer letter than the player last saw arrives; after it the badge stays. Before
  FS-J1672 this was the envelope's **wax seal** (lit with the count, dark at none).
- **Wax seal** — the lit seal dot on a letter-list row, meaning that letter is unread. The
  envelope no longer wears one (FS-J1672); the code's `sealState` still names the envelope's
  count and lit state.
- **`mail_arrived`** — the game WebSocket action (`{"action": "mail_arrived", "payload": {}}`)
  that tells a player standing in the town a letter has just been sent to them. It carries no
  letter: the client answers it by fetching the mailbox summary. It is the only thing that
  fetches outside town entry and opening the panel; there is no polling timer. A missed one is
  made up at the next town entry. (FS-1GZGD A4, ADR-0045)
- **Letter panel** — the centered carved panel the envelope opens: the letter list on the left,
  the open letter on the right. While it is open WASD does not move the character.
- **Enclosed row** — the row of bag-sized slots under a letter's body showing its enclosures:
  item icons with the item tip, "x3" for a quantity, and the gold as a `coins` slot with its
  amount under it (gold is credited to the purse on claim; it is not an item). The icon and the
  tip come from the enclosure's **item snapshot**, which is exactly the item the player will get.
- **Take** (a letter's enclosures) — what the screen calls taking every enclosure of a letter at
  once with the one **Take** button ("Take" → "Taking…" → "Taken"): its items into the stash,
  its gold into the purse. Afterwards the dimmed slots wear a **Taken** wax stamp. Code, the API
  and the server call it the **claim** (`/claim`, `claimState`, `LETTER_ALREADY_CLAIMED`); the
  screen never says "Claim" here (voice rule, see *Open*, resolved 2026-11-04).
- **Expired letter** — a letter past its `expiresAt` (by the client's clock, or because a Take
  answered `LETTER_EXPIRED`). It stays in the list, drawn grey with "Expired"; its enclosures are
  still shown, faded, and its Take is **held** (drawn, not pressable). It never counts on the
  envelope. Not **crumbled**: a crumbled letter (the line "This letter has crumbled to dust.") is
  one that left the list because the server no longer shows it, now only an unread broadcast that
  expired while the panel stood open. (FS-1GZGD §Change: Delete letters)
- **Delete** (a letter) — the open letter's **Delete** button, beside Take: takes the letter out of
  this player's mailbox for good, no confirm, no undo. Pressable on a letter with no enclosures,
  with its enclosures taken, or expired; otherwise **faint**, and a press shows "Take what is
  enclosed first." The screen, the code and the API all say delete (`DELETE
  /api/mail/letters/{letterId}`); never trash, discard or burn. (FS-1GZGD §Change: Delete letters)

## Rendering terms (canvas presentation, [ADR-0020](../docs/adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) / FS-2325V)

These are engineering words, not lore. They name how the canvas draws the world, and like the lore
layer they **stop at the pixel**: none of them appears on the wire or in game rules.

- **World position**: an entity's `x, y` as the server sends it. Flat, top-down, authoritative.
  **Every** gameplay calculation in the client uses world positions: distance, range, proximity,
  bounds. Unqualified "position" in client code means this.
- **Screen position**: where a sprite is drawn, obtained only through the projection. It is never
  used for a gameplay calculation, and a distance measured between two sprites is a defect. The
  classic mistake is `Distance.Between(spriteA, spriteB)`.
- **Projection**: the pair `worldToScreen` / `screenToWorld` that maps world positions onto the
  2:1 isometric diamond and back. `screenToWorld` exists only to turn a pointer into a world
  target. The projection is presentation; changing it can never change game behaviour.
- **Tile**: the unit of the isometric diamond (64×32 px on screen). A world span of
  `WORLD_PX_PER_TILE` server pixels projects onto one tile. There is no tile grid on the server;
  "tile" is a drawing unit, never a game unit.
- **Footprint**: the patch of ground an object occupies in world space. Draw order sorts by
  footprint (`x + y`) and clicks hit-test against it. A sprite's pixel bounds are taller than its
  footprint and are used for neither. A living monster is also hit over its **body column**. Not
  a **wall foot**, which is only what a wall's ground shadow is cast from.
- **Body column**: the screen-space column a living monster's body is drawn in, from its feet up
  to its crown and 0.4 of a crown either side (half its length for a quadruped). The pointer hovers
  and strikes a monster on its footprint or its body column (FS-48CTQ §C.5). It is a box, not the
  sprite's pixels.
- **Bake**: the build-time step that renders 3D models through the isometric camera into 2D sprite
  sheets. "Bake" always means build time, never in-browser at load.
- **Sprite manifest**: `public/art/manifest.json`, the bake's index. It records, per sheet: frame
  size, anchor, directions, frame counts, fps, declared light source, asset source/licence, and
  two measured values: a ground sheet's mean colour and a standing sheet's head height (`crown`).
  A sheet may also record its **sheet scale** and be **trimmed** (both below). The client learns
  about art only through it.
- **Sheet scale**: how many of a sheet's px make one screen px (`scale` in the manifest; absent
  is 1; one of 1, 1.5, 2, 3, 4). A sheet baked at 2x holds twice the detail each way and is drawn
  at half size, one at 1.5x one and a half times and is drawn at two thirds, so either stands
  exactly as large as at 1x; its frame size and atlas positions are in its own px, while
  `crown`, markers, the footprint and every other size stay screen px (ADR-0058, ADR-0076,
  FS-HF0WW). At 1.5 a screen px is a whole sheet px only every two screen px, so the frame box,
  the anchor and the trim lie on that two-px step.
- **Trimmed sheet**: a sheet whose frames were each cut, at bake time, to the box that holds their
  pixels; the atlas stores only the cut and the manifest says where it sits in the whole frame
  (`trim`). Drawn, anchored and sized as the whole frame (ADR-0058, FS-HF0WW).
- **Walk-attack** (`walk_attack`): a class's attack drawn while it moves: the attack from the
  waist up over the walk from the waist down, the legs facing the aim (for a melee swing, its
  target). Every playable class's sheet carries it; no creature's or resident's does (FS-HF0WW,
  FS-3V7GC). On a sheet that runs, its legs never step faster than the slowed body moves
  (FS-JS7C8 R21). Moving more than 90° away from the aim, a class that carries it plays the
  backpedal-attack instead.
- **Run** (`run`): a playable class's looping clip while it moves and is not attacking, a fast
  run (short of a sprint, leaning forward, the arms pumping) keyed to the server's move speed so it plays at about its own pace, turned to its movement.
  Replaces the walk for the four classes; folk and creatures still walk. Not the walk, which the
  class sheets keep for later use (FS-JS7C8).
- **Pace** (`WALK_PACE`, `RUN_PACE`; the backpedal legs' pace in the bake): the world px per
  second a looping clip carries the body at 1x: the speed its planted foot slides back under the
  body, measured on the rig by the bake's `pace.js`, never guessed. The client plays a looping clip
  at the drawn speed over its pace, so planted feet stay planted; the attack-on-the-move clips
  play at their authored rate, their leg cycles chosen from the measured pace (FS-JS7C8 R3, R10,
  R21).
- **Backpedal-attack** (`backpedal_attack`): a playable class's attack drawn while it moves more
  than 90° away from the attack's facing: the attack from the waist up over the backpedal legs
  from the waist down, composed as the walk-attack is and lasting as long as the attack. The
  backpedal legs are the walk's legs run backward in time: the walk-attack's upright stance and
  stride, the feet stepping back. The only backward step: a class that is not attacking never
  steps back. The backpedal legs are a bake-only cycle; no sheet carries a standalone `backpedal`
  (FS-JS7C8, owner changes 2026-11-12).
- **Off-hand clip** (FS-1J1CB §D; locked, not built): an attack clip swung with the left hand,
  `attack_offhand`, `walk_attack_offhand` and `backpedal_attack_offhand`: the right-hand clip's
  upper-body keys mirrored left for right at bake time, over the same legs, lit by the bake, with
  the same keys, fps and strike key. Only the Berserker's sheet carries them. On a sheet that has
  them each attack takes the other hand from the one before (right first), per client and per
  body; no server change and nothing on the wire. Never a runtime sprite flip, which would put the
  baked key light on the wrong side. *Avoid*: "mirrored attack" for it at runtime.
- **Facing** (a character's): which of the 8 world directions its figure is turned to: its drawn
  movement, kept while it stands; a swing turns it to its aim. Never the pointer, and never sent to
  or received from the server: every client derives every figure's facing from the motion it
  draws (FS-JS7C8 R22, owner change 2026-11-12). *Avoid*: "pointer facing" (retired).
- **Atlas group**: the atlas pages one group of sheets is packed onto, named by the manifest's
  atlas keys without the page number (`boss-0` and `boss-1` are the `boss` group). The unit the
  client loads and frees art by (FS-C4JWH).
- **Resident group**: an atlas group loaded at boot and kept for the whole game: the four class
  groups and every small one. Always "resident group" or "resident art", never a bare "resident",
  which is a townsperson (ADR-0059).
- **Scene-scoped group**: an atlas group loaded only by the scenes that draw it (folk, wildlife,
  fodder, creatures, boss) and freed when the next scene does not use it (ADR-0059, FS-C4JWH).
- **On-demand group**: a scene-scoped group no scene preloads, fetched while a scene runs, the first
  time a snapshot lists the archetype it draws (today only `blood_demon`), or, for a **spec-look
  group**, the first time a snapshot carries a player with its specialization. Freed by eviction
  like any scene-scoped group (ADR-0071, FS-VHGE7, ADR-0088).
- **Stand-in**: what a body on an on-demand group draws until its group is in: a sheet its scene
  already holds. A monster's is a named sheet under a palette tint (ADR-0071), or a variant's
  family's tier-1 look (ADR-0081); a player's is its **base class sheet**, untinted (FS-1J1CB,
  ADR-0088; locked, not built). When the group lands the body is re-dressed in place on its own
  sprite. A look, never the placeholder, and it logs no placeholder warning.
- **Base class sheet**: a playable class's own sheet (`char_knight`, `char_wizard`, `char_archer`,
  `char_mercenary`), on a resident group: what a player body with no specialization, an unknown
  one, or an unbaked or not-yet-landed spec look draws, and what the menus and party busts always
  draw (FS-1J1CB R16, R25).
- **Variant group** (FS-C8VM7, ADR-0081; locked, not built): the on-demand group of one Spire
  **variant** (named by its variant id; a goblin variant's two looks share it). Unlike the blood
  demon's, it is **floor-scoped**: fetched when a new floor's map names it in `enemy_pool`, and
  evicted by the next floor map that does not. A variant's stand-in is its **family**'s tier-1 look
  on `creatures`. *Avoid*: "the `fodder` group" for it: `fodder` is the Forlorn Forest's dead's
  atlas group, unrelated to the **fodder** monster role.
- **Spec look** (FS-1J1CB; locked, not built): how a specialization re-dresses its class's
  figure: the class's own builder given a look (`knight(look)`), on the same rig, build, clips,
  sheet scale and anchor, with a few pieces changed (a helm, a coat, a weapon, a dye). Baked as
  `char_<base>_<spec>` (`char_knight_berserker`). Every player body in a world (the player's own
  and every other) draws its specialization's spec look when its state entry carries one and the
  look is baked, otherwise its **base class sheet**; the resolve is one function
  (`characterSheet`, by class and specialization). The menus, character creation and the party
  busts draw the base. The specialization itself is game-service's term. Not a shimmer's
  **look** (three colours) or a **field look**. *Avoid*: "skin", "costume", and "the look" alone.
- **Spec-look group** (FS-1J1CB, ADR-0088; locked, not built): the on-demand group a spec look is
  packed alone in, `<base>_<spec>` (`knight_berserker`). Fetched the first time a snapshot
  carries a player with that specialization; the player's own is preloaded with the world scene
  when the character read carries it. Its stand-in is the base class sheet. Scene-scoped: kept
  across a floor change, evicted with the scene, and never drawn by the UI scene. Not a **variant
  group** (a monster's, floor-scoped).
- **Race** (FS-KHVYR; locked, not built): a character's people (Human, Orc, Dusk Elf, Erfanthan),
  picked in character creation and fixed forever. The race card's lore and bonuses come from the
  server's race catalogue, never from client data. Not a **class**.
- **Gender** (FS-KHVYR; locked, not built): male or female, on every class. It picks the body
  build and nothing else.
- **Appearance** (FS-KHVYR, FS-4X983; locked, not built): a character's **hairstyle**, **hair
  colour** and **skin shade**, three picks per race (3, 4 and 3 of them). A man's hairstyle may
  carry its beard; there is no separate beard pick. The ears (and the orc's tusks) follow the race,
  not the appearance. *Avoid*: "look" (that is a **spec look**), "skin" alone (that word is
  already ruled out for a spec look), "customisation".
- **Skin shade**: the tone a figure's skin is recoloured to: face, neck, bare hands. Never a
  costume or a dye.
- **Layered figure** (FS-4X983, ADR-0105; locked, not built): a player figure drawn from a **body
  sheet** and a **head layer**, composited and recoloured at runtime, sorted as one object by its
  footprint. Player figures only; residents, NPCs and monsters stay whole-figure sheets.
- **Body sheet** (FS-4X983; locked, not built): the baked body of one class look × gender: a
  base class or a spec look, for one build. It carries everything but the head, all head gear
  included (helm, coif, cowl, hood, great helm), and a skin mask for the neck and hands.
- **Head layer** (FS-4X983; locked, not built): the baked head of one class look (on that look's
  own rig and clips) × gender × race × hairstyle: skull, face shell with brows, ears, tusks, hair
  and beard, baked with its body as a depth holdout and drawn over it. Under head gear it is baked
  hair off, one per race × gender, so only the face's skin shows; the female knight's base look is
  the exception, bareheaded, with a head layer per hairstyle. Never carries head gear.
- **Mask twin** (FS-4X983): a colour page's `<page>_mask.png`, one 8-bit channel with the same
  size, packing, frame rects and trims as its colour page. Bytes: none 0, skin 85, hair 170; the
  brows ride in hair. Sampled `NEAREST`, never blended. Loaded and freed with its colour page.
- **Recolour** (FS-4X983): mapping a layer's baked skin or hair tone to the player's skin shade or
  hair colour by the target/base ratio, region by region from the mask twin, keeping each pixel's
  shading. A shader in Phaser's batched sprite path, run as each figure is drawn; never a cached
  recoloured copy of a page. Not the sprite tint (other players' `vellumDark`), which rides its
  own attribute.
- **Eviction**: removing a scene-scoped group's pages from the texture manager (and so the GPU),
  with every animation registered on them, once the next scene's preload completes. Only ever of
  art; "unload" is not used for it (ADR-0059).
- **Light source**: a point that lights the light-map (torch, brazier, window, lantern, the
  player's torch pool). It is declared per prop type in the sprite manifest, or attached to the
  player. Purely visual: it has no effect on what anyone can see or hit.
- **Light-map**: the camera-fixed layer that multiplies the lit world: filled each frame with the
  world's **ambient** (fixed per world type), plus an additive pool per light source in view.
  Built once and restamped, never rebuilt (`src/render/lighting/`).
- **Marker**: an overlay a character is read by — a name plate, the HP bar, a creature's glowing
  eyes. Markers draw above the light-map and vignette and carry the readability floor, so the
  world may stay dark (`src/render/markers/`). A marker is not the thing it marks: a corpse shows
  none.
- **Field marker outline**: the dark outline every marker wears in a field world
  (`FIELD_MARKER_OUTLINE`), so it keeps the 3:1 readability floor on bright, daylit ground. It is
  why a field's daylight need not be capped for the floor. Runs and the hub draw markers without
  it.
- **Wall piece**: one tile of a wall as drawn (`WallPiece`), each sorted by its own footprint,
  with a **post** wherever walls end or meet. "Back" pieces stand full height; "front" pieces are
  the low cut-away. What a wall is cut from, and what decides its height, depend on where it
  stands:
  - **A building's wall** (a house, a partition, a floor of buildings): a server wall rect, cut
    along the rect's centreline, a post at each end. Its height is its house side's: back on the
    north and west sides, front on the south and east (or a piece rule's, where one is given).
  - **A dungeon floor's wall**: an *edge run* (**Wall edge**), cut on the edge, two pieces per
    cell, its centre half the wall's thickness into the wall cell, a post at each end of the run
    (FS-XK2B6). Its height is its edge's (`edgeHeight`), never its place's: front on a region's
    south or east edge, and on any edge whose wall cell also has a walkable cell directly north or
    west of it; back otherwise. So some north and west pieces are low.
- **Occluder**: a tall drawn thing (tree, lamp post, back wall piece, roof piece, door, arch) that
  fades while its sprite overlaps the player's and its footprint sorts nearer the viewer.
- **Dressing**: a decorative prop placed by the client (a cart, stall, trough, signpost, lamp post,
  chimney smoke in the hub; rubble, bone piles, broken crates, roots, chains, braziers in a run,
  called **run dressing**). It is never interactable, never blocks movement, and never stands
  where it would get in the way: off the hub's walking ground (its paths, FS-KYPQ9 §A), and
  outside a run floor's **keep-out**, which is computed from that floor's broadcast (walls, door
  thresholds, stairs, chest, escape door, switch, map edge; FS-8RBQY §C.5) rather than
  hand-copied. The server knows nothing of it. A prop that would need collision or a click is not
  dressing.
- **World kind**: which world the server put the player in, `"hub" | "run"` (`WorldKind`,
  mirroring `world_type` on the wire). Server-decided. Not the same as a world theme. Gains
  `"field"` with FS-X2F2H.
- **World theme**: how the client draws a run: `"exterior" | "tower"` (FS-8RBQY §A). It picks the
  ground plan, wall-piece sheets, roofs and the HUD's Indoor/Outdoor label on or off, ambient,
  perimeter wall and run dressing. The indoor blackout is no world theme's choice: every run takes it. A client constant, never on the wire, never a game rule. Always say *world* theme:
  bare "theme" in this client means the design-token theme (`src/utils/theme.ts`, `BARROW`,
  `docs/design-guideline.md`), which every world theme draws its colours from.
- **Field look**: how the client draws a field world, keyed by field id (`FieldLook`,
  `FIELD_LOOKS` in `src/render/world/fieldLook.ts`; FS-X2F2H, FS-3QHQZ). The field counterpart of
  a world theme: it picks the ground, the fixed daylight, and what stands on the
  server's walls, either **dressing** (the Meadows' groves and rocks) or **tree stands** (the
  Forlorn Forest), plus optional verges and mist. A client constant, never on the wire. A field
  with no entry is drawn as the Meadows. Not a world theme: a field never has a world theme.
- **Tree stand**: a server wall as the forest's field look draws it: trees planted across the
  wall's footprint, about one per cell, each pick hashed from the cell and the world seed so
  every client plants the same forest (FS-3QHQZ §Requirements 23–24). It is a server wall, with
  collision, so it is **not dressing**: what the player sees blocking the trail is exactly what
  the server collides against. Trees on its north- and west-facing edge are always bare, so no
  crown hides the trail.
- **Exterior theme**: the run look as it shipped before FS-8RBQY: barrow-dirt ground with tufts
  and pebbles, flagstone house floors, timber-frame walls, roofs, the HUD's Indoor/Outdoor label.
  Kept for a future outdoor place. Not "grass": grass is the hub's ground.
- **Tower interior theme** (short: **tower theme**): the default run look: the inside of the
  Barrowspire. Stone flags and timber planks, partition walls, a perimeter wall with arrow slits,
  darkness beyond, no roofs, a darker ambient. The whole floor is indoors, so "indoor" carries no
  meaning in this theme.
- **Interior**: the inside of a town building, drawn **in the same world and the same scene**
  (FS-B0H2D): while the player stands in a house, its roof lifts (hides) so the furnished room
  shows, the run's rule from FS-2325V §C.3. Not a separate scene, world, or load step; nothing is
  sent to the server on entering. Leaving puts the roof back. "Inside" is the client's test on the
  player's world position (`insideHouse`), never server state.
- **Furnishing**: a server wall inside a house that the client draws as furniture (the Inn's
  long table, hall hearth, counter and tables, the smithy's forge, the chapel's pews and altar)
  instead of as wall pieces. It
  has collision, so it is **not dressing**, like a tree stand. Recognised by geometry: a wall of a
  house that touches none of the house's four edges. Chairs, stools, shelves, crates, kegs,
  chests, candelabra, lanterns, paintings, plants, rugs, the anvil, the lectern, the dais, the
  crucifix and the murals are
  **indoor dressing**: dressing placed inside a house, with no collision.
- **Dais**: the chapel's raised west end, drawn as a flat stone platform on the floor decal layer
  (like a rug). The one indoor dressing allowed under a furnishing: the altar stands on it.
- **Belfry**: the open bell stage at the top of the chapel's **bell tower**, where the dark bell
  hangs behind pointed openings (FS-R4MYX §Change: The chapel moves to the far left and gains a
  bell tower). Part of the tower's sheet, never a prop or a sheet of its own; it never rings.
  The bell frame that stood by the chapel's door, and its `belfry` sheet and `HUB_BELFRY`, are
  gone: no sheet, constant or file keeps the name for a prop.
- **Bell tower**: the square stone tower against the chapel's west end, on the ridge's line
  (same Change). On the server one solid wall with a `house_id` of its own, outside the chapel's
  footprint; on the client told by its rect (the golden's), **not a house** and not a loose wall:
  drawn as one baked prop (`chapel_tower`). It never fades (the player shows through as the
  silhouette), and it hides with the street while the player is in any building. Not "the
  tower": that is the Spire, so an exported name says `bellTower` / `BELL_TOWER`, never a bare
  `tower`. Not dressing: it has collision.
- **Bay**: one lancet window in the chapel's fixed rhythm: a buttress on either side of it on the
  south wall's outward face, and a lancet at the same x on the north wall's inner face (FS-R4MYX
  §Change: The chapel's windows match inside and out). Written in the chapel's **fixed kinds**, never hashed.
  A bay is a stretch of wall, never a **room** or a hall.
- **Fixed kinds**: the wall-piece kinds a building's look fixes by where each piece stands, by face
  (full-height inner, cut-away inner, outward) and house side, in place of the hash
  (`FixedKinds`, `TownHouseLook.fixed`). The chapel's are its **bays** and the plain wall behind
  its **crucifix** and **murals**. Every other piece, and every piece's variant frame, stays hashed.
- **Crucifix** and **murals**: the wall-hung indoor dressing on the chapel's west wall, behind the
  Confessor: one wooden crucifix on the aisle's line, with a faded fresco on each side of it.
  Dressing, like the Inn's paintings, never a furnishing.
- **Partition**: a server wall of a house that reaches its edges end on, across the house (the
  Inn's, between its **great hall** and **taproom**; `isPartition`). It divides one house, one
  **Room** in this glossary's sense (one `house_id` wall group), into two halls; never call the
  halves rooms. Drawn as low interior masonry inside the house while the player is in it, with an
  open doorway; never a cut-away outer wall with an exterior look, never furniture.
- **Inn's hearth**: the great hall's hearth (`hall_hearth`), a furnishing built into the Inn's
  north wall and a light source shown only while the Inn's roof is lifted. Always qualified: bare
  **hearth** in the hub means the outdoor brazier at the gathering ground (`HUB_HEARTH`, keep-out
  K5), which is a different thing.
- **Room**: in the tower theme, the space enclosed by one group of server walls sharing a
  `house_id`. The same server thing the exterior theme draws as a **house** (and game-service
  calls a building). One entity, three names by layer; the screen word follows the world theme.
  On a **dungeon floor** (one whose floor map carries regions, FS-KE075) a room is instead a
  **region** of kind `room` from the floor map: no `house_id`, no building exterior, no roof or
  stone cap, no indoor blackout. Say *dungeon room* where either could be meant.
- **Quiet room**: a dungeon room the floor map names in `quiet_rooms`: it holds nothing but
  dressing, so the client dresses it more heavily and gives it a brazier where one fits (FS-KE075
  §Change: Room variety). Its walls and floor are drawn like any room's.
- **Floor map**: the static layout of the current run floor, sent once by the server
  (`floor_map`, FS-KE075, ADR-0060): size, cell size, regions and walls. The scene builds the floor
  from it; per-tick snapshots no longer carry walls in a run.
- **Region**: a room or a corridor segment of a dungeon floor, by id, as cell rects on the floor
  map. Every walkable cell is in exactly one. The unit of fog and of the minimap.
- **Void**: the rock of a dungeon floor outside every region and its shell walls. Drawn as the
  canvas's darkest ink; nothing stands in it.
- **Wall edge**: on a dungeon floor, the side a wall cell shares with a walkable cell directly
  north, south, west or east of it (FS-XK2B6). A dungeon floor's walls are drawn on wall edges,
  never through a wall cell's middle; a wall cell may carry up to four. The whole cell still
  collides, and what lies of it beyond its walls is drawn as void is. Say *edge run* for a
  straight line of wall edges facing the same way and drawn at one height, from one corner of the
  walkable outline to the next, or to where the wall changes height. A building's wall is still
  cut along its rect's centreline (**Wall piece**).
- **Wall foot** (short **foot**; `WallFoot`, `BAKE.WALL_FOOT`, `BAKE.POST_FOOT`): the strip of
  ground a wall stands on as drawn, which its ground shadow is cast from (FS-V8FT3 §C R13): one
  thickness deep, the material's (`WallSheets.thickness`), not the server rect's; as long as a
  stretch of the wall's pieces standing end to end at one height, so one foot for a whole run,
  never one per piece; with how tall that stretch stands. A building's wall's foot is centred on
  its rect's centreline; a dungeon floor's edge run's is the strip from its **wall edge** to one
  thickness on its wall cells' side. A post's foot is its own square. Not a **footprint**: a
  footprint is one object's patch of ground, read for draw order and clicks; a foot joins a run's
  pieces and is read for nothing but casting its shadow. Never a figure's feet (the point a
  sprite stands on).
- **Partition wall**: a server wall as the tower theme draws it: masonry, cut into wall pieces
  with the same geometry and cut-away rule as a house wall. It is a server wall, with collision.
- **Perimeter wall**: the tower's outer wall, drawn by the client alone around the outside of the
  play area. Not a server wall: no entity, no collision, not in `walls[]`. Its south and east runs
  are always low so it never covers anything in play.
- **Outdoor world** (FS-J08ZC, ADR-0131): the town (hub) and every field world that is not an
  **interior world**: today Gentle Meadows, the Forlorn Fen, the Wayfarers' Road, the Ashmar Sands,
  the Greywold Barrens, and Ain Veshan once it exists. `isInteriorField(place)` is false for exactly
  these. An outdoor world has a **wild edge**; an interior world's past-the-edge is dark, and that
  dark is its look. Not the **exterior theme** (a run look), and not "outside" under the **indoor
  blackout** (what lies outside a building the player is in).
- **Wild edge** (FS-J08ZC, ADR-0131): what an outdoor world draws past its map's edge, out to the
  camera's limit. Its own ground runs on, darkened with distance, under scenery from its own kit: a
  dense first band that reads as impassable, then wilderness thinning out. Drawn by the client
  alone and planned once per world by hash, like the **perimeter wall**: no entity, no collision,
  not in `walls[]`, and nobody can reach it, because the server's bounds stop them. Near the south
  and east edges it stays low, so it never covers a player. A gate on the edge keeps an opening,
  with its road running on into it. Replaces the **edge tint** (FS-KSD6K's `beyond`, retired) and
  the horizon before it. Say *wild edge*, never "background" or "beyond": the camera's background
  is pitch, and it shows only where a piece failed to draw.
- **Edge kit**: one outdoor world's entry in the wild-edge table (FS-J08ZC). It lists the pieces
  its wild edge is planted from (each sheet with its stand-in), which band each may stand in, and
  any edge-specific run, such as the Barrens' mountain wall on its north edge. Pieces come from the
  world's own baked kit first. Not a **field look**: the look draws the map, the edge kit draws
  past it.
- **Floor band**: `lower` / `middle` / `upper`, a run floor's place in the climb, derived from
  `floor` and `floor_count` (FS-8RBQY §C.1). FS-M8CSE (locked, not built) derives it from `floor`
  alone, because the run's height leaves the wire; the band then says how high a floor is, never
  how far through the run. Today floors 1-2 are `lower` (the depths, cool and damp), 3-5 `middle`
  (plain masonry) and 6 up `upper` (the castle, warm and pale). A band shares one ground tint and
  one ambient light (FS-8RBQY §Change: A colour per floor, `floorColour.ts`); each floor leans a
  small, fixed nudge of that colour by `tileHash` of its number, so neighbouring floors in a band
  differ slightly and every viewer sees the same one. A fog floor keeps `FOG_FLOOR_AMBIENT`
  (ADR-0090) and takes the band's colour through the tint alone. The only input that varies the
  tower look per floor. Not the same as **floor**, the wire number it is derived from.
- **Building**: in this client, the drawn thing a group of server walls sharing a `house_id` makes,
  whatever the world calls it (a town building in the hub, a **room** in the Spire, a **house** in
  the exterior theme). Used where a rule holds for all of them (ADR-0036, FS-9PN7X).
- **Building type**: a building's wall-piece material, which decides both of its looks. Today
  three: **timber** (`TIMBER_WALLS`: the town's other buildings, and the exterior theme's houses),
  **masonry** (`MASONRY_WALLS`: Spire rooms) and the chapel's own (`CHAPEL_WALLS`: `chapel_`
  pieces of whitewashed limestone, masonry-thick, unlit and capless, FS-R4MYX R23, R42). Not a
  world theme: a world theme picks which building type its walls use.
- **Roof set**: the baked pieces a town building's roof is laid from, named by a sheet prefix
  (`RoofSet` in `hubInteriors.ts`, which also says whether a chimney stands on it): the town's
  shingle `roof_` set with its chimney, or the chapel's slate `chapel_roof_` set with none. Cut
  and sized alike, so `planRoof` and `planGables` lay either; a building's look names its set.
- **Building exterior**: how a building is drawn while the player is outside it: a closed block,
  all four walls full height in its building type's outward surface, under a roof (timber) or a
  **stone cap** (masonry) that never fades. One per building type (ADR-0036, FS-9PN7X). Always
  say *building* exterior: bare "exterior" collides with the **exterior theme**, which is a run
  look, not a building's outside.
- **Interior look**: how a building is drawn while the player stands inside it: the cut-away
  (back walls full, south and east fronts low), furnished and lit. Not the same as **interior**,
  which names the place (a town building's inside, FS-B0H2D), not the way it is drawn.
- **Indoor blackout**: while the player stands inside a building, everything outside it (the
  street, corridors, open floor, every other building, and everyone in them, party included) is
  drawn in the canvas's darkest ink (`palette.inkDeep`), to the px: only what the building itself
  draws (its floor, its walls, what stands in it) shows. Snaps on and off at the doorway. In the
  Spire this gives a room an inside, so "indoor" means *inside a room* there once FS-9PN7X ships,
  while the tower theme's "the whole floor is indoors" still describes the floor as a whole. A
  view rule, never a visibility rule: the server sends what it always did.
- **Fog of war** (FS-SRA9J, FS-2A6D8, ADR-0063, ADR-0068, ADR-0090): on a dungeon floor, how much of each
  **region** the player is shown, by its **exploration state**: **unexplored** (never visible to
  the party: its ground and walls under a dense **veil**, nothing else in it drawn), **explored**
  (visible before: terrain under a lighter veil, no monsters), **visible** (a living party member
  stands in it now, or within two steps of one of its cells over walkable cells: drawn in full). Its edges are feathered and a change of state eases in. Shared by the party, and kept per floor for
  the run: a floor come back to shows what was explored of it. Reset on reconnect (and a fresh
  scene) only. Presentation only, never a visibility rule: the server sends what interest
  allows (ADR-0060). On a dungeon floor it takes the place of the indoor blackout.
- **Minimap**: the top-right HUD map of the world the player stands in. On a dungeon floor:
  explored regions, the party, and the switch, escape door and stairs once their region is
  explored; not on floors without regions. In the **town** (FS-P0HSP): the whole town from the
  first moment, its buildings solid with their doors open, its edge open at each road, its **map
  marks**. In a **field world**: its **charted ground** only. Everywhere the party's dots, never a
  monster, another player or a label. M, or a press on its **map mode icon**, steps it through its
  modes, normal, enlarged and the map overlay, and the browser remembers the mode, one for every world (FS-1SEF0, FS-P0HSP); nothing
  hides it.
- **Map overlay** (FS-1SEF0): the minimap's third mode, the floor's map drawn see-through over the
  whole view, about the figure the camera follows, under the HUD; the top-right corner holds no
  map while it is up.
- **Map mode icon** (FS-56CKV §Change: Map mode icon): the small amber glyph in the minimap's
  bottom-left corner (in the very top-right corner while the map overlay is up) that does what M
  does: a press steps the minimap to its next mode. Hovered, it says "Map mode (M)".
- **Map name** (FS-56CKV §Change: Map name): the name of the place the minimap shows, the same
  words its arrival card titles it with (the town, a field, a floor of the Spire), in small text
  inside the minimap's top-right, normal or enlarged (FS-56CKV §Change: The enlarged map keeps its
  labels inside), or left of the map mode icon while the overlay is up. Never a second list of
  names.
- **Map mark** (FS-56CKV, FS-P0HSP, FS-310T5 §C): a small glyph on the minimap for something the
  player can walk to and act on, or, in a run, a floor object the party has found. In a run: the
  switch, escape door and stairs, plus one glyph per **family** (`RUN_MARKS`, `minimapMarks.ts`):
  trap, pit, barrier (gate, portcullis, cage), secret door (while shut), mechanism, lore, key, cache
  (a hidden cache) and font (fountain, altars). Amber means act on it, so trap and pit ink in the
  hostile oxblood and every other mark in amber; a hover names the object. No floor memory: an
  object no longer sent has no mark. Never a chest, sack or drop pile. In the town the tower (the
  Spire gate), a teleport mark (a gate to another area), the stash chest and a bag (the
  Quartermaster), never the Elder, who only tells a story; in a field the teleport mark of its
  road home. Never a label, a monster or another player. Once FS-P0HSP ships the town and every field have a minimap.
- **Charted ground** (FS-P0HSP): the part of a field the character has walked near, which that
  field's minimap shows; the rest is **uncharted** and shown as nothing. Charting is the field's
  minimap fog: on the minimap only, never on the screen, the character's own (not the party's),
  kept in this browser per character and field (ADR-0078). Not **fog of war**, which veils a dungeon floor
  in the world and is the party's (explored / unexplored are that one's words).
- **Target frame** (FS-48CTQ): the HUD frame at the top centre that names one monster (name,
  level, HP bar) instead of plates over every head: the hovered monster, else an engaged boss, else
  the monster the local player last hit. A **marker mode** per world and floor says whether
  monsters carry overhead plates (`overhead`, everywhere today) or use the frame (no floor today); on a
  `frame` floor a damaged monster still carries its HP bar over its head, alone, with no plate
  (§F). Not a **marker**: it is HUD, not drawn in the world.
- **Damage chip** (FS-48CTQ §F.22): the run of an HP bar, overhead or in the target frame, that
  still shows the health a hit just took, lighter than the fill; it holds a moment, then drains to
  the fill. A view-only echo of the drop: it is not health and not a damage number.
- **Silhouette**: the player's outline drawn through a building exterior that stands between them
  and the camera. It replaces the occluder fade for buildings; trees and tall props still fade.
- ~~**Dark opening**: an entrance seen from outside: a town building's door gap or an open Spire
  door, drawn as its frame with flat darkness inside. A closed or locked door draws as a door.~~
  Retired 2026-11-03 (owner, FS-9PN7X §B.5 amendment): entrances show doors. A town door gap
  holds a drawn door, shut from outside and open from inside; a Spire room door shows its own
  state; a door head closes the wall over every door from outside. Don't use the term.
- **Container view**: the on-screen panel showing a container's contents. Not the
  same thing as a **container**, which is the WS entity in `containers[]`. Opening the view is
  presentation; clicking an item in it sends exactly the message the item row always sent. It has
  one face per container kind (FS-1D6BX), which differ only in art:
  - **Coffer**: a chest's view, a square open box facing the player with the items inside. No
    animation.
  - **Satchel**: a sack's view, the leather satchel with its flap opening (FS-2325V §D).
  - **Bone heap**: a drop pile's view, the heap with the items lying on top. No animation.
- **Timed open** (FS-MQYEX): the wait between reaching for a shut chest or sack in a run and its
  view opening, counted by the server and sent as `current_player.timed_open`. The client only
  draws it, as the **open bar** over the container. It **completes** (the container opens) or is
  **cancelled** (nothing opens, nothing is said). Not a **countdown** (FS-B3NDZ): it fills, it
  carries no number, and it sits on no panel. Not a "channel": on screen that word is chat's.
- **Sack**: the container kind `"sack"` (FS-1D6BX), placed on the floor where a chest would be and
  opening into the satchel. **Not the bag**: say "sack", never "bag" or "loot bag", for it.
- **Bag**: the ordered list of items the player's character carries but does not wear, drawn as
  the 30-cell grid (6 × 5) in the gear overlay's right panel, under the gear slots (FS-HRH2J). It
  holds at most **bag capacity**, 30 items (`BAG_CAPACITY` in `src/ui/bag.ts`, game-service's
  `BagCapacity`). New items go on the end, and nothing reorders it. In a run or a field world it
  is the WS `inventory` (plus items taken and still pending), and a pickup or unequip into a full
  bag is not sent ("Your bag is full."). In the hub it is the account's bag-location items, read
  over REST and not capped, so it can read over capacity (e.g. `34 / 30`); before FS-VPD8Y it
  was every owned item the loadout did not wear. Same
  meaning as game-service's **bag**
  ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) "Carried items").
  **Not the container view**: the coffer/satchel/bone-heap panel shows a container's contents, never the
  bag, even though code still says `satchel` in places (`satchelIcon`, the container view's
  leather). Say **bag** in prose, specs and new names. Not "inventory" either: that is the wire
  field, and items-service's word for everything an account owns.
- **Key cell** (FS-310T5 §B; `src/ui/keyCells.ts`): a party key the party carries (stair,
  reliquary, cage, in that order), shown as its own cell after the bag's items, in every member's
  bag. Each counts toward the 30 (`N / 30` and the full-bag pre-checks read items plus keys), so a
  key can push the bag over capacity. Inert: no drag, trash, equip or destroy; a hover shows its
  tip. Not an item: it is read off the run's carried flags and goes when its flag clears. Never in
  the hub or a field.
- **Stash**: the account's town storage (60), opened at the hub's stash chest and shown as its
  own grid beside the bag; items move bag ↔ stash with right-click or `E` (FS-VPD8Y). Never in
  a run or field world. Not the container view: a run chest is a world container, the stash
  chest only opens the account's stash.
- **Destroy** (verb; FS-DQ0VV): the player removing an item from their bag for good, on purpose.
  Not **drop** (nothing lands on the ground; players still cannot drop items) and not **consume**
  (nothing is used). Only a bag item is destroyed: never a worn item or a stash item.
- **Trash** (FS-DQ0VV): the bronze **knockout** well beside the bag's last shown cell that a dragged
  bag item is dropped on to destroy it; it lights while a dragged item is over it. Drawn in the
  town, a run and a field world. Not a container and not a slot: nothing is held in it.
- **Destroy confirm** (FS-DQ0VV): the popup that asks before a destroy ("Destroy this item?", the
  item's name in its rarity's colour, "It is lost for good.", [Destroy] [Keep]). It **owns the
  screen** while open: the bag stays drawn under it but inert, the player is held still, and every
  other key and press waits (`destroyConfirm` in the UI's state, read through `screenOwned`). Esc is
  Keep; in a run or a field a hit closes it as Keep. Not the menu slot and not a dialogue card.
- **Tutorial card** (FS-PG5A4, ADR-0111; `src/ui/TutorialCard.ts`, catalogue `tutorialCards.ts`):
  the one reusable UI-scene popup that teaches a thing (today `reveal_key` and `welcome`): title,
  picture, words, one button. It **owns the screen** over a dim (no clicks, keys or holds reach
  the world) but pauses nothing. It goes only on its button, which marks it seen; each card shows
  at least once per account (auth-service's **seen tutorial cards**), never on a guess. Not the
  **arrival card**, not a dialogue card, not the destroy confirm.
- **Worn tip**: the item tip of a worn item, captioned "Worn" ("Worn · Ring 1" / "Worn · Ring 2"),
  shown beside a bag item's own tip while Shift is held over it in the gear overlay, one per
  target slot that holds an item (FS-NV54P). Holding Shift to see them is to **compare**. Not a
  second kind of tip: the same item tip, built by `buildItemTip`, with a caption.
- **Unsafe find** (marking): the border and tip note on an item picked up in this run, which
  is lost if the player dies before escaping. Game-service's term (FS-18Z5F).

- **Corner row** (FS-3EBCA): the row of drawn panel icons in the bottom-right corner of every
  world, from the right **Menu** (a gear: one Esc press), **Inventory** (a bag: the inventory),
  **Character** (a bust: the character panel), **Party** (the party panel) and the **Mailbox**
  icon (the envelope; greyed outside the town). Each is a **knockout** and names itself and its
  key under the pointer. Not the party frames, not the minimap's column.
- **Controls panel** (FS-TQZ5J § Change: Phase 3; FS-84N1G) — the run's list of keys and what they
  do, opened and closed by `H` or the **controls badge**; never by itself (FS-84N1G Amendment A1). One of
  the windows: it wears their frame and ×, and steps aside when another window opens.
- **Controls badge** (FS-84N1G) — the run's book above the ability card, a **knockout** like the
  corner row's icons, naming itself "Controls (H)" under the pointer; a press opens or closes the
  **controls panel**. Up only while the ability card is. Not the envelope's **count badge**.
- **Knockout** (FS-7TQN4; `Knockout` in `src/ui/knockout.ts`) — how a corner-row icon is drawn: one
  solid silhouette filled in its own texture, its inner lines (**cuts**, 1.6 px) and **holes**
  erased so the world shows through, tinted bronze (the greyed Mailbox `hudFaint`). The picture is
  the silhouette plus its cuts; the colour is only the tint. Not an outline, not a mask, and
  nothing to do with a player being downed.
- **Line glyph** (FS-QHN87) — a corner-row icon drawn in strokes only, 2.25 px, nothing filled:
  what each icon falls back to where the scene cannot make its knockout's texture. Never the
  normal look.
- **Inventory** (panel; FS-HRH2J § Change: Character and inventory apart): the gear overlay's right
  panel, titled INVENTORY: the ten gear slots, the **bag** under them and the purse line, opened
  on its own by `I` or `B` or the corner row's Inventory icon. The screen's name for that panel
  only: the items under the slots are still the **bag**, and the wire's `inventory` is still the
  bag's items.
- **Character panel** (FS-HRH2J § Change: Character and inventory apart): the gear overlay's left
  panel, the stats (class, name, level and experience, health and resource, the class card, what
  worn gear adds), opened on its own by `C` or the corner row's Character icon. Never shown in
  stash mode, where the left panel is the **stash**.
- ~~**Ability card**: the HUD panel at the bottom right of a run or a field world showing the
  player's class ability.~~ Retired by FS-Q18Q3 (superseded, with FS-8AY7S's "Ability card on the
  HUD"): the **ability bar** takes its place, and its name and line move into the squares'
  tooltips.
- **Ability bar** (FS-Q18Q3; locked, not built): the row of three **ability squares** at the
  bottom middle of a run or a field world, directly above the XP bar, in the order **1** the
  health potion, **right-click** the class ability, **3** the tree ability. Never in the hub; down
  once the player is out of the delve. Takes over the potion cell's count. The abilities
  themselves are game-service's terms
  ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) "Classes and abilities":
  *ability*, *tree ability*).
- **Ability square**: one square of the ability bar: a framed well holding a bronze **knockout**
  icon, its key on a plaque set into its top edge (the right-mouse glyph for right-click), its
  cost under it, a **cooldown sweep** from the server's `ability_cooldown` /
  `tree_ability_cooldown` while it recovers, and greyed when it cannot be used. The right-click
  square goes **active** during a Shadow Shot hold or an open parry stance. The 3 square is
  **locked** (padlock, "Lv 10") while `tree_ability_cooldown` is absent. Not a **cell** (a
  level's grid square, or a bag slot).
- **Class book** (FS-X2CMM): the per-class panel of **pages**, opened and closed by `K` or the
  corner row's **book icon**, in every world but the **town** (fields, interiors and runs;
  ADR-0118); in the town the icon is greyed and `K` is inert. Its title is the class's book: **Spellbook** (mage),
  **Hunter's Journal** (archer), **The Ledger** (mercenary), **Scars** (warrior). A UI-scene
  piece (ADR-0084–0086); the game never pauses and walking stays free while it is open. The book
  and its pages are game-service's terms
  ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) "Classes and abilities":
  *class book*, *page*, *book ability*, *cast time*). Not the run's **controls badge** (also drawn
  as a book) and not the **inventory**.
- **Page roundel** (FS-X2CMM, ADR-0094): how a page is drawn in the book: a muted **pigment**
  glyph (verdigris, ochre, madder, lapis, with bone highlights) in a bronze-rimmed disc. The one
  coloured family on the canvas HUD; every other HUD icon stays a **knockout**. **Locked** (greyed,
  "Lv N"), **ready**, or **recovering** (a cooldown sweep). Not a **line glyph**, which is only an
  icon's fallback.
- **Armed page** (FS-X2CMM): a ready page the player has clicked, waiting for its target: the
  cursor is a **reticle** shaped by the page's **target kind** (ground, ally, interactable, self,
  none). A click on a valid target sends the cast; right-click or Esc **disarms**. A page of
  kind *none* is never armed: the click casts it. Client presentation only (ADR-0030).
- **Cast bar** (FS-X2CMM): the small bar under the player that fills while the server counts a
  page's **cast time**, from the owner's state; it clears when the cast completes or breaks.
- **Hound's bay** (FS-X2CMM R49): the archer's hound calling at a shut secret door or a waiting
  ambush within 6 cells of it, drawn as verdigris rings at what it bays at; the wire's `bay` point on
  the hound's `book_effects` entry. A call, never a place: not a chapel **bay** (a window's stretch of
  wall). In code, the hound's call is always "hound bay" or "the bay a hound calls", never a bare `bay`.
- **Revealed** (FS-X2CMM R49): a trap or secret door a page found (Witchlight, Tracker's Eye), drawn
  apart from one only detected: a revealed trap stands stronger under an ochre wash; a revealed
  secret door is marked on the minimap.
- **Resource bars**: the player's own Health bar and, below it, their class resource bar at the
  top left of a run or a field world, under the level bar in a run, each labelled with its own
  name ("Health:", "Mana:",
  "Stamina:", "Parry:"). The mercenary's bar is drawn as 3 pips. There are no overhead bars over
  other players for now: teammates' health and resource live in the party frames (FS-CH21F R14).
  The player has no bar over their own head (FS-8AY7S).

- **Role name** (FS-E1ZDG § Change: The specialization name replaces the class name): the one
  word a character's role is shown by: its specialization's name ("Berserker") once it holds a
  known specialization of its own class, else its class's display name ("Warrior"). One rule,
  `roleName` in `data/specializations.ts`, read by every surface that names the role: the main
  menu's hero and the character list ("BERSERKER • LV.20"), the stats panel header, the passive
  tree header ("Berserker · 3 points"). Display only: the class still drives mechanics, art, copy
  lookups and the wire. Not the **title**, which exists only once specialized. Built in I-E1ZDG-11.
- **Title** (FS-E1ZDG): the specialization's name alone ("Berserker"), shown wherever the
  character appears once it holds one: the nameplates' second line, the party frames, the
  tier-6 node's "Grants the title …". Was the class and the spec joined by " · " ("Warrior ·
  Berserker") until FS-E1ZDG § Change: The specialization name replaces the class name. A
  character with no specialization has no title (no nameplate line) and its **role name** is the
  class name. Replaces `classLore`'s old second names (IRON GUARDIAN, ARCANE MASTER, SHADOW
  RANGER, OATHLESS BLADE), which go entirely. Not a profile **rank** title ("Delver", "Warden").
  The specialization itself is game-service's term.
- **Heavy Shot** (FS-E1ZDG): the archer's right-click as the screen names it for every archer but
  a Shadow Ranger, whose reads **Shadow Shot**. Display only: the skill id stays `shadow_shot`.
- **Aim line**: the line an archer sees while holding to aim Shadow Shot, faint until a release
  would fire. Drawn for the aiming player only; the server never knows about it (ADR-0030).
- **Stance tell**: the raised blade over a mercenary while their parry stance is open.
- **Armed tell**: the blade carried at a mercenary's hip while their riposte is armed: at 3 parry
  charges for an unspecialized mercenary (built), at **2** for a Duelist and **never** for a
  Sellsword, whose left-click always plays the cut (FS-E1ZDG §L.45; locked, not built). The
  **riposte slice** follows the same rule.
- **Riposte slice**: the wide sword arc drawn when an armed mercenary cuts. Not the **cut**, the
  narrow arc of their ordinary left-click.
- **Shimmer** (FS-KZC92): a one-shot glitter over one character's body, played the moment an
  effect lands on them. It ends on its own and marks the moment only. It is not a lasting buff
  display. A concrete shimmer is a base (its motion) plus a **look**.
- **Granted shimmer**: the base played when no player is the source (a potion, scroll, shrine,
  world or NPC buff): glints winking over the body. The heal shimmer is one.
- **Invoked shimmer**: the base played when a player is the source (an ally's buff, a
  self-buff, a charge-up): a spiral winding up the body.
- **Look**: a shimmer's three colours, all `BARROW` tokens: `glint` (the glint body), `centre`
  (its hot core) and `light` (the glow it casts and pools at the feet). The heal look is
  `oxbloodText` / `vellum` / `oxblood`. Not a base: the same base takes any look.
- **Still glow** (FS-QE2QW): the soft, unmoving light behind a Runed or Fabled item's icon, in its
  rarity colour. It marks the tier for as long as the icon is shown.
- **Item glitter** (FS-QE2QW): the quiet loop of small glints on a Fabled item's icon while that
  icon is shown. Not a **shimmer**: a shimmer is one-shot, on a body, and marks a moment; item
  glitter loops, on an icon, and marks what the item is. It shares only the shimmer's glint.
- **Aura** (FS-1J1CB §E; locked, not built): a quiet loop of particles over one body, on for as
  long as that body is drawn alive, worn for a held specialization. Not a **shimmer** (one-shot,
  under 1200 ms, marks a moment; it does not count toward a shimmer's rules) and not **item
  glitter** (on an icon). Built on the shimmer's glint drawing and pooled per body; no light, drawn
  under the light-map, hidden with its body, stopped while it is dead. A shimmer plays over it in
  full. Two exist: the **ward** and the **gloom**. *Avoid*: "buff display", "effect" alone.
- **Ward**: the Spellwarden's aura: dim `necrotic` glints with `vellum` centres winking slowly on a
  faint shell round the figure, so they trace a shield. The look of the spec only; the
  Spellwarden's damage-to-mana effect is **Arcane Ward**, game-service's term (FS-E1ZDG §E).
  Always "the ward" for the aura, "Arcane Ward" for the effect.
- **Gloom**: the Shadow Ranger's aura: `umbra` motes with no hot centre, no glow and no light,
  rising a little off the figure and sinking back as they fade; it reads by hue. Not the umbra
  gloom a Shadow Shot carries in flight (FS-JTNPR), which belongs to the bolt: say "the shot's
  gloom" for that.

- **Logical view** (FS-ZAJMH): the coordinate space cameras and the HUD work in. Always **720
  units tall**; **1080 to 1280 units wide** depending on the shape of the space the game is given.
  At render scale 1 one logical unit is one CSS pixel of the
  old 1080×720 canvas. Scenes and HUD read it from the viewport module (`src/render/viewport/`),
  never from `cameras.main.width/height`, which are backing-store px. A pointer's `x/y` are backing
  px too: a HUD hit test maps them to logical units (`viewport.toLogical`). World aim keeps
  `pointer.worldX/worldY`.
- **Render scale**: backing-store pixels per logical unit. Displayed CSS size ×
  `devicePixelRatio` ÷ logical size, capped at 2 (`RENDER_SCALE_CAP`). Fractional is valid. Every
  scene's main camera is zoomed by it at origin 0; canvas text rasterises at it.
- **Pixel grid**: the 1/render-scale steps a camera's scroll is kept on (`keepOnPixelGrid`), so
  a still world keeps its px as the camera moves, at a fractional render scale too. With the
  camera's `roundPixels` kept on and every game object rounding whenever its camera does
  (`fullAuto`, set once in `src/render/viewport`, ADR-0057), every quad's corner lands on a whole
  backing px. Phaser 4 rounds a scaled or zoomed quad only on request, which is why it is asked
  for centrally rather than per object.
- **Stage**: the 1080-unit-wide layout a canvas menu (main menu, character creation) is built in
  (`STAGE_WIDTH`, the narrowest logical view). Its camera centres it in a wider view
  (`centreStage`), the backdrop reaching the view's edges; a menu's own hit test reads a pointer
  in stage units (`stagePoint`). Not the HUD: HUD widgets keep to the view's edges by anchors.
- **Game frame**: the DOM element that holds the canvas and Phaser's DOM container. It is what
  goes fullscreen, from the OPTIONS panel's **Fullscreen** row; nothing stands over the canvas
  (FS-T3DWX). The top-right HUD stands in the corner the button used to keep.
- **Windowed** / **fullscreen**: the game frame's two states on the `/game` page.
- **Pointer look** (FS-KYPQ9 § Change: The pressed hand): the game's one writer of the canvas's
  cursor (`PointerLook`, `src/render/cursors/pointerLook.ts`), one per game on its registry. It
  shows the base the scenes set (`PointerBase`: the bone hand, the strike-mark over a monster, or
  the browser's cursor), the hand pressed while the left button is held. A scene with the art
  makes it (`ensurePointerLook`), one without only finds it (`findPointerLook`). Not a **look**
  (a shimmer's three colours), and its base is not a shimmer's base. *Avoid*: "the look" alone.

## Enemy terms (FS-C8VM7, FS-3103M; locked, not built)

What the client draws of the Spire's roster and its bosses. The server owns the rules
([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md) "The Spire's roster" and
"Bosses"); these are the words for what the screen shows.

- **Size tier**: how big a look is drawn against a player (`SIZE_TIERS`: fodder, brute, boss). Not
  the server's **level tier** (a monster-level bucket that unlocks variants); say "size tier" or
  "level tier", never a bare "tier".
- **Family**: the variants that share one body; the client uses it for the stand-in (the family's
  tier-1 look) and for size (a family's size tier). The goblin's stand-in is the ghoul, the ogre's
  the troll, the dark warrior's the ghoul.
- **Variant**: a named Spire monster on its own sheet (`creature_<archetype>_base`), a recoloured
  step of its family or a new rig's. Keyed, like every look, by `archetype`.
- **Floor pool**: the variants a Spire floor spawns, named by the floor map's `enemy_pool`; the
  client uses it only to fetch and evict variant groups. It never names a boss.
- **Champion look**: a `boss: true` monster whose look is not boss size: drawn from its variant's
  sheet at the boss size tier, with the boss plate and its server-authored "<Name> the <Epithet>".
  *Avoid*: "elite" for it (an elite is a washed, prefixed standard monster).
- **Monster ability effect**: what the client draws for a monster ability: a **telegraph** (the
  area or cone on the ground, from the state's `ability` object, filling toward its landing) and
  an **impact** when it lands, plus the `thrown_dagger` and `ogre_rock` flights. The body plays its
  `attack` clip for `action: "ability"`. Always "monster ability" where the player's class
  **ability** or **tree ability** (the ability bar) could be meant.
- **Vorsk**: the green demon's screen name (FS-3103M); its archetype and sheet stay `demon`.
  "Green Demon" is the old name.
- **Tome of Filth** and **Altar of Consecration**: the two small props of a tome run (FS-3103M):
  the tome hidden on a lower floor (`tome`), the altar on a higher one (`altar`, `burned`). The
  party carrying the tome is `tome_carried`, not a bag item.
- **Summon**: burning the tome at the altar after the client's "Burn tome?" confirm, which brings
  Vorsk. The screen's lines for it are the client's own copy.

## Spire floor terms (FS-5FZ4J, FS-9JV5K, FS-4EC7Z)

What the client draws and says of a sealed floor, its respites, the merchant and the encounters.
The server owns every rule ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md)
"Sealed floors", "The wandering merchant", "Encounters"); these are the words for the screen.

- **Seal**: what keeps the stairs shut. The screen names the floor's seal by its kind (Lever
  Order, Weighted Plates, The Hidden Key, The Chasm, Braziers) and says when it **breaks** ("The
  seal breaks."). Sealed stairs refuse with a line, never silently. *Avoid*: "locked stairs".
- **Seal piece**: a lever, pressure plate, stair key, bridge lever or brazier, drawn as a run
  fixture. A lever shows up or down; a plate shows pressed; a brazier lit or cold.
- **Stone block**: the pushable block drawn on the cell grid; it slides a cell when pushed.
- **Trap**: a hazard drawn only once the server sends it (that is, once the party has detected
  it): faint when first detected, then its **spring** (spikes up, darts, a fire jet, a gas puff)
  when it fires. Never drawn from a guess. Kinds keep the server's names: spike plate, dart wall,
  fire jet, tripwire, gas vent.
- **Poison**: the delver status, shown as the **poison tint** (a sour bile-olive, `palette.poisoned`)
  on the poisoned delver's own health bar and on a teammate's overhead bar; it has no status mark.
  Never "venom" or "toxic" in copy.
- **Status mark**: a small mark on the UI scene beside the delver's own health bar, one per lasting
  status, with a hover line. The Blessing is the first and, for now, the only one. *Avoid*: "mark"
  bare, which is the contract's target (**Mark**).
- **Secret door**: a wall cell drawn as plain wall until detected, then with **faint cracks**;
  **Search** is the hold-interact on it ("Searching…", the same bar as a timed open). Opened, it
  draws as a doorway into the **hidden room**, which joins the minimap only then.
- **Healing fountain**: a stone basin with clear water; **dry** once its pool is spent (still
  drawn, no water, no prompt).
- **Hallowed altar**: the Altar of Consecration's model in warm gold, pale stone and candlelight;
  **Pray** is its 2 s hold-interact. Never "the altar" bare where the Altar of Consecration could
  be meant.
- **Blessing**: the delve-long buff a prayer grants the party, shown as a status mark with its
  line ("Blessed: better finds, quicker resource"). Gone on death.
- **Wandering merchant**: the run NPC with a pack and lantern; talking to him opens the **wares
  panel**: each ware's icon, name, price in gold and count left, and the buyer's purse line. A
  buy waits on the server ("Paying…") and then lands in the bag or says why it did not.
- **Antidote**: the bag item that ends poison, drunk from the bag (**Drink**).
- **Restoring Draught**: the bag item that refills half the class resource, drunk from the bag (**Drink**), sold by the merchant.
- **Wolf**: the player-facing name of the archer's summon (*Call the Wolf*); code, sheets and the wire keep *hound* (FS-X2CMM §Change: The archer's wolf).
- **Roll** (FS-7P736): Space's dodge, predicted like walking; **rolling** while it runs; the **roll pip** on the HUD shows its cooldown. Works in every world but the **town** (ADR-0118).
- **Encounter NPC**: a pilgrim, captive or cutthroat drawn from the town cast's looks with a
  variant tint, gear and face; speaks with a short **over-head line**. *Avoid*: "monster" for one
  until it turns hostile, and "mob" in copy.
- **Hired ally**: an encounter NPC on the party's side, drawn with an ally plate (a party-coloured
  name and health bar over the head).
- **Mark**: the contract's target, drawn as a humanoid in its own variant look; never on the
  minimap. The mercenary sees its **heading** ("last seen to the east") and the contract's end:
  **Contract Settled** (the buff) or **Contract lost**.

### Plunder and finds (FS-T60CR, FS-0CQS4, FS-9TR4A, FS-R82P4, FS-3R0CV; locked 2026-11-29, not built)

- **Pouch** — the run gold a player carries unbanked in a run, shown while they are in the run.
  **Not the purse** (the banked account gold the purse line shows). Where the pouch shows is open.
- **Gem** — a diamond or fulgurite, each with its own plunder icon; a diamond find is meant to
  excite, fulgurite more so. Shown as counts in the gear overlay beside the purse line.
- **Reveal key** — held down in a run, it outlines every interactable in view that the client
  already has: coffers, levers, doors, plunder, NPCs, detected secrets. Client-only; it reveals
  nothing the server has not sent. *Avoid*: "highlight mode", "x-ray".
- **Potion size** — how a health potion is named and shown (its share of the player's max
  health), never by rarity colour.
- **Way out** — the opening at the fallen top boss that a player steps through to escape the
  barrow. Not the escape door.
- **Enchanting panel** — the smith's panel in the smithy: one item slot, and an enchant action not
  yet usable.

### Mystery walls, the hidden escape and kept floors (FS-36KZS, FS-2A6D8, FS-544VP, ADR-0120; locked 2026-12-05)

The server owns every rule ([`game-service/CONTEXT.md`](../game-server/game-service/CONTEXT.md)
"Mystery walls, the hidden escape and kept floors"); these are the words for the screen.

- **Mystery wall** — a section of a room's wall, drawn as plain wall in the floor's wall theme until
  the server sends it (once the party has detected it), then with a **hairline seam**; the reveal
  key outlines it like a coffer or a switch. Opening it is a 5 s timed interact shown on a bar, with
  dust and spreading cracks while it runs; on completion the section sinks into the floor and the
  lore line "You have shifted the balance of magick in the air." shows. **Not the secret door**,
  which stands in a corridor and shows faint cracks. *Avoid*: "channel" (chat's word on screen).
- **Mystery chamber** — the small alcove an opened mystery wall shows, arriving with the re-sent
  floor map. It holds the switch, the escape door, the wandering merchant or a better coffer. Not a
  room and not a hidden room.
- **The hidden escape** — the run's one escape door and its switch, each behind a mystery wall on a
  different floor. The **escape door** is an arched barrow doorway set into its chamber's back wall,
  in two looks: **locked** (a stone slab, dim runes, an iron bar) and **unlocked** (the slab sunk,
  runes lit, cold light spilling out), with a short opening animation when it unlocks in view.
  Pulling the switch raises a run-wide lore line. Not the **way out**.
- **Altar of Transferring Light** (FS-544VP) — the Altar of Consecration's model in its
  `transferring` look (cool pale stone, a silvered top, a soft pale light over it), from the
  `transfer_altar` sheet, with its own held light; marked on the minimap once seen. E on it in
  reach opens the **pick** (E targets carry no label on screen).
  Never "the altar" bare where the hallowed altar or the Altar of Consecration could be meant.
- **Send home** (FS-544VP) — the player giving one find from this run to the Altar of Transferring
  Light, once per run: it leaves the bag at once and waits in the stash. E on the altar opens the
  **pick** (or, with `sent_home` already set or no `unsafe` bag item, shows the `already_sent` or
  `nothing_to_send` line and opens nothing). When `sent_home` turns true: "The light takes it home.
  It waits in your stash."
- **Pick** (FS-544VP) — the small UI-scene panel titled "Altar of Transferring Light", one row per
  eligible bag item in bag order (icon, name in its rarity colour, item tip on hover, a **Send**
  button). Send sends the `interact` with `item_id` and closes it; ×, Esc or walking out of reach
  closes it and sends nothing. Opened by the client, as the wares panel is. Not a bag mode, and
  nothing to do with the class page Pick the Lock.
- **Offering** (FS-544VP) — the 2 s wait after Send, drawn as the timed-open bar labelled
  "Offering…" while `timed_open.target_kind` is `offer`. Interrupted, it costs nothing. *Avoid*:
  "channel".
- **Sent home** (FS-544VP) — the small tag beside a carried item in the **settlement record** whose
  `sent_home` is true: the item that still came home, on any outcome, a death included. The
  player state's `sent_home` is the same flag for the player's one use. The server's
  **sent-home record** is what carries it; the screen never names that.
- **Kept floor** — a floor the party has already visited in this run, which the server restores as
  it was left. The **stairs down** stand where the party arrived on every floor above the run's
  first and take it back to the floor below. The client keeps each kept floor's explored fog for the
  run, so a return shows what was already seen.
- **Floor change** — the run's count of floor changes, sent as `floor_change` on the run state and
  every `floor_map`: one more at every floor change, up or down. A frame or map with a higher
  `floor_change` than the one held is a new floor; a lower one is a late frame and is dropped,
  whatever its floor number (FS-2A6D8 §F R35, §G R38). *Avoid*: "arrival" for it (on the server,
  **Arrival** is a handoff's connection reaching the host; here it is coming into a place, the
  arrival card's word).

## Quest terms (FS-VHYYH; locked 2026-12-11, not built)

The server's terms hold as game-service's CONTEXT defines them: **quest**, **objective**,
**progress**, **accept**, **turn in**, **quest giver**, **quest reward**. The client adds only these.

- **Quest log**: the window listing the character's quests in progress, each objective's progress,
  which are ready to turn in and to whom, with the abandon control. A UI-scene panel, opened in the
  hub, the fields and a run. **Never "journal"**: the **Hunter's Journal** is the archer's page.
- **Quest log icon**: its corner icon, a bronze knockout (ADR-0080). Not the settlement **record**
  scroll and not the "Take a Contract" page icon, whatever shape it takes.
- **Ready to turn in**: the client's words for a quest whose objectives are all met. *Avoid*
  "complete" and "done" for it; a quest is done only after its turn-in.
- **Quest marker**: the mark over an NPC that has something for this player: an exclamation mark
  for an **available** quest, a question mark for a held quest **ready to turn in** to them, and
  the same question mark over an NPC a held quest in progress still sends the player to **talk**
  to (its current talk objective; `talk` in code, FS-VHYYH R54). Ready wins, then talk, then
  available. The player's own, unlike the function marker (FS-MRZH7), which everyone sees alike.
- **Tracked quest**: a held quest the player keeps on the screen in the **quest tracker**, at most
  three, ticked with the log's Track control or tracked on accepting while there is room. The client's
  own choice, kept in the browser per character and never sent. *Avoid* "pinned", "watched".
- **Quest tracker**: the HUD piece on the right of the screen under the top-right column listing the
  tracked quests and their progress, foldable to its "Quests" header. Not the **quest log**.
- **Quest store**: the client's copy of the server's **quest list**, which the quest log, the icon's
  mark, the quest markers and the dialogue rows all read.
- **Notes**: the met objectives' **objective notes** (game-service's term), shown under a quest's
  description in the quest log as they are met. **Never "journal"**, here as for the log.
- **Quest step**, **current step**: game-service's terms. The quest log shows a stepped quest's
  steps up to the current one; the quest tracker its current step alone.
- **Quest tab** (FS-JSMBB; locked 2026-12-11): the inventory's tab of quest items, beside
  **Bag**, that shows the character's **quest items** (game-service's term: derived from quest
  progress, never items), one slot each, stacked "×N", look only. Not a bag, not the stash.
  *Avoid* "Quest items tab".
- **Notice board** (FS-S7HGK; locked 2026-12-11): the board in the town, an NPC of function
  `notice_board` that is drawn as a baked prop, never a person. Pressing E at it opens the **notice
  board window** (FS-S7HGK §Change: The notice board window), not a dialogue card: the board is the
  one NPC with no card. Always in full: "board" alone is the leaderboard's or the
  sound board's. Which quests are **posted** to this character and the **rollover** are the server's;
  the client draws the quest list it is sent and judges no period. It counts down to the rollover
  moments the list carries (`board_rollovers`) for display only (**time left**).
- **Notice board window** (FS-S7HGK §Change: The notice board window; locked 2026-12-12, built by
  I-S7HGK-19, its details pane's Posted by, objectives, rewards and Accept or Turn in by I-S7HGK-20):
  the UI-scene window E opens at the notice board, in the middle of the screen: a wooden board under
  the **Daily tab** and **Weekly tab** and the **board countdown**, the shown tab's **notices** pinned on
  it, and the **details pane** on its right. Holds the player still, as a card did. *Avoid* "board
  card" for it (the card it replaced) and "quest board".
- **Notice** (the same Change): one board quest as a sheet of aged parchment pinned to the notice board
  window's old wood, slightly askew, torn, burnt at its edges, creased and curling, in one of three paper
  hues of one brightness, painted by its quest id; its name and its **notice summary** written on it in
  the **notice hand**, with a pin, a wax seal and a border in its **notice rarity**'s colour. Its state shows on it: plain when
  available, a **Taken stamp** when held in progress, a glow and "?" when ready to turn in, faded with a
  **Done stamp** when done this period. In the player's words and inside the window's own code,
  "notice"; anywhere else always **board notice** (`boardNotice`), since a bare "notice" is a screen
  line (`questNotices.ts`, the town's notice line) and the disconnect notice is a panel.
- **Notice hand** (owner, 2026-12-12): the hand-written face a notice's name and summary are written in
  (Fondamento, `CANVAS_FONT.notice`, `noticeHand.ts`), on the board's notices alone; the details pane and
  the rest of the window stay in the body serif. *Avoid* "notice font" for the rule (the guideline's "The
  notice hand").
- **Notice rarity**: a board quest's rarity (game-service's **rarity**, `rarity` in the golden), shown
  in the gear's five rarity colours (`palette.rarity`) on a notice's pin head, seal, border and name,
  and in words in the details pane. Its five names, `common` to `legendary`, are the colour tokens'
  names, not items-service's **rarity tiers** (Normal, Uncommon, Rare, Runed, Fabled), which an item
  carries: an item has a rarity tier, a board quest a notice rarity. Never a fill. *Avoid* "difficulty"
  and "tier" for it (a **level range** is a board quest's tier).
- **Notice summary**: a board quest's one-line **summary** (game-service's term, at most 60
  characters) written on its notice under the name. Not its **description**, which the details pane
  and the quest log show. *Avoid* "subtitle", "blurb".
- **Details pane**: the right side of the notice board window, showing the chosen notice: name and
  rarity, **Posted by**, **time left** while held, description, objectives (with progress while held),
  rewards (with item tips), and Accept or Turn in. Not the quest log's pane, though it shows a held quest
  the same way.
- **Taken stamp** (board), **Done stamp**: the stamps on a notice, "Taken" on a board quest held in
  progress, "Done" on one done in the current period of its cadence (the faded notice that replaces the
  card's **done row**). Not the letter panel's **Taken** wax stamp, which marks a letter's enclosures
  taken: say "the notice's Taken stamp" where both could be meant.
- **Done row** (FS-S7HGK R22; retired: the **Done stamp** replaced it with the notice board window): the
  row the board's card had for a board quest done in the current period of its **cadence**. Say "Done
  stamp" now.
- **Cadence**, **daily quest**, **weekly quest**, **weekly period**, **withdrawn**: game-service's
  terms (FS-S7HGK §Change: Board quests expire at the rollover; weekly quests). The client reads a
  quest's cadence from the golden and never withdraws anything itself: a withdrawn quest leaves the
  quest store with the next quest list.
- **Time left**: the label on a held board quest in progress or ready, "Daily · 3h 12m left" or
  "Weekly · 3d 4h left", in the quest tracker, the quest log's pane and the details pane: its cadence
  and the time to that cadence's next rollover by the client's own clock; drawn red in its last 30
  minutes, "<1m" included (**urgent**, owner 2026-12-12), as the board countdown is. *Avoid* "timer" (a
  run's or a buff's) and "expires" for it.
- **Board countdown**: "New notices in <time>", counting to the shown tab's next rollover: beside the
  notice board window's tabs. Not
  the party ready check's **countdown** (FS-B3NDZ).
- **Daily tab**, **Weekly tab**: the notice board's two tabs, each showing the board quests of its
  cadence (owner, 2026-12-12: tabs, not sections), at the top of the notice board window. It opens on Daily; Tab or a press flips them; a tab wears the board's mark ("?"
  or "!") over its own quests; an empty tab shows a faint line ("No notices today." / "No notices this
  week.") in place of notices. Not the inventory's **Quest tab**.
- **Posted by**: the line under a board quest's name, in the details pane (I-S7HGK-20) and in the quest log, naming its **poster** (game-service's term).
- The client shows progress as the server sends it and never counts a fact itself; quest items
  are drawn from it, never kept.

## Dev gallery terms (FS-1819Q)

- **Tracked family**: a kind of visual piece the dev gallery must show in full. Listed once in
  `src/dev/gallery/families.ts`; v1 tracks effects and item icons.
- **Gallery card**: one entry in a tracked family: a name plus a one-line demo, or a one-line
  reason why it can't be demoed.

## Mapping table

| Screen says | REST / auth | WS protocol | SPECIFICATION.md |
|---|---|---|---|
| player | `Member`, `member_id` | `player`, `player_id`, `current_player` | "player" |
| a delve | — | `game`, `session_id`, `find_game`, `end_game` | "escape run" |
| the Spire | — | the instance world | "escape run" (the instance) |
| Gentle Meadows, the Forlorn Fen (once the Forlorn Forest) | — | `world_type` `field` | "field world" |
| the town | — | `world_type` `hub` | "hub" |
| the Inn, the store, the smithy, the chapel | — | walls sharing a `house_id` | "enterable town building" |
| relic, plunder | `/api/items/*` | `items[]` | "loadout", "items" |
| chest, sack, bone heap | — | `containers[].kind` `chest` / `sack` / `drop_pile` | "container" |
| the party | — | `party_update`, `party_id` | "party" |
| travel to the leader | — | `world_handoff` (to a hub) | "Travel to the party leader's village" |
| a letter, Take | `/api/mail/*`, `claim`, `claimState` | `mail_arrived` | "mailbox", "claim a letter's enclosures" |
| a champion, "<Name> the <Epithet>" | — | `monsters[]` with `boss: true` and a variant `archetype` | "champion bosses" |
| Vorsk | — | `archetype` `demon` | "summoned demon boss" |
| burning the tome | — | `tome`, `altar`, `tome_carried` | "tome and altar summoning" |

## Voice rules that ride on the vocabulary

- **Grim and terse.** Dread over spectacle; rumor over exposition.
- **Money clarity overrides lore.** Real-money and subscription flows use unambiguous verbs —
  "Subscribe", "Pay", the actual price. Never hide a paid action behind flavor. Reserve
  "Acquire" / "Claim" for in-game-gold purchases. (Design guideline, Part II, Voice & tone.)
- **No lore in error messages that must be acted on.** A player who cannot log in needs to know
  why, not that the gates are barred.

## Open

- ~~**Delve** and **the Spire** assume every run leads into the Spire.~~ Resolved 2026-10-29
  (FS-X2F2H): "delve" stays the Spire's own word. The places elsewhere are **field worlds**, not
  runs, and a field visit is not a delve.
- ~~**World theme** names only how a run is drawn. Whether each field world gets its own world
  theme (the forest on the exterior theme's ground family) or a separate term is decided at
  write-a-spec for FS-X2F2H / FS-3QHQZ.~~ Resolved 2026-10-30 (FS-3QHQZ amendment): a separate
  term. A field is drawn by its **field look**, keyed by field id; **world theme** stays "how the
  client draws a run".
- **Class display names.** The class-select screen says WARRIOR / MAGE / ARCHER (`classLore.ts`),
  the art sheets say knight / wizard / archer, and the design talk says Knight / Wizard. Which
  name the screen uses is unsettled. The Mercenary (FS-MAMHR) is "Mercenary" in every layer.
- ~~The **HUB** world (refactor plan) has no lore name yet — "hub" is an engineering word.~~
  Resolved 2026-10-30 (FS-B0H2D scoping): it is **the town**, the word the owner uses and the
  Elder's tale already speaks. A proper name for the town (if it ever gets one) is still open.
- **Escaping vs dying.** The end-of-run overlay distinguishes them (`current_player === null` ⇒
  escaped) but the vocabulary does not. The guideline offers *"Few return whole"* for death; the
  successful case has no term.
- ~~**"Claim" on a letter vs the voice rule.** *Voice rules* reserve "Acquire" / "Claim" for
  in-game-gold purchases; FS-1GZGD's charter put "Claim" on the letter's button, where nothing
  is bought. Kept as the charter decided; whether the voice rule should name letters too, or the
  button should take another verb, is unsettled.~~ Resolved 2026-11-04 (FS-1GZGD amendment, A5,
  the user): the button takes another verb, **Take** → "Taking…" → "Taken", with a "Taken" stamp.
  The voice rule stands unchanged; "claim" survives only in code and API names.
- `game-server/game-service/CONTEXT.md` is still empty. When it is populated, the protocol column
  of the mapping table above becomes a link rather than a restatement.
