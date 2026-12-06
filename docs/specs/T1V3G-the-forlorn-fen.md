# FS-T1V3G: The Forlorn Fen

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" → "The Forlorn Fen" (and the struck "Forlorn Forest", "Roomier Forlorn Forest"); `game-client/SPECIFICATION.md` "### Field worlds" → "The Forlorn Fen look and creatures" (and the struck "Forlorn Forest look and creatures") → this FS · Supersedes on ship: [FS-3QHQZ](3QHQZ-forlorn-forest-and-branching-trails.md) §B–§C (the Forest world and look; the §A generator stays in code, unused), [FS-KSD6K](KSD6K-roomier-forest-and-flat-field-edges.md) §A–§B (§C flat field edges kept) · Builds on: [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (field rules), [FS-0XMCP](0XMCP-hub-destination-gates.md) (the hub's west gate), [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (nearness culling, empty fields sleep), [FS-6J5F3](6J5F3-field-lore-and-residents.md) (lore objects, field residents, huts), [FS-THHST](THHST-placed-enemy-behaviours.md) (patrol routes, §E only) · Related ADRs: [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (hand-laid from stamps), [ADR-0113](../adr/0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md), [ADR-0030](../adr/0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) / [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) (art built in code) · Art SSOT: [`game-client/docs/design-guideline.md`](../../game-client/docs/design-guideline.md) "Enemy design language", "Lighting", "The readability floor" · Vocabulary: [`game-service/CONTEXT.md`](../../game-server/game-service/CONTEXT.md) "Linked fields, interiors and placed enemies", [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md)

> Promoted `--from-thread` on 2026-12-05 from the draft's scoping notes (charter run
> `areas-development`, owner-approved; no interview held). **[user]** is the owner's own call,
> **[charter default]** a default decided under the charter, **[write-a-spec default]** a gap this
> promotion filled at acceptance-criteria level. Code citations are against `d9ffb76c`
> (feat/areas-development). All agent lane, game-service and game-client both **[user]**. Names
> (the Fen, Hollowmere, Mother Silt, Corran, the mire lurker) are working titles; the owner names
> them later.
>
> **Amended 2026-12-06 [charter cleanup, records only]:** R28's scene groups and R37's kept
> `constants.ForestMap*` are corrected to what was built. See "Amendment 2026-12-06" at the end of
> Requirements.

## Summary

West of town lies the only thing west of town, and it should be worth the walk. The generated
Forlorn Forest is replaced by the **Forlorn Fen**: a hand-laid haunted swamp about twice the
Forest's area, where boardwalks and mud banks wind between black bog water, past sunken graves,
the drowned village of Hollowmere, its drowned chapel and the stilt hut of Mother Silt, the
bog-witch who stayed. Ghosts are the Fen's main enemy now, with drowned zombies among them and
a new elite, the mire lurker, waiting in its pools. Eleven lore objects tell why the fen
swallowed the village. The branching-trail generator stays in code, used by no zone.

## Requirements

### §A. The Fen as a hand-laid field (game-service)

1. **One place replaces another.** A new field place, id **`forlorn_fen`** (`game.FieldForlornFen`),
   is built at boot on every pod in place of the Forest; `FieldPlaces()` returns the Meadows and
   the Fen (plus the dev test room when on). **[user]** reworked into a swamp; **[charter
   default]** new id, Forest removed when the Fen ships.
2. **Hand-laid from stamps.** The Fen's layout is fixed data in `internal/game/fen_map.go`,
   composed from placed stamps (ADR-0117) of the **shared stamp type** FS-X2F2H R65 introduces
   (`internal/game/field_stamps.go`, landed by the Meadows' change first): a named layout piece
   relative to its origin, offset when placed. The Fen's stamps: a bog pool, a boardwalk
   crossing (a lane of open ground between two pools), a dead stand, a grave row, the chapel
   ruin, a drowned house, a lurker pool, the hut island, a wisp hollow. Fen-only stamps live in
   `fen_map.go`; a generic one another zone could use goes in `field_stamps.go`. Every pod's
   channel is the same map, handed out as copies. The layout provider never fails; it never
   reads a seed. **[user]**
3. **Size and entrance.** The Fen is **4 000 × 3 200 px** (`constants.FenMapWidth/Height`).
   The entrance gate (the road home) stands on the **east edge** at mid-height, facing the hub's
   west gate; the arrival point is 140 px inward from it on a mud bank, outside the gate's
   `FieldEntranceRange`, clear of every wall by `PlayerRadius`. **[charter default]** ~2× the
   roomier Forest's 3 120 × 2 000 by area.
4. **Keep-outs name their dressing on the wire.** Each Fen keep-out carries the FS-X2F2H §J
   `dressing` kind (R73): **`water`** for bog water (the kind the Meadows' pond and the Road's
   stream use) and a new **`ruin`** for the Drowned Chapel's broken walls; a dead stand carries
   none (the Fen's look dresses an unkinded keep-out as a dead stand, R22). The hut's walls are
   FS-6J5F3's. **[write-a-spec default]** follow the convention the Meadows sets (charter note:
   stamps and the `dressing` kind land first in I-X2F2H-12); `ruin` is one more value of the
   same optional string, so a client that does not know it falls back to the size rule.
5. **Regions** (the design the layout lays out; coordinates are the implementer's, pinned by
   the layout tests and the dressing golden):
   - **The Landing** (east, by the entrance): a firm mud bank, a broken jetty, Corran the
     ferryman's post.
   - **The Long Boardwalk**: the spine, running west from the Landing across open bog to
     Hollowmere, with a **north arm** and a **south arm** branching off it.
   - **The Sunken Graves** (north arm): a graveyard half under water, grave rows on mud
     hummocks, a lurker pool at its far end.
   - **The Peat Cuts** (south arm): straight trenches of black water where Hollowmere cut its
     peat, the last cut and the kings' barrow mouth it opened, a drowned shrine, a lurker pool.
   - **Hollowmere** (centre-west): what is left of the drowned village, roof ridges and wall
     stumps in the water, and **Mother Silt's stilt hut** on a mud island south of the boardwalk.
   - **The Drowned Chapel** (far west): the chapel ruin on its own island, the deepest point,
     with the third lurker pool and a chest, the reward for walking furthest.
   - Two **wisp hollows** (one north-east, one south-west), each a dead-end mud bank ringed by
     wisp lights, each holding a chest.
6. **The ground dressing golden.** What the client must draw but no wall or entity carries, the
   walkable **boardwalk** strips (rect and axis), the **wisp** points, the grave rows' and
   Hollowmere's drowned-house dressing points, is part of the Fen's layout data (its stamps place
   it) and is written by a Go test, `TestForlornFen_DressingMatchesTheGolden`
   (`fen_golden_test.go`, `-update` to rewrite), to
   `game-client/src/render/world/fenDressing.golden.json`, with the map size and the entrance and
   arrival points; the test holds `fen_map.go` to it, as the hub town golden does. Never
   hand-edited. Nothing in it collides or is sent on the wire. **[write-a-spec default]** a
   boardwalk is open ground, so no wall can carry it, and a strip is too exact to guess from the
   water's edges.
7. **Walls and budget.** The Fen's keep-out count (water, stands, ruin and the hut's walls
   together) is at most **`FenWallBudget` = 200**, asserted by a test. **[charter default]** wall budgets
   per zone stay asserted (FS-JMQ16). Nearness culling (FS-JMQ16) applies to the Fen as to
   every field when it lands; the Fen does not wait for it.
8. **No boardwalk strands a player.** Every point of open ground (sampled on a 20 px grid with
   `PlayerRadius` clearance) is reachable on foot from the arrival point, and every boardwalk
   strip's two ends open onto a mud bank, a clearing, or another strip, never onto water alone.
   A test flood-fills the layout to prove both. **[user]** edge case.
9. **Population points.** The layout places by hand **24 standard spawn points** (21 once §E
   turns three of them into patrols), **3 elite
   spawn points** (one per lurker pool: the Sunken Graves, the Peat Cuts, the Drowned Chapel)
   and **4 chests** (the Drowned Chapel, the Peat Cuts and the two wisp hollows). Every spawn
   point is at least `FenSpawnSpacing` (220 px) from every other, at least
   `FenEntranceExclusion` (400 px) from the arrival point, clear of every wall by the monster's
   radius, outside the hut's footprint, and outside Mother Silt's talk-range clearance (the
   resident spawn clearance FS-6J5F3 sets). Chests stand on open ground clear of every wall.
   **[charter default]** "clearings with an elite or a chest, now placed by hand";
   **[write-a-spec default]** 24 standard points holds the roomier Forest's density (12–16 on
   half the area) over twice the ground.
10. **Chests restock.** Each Fen chest restocks `FenChestRestockDelay` (300 s) after first
    opened, as the Forest's did (FS-3QHQZ R19); item level from the Fen's band, Fen drop factor.

### §B. The Fen's dead (game-service)

11. **Creature table.** Standard spawn points roll **ghost** at `FenGhostShare` = **0.6** and
    **drowned zombie** at 0.4 (`Creatures` weights). Elite spawn points roll from the place's new
    **`EliteCreatures`** table, which for the Fen is the **mire lurker** alone. **[user]** ghosts
    the main enemy, drowned zombies, one new bog creature.
12. **`EliteCreatures`.** `FieldPlace` gains `EliteCreatures []FieldCreature`: when set, an elite
    spawn point rolls its archetype from it at every spawn and respawn; when empty (the Meadows)
    it rolls from `Creatures`, as today. Standard points always roll from `Creatures`.
    **[write-a-spec default]** the smallest change that pins the lurker to its pools.
13. **Elites.** Standard points keep the Forest's trail rule, `FieldEliteRolled` (elite at the
    Spire's floor-1 chance, read live); elite points are always elite. Both draw their name
    prefix from the barrow `ElitePrefixes`, as the Forest's did.
14. **Drowned zombie** (new archetype `drowned_zombie`): the zombie's stat sheet unchanged
    (HP 70, damage 9, interval 1.4, wind-up 0.5, range 45, speed 100 × PaceScale, defence 5,
    MR 1, aggro 240, leash 480), named "Drowned Zombie", kill XP base 15, drops as the ghoul
    (`FieldDropsAs`). Never rolled in the Spire.
15. **Mire lurker** (new archetype `mire_lurker`), slow and hard-hitting, the Fen's elite:
    **[charter default]** starting sheet, tuning:
    HP **150**, damage **18**, attack interval **2.2 s**, wind-up **0.8 s** (a readable slam),
    range **60**, speed **80 × PaceScale**, defence **8**, MR **3**, aggro **200**, leash **420**;
    named "Mire Lurker"; kill XP base **30**; drops as the troll in `FieldDropsAs` (as an elite it
    drops the elite row, as every field elite does). Elite multipliers apply on top. Never rolled
    in the Spire.
16. **The ghost** keeps its archetype and sheet (`ghost`); only its share changes.
17. **Level band, factors, respawn.** Levels **8–12** (`FenMinLevel/FenMaxLevel`, today's
    Forest band, unchanged), stat factor `FieldStatFactor` (0.75), drop factor `FenDropFactor`
    **0.5**, respawn `FenRespawnDelay` **60 s** (the place's `RespawnDelay`, not the shared 45 s).
    **[user]** "unchanged", drop 0.5, respawn 60 s. The draft's "4–9" was the Forest's band
    before its `Tunes FS-X2F2H` retune; "unchanged" is honoured as today's 8–12.

### §C. The Fen's look (game-client)

18. **Field id and size.** `FieldId` names `forlorn_fen` in place of `forlorn_forest`;
    `FIELD_SIZE.forlorn_fen` is 4 000 × 3 200; `SCENE_ART.FieldScene.forlorn_fen` holds the
    groups the Fen draws (R28).
19. **Mood.** Gloomy, cold, green-grey: a `FEN_AMBIENT` darker and greener than the Forest's,
    mixed from `BARROW_HEX` tokens, with the Fen's ground held to the readability floor like every
    field look (markers keep the field outline). **[charter default]**
20. **Bog water.** Every keep-out whose `dressing` is `water` is drawn as still black-green bog water: a new baked
    ground sheet `ground_bog_water` (2–3 variants: dark water, duckweed flecks, a faint pale
    sheen), its edges meeting the mud bank through a soft blend, with **reeds** strewn along
    water edges. Water never shows a wall face. **[charter default]**
21. **Boardwalks and mud banks.** Each boardwalk strip is laid in `ground_planks`, re-tinted
    weathered grey-green and running along the strip's axis; open ground off the boardwalks is
    peat-dark mud: the outdoor ground family's dirt, tinted, trodden. **[charter default]**
22. **Dead and drowned trees.** Every keep-out with no `dressing` is filled with a tree stand of dead and
    drowned trees (no living canopy): `tree_dead` and `tree_dead_snag` re-tinted wet-dark, and a
    new `tree_drowned` (the dead tree's model, roots splayed, a dark waterline on the trunk).
    The stand planner (`treeStands`) is reused. **[charter default]** the forest's tree models
    stripped and re-tinted.
23. **Mist, wisps, edge.** A low mist thicker and lower than the Forest's, green-grey; **wisp
    lights** at the dressing golden's wisp points, each a new baked `wisp` prop (a pale cold mote) with a
    declared light (token `necrotic`, radius 150, flicker 0.25) and a slow client-side bob,
    never moving off its point, never collidable, never interactive. Past the map's edge, a flat
    bog-black edge tint (FS-KSD6K §C kept). **[charter default]**
24. **Two sources, no second copy.** The scene dresses each server keep-out by its `dressing`
    kind (water, `ruin`, or a dead stand) and every monster, chest, lore object and resident from
    server state, as every field does; it lays the boardwalks, wisps, grave rows and drowned
    houses from `fenDressing.golden.json`, imported as data. The Fen's `FieldLook` entry names
    that file; no other field has one. A vitest holds the client's boardwalk plan to the golden
    (every strip laid, along its axis), so a `fen_map.go` change fails the Go golden test until
    it is rewritten, and the client then draws the new map with nothing to edit by hand.
    **[write-a-spec default]** a `ruin` keep-out is dressed with broken chapel-wall pieces fitted
    to its rect.
25. **Landmarks.** The Sunken Graves reuse `grave_mound`, `graveyard_wall` and `grave_flowers`,
    tinted wet; the Drowned Chapel is a broken ruin of the chapel wall pieces (`chapel_wall_*`,
    no roof) on its island with a fallen bell (new prop `fallen_bell`); Hollowmere's drowned
    houses are wall stumps and roof ridges (`roof_ridge`, re-tinted) rising from the water; the
    drowned shrine is a new prop `drowned_saint` (a wayside saint sunk to the chest); Corran's
    post is a `fence_post` with an unlit `lamp_post` head. **[charter default]** re-use first,
    new pieces only where the Fen needs them (ADR-0117).
26. **Mother Silt's stilt hut.** The hut is an FS-6J5F3 walk-in hut on its mud island, its door
    facing the boardwalk spur that reaches it, raised on a plank platform with posts showing at
    its water edges; inside: a small hearth (lit, as the town's), a stool, a shelf, a barrel.
27. **Creature looks.** `MONSTER_LOOKS` gains `drowned_zombie` (fodder tier) and `mire_lurker`
    (**brute tier**, 1.3–1.5× a player); the ghost and its sheet are unchanged.
28. **New sheets and groups.** The bake tool builds, in code (ADR-0021, never sourced), in their
    own groups so no existing atlas reflows: group **`fen`** (`ground_bog_water`, `tree_drowned`,
    `reeds`, `wisp`, `fallen_bell`, `drowned_saint`) and group **`fen_dead`**
    (`creature_drowned_zombie_base`, `creature_mire_lurker_base`). The Fen's scene groups are
    `fodder` (the ghost), ~~`forest` (the dead trees and verge props),~~ `fen` and `fen_dead`.
    *Corrected 2026-12-06 (as built):* `forest` is not a Fen scene group: it is already resident
    (the hub's graveyard, the Meadows' ferns), so its dead trees and verge props dress the Fen
    without it; and `folk` joins the row for Mother Silt (§D). The row is `fodder`, `fen`,
    `fen_dead`, `folk`.
29. **The drowned zombie's look.** The zombie's body, rig and clips with a waterlogged tone set
    in `forlorn.js` (as the Barrow Thrall's ASH_TONE): bloated blue-grey-green skin, weed where
    the Forest's dead carry moss, a shroud soaked near-black. Only tones differ; no pose changes.
30. **The mire lurker's look.** Built on the shared humanoid rig: a bog-body, one of the old
    peat-kings from the kings' barrow, hunched and long-armed, leathery peat-black skin pulled
    tight over the bones, wrapped in reeds and dripping mud, a tarnished bronze circlet sunk
    askew on its brow, ember-red eyes the one emissive. Walk: a slow lumber, dragging weed. Attack:
    both arms raised high, a held wind-up, an overhead slam. Death: it sinks back into the mud.
    Undead and barrow-born, so inside the guideline's enemy rule with no amendment. The owner
    approves it on the contact sheet; art never blocks the chain.
31. **Verges.** Along boardwalks and mud banks the verge planner strews `reeds`, `toadstools`,
    `fallen_log`, `stump` and `bone_pile`, at the Forest's density per length of path.

### §D. Lore and the bog-witch (game-service layout, game-client copy)

32. **Lore objects.** Eleven FS-6J5F3 lore objects are placed in the layout, each a point, a key
    and a prop look; their lines live with the client's lore copy, keyed per object, in the
    game's voice. The text is content; this table is its first draft. **[user]** 8–12 objects.

    | key | where | prop | line |
    |---|---|---|---|
    | `fen_waymark` | the Landing, by the arrival | signpost | "HOLLOWMERE, ONE MILE. PEAT AND RUSHES.<br>The mile is water now. The sign still points." |
    | `fen_ferry_post` | the Landing, the broken jetty | Corran's post | "A post, a rotted rope, a bell with no tongue.<br>Cut in the wood: CORRAN CARRIES. ASK, AND WAIT." |
    | `fen_grave_cutter` | the Sunken Graves | grave mound | "Here lies Wat Turvey, peat-cutter.<br>He dug for the town's fires. The fen dug back." |
    | `fen_grave_small` | the Sunken Graves | grave mound | "A small stone, no name on it,<br>scrubbed clean by someone who still comes." |
    | `fen_grave_empty` | the Sunken Graves, by the lurker pool | grave mound | "A grave dug and never filled. Scratched on the stone:<br>FOR CORRAN, WHEN HE LANDS." |
    | `fen_cutters_tally` | the Peat Cuts | tally board (fence post) | "The cutters' tally. Forty turves, sixty, ninety.<br>The last day reads: STRUCK STONE. STRUCK A KING." |
    | `fen_last_cut` | the Peat Cuts, the last cut | spades in the water | "The last cut. The spades still stand in it,<br>upright in black water, as if the men only stepped away." |
    | `fen_kings_barrow` | the Peat Cuts, the barrow mouth | old stones | "Old stones under the peat, cut with crowns.<br>Whatever was laid here was laid in its finery. It is not here now." |
    | `fen_drowned_saint` | the Peat Cuts | drowned shrine | "A wayside saint, sunk to her breast in the bog.<br>Peat and bone heaped at her feet. Some of it fresh." |
    | `fen_chapel_lectern` | the Drowned Chapel | lectern (tome on altar) | "The book is swollen shut but for one page:<br>'We rang until the water took the tower. Lord, we rang.'" |
    | `fen_chapel_bell` | the Drowned Chapel | fallen bell | "The bell lies on its side in the reeds.<br>On still nights the fen rings it for them." |

33. **Mother Silt, the bog-witch.** The Fen's FS-6J5F3 field resident, inside her hut by the
    hearth, talk-only, never targeted. Her look: the town's layered human figure (ADR-0105), an
    old woman, stooped, grey hair loose, a peat-dark shawl over a patched skirt, a reed basket.
    Her lines, cycling as the Warden's do:
    1. "Mind the planks, love. The water keeps<br>what it takes, and it takes the careless first."
    2. "I birthed half of Hollowmere. I count them now,<br>as they come up the walks at night. None missing yet."
    3. "They cut too deep. The peat was holding<br>something down, and the peat let go."
    4. "The pale ones were my neighbours. They mean you no harm.<br>They mean nothing, any more. Strike quick."
    5. "The big ones in the mud are the old kings from the cut.<br>They wore crowns once. Now they wear the fen."
    6. "Corran still poles the black water, they say.<br>If he hails you, don't answer. He takes no fares back."
34. **The story they tell** (for any later writer): Hollowmere cut peat for the town's fires.
    The night the Spire rose, the last cut struck a barrow of old kings laid in the peat; the
    water came up through the cut and took the village. Father Aldous rang the chapel bell until
    the tower went under. Corran the ferryman went on poling souls to the chapel island and did
    not come back. The villagers are the pale ghosts, the cutters the drowned zombies, the kings
    the mire lurkers. Mother Silt, the village midwife, built on stilts and stayed to count them.

### §E. Ghosts that drift the boardwalks (game-service; needs FS-THHST)

35. **Three patrols.** Three FS-THHST patrols (§A placements, §D routes) replace three of the 24
    standard spawn points: one along the Long Boardwalk, one on each arm, each a loop of 3–4
    route points on boardwalk or mud bank with THHST's pauses. Each rolls from the place's
    `Creatures` (ghost or drowned zombie) with `StandardElites`, per THHST R3; on leash it walks
    back to its nearest route point (THHST R17). Route points keep R9's spacing and clearances.
    **[write-a-spec default]** "THHST if needed": the only behaviour the Fen takes, for the sense
    of things moving in the mist. The Fen ships without it; §E lands when FS-THHST's patrol
    routes do.

### §F. Retiring the Forest and changing the id

36. **The hub's west gate re-points.** The hub gate at (40, 580) keeps its place, signpost and
    arrival, and its destination becomes **`fen`** (`components.GateDestinationFen`, replacing
    `GateDestinationForest` = `"forest"`). The client's gate unions (`GateState.destination`,
    `hubKeepOut` `GateDestination`) and `FIELD_IDS` map `fen` → `forlorn_fen`; the gate's label
    (`FIELD_NAMES`) reads "The Forlorn Fen". FS-0XMCP's gate rules are unchanged.
37. **Server removal.** Removed with the Forest: `ForlornForest()`, `forest_map.go`,
    `forest_population.go`, `FieldForlornForest`, `GateDestinationForest`, the `Forest*`
    population and tuning constants (spawn counts, ghost share, chest share, restock, level band,
    drop factor; their Fen counterparts replace them), the boot's Forest generation in
    `layOutFields` (no `levelgen.Generate` call at boot), the boot's seed and Forest params
    options (`WithBootSeed`, `bootOptions.seed/forestParams`, used only by the Forest), and the
    plain `zombie` from every field table. **Kept:** `internal/levelgen` with its own tests and
    `levelgen.ForestParams` ~~(and the `constants.ForestMap*` it reads)~~, the `zombie` archetype and
    sheet (the Barrow Thrall's base, and FS-RSRDG's to re-tint), and the `ghost`.
    *Corrected 2026-12-06:* `levelgen` never read `constants.ForestMap*`; the constants were dead
    and were deleted with the Forest.
38. **Client removal.** Removed: `FOREST_LOOK`, every `forlorn_forest` key (`FIELD_LOOKS`,
    `FIELD_SIZE`, `SCENE_ART`, `PLACE_CARDS`, `FIELD_IDS`), the `forest` gate destination, and the
    Forest-only planning (`forestStatics`, `forest.fixture.ts`) unless the Fen reuses it. Kept:
    the `forest` bake group (its trees and verge props dress the Fen), `treeStands`, the verge
    planner, the mist effect.
39. **Words that name the Forest.** Every player-facing line that names the Forest names the
    Fen: the place card ("The Forlorn Fen" / "The fen took the village. Its dead walk the
    planks."), the landing page's line ("west the Forlorn Fen"), and the town's lines
    (`townLines.ts`):
    - Alewife: "West, the Fen took Hollowmere. Its dead walk<br>the planks at night, pale as the mist they come in."
    - Smith: "Mind the Fen damp. Iron rusts there overnight."
    - Gravedigger: "The dead in the Fen were mine.<br>I buried them proper. The water dug them up."
40. **History and the id change.** No settlement event carries a field id today (`MatchEnded`
    carries `world_type: "field"` only; checked in `common/api/proto/events/game.proto`), and
    nothing persisted names `forlorn_forest`, so nothing is migrated. Logs written before the
    ship keep `field=forlorn_forest`. If FS-JMQ16 adds a `field` to the journey's settlement,
    the Fen's is `forlorn_fen`; any reader treats field ids as opaque strings and
    `forlorn_forest` stays a valid historical value. No proto, RPC, HTTP or DB change.

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes and no new decision.

- **R28:** I-T1V3G-1 left `forest` off the Fen's scene row because the group is already resident
  (the hub, the Meadows), so the row need not load it, and the reviewer accepted it;
  the Fen art merge added `folk` for Mother Silt. Found by I-T1V3G-1's review.
- **R37:** the "kept" `constants.ForestMap*` were never read by `levelgen`; the Fen tidy deleted
  them, and its review passed. Found by I-T1V3G-1's review and the tidy.

## User Stories

1. As a player, I want the west road out of town to lead somewhere vast and strange, so that the
   only thing west of town is worth the walk.
2. As a player, I want to walk boardwalks over black water between dead trees in the mist, so
   that the Fen feels haunted the moment I arrive.
3. As a player, I want the boardwalks to always lead somewhere I can walk back from, so that I
   never strand myself on a plank end over water.
4. As a player, I want ghosts to be what I mostly fight here, so that the Fen's dead read as its
   drowned villagers.
5. As a player, I want drowned zombies among the ghosts, so that fights mix a fast frail foe with
   a slow sturdy one.
6. As a player, I want a hulking mire lurker waiting in each pool, so that the deep places hold a
   harder fight and a better drop.
7. As a player, I want to read the mire lurker's long wind-up, so that I can step out of its slam.
8. As a player, I want the deepest point, the Drowned Chapel, to hold a chest and an elite, so
   that walking furthest pays.
9. As a player, I want chests in the wisp hollows and the Peat Cuts that fill again after a while,
   so that a return trip has something to find.
10. As a player, I want to click grave markers, a lectern and a drowned saint and read a line from
    each, so that I learn why the fen swallowed Hollowmere.
11. As a player, I want the lore to add up to one story across the Fen, so that exploring it is
    worth more than its monsters.
12. As a player, I want to walk into Mother Silt's stilt hut and hear her talk, so that someone
    living is out there and the Fen has a voice.
13. As a player, I want her lines to hint at what I fight, so that the lore is useful as well as
    grim.
14. As a player, I want wisp lights and mist to show me the way between the dark, so that the Fen
    is gloomy but still readable.
15. As a player, I want the Fen to be the same map every time and on every server, so that I can
    learn its paths and tell others where things are.
16. As a player, I want monsters to keep their distance from where I arrive and from the hut, so
    that I am never jumped the instant I step in or while I talk.
17. As a player, I want the hub's west gate to say "The Forlorn Fen", so that I know where it goes.
18. As a player, I want the townsfolk to speak of the Fen, not a forest that is gone, so that the
    town and the world agree.
19. As a player, I want a death in the Fen to cost me only the walk back from the Landing, so that
    the Fen keeps the field rules I know.
20. As a player, I want ghosts drifting along the boardwalks, so that something is always moving
    in the mist (once patrols exist).
21. As the owner, I want the Fen hand-laid from stamps, so that landmarks and lore sit where I
    designed them (ADR-0117).
22. As the owner, I want the mire lurker built in code and shown on a contact sheet, so that I can
    approve its look without it holding up the build.
23. As the owner, I want the generator kept in code, so that a later zone can still use it.
24. As a developer, I want the Fen's keep-outs to name their dressing on the wire and its
    boardwalks to come from one server-written golden, so that a map change is made once and both
    sides are held to it.
25. As a developer, I want the Fen's wall count and reachability tested, so that a layout edit that
    breaks either fails a test, not a player.
26. As a developer, I want the Forest's code gone once the Fen ships, so that no dead field place,
    gate or look lingers.
27. As an operator, I want the boot to stop generating a forest, so that a pod starts with no seed
    to log and no layout that can fail.
28. As an operator, I want an empty Fen to sleep like any field (FS-JMQ16), so that its larger
    population costs nothing while nobody is there.

## Acceptance Criteria

### Server
- [ ] `FieldPlaces()` returns the Meadows and the Fen (and the dev test room when on); no place
  with id `forlorn_forest` is built and `levelgen.Generate` is not called at boot. (R1, R37)
- [ ] The Fen is 4 000 × 3 200 with its entrance on the east edge; the arrival point is outside
  the entrance range and clear of every wall by `PlayerRadius`. (R3)
- [ ] The Fen's layout is identical on every call and every pod; it never errors. (R2)
- [ ] The Fen's wall count is ≤ 200 (test). (R7)
- [ ] Every open-ground sample is reachable from the arrival point, and every boardwalk end
  opens onto walkable ground (flood-fill test). (R8)
- [ ] The layout has 24 standard spawn points, 3 elite spawn points and 4 chests; spacing,
  arrival exclusion, wall clearance, hut and resident clearance hold for every point (test). (R9)
- [ ] Every Fen bog-water keep-out's wall carries `dressing: "water"` and every chapel-ruin wall
  `dressing: "ruin"` in the state broadcast; a dead stand's carries none. (R4)
- [ ] `TestForlornFen_DressingMatchesTheGolden` passes and `fenDressing.golden.json` is the one
  it writes. (R6)
- [ ] Standard points roll ghost or drowned zombie (≈60/40 over many rolls); elite points always
  hold an elite mire lurker; the Meadows' elite points still roll from `Creatures`. (R11, R12)
- [ ] A standard Fen monster comes elite at the Spire's floor-1 chance, prefixed from
  `ElitePrefixes`. (R13)
- [ ] Drowned zombie and mire lurker have the stat sheets, names, kill XP and drop references of
  R14–R15; neither is ever in a Spire pool. (R14, R15)
- [ ] Fen monsters' levels fall in 8–12; a dead Fen monster's point refills 60 s after its death;
  chests restock 300 s after first opened. (R10, R17)
- [ ] The hub's west gate has destination `fen` at (40, 580) and walking into it with
  `enter_field { field: "forlorn_fen" }` seats the player at the Fen's arrival; `forlorn_forest`
  is refused `unknown_field`. (R36)
- [ ] The Fen's lore objects (11, keys of R32) and Mother Silt are placed per FS-6J5F3 at their
  layout points. (R32, R33)
- [ ] (§E) Three FS-THHST patrols walk the Long Boardwalk and both arms, in place of three standard points. (R35)

### Client
- [ ] `world_entered { field: "forlorn_fen" }` draws the Fen look at 4 000 × 3 200; no
  `forlorn_forest` key remains in client source. (R18, R38)
- [ ] Keep-outs are dressed by kind (water, ruin, dead stand); boardwalks, wisps, grave rows and
  drowned houses are laid from `fenDressing.golden.json`; a vitest holds the boardwalk plan to
  it. (R24)
- [ ] Water keep-outs show bog water with reeds at their edges and no wall faces; boardwalks show
  planks along their axis; stands show dead and drowned trees. (R20–R22)
- [ ] The Fen's ambient and ground pass the readability floor test. (R19)
- [ ] Each wisp point shows a bobbing wisp with a necrotic light pool; the mist is drawn; past
  the edge is the flat bog-black tint. (R23)
- [ ] `drowned_zombie` draws at fodder tier and `mire_lurker` at brute tier from their baked
  sheets; the art coverage test passes for the Fen's scene groups. (R27, R28)
- [ ] The bake tool builds `fen` and `fen_dead` without changing any existing atlas's bytes; the
  mire lurker and drowned zombie are on a contact sheet for the owner. (R28–R30)
- [ ] Mother Silt's hut is walk-in with its roof lifting, its door on the boardwalk spur, its
  hearth lit inside. (R26)
- [ ] Clicking each lore object shows its R32 line; talking to Mother Silt cycles her R33 lines.
  (R32, R33)
- [ ] The hub's west gate is labelled "The Forlorn Fen" and sends `enter_field` with
  `forlorn_fen`; the place card, landing page and the three town lines read as R39. (R36, R39)

## Edge States

- **An old client on the new server.** It sends `enter_field { field: "forlorn_forest" }` (or
  does not recognise the `fen` gate and sends nothing): the server refuses it `unknown_field` and the player stays in the hub. A reload fixes it. No crash either way.
- **A new client on an old server** (mid-deploy): the `forest` gate is unknown to it, so it sends
  nothing; the player stays in the hub.
- **A player in the Forest when the pod restarts onto the Fen build.** Their visit settles on the
  disconnect (X2F2H D7); on reconnect they are home in the hub; the next west trip is to the Fen.
- **Settlements and logs from before the ship.** Nothing persisted names a field id; logs keep
  `forlorn_forest`. Nothing is rewritten. (R40)
- **Boardwalk dead ends.** Impossible by the R8 test: a layout edit that leaves a strip ending on
  water alone, or an island unreachable, fails it.
- **Monster chases a player onto a narrow boardwalk.** Ordinary movement and leash: water is a
  wall; a monster blocked by another waits or paths as anywhere else.
- **A player standing on a lurker pool's spawn point when it is due.** The respawn waits as any
  field point does (X2F2H `FieldRespawnRetry`).
- **Mother Silt's hut and monsters.** No spawn point inside the hut or within the resident
  clearance; a chased player may still lead a monster in (the hut is not a safe zone).
- **The Fen asleep.** An empty Fen does not tick (ADR-0115, once FS-JMQ16 lands); its dead points
  refill on the first arrival.
- **Wisp lights and many players.** Wisps are client-only dressing from the dressing golden; they cost no
  server state and are culled with the camera like any prop light.
- **Owner rejects the mire lurker's look.** The sheet is rebuilt; the server archetype and stats
  stand. Art never blocks the chain.
- **The golden out of date.** A `fen_map.go` change without `-update` fails the Go test; an
  `-update` the client cannot draw fails vitest.

- **An unknown `dressing` kind** (an older client meeting `ruin`): dressed by the size rule
  (FS-X2F2H R74), never an error.

## Out of Scope

- Swimming, wading, poison or slowing bog, day and night. **[user]**
- Gates from the Fen to anywhere but the hub; interiors in the Fen (the hut is a single room in
  the same world).
- Camps, dormant monsters and a field boss in the Fen (FS-THHST); only patrol routes (§E).
- The field minimap (FS-P0HSP), the loading bar (FS-C4JWH), quests, shops.
- Re-dressing the hub's west edge (its dead trees and the trail mouth stay as they are).
- Removing the branching-trail generator (ADR-0117 keeps it).
- Final names for the Fen, Hollowmere, Mother Silt, Corran and the mire lurker (the owner's,
  later).
