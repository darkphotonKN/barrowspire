# FS-94CK3: The Greywold Barrens and Castle Varnhold

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (the Greywold Barrens and Castle Varnhold); `game-client/SPECIFICATION.md` "### Field worlds" (the Greywold Barrens and Castle Varnhold look and creatures) → this FS · Builds on: [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (gates, interior worlds, door gates, stairs, respawn at the way in, sleep, nearness culling), [FS-THHST](THHST-placed-enemy-behaviours.md) (patrol routes, field bosses), [FS-6J5F3](6J5F3-field-lore-and-residents.md) (lore objects, residents), [FS-W7RM2](W7RM2-the-wayfarers-road.md) (the Road's north gate), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) (the field world kind; §Change: A sprawling Meadows §I R65 shared stamps, §J R73–R74 keep-out dressing kinds), [FS-8RBQY](8RBQY-tower-interior-run-look.md) (tower kit, stairs), [FS-9PN7X](9PN7X-building-exteriors-and-indoor-blackout.md) (closed exteriors, occlusion), [FS-C8VM7](C8VM7-tiered-enemy-roster-and-floor-pools.md) §H (baked re-tints) · Related ADRs: ADR-0030, ADR-0113, ADR-0114, ADR-0115, ADR-0116 (north is cold), ADR-0117 (hand-laid from stamps), ADR-0020, ADR-0021 (art baked in code)

> Promoted `--from-thread` on 2026-12-05 from the charter run `areas-development`. The owner
> approved the charter whole; nothing was asked of anyone. Provenance markers: **[user]** the
> owner's call; **[agent, accepted]** proposed and accepted at scoping; **(charter default)** decided
> under the charter; **(promotion default)** what the notes left open, settled here as the smaller
> v1 with its reason. Every name (Greywold Barrens, Castle Varnhold, Sir Corvane the Oathbound, the
> Gatewarden), every number and every line of copy is a starting value: tune freely. Art is built
> in code in the bake tool, never sourced; it never blocks the chain (contact sheets go to the owner
> after). Code citations are against `d9ffb76c`.
>
> Corrected at slicing (2026-12-05), numbers only: the Barrens' south arrival and F1's entry
> arrival moved 20 px inward and the south-west stair's arrival 20 px south so every arrival clears
> R6's 180 px; F2's north gallery runs to x 2 000 and its NE stair hall starts there (the old plan
> overlapped the armoury, failing R12); the corridor bound is 400 px, not 320, so the plans' 400 px
> galleries and corridors are corridors as laid.
>
> **Amended 2026-12-06 [coordinator rulings and charter cleanup]:** F1's chapel is a hall and F2's
> and F3's off-grid lines are tuned onto R10's 40 px grid; the charge never crosses a wall; the
> undead knight's group is `undead_knight`; R18's castle-door clearance is R14's 400 px; R40's
> charge and two edge states are restated; the floor names, place-card lines and three lore looks
> are recorded as built; two cites of FS-JMQ16's struck per-wall rule are corrected. See
> "Amendment 2026-12-06" at the end of Requirements.

## Summary

North of the Wayfarers' Road lies the Greywold Barrens: a bleak, cold, ash-grey country of a
forgotten kingdom, with patches of grass that still mean to live and broken roads that all lead to
Castle Varnhold in the middle. The castle is the centrepiece: a big walk-around exterior, and
behind its gatehouse door four fixed, hand-laid floors of halls, galleries and long corridors joined
by grand stone stairs, held by the kingdom's undead knights at their posts and on short patrols. At
the top, on the keep's throne dais, waits the knight-lord Sir Corvane the Oathbound, who bound his
knights to hold the castle until he released them and never did. Fallen soldiers roam the ash
outside, lore objects tell the kingdom's end, and a ghost at the gate tells the rest.

## Bounds

- **game-service + game-client only, all agent lane [user].** No HTTP endpoint, no RPC, no DB
  migration. One wire value is added: the monster ability kind `charge` (§H). Everything else rides
  FS-JMQ16's, FS-THHST's and FS-6J5F3's wire.
- **This FS is content and zone-specific behaviour.** The mechanisms it stands on are theirs:
  gates, door gates, stairs, interior worlds, the journey, respawn at the way in, sleeping fields and
  nearness culling (FS-JMQ16); patrol routes and field bosses (FS-THHST); lore objects and residents
  (FS-6J5F3). Where this FS needs one of them, it names it and does not rebuild it.
- **Never touched:** `internal/matchmaker`, `internal/match_queue`, `.claude/skills`, generated
  code by hand.

## Decision log

| # | Decision | Provenance |
|---|---|---|
| D1 | North, bleak and barren "but with some hope": grass patches, roads converging on a central castle; a forgotten kingdom's lore; the castle is big and the centrepiece | [user] |
| D2 | Outdoors ~5 600 × 4 800 px, hand-laid from stamps; levels 12–16, drop 0.65, respawn 90 s; cold grey ambient with wind | (charter default) |
| D3 | Outdoor enemies are fallen soldiers: re-tinted revenants and ghouls as new archetype ids with their own sheets, plus a few lone knights on the roads | [user picked], (charter default) |
| D4 | "Revenant" names no model in the code; the revenant re-tint is the Forest's zombie model (`forlorn.js`), the closest walking corpse. Both fallen soldiers are tone-only re-tints, no new geometry | (promotion default: re-tint means same model) |
| D5 | Castle exterior: full walk-around, Spire aesthetic but larger, upper castle cut off by the frame, solid (no courtyard), gatehouse door is the door gate into floor 1 | [user] |
| D6 | Castle interior: 4 fixed floors of interior worlds, larger castle rooms, corridors to big rooms, grand stairs up and down, exterior black inside, Spire wall/floor kit with castle dressing | [user] |
| D7 | Floor themes F1 great hall/barracks/chapel, F2 galleries/library/armoury, F3 royal quarters/long corridors, F4 keep/throne room; ~2 400 × 1 800 each; levels 15–16, 16–17, 17–18, 18–19, boss 20; interior respawn 240 s, drop 0.75 | [user: 4 floors], (charter default) |
| D8 | A floor is a full tiling of rectangular cells (room, hall, corridor, stair hall, sealed); walls are derived from the cells' shared edges and door gaps, so 4 floors are composition, not 4 builds | (promotion default: ADR-0117 stamps, smallest kit that cannot leave walkable void) |
| D9 | Stairs between adjacent floors stand at the same map position on both floors, against a north wall; one up and one down per floor, at opposite corners | (promotion default: readable, and a floor is crossed) |
| D10 | Undead knights: new baked creature on the shared humanoid rig, sword and shield, rusted plate, tattered tabard; an elite sheet; 8–12 per floor, mostly posts, a few patrols | [user], (charter default) |
| D11 | Inside the castle only knights stand; the fallen soldiers stay outside | (promotion default: "we don't want to be swarmed") |
| D12 | Sir Corvane the Oathbound on F4's dais with 3 knight guards; signature move a telegraphed charge ending in a wide cleave; art is the knight scaled to boss tier with a crown-helm and cape; respawn 15 min | [user: yes], (charter default; 3 guards a promotion default inside "2–4") |
| D13 | The charge is a new ability shape: the pounce's ground travel (`AbilityLeap`) ending in the cleave's cone (`AbilityCone`) facing the charge | (promotion default: two shipped shapes combined, one new wire kind) |
| D14 | Guards are ordinary posted knights, not a camp with the boss | (promotion default: the boss keeps FS-THHST's own leash and reset) |
| D15 | Chests: 3 outdoors (restock 300 s, the Forest's), 2/2/3/1 by floor (restock 600 s) | (promotion default) |
| D16 | Wind is visual only (a faster grey drift over the ground); no wind sound | (promotion default: audio is out of the charter's bounds) |
| D17 | The Gatewarden's shade: the town's human figure in a gatewarden's mail and tabard, baked in ghost-pale tones and drawn translucent; never targetable | (charter default resident), (promotion default look) |
| D18 | The client's copies of the layouts (roads, castle footprint, furnishings, lore props) are held to Go-written golden JSON, as the hub's town is (`hubTown.golden.json`) | (promotion default: a server change fails one side until both agree) |
| D19 | Field ids `greywold_barrens`, `varnhold_hall`, `varnhold_galleries`, `varnhold_quarters`, `varnhold_keep`; display names live client-side | (charter default: ids easy to rename) |

## Requirements

### §A The zone and its worlds

1. Five new field worlds are built on every pod at boot (FS-JMQ16): the outdoor
   `greywold_barrens` and four interior worlds, one per castle floor: `varnhold_hall` (F1),
   `varnhold_galleries` (F2), `varnhold_quarters` (F3), `varnhold_keep` (F4). Each is a
   `FieldPlace` in its own file under `internal/game/` (`barrens_map.go`, `varnhold_floors.go`),
   listed in the pod's field places.
2. The Barrens is reached only from the Wayfarers' Road [user], and names no hub gate (FS-JMQ16
   D20). Its south gate's destination is `wayfarers_road`; the Road's north gate (FS-W7RM2 §B R5)
   has destination `greywold_barrens`. Each side holds its own gate and arrival point (FS-JMQ16
   D18), and because FS-JMQ16 §A R4's boot check refuses a field→field gate with no gate back, the
   pair lands **in one change** (FS-W7RM2 §B R6), the Road's north-gate entry added to the Road's own
   map file and the two arrival points agreed as constants on each side. Until the Road's place
   exists the Barrens registers with only its castle door.
3. The castle's gatehouse door is a door gate (FS-JMQ16) from the Barrens to F1's entry arrival;
   F1's entry door leads back to the Barrens' arrival outside the gatehouse.
4. Floors are joined by stairs (FS-JMQ16): each floor but F4 has one stair up, each floor but F1
   one stair down. Taking a floor's stair up lands on the next floor's down-stair arrival, and the
   reverse (§F R27).
5. Moving between any of these worlds is FS-JMQ16's crossing (`leave_field { to }`, §B) on the
   same journey: no settlement, no items-service read. A fallen player rises at the arrival of the gate, door or
   stair they last entered this world by (FS-JMQ16 respawn at the way in): dying on F3 rises at F3's
   down-stair arrival if they came up, and at its up-stair arrival if they came down.
6. Every arrival point stands outside its own gate's range (`GateRange`, 80 px) by at least 100 px
   (FS-JMQ16 §A R4 asks only "outside"; the margin is this zone's), so arriving never re-triggers a
   gate; a test asserts it for every gate in the five worlds. No world has two gates to one
   destination (R4), which is why each stair hall holds one stair.
7. Climate is the north's (ADR-0116): look and lore only. No cold damage, no stat or movement change.

### §B Stamps and the wall budget

8. **The stamp** is FS-X2F2H §I R65's shared stamp data (`internal/game/field_stamps.go`, landed by
   I-X2F2H-12): a named piece given relative to its own origin, offset when placed. This FS adds its
   own stamps to that shared file (or beside it, zone-named) and owns only its placements, in its
   own map files. A stamp here may also yield furnishing slots (non-colliding dressing, §K) and, for
   a stair hall, a gate slot.
9. **Outdoor stamps** (Barrens), each keep-out naming its dressing kind where it has one
   (FS-X2F2H §J R73): `ruin` (a crumbled wall L or U of 2–4 rects with gaps, kind `ruin`),
   `watchtower` (one 120 × 120 rect, kind `watchtower`, with its lore object beside it), `statue`
   (one 60 × 60 rect, kind `statue`, with a lore object at its foot), `cairn` (one 80 × 80 rect,
   kind `cairn`, with a lore object), `dead_grove` and `rock` (no kind: the size rule, dressed with
   the Barrens' dead trees and rocks), and `castle` (§E). Lore objects collide with nothing
   (FS-6J5F3 §A R2); the keep-out beside one is the stamp's.
10. **The castle floor kit** (D8). A floor is a full tiling of its bounds by axis-aligned **cells**
    on the 40 px grid, each of one kind:
    - `room`: a chamber; may carry furnishing slots, posts, a chest point, lore entries.
    - `hall`: a large room that also carries pillar rects (40 × 40) and large-furniture rects.
    - `corridor`: a long, narrow cell (one side ≤ 400 px), may carry a patrol route.
    - `stair_hall`: carries one stair gate slot against its north wall and its arrival point 200 px
      south of the gate; no spawn entry within 400 px of the arrival.
    - `sealed`: a cell with no door, never reached; it costs only the walls it shares.
    Doors are 120 px gaps on a shared edge, named by the two cells and the gap's centre.
11. **Walls are derived, never laid by hand.** A pure function turns a floor plan (cells, doors) into
    keep-out rects: every shared cell edge becomes a 20 px-thick wall straddling the edge, minus its
    door gaps, each shared edge emitted once; collinear touching segments are merged. Edges on the
    map's bounds emit no wall: the bounds hold the player in, and the client rings them with the
    tower's perimeter wall (§J R58). Pillar and furniture rects are added as they are. Every rect
    names its dressing kind (FS-X2F2H §J R73): `wall` for a derived wall, `pillar`, and the
    furniture's own (`long_table`, `high_table`, `altar_dais`, `bookcase`, `reading_table`,
    `throne`), so the client draws each floor from the wire alone.
12. **No walkable void.** Every point of a floor lies in exactly one cell (a test asserts the cells
    tile the bounds with no gap and no overlap), and a flood fill from each arrival point reaches
    every non-sealed cell and no sealed one.
13. **Wall budget, asserted per world** [charter default, counted per world]: the Barrens at most
    160 keep-out rects; each castle floor at most 120. Tests fail above the budget and log the count.
14. **Clearances.** Every spawn post stands on open ground at least `PlayerRadius` + 20 px from any
    rect; every patrol route's segments stay clear of every rect by the same margin and cross walls
    only through door gaps; no spawn entry within 400 px of an arrival point; no chest, lore object
    or furnishing slot inside a door gap or on a patrol route. None of these worlds has a hub gate,
    so each names a **reachability origin** for FS-6J5F3 §D's flood tests (FS-W7RM2 §C R12): the
    Barrens' south arrival, F1's entry arrival, and each upper floor's down-stair arrival.

### §C The Greywold Barrens (outdoors)

15. **Size and frame.** 5 600 × 4 800 px. The south gate (to the Road) stands at (2 800, 4 760),
    its arrival at (2 800, 4 580). The castle (§E) stands in the middle; its door gate at
    (2 800, 2 700), its arrival outside at (2 800, 2 880).
16. **Roads** converge on the castle (D1): the south road from the south arrival up to the gatehouse;
    the west road from the west ruins (around (700, 2 000)) to the castle's west side; the east road
    from the east ruins (around (4 900, 2 200)) to its east side; a clear ring at least 240 px wide
    runs all the way round the castle footprint (§E R22). No keep-out stands within 100 px of a
    road's centreline or inside the ring. The roads are drawn ground, not walls: the server holds
    their polylines only as clearance data, exported to the golden (§K), as the Road's are
    (FS-W7RM2 §C R14).
17. **Places on the map.** West ruins: a ruined hamlet of 3–4 `ruin` stamps. East ruins: a ruined
    chapel (2–3 `ruin` stamps round a fallen bell). North of the castle, the old battlefield:
    toppled statues, a helm cairn, old banners, bone piles. Three ruined watchtowers at about
    (1 200, 3 800), (4 400, 3 600) and (1 000, 800). Dead groves and rocks scattered so the open
    ground reads bleak, never mazy. A grass-and-wildflower patch south-east of the castle carries the
    zone's one hopeful lore line (§I).
18. **Population.** About 22 standard spawn points rolled from the creature table: the Fallen
    Soldier (weight 0.6) and the Fallen Ghoul (0.4) (§D); 2 elite spawn points (always elite), one
    in each ruin; 3 lone undead knights (§G) walking the roads, each an FS-THHST patrol of 2 points
    about 300 px apart along its road naming its own creature table (the knight alone, FS-THHST §A
    R3): one on the south road's middle stretch, one on each of the east and west roads. Spacing at
    least 260 px; none within 500 px of
    the south arrival or ~~300~~ 400 px of the castle-door arrival (corrected 2026-12-06 to R14's
    rule, which the acceptance criteria and the build hold); none within the resident's talk-range
    clearance (FS-6J5F3, FS-MRZH7's rule).
19. **Numbers** (D2): levels 12–16, `FieldStatFactor` (0.75), drop factor 0.65, respawn 90 s,
    standard points elite at the Spire's floor-1 chance (`FieldEliteRolled`), elite prefixes
    `VarnholdElitePrefixes` ("Oathbroken", "Rusted", "Forsworn"), used by every world in this FS.
    Named constants beside the Forest's in `monster_tuning.go`.
20. **Chests** (D15): 3, one each in the west ruins, the east ruins and the battlefield; restock
    300 s (`ForestChestRestockDelay`'s value under its own name).

### §D The fallen soldiers

21. Two new archetypes, field-only (never rolled in the Spire), each its own sheet in
    `monster_tuning.go`, drop row via `FieldDropsAs` → the ghoul, kill experience by the roster's HP
    rule against the family it re-tints:

    | archetype | name | model | HP | dmg | interval | wind-up | range | speed (× PaceScale) | def | MR | aggro | leash | XP base |
    |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
    | `fallen_soldier` | Fallen Soldier | zombie re-tint | 80 | 10 | 1.4 | 0.5 | 48 | 105 | 7 | 1 | 230 | 480 | 17 |
    | `fallen_ghoul` | Fallen Ghoul | ghoul re-tint | 48 | 7 | 1.0 | 0.35 | 45 | 150 | 3 | 0 | 260 | 520 | 12 |

    Rusted armour and ash skin are read through tone alone (D4): the soldier's shroud gone rust
    brown over ash-grey rot, the ghoul's bone ash-grey with rust-black rags. The recipes are BARROW
    tokens in a table beside `VARIANT_TONES` (its own export, outside the roster's deepening rule),
    each baked to its own sheet `creature_fallen_soldier_base`, `creature_fallen_ghoul_base`, in an
    on-demand group of its own (`barrens`) so no shipped atlas reflows.

### §E Castle Varnhold's exterior

22. **The footprint** is the `castle` stamp: a solid keep-out, no courtyard [user]: the curtain
    rect (2 100, 1 500)–(3 500, 2 500); four corner tower rects 240 × 240 centred on its corners;
    the gatehouse rect (2 640, 2 500)–(2 960, 2 660) standing proud of the south curtain. Six rects,
    each naming its dressing kind: `castle_curtain`, `castle_tower`, `castle_gatehouse`. Players walk
    all the way round it in the clear ring (R16). ~~The curtain rect is larger than the nearness radius;
    FS-JMQ16 §G R28 sends a wall when any part of it is near.~~ (Struck 2026-12-06: FS-JMQ16 R28 is
    struck; a field's walls are never cut by nearness and arrive whole in its `world_entered`,
    FS-JMQ16 D26, R30d.)
23. **The door gate** stands at the gatehouse's foot (R15); it is the only way in.
24. **The look** (D5) is built from modular pieces placed on the footprint by the client, in the
    Spire's masonry and stone (the tower kit's stone, `spire_facade`'s doorway idiom) at castle
    scale: curtain wall segments along x and along y (160 px long, crenellated, two variants each),
    a round corner tower, the gatehouse (twin drum towers round a dark arch, portcullis raised, a
    lantern each side of the arch: the only amber), the keep's lower mass and inner roofs filling the
    footprint behind the curtain so no ground shows inside it. Only what the camera frames is
    modelled: no piece is drawn taller than the logical view's height above its base, so the upper
    castle is cut off by the frame [user], never a squat model.
25. **Behind the castle.** When the player stands where the castle hides them (north or west of
    it), the hiding pieces fade by FS-9PN7X's occlusion rule; nothing about the footprint changes.
26. The client places the pieces from the wire's rects by kind (no mirrored table): a curtain rect
    is lined with curtain segments on its four sides, a tower rect takes a tower, the gatehouse rect
    the gatehouse; a test holds that a piece stands on every castle rect's perimeter and none off it.

### §F The castle floors

27. **Shared frame.** Each floor is 2 400 × 1 800 px. Stair gates and arrivals (D9):
    - the north-east stair, gate (2 200, 100), arrival (2 200, 300): F1 up, F2 down, F3 up, F4 down;
    - the south-west stair, gate (200, 1 320), arrival (200, 1 520): F2 up, F3 down.
    F1's entry door gate (1 200, 1 760), arrival (1 200, 1 580). Each floor's way up stands at the
    corner opposite its way in, so every floor is crossed.
28. **F1, the Great Hall** (`varnhold_hall`, levels 15–16). Cells:
    kitchens room (0, 0)–(1 800, 520); NE stair hall (1 800, 0)–(2 400, 520); north corridor
    (0, 520)–(2 400, 760); barracks A room (0, 760)–(600, 1 280); barracks B room
    (0, 1 280)–(600, 1 800); great hall (600, 760)–(1 800, 1 480) with two rows of four pillars
    (x 800, 1 000, 1 400, 1 600 at y 920 and 1 320), a high table rect (1 000, 820)–(1 400, 880)
    and two long tables (840, 1 100)–(1 080, 1 160), (1 320, 1 100)–(1 560, 1 160); chapel ~~room~~
    hall (ruling 2026-12-06: only a hall holds furniture, R10) (1 800, 760)–(2 400, 1 400) with an
    altar dais rect (2 280, 1 000)–(2 340, 1 160); vestry room
    (1 800, 1 400)–(2 400, 1 800); guardroom (600, 1 480)–(1 000, 1 800); entry landing room
    (1 000, 1 480)–(1 400, 1 800) holding the entry door; store, sealed (1 400, 1 480)–(1 800, 1 800).
    Doors: landing–hall (1 200, 1 480); landing–guardroom (1 000, 1 640); hall–barracks A
    (600, 1 000); barracks A–B (300, 1 280); hall–chapel (1 800, 1 000); chapel–vestry (2 100, 1 400);
    hall–north corridor (1 200, 760); corridor–barracks A (300, 760); corridor–chapel (2 100, 760);
    corridor–kitchens (900, 520); corridor–stair hall (2 100, 520).
    Knights (10): high table ×2, barracks A ×2, barracks B ×1 elite, chapel ×1 + 1 elite, kitchens ×2,
    a patrol on the north corridor between (300, 640) and (1 700, 640). No post in a stair hall: every
    point of one lies within 400 px of its arrival (R14).
    Chests: vestry, guardroom.
29. **F2, the Galleries** (`varnhold_galleries`, levels 16–17). Cells: north gallery corridor
    (0, 0)–(2 000, 320); NE stair hall (2 000, 0)–(2 400, 520); armoury room (1 500, 320)–(2 000, 1 100);
    library hall (400, 320)–(1 500, 1 480) with four bookcase rects 200 × 40 and two reading-table
    rects; west gallery corridor (0, 320)–(400, 1 280); SW stair hall (0, 1 280)–(400, 1 800);
    strongroom room (1 500, 1 100)–(2 000, 1 480); east gallery corridor (2 000, 520)–(2 400, 1 800);
    south gallery corridor (400, 1 480)–(2 000, 1 800).
    Doors: stair hall–north gallery (2 000, 160); stair hall–east gallery (2 200, 520); north
    gallery–library (950, 320); north gallery–west gallery (200, 320); library–west gallery
    (400, 900); library–south gallery (950, 1 480); armoury–east gallery (2 000, 700);
    strongroom–south gallery (1 750, 1 480); east gallery–south gallery (2 000, 1 640); south
    gallery–SW stair hall (400, 1 640). (No door in a stair hall's north wall: the stair stands there.)
    Knights (10): patrols on the north gallery ((200, 160)–(1 600, 160)) and the east gallery
    ((2 200, 760)–(2 200, 1 600)); library ×3 (one elite); armoury ×2 (one elite); strongroom ×1;
    south gallery ×2 (at about x 900 and 1 400). Chests: armoury, strongroom.
    *Tuned 2026-12-06 (ruling, R33):* the armoury/strongroom line at x 1 500 is off R10's 40 px grid
    and is laid at x 1 520 (library (400, 320)–(1 520, 1 480)); the armoury/strongroom line at
    y 1 100 is laid at y 1 080 (armoury (1 520, 320)–(2 000, 1 080), strongroom
    (1 520, 1 080)–(2 000, 1 480)).
30. **F3, the Royal Quarters** (`varnhold_quarters`, levels 17–18). Cells: north corridor
    (0, 0)–(2 000, 240); NE stair hall (2 000, 0)–(2 400, 520); west corridor (0, 240)–(400, 1 280);
    royal bedchamber room (400, 240)–(1 400, 760); solar room (1 400, 240)–(2 000, 760); closet,
    sealed (2 000, 520)–(2 400, 760); central corridor (400, 760)–(2 400, 1 000); wardrobe room
    (400, 1 000)–(1 100, 1 560); study room (1 100, 1 000)–(1 800, 1 560); nursery room
    (1 800, 1 000)–(2 400, 1 560); SW stair hall (0, 1 280)–(400, 1 800); south corridor
    (400, 1 560)–(2 400, 1 800).
    Doors: SW stair hall–south corridor (400, 1 680); west corridor–north corridor (200, 240); west corridor–central corridor (400, 880); north
    corridor–NE stair hall (2 000, 120); north corridor–bedchamber (900, 240); north corridor–solar
    (1 700, 240); central–bedchamber (700, 760); central–solar (1 700, 760); central–wardrobe
    (750, 1 000); central–study (1 450, 1 000); central–nursery (2 100, 1 000); south
    corridor–study (1 450, 1 560).
    Knights (10): patrols on the north corridor ((300, 120)–(1 800, 120)) and the central corridor
    ((600, 880)–(1 500, 880)–(2 200, 880)); bedchamber ×2 (one elite); solar ×1; study ×2 (one elite);
    wardrobe ×1; nursery ×2. Chests: bedchamber, wardrobe, study.
    *Tuned 2026-12-06 (ruling, R33):* the wardrobe/study line at x 1 100 is off R10's 40 px grid
    and is laid at x 1 120 (wardrobe (400, 1 000)–(1 120, 1 560), study (1 120, 1 000)–(1 800, 1 560)).
31. **F4, the Keep** (`varnhold_keep`, levels 18–19). Cells: north corridor (0, 0)–(2 000, 400);
    NE stair hall (2 000, 0)–(2 400, 520); east guardroom (2 000, 520)–(2 400, 1 800); west corridor
    (0, 400)–(400, 1 800); throne room hall (400, 400)–(2 000, 1 800) with two rows of four pillars
    (x 700 and 1 700 at y 700, 950, 1 200, 1 450) and a throne rect (1 160, 1 680)–(1 240, 1 740).
    Doors: stair hall–north corridor (2 000, 120); stair hall–east guardroom (2 200, 520); north
    corridor–west corridor (200, 400); north corridor–throne room, the great doors (1 200, 400);
    west corridor–throne room (400, 1 600); east guardroom–throne room (2 000, 1 600).
    Knights (10, the guards included): a patrol on the north corridor ((300, 200)–(1 700, 200));
    north corridor ×2 outside the great doors; west corridor ×2; east guardroom ×2 (one elite);
    the throne room's 3 guards (§H R44). The boss spawn (§H). Chest: east guardroom.
32. **Numbers** (D7): stat factor `FieldStatFactor`; drop factor 0.75; respawn 240 s; chest restock
    600 s. Each floor's creature table is the undead knight alone (D11). A post is a standard spawn
    point (elite at the Spire's floor-1 chance, `FieldEliteRolled`); a named elite post is an elite
    spawn point (always elite); a patrol is an FS-THHST patrol rolling from the floor's table.
33. **Wall counts.** The floor plans above derive to well under 120 rects each (R13); the numbers are
    illustrative coordinates, and the tests (§K) are the gate: a tuned plan must still tile, flood,
    clear and fit the budget.

### §G The undead knights

34. A new archetype `undead_knight` ("Undead Knight"), field-only, its own sheet: HP 110, damage 13,
    interval 1.5, wind-up 0.55, range 55, speed 115 × PaceScale, defense 12, MR 4, aggro 220 (small,
    so posts are pulled one at a time [user: "not swarmed"]), leash 520; drop row via `FieldDropsAs`
    → the troll; kill experience base 20 (the troll's 25 × 110/140).
35. **Posts and patrols**: a post is a spawn point by a doorway or a hall's end, held as today's idle
    at its spawn point; a patrol is an FS-THHST §D patrol (a closed loop of 2–3 points, 2 s pauses,
    spawning at its first point, back to the nearest route point after a leash). Inside the castle
    both roll from the floor's knight-only table; outdoors a road knight's patrol names its own table
    (R18). No new placement kind.
36. **Elites** use the shipped elite rule: an elite post always rolls an elite, named from
    `VarnholdElitePrefixes`, drawn from the knight's own elite sheet.
37. **The look** (D10): baked in code on the shared humanoid rig (ADR-0021), a new builder
    `characters/knight.js`: a skull with ember eyes under an open-faced great helm; rust-pitted plate
    (cuirass, pauldrons, greaves) reusing the warrior kit's plate pieces where they fit; a tattered
    tabard in Varnhold's faded colours (an oxblood field, a pale tower); an arming sword in the right
    hand and a heater shield on the left arm. Clips: idle (upright, shield up, still), walk (a
    measured march, never a shamble), attack (a chop over the shield), death (to its knees, then
    down, the eyes going out). The elite sheet: blackened steel, a tall crest, a torn half-cape,
    brighter eyes. Sheets `creature_undead_knight_base`, `creature_undead_knight_elite`, group
    ~~`knight`~~ `undead_knight` (ruling 2026-12-06: `knight` is the player knight class's resident
    group, and an on-demand group of that name would evict the player figure). Drawn at the top of the fodder band (a man's height in plate).

### §H Sir Corvane the Oathbound

38. A new archetype `knight_lord`, field-only, never in the Spire. Its sheet holds no HP or damage
    (FS-THHST §F R25 takes the Demon sheet's at its level through the champion promotion, as the
    contract mark's sheet holds none): interval 1.6, wind-up 0.7, range 70, speed 125 × PaceScale,
    defense 18, MR 10 (× `ChampionMitigationMultiplier` by R25), aggro 320, leash 700, and its
    ability (R40). Kill experience base 25 (the Demon's, whose HP it takes) under
    `BossExperienceMultiplier`.
39. **The boss point** (FS-THHST §F R24) on F4: creature `knight_lord`, display name "Sir Corvane the
    Oathbound", level 20, at the throne dais (1 200, 1 560); chamber centre (1 200, 1 100), radius
    650 (the throne room, so the great doors lie outside it); respawn `FieldBossRespawnDelay`
    (15 min). Stats by R25, the boss drop row and XP by R26 (no `FieldDropsAs` row), kill credit and
    loot X2F2H's (killing blow, 30 s killer-first), the boss frame by §G R32.
40. **The charge** (D13): a new ability kind `charge` with a new shape `AbilityCharge`: chosen when its
    target stands between `MinRange` 160 and `MaxRange` 420 px; a 0.9 s wind-up, rooted, fixed on the
    point the target stood on (the telegraph); then a 0.45 s ground rush to that point (the leap's
    travel, never airborne-untargetable beyond what `AbilityLeap` already is); on arrival a cone of
    reach 130 px and arc 140° facing the rush's direction hits everyone in it for 1.8 × its damage.
    Cooldown 9 s. Starting values, named in `monster_tuning.go`.
    *Ruling 2026-12-06 (charge vs walls):* the rush ignores pillars and furniture but never crosses
    a `wall`-kind keep-out. A charge whose line from its start to its landing point crosses a wall
    is called off at wind-up, its cooldown spent as the leap's call-off rule spends it. Fields and
    castle floors have no movement grid, so without this the rush passed through castle walls and
    could land Sir Corvane outside his chamber (a reset that strands him).
41. While pending, the charge is sent like every ability (FS-C8VM7 §B R17): `kind: "charge"`,
    `x, y` the landing point, `radius` the cone's reach, `arc` 140, `remaining`; the monster's facing
    is the rush's direction, so the client draws the cone from the landing point that way. The client
    adds `"charge"` to `MonsterAbilityKind`.
42. Between charges he strikes as the sheet says. One signature move only (FS-THHST out of scope:
    phases).
43. **Reset** is FS-THHST §C: pulled out of his chamber, or with every target lost, he heals, walks
    home untouchable and drops any wind-up or pending ability, the charge included (§C R13).
44. **Guards** (D14): 3 posted knights in the throne room: two flanking the dais at (1 000, 1 500)
    and (1 400, 1 500), one elite inside the great doors at (1 200, 520). Ordinary posts on the
    interior respawn, untethered; not a camp.
45. **The look** (D12): the knight's builder at boss tier (about 2.0×), a crown-helm (an iron circlet
    of spikes round the great helm), a long tattered cape, a broadsword; plus a `charge` clip (shield
    lowered, a driving rush) played while his action is `ability` with kind `charge`, the attack clip
    swept wide at the landing. Sheet `creature_knight_lord_base`, group `knight_lord` (on demand).

### §I Lore and the Gatewarden

46. **Lore objects** (FS-6J5F3 §A): on the server each is a key and a point in its stamp or floor
    plan; on the client each key's look (a baked prop sheet, optionally tinted) and line join the
    lore-object table as `Content: FS-6J5F3`. A look this FS bakes (§J) draws FS-6J5F3's headstone
    fallback until it lands. The lines, in the game's voice:

    | key | where | look | line |
    |---|---|---|---|
    | `barrens_milestone` | south road, near the arrival | milestone | "VARNHOLD, FOUR LEAGUES. Scratched under it, later: turn back." |
    | `barrens_oath_stone` | where the roads meet the ring | oath stone | "THE OATH HOLDS. Cut deep, and cut again by other hands, deeper." |
    | `barrens_toppled_king` | battlefield | toppled statue (as built: rubble) | "A king in stone, face down in the ash. The plinth names him Aldric the Unbending. He bent." |
    | `barrens_helm_cairn` | battlefield | helm cairn (as built: bone pile) | "A cairn of helms, a hundred at least. Every one of them faces the castle." |
    | `barrens_banner` | battlefield | banner on a broken pole | "The tower of Varnhold, white on red. The red has gone the colour of old blood." |
    | `barrens_watchtower` | south-west watchtower | ruined watchtower (as built: rubble) | "The beacon is laid, the oil gone hard. No one lit it. No one was left to see it lit." |
    | `barrens_letter` | west ruins | bones with a letter | "A letter, never sent: 'The lord has shut the gate. He says the oath holds us. Tell mother I tried.'" |
    | `barrens_chapel_bell` | east ruins | fallen bell | "The chapel bell lies cracked in the nettles. It rang for the oath, they say, and has not rung since." |
    | `barrens_wildflowers` | grass patch | wildflowers | "Grass, and a few pale flowers, pushing up through the ash. Something here still means to live." |
    | `varnhold_high_table` | F1 great hall | long table | "The feast was laid for oath-day. The bread is stone, the wine is dust, and every place is still set." |
    | `varnhold_altar` | F1 chapel | chapel altar | "Here they swore to hold Varnhold until their lord released them. He never did. They are holding it still." |
    | `varnhold_muster_roll` | F1 barracks A | lectern | "A muster roll. Every name has a mark beside it. The last column reads: still at post." |
    | `varnhold_chronicle` | F2 library | lectern | "The chronicle breaks off mid-line: 'The grey came down out of the north, and the lord bade us'" |
    | `varnhold_portraits` | F2 north gallery | portrait | "Lord after lord, each sterner than the last. The final frame is empty, the canvas cut out." |
    | `varnhold_bare_racks` | F2 armoury | weapon rack | "Every rack is bare but one. They took their swords, and kept their oath." |
    | `varnhold_cradle` | F3 nursery | cradle | "A cradle, rocking. There is no draught." |
    | `varnhold_letters` | F3 bedchamber | bed | "The lady's bed is made. Her letters lie on it, all to Corvane, all unopened." |
    | `varnhold_war_map` | F3 study | map table | "A map of the kingdom, pinned with flags. The flags were moved toward the castle, one by one, until none were left outside." |
    | `varnhold_plaque` | F4 north corridor, by the great doors | wall plaque | "SIR CORVANE, OATHBOUND, KEEPER OF VARNHOLD. Beneath, in another hand: HE KEEPS IT STILL." |
    | `varnhold_window` | F4 west corridor | keep window | "From up here you can see the whole kingdom. There is nothing in it." |
    | `varnhold_oath_book` | F4 throne room, beside the dais | lectern | "The oath, in a fair hand: '...until I release you.' The next page is blank, and torn, as if someone tried to write and could not." |

    *As built 2026-12-06:* the toppled king, the helm cairn and the watchtower stand beside their
    stamp's keep-out, which the client already draws as the statue, cairn and watchtower (R52). So
    their lore objects draw rubble or a bone pile at the foot, not a second copy of the same prop.

47. **The Gatewarden's shade** (FS-6J5F3 §B): a resident entry named "Gatewarden" with its own
    appearance, standing west of the castle-door path at (2 600, 2 820), talk only, never attacked
    or targeted, at least `ResidentSpawnClearance` from every spawn point (FS-6J5F3 §D R27). Its
    lines join the resident lines table by name (`Content: FS-6J5F3`), role "Shade of the gate",
    told the Elder's way (FS-6J5F3 §B R15):
    1. "Halt. Name your... ah. Living. I forget there are still such things.\nThe gate's not mine to open any more."
    2. "I kept this gate for Lord Corvane forty years.\nWhen the grey came, he shut it with all of them inside. All but me."
    3. "They swore to hold Varnhold till he released them.\nHe never did. So they hold it. They'll hold it against you."
    4. "Four floors to the keep, and a man at every door.\nThey were good men. They were good at it."
    5. "If you reach him, tell him the gate is kept.\nTell him he can let us go."
48. **The shade's look** (D17): the town's human figure in a gatewarden's mail, tabard and halberd,
    baked in ghost-pale tones (the Forest ghost's pale recipe), idle only, its own sheet in the
    `barrens` group, reached through `BESPOKE_FOLK_SHEETS` (FS-6J5F3 §B R14). It is drawn at about
    70% alpha: the client's resident table (R14's facing table) gains an optional alpha, unset for
    every other resident.

### §J The look (game-client)

49. **Display names**, client-side by field id: "The Greywold Barrens"; "Castle Varnhold: the Great
    Hall"; "Castle Varnhold: the Galleries"; "Castle Varnhold: the Royal Quarters"; "Castle
    Varnhold: the Keep". Shown wherever FS-JMQ16 shows a field's name. The Barrens' south gate
    signpost reads "The Wayfarers' Road".
    *As built 2026-12-06 (tuned under the copy clause):* the floor names are "Varnhold's Great
    Hall", "Varnhold's Galleries", "Varnhold's Royal Quarters" and "Varnhold's Keep"; "Castle
    Varnhold: the …" overflowed the minimap's name plate. The arrival cards' lines, written by the
    build (the FS gave none), are starting copy: Barrens "Ash on the wind, and a castle whose dead
    still keep their oath."; Great Hall "The feast is laid, and the guests have stood at their posts
    a long time."; Galleries "Lord after lord looks down, and every one of them is waiting."; Royal
    Quarters "The beds are made. No one has slept in them since oath-day."; Keep "At the top of the
    stair, the oath is still being kept."
50. **The Barrens look** is one `FIELD_LOOKS` entry: the outdoor ground family tinted toward a
    grey-brown ash (slate, barrow brown, vellum-dark), with sparse muted-green grass patches; a cold
    grey daylight ambient (slate-light toward vellum, still daylit: markers keep the field outline);
    dead trees, snags and rocks on its groves and rocks (`tree_dead`, `tree_dead_snag`, `rock`); a
    grey ash mist drifting fast (the wind, D16); a cold grey past the map's edge.
51. **Roads** are drawn as broken paving (the tower's `ground_flags` tiles laid in patches with gaps
    and ash between) along the golden's road polylines, a dirt ring round the castle.
52. **Outdoor props**, baked in code in group `barrens`: crumbled wall pieces sized to the ruin
    stamp's rects (x and y), the ruined watchtower (120 × 120 footprint), toppled statue, helm cairn,
    banner on a broken pole, milestone, oath stone, fallen bell, wildflowers, grass tuft (verge
    dressing). A prop that FS-6J5F3 or a sibling zone already baked (milestone, bones with a
    letter) is reused, not baked twice. Every outdoor keep-out is drawn as what it is: a ruin as
    crumbled wall, a watchtower as the watchtower, a grove as dead trees; the castle as §E.
53. **Monster looks**: `fallen_soldier`, `fallen_ghoul` (fodder tier), `undead_knight` with its elite
    sheet (fodder tier, top of band), `knight_lord` (boss tier). Until a sheet is baked, a look draws
    a stand-in from a shipped sheet (zombie, ghoul, dark warrior, dark warrior at boss tier), so no
    slice waits on art.
54. **The castle interior** is drawn by FS-JMQ16's interior-world look (the tower theme, FS-8RBQY:
    masonry partition walls, dark torch-lit ambient) with a castle entry per floor: F1 flags, planks
    in the barracks; F2 flags with dressed stone in the library; F3 dressed stone, planks in the
    bedchamber; F4 dressed stone. Wall pieces lean to banners and sconces over cobwebs.
55. **Castle dressing**, baked in code in group `castle`, sized to the server's rects where they
    collide: long table (x and y, 240 × 60), high table, bench, throne (80 × 60 on a drawn dais),
    chapel altar (on its dais rect), bookcase (x and y, 200 × 40), reading table, armour stand,
    weapon rack (x and y), wall banner (Varnhold's tower, x and y), portrait, lectern, bed, cradle,
    map table, wall plaque, keep window (a cold grey light). Furnishing slots come from the stamps
    and are drawn where the golden says; furniture that is no rect never blocks.
56. **The grand stairs**, baked in code: `stairs_grand_up`, a broad straight flight of worn stone
    treads rising north against the back wall into shadow between stone balustrades, a sconce at the
    foot; `stairs_grand_down`, a broad stairwell opening in the floor, treads falling south-to-north
    into dark, a balustrade on three sides. Each a 160 × 120 px footprint, drawn at its stair gate,
    walk-into like every gate (FS-JMQ16). The entry door on F1 is a lit threshold with a grey
    daylight spill.
57. **Castle exterior pieces**, baked in code in group `castle_exterior` (§E R24).
58. **The perimeter.** Each castle floor's bounds are rung by the tower's perimeter wall pieces
    (FS-8RBQY), drawn by FS-JMQ16's interior look; if that look draws none, this FS's interior slice
    turns it on for the castle floors.
59. **Art rule.** Every sheet is authored in code on the shared rig or models (ADR-0020, ADR-0021),
    never sourced, in new groups so no shipped atlas reflows; each goes on a contact sheet for the
    owner after it lands (art never blocks the chain).

### §K Tests and the golden

60. A Go golden test writes `game-client/src/render/world/varnhold.golden.json` (`-update` to
    rewrite, never hand-edited): each of the five worlds' size, keep-out rects with their stamp kind,
    gates and arrivals, road polylines, the castle footprint, furnishing slots, lore objects and the
    resident. The client's copies (road table, castle piece placement, furnishing tables, lore prop
    placement) are held to it by vitest, so a layout change fails one side until both agree.
61. Server tests next to the code: every world builds; cells tile with no gap or overlap; flood fill
    reaches every non-sealed cell; budgets (R13); clearances (R14); arrivals outside gate ranges
    (R6); stairs pair up across floors (R27); spawn counts per floor within 8–12 knights; boss spawn
    and guards present on F4; the charge winds, rushes, lands its cone in the rush's direction, and
    respects range and cooldown; the four new archetypes are never in the Spire's roster or pools.

### Amendment 2026-12-06: rulings and records [coordinator rulings, charter cleanup]

Three coordinator rulings of 2026-12-06 and the records the build left behind. No other behaviour
changes.

- **Floor plans vs the kit (ruling):** R10's 40 px grid is the rule. F2's cells at x 1 500 and
  y 1 100 and F3's at x 1 100 are tuned onto the grid (R33 allows it), and F1's chapel, which
  carries an altar dais, is laid as a `hall`, since only halls hold furniture. Found by the castle
  kit review (I-94CK3-1); slices 7–9 built to it.
- **Charge vs walls (ruling):** I-94CK3-3's review found the charge, never called off without a
  grid, rushed through castle walls. The rush ignores pillars and furniture but is called off at
  wind-up when its line crosses a `wall` keep-out (R40, Edge States). The edge state's "as the
  pounce's is" is corrected: a landing inside a rect is pushed out by the movement system.
- **The undead knight's group (ruling):** `undead_knight`, not `knight`, which collides with the
  player knight class's resident group (R37). I-94CK3-19's text is corrected with it.
- **R18:** the castle-door clearance said 300 px against R14's and the acceptance criteria's
  400 px; the build holds 400 (found by I-94CK3-4's review).
- **R46 looks, R49 names and card lines:** recorded as built under the FS's copy and tuning
  clauses (I-94CK3-14, I-94CK3-11, I-94CK3-5).
- **Struck wall cites:** R22 and the castle-footprint edge state relied on FS-JMQ16 R28 (walls cut
  by rect), struck by the 2026-12-05 walls rulings.

## User Stories

1. As a player on the Wayfarers' Road, I want a gate north into the Greywold Barrens, so that the
   world keeps going past the Road.
2. As a player arriving in the Barrens, I want a quiet arrival with a milestone pointing to the
   castle, so that I can get my bearings before the first fight.
3. As a player, I want the Barrens to feel cold, grey and bleak with a few patches of grass, so that
   the north reads as the north and still holds some hope.
4. As a player, I want broken roads that all lead to a castle in the middle, so that I always know
   where the zone's heart is.
5. As a player, I want the castle to be big and walk-around, so that it reads as a landmark from
   every side.
6. As a player behind the castle, I want it to fade where it hides me, so that I never lose my own
   figure.
7. As a player, I want fallen soldiers of a dead kingdom roaming the ash, so that the outdoors has
   its own enemies, not the Forest's.
8. As a player, I want a few lone knights on the roads, so that I meet the castle's guard before I
   reach it.
9. As a player, I want ruins, a battlefield and watchtowers to explore off the roads, so that the
   open ground rewards a detour.
10. As a player, I want chests in the ruins that restock, so that exploring pays more than once.
11. As a player, I want to walk through the gatehouse door and find the outside gone black, so that
    I know I am inside.
12. As a player inside, I want large halls joined by corridors, so that the castle feels like a castle
    and not a dungeon floor.
13. As a player, I want grand stairs up and down, so that climbing the castle is a clear, deliberate
    act.
14. As a player, I want the way up on each floor to be far from the way in, so that each floor is a
    crossing.
15. As a player, I want knights placed at doors and hall ends, so that each fight is one I choose,
    not a swarm.
16. As a player, I want a few knights walking short patrols, so that the halls are not static and I
    must time a passage.
17. As a player, I want elite knights at key posts, so that some rooms are a harder test.
18. As a player, I want the levels to climb floor by floor, so that the castle is a progression.
19. As a player who dies on a floor, I want to rise at the stair I came in by on that floor, so that I
    do not lose the climb.
20. As a player, I want chests in side rooms, so that clearing a wing is rewarded.
21. As a player, I want Sir Corvane waiting on his throne with his guards, so that the climb ends in a
    named fight.
22. As a player fighting him, I want his charge telegraphed, so that I can sidestep or roll out of the
    cleave.
23. As a player who pulls him off his dais and runs, I want him to return and heal, so that the fight
    cannot be cheesed.
24. As a player, I want lore objects outside and on every floor, so that I can piece together how the
    kingdom fell.
25. As a player, I want a ghost at the gate who talks, so that the castle's story has a voice.
26. As a player, I want the ghost never to be a target, so that I cannot click him by mistake in a
    fight.
27. As a player with friends, I want to arrive at the same stair as them, so that a group climbs
    together.
28. As a player who disconnects on F3, I want to be home in the hub on reconnect with my journey
    settled, so that nothing is lost (FS-JMQ16).
29. As the owner, I want the floors built from a small reusable kit, so that more castles cost
    composition, not builds.
30. As the owner, I want a wall budget per world asserted, so that big maps never quietly cost the
    server more.
31. As the owner, I want every name and line easy to change, so that I can pick the final names
    later.
32. As the owner, I want the art built in code and shown to me on contact sheets after, so that the
    chain never waits on art.

## Acceptance Criteria

### Server (Go tests next to the code, `internal/game`)

- [ ] The Barrens and the four floors are built on every pod at boot, each with its field id.
- [ ] The Barrens' south gate leads to the Road's north arrival; the castle door leads to F1's entry arrival and back; every stair pairs to the adjacent floor's matching stair at the same position.
- [ ] Every arrival point is at least 100 px outside its gate's range.
- [ ] Each floor's cells tile its bounds with no gap or overlap; flood fill from each arrival reaches every non-sealed cell and no sealed one.
- [ ] Walls are derived from cells and doors: each shared edge emitted once, door gaps 120 px, no wall on the bounds.
- [ ] The Barrens has at most 160 keep-out rects; each floor at most 120.
- [ ] No spawn entry within 400 px of an arrival (500 px of the Barrens' south arrival); posts and patrol routes clear rects by `PlayerRadius` + 20 px and cross walls only through door gaps.
- [ ] The castle footprint is six rects and a 240 px clear ring surrounds it; no keep-out within 100 px of a road centreline.
- [ ] The fallen soldier, fallen ghoul, undead knight and knight-lord sheets, drop rows and kill experience are as §D, §G, §H; none is in the Spire's roster or pools.
- [ ] Barrens: levels 12–16, drop 0.65, respawn 90 s, 3 chests restocking at 300 s; floors: levels as §F, drop 0.75, respawn 240 s, chests 2/2/3/1 restocking at 600 s; 8–12 knights per floor.
- [ ] Placed knights spawn as their named archetype; elite posts are always elite with a Varnhold prefix.
- [ ] Patrols walk their routes and resume after a leash (FS-THHST).
- [ ] Sir Corvane spawns on F4's dais at level 20 as a boss, respawns 15 min after death, drops the boss row, and resets to full health on a chamber leash.
- [ ] The charge chooses only inside 160–420 px, winds 0.9 s rooted, rushes to the fixed point in 0.45 s, hits a 140°/130 px cone in the rush's direction for 1.8 × damage, then waits 9 s; a reset drops a pending charge.
- [ ] A pending charge is sent with `kind: "charge"`, the landing point, radius and arc.
- [ ] Every lore object in §I is placed, keyed and answers with its line; the Gatewarden stands where §I says, talks, and is never targetable.
- [ ] The golden test writes `varnhold.golden.json` and fails when the layout drifts from it.

### Client (vitest)

- [ ] `fieldLook("greywold_barrens")` returns the Barrens look; each floor id returns its castle interior entry; an unknown id still falls back.
- [ ] Display names and the south signpost read as §J R49.
- [ ] The road, castle piece, furnishing and lore prop tables match the golden.
- [ ] Every castle footprint rect has pieces on its perimeter and none off it.
- [ ] Monster looks exist for the four archetypes with the right tier; the knight's elite draws its elite sheet; stand-ins draw until a sheet is baked.
- [ ] `"charge"` is a `MonsterAbilityKind`; a pending charge draws its cone from the landing point along the boss's facing, and the boss plays its `charge` clip.
- [ ] The Gatewarden's passages are in the town-lines idiom and render translucent.
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

### Look (owner, after; never blocking)

- [ ] Contact sheets for the fallen re-tints, the knight, elite knight and knight-lord, the Gatewarden, the outdoor props, the castle dressing, the grand stairs and the castle exterior pieces.
- [ ] A browser walk from the Road's north gate to Sir Corvane: the Barrens reads cold and bleak with hope in it, the castle reads big and cut off at the frame, every floor reads as a castle, nothing blocks that is not drawn.

## Edge States

- **Arriving with a stair gate in range:** impossible by R6; the test is the guard.
- **Two players taking the same stair together:** both land on the same arrival (FS-JMQ16: no
  arrival slots in fields).
- **A knight chasing a player to a stair:** the player crosses; the knight leashes back to its post or
  route (FS-JMQ16: nothing follows across a gate).
- **A patrol's route crossing a player who just rose at an arrival:** none can, R14 keeps routes and
  posts 400 px from arrivals.
- **A patrol interrupted mid-route by a leash:** it walks to the nearest route point and resumes
  (FS-THHST).
- **Death on a floor reached from above:** rise at that floor's up-stair arrival (the way in).
- **Death on F1 after arriving from the Barrens:** rise at F1's entry arrival.
- **Sir Corvane mid-charge when his target crosses the great doors and leaves:** the charge lands
  where it was fixed and hits no one; he then leashes and resets as FS-THHST says.
- **The charge's rush path crosses a pillar:** the rush is the leap's travel, which already ignores
  what it passes over; the landing cone is the hit. A landing point inside a rect is pulled to the
  nearest open ground ~~, as the pounce's is~~ by the movement system's push-out (corrected
  2026-12-06: a pounce with no grid is called off, never pulled, so the comparison was wrong).
- **The charge's line crosses a wall** (ruling 2026-12-06, R40): the charge is called off at wind-up
  and its cooldown spent; he never rushes through a castle wall.
- **Sir Corvane killed with his guards alive:** the guards fight on; each respawns on its own timer.
- **Boss killed, 15 min respawn pending, F4 asleep (ADR-0115):** the boss fills on the first arrival
  after its timer fell due, as every respawn does on wake.
- **An empty floor:** sleeps (FS-JMQ16); its knights and patrols freeze where they are and resume on
  wake.
- ~~**The castle footprint rect larger than the culling radius:** a rect is sent when any part of it is
  within the radius (FS-JMQ16's rule must cull by rect, not centre); a test on the Barrens holds it.~~
  Struck 2026-12-06: walls are never culled (FS-JMQ16 D26, R30d); the castle's rects arrive whole
  with the field's other walls.
- **The player behind the castle:** the pieces between camera and player fade; the player's marker
  and nameplate stay visible.
- **A sheet not yet baked:** the stand-in draws (R53); nothing crashes or goes invisible.
- **A furnishing slot over a door gap or route:** refused by the clearance test.
- **Disconnect anywhere in the Barrens or castle:** the journey settles; home in the hub on reconnect
  (FS-JMQ16, X2F2H D7).
- **Talking to the Gatewarden mid-fight:** allowed; he says his lines; monsters keep fighting.

## Out of Scope

- A castle courtyard, siege events, a cellar or dungeon level (the "5+ floors" option was rejected),
  elevators or teleports between floors [user].
- Boss phases beyond the one signature move; headcount-scaled respawns; party loot changes (FS-THHST).
- Wind or ambient sound, music for the zone.
- Quests, shops, reputation, dialogue choices, a lore journal (FS-6J5F3).
- The field minimap (FS-P0HSP) and the loading bar (FS-C4JWH).
- Climate mechanics of any kind (ADR-0116).
- Hub shortcut gates to the Barrens or the castle.
- The stamp primitive's adoption by other zones (each zone FS owns its own stamps).

## Change: Owner review 2026-12-06

Status: work-order
Date: 2026-12-06

> The owner played the areas-development build on 2026-12-06 and ruled on Castle Varnhold's
> interior. Recorded `--from-thread` from the rulings, with no interview. **(owner)** marks the
> owner's words; **(write-a-spec default)** a gap this promotion filled at acceptance-criteria
> level, with its reason. Every number is a starting value (tuning), named once in code. Siblings:
> FS-RSRDG and FS-W7RM2 `§Change: Owner review 2026-12-06`; FS-X2CMM and FS-7P736 `§Change: Owner
> review 2026-12-06` (the class book and the roll now work in the Barrens and the castle,
> ADR-0118). Everything in the original order and its 2026-12-06 amendment not named here stands.

### Requirements

#### Walls that hide the next room

OR1. **Castle interior walls stand full height (owner).** On every castle floor, every derived
     `wall` keep-out (R11) is drawn at full wall height (the tower kit's back-piece height, FS-8RBQY;
     FS-2325V §C.2's full-height pieces) on all four sides of every cell, so a neighbouring room is
     hidden behind its wall rather than shown over a low cut-away. This replaces R54's "masonry
     partition walls" drawn at the interior look's low cut-away height on the castle floors only;
     the tombs, cellars and the Spire keep their look.
OR2. **No blackout (owner).** The castle floors do not take the indoor blackout of a town building
     (FS-9PN7X): nothing outside the player's room is painted black. Neighbouring rooms are hidden
     only by the walls standing in front of them, and what the walls do not cover (a room seen
     through a door gap, the floor beyond a pillar) is drawn as it is. The interior look's dark
     ambient and the black edge beyond the map (FS-JMQ16 R34) stay.
OR3. **The player's room stays visible (owner).** The camera-facing walls (south and east) of the
     **room the player is in** are drawn **cut low** (FS-2325V §C.2's cut-away pieces) or **faded**
     (the occluder fade, about 40 %, FS-2325V §C.5), so the player and their room are seen. Any
     other wall piece whose sprite covers the player on screen takes the occluder fade, as a tall
     prop does, and restores when clear. *(write-a-spec default — reason: a full-height wall of the
     room in front can still stand between the camera and the player; the shipped fade rule is the
     answer the art already has.)*
OR4. **Which room the player is in (write-a-spec default — reason: the cut needs a cell, and the
     wire carries walls, not cells).** The player's room is the floor-plan cell (R10) that holds
     the player's server-reported position; a corridor and a stair hall are rooms for this rule.
     The client reads the cells from the castle golden (R60), which gains each floor's cells (kind
     and bounds) if it does not carry them; the vitest copy is held to it as the rest of the golden
     is. Standing in a door gap, the player is in whichever cell holds the position. The cut moves
     when the player's cell changes; a wall that rises or lowers eases over about 150 ms, never
     pops mid-step.

#### Sparse wall decor

OR5. **Walls carry sparse decor (owner).** Wall pieces on the castle floors carry paintings
     (R55's portrait), torches or sconces, and banners (R55's wall banner) on the room-facing side,
     with **bare stretches between** (owner): at most one decor piece in any **three** consecutive
     wall pieces of a wall run, never two of the same kind side by side, and some runs bare
     throughout. Placement is deterministic from the floor (every client sees the same walls).
     *(write-a-spec default — reason: "sparse" with a number a test can hold; the owner's words
     are the cap's intent.)* This replaces R54's "Wall pieces lean to banners and sconces over
     cobwebs" as the castle's decor rule.
OR6. **Decor on a cut wall.** Decor stands on full-height pieces only; a camera-facing wall drawn
     cut low (OR3) shows none, and decor fades with its piece when the piece fades.
OR7. **Sconce light.** A sconce or torch draws its flame; it adds a light to the light-map only
     within the interior look's existing fixed-light budget (FS-8RBQY), nearest the player first.
     No new light budget is made.

#### Furniture in plain rooms

OR8. **A few reused pieces in plain rooms, and they collide (owner).** A **plain room** is a `room`
     or `corridor` cell (R10) with no lore entry, no furnishing slot, no chest point and no
     furniture rect today. A plain room may hold **0–2** furniture pieces where they make sense for
     the floor (benches and a weapon rack in a guardroom or a barracks, a bed or a cradle in a
     sleeping room, a bench or a map table in a kitchen or a store, an armour stand in a
     corridor), reused from R55's baked castle dressing, never a new model. Each piece is
     a keep-out rect with its dressing kind (R11) sized to its baked footprint, so it collides; new
     kinds are added for the reused pieces that had none (`bench`, `armour_stand`, `weapon_rack`,
     `bed`, `cradle`, `map_table`). This amends the 2026-12-06 ruling "only a hall holds furniture" for these
     plain-room pieces only; halls keep R10.
OR9. **Furniture keeps the floor playable.** Every piece obeys R14's clearances (posts, routes,
     door gaps, chests, arrivals), stands at least 80 px from a door gap, leaves the R12 flood fill
     reaching every non-sealed cell, and keeps each floor within R13's 120-rect budget. The
     undead knight's charge treats them as furniture (the 2026-12-06 charge ruling: the rush ignores
     pillars and furniture).
OR10. **Themed rooms are untouched (owner).** The great hall, the chapel, the library, the throne
     room, and any room with lore or furnishings (a lore entry, a furnishing slot, a furniture rect,
     a pillar) get no added furniture and no change to what they hold. Their walls take OR1–OR7 like
     every wall.
OR11. **The golden follows.** The castle golden (R60) is regenerated by its Go test with the new
     furniture rects and their kinds (and the cells, OR4), never hand-edited; the client's copies
     agree with it.

#### The Gatewarden's telling

OR12. **The Gatewarden tells by clues (owner). Content: FS-6J5F3.** His passages replace §I R47's
     telling; his role, place, facing and look (R47, R48) stand. Lore comes by clues, the way the
     dead speak in Elden Ring and Dark Souls (owner): he points the player at Lord Corvane in the
     keep and never says it outright. In five or six passages, at most two lines each, the first
     still greeting the living with surprise, he:
     - hints that Corvane exists, that he owes him and holds him dear, from when Corvane lived;
     - does **not** know Corvane is dead: he speaks of him as alive, up in the keep, and a little
       too long without word; the player feels the wrongness, and he never says it, never says
       Corvane shut the gate on anyone, never shows he knows;
     - thinks Varnhold is past its days: the house grown old, the banners faded, the watch kept out
       of habit;
     - wishes, fondly and obliquely, as an old servant would, that someone might challenge his lord
       and put him in his place, a mercy, good for him even; never "kill him".
     He is courteous, a little rambling, and repeats himself as the dead do. The words are tuning;
     the game-client wording rules hold (no em dashes, no modern words).

### Acceptance Criteria

- [ ] game-client: on every castle floor, walls stand full height; a room beyond a wall is hidden;
      nothing outside the player's room is blacked out.
- [ ] game-client: the south and east walls of the room the player stands in draw cut low or faded;
      any other wall piece covering the player fades and restores when clear.
- [ ] game-client: walking from one room into the next moves the cut to the new room, eased, with
      no pop.
- [ ] game-client: wall decor (paintings, sconces or torches, banners) stands at most one in three
      wall pieces, never two of one kind adjacent, with bare runs; none shows on a cut-low wall.
- [ ] game-client: a sconce adds light only within the interior look's fixed-light budget.
- [ ] game-service: plain rooms hold 0–2 reused furniture rects with their kinds; themed rooms hold
      exactly what they held; the floors still tile, flood, meet R14's clearances and stay within
      120 rects; the golden is regenerated with furniture and cells.
- [ ] game-client: each new furniture rect draws its reused baked piece sized to the rect; a player
      walking into it is stopped.
- [ ] game-client: the Gatewarden says OR12's passages in order, five or six, at most two lines
      each, the first greeting the living; none says Corvane is dead or names his deed.
- [ ] The castle floors' contact sheet or screenshots go to the owner after they land (art never
      blocks the chain).

### Edge States

- **Standing in a doorway:** the room holding the position is cut; the other side's wall stays
  full height.
- **A boss fight in the throne room:** the throne room's camera-facing walls are cut low; the great
  doors' wall to the north stays full height.
- **A monster in a neighbouring room:** hidden behind the wall unless seen through a door gap;
  nearness culling is unchanged.
- **A pillar or tall furniture covering the player:** fades as any tall prop does (FS-2325V §C.5).
- **Furniture not yet baked:** the rect draws the stand-in the art loader gives; it still collides.
- **A roll into furniture:** stopped where it touches (FS-7P736 `§Change: Owner review
  2026-12-06`).
- **Reduced motion:** the cut switches without the ease.

### Out of Scope

- Indoor blackout for the castle (owner: none).
- New furniture models or new wall-decor models; rearranging themed rooms.
- The tombs', cellars' or the Spire's wall heights.
- Changing the floor plans' cells, doors, posts or routes beyond placing plain-room furniture.
