# FS-J08ZC: Wild edges: scenery past every outdoor world's edge

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Presentation" → "Wilderness past every outdoor world's edge" → this FS · Supersedes in part: [FS-KSD6K](KSD6K-roomier-forest-and-flat-field-edges.md) R14–R16, R18 (for the tints), R19's wording; [FS-0XMCP](0XMCP-hub-destination-gates.md) R18's "into the dark"; each zone's edge-tint clause (see "Supersession") · Builds on: [FS-0XMCP](0XMCP-hub-destination-gates.md) (the hub's gates and its dressing past the edge), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (field looks), [FS-KE075](KE075-floor-1-dungeon.md) §H.44–§H.45 (ground chunks and chunk culling), [FS-9PN7X](9PN7X-building-exteriors-and-indoor-blackout.md) (the indoor blackout) · Related ADRs: [ADR-0131](../adr/0131-past-an-outdoor-worlds-edge-is-client-only-wilderness-from-its-own-kit.md) (this FS's constraint), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md) / [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md) (art built in code), [ADR-0116](../adr/0116-climate-follows-the-compass-south-is-hot-north-is-cold.md) (the north is cold), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (re-tinted kits) · Art SSOT: [`game-client/docs/design-guideline.md`](../../game-client/docs/design-guideline.md) "Outside the map is dark", "Field worlds may be daylit instead" · Vocabulary: [`game-client/CONTEXT.md`](../../game-client/CONTEXT.md) **Outdoor world**, **Wild edge**, **Edge kit**

> Promoted `--from-thread` on 2026-12-16 from the draft's scoping notes. Charter run
> `wild-edges-and-oasis-town`, approved whole by the owner on 2026-12-16 with no overrides; no
> interview was held. **[user]** marks the owner's own words, **[charter default]** a default the
> owner approved wholesale (its reason given), and **[write-a-spec]** a gap this promotion filled at
> acceptance level. Code citations are against `fd71538e` (main). It is presentation-only and
> client-only, and wrong costs little, so it was not challenged. Agent lane. **No `/code-review`
> gate** for this FS's issues (the owner's standing rule for presentation-only specs). Owner look
> checks are deferred to one review at the end of the run, and none of them blocks.

## Summary

Past the edge of every outdoor world (the town and each outdoor field) the camera now shows a flat
tint, or pitch. The owner's word for it is "a blank piece of generic color". This FS replaces that
with wilderness. The world's own ground runs on past the edge, darkening gently, under scenery from
its own kit. A dense band along the edge reads as impassable, and beyond it woods, rocks, dunes,
crags or mountains thin out to the edge of what the camera can show. Each zone gets its own: pines
and oaks round the town, dunes and sandstone mesas in the Sands, a mountain wall north of the
Barrens. It is all drawn by the client, nobody can walk into it, and it never covers a player.

## Requirements

### §A. Where, and what it is

1. **The outdoor worlds.** The wild edge is drawn in the hub (HubScene), Gentle Meadows, the
   Forlorn Fen, the Wayfarers' Road, the Ashmar Sands and the Greywold Barrens. Ain Veshan, the
   desert oasis town of a sibling FS, gets one when its world exists: its row is in R25, and its
   own FS wires it. An interior world (tomb levels, Varnhold floors, dev rooms; `isInteriorField`)
   and every Spire run are unchanged: their dark past the edge is their look. **[user]** "the
   surrounding of each zone"; **[charter default]** the outdoor worlds, because indoors the dark is
   the look.
2. **Client-only, wholly past the edge.** Every piece of the wild edge stands with its foot outside
   `[0, w] × [0, h]`. It has no entity, no collision, no keep-out, no wire field and no server
   change of any kind. The server's bounds are the only barrier, as they are for the tower's
   perimeter wall (`render/world/perimeter.ts`). **[charter default]** the bounds already stop
   players.
3. **Never interactive.** A wild piece is never picked by the pointer, never hovered, never a
   target, never a light source and never an occluder (R13 keeps it off players instead). A click
   past the edge does what it does today.
4. **The camera is unchanged.** Its bounds stay `projectedBounds(w, h, CAMERA_MARGIN)` (field 120,
   hub `HUB_CAMERA_MARGIN` 64). The area the wild edge fills is the four corner triangles between
   the iso diamond and that box, out to the margin. Together they are as large as the map, and the
   window's size (FS-ZAJMH) decides how much of them is on screen. **[charter default]** a finite,
   known area to fill.

### §B. The ground runs on

5. **The world's own ground past the edge.** In an outdoor world the ground layer paints the
   world's own ground (the same look, tint, lift and tile variation, continuing the tile hash) over
   the whole camera reach: its `margin` becomes the camera's margin, never less. The hub's
   `GROUND_MARGIN` (48) is under its camera margin today, so it is raised. Ground chunks already
   cover this box (`GroundLayer`, `ChunkGrid` over `projectedBounds`), so no texture memory is
   added. **[user]** "more natural"; **[charter default]** the ground continues in the world's own
   tile.
6. **Darkening with distance, at most 35%.** Ground and pieces past the edge are shaded by one
   function, `wildDusk(d)`. Here `d` is how far a point lies outside the map, the largest of its
   four outward distances, as the hub's `EDGE_DUSK` measures it today. The shade is 0 at the edge
   and eases (smoothstep) to `WILD_DUSK.most` at `WILD_DUSK.over`, then stays flat. Starting values:
   `most` 0.35, `over` 800 world px (20 tiles). Tunable in one place. **[user]** "you cant see
   until the black part off screen"; **[charter default]** at most ~35%, so the wild reads as
   country, not as dark.
7. **The tint and the outdoor fade are retired.** `FieldLook.beyond` is removed, along with its
   five outdoor starting values and their comments. The camera's background is `BARROW_HEX.pitch`
   in every world, and in an outdoor world it shows only where something failed to draw. Outdoor
   worlds stop passing `fadeEdge: true`. Interior worlds keep `fadeEdge` and their fade into pitch
   (`planEdgeFade` stays for them), so the indoor look is unchanged. **[charter default]**
8. **Roads run on.** A road or trail that reaches the edge of an outdoor world (a gate road from
   `gateRoads`, a golden road ending on the edge, the hub's trail and road) runs on past the edge
   in its own direction, in its own material. Over `ROAD_RUN_ON` (starting 320 world px, 8 tiles)
   it fades into the wild ground. The hub's `HUB_APRONS` stay, and now fade into the continued
   ground rather than into pitch. A roadless world (the Sands, FS-RSRDG §A R3) lays no road past
   its edge. **[user]** "the way out should read as going somewhere"; **[charter default]**
9. **Flat pieces lie in the ground.** A kit piece marked `flat` (tall grass tufts, pebbles, dune
   ripples, the Fen's black pools) is painted into the ground chunks under the same darkening, never
   stood as a sprite. A black pool is the Fen's own water (its `planFenGround` material) laid in a
   patch. **[write-a-spec]** flat things cost nothing per frame in the ground; only standing pieces
   are sprites.

### §C. The plan

10. **One shared planner.** `render/world/wildEdge.ts` is pure (no Phaser). It takes the world's
    size, the camera's reach, the world's **edge kit**, the gates on its edges, any keep-clear rects
    and the world seed. It returns the standing pieces (sheet, stand-in, variant index, world foot
    point, side, band, shade) and the flat pieces. Both scenes draw from it. No zone has its own
    copy. **[charter default]** one planner, kit tables per zone.
11. **Planned once, by hash.** Every pick (position jitter, sheet, variant, keep or thin) is hashed
    from a lattice cell and the world seed with `tileHash` (`ground.ts`), as `treeStands` and
    `fieldDressing` seed theirs. `Math.random` is never used. Two clients draw the same wilderness,
    and so does every visit. The plan is made when the world's first state arrives (the gates are
    in it; the hub's are its own data), drawn once, never re-planned as the camera moves, and torn
    down with the scene. **[charter default]**
12. **Bands.** The first band, the **thicket**, runs from the edge out to `THICKET_DEPTH` (starting
    160 world px, 4 tiles). It is planted densely enough that, along every edge outside a gate's
    opening (R14), no stretch longer than 1.5 tiles has no standing piece in it. Beyond the
    thicket the density falls (starting: linearly, from the thicket's to a floor of 0.04 standing
    pieces per square tile at 960 world px, 24 tiles) and holds at that floor out to the camera's
    reach. Feet stay inside the camera's reach box and outside the map. **[user]** "wilderness you
    cant walk to"; **[charter default]** a dense first band of ~4 tiles, then thinning to the
    camera's limit.
    *Tuned 2026-12-17 (I-J08ZC-4 round 2, 2b39d6d1):* the floor is reached at 720 world px
    (18 tiles), was 960 (24 tiles); its density stays 0.04 (`WILD_FLOOR = { density: 0.04, at: 720 }`).
    With the wild now running on to the camera's reach (R16's tune), the nearer floor keeps every
    camera position within `WILD_SHOWN_MAX` (R17).
13. **Nothing covers a player.** On the south and east sides, which stand in front of the map on
    screen, only pieces the kit marks `low` may stand within `FRONT_SETBACK` of the edge (starting
    160 world px). A `low` piece is drawn no taller than a player's knee (e.g. a bush, a rock, ash
    grass, reeds, scrub). A taller piece on those sides stands only where its drawn frame, placed at
    its foot, cannot overlap the drawn box of a player standing anywhere on that edge. North and
    west pieces stand behind the map and sort behind everything on it by their foot
    (`worldDepth`), so they may be any height. A property test proves the overlap rule for every
    world's plan, once with stand-in frame sizes and once with baked ones where they exist.
    **[charter default]** low or thin near the south and east edges; nothing ever covers a player.
14. **Gates keep an opening.** A gate whose position lies within `GATE_EDGE` (starting 120 world
    px, 3 tiles) of an edge opens a corridor in the wild edge. The corridor runs out from the gate,
    square to the edge, to the camera's reach, and is `max(gate range, 60) + 40` world px either
    side of the gate's centreline. No standing piece has its foot in it. Flat pieces may lie in it,
    though never on the road. The thicket's density holds right up to the corridor's sides, so the
    opening is lined, not ragged. Doors and stairs are not on edges and open nothing. Nor does the
    Sands' Ain Veshan cleft (~5300, 4100), which lies well inside the map. **[charter default]** the
    way out reads as going somewhere.
15. **Keep clear of what already stands there.** The planner takes keep-clear rects, and no
    standing piece's foot falls in one. The hub passes its own past-the-edge dressing: the
    `HUB_APRONS`, the Spire facade's footprint and drawn frame (`HUB_SPIRE_FACADE`; its top is still
    never seen, FS-0XMCP R16), the fences off the east road, the daylight pool on the road east, and
    a tree's radius round each `HUB_BEYOND_EDGE` spot. **[write-a-spec]** the hub already dresses
    past its edge (FS-0XMCP R18).
16. **A cap per world.** No world plans more than `WILD_CAP.standing` standing pieces (starting
    1 600) or `WILD_CAP.flat` flat pieces (starting 2 400). When a plan would exceed a cap, the
    farthest pieces are thinned first, never the thicket. The planner test logs every world's
    counts. **[charter default]**
    *Tuned 2026-12-17 (I-J08ZC-4 round 2, 2b39d6d1):* the starting caps cut the wild short of the
    camera's limit in the fields (a few hundred px past the edge), so they are raised to
    `WILD_CAP.standing` 5 000 (was 1 600) and `WILD_CAP.flat` 4 000 (was 2 400). The cap is a bound on
    cost, never on reach: every world's kit plans under it (the Sands, the most, about 3 400
    standing; the Fen about 2 500 flat), and what a frame draws stays held by the chunks (R17). A
    kit's runs (R22) are never thinned either, like the thicket: a ridge or a wall thinned by plan
    order would lose a rank on some sides only. A per-world test holds that the wild reaches the
    camera's limit.
17. **Culled with the ground's chunks.** Standing pieces join a `ChunkVisibility` over the world's
    ground `ChunkGrid` (`render/world/chunks.ts`, FS-KE075 §H.45), and the scene updates it as the
    camera moves, as a Spire floor does. A piece is shown only while its chunk is near the camera.
    Pieces are static: no tween, no per-frame work of their own. At the logical view, no camera
    position in any world shows more than `WILD_SHOWN_MAX` standing pieces (starting 400), and the
    planner test checks this by sweeping camera positions over the chunk grid. **[charter default]**
    no frame cost beyond today's dressing.
18. **Shaded and lit like the world.** A standing piece is tinted `wildDusk` at its foot, over any
    tint its kit gives it. It lies under the world's ambient and light map like every prop. The
    light map is camera-fixed and already covers the whole view.
19. **Outside, under the indoor blackout.** Wild pieces and the wild ground are outside, so while a
    player stands inside a building (the hub's buildings, a field's walk-in hut) they black out like
    every other outdoor prop: they join the scene's outdoor scenery (`outdoors`, FS-9PN7X).
    **[write-a-spec]**
20. **A missing sheet draws its stand-in, then nothing.** A piece whose sheet is not in the loaded
    art draws its kit's stand-in sheet. If neither is there, it is skipped and named once to the
    scene's skip report (as `dressTheGates` does), the ground or the pitch background shows, and
    nothing throws. **[charter default]** art never blocks.
21. **The minimap is unchanged.** It draws nothing of the wild edge. **[charter default]**

### §D. Edge kits, one per world

22. **What an edge kit is.** An edge kit is one world's table of pieces. For each it names the
    sheet, a stand-in sheet whenever the sheet is new, a weight, the bands it may stand in
    (`thicket`, `wild`, or both), whether it is `low` (R13) or `flat` (R9), an optional tint mixed
    from `BARROW_HEX` tokens (ADR-0117), and whether it clusters. A kit may also carry **runs**: a
    continuous feature along one side, laid at a fixed pitch beyond the thicket and broken only by a
    gate's corridor, such as the Barrens' mountain wall. **[write-a-spec]**
23. **One file per world, one registry.** Each kit lives in its own file,
    `render/world/edgeKits/<world>.ts`, so zones are built in parallel. The registry,
    `render/world/edgeKits/index.ts`, maps each world (`"hub"` or a `FieldId`) to its kit. A world
    with no entry gets the ground running on (§B) and nothing standing. A new outdoor world joins by
    adding a file and a registry entry. **[charter default]** one shared planner and per-zone kit
    tables.
24. **The world's own kit first.** A kit draws on sheets the world already loads: the resident
    `nature` and `forest` groups and the world's own scene groups (`SCENE_ART`). A new sheet joins
    only where nothing on hand reads as the zone's wilderness (§E). **[charter default]**
25. **The table.** Each row lists starting picks. A kit may add a sheet from the same groups if it
    reads as the same zone.

    | World | The owner's picture **[user]** | Starting pieces (existing sheets first; *new* in §E) |
    |---|---|---|
    | Hub | pine and oak woods, rocks | thicket and wild: `tree_pine`, `tree_oak`, `tree_oak_autumn` clustered as woods, `rock`; low: `bush`, `rock`; flat: `decal_grass_tuft`, `decal_pebbles` |
    | Gentle Meadows | copses, hedgerows, boulders, tall grass | copses: `tree_oak`, `tree_pine` clustered over `bush`; hedgerows: rows of `bush` and `fern` along the thicket, as `MEADOWS_LOOK.dressing.hedge` grows; boulders: `rock`; flat: `decal_grass_tuft` (tall grass) |
    | Forlorn Fen | dead trees, reeds, black pools | `tree_dead`, `tree_dead_snag`, `tree_drowned`; low: `reeds`, `stump`, `toadstools`; flat: black pools (R9) |
    | Wayfarers' Road | copses, hedgerows, low hills | copses and hedgerows as the Meadows'; low hills: *`wild_hill`* (stand-in: a cluster of `bush` and `rock`); low: `bush`, `rock`, `cairn` |
    | Ashmar Sands | high dunes, sandstone mesas, bones | high dunes: `desert_dune` in overlapping ranks as ridges; mesas: *`wild_mesa`* (stand-in `desert_outcrop`), wild band only; low: `desert_bones`, `desert_scrub`; flat: `desert_dune_ripple` |
    | Greywold Barrens | grey crags, dead pines, a mountain wall on the north edge (ADR-0116) | crags: *`wild_crag`* (stand-in `rock` under the Barrens' grey); dead pines: `tree_pine_gloom`, `tree_dead_snag`; low: `rock`, `grass_tuft_ash`; a run along the north edge: *`wild_mountain`* (stand-in: a close rank of `wild_crag`, then `rock`), unbroken but for a gate's corridor |
    | Ain Veshan | sandstone cliffs ringing the hollow, palms at their foot | *`wild_cliff`* (stand-in `desert_outcrop`) as a run on every side, `desert_palm` at their foot. Lands when that world exists; its own FS adds the kit file and registry entry, not this FS's issues |

    **[charter default]** per zone, as the charter lists.
26. **The climate holds.** The Barrens' pieces lean cold (frost-touched grey) and the Sands' hot
    (sun-bleached sandstone), per ADR-0116. A tint comes from `BARROW_HEX` tokens, never a raw hex.

### §E. New pieces, baked

27. **Five new sheets**, authored in code in the bake tool from `BARROW` tokens through
    `palette.js` (ADR-0020, ADR-0021), 2–3 variants each:
    - `wild_mesa`: a flat-topped sandstone mesa, layered, about 3–4 tiles across, in
      `models/desert.js`'s sandstone family (`sandstoneFace`).
    - `wild_cliff`: a sandstone cliff face that joins its neighbours side by side into a run, from
      the same family.
    - `wild_crag`: a grey stone crag, about 2–3 tiles across, frost-touched (ADR-0116).
    - `wild_mountain`: a mountain mass about 6–8 tiles across and tall, snow on its upper faces
      (ADR-0116), that joins its neighbours side by side into a wall.
    - `wild_hill`: a low grassy hill about 4–6 tiles across and under a tile high, grassed in the
      outdoor ground family so the world's tint reads on it.

    **[charter default]** new large pieces only where the kit has none.
28. **Their own groups.** New scene-scoped groups keep every existing atlas's bytes, and each world
    loads only what it draws: `wilds_sandstone` (`wild_mesa`, `wild_cliff`), `wilds_north`
    (`wild_crag`, `wild_mountain`), `wilds_hills` (`wild_hill`). Each group is named in `SCENE_ART`
    for the worlds that draw it: the Sands `wilds_sandstone`, the Barrens `wilds_north`, the Road
    `wilds_hills`. Ain Veshan's FS names its own. **[write-a-spec]**
29. **Baked once, accepted as baked.** Each sheet is in the manifest with its `authored:` source,
    and a contact sheet is made for the end-of-run review. There is no owner look gate. A bake
    issue blocks nothing, because every new sheet's kit entry draws its stand-in until it lands
    (R20). **[charter default]**

### §F. Records

30. **The design guideline is amended**, dated, citing FS-J08ZC, as earlier amendments are.
    "Outside the map is dark" now says that in an outdoor world the outside of the map is its wild
    edge, and only interior worlds and runs are dark there. "Field worlds may be daylit instead" no
    longer promises a flat tint per field: past a field's edge, its ground runs on under its own
    wilderness. **[charter default]**
31. **The hub's old trees darken on the same curve.** The hub's `HUB_BEYOND_EDGE` trees take
    `wildDusk` in place of `EDGE_DUSK` (0.75 over 330 px), so all of the hub's wilderness darkens
    alike. **[write-a-spec]** One darkening rule across a world. The old trees going near-black
    beside new ones at 35% would show as a seam.

### Supersession

The FSs below are shipped and frozen, and their bodies are not edited. From this FS on, in the
outdoor worlds:

| Shipped clause | Superseded by |
|---|---|
| FS-KSD6K R14 (a flat tint past the edge per field, `FieldLook.beyond`, the camera's background) | R6, R7 (pitch background, shown only on a draw failure), the wild edge |
| FS-KSD6K R15 (`landBeyond` replaced by the flat tint) | R5 (the ground runs on in its own tile) |
| FS-KSD6K R16 (the ground and the road fade into the tint at the edge) | R5–R8 (outdoor worlds; interior worlds keep the fade) |
| FS-KSD6K R18 (the tint values' screenshot gate) | lapses with the tints (R7) |
| FS-KSD6K R19 (the guideline's flat-tint wording) | R30 |
| FS-0XMCP R18 "thickening beyond the edge into the dark" (`EDGE_DUSK`) | R6, R31 (the woods continue as the hub's wild edge) |
| FS-T1V3G R23 "Past the map's edge, a flat bog-black edge tint" | R7, R25 (Fen row) |
| FS-W7RM2 R24 "a deeper green-grey beyond the edge" | R7, R25 (Road row) |
| FS-RSRDG R32 "beyond: a pale, sun-bleached sand haze past the map's edge" and its acceptance line's "sand-haze beyond" | R7, R25 (Sands row) |
| FS-94CK3 R50 "a cold grey past the map's edge" | R7, R25 (Barrens row) |

Everything else in those FSs stands, including FS-KSD6K R13 (no horizon). The capability line
"Field edges without a horizon → FS-KSD6K" stays true and is unchanged.

## User Stories

1. As a player in any outdoor world, I want the land to go on past the edge, so that the world feels like part of a country, not a board on a table.
2. As a player walking to the edge, I want to see woods, rocks or hills where I cannot go, so that the edge reads as wild ground rather than as the end of the game.
3. As a player at the edge, I want a dense band of scenery right at it, so that I understand without a message that I cannot walk on.
4. As a player, I want the wilderness to thin out further away, so that the view opens up instead of being a wall of sprites.
5. As a player, I want the ground past the edge darker but still clearly ground, so that my eye stays on the map without the edge turning to black.
6. As a player, I want to see black only off screen, never as a sheet of colour, so that nothing looks unfinished.
7. As a player in the town, I want pine and oak woods and rocks round it, so that the town sits in a clearing in a forest.
8. As a player in the Meadows, I want copses, hedgerows, boulders and tall grass past the edge, so that the meadow rolls on into farmland and wood.
9. As a player in the Fen, I want dead trees, reeds and black pools past the edge, so that the bog goes on drowning beyond where I can walk.
10. As a player on the Wayfarers' Road, I want copses, hedgerows and low hills past the edge, so that the road crosses open country.
11. As a player in the Ashmar Sands, I want high dunes, sandstone mesas and bones past the edge, so that the desert feels endless and hot.
12. As a player in the Greywold Barrens, I want grey crags, dead pines and a mountain wall to the north, so that the cold north feels shut in by mountains.
13. As a player, I want each zone's wilderness made from that zone's own trees, rocks and sand, so that the edge matches the place.
14. As a player standing on the south or east edge, I want nothing past the edge drawn over me, so that I can always see my character and fight there.
15. As a player at a gate on the edge, I want an opening in the scenery with my road running on into it, so that the way out reads as leading somewhere.
16. As a player in the Sands, I want the openings at its gates even with no road, so that I still see where I can leave.
17. As a player in the town, I want the existing trail, road, fences and the Spire's facade left as they are, so that the town's gates still look the way I learned them.
18. As a player, I want the scenery past the edge never to light up, highlight or react to my pointer, so that I never think I can use it.
19. As a player inside a building or hut, I want the wilderness to go dark with the rest of the outside, so that indoors still reads as indoors.
20. As a player in my party, I want to see the same wilderness as everyone else, so that "meet by the big mesa" means one place.
21. As a returning player, I want the same wilderness every visit, so that the edge is a landmark, not noise.
22. As a player on a modest machine, I want the wilderness to cost no more frame time than today's dressing, so that the game stays smooth at the edge.
23. As a player in a tomb, a Varnhold floor or the Spire, I want the dark past the edge kept, so that being underground or inside still feels close.
24. As a player looking at the minimap, I want it unchanged, so that it shows only ground I can walk.
25. As a player whose art is still loading or missing a sheet, I want a stand-in or plain ground rather than an error, so that the world still draws.
26. As a player who resizes or fullscreens the window, I want the wilderness to fill whatever the camera shows, so that no gap appears at a larger view.
27. As the owner, I want new large pieces (mesas, crags, mountains, cliffs, hills) baked in code like the rest of the art, so that the look stays one hand-built style.
28. As the owner, I want the town of Ain Veshan to get cliffs and palms past its edge through the same planner, so that a new world joins by adding one kit.
29. As a developer, I want one shared planner and one kit file per world, so that zones can be built in parallel and a new world needs no new mechanism.
30. As a developer, I want the plan pure and hashed, so that tests prove determinism, density, openings, occlusion and cost without Phaser.

## Acceptance Criteria

- [ ] In every outdoor world the ground paints the whole camera reach in the world's own look. Ground and pieces darken by `wildDusk`: 0 at the edge, at most `WILD_DUSK.most` (0.35), reached at `WILD_DUSK.over`.
- [ ] `FieldLook.beyond` no longer exists. The camera background is `BARROW_HEX.pitch` in every world. Outdoor worlds do not pass `fadeEdge`. Interior worlds still fade into pitch exactly as before (their existing tests pass unchanged).
- [ ] A road or trail reaching an outdoor world's edge runs on past it and fades into the wild ground over `ROAD_RUN_ON`. The Sands lays none.
- [ ] `planWildEdge` (or the planner's equivalent) is pure, uses only `tileHash` and the world seed, and returns the same plan for the same inputs: a test builds each world's plan twice and compares.
- [ ] Every planned foot lies outside `[0, w] × [0, h]` and inside the camera's reach box.
- [ ] Along every edge outside the gate corridors, no 1.5-tile stretch has no standing thicket piece (test per world, with its kit).
- [ ] Density past the thicket falls to its floor, and no world exceeds `WILD_CAP` (test per world logs counts). Thinning takes the farthest pieces first and never the thicket. *Tuned 2026-12-17 (R16's tune):* nor a kit's runs, and every outdoor world's wild reaches the camera's limit (test per world).
- [ ] Occlusion property: on the south and east sides, every piece within `FRONT_SETBACK` is `low`, and no piece's drawn frame overlaps the drawn box of a player anywhere on those edges. The test runs with stand-in frame sizes and with baked frame sizes for every world.
- [ ] Every gate within `GATE_EDGE` of an edge has a corridor with no standing foot in it, out to the camera's reach. A door or a gate inside the map opens none.
- [ ] The hub's plan keeps every standing foot out of `HUB_APRONS`, the Spire facade's footprint and frame, the east road's fences, the daylight pool and the `HUB_BEYOND_EDGE` spots' radii. The facade's top is still never on screen.
- [ ] Standing pieces are in a `ChunkVisibility` that both scenes update with the camera. A sweep over camera positions at the logical view shows no more than `WILD_SHOWN_MAX` at once in any world.
- [ ] Wild pieces are never picked, hovered, lit or registered as occluders. They join the scene's outdoor scenery and black out while the player is inside a building.
- [ ] With a piece's sheet missing, its stand-in draws. With both missing, it is skipped and named once in the skip report, and nothing throws.
- [ ] The minimap's output for every world is unchanged.
- [ ] Each world's kit is in its own `edgeKits/<world>.ts`, registered in `edgeKits/index.ts`. Its sheets are in its loaded groups or are stand-ins for new sheets. It matches its R25 row.
- [ ] The Barrens' north edge carries the mountain-wall run, unbroken but for gate corridors, drawn with stand-ins until `wild_mountain` is baked.
- [ ] `wild_mesa`, `wild_cliff`, `wild_crag`, `wild_mountain` and `wild_hill` are in the manifest under their groups (R28) with `authored:` sources. No existing sheet changes apart from atlas packing. A contact sheet exists.
- [ ] The hub's `HUB_BEYOND_EDGE` trees darken by `wildDusk`. `EDGE_DUSK` is gone.
- [ ] The design guideline carries the dated amendment citing FS-J08ZC (R30).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures. No file outside `game-client/` changes.
- [ ] **Owner check (non-blocking, deferred to the end-of-run review):** each outdoor world seen at its four corners and at one edge gate on the owner's local stack. The wild edge reads as the zone's own wilderness, the thicket reads as impassable, no seam shows at the edge, and nothing covers the player at the south and east edges. Values are tuned through this check, never blocked on it.

## Edge States

- **Art not loaded / sheet not baked:** the stand-in draws. With no stand-in, the ground or the pitch background shows there (R20).
- **Ground art missing:** a field draws its placeholder floor as today, the camera's pitch shows past the edge, and standing pieces still draw if their art is there.
- **Very large window or fullscreen:** the plan covers the whole camera reach box, so every visible off-map point has ground and the thinned wild band. Nothing is planned past the reach box, which the camera cannot show.
- **A gate at a corner:** the corridor runs square to the nearer edge. If the gate is within `GATE_EDGE` of two edges, it gets a corridor on each.
- **Two gates close together:** their corridors overlap, and the overlap is simply open.
- **A world with no edge kit** (a new outdoor world before its kit lands): the ground runs on and darkens, and nothing stands. It is legal and tested.
- **An interior world, a run or the dev rooms:** no plan is made. Behaviour is identical to today.
- **Arriving through a gate:** the plan is made with the first state, so the arrival fade-in (FS-PQ2TW) opens on the wild edge already drawn. It never pops in after the fade.
- **Re-entering a world:** the same plan, since it is hashed from the world seed and the world's data.
- **Hub interiors:** inside a town building, the wild edge blacks out with the rest of outside (R19). Leaving restores it.
- **Monsters at the edge:** the server keeps them on the map like players. R13's player rule covers any body, since a monster's box is no taller than its sheet and a tall-monster overlap would be a tuning note for the owner check, not a blocker.
- **Pointer over the wild edge:** the same as over empty ground past the edge today. No cursor change, no hover, no target.

## Out of Scope

- Indoor worlds (tomb levels, Varnhold floors, Spire runs, dev rooms). **[charter]**
- Any server, wire, proto, keep-out or collision change. The wild edge is never walkable. **[charter]**
- Camera bounds or margins. **[charter]**
- The minimap. **[charter]**
- Animation in the wild edge (swaying trees, drifting dune sand, birds). It is static.
- Lights past the edge (campfires, windows): nothing amber stands there, since amber means interactable.
- Ain Veshan's kit file and registry entry: the sibling FS wires them. This FS gives its row (R25) and bakes `wild_cliff` (R27).
- Sound past the edge (wind, birds).
- A painted sky, horizon or backdrop of any kind (ADR-0131).
- Any `/code-review` gate on this FS's issues (presentation-only, the owner's standing rule).
