# FS-W7RM2: The Wayfarers' Road

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (The Wayfarers' Road); `game-client/SPECIFICATION.md` "### Field worlds" (The Wayfarers' Road look and creatures) → this FS · Builds on: [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (several gates on a field, crossing between fields, way-in respawn, empty fields sleep, field state sent by nearness), [FS-THHST](THHST-placed-enemy-behaviours.md) (camps), [FS-6J5F3](6J5F3-field-lore-and-residents.md) (lore objects, field residents), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (field places, factors, killer-first loot, the Meadows look; its `## Change: A sprawling Meadows` adds the wolf and the Meadows' east gate), [FS-4EC7Z](4EC7Z-dungeon-encounters.md) §H (the encounter cast the bandits and the pilgrim are built from), [FS-B4SG9](B4SG9-ranged-monsters-and-the-bone-archer.md) (the ranged monster the bandit archer shoots as), [FS-KSD6K](KSD6K-roomier-forest-and-flat-field-edges.md) (flat field edges), [FS-B0H2D](B0H2D-enterable-town-buildings-and-the-inn.md) R19, R23 (the golden-file pattern) · Related ADRs: [ADR-0030](../adr/0030-field-worlds-are-per-replica-channels-entered-by-a-local-world-switch.md), [ADR-0113](../adr/0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md), [ADR-0114](../adr/0114-a-field-journey-settles-once-when-the-player-leaves-the-linked-fields.md), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md), [ADR-0116](../adr/0116-climate-follows-the-compass-south-is-hot-north-is-cold.md), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (Decision 5: only player figures are layered), [ADR-0071](../adr/0071-the-blood-demons-art-is-its-own-group-fetched-on-demand-when-one-first-appears.md) · Vocabulary: `game-server/game-service/CONTEXT.md` (field place, field layout, linked fields, way in, journey, stamp, camp, field resident), `game-client/CONTEXT.md` (field world, field look)

Promoted 2026-12-05 from the charter draft (charter `areas-development`; the owner granted "make
all decisions from here on yourself, build it, only escalate for big problems"). Provenance of
each decision is kept inline: **[user]** the owner's call, **[charter default]** decided under the
charter at lock, **[write-a-spec default]** a gap filled at promotion. "Wayfarers' Road" and every
name below are working titles; the owner names them later ("Traveller's Road type vibe" [user]).
All work is agent lane, game-server included [user].

> **Amended 2026-12-06 [charter cleanup, records only]:** R15's kill-XP prose now names the
> archer's rule; R28 and the nearness edge state stop citing FS-JMQ16's struck per-wall rules.
> See "Amendment 2026-12-06" at the end of Requirements.

## Summary

East of Gentle Meadows lies the Wayfarers' Road: a large, lush, daylit field of soft grass, copses
and winding dirt roads that fork north to the Greywold Barrens and south to the Ashmar Sands. It is
the only way to either. Bandits hold camps beside the roads, wolves and boars roam between, and
the old road's milestones, wagons and shrine tell what happened to the people who travelled it.
A road-worn pilgrim keeps the wayside shrine and talks to whoever stops. Levels 8 to 12.

## Requirements

### §A. The place

1. **The Road is one field place** (`FieldPlace`, FS-X2F2H R3) with the field id
   `wayfarers_road` **[write-a-spec default]**. The id is never shown to players; the display
   name lives client-side (§F), so a later rename touches one client table and one constant.
2. **Size: 6400 × 4000 px** **[charter default]** (the owner: "a lot larger than plains" [user]),
   held as `constants.WayfarersRoadMapWidth` / `Height` beside the other fields' sizes.
3. **Hand-laid from stamps, never generated** (ADR-0117) **[user]**: a fixed `LayoutProvider` like
   the Meadows', returning copies of package-level data, so every pod's channel is the same map and
   no channel shares map data with another. Built at boot with the other field places
   (`FieldPlaces`), sleeps when empty and wakes on arrival (FS-JMQ16, ADR-0115).
4. **Levels 8–12** **[user: north and south run in parallel]**, stat factor **0.75** (the shared
   `FieldStatFactor`), drop factor **0.6** **[charter default]** (`WayfarersRoadDropFactor`),
   loose monsters respawn after **90 s** **[charter default]** (`WayfarersRoadRespawnDelay`), camps
   after **180 s as a group** **[charter default]** (FS-THHST's camp respawn). Field elite names
   take `FieldElitePrefixes` ("Old", "Scarred", "Great") **[write-a-spec default]**. The Road has
   no field containers **[write-a-spec default]**: its crates are dressing.

### §B. Gates

5. **Three gates** (FS-JMQ16: a field may have several gates, each naming a destination world and
   the arrival point on the other side) **[user]**:
   - **West gate**, mid-west edge, to Gentle Meadows, paired with the Meadows' east gate
     (FS-X2F2H §N R84). Crossing from the Meadows sets a player down at this gate's arrival point;
     crossing back sets them at the Meadows east gate's own (FS-JMQ16 D18).
   - **North gate**, north edge, to the Greywold Barrens (FS-94CK3), paired with the Barrens'
     south gate.
   - **South gate**, south edge, to the Ashmar Sands (FS-RSRDG), paired with the Sands' north
     gate.
   The Road has **no gate to the hub** [user: Meadows is the only way onto the Road] and names no
   hub gate (FS-JMQ16 D20 covers a field with none); a player goes home through the Meadows. The
   east edge is a flat field edge with no gate (FS-KSD6K).
6. **A gate ships only when its destination exists, and with its gate back.** FS-JMQ16 R4's boot
   check refuses a gate whose destination is not a field this pod builds, and a field→field gate
   with no gate back in its destination (D18: each side holds its own gate and arrival point). It
   allows no gate to an unbuilt place, so this FS depends on its neighbours:
   - the Road's place first registers with **no gates** (legal under R4; unreachable until its
     first pair lands);
   - the **west gate lands in one change with the Meadows' east gate** (FS-X2F2H §N R84, its
     slice I-X2F2H-17), the two arrival points agreed as constants on each side;
   - the **north gate lands with FS-94CK3's south gate**, once the Barrens place is built;
   - the **south gate lands with FS-RSRDG's north gate**, once the Sands place is built.
   Until a pair lands, its road still runs to its edge and its road end carries the signpost and
   no gate. Each gate's arrival point on the Road lies just inside its gate, outside the gate's
   range (FS-JMQ16 R4), so arriving never re-triggers it.
7. **Each gate stands at a road's end** with a signpost naming where it leads **[charter
   default]**: FS-JMQ16's gate label outdoors, the destination's display name (§F R33).
8. **Arrivals are quiet:** no camp centre within **600 px** of any gate's arrival point **[charter
   default]**; no loose spawn point within **400 px** of one (the Meadows' entrance rule,
   FS-X2F2H R52) **[write-a-spec default]**.

### §C. The layout

9. **Roads [user: "multiple winding roads lead north … and south"].** The layout holds the roads
   as data: each road a polyline of world points, **160 px wide** (two of the client's
   `ROAD_HALF_WIDTH`) **[write-a-spec default]**. From the west gate one main road winds east; it
   forks so that **at least two distinct routes reach the north gate and at least two reach the
   south gate** (routes may rejoin before the gate), and every road joins the network (no road
   islands). Roads wind: no straight run longer than 900 px **[write-a-spec default]**. A road is
   ground paint to the server: it never blocks and is never a wall.
10. **Keep-out areas** (server walls, as every field's obstacles are): tree clusters and copses
    "not as dense as our creepy forest" **[user]**, scattered rocks, **a stream** crossing the
    map from north to south through its eastern half, laid as a chain of water rects (keep-out,
    never walked or shot across) **[charter default]**, and each camp's fire and tents (§D R16).
    A keep-out names its dressing kind as FS-X2F2H §J R73 lets it (the optional `dressing` on its
    wall in the state broadcast): the stream's rects are `water` (the kind the Meadows' pond
    adds); this FS adds **`camp_fire`** and **`tent`** **[write-a-spec default]**. Trees and rocks
    carry no kind and keep the client's size rule (grove or rock).

    **Laid from stamps** (ADR-0117; FS-X2F2H §I R65's shared stamp data in
    `internal/game/field_stamps.go`): the Road reuses the Meadows' grove, rock outcrop and wolf
    den stamps and adds its own, each shared for later zones: a **copse** (a denser tree cluster),
    a **stream run** (a length of `water` rects with a crossing gap), and a **bandit camp** (a
    `camp_fire` keep-out, one or two `tent` keep-outs and 2–4 member spots round the fire). The
    Road owns only its placements, in its own map file.
11. **Crossings:** the stream leaves a gap at every place a road crosses it (a ford or a whole
    bridge, client dressing), and one further gap beside the **ruined bridge**, whose broken span
    is a lore object (§E) standing in the water's line beside its ford **[charter default]**.
12. **Clearances, all tested:** no obstacle and no spawn point within a road's corridor (its
    half-width + 40 px); no obstacle within a gate's radius or over its arrival point; every gate's
    arrival point, every camp centre, every lore object and the resident are **reachable on foot**
    from the west road end (the west gate's arrival point once it lands; a flood fill over the
    map at 40 px cells with the obstacles blocked) **[write-a-spec default]**. FS-6J5F3 R25 and R30
    flood from the arrival point of a place's hub gate, and the Road has none: its place names a
    **reachability origin** (the west road end) that those tests use where a place has no hub
    gate, the hub gate's arrival staying the default for every other place.
13. **Wall budget: at most 200 obstacles** in the layout **[write-a-spec default]** (the Forest's
    120 over a quarter of the area, open country thinner than a forest), asserted by test and
    counted per world (FS-JMQ16).
14. **A golden file for what the wire does not carry** **[write-a-spec default]** (the FS-B0H2D
    R19, R23 pattern): roads are ground paint the server never sends, so a Go test writes the
    Road's map size, its road polylines and its **crossings** (each stream gap a road passes
    through: its centre, its run direction and whether it is a `bridge` or a `ford`) to
    `game-client/src/render/world/wayfarersRoad.golden.json`, holds the layout to it, and is
    rerun with `-update` on a deliberate change. The client's road plan (`WAYFARERS_ROADS`) and
    `FIELD_SIZE` entry are its mirrors, held to it by vitest. Never hand-edited. Walls, gates,
    monsters, lore objects and the resident reach the client on the wire as in every field.

### §D. Monsters

15. **Three bandit archetypes**, new monster archetypes with their own sheets **[charter default]**
    (the archetype `cutthroat` is taken by FS-4EC7Z's turned Cutthroats, so every bandit id is
    prefixed **[write-a-spec default]**). Starting values at level 1, before the level curve and
    the field factor **[write-a-spec default]**:

    | Archetype | Name | Tier | HP | Dmg | Interval | Wind-up | Range | Speed (×PaceScale) | Def | MR | Aggro | Leash | Kill XP base |
    |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
    | `bandit_cutthroat` | Bandit Cutthroat | fodder | 60 | 10 | 1.0 | 0.35 | 50 | 165 | 4 | 1 | 280 | 560 | 15 |
    | `bandit_archer` | Bandit Archer | fodder | 34 | 8 | 2.0 | 0.6 | 320 | 135 | 3 | 1 | 360 | 560 | 11 |
    | `bandit_brute` | Bandit Brute | brute | 80 | 11 | 1.8 | 0.7 | 60 | 110 | 8 | 2 | 260 | 520 | 20 |

    - The **cutthroat** is the turned Cutthroat's sheet (fast, a short blade), aggro a touch
      shorter so the road stays walkable.
    - The **archer** shoots as the Bone Archer does (FS-B4SG9): its sheet carries `boneArrowShot`
      itself, so its arrow is the existing hostile `bone_arrow` projectile and needs no new effect
      **[charter default: reuse an existing ranged behaviour]**.
    - The **brute** is the camp's elite **[charter default]**: always spawned elite, so its sheet
      is held lighter and the Spire's elite multipliers (HP × 2.5, damage × 1.5) carry it to a
      little above a Forest elite at the same level. An axe overhead, a long wind-up, no ability.
    - Kill XP bases follow FS-BDA7X R11's rule (the ghoul's 10 × HP over the ghoul's, the
      cutthroat's row kept). *Corrected 2026-12-06:* the archer's 11 is the Bone Archer's rule
      (10 × 34 over the Bone Archer's 30), as the table holds; the brute's 20 is the ghoul's. All three drop as the ghoul's row (`FieldDropsAs`); the brute, always
      elite, drops as `EliteMonsterDrop` (FS-X2F2H R31).
    - **Looks:** each bandit carries a `look` (the hostile-human art variant, as FS-4EC7Z §F R24's
      Cutthroat does) drawn from the world's spawn source at each spawn and respawn:
      cutthroat `a` | `b`, archer `a` | `b`, brute `a` only.
    - Never rolled in a Spire floor's pool and never in another field's creature table.
16. **Bandit camps:** **7 camps** **[charter default 6–8]**, each one FS-THHST camp of 2–4 members
    round a fire, its members' posts within 140 px of the fire, and each camp centre **250–500 px
    from the nearest road's centre line**, beside the road, never on it ("well placed in groups next
    to their camps" [user]). One camp stamp, re-dressed per camp (its fire, 1–2 tents, crates)
    **[charter default]**; the fire and tents are keep-outs of kind `camp_fire` / `tent` (R10).

    | Camp | Members |
    |---|---|
    | 1, 2 | cutthroat, archer |
    | 3, 4 | cutthroat ×2, archer |
    | 5 | cutthroat, archer, brute |
    | 6 | cutthroat ×2, archer, brute |
    | 7 | cutthroat, archer ×2, brute |

    21 bandits, 3 brutes. Camp members other than the brute are never elite.

    **A camp's member spot may name its creature and its elite rule** **[write-a-spec default]**:
    FS-THHST R3 rolls every member from one table under the place's `StandardElites`, which cannot
    hold a fixed make-up or one always-elite brute. A spot with a named archetype stands that
    archetype at every spawn and respawn; a spot with an elite rule (`FieldEliteAlways`, or a
    never-elite rule) uses it in place of the place's. A spot naming neither rolls exactly as
    FS-THHST R3 says, so the Meadows' dens and every other camp are unchanged. This is an addition
    to FS-THHST's camp placement, made here as its first consumer to need it (wanted: a
    `## Change: Camp spots name their creature → FS-W7RM2` stub on FS-THHST).
17. **Camps never chain-aggro** **[charter default]**: camp centres at least **1100 px** apart
    (two camps' post radius plus the longest bandit aggro, both ways), and no loose spawn point
    within **600 px** of a camp centre **[write-a-spec default]**.
18. **Wildlife between the camps, few, so the road is walkable** **[charter default]**:
    - **4 wolf packs** of 2–3 wolves (10 wolves), each an FS-THHST camp round a den, using the
      Meadows' wolf archetype (FS-X2F2H §K R75) and its den stamp; each den names the wolf as its
      creature and no band of its own, so its wolves roll in this place's 8–12 (the Meadows' dens
      name 2–4, X2F2H W2). No new sheet. Packs respawn as a group at 180 s.
    - **10 lone boars**, the Meadows' boar, re-levelled by this place's band, on loose spawn points
      that roll elite at the standard field rule (`FieldEliteRolled`) and respawn at 90 s.
    - Wolf dens keep the camps' spacing to camps and to each other (R17); boar points stand at
      least 500 px apart **[write-a-spec default]**.
19. **The resident's clearance:** no spawn point and no camp post within **700 px** of the field
    resident **[write-a-spec default]**, beyond FS-6J5F3 R27's floor. That rule also holds
    `ResidentSpawnClearance` at no less than the largest aggro radius among a resident's place's
    creatures plus `NPCInteractRange`: the bandit archer's 360 + 80 = 440 is over its 400, so the
    constant rises to **450** (tuning FS-6J5F3 R27 names) **[write-a-spec default]**.
20. **Everything else is the field rules unchanged**: kill credit to the killing blow, a 30 s
    killer-first pile (FS-X2F2H D12, D13), costless death respawning at the player's way in on the
    Road (FS-JMQ16), the journey settling only when the player leaves the linked fields (ADR-0114).

### §E. Lore objects and the resident

21. **Eleven lore objects** (FS-6J5F3 §A: a key and a point on the server; the look and the line
    in the client's lore-object table, `Content: FS-6J5F3`, tone `lore`), each standing within
    200 px of a road so a traveller finds them **[write-a-spec default]**, except the shrine's,
    which stands at the waystation. A lore object collides with nothing (FS-6J5F3 R2); none of the
    Road's is laid on a keep-out. Text is in the game's voice: terse, grim, rumour (game-client
    CLAUDE.md "Wording"); north reads cold and south reads warm (ADR-0116).

    | Key | Prop | Where | Line |
    |---|---|---|---|
    | `road_crossroads_sign` | signpost | the main fork | "Three arms. North, cold. South, sand. West, home. A fourth arm was snapped off long ago, and no one remembers where it pointed." |
    | `road_milestone_worn` | milestone | the main road, west | "A milestone. The miles are worn away. Only the word *Spire* is still sharp." |
    | `road_milestone_tally` | milestone | the main road, east | "Moss to the shoulder. Someone cut a tally of days beneath the miles. Then stopped." |
    | `road_wagon` | broken wagon | beside a road near camp 2 | "A wagon on a broken wheel, its load long gone. The harness was cut, not unbuckled." |
    | `road_burned_caravan` | burned wagons | a road bend near camp 6 | "Three wagons burned to the axles. Whoever drove them was not given time to run." |
    | `road_bridge` | ruined bridge | the stream's bank where the broken span meets the water, beside its ford | "The old bridge. Its middle fell the year the caravans stopped. No one came to mend it." |
    | `road_shrine` | wayside shrine | the waystation, by the pilgrim | "A wayside shrine. A dozen candle stubs. Each one someone who meant to come back." |
    | `road_notice` | notice post | a road near camp 5 | "A notice, rain-blurred: a bounty on bandit heads. The sum is struck out. Beneath, in another hand: *come and collect.*" |
    | `road_cairn` | roadside cairn | the south road | "A traveller's cairn, a pair of boots set on top. Good boots. No one has taken them." |
    | `road_stone_north` | frost-split stone | the north road, near its gate | "Frost has split this stone clean through. North of it the grass goes grey." |
    | `road_stone_south` | sun-warm stone | the south road, near its gate | "The stone is warm under your hand, though the sun is low. South of it the grass thins to sand." |

22. **The field resident: Brother Wend, a road-worn pilgrim** (working name) **[charter default:
    a road-worn pilgrim at the waystation shrine; name write-a-spec default]**, the Road's one
    FS-6J5F3 resident (§B): appearance `road_pilgrim`, fixed beside the shrine at the waystation
    near the main fork, facing the road, never targeted or attacked, no shop, no quest, no memory
    of the player. His telling (FS-6J5F3 R15: *Go on* / *Farewell*, from the first passage every
    time), role *"Pilgrim of the Wayside"*:
    1. "Sit, if you like. The shrine asks nothing of you. That is why I keep it."
    2. "I walked to the Spire once. Stood at its door three days. It never opened for me. They tell me that was a mercy."
    3. "North, the road goes grey. There was a king up there. Now there is a castle, and something in it still keeping his oath."
    4. "South is sand, and tombs older than the Spire. The dead in them sleep light. Walk softly, or not at all."
    5. "The bandits? Caravan guards, most of them, once. Then the caravans stopped coming. A sword wants feeding."
    6. "Keep to the road. It was laid by people who meant to arrive."
    The lines name no zone, king or tomb by its working title, so a rename leaves them true.

### §F. The look (game-client)

23. **The field id joins the client's tables:** `FieldId` gains `wayfarers_road`; `FIELD_SIZE`
    gains 6400 × 4000 (held to the golden, R14); `FIELD_LOOKS`, `SCENE_ART.FieldScene` and
    `PLACE_CARDS.field` gain their entries. A field the client does not know still draws as the
    Meadows (unchanged).
24. **Lush, daylit, open** **[user: "nice lush grass, some trees, not as dense as our creepy
    forest"; charter default]**: `WAYFARERS_LOOK` takes the Meadows' ground family recoloured a
    richer, deeper green than the Meadows' (mixed from `BARROW_HEX` toward `arcaneDeep` with less
    vellum lift; ground material, never the safe channel), the Meadows' warm daylight, a deeper
    green-grey beyond the edge, and open-country dressing (`dressing`, not `stands`): oaks and pines
    in clusters and copses with bushes beneath. Held to the readability floor by the field marker
    outline, as every field is.
25. **Roads are dirt paths** laid by the ground (`GroundLayer` `paths`): each golden road polyline
    becomes its run of 160 px dirt rects, blended into the grass by the existing grass–dirt tile,
    fading at the map edge as the Meadows' road home does (FS-KSD6K R16).
26. **The stream is the Meadows' water** **[write-a-spec default]**: each `water` keep-out takes
    the dressing the Meadows' pond brings (FS-X2F2H §O R86: still water, a reed fringe, rim
    stones), laid along the rect so a chain of rects reads as one running stream, its banks
    continuous across rect joins and broken only at the crossings. No second water look is
    made; if the pond's dressing only fits a single pool, extending it to runs is this FS's work.
27. **New props, built in code in the bake tool** (ADR-0020, ADR-0021; never sourced), Ultima
    Online fidelity, `BARROW` colours, reusing the town's kit where it serves **[charter default]**:
    - **camp:** a ridge tent (two re-dressed variants: patched canvas, hide), a campfire (a stone
      ring and logs; its flame is the existing torch flame and light source), a bedroll; crates and
      the crate stack are the town's;
    - **road:** a milestone; a broken wagon and three burned wagons (the town's cart re-dressed:
      a wheel off, then charred); a notice post (the town's signpost re-dressed with a nailed
      sheet); a roadside cairn with boots; the ruined bridge (a stone span broken at its middle,
      both ends standing); a whole plank bridge and a ford's stepping stones for the other
      crossings; a wayside shrine (a small roofed stone niche with candle stubs);
    - **stones:** the frost-split stone and the sun-warm stone, one standing-stone model re-tinted
      cold grey and warm ochre (ADR-0116, ADR-0117).
28. **Camp dressing** **[write-a-spec default]**: a `camp_fire` keep-out draws as the campfire, a
    `tent` keep-out as a tent (its variant from its position), and round each fire 1–3 crates and
    a bedroll, placed from the fire's position and the field's seed alone ~~(FS-JMQ16 R35)~~, so every
    camp differs and every client draws a camp the same ~~, whenever its walls arrive~~ (cite struck
    2026-12-06: FS-JMQ16 R35 is struck; the walls arrive whole in the field's `world_entered`,
    FS-JMQ16 R30d, R35b). The fire is a
    light source on the light-map, pooling softly against the daylight.
29. **A gate's label** reads the destination's display name (R33), on its signpost (FS-JMQ16 R33).
30. **Walls are dressed by kind** (FS-X2F2H §J R74): `water` the stream (R26), `camp_fire` and
    `tent` the camp (R28); a wall with no kind, or a kind the client does not know, keeps the
    size rule in `WAYFARERS_LOOK`'s dressing (a copse or cluster of oaks and pines, else a rock).
    At each golden crossing the client lays a plank bridge or a ford's stepping stones across the
    gap (R27).
31. **Bandits are drawn** from their own sheets by archetype and look (the FS-4EC7Z hostile-human
    path, `encounterLook`'s pattern), at their size tier (fodder 0.92×, the brute 1.4× a player's
    height), with the hostile nameplate and HP bar; the always-elite brute's sheet is its elite
    look, drawn as baked, never under the elite wash. The archer's shot draws as the Bone Archer's
    arrow (no new effect). Wolves and boars draw as in the Meadows.
32. **The art groups** **[write-a-spec default]**: the bandits' sheets are one scene-scoped group,
    `bandits`, preloaded by the Road (`SCENE_ART.FieldScene.wayfarers_road: ["wildlife",
    "bandits"]`, beside whatever group FS-6J5F3 draws residents from); until it lands, a bandit
    draws the mercenary whole figure, as the encounters' stand-in does. Brother Wend's sheet is a
    bespoke folk sheet (`BESPOKE_FOLK_SHEETS`, FS-6J5F3 R14), in the folk sheets' group.
33. **Display names** (client-side) **[write-a-spec default]**: the Road's place card is *"The
    Wayfarers' Road"* / *"Many walked this road. Fewer walk it now."*; gate labels read *"Gentle
    Meadows"*, *"The Greywold Barrens"*, *"The Ashmar Sands"*.

### §G. Art: the bandits, the pilgrim, and the guideline amendment

34. **The bandits are whole-figure bakes** built from the encounter cast (`encounter.js`,
    FS-4EC7Z §H R36), which is the town's folk build (faces FS-67QQY, the resident builds) on the
    shared rig. ADR-0105 Decision 5 keeps monsters whole-figure: the charter's "ADR-0105 layered
    body + head" is honoured as "the town's human figure, re-outfitted", not as a layered figure.
    Clips: the cast's idle, walk, attack, death, 8 directions.
    - **Bandit cutthroat**, two looks: `a` hooded in a leather jerkin with a long knife and a
      blood-red sash; `b` bareheaded in an iron skullcap, a blood-red bandana over the lower face,
      a short sword.
    - **Bandit archer**, two looks: `a` a blood-red hood and short cloak, a short bow, a hip
      quiver; `b` an iron kettle helm, a brigandine, the same bow. The attack is the archer
      class's draw and loose (clips.js), the arrow released on the strike key.
    - **Bandit brute**, one look: broad, a rusted nasal helm, a hide mantle over mail, a
      blood-red sash, a long-hafted two-hand axe; brute tier.
    "Some wear helmets" [user]: cutthroat `b`, archer `b` and the brute.
35. **Brother Wend** (`folk_road_pilgrim`, appearance `road_pilgrim`) is a re-dressed variant of
    the encounter pilgrim build, baked as a whole-figure folk sheet like the town's residents: a
    habit sun-faded to dun and frayed at the hem, his hood back, grey-bearded, the staff and gourd,
    a bundle on his back. The folk's clips (FS-6J5F3 R14 plays the idle).
36. **The design guideline is amended** **[charter default; a rule change flagged to the
    owner]**: `game-client/docs/design-guideline.md` "Enemy design language" gains an
    **outlaw clause (field worlds only)**, worded at the owner's approval:
    - In a field world, fodder and brutes may be **living hostile humans** (outlaws: bandits
      first). They are never in a run under this clause.
    - They wear **the shared human face** (the faces rule) and its eyes are **never emissive**;
      a living human has no glowing eyes.
    - Hostility reads by **a blood-red cloth accent** (a sash, hood or bandana) and **the hostile
      nameplate and HP bar**, which in a field always show over a hostile. The red is a cloth dyed
      dark: mixed from `oxblood` toward `umber` and `charcoal`, always darker than a player's
      heraldic `oxblood`, so an outlaw is never read as a player in red. It is the one red an
      outlaw wears.
    - **The silhouette rule is relaxed for outlaws only:** they stand upright as humans do, and
      the 1x colourless test is replaced by the accent-plus-plate test. Each still breaks the
      player line by gear: a hood, a scarf over the face, a helm, a weapon held ready.
    - **Materials** are worn leather, wool, hide and rusted iron from the warm, desaturated end of
      `BARROW`; never clean metal, never bright, never amber.
    - **Deaths** stay restrained: an outlaw falls and goes still, no blood and no gore, as a
      living animal does.
    Each bullet carries the amendment note *(Amended at the owner's approval of FS-W7RM2, date.)*
    The guideline's summary line under "Enemies" names the clause beside the field-wildlife one.
37. **The owner approves a contact sheet** of the five bandit looks and Brother Wend, beside the
    knight for scale, 8 directions × each clip at game scale (`tools/bake/lib/contact.mjs`), and a
    second sheet of the new props. **Art never blocks the chain**: the sheets
    are built and shown in parallel; a round of changes is a re-bake, not a reopened slice.

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes and no new decision.

- **R15 kill XP:** the prose gave the ghoul's rule for all three, which does not fit the table's
  archer (11, the Bone Archer's 10 × 34/30, not the ghoul's 8.5). The table and the code are
  unchanged; the prose now names the archer's rule. Found by I-W7RM2-4's review.
- **Struck wall cites:** R28 and the nearness edge state relied on FS-JMQ16 R35 (walls drawn as
  they arrive), struck by the walls rulings of 2026-12-05 (walls are static, sent whole in the
  field's `world_entered`, FS-JMQ16 D26, D27, R30d, R35b). The seeded camp dressing is unchanged.

## User Stories

1. As a player in Gentle Meadows, I want a gate on its east edge onto a new road, so that the world goes on past the meadows.
2. As a player arriving on the Road, I want to land somewhere quiet, so that I can get my bearings before anything attacks.
3. As a player, I want the Road to be much bigger than the Meadows, so that it feels like a journey and not a room.
4. As a player, I want lush grass, copses and open ground, so that the Road feels alive and unlike the gloomy forest.
5. As a player, I want winding dirt roads I can follow, so that I always know a way onward.
6. As a player, I want more than one road to each of the north and south gates, so that I can choose my route and its dangers.
7. As a player, I want a signpost at each road's end naming where it leads, so that I know where a gate takes me before I step in.
8. As a player, I want the north gate to lead to the Greywold Barrens and the south gate to the Ashmar Sands, so that the Road joins the two new lands.
9. As a player, I want to go home through the Meadows' gate, so that the way back is the way I came.
10. As a player, I want bandit camps beside the roads, so that the road has danger I can see coming.
11. As a player, I want a camp to fight as one when I attack any of them, so that pulling a camp is a deliberate choice.
12. As a player, I want bandits I can tell apart, a quick blade, an archer, a brute, so that I can pick my targets.
13. As a player, I want the bandit archer to shoot from range, so that I have to close in or take cover.
14. As a player, I want the brute to be the camp's elite, so that the biggest fight in a camp is obvious.
15. As a player, I want two camps never to join one fight, so that I am not swarmed.
16. As a player, I want a few wolves and boars between the camps, so that the road between fights is not empty but still walkable.
17. As a player of level 8 to 12, I want the Road's enemies at my level, so that the zone is worth my time.
18. As a player, I want bandit kills to give XP and sometimes loot, so that clearing a camp pays.
19. As a player, I want a cleared camp to come back after a few minutes, so that the Road stays dangerous.
20. As a player, I want to die without loss and stand again at the gate I came in by, so that the Road is a field, not a delve.
21. As a player, I want milestones, wagons, a broken bridge and a shrine to click, so that I learn what happened on this road.
22. As a player, I want the stones near the north and south gates to hint at cold and heat, so that I sense where each road goes.
23. As a player, I want a pilgrim at a wayside shrine to talk to, so that the Road has a voice and a rumour of what lies beyond.
24. As a player, I want the pilgrim's talk to change each time I speak to him, so that coming back is worth it.
25. As a player, I want a stream I cannot wade, crossed at fords and bridges, so that the land has shape and the crossings matter.
26. As a player, I want bandits that look like people of this world, armed and hooded, so that they fit the town's cast.
27. As a player, I want a bandit to read as hostile at a glance, by its red cloth and its plate, so that I never mistake one for a player.
28. As a player in a party, I want to travel the Road with others, so that we can take camps together.
29. As a player walking from the Meadows to the Barrens, I want the crossing to carry my bag and my health with me, so that the journey is one trip.
30. As the owner, I want the bandits and props shown on contact sheets, so that I approve the look without holding up the build.
31. As the owner, I want the guideline amendment for living hostile humans written down, so that the rule change is mine to approve.
32. As the owner, I want the Road's layout held by tests (wall budget, reachability, clearances), so that a hand-laid map cannot quietly break.
33. As a developer, I want the client's roads held to a golden file the server writes, so that the two sides cannot drift.
34. As the owner, I want working names easy to change, so that I can name the Road and its places later.

## Acceptance Criteria

- [ ] A pod builds a `wayfarers_road` channel at boot, 6400 × 4000, from a fixed layout; two channels hold equal but unshared layouts (§A R1–R3).
- [ ] The place's level band is 8–12, stat factor 0.75, drop factor 0.6, loose respawn 90 s; it has no containers (§A R4).
- [ ] The west gate takes a player at it to Gentle Meadows' east arrival point, carrying body, bag and XP with no settlement (§B R5, FS-JMQ16).
- [ ] The north gate exists only once the Barrens place exists and takes a player to its south arrival; the south gate likewise to the Sands' north arrival (§B R5–R6).
- [ ] Each gate's arrival point lies outside its gate's radius; no camp centre within 600 px and no loose point within 400 px of any arrival (§B R6, R8).
- [ ] Roads: at least two distinct routes reach each of the north and south road ends from the west gate; every road joins the network; no straight run over 900 px (§C R9).
- [ ] No obstacle or spawn point lies in a road corridor; no obstacle in a gate's radius; every arrival, camp, lore object and the resident are reachable from the west arrival by flood fill (§C R12).
- [ ] The layout holds at most 200 obstacles (§C R13).
- [ ] `TestWayfarersRoad_MatchesTheGolden` holds the layout to `wayfarersRoad.golden.json`; `-update` rewrites it (§C R14).
- [ ] `bandit_cutthroat`, `bandit_archer` and `bandit_brute` have the sheets, names, XP bases and drop rows of §D R15; the archer shoots a `bone_arrow`; each bandit's look is drawn from its archetype's list at spawn and respawn (§D R15).
- [ ] Seven camps hold the members of §D R16's table; the brute is always elite and its campmates never are; camp centres sit 250–500 px from a road and at least 1100 px apart (§D R16–R17).
- [ ] Four wolf packs (10 wolves) and 10 lone boars stand on the Road at its level band; wolf packs respawn as a group at 180 s, boars at 90 s (§D R18).
- [ ] No spawn point or camp post within 700 px of the field resident; no loose point within 600 px of a camp (§D R17, R19).
- [ ] The eleven lore objects stand at their places with their keys, and the client shows each one's line (§E R21).
- [ ] Brother Wend stands at the shrine, cannot be targeted, and E opens his telling: role and six passages, *Go on* / *Farewell*, from the first every time (§E R22).
- [ ] `ResidentSpawnClearance` is 450 and FS-6J5F3's placement tests pass over the Road (§D R19).
- [ ] The client draws the Road in `WAYFARERS_LOOK`: lush green ground, dirt roads from the golden, the stream as water, walls dressed by kind, camps dressed, the fire lighting its pool (§F R23–R30).
- [ ] Bandits draw by archetype and look at their tiers with the hostile plate, the brute as its baked elite look; the stand-in shows until `bandits` lands (§F R31–R32).
- [ ] The place card and the gate labels read §F R33's names.
- [ ] The bandit looks, Brother Wend and the props are baked in code; contact sheets are produced and their paths reported (§F R27, §G R34–R37).
- [ ] The guideline carries the outlaw clause of §G R36 with its amendment notes.

## Edge States

- **Empty Road:** it sleeps (ADR-0115); camps and loose points whose respawn fell due while asleep fill on the first arrival, before that player's first snapshot (FS-JMQ16).
- **Arriving while a camp is mid-fight:** the arrival point is at least 600 px from any camp, so an arrival never lands inside a camp's aggro.
- **Pulling one camp member:** the whole camp aggros (FS-THHST); a member dragged past the camp's leash resets the whole camp. No other camp or pack is close enough to join (R17).
- **A camp half-killed, the player leaves:** the survivors leash home and heal (FS-THHST); the dead respawn with the group when the last member dies and the group timer runs out.
- **Bandit archer and cover:** its arrow stops at walls as every projectile does; the stream blocks arrows (keep-out walls block shots).
- **Crossing a gate with a camp chasing:** the camp leashes back; nothing follows across a gate (FS-JMQ16).
- **Dying on the Road:** the player stands again at their way in on the Road (the west gate's arrival if they came from the Meadows; the north arrival if they came down from the Barrens), full health, after 3 s.
- **Two players at one gate:** they share the arrival point (FS-JMQ16).
- **A gate whose destination is not built yet:** there is no gate; the road end shows its signpost only (R6). Walking there does nothing.
- **Disconnect on the Road:** the journey settles; the player is home in the hub on reconnect (ADR-0114, X2F2H D7).
- **Talking to Brother Wend mid-fight:** the first hit closes his card (FS-6J5F3 R18); he is never targeted, and monsters ignore him. The 700 px clearance makes it rare.
- **Clicking a lore object out of range:** FS-6J5F3's out-of-range reply (the shared `too_far` lore line).
- **The `bandits` group fails to load:** bandits draw as the stand-in; play is unaffected.
- **A server look the client does not know** (`bandit_archer_c`): draws as its archetype's first look (`encounterLook`'s rule).
- **Nearness culling:** ~~walls,~~ monsters, lore objects and the resident beyond the interest radius are not sent (FS-JMQ16); ~~the client dresses each wall when it arrives, by its rect~~ the walls arrive whole on every arrival and the client dresses them from its store (corrected 2026-12-06: FS-JMQ16 R30d, R35b).
- **Owner rejects a bandit look:** a re-bake of that look; the server is unaffected.

## Out of Scope

- Road traffic and caravans, mounts, fast travel along the road.
- Bandit loot tables beyond the derived drop rows; camp strongboxes or any field container on the Road.
- A Road boss or named bandit leader; bandit abilities beyond the archer's shot.
- Building the Greywold Barrens or the Ashmar Sands (FS-94CK3, FS-RSRDG); the Meadows' growth, its east gate and the wolf (FS-X2F2H `## Change: A sprawling Meadows`).
- The gate, culling, sleep and journey machinery (FS-JMQ16); camps (FS-THHST); the lore-object and resident mechanisms (FS-6J5F3).
- The field minimap (FS-P0HSP) and the loading bar (FS-C4JWH).
- New sound effects: bandits play whatever the existing `cutthroat` archetype plays; no new ambience.
- Weather, day and night, climate mechanics (ADR-0116: theme only).
- Amending the run's enemy rule for FS-4EC7Z's Cutthroats and contract marks, which are hostile humans in runs today with no guideline clause: noted for the owner, not changed here.

## Change: Owner review 2026-12-06

Status: work-order
Date: 2026-12-06

> The owner played the areas-development build on 2026-12-06 and ruled that the stream must read
> as water. Recorded `--from-thread` from the ruling, with no interview. **(owner)** marks the
> owner's words; **(write-a-spec default)** a gap this promotion filled at acceptance-criteria
> level, with its reason. Siblings: FS-RSRDG `§Change: Owner review 2026-12-06` (the oasis takes
> this water ground, a little bluer), FS-X2CMM and FS-7P736 `§Change: Owner review 2026-12-06`
> (the class book and the roll now work on the Road, ADR-0118). Everything in the original order
> not named here stands.

### Requirements

OR1. **The stream reads as water (owner).** Each `water` keep-out (R10, R26, R30) is drawn on a
     **baked textured water ground**: the shared water ground R26 meant, water-coloured (deep
     greens and blues of moving water, a lighter ripple texture), **not** the pale flat fill the
     build draws. It replaces R26's "the dressing the Meadows' pond brings ... still water" as the
     water's surface; R26's reed fringe and rim stones stay along the banks, and the banks stay
     continuous across rect joins and broken only at the crossings.
OR2. **One water ground, baked once (write-a-spec default — reason: R26's "no second water look is
     made", and FS-RSRDG's oasis names "the shared water ground").** The water ground is built in
     code in the bake tool (ADR-0020, ADR-0021; never sourced) as a seamless tile, baked once and
     laid under every `water` keep-out in every zone, with a **per-zone tint** from `BARROW_HEX`
     tokens (ADR-0013) in the zone's look. The Road's tint is its base; FS-RSRDG's oasis takes it a
     little bluer. The Meadows' pond (FS-X2F2H R86), which R26 shares the water look with, takes the
     same ground at the Road's tint, so the one-look rule holds.
OR3. **Laid along the rects.** The ground fills each `water` rect exactly (it never spills onto
     land nor leaves a gap at a keep-out edge), its tiling continuous across the joins of a stream
     run so a chain of rects reads as one stream. The crossings' plank bridges and fords' stepping
     stones (R27, R30) draw over it.
OR4. **Readability.** The water stays distinct from the green ground and the dirt roads at a
     glance, and keeps the field's readability floor (players, monsters and their markers read
     over it as over grass).

### Acceptance Criteria

- [ ] game-client: every `water` keep-out on the Road draws the baked textured water ground at the
      Road's tint; no pale flat fill remains.
- [ ] game-client: the water fills each rect exactly and tiles without a seam across a stream run's
      joins; reeds and rim stones still line the banks; bridges and stepping stones draw over it.
- [ ] game-client: the water ground is one baked sheet, tinted per zone from tokens; the Meadows'
      pond draws on it too.
- [ ] The water ground goes on a contact sheet for the owner after it lands (art never blocks the
      chain).

### Edge States

- **Water ground not yet baked:** the stream draws the stand-in the art loader gives, never a gap
  in the keep-out.
- **A crossing gap:** open ground, no water drawn in it; the ford's stones and the bridge stand on
  the banks as before.
- **Reduced motion:** the texture is still; nothing in this change animates.

### Out of Scope

- Animated or flowing water, splashes, or wading.
- Moving the stream or its crossings.
- A second water look per zone (tints only).
