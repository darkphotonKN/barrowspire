# FS-310T5: The Spire's objects speak

> Status: work-order · SPECIFICATION.md: none of its own: a change FS spanning several capabilities. It changes "Spire messages as lore lines", "Floor seals", "Challenge rooms", "Dungeon NPC encounters and hired allies", "Minimap", "Gear and bag overlay", "Hidden caches, wall clues and shortcuts" (`game-client/SPECIFICATION.md`), "Bag capacity limit" and "Interaction system for proximate openables" (`game-server/game-service/SPECIFICATION.md`; the latter FS-none, its line kept as is: the interact refusals name their reason, §F R28-R29), through their owning FSs: [FS-5FZ4J](5FZ4J-sealed-floors.md) §J R53 (the seal's and the statuses' lines leave the HUD notice), [FS-9TR4A](9TR4A-challenge-rooms.md) §F R41 and its Out of Scope (the challenge lines; challenge pieces on the minimap), [FS-4EC7Z](4EC7Z-dungeon-encounters.md) §G R31, R33 (the cage key and the pilgrims' loss; its cast refusals stay HUD), [FS-SRA9J](SRA9J-fog-of-war-and-minimap.md) §E.22 (the minimap's marks), [FS-XWHZP](XWHZP-spire-messages-as-lore-lines.md) §D R16 (its copy table grows), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) §B R14, R20-R21 and §D R31-R34 (a carried key takes a bag space, client and game-service), [FS-0CQS4](0CQS4-hidden-finds-and-the-reveal-key.md) R41 (a detected shut shortcut is marked); each carries `## Change: The Spire's objects speak → FS-310T5` · Related: [FS-56CKV](56CKV-minimap-look-and-run-hud-layout.md) (the glyphs' look, the map mode icon and its hint), [FS-1SEF0](1SEF0-minimap-modes-enlarged-and-overlay.md) (the modes), [FS-P0HSP](P0HSP-town-and-field-minimap.md) (the town's marks and their side-by-side rule), [FS-R82P4](R82P4-top-boss-way-out.md) (the way out's mark), [FS-3103M](3103M-vorsk-summoned-by-tome-and-altar.md) (the tome and altar), [FS-DQ0VV](DQ0VV-destroy-a-bag-item.md) (drag to the trash), [FS-1819Q](1819Q-dev-gallery.md) (gallery cards and tracked families) · Related ADRs: [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (tokens only), [ADR-0025](../adr/0025-the-web-ui-and-the-game-canvas-have-separate-palettes.md) (the canvas palette), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) (art built in code), [ADR-0086](../adr/0086-which-interface-goes-in-the-ui-scene-and-which-stays-in-the-world.md) (UI scene vs world) · Vocabulary: [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) (lore line, bag, minimap, map mark, seal, seal piece) · Surface: game-client, game-service (no proto, gateway or generated-code change)

> Promoted `--from-thread` on 2026-12-02 from the scope-it notes of the `spire-objects-speak`
> charter run. The owner approved the charter whole; nothing was asked of anyone. Amended the same
> day, before any issue was built, by the owner's override "do the server work": A5 (the
> reason-less interact replies get reasons) is In, and B2 is overridden (a carried key takes a real
> bag space, counted by game-service). Both are marked **(charter default A5 / B2, owner
> override)**. Corrected the same day by the owner: a change FS with no thin line of its own
> (`docs/specs/README.md`); on ship this FS and its owning FSs' `## Change:` stubs are marked, no
> line is ticked.
>
> **Markers.** **(charter default: <reason>)** is one of the charter's locked defaults A1–C5,
> which the owner approved. **(promotion default)** is what the charter left open, settled here
> as the smaller v1, with its reason. Every line of copy, every name and every glyph is a starting
> value (tune freely). Visual calls are delegated (the owner's standing art rule): decided by the
> developer, judged after on the gallery cards and a screenshot. Code citations are against the
> tree at `95aa9eca`.

## Summary

Inside the Spire, the objects the party touches still answer in the plain HUD notice: a green box
for "The seal breaks.", a red one for "Wrong. The levers spring back.", "Blessed." and "Poisoned."
as system toasts. After this change every message a Spire object or floor event raises is a
**lore line** (FS-XWHZP), in the hope, lore or dread tone, and the flat ones are rewritten in the
barrow voice; the interface's messages stay HUD notices. The two refusals the server still sends as
bare free text ("escape door is locked", "too far away to interact") get reasons in game-service,
and the client writes their lines. The keys the party carries (the stair
key, the reliquary key, the cage key) show as **key cells** at the end of every member's bag, each
with its own icon and a tip that says it never leaves the barrow; each takes a real bag space,
counted by game-service toward every member's 30. And the minimap marks every fixed
floor object the party has found, traps, gates, levers, stones, keys, caches, altars, each family
with its own glyph and, on hover, its name.

Why (owner): "objects that give messages when clicked" should sound like the world; the keys
"can't be escaped with, just used temporarily, with a tooltip saying so"; the map should mark
"traps, stones, objects, clues and gates found".

## Bounds

- **May touch:** `game-client`: the line copy and watches (`src/ui/sealLines.ts`,
  `challengeLines.ts`, `encounterLines.ts`, `statusLines.ts`, `loreCopy.ts`), the bag and gear
  overlay (`src/ui/bag.ts`, `GearOverlay.ts`, `uiSceneGear.ts`, `uiBridge.ts`), new pure modules
  for key cells and map marks, a code-drawn key icon module (`src/render/art/`), the minimap
  (`src/ui/minimap.ts`), the run scene's call sites (`src/scenes/BarrowspireScene.ts`), the dev
  gallery (`src/dev/gallery/`), their tests. `game-service` (owner override): the interact
  refusals' reasons (`internal/game/`: `session.go`, `seal.go`, `tome.go`, `way_out.go`,
  `class_book_draught.go`, `run_currency.go`) and the bag's capacity check (`session.go`
  `bagFull` and its callers, `purchase.go`), with a carried-keys helper beside them, and their tests.
- **May not touch:** the proto, the gateway, auth-service, generated code (no change needs them: the
  reply's `reason` field and the key flags already ride the wire), the WebSocket shape, the
  matchmaker (`internal/matchmaker`, `internal/match_queue`), the town's and the fields' minimap
  (`WorldMinimap`, `worldMinimapController.ts`), or the existing text of any FS. No new colour
  token (tones and inks are existing `palette` names, ADR-0013). No sourced art (ADR-0021).
  The layering and the ADRs hold.

## Requirements

### §A. The world's lines are lore lines

1. **Every message a Spire object or floor event raises is a lore line** (FS-XWHZP's piece, its
   queue, timing, place and floor-change clear unchanged), never a HUD notice: the seal's replies
   and events, the challenge rooms' (the portcullis, the reliquary key), the encounters' world
   events (the cage key taken, the pilgrims lost), the cage's own refusals, and the player's
   statuses Poisoned and Blessed (their causes are a trap and the hallowed altar). **(charter
   default A1: the owner's ask is "objects that give messages when clicked"; these are the
   green/neutral ones)**
2. **The cage's refusals on an `interact` reply are the world's.** The `ENCOUNTER_REPLY_REASONS`
   reach the client on two replies: `interact` (the cage refuses `cage_locked` or
   `too_many_allies`, game-service `captives.go`) and `cast_skill` (the Ledger pages and Pick the
   Lock). On an `interact` reply each is a lore line in its existing words; on a `cast_skill`
   reply each stays the HUD notice (R5). **(promotion default: A1 covers the cage as an object; A2
   names only the cast's refusals as the HUD's)**
3. **One reply, one line.** An `interact` reply raises at most one lore line and never also a HUD
   notice. A reason that says nothing today still says nothing: `lever_down`, `door_open`,
   `altar_prayed`, `altar_burned`, and the empty frame after every reply.
4. **Tones** **(charter default A3: maps the three HUD tones onto the lore tones)**: progress and
   gifts → `hope`; neutral reads and refusals → `lore`; harm → `dread` (with FS-XWHZP R9-R10's
   ember burst and tremor, and R12's place ahead of waiting non-dread lines). No world line stands
   on a green backing.
5. **These stay HUD notices**, unchanged: the class book's cast refusals (`cast_skill`), the
   contract's settled and lost, a currency plunder, a purchase answered, an equip refused, a drink
   refused, "Your bag is full.", and everything FS-XWHZP R20 already keeps there. **(charter
   default A2: they are the interface's or an ability's, FS-XWHZP R20's split)**
6. **The lines and their copy** **(charter default A4: lines already in voice stay; the flat ones
   are rewritten; every line a starting value, tune freely)**:

   | Key | Source | Tone | Line |
   |---|---|---|---|
   | seal arrival | the first broadcast of a sealed floor (an arrival's, as today) | lore | kept: "The stairs are sealed: *Kind*." |
   | seal stage rises | `seal.stage` rises | hope | kept: "The first seal breaks. Another holds." |
   | seal broken | `seal.broken` turns true | hope | kept: "The seal breaks." |
   | `stairs_sealed`, `gate_sealed` | interact reply | lore | **rewritten:** "The seal holds. *Kind* bars the way."; with no seal in the state: "The seal holds. Nothing here will give." |
   | `lever_wrong` | interact reply | lore | kept: "Wrong. The levers spring back." |
   | `mural` | interact reply | lore | kept: "The mural shows: *Glyph*, *Glyph*, *Glyph*." |
   | `shrine` | interact reply | lore | kept: the three shrine lines, in turn |
   | `portcullis_shut` | interact reply | lore | kept: "The portcullis will not lift by hand. A winch, somewhere." |
   | braziers gutter | a Braziers window ends unbroken | lore | kept: "The braziers gutter out." |
   | stair key taken | `seal.key_carried` turns true | hope | kept: "The stair key. Now the gate." |
   | reliquary key taken | `reliquary_key_carried` turns true | hope | kept: "A small iron key. Some lock on this floor wants it." |
   | cage key taken | `cage_key_carried` turns true | hope | **rewritten:** "The cage key, cold and heavy. Someone waits behind those bars." |
   | pilgrims lost | FS-4EC7Z R33's loss | dread | kept: "The pilgrims are lost." |
   | `cage_locked` | interact reply | lore | kept: "Locked. Find the key." |
   | `cage_open` | interact reply | lore | kept: "The cage is already open." |
   | `too_many_allies` | interact reply | lore | kept: "Too many follow you already." |
   | any other encounter reason | interact reply | lore | its existing words |
   | `door_locked` | interact reply (§F R28) | lore | **new:** "The door will not give. Its lock holds fast." |
   | `too_far` | interact reply (§F R28) | lore | **new:** "Out of reach. Come closer." |
   | poisoned | `poisoned_for` appears on the player's own state | dread | **rewritten:** "Poison in the blood. It burns as it climbs." |
   | blessed | `blessed` turns true on the player's own state | hope | **rewritten:** "The altar's grace settles on you." |

   `door_locked` and `too_far` **(charter default A5, owner override: the owner's ask; no server
   free text reaches the screen on these)** are keyed in FS-XWHZP's reply table (`loreCopy.ts`);
   FS-XWHZP R17's fallback (an unkeyed reply's words as a `lore` line) stays for anything else.
   A `too_far` reply still counts as a refused reach for the chest (FS-KE075 §J R60), as today.

   The copy stays one pure table per source, tested without a canvas. *Kind* and *Glyph* are named
   as today (`sealKindName`, the titled glyph words).
7. **The transition rules stay as they are:** each event fires against the previous broadcast on
   the same floor; the first broadcast after a connect, a reconnect, a restart or a floor change is
   the baseline and says nothing, save the seal arrival's line on an arrival (FS-5FZ4J §J R53,
   FS-PQ2TW R8). Poisoned and Blessed are the player's own (`current_player`); the rest are the
   party's, said to every member.
8. **The seal arrival's line survives the floor change's clear.** FS-XWHZP R15 takes every line
   down on a floor change; the new floor's arrival line is said after that clear, so it shows.

### §B. Key cells in the bag

9. **A key cell per carried key** **(charter default B1: the flags are party-wide; build art,
   never source it)**: while the state says the party carries it, each key shows as its own cell
   in the bag of every member in the run: the **stair key** while `seal.key_carried`, the
   **reliquary key** while `reliquary_key_carried`, the **cage key** while `cage_key_carried`. In
   that order **(promotion default: the floor's way up first)**. The hub and the fields never show
   one (the flags are never sent there).
10. **Each key has its own icon, drawn in code** (the currency icons' way, `currencyIcons.ts`, or
    canvas graphics; the developer's call), in existing tokens: the stair key iron and heavy, the
    reliquary key small and brass (the reliquary key's look is the stair key tinted brass, FS-9TR4A
    R38), the cage key a rough iron ring-key. Art the developer's call, judged on the gallery card
    (R26).
11. **It sits after the items and takes a real space** **(charter default B2, owner override: the
    owner's "take a space")**: key cells take the wells right after the last item, in R9's order,
    and each counts toward the 30. The `N / 30` label reads items plus carried keys, and the
    client's full-bag pre-checks (FS-HRH2J R20, R21: unequip, a take from a container view) read the
    same sum, matching game-service (§F R30).
12. **Over 30 reads as today's over-capacity bag**: taking a key is never refused by a full bag
    (§F R31), so 30 items and a key read `31 / 30` in the over-capacity tone, and the grid grows a
    row as FS-HRH2J R23 draws it, its wells past the 30th tinted as over capacity, a key's well
    among them.
13. **It takes no action** **(charter default B3)**: no drag (so no trash, FS-DQ0VV), no equip or
    unequip (right-click and E do nothing over it), no drop, sell, list, stash, compare or chat
    link. A press on it does nothing.
14. **Its tip** **(charter default B3: the owner's "can't be escaped with, just used temporarily,
    with a tooltip saying so")**: hovering a key cell shows a tip in the item tip's ground and type
    (`itemTip.ts`), with three lines: the key's name, what it opens, and that it stays in the
    barrow. Starting copy (tune freely):

    | Key | Name | Opens | Stays |
    |---|---|---|---|
    | stair key | Stair Key | "Opens the seal's gate on this floor." | "Bound to the barrow. It will not leave with you." |
    | reliquary key | Reliquary Key | "Opens the locked reliquary on this floor." | the same |
    | cage key | Cage Key | "Opens the captives' cage on this floor." | the same |

    The name in vellum (no rarity colour: a key has none); the stays line in the tip's muted ink.
    Tokens only.
15. **It follows the state** **(charter default B4: no memory)**: the cell goes when the flag
    clears (the key used, a new floor, the run's end), its tip with it if hovered; it comes back if
    the flag does.

### §C. Map marks for what was found

16. **The minimap marks every fixed floor object the state sends** **(charter default C1: the
    owner's "traps, stones, objects, clues and gates found")**, beside today's switch, escape door,
    way out, stairs and revealed secret door:
    - detected traps (`traps`);
    - seal pieces (`seal_pieces`): lever, plate, block, brazier, bridge lever, mural, shrine, the
      stair key lying, the reliquary key lying, the winch, a wall clue;
    - barriers (`barriers`): the gate, pits, the portcullis, detected secret doors and secret
      shortcuts;
    - the fountain, the hallowed altar, the tome while it lies, the altar;
    - cages and the cage key lying (`encounter_keys`);
    - sensed hidden caches (`containers` of kind `hidden_cache`);
    - the way out (already marked, FS-R82P4 §E R20).
    **Never:** monsters, encounter NPCs, the merchant, chests (a locked reliquary is a chest on the
    wire, FS-9TR4A R31, so it is not marked), drop piles, loot, corpses. A kind this client does
    not know (`knownTrap`, `knownSealPiece`, `knownBarrier` give null) is not marked.
17. **When a mark shows** (§E.22's rule): once the object stands in an explored or visible region,
    or once told. An object stands where its `position` is; a trap at its cell's middle; a barrier
    at the middle of its cells. **(promotion default)** A piece whose own cells lie in no region (a
    shut secret door's or shortcut's cells are cut from the floor map) stands in a seen region
    when a cell next to one of its cells does. **Told** **(promotion default: FS-4EC7Z R35's rule,
    generalised)**: a trap or barrier carrying `revealed: true` is marked wherever it stands; a
    revealed secret door keeps R35's "while it is shut".
18. **One glyph per family** **(charter default C2: the exact families and art the developer's
    call, judged on a gallery card; art never blocks)**. A starting grouping:

    | Family | Objects |
    |---|---|
    | trap | every trap kind |
    | barrier | gate, portcullis, pit, cage |
    | secret door (today's glyph) | secret door, secret shortcut |
    | mechanism | lever, plate, block, brazier, bridge lever, winch |
    | lore stone | mural, shrine, wall clue, tome |
    | key | stair key, reliquary key, cage key (lying) |
    | cache | hidden cache |
    | altar / font | fountain, hallowed altar, altar |

    Glyphs are drawn as today's are (`GLYPH_ART` rows, `glyphRects`, a 7 × 7 ink in the 9 × 9 box,
    `MINIMAP_GLYPH`), crisp at render scales 1, 1.5 and 2 and in every mode. Today's switch,
    escape door, stairs and secret door glyphs are unchanged.
19. **Amber means interactable** **(promotion default: design guideline; CONTEXT.md "Map mark")**:
    a family the player can act on with E (mechanism, lore stone, key, cache, altar / font, the
    gate and the cage) inks in `palette.interactable` as today's do; one the player cannot (trap,
    pit) inks in an existing non-amber token, the developer's call, judged on the gallery card. A
    family that mixes both may ink by object.
20. **Marks that would overlap stand side by side** **(promotion default: dense rooms stack
    glyphs into a blot; the town's rule already exists)**: the run's minimap seats marks as
    FS-P0HSP §C.19 does (`spreadSeats`), today's fixtures first, then R18's families in order.
21. **Marks follow the current state** **(charter default C3: smaller v1, no floor memory)**: an
    object no longer sent drops off (a key picked up, the tome taken, a trap gone); a block that
    moves moves its mark. Only a change in what is marked, or where, redraws the marks layer
    (§E.23's rule).
22. **Every mode shows the marks** (normal, enlarged, the overlay), as today's fixtures.
23. **The town's and the fields' minimap are unchanged** **(charter default C5: not asked)**.

### §D. A mark's name on hover

24. **Hovering a mark in the normal or enlarged mode shows a tip with the object's name** (the
    name only) **(charter default C4: smaller v1)**. The mark under the pointer is the one whose
    glyph box (where it is seated, after R20) holds the pointer; where two would, the later drawn.
    The tip goes when the pointer leaves the box, the mark drops off, the mode changes, or the
    minimap hides. **The overlay takes no hover** (charter default C4: the pointer walks the world
    under it). The map mode icon's hit area (FS-56CKV) wins over a mark under it.
25. **The tip's look and place** **(promotion default: the map's one hover tip already looks so)**:
    the map mode icon's hint (FS-56CKV D7): the item tip's ground, tokens only, to the left of the
    map (its right edge at the map's left − 6), its middle at the hovered mark's height, kept
    inside the view. It takes no pointer events and nothing waits on it. Starting names (tune
    freely):

    | Object | Name |
    |---|---|
    | switch / escape door / way out / stairs / secret door | Escape Switch / Escape Door / Way Out / Stairs Up / Secret Door |
    | traps | Spike Plate, Dart Wall, Fire Jet, Tripwire, Gas Vent |
    | gate / pit / portcullis / secret shortcut / cage | Seal Gate / Chasm / Portcullis / Hidden Passage / Captives' Cage |
    | lever / plate / block / brazier / bridge lever / winch | Lever / Pressure Plate / Stone Block / Brazier / Bridge Lever / Winch |
    | mural / shrine / wall clue / tome | Mural / Shrine / Scratched Stone / Tome of Filth |
    | stair key / reliquary key / cage key | Stair Key / Reliquary Key / Cage Key |
    | hidden cache | Loose Stone |
    | fountain / hallowed altar / altar | Healing Fountain / Hallowed Altar / Altar |

    One pure table, tested without a canvas.

### §E. The gallery

26. **The key icons join the item-icons family** (FS-1819Q R3; client CLAUDE.md "Dev gallery"):
    the item icon grid shows the three key icons beside the currency icons.
27. **A new tracked family, `map-marks`**, added to `src/dev/gallery/families.ts` (and its test):
    one card showing every run map mark glyph, today's four and R18's families, at the normal and
    enlarged scale, drawn through the minimap's own glyph drawing, each named.

### §F. game-service (owner override)

28. **The reason-less interact refusals name their reason** **(charter default A5, owner
    override)**: every interact refusal that today sends only free text sends a stable `reason`
    beside it, through the existing refusal reply (`sendRefusalToPlayer`), its `message` kept
    word for word so an older client reads it as before:
    - the escape door still locked (`session.go`, "escape door is locked") → `door_locked`;
    - every "too far away to interact" site → `too_far`: the door, container, switch, escape
      door, stairs and other reaches in `session.go`, the seal pieces' reach (`seal.go`), the tome
      (`tome.go`), the way out (`way_out.go`), a Brew's draught (`class_book_draught.go`), a
      currency take (`run_currency.go`).
    The reasons are named constants beside the other refusal reasons. The returned errors
    (`ErrOutOfRange`, the locked door's) are unchanged. In a field world the same reply gains the
    same reason; the field client keys only its own reasons and is unchanged.
29. **No other interact reply changes.** After R28 no interact refusal in game-service is sent
    without a reason (`sendErrorToPlayer` with the interact action has no caller left); a test
    holds it.
30. **A carried party key takes a bag space** **(charter default B2, owner override)**: the bag's
    capacity check counts, beside the bag's items, each key the member's party carries on the
    member's floor: the stair key (a Hidden Key seal's `KeyCarried`, while unbroken, as the state
    sends it), the reliquary key (a reliquary challenge's `KeyCarried`) and the cage key (the
    captives' `KeyCarried`). One helper derives the count the same way the state serializer derives
    the three flags, so the count and the flags never disagree. Every capacity check reads it: a
    pickup (`moveItemToSatchel`), an unequip (`handleEquip`), a purchase's check and its delivery
    (`purchase.go`). At items + keys ≥ 30 those are refused `ErrBagFull` / `bag_full` as today;
    an equip that swaps stays allowed.
31. **Taking a key is never refused by a full bag.** The stair key, the reliquary key and the cage
    key are taken as today whatever the bag holds; the bag may then read over 30, and FS-HRH2J R36
    holds (the cap refuses growth, never removes).
32. **Only a run counts keys**: the hub and the field worlds carry no key flags, so their capacity
    is unchanged. Nothing is persisted: a key never reaches items-service, the settlement or the
    stash.

## User Stories

1. As a player, I want a lever pulled wrong to answer in the world's voice, so that the puzzle reads as the Spire's, not a form error.
2. As a player, I want the seal breaking said as a hopeful line, so that I feel the climb open.
3. As a player, I want a mural's glyphs and a shrine's words as quiet lore lines, so that they read as things carved in stone.
4. As a player at sealed stairs, I want the refusal as a lore line that names the seal, so that I know what holds them.
5. As a player at the portcullis, I want its refusal as a line that hints at the winch, so that I look for it.
6. As a player, I want the braziers guttering told quietly, so that I know the window passed without a red alarm.
7. As a player taking the stair key, the reliquary key or the cage key, I want a hopeful line, so that the find feels like a gift.
8. As a player, I want the pilgrims' loss to land as a dread line, so that it weighs on me.
9. As a player, I want poison to strike as a dread line with a tremor, so that I feel it before I read my bar.
10. As a player blessed at the altar, I want a warm line, so that the grace feels given.
11. As a player at a locked cage, I want "Locked. Find the key." as the cage's own line, so that it reads as the cage speaking.
12. As a player casting a page that is refused, I want the plain notice still, so that an ability's refusal reads as the interface's.
13. As a player, I want contract, plunder, purchase and equip messages to stay the plain notice, so that the interface stays the interface.
14. As a player, I want no world line on a green box any more, so that nothing in the Spire looks like a system toast.
15. As a player arriving on a sealed floor, I want its seal named under the floor card, so that I know the floor's rule as I arrive.
16. As a player who reconnects, I want no world line replayed, so that a line means it happened just now.
17. As a player at a locked escape door, I want the refusal in the world's words, so that the door speaks, not the server.
18. As a player reaching for something too far, I want a short line in the barrow voice, so that even a miss stays in the world.
19. As Kranti, I want the server to name every interact refusal's reason, so that the client writes every word the player reads.
20. As a player carrying the stair key, I want it in my bag, so that I can see the party has it.
21. As a party member who did not pick the key up, I want it in my bag too, so that I know the party holds it.
22. As a player, I want each key to have its own icon, so that I can tell them apart at a glance.
23. As a player, I want a carried key to take a bag space, so that carrying it has a cost, as the owner asked.
24. As a player with a full bag, I want to still take a key, so that a full bag never strands the party at a seal or a cage.
25. As a player, I want my bag's count to include the key, so that the count matches what the server will refuse.
26. As a player hovering a key, I want its name, what it opens and that it stays in the barrow, so that I do not expect to carry it out.
27. As a player, I want a key cell to ignore drag, equip and every bag action, so that I cannot throw it away or try to bank it.
28. As a player, I want the key cell gone once the key is used or the floor changes, so that the bag shows what the party holds now.
29. As a player, I want the traps I found on the minimap, so that I can route around them.
30. As a player, I want the gate, pits and portcullis on the minimap, so that I can see what bars the way.
31. As a player, I want levers, plates, braziers and winches on the minimap, so that I can find the mechanisms again.
32. As a player, I want murals, shrines and wall clues on the minimap, so that I can go back and read them.
33. As a player, I want a key lying on the floor marked, so that I can go back for it.
34. As a player, I want a sensed hidden cache marked, so that the archer's find is not lost when we walk on.
35. As a player, I want the fountain and altars marked, so that I can come back to heal or pray.
36. As a player, I want no monster, chest or loot on the map, so that the map stays a map of the floor's fixtures.
37. As a player, I want a mark gone once its object is gone, so that the map never lies about a key already taken.
38. As a player, I want marks never stacked into a blot, so that each glyph reads.
39. As a player, I want hazards not in the interactable amber, so that the map's amber still means "act here".
40. As a player hovering a mark, I want its name, so that I know what the glyph is.
41. As a player with the map overlay up, I want my pointer to stay the world's, so that I can still aim and walk.
42. As a player in the town or a field, I want the minimap as it was, so that nothing changes there.
43. As the owner, I want the key icons and every map glyph on gallery cards, so that I can judge the art without playing a run.
44. As the developer, I want each source's copy in one pure table, so that the words are tested and tuned in one place.
45. As the developer, I want the map marks built from the state by one pure function, so that what is marked is tested without a canvas.

## Acceptance Criteria

### Client (vitest)

- [ ] The seal, challenge, encounter and status watches return lore lines with R6's text and tone for each event, nothing on a first broadcast but an arrival's seal line, and the same transition rules as today.
- [ ] An `interact` reply with a seal reason, `portcullis_shut`, or an encounter reason raises the R6 lore line (the shrine's turning, the sealed line naming the kind) and no HUD notice; `lever_down`, `door_open`, `altar_prayed`, `altar_burned` and the empty frame raise nothing.
- [ ] A `cast_skill` reply with an encounter reason still raises the HUD notice in the `refused` backing.
- [ ] In the run scene: the seal's, challenge rooms', encounters' and statuses' events each raise a lore line and no HUD notice; contract, currency, buy, equip, drink and bag-full messages still raise the HUD notice.
- [ ] Poisoned and pilgrims lost are `dread` (burst and tremor once, ahead of waiting non-dread lines); seal progress, key taken and Blessed are `hope`; the rest `lore`.
- [ ] On a floor change to a sealed floor the arrival line shows after the clear (R8).
- [ ] A key cell shows per carried key, in R9's order, after the items, in every member's bag; none when the flags are absent; it goes when its flag clears.
- [ ] The count label and the client's full-bag pre-checks read items plus carried keys: 29 items and a key read `30 / 30` and refuse an unequip client-side; 30 items and a key read `31 / 30` in the over-capacity tone, the key in a grown, tinted row.
- [ ] A `door_locked` reply raises "The door will not give. Its lock holds fast." and a `too_far` reply "Out of reach. Come closer.", both `lore`; an unkeyed reply with words still raises them as a `lore` line (FS-XWHZP R17).
- [ ] Drag, right-click, E and a press over a key cell do nothing (no trash, no destroy confirm, no equip send); hovering it shows R14's three lines in the item tip's ground.
- [ ] The map marks function returns a mark per R16 object in a seen region or told, none for monsters, NPCs, the merchant, chests (a locked reliquary included), drop piles or unknown kinds; a shut secret door or shortcut beside a seen region is marked; a revealed trap or barrier is marked wherever it stands.
- [ ] Every new glyph's rects lie inside its box, with whole-px edges at render scales 1, 1.5 and 2; non-interactable families ink in a non-amber token.
- [ ] Run marks whose boxes would overlap stand side by side; the marks layer redraws only when a mark's kind or place changes.
- [ ] Hover in the normal and enlarged modes over a mark shows its R25 name in the mode hint's look, left of the map at the mark's height; the overlay shows none; over the map mode icon the icon's hint wins; the tip goes when the pointer leaves or the mark drops off.
- [ ] The town's and the fields' minimap tests pass unchanged.
- [ ] The gallery's item icon grid shows the three key icons; `families.ts` lists `map-marks` and its card shows every run glyph at both scales; the registry and families tests pass.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

### Server (Go tests next to the code, `internal/game`)

- [ ] Every former "too far away to interact" site replies `success: false`, `reason: "too_far"`, the message unchanged, and still returns `ErrOutOfRange`; the locked escape door replies `reason: "door_locked"`, the message unchanged.
- [ ] No interact refusal is sent without a reason (a test over the package's interact paths, or a source check that `sendErrorToPlayer` has no interact caller).
- [ ] Table-driven capacity: 29 items + 1 carried key → pickup, unequip and buy refused `ErrBagFull` / `bag_full`, nothing moves; 28 items + 1 key → pickup taken; 29 items + no key → taken; an equip swap at items + keys = 30 allowed; three keys count three; a broken seal's key counts none, as the state shows none.
- [ ] Taking the stair key, the reliquary key and the cage key with 30 items in the bag succeeds; the bag keeps every item.
- [ ] The carried-keys count agrees with the serialized `key_carried`, `reliquary_key_carried` and `cage_key_carried` for the member's floor in every case above.
- [ ] Hub and field capacity tests pass unchanged; `make test` (and `make lint`, `make check`) green in `game-service`.

### Look

- [ ] Gallery screenshots of the key icons and the map-marks card, and one run screenshot of a marked floor with a hovered tip, judged by the owner after (delegated art rule).

## Edge States

- **Two world events in one broadcast** (the seal breaks and the stair key's gate opens): both
  queue as lore lines (FS-XWHZP R11).
- **The seal broken and the switch's line together:** different text, both said; equal lines are
  dropped (FS-XWHZP R14).
- **Poison taken often:** each first poisoning (the timer appearing after it had gone) is a dread
  line with its tremor; a poison renewed while it runs says nothing.
- **A floor change with a sealed new floor:** the clear runs first, then the arrival line (R8).
- **Reconnect mid-run:** the baseline says nothing; key cells and marks follow the state at once.
- **A server from before a key flag:** the flag is absent, no key cell.
- **A full bag of 30 and three keys:** `33 / 30` in the over-capacity tone, a grown row with the
  three key wells; a pickup, an unequip and a buy are refused until the bag drops under 30 (a key
  used, a floor climbed, an item destroyed).
- **A key taken by a teammate while I hold 30 items:** my count reads `31 / 30` on that broadcast;
  nothing of mine is removed.
- **A key used (the gate opened, the cage unlocked):** the flag clears, the space frees on that
  broadcast, client and server alike.
- **A climb with a key carried:** the new floor's state has no flag, the space frees.
- **A pickup sent in the tick a teammate takes a key:** the server's check is the truth; the
  client's pre-check may have let it through, and the server refuses it `bag_full` as today.
- **An older client against the new server:** the `reason` it does not know is ignored, the
  message reads as before (a `lore` line in the server's words, FS-XWHZP R17).
- **Hub over capacity (`34 / 30`):** no key there; unchanged.
- **A key cell hovered as the key is used:** the cell and its tip go on that broadcast.
- **A dragged item dropped on a key cell:** nothing happens there (FS-DQ0VV's trash is the only
  drop target).
- **The stair key lying and carried in one broadcast:** it is either lying (a mark) or carried (a
  cell), never both, as the state says.
- **A dense room (a lever row, plates, traps):** the marks stand side by side about their mean;
  hover picks the glyph under the pointer.
- **A mark under the map mode icon:** the icon's hit area wins; the mark shows, untouchable there.
- **A block pushed:** its mark moves with it; the layer redraws once per move.
- **Tracker's Eye reveals a trap in unexplored rock:** it is told, so marked there.
- **The overlay mode:** marks drawn, no hover, no tip.
- **Spectating after death:** the map and its marks as the living see them; the key cells in the
  dead player's bag if the overlay is open, as the state says.
- **A trap or piece of a kind this client does not know:** not drawn (as today), not marked.

## Out of Scope

- Any proto, endpoint, gateway, auth-service or generated-code change, and any other game-service
  reply's wording. Persisting a key anywhere (items-service, the settlement, the stash).
- Refusing a key's taking for a full bag; a key that lives in the bag's item list on the server.
- Marking a wall clue's target, a floor memory of objects no longer sent, marks in the town or a
  field, hover in the overlay mode, a description beyond the name in a mark's tip.
- Marks for monsters, NPCs, the merchant, chests (the locked reliquary too), drop piles, loot,
  corpses.
- New HUD notice looks, new lore tones, sound for a line or a key.
- CONTEXT.md entries ("key cell"; map marks beyond "something the player can walk to and act on"):
  routed to `domain-model` when this FS ships.

## Open questions

The promotion defaults, for the owner to revise (A5 and B2 are the owner's override, not open):

1. R2: the cage's refusals on an `interact` reply are lore lines; on a `cast_skill` reply, HUD.
2. R9: key order stair, reliquary, cage.
3. R17: a barrier cut from the floor map is placed by a neighbouring cell; anything `revealed` is
   told.
4. R19: trap and pit glyphs in a non-amber token.
5. R20: the run's marks spread side by side as the town's.
6. R25: the mark tip is the map mode hint's look and place.
