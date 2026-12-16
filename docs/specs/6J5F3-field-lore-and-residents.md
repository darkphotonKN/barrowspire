# FS-6J5F3: Field lore and residents

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (lore objects in field worlds · resident NPCs who talk in field worlds · enterable huts in field worlds); `game-client/SPECIFICATION.md` "### Field worlds" (reading lore and talking to residents in field worlds) → this FS · Builds on: [FS-310T5](310T5-spire-objects-speak.md) (the world's messages as lore lines; the `too_far` line), [FS-XWHZP](XWHZP-spire-messages-as-lore-lines.md) (the lore line: its piece, queue, timing and place), [FS-5FZ4J](5FZ4J-sealed-floors.md) §C, §I (the lore piece and how it rides `seal_pieces`), [FS-0XMCP](0XMCP-hub-destination-gates.md) §R23-R24 (the Elder's telling), [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) (town buildings: door gap, roof, furnishings, fixed residents, their lines, no talking through walls), [FS-9PN7X](9PN7X-building-exteriors-and-indoor-blackout.md) (the building view and the indoor blackout), [FS-MRZH7](MRZH7-function-npc-markers.md) (talk-range clearance), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (the field world, Gentle Meadows), [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (field state sent by nearness; interiors as worlds) · Related ADRs: [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (hand-laid zones, re-tinted kits), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) and [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) (art built in code and baked), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) (tokens only), [ADR-0030](../adr/0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md) (field channels per pod) · Vocabulary: [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md), [`game-server/game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) (lore line, lore piece, field world, resident) · Surface: game-service, game-client. One WebSocket field added (`seal_pieces[].key`) and one interact reply reason (`lore_object`); no HTTP endpoint, no RPC, no proto, no migration, no generated code · Consumers: every zone FS (FS-W7RM2, FS-94CK3, FS-RSRDG, FS-T1V3G, FS-X2F2H `## Change: A sprawling Meadows`), each adding its lore objects, resident and huts as `Content: FS-6J5F3`

> Promoted `--from-thread` on 2026-12-05 from the scope-it notes of the `areas-development`
> charter run. The owner approved the charter whole; nothing was asked of anyone.
>
> **Markers.** **(user)** is the owner's own call. **(agent, accepted)** was proposed in the
> scoping session and accepted by the owner. **(charter default)** was decided by the agent under
> the charter and approved with it. **(write-a-spec default)** is a gap the notes left open at the
> acceptance-criteria level, settled here as the smaller v1, with its reason. Every name, line of
> copy, point and size is a starting value (tune freely); visual calls are delegated (the owner's
> standing art rule) and judged after on a screenshot or contact sheet. Code citations are against
> the tree at `d9ffb76c`.
>
> **Amended 2026-12-05 [coordinator ruling, charter]:** FS-JMQ16 no longer cuts walls by nearness
> (its D26, R30a: a field's walls are sent whole, once per arrival). R37 is void and R38's wall
> clause is restated; their acceptance criterion and edge state follow. See "Amendment
> 2026-12-05" at the end of Requirements.
>
> **Amended 2026-12-06 [charter cleanup, records only]:** cites of FS-JMQ16's struck R30a / R35a
> now point at R30d / R35b; §E's Meadows points and copy defer to FS-X2F2H `## Change: A sprawling
> Meadows` R79–R82; Bounds gains `sceneArt.ts`. See "Amendment 2026-12-06" at the end of
> Requirements.

## Summary

Field worlds today hold ground, keep-outs, monsters and (in the Forest) chests, and nothing else to
touch. This FS gives every field three cheap ways to carry its story. **Lore objects**: a gravestone,
a wayside cross, a broken cart, placed as layout data; a player who presses E beside one hears its
**lore line**, the same piece the Spire's objects speak through. **Residents**: one talk-only person
per field who stands at a fixed spot and, spoken to, tells a few passages of lore the Elder's way
(*Go on* / *Farewell*), with no shop, quest or memory. **Huts**: the town's walk-in building, placed
in a field layout, so a resident can live in a one-room house whose roof lifts as you step in. It
builds the mechanism plus one worked example in the existing Gentle Meadows (Old Mosswick the
hermit in his hut, and three lore objects) so it is testable; each zone FS writes its own content.

Why (owner): "things to click on for lore and add depth to the zones" that "don't cost much to
develop", and "a simple hut in the boar meadows with a hermit".

## Bounds

- **May touch:** `game-service` `internal/game/`: `field_place.go` (the layout's new lists and
  the channel build), `meadows_map.go` (the worked example), `hub_map.go` (the building
  definition and its wall cut, shared; the fixed resident's entry, shared), `factory.go`
  (`CreateLorePieceEntity`, `CreateFixedResidentEntity`), `seal.go` (`readLore`), a new field
  lore/resident file beside them if wanted, and their tests; `internal/components/seal.go` (the
  lore kind and key); `internal/types/game.go` (`SealPieceState.Key`);
  `internal/serializer/state_serializer.go` (`lorePieceState`, and the field cut of §F).
  `game-client`: `src/scenes/FieldScene.ts`, `HubScene.ts` (only to move its telling out),
  `fieldPiles.ts` (only to share its nearest), new pure modules for the field's lore table, its
  residents' lines, the E reach and the hut's dressing kit, `src/ui/loreCopy.ts`,
  `src/types/gameState.ts`, `src/render/world/` (keep-out dressing exclusions, the hut kit),
  `src/render/art/hubFolk.ts`, `src/render/art/sceneArt.ts` (added 2026-12-06: the field's
  `folk` group for the default villager, R14), `tools/bake` (the hermit's sheet) and the baked output, and their
  tests.
- **May not touch:** the proto, the gateway, generated code, any HTTP or RPC surface, a migration,
  `internal/matchmaker`, `internal/match_queue`, `.claude/skills`, any `SPECIFICATION.md` line,
  the existing text of any other FS. The hub's town is unchanged: `hubTown.golden.json` is not
  rewritten. No new colour token (ADR-0013); no sourced art (ADR-0021).

## Requirements

### §A. Lore objects (game-service, game-client)

1. **A lore object is a placed layout entry**: a key and a point. `FieldLayout` gains a list of
   them. A key is a stable snake_case id, by convention prefixed with its zone
   (`meadows_shepherds_grave`), unique within its field, and never shown to a player. **(charter
   default: "a lore object is a placed layout entry (position, key, a prop look)"; the look is the
   client's, R5)**
2. **It is the Spire's lore piece** **(agent, accepted: reuse FS-310T5's mechanism)**: building
   the channel (`InitialFieldMapObjects`) stands one lore piece entity per entry through
   `CreateLorePieceEntity`, with a new `LoreKind` `lore_object` and the entry's key on the
   `LorePieceComponent` (a new `Key` field). No new component, no new interact branch: the
   existing `isLorePiece` branch and `readLore` take it. It keeps the lore piece's interact range
   (`DefaultInteractableRange`, 60) and, like a Spire lore piece, collides with nothing **(write-a-spec
   default: a zone that wants a solid one lays a keep-out under it)**. Its point is recorded as
   occupied (`objectOccupiedPlaceAreas`), so nothing placed later lands on it.
3. **On the wire it rides `seal_pieces`**, as every lore piece does (`lorePieceState`): kind
   `lore_object`, its position, and a new optional field `key` (omitted on every other piece).
   Only a field ever lays one. **(write-a-spec default: the client needs the key before any
   reading, to draw the right prop; the charter allows a WS field change)**
4. **A reading**: an `interact` on a lore object in reach answers the reader alone
   `{ success: true, reason: "lore_object", key }`. Out of reach it answers `too_far`, as every
   lore piece does (FS-310T5 §F R28). A reading changes nothing in the world and wakes nothing;
   any number of players may read the same object any number of times, under the existing
   interact holds.
5. **The copy is the client's, one pure table keyed by key** **(charter default: "text lives with
   the existing lore-line content … keyed per object")**: per key, its **look** (an existing baked
   prop sheet, optionally tinted with an existing token, ADR-0117) and its **line** (text, and a
   tone, `lore` unless set). It sits beside `loreCopy.ts` and `loreCopy.ts` routes the
   `lore_object` reason to it. A key the table lacks draws as a plain headstone and reads
   "Weathered past reading." **(write-a-spec default: a press never seems broken)**. Each zone FS
   adds its entries as `Content: FS-6J5F3`, in the game's voice (design guideline).
6. **The field draws each lore object** as its look at its point, depth-sorted with the world, and
   marked interactable in amber the way the run marks its interactables (design guideline: amber
   means interactable); a plain prop that is not a lore object never carries the mark. The mark's
   form is the developer's call, judged on a screenshot.
7. **E reaches for the nearest thing in reach** **(write-a-spec default: FS-B0H2D R28's "nearest
   answers", extended)**: the field's E considers its drop piles, chests and sacks (as today), its
   lore objects (within 60) and its residents (within talk range, 80, §B); the nearest by world
   distance among those within their own range answers. A lore object is read by sending
   `interact { entity_id }`. Nothing in reach: E does nothing, as today. E does nothing while the
   player is fallen, or while the UI scene's open inventory or menu holds it (as today).
8. **The reply is a lore line** in the field: said through the UI scene's lore slot
   (`uiSceneLore.ts`; FS-XWHZP's piece, queue, timing and place), never a HUD notice. A `too_far`
   reply to a reading says FS-310T5's "Out of reach. Come closer." The field's other replies
   (`loot_reserved`, a chest's) are unchanged.
9. **One reading, one line**: a reading of the object whose line is showing, or waiting in the
   queue, adds none **(write-a-spec default: a mashed E must not stack the same line)**.
10. **It follows the state**: a lore object no longer sent is no longer drawn; leaving the field
    takes its lines down (the lore slot's world change, as today).

### §B. Residents (game-service, game-client)

11. **A resident is a placed layout entry**: a name, an appearance and a point. `FieldLayout`
    gains a list of them. Building the channel creates each as the town's fixed resident is
    created (`CreateFixedResidentEntity`: function `""`, no wander region, no velocity, the NPC
    talk range), the entry type shared with or generalised from `hubFixedResident`, never copied.
    Nothing is added to the wire: `npcs[]` already carries name, appearance and position, in any
    world. **(user: "talk only"; charter default: the town's fixed resident)**
12. **Never attacked or targeted** **(charter default)**: a resident has no health, no faction and
    no monster component; no monster targets, chases or strikes one; no player attack, ability or
    area effect touches one; the field's pointer never aims at one. Already so by construction;
    tests pin it.
13. **At most one resident per field** in v1 **(charter default)**, held by a test over every
    field's layout.
14. **Drawn as the town's folk**: the figure from its appearance through `folkLook` (a bespoke
    sheet through `BESPOKE_FOLK_SHEETS`, else the default villager), playing its idle clip, with
    the ambient name plate (`palette.markerHub`, no sigil, FS-B0H2D R21). It faces its own facing
    from the client's resident table, by name (the default facing without one), and turns to face
    the player while its card is open, back after **(write-a-spec default: "may idle-turn" in its
    smallest form)**.
15. **Talking is a telling, the Elder's way** **(charter default: "like the Warden tells
    stories")**: E with the resident nearest (R7) opens its telling on the UI scene's dialogue
    card (FS-TQZ5J A2), the bust cut from its figure: one passage at a time, *Go on* turns the
    page, *Farewell* ends it, the last passage offers only *Farewell*; every talk starts at the
    first passage (no memory of the player). Opening plays `dialog_open`, as the town does. Talk
    stays client-side: nothing is sent (FS-B0H2D R29).
16. **One telling, shared** **(write-a-spec default: no copy of the town's code)**: the hub's
    `telling` and the dialogue plumbing it rides (show, pick, close, the card's keys) move into a
    module both the hub and the field use. The hub's behaviour is unchanged and its tests pass
    unchanged.
17. **Lines are the client's, one pure table keyed by the resident's exact name** (as
    `TOWN_LINES` is): an optional role under the name, and one to six passages. A resident with no
    entry says one passage, "They nod, and say nothing.", with *Farewell* **(write-a-spec
    default)**. Each zone FS adds its resident's entry as `Content: FS-6J5F3`.
18. **While the card is open** **(write-a-spec default: a fight in a field must never be fought
    behind a card)**: movement, attacks, abilities and the world's E are held, as the town holds
    movement while talking (the card's own keys answer it). The card closes on *Farewell* or Esc,
    and also when the player's health drops, when they fall, when the resident is no longer sent,
    or when they leave the world.

### §C. Huts (game-service, game-client)

19. **A hut is the town building, placed in a field layout** **(agent, accepted; charter default:
    one shared building definition, no copy of the town's code)**: `FieldLayout` gains a list of
    buildings of the very type `hubBuildings` uses (it may be renamed, e.g. `townBuilding`), and
    building the channel walls each with the same function the hub uses (`addHubBuilding` and its
    `outerWalls`, `streetDoorGap`, `partitionWalls`): one house id on every wall, a door gap a run
    door wide in its door face, 20 px walls, any furnishing a wall inside it. The hub's walls are
    unchanged (`hub_town_golden_test.go` passes without `-update`).
20. **Its walls are recorded as occupied**, as a field obstacle's are, so nothing placed later
    lands in it.
21. **The client tells a building from a keep-out by its house id**: a house id carried by more
    than one wall is a building (`housesFrom`); a field obstacle carries an id of its own
    (`field_place.go`). A building's walls are drawn as the building, never as tree or rock
    keep-out dressing, and the field's keep-out dressing, tree stands, verges and scatter never
    stand on a building's footprint (eave included) or on the ground before its door (R28).
22. **Drawn and seen as a town building**, through the one building view (`BuildingView`,
    FS-9PN7X): walls in the town house look, the door gap, the baked roof. The roof lifts while
    the player stands inside (`insideHouse`); inside, the indoor blackout darkens the field
    outside; while the roof is on, what stands inside (a resident, other players, monsters, lore
    objects, dressing) is hidden from the player outside, and the resident's name plate with it
    (FS-B0H2D R20). Zone looks (a stilt hut, a tint) are the zone FSs' content.
23. **Its dressing is a kit placed by its footprint** **(write-a-spec default: never a second list
    of absolute coordinates to drift from the server's)**: one hut kit (a cot, a stool, a pot,
    hanging herbs, from existing baked props; the developer's call) placed relative to the hut's
    rect as the client finds it from the walls. A v1 hut has no furnishing (nothing to collide
    with), as the Quartermaster's store has none.
24. **Not a world switch**: walking through the door gap changes no world. Multi-floor interiors
    are FS-JMQ16's worlds.

### §D. Placement rules (game-service tests, over every field's layout)

Held by tests over every field place, so each zone FS's layout is held to them as it lands.
"Gate" is any of a place's gates (today its one hub gate; a list once FS-JMQ16 §A lands).

25. **A resident stands on reachable ground**: inside the map, more than `PlayerRadius` clear of
    every obstacle and wall, and within talk range of ground a player can walk to from the
    arrival point of the field's hub gate (a coarse flood fill, 10 px cells or finer, as FS-B0H2D
    R13's).
26. **No talking through a hut's walls**: a resident inside a building stands more than
    `NPCInteractRange` from each of its outer wall rects, and is reachable from its door gap
    (FS-B0H2D R13, R14).
27. **Monsters keep clear of residents** **(charter default: FS-MRZH7's talk-range rule)**:
    every spawn point, standard and elite, stands at least `ResidentSpawnClearance` from every
    resident: 400 px to start (tuning, named here). For every place that has a resident, the test
    also holds the constant at no less than the largest aggro radius among that place's creatures
    plus `NPCInteractRange` (the boar's 200 + 80 today), so a longer-sighted creature fails the
    test rather than the player.
28. **A door opens onto ground** **(charter default: "a hut's door must not face a wall or
    obstacle"; size write-a-spec default)**: in front of every building's door gap, a rect the
    gap's width plus 2 × `PlayerRadius` wide and 120 px deep lies inside the map and touches no
    obstacle, wall, other building or any gate's range.
29. **A building stands clear**: it overlaps no obstacle and no other building, holds no spawn
    point or chest, and stands at least 200 px from every gate and every gate's arrival point.
30. **A lore object stands on reachable ground**: inside the map, never inside an obstacle or a
    wall, outside every gate's range, and within reach (60) of ground walkable from the hub gate's
    arrival; one inside a hut is reachable from its door.
31. **Keys are unique within a field**, and the client's table holds an entry for every key the
    server's layouts place (a hand-mirrored list in the client's test, as the town's mirror is).

### §E. The worked example: Gentle Meadows (content; starting values)

The Meadows' sprawl (FS-X2F2H `## Change: A sprawling Meadows`) re-places these on its larger
map; the §D tests, not these points, are what hold.

> Superseded 2026-12-06 (records): the build took the Meadows' hut site, Mosswick's passages and
> the lore lines from FS-X2F2H's change (R79 lore, R81 hut, R82 Mosswick), not from R32–R34 below.
> The copy and points below are kept as written; X2F2H's are the ones in play.

32. **Old Mosswick's hut** **(user: "a simple hut in the boar meadows with a hermit")**: one 240 ×
    240 hut in the Meadows' quiet north-west, at (140, 40), its door in the south face. 240 deep,
    as the Quartermaster's store, so its resident stands out of talk range of every wall.
33. **Old Mosswick, the hermit**: a resident at the hut's middle (260, 160), appearance `hermit`,
    facing the door (south). His telling, starting copy (tune freely):
    - role: "Hermit of the Meadows"
    - "Mind the boars. They were here before the town,\nand they mean to be here after it."
    - "I came out here when the Spire rose.\nA man hears himself think, away from the bells."
    - "The barrow field runs under these meadows too.\nSome nights the grass lies flat where nothing walked."
    - "Go back by the road. Never through the long grass\nafter dark. That is all the wisdom I have."
34. **Three lore objects**, starting keys, looks, points and lines (tune freely):

    | Key | Look | Point | Line |
    |---|---|---|---|
    | `meadows_wayside_shrine` | `wayside_cross` | (300, 420) | "A wayside cross, its saint worn smooth. Someone still leaves a flower here." |
    | `meadows_shepherds_grave` | `headstone` | (420, 760) | "A shepherd's grave. *He kept the flock. The flock kept him.*" |
    | `meadows_boundary_stone` | `stone_cross` | (1940, 120) | "An old boundary stone. The town's mark faces west; the other side is scratched out." |

35. **Old Mosswick's look**: a bespoke folk sheet, `folk_hermit`, baked in `tools/bake` from the
    folk body (a hooded, patched robe in moss and earth tints, a staff; the developer's call,
    judged on a contact sheet), wired through `BESPOKE_FOLK_SHEETS` under `hermit`. Until it is
    baked he is the default villager (R14): art never blocks.

### §F. Under nearness (FS-JMQ16)

36. **Residents and lore objects are cut by nearness** like monsters, by FS-JMQ16 §G R27 (NPCs
    and `seal_pieces` in a field); nothing more is asked of that cut here.
37. ~~**A building's walls are sent whole** **(write-a-spec default: a partial building would build
    a wrong footprint, `housesFrom` takes the bounding box of what arrives)**: FS-JMQ16 §G R28 judges
    each wall by its own rectangle; for a wall carrying a building's house id (one shared by more
    than one wall), when any wall of that house id is near a recipient, every wall of it is sent to
    them. A field obstacle (a house id of its own) is judged alone, as R28 says.~~ Void 2026-12-05:
    FS-JMQ16 R28 is struck and no wall is cut, so every building's walls arrive whole with the
    rest of the field's walls (FS-JMQ16 R30d). No house-id grouping is built.
38. **The client keeps up with what comes and goes**: a lore object or resident appears and drops
    as it is sent; ~~a building is set in the building view when its walls first arrive (whole, R37)
    and then kept, as FS-JMQ16 R35 keeps every wall it has drawn~~ a building is set in the building
    view with the field's other keep-outs, from the arrival's walls, and kept (FS-JMQ16 R35b;
    restated 2026-12-05, cite corrected 2026-12-06); a card open on a resident who drops closes (R18).

### Amendment 2026-12-05: walls are never cut [coordinator ruling, charter]

FS-JMQ16's Amendment 2026-12-05 made a field's walls static map geometry, sent whole once per
arrival and never cut by nearness (its D26, R30a–R30c, R35a), because planning walls one at a time
breaks the shipped Forest stands. R37 guarded a hut against a partial nearness cut that no longer
exists, so it is void; R38's wall clause now points at the draw-once code. R36 (residents and lore
objects cut by nearness) stands. Slice I-6J5F3-5's wall half is void; its resident and lore-object
checks are carried by I-JMQ16-6 (built) and slices 1 and 2.

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes and no new decision.

- **Cites corrected:** R37's void note, R38, the Under-nearness criterion and the hut edge state
  cited FS-JMQ16 R30a and R35a, which FS-JMQ16's second amendment struck. They now cite R30d (walls
  in every field `world_entered`) and R35b (the client store keeps them). The 2026-12-05 header
  and amendment keep their cites as the record of that day.
- **§E defers to FS-X2F2H:** the coordinator's overlap ruling at slicing (2026-12-05) made this
  FS's worked example and X2F2H's change one piece of content: slices 1–3 built the mechanism and
  placed Mosswick, his hut and the lore objects with X2F2H R79 and R82 as the text source. R33's
  passages are stale against R82 (found by I-6J5F3-2's build); R32's and R34's points were
  re-placed on the grown map. Their text is kept, marked superseded.
- **Bounds:** `src/render/art/sceneArt.ts` joins "May touch". I-6J5F3-2 added the Meadows' `folk`
  group there (and the unknown-field fallback) so a resident draws as the default villager (R14);
  the coordinator accepted it as a trade-off at that review (2026-12-06).

## User Stories

1. As a player, I want to press E beside a gravestone in a field and read what is carved there, so that the field has a past.
2. As a player, I want a field's lore to read like the Spire's, in the same place and voice, so that the world speaks in one way.
3. As a player, I want to see which props can be read, by the amber mark, so that I do not press E at every rock.
4. As a player, I want a press out of reach to tell me to come closer, so that I know the object is not broken.
5. As a player, I want mashing E not to stack the same line, so that the lines stay readable.
6. As a player, I want to find someone living out in a field, so that the wild feels lived in.
7. As a player, I want to talk to a resident and hear their story a passage at a time, so that I read it at my pace.
8. As a player, I want a resident's telling to start from the beginning each time, so that I can hear it again whole.
9. As a player, I want the resident to turn to me while we talk, so that the conversation feels present.
10. As a player, I want a resident never to be hit by my swings, arrows or spells, so that a fight nearby cannot harm them.
11. As a player, I want monsters not to spawn on top of a resident, so that talking is safe.
12. As a player, I want the card to close if I am hit, so that I am never stuck behind a card while a boar gores me.
13. As a player, I want E to answer whatever is nearest to me (a pile, a chest, a lore object, a resident), so that one key does the obvious thing.
14. As a player, I want to walk into a hut and see its roof lift, so that it feels like the town's houses.
15. As a player, I want the field to go dark outside while I am in a hut, so that inside reads as inside.
16. As a player, I want not to be able to talk to the hermit through his wall, so that the hut means something.
17. As a player, I want a hut's door to face open ground, so that I can always walk in.
18. As a player, I want the hermit to look like a hermit, so that I can tell him from a villager at a glance.
19. As a player in the Meadows, I want Old Mosswick and three lore objects there now, so that the first field shows what fields will hold.
20. As a player on a busy field, I want residents, lore objects and huts to appear as I come near and never as a broken half-house, so that nearness culling stays invisible.
21. As a zone designer (a later FS), I want to add a lore object by one layout entry and one table entry, so that lore is cheap.
22. As a zone designer, I want to add a resident by one layout entry and one lines entry, so that a zone gets a voice cheaply.
23. As a zone designer, I want to place a hut by one building entry, so that I never rebuild walls, doors or roofs.
24. As a zone designer, I want the placement rules tested over my layout, so that a bad point fails a test, not a player.
25. As the owner, I want every line and name in one client table per kind, so that I can change the words in one place.
26. As the owner, I want the town untouched by this work, so that nothing in the hub regresses.
27. As a game-service maintainer, I want lore objects to be the Spire's lore piece and residents the town's fixed resident, so that there is no second interaction or NPC path to maintain.
28. As a game-client maintainer, I want one telling shared by the hub and the field, so that a fix to the card lands everywhere.

## Acceptance Criteria

**game-service**

- [ ] `FieldLayout` carries lore objects (key, point), residents (name, appearance, point) and buildings (the hub's building type); the Forest's generated layout carries none of them.
- [ ] A field channel stands one `lore_object` lore piece per entry, with its key; each is sent in `seal_pieces` with kind `lore_object` and its `key`; no other piece carries a `key`.
- [ ] An `interact` on a lore object in reach answers the reader alone `{ success: true, reason: "lore_object", key }` and changes no other state; out of reach it answers `too_far`.
- [ ] A field channel creates each resident as a fixed resident (function `""`, no wander, no velocity), sent in `npcs`; a monster beside one and an area attack over one leave it as it was.
- [ ] A field channel walls each building with the hub's own wall cut: one house id, its door gap, its walls recorded as occupied; `hub_town_golden_test.go` passes without `-update`.
- [ ] Layout tests over every field place hold R13, R25–R31 (one resident, reachable, no talking through walls, spawn clearance with its aggro check, door ground, building clearance, lore objects reachable, unique keys).
- [ ] The Meadows holds Old Mosswick in his hut and the three lore objects of §E, and passes every §D test.
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

**game-client**

- [ ] The field draws each lore object as its table look with the amber interactable mark; an unknown key draws as a headstone.
- [ ] E reaches the nearest of piles, chests, sacks, lore objects (60) and residents (80) in their range; a lore object sends one `interact`.
- [ ] A `lore_object` reply says its line through the UI scene's lore slot, an unknown key "Weathered past reading.", a `too_far` reply "Out of reach. Come closer."; never a HUD notice; a reading whose line is showing or queued adds none.
- [ ] The field draws each resident as town folk (sheet, idle, ambient plate, facing); E opens their telling (*Go on* / *Farewell*, first passage every time), nothing sent; the resident turns to the player while it is open.
- [ ] While the card is open movement, attacks, abilities and E are held; it closes on *Farewell*, Esc, a health drop, falling, the resident leaving the state, or leaving the world.
- [ ] The hub's telling runs through the shared module with its tests unchanged.
- [ ] A multi-wall house id in a field draws as a town building: roof lifts inside, blackout outside, occupants hidden under the roof; no keep-out dressing on its footprint or its door ground; its dressing kit stands by its footprint.
- [ ] The client's lore table holds every key the server's layouts place (hand-mirrored test).
- [ ] Old Mosswick draws from `folk_hermit` once baked, and as the default villager before.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit` green.

**Under nearness (once FS-JMQ16's field cut lands)**

- [ ] ~~A building's walls reach a recipient whole or not at all;~~ (struck 2026-12-05: walls are never cut, FS-JMQ16 R30d) lore objects and residents are cut per recipient; the client sets a building ~~when its walls arrive~~ with the arrival's first walls (restated 2026-12-05) and keeps it, draws and drops props and residents as they come and go, and closes a card on a resident who drops.

**Look (judged after, never blocking)**

- [ ] A screenshot of the Meadows' hut from outside and inside, the hermit's contact sheet, and the three lore objects with their mark.

## Edge States

- **Two players read the same lore object on one tick:** each gets their own reply and line; the reading changes nothing, so order does not matter.
- **A player reads while a lore line is showing:** the new line queues behind it (FS-XWHZP's queue); the same object's line is never queued twice (R9).
- **A reading from just out of reach** (the client's and server's measures disagree by a pixel): the server answers `too_far`; the client says "Out of reach. Come closer."
- **A key the client does not know** (a server ahead of the client): a headstone, and "Weathered past reading."
- **A resident with no lines entry:** "They nod, and say nothing." with *Farewell*.
- **Two residents and a lore object in reach:** the nearest answers (R7). Only one resident per field in v1, so this needs a lore object or pile beside him.
- **Talking while a boar charges:** the first hit closes the card (R18); spawn clearance (R27) makes it rare.
- **The player falls while talking:** the card closes; E does nothing while fallen.
- **The player leaves the field (the road home, a gate, the roster, a disconnect) while talking or with a line showing:** the card closes and the lines go with the world.
- **A monster walks into the hut:** nothing stops it; while the roof is on it is hidden from players outside, as any occupant.
- **A player stands in the door gap:** inside is `insideHouse`'s answer, as in the town; the roof lifts or not by it.
- **Another player inside a hut** while I am outside: hidden under the roof, name plate too (FS-B0H2D R20).
- ~~**A hut's walls only partly near** (under nearness): all are sent (R37), so the footprint is never wrong.~~ Struck 2026-12-05: walls are never cut (FS-JMQ16 R30d), so a hut always arrives whole with the field's walls.
- **An empty field asleep** (FS-JMQ16): residents and lore objects need no tick; nothing about them changes on wake.
- **A reconnect or restart:** the layout is rebuilt identically (hand-laid, ADR-0117); a telling restarts from its first passage, as always.
- **A lore object or resident placed badly in a zone FS's layout:** a §D test fails at build time, never in play.
- **Keyboard owned elsewhere** (chat typing, the ESC menu, the inventory open): E reads nothing, as today.

## Out of Scope

- Quests, shops, reputation, dialogue choices, a resident's memory of the player, voiced audio, a lore journal or a "read" mark on lore objects **(user / charter)**.
- More than one resident per field, wandering field residents, idle animations beyond facing the speaker.
- Hut furnishings that collide, multi-room or multi-floor field buildings (interiors are FS-JMQ16's worlds), doors that open and shut, locks.
- A hover cursor or tooltip over lore objects and residents; minimap marks for them (the field minimap is FS-P0HSP's).
- Clicking a lore object or resident with the pointer (the field's pointer aims attacks); E only.
- Every zone's own lore text, residents' lines, hut looks and placements: the zone FSs' content (`Content: FS-6J5F3`).
- Any change to the hub's town, the Spire's lore pieces, or the matchmaker.

## Change: Ain Veshan → FS-R1SG7
