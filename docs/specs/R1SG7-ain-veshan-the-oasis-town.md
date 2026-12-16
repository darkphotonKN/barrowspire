# FS-R1SG7: Ain Veshan, the forbidden oasis town

> Status: work-order · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" (Ain Veshan); `game-client/SPECIFICATION.md` "### Field worlds" (Ain Veshan look and residents) → this FS · Builds on: [FS-RSRDG](RSRDG-the-ashmar-sands-and-its-tombs.md) (the Ashmar Sands, its desert kit, its oasis and Ishra; the golden-dressing pattern), [FS-6J5F3](6J5F3-field-lore-and-residents.md) (lore objects, field residents, huts; its R13 is superseded here, §D R19), [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (gates between fields, R4's boot check, the way in, sleep, nearness), [FS-W7RM2](W7RM2-the-wayfarers-road.md) (the golden file, `§Change: Owner review 2026-12-06`'s one water ground), [FS-J08ZC](J08ZC-wild-edges.md) (the wild edge; its R25 row for this world), [FS-T1V3G](T1V3G-the-forlorn-fen.md) (a field's own hut kit, `FIELD_HUTS`), [FS-X2F2H](X2F2H-field-worlds-and-gentle-meadows.md) §J (a keep-out's dressing kind), [FS-PQ2TW](PQ2TW-arrival-card.md) (the place card) · Related ADRs: [ADR-0113](../adr/0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md), [ADR-0114](../adr/0114-a-field-journey-settles-once-when-the-player-leaves-the-linked-fields.md), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md), [ADR-0116](../adr/0116-climate-follows-the-compass-south-is-hot-north-is-cold.md), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md), [ADR-0130](../adr/0130-the-game-is-co-op-pve-and-player-damage-is-a-dormant-switch-off-in-every-world.md), [ADR-0131](../adr/0131-past-an-outdoor-worlds-edge-is-client-only-wilderness-from-its-own-kit.md), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) · Art SSOT: [`game-client/docs/design-guideline.md`](../../game-client/docs/design-guideline.md) · Vocabulary: `game-server/game-service/CONTEXT.md` (field place, stamp, field resident, dressing entry, ground patch), `game-client/CONTEXT.md` (outdoor world, wild edge, edge kit, hut, field resident, hidden gate)

> Promoted `--from-thread` on 2026-12-16 from the draft's scoping notes. Charter run
> `wild-edges-and-oasis-town`, approved whole by the owner on 2026-12-16 with no overrides; no
> interview was held. **[user]** marks the owner's own words; **[charter default]** a default the
> owner approved wholesale with the charter, its reason given; **[write-a-spec]** a gap this
> promotion filled at acceptance level, its reason given. **Every name, point, size and line of copy
> is a starting value** (tune freely; a rename is a copy change, since ids are never shown). Code
> citations are against `fd71538e` (main). Agent lane for game-service and game-client both
> [charter]. **`/code-review` is on** for every issue of this FS [charter default: it adds a world,
> a server rule change and a client mechanism, so it is not presentation-only]. Owner look checks
> are deferred to one review at the end of the run and never block.
>
> The owner's ask: "the town thats going to be the forbidden oasis in the dessert area. lore is its
> not supposed to be there, but subtly told by the inhabitants. theres a miracle water fountain in
> the middle that is saving the inhabitants (lore is not sure how the water is ever flowing, they
> believe it must be for their unwavering love to goddess veshani)" **[user]**

## Summary

Deep in the Ashmar Sands' south-east, between two tall sandstone cliffs where the dunes stand
tallest, a cleft runs into the rock. Nothing marks it. A player who walks to its end comes out in
**Ain Veshan** ("Veshani's spring"), a sunken hollow ringed by cliffs, where a town of adobe huts,
date palms and green irrigated plots stands round a plaza. At the plaza's heart a tiered stone
fountain runs, and has never once run low. Five people live here and talk to anyone who stops: the
Keeper of the Spring, a well-digger who dug beside the fountain and found only dry sand, a stranded
map-maker whose charts show nothing here, an elder nobody remembers arriving, and a child who asks
why birds never come. Nobody says the town should not exist. The wrongness is in the details, and
the town's answer to all of it is its love of the goddess Veshani. No monsters, no fighting: a town,
lore only.

## Bounds

1. **game-service, game-client and the bake tool only** [charter]. No HTTP endpoint, no RPC, no DB
   migration, no `.proto` change, no generated code, no WebSocket field: new keep-out kinds are new
   values of the wall's existing optional `dressing` (FS-X2F2H §J R73), the field id is a new value
   of the existing `field`, and non-wire ground reaches the client through a golden file (FS-RSRDG
   §A R9's pattern). Nothing under `internal/matchmaker` or `internal/match_queue` changes.
2. **No mechanism FS-JMQ16, FS-6J5F3 or FS-J08ZC owns is redefined.** This FS is zone data (a place,
   its layout, its gate pair, its lines) plus its look and art, and four small extensions it needs,
   each stated where it lands: the resident cap (§D R19), ground patches in a field layout (§C R11),
   a field's own house look for its huts (§G R33), and the hidden gate (§H R38).
3. **Art is built in code in the bake tool** (ADR-0020, ADR-0021), never sourced; baked once and
   accepted as baked; **art never blocks** [charter]: every prop and figure has a stand-in draw path
   before its sheet exists, and each bake is its own slice, front-loaded.
4. **Climate is theme only** (ADR-0116): the town is as hot as the Sands; no thirst, heat or healing.

## Requirements

### §A. The place (game-service)

1. **Ain Veshan is one field place** (`FieldPlace`, FS-X2F2H R3) with the field id **`ain_veshan`**
   (`FieldAinVeshan`) [charter default: "its own field world", so the town has its own edge and feels
   hidden]. The id is never shown; the display name lives client-side (§G R36).
2. **Size 3200 × 2400 px** [charter default], held as `constants.AinVeshanMapWidth` / `Height` beside
   the other fields' sizes.
3. **Hand-laid from stamps, never generated** (ADR-0117) [charter default]: a fixed `LayoutProvider`
   like the Sands', laying fresh copies of package data on every call, in its own map file
   (`internal/game/ain_veshan_map.go`). Built at boot on every pod with the other field places
   (`FieldPlaces`), asleep while empty and woken on arrival (FS-JMQ16, ADR-0115).
4. **A town, not a hunting ground** [charter default: "a town, not a hunting ground"]: its layout lays
   **no** spawn point, elite spawn point, camp, patrol, boss point, dormant slot, chest or personal
   container; its creature table is empty; it names no level band, stat factor or drop factor.
   Nothing in it can be fought, and under ADR-0130 nothing in it can hurt a player.
5. **Everything else is the field rules unchanged**: the journey settles only when the player leaves
   the linked fields (ADR-0114); the way in is its one gate (FS-JMQ16); field state is sent by
   nearness. It has **no road home**: a player goes home the way they came, through the Sands and
   the Road [write-a-spec: FS-JMQ16 D20 covers a field with no hub gate].

### §B. The way in: a gate pair with the Sands (game-service)

6. **One gate pair, landed in one change** [charter default: FS-JMQ16 R4's boot check refuses a
   field→field gate with no gate back]:
   - **The Sands' cleft gate** at **(5240, 4140)** in the Ashmar Sands, to `ain_veshan`; its arrival
     in the Sands (where a player leaving the town stands) **(5240, 3980)**, inside the cleft's mouth
     and outside the gate's range (`FieldEntranceRange`, 80).
   - **The town's north gate** at **(1600, 60)** on Ain Veshan's north edge, to `ashmar_sands`; its
     arrival in the town **(1600, 240)**, outside its range. The town has no hub gate, so this
     arrival is also its **reachability origin** (FS-W7RM2 R12's `Origin`), from which every
     placement test floods.
   Until the pair lands the town is built with **no gates** (legal under R4, as the Road's and the
   Sands' places first registered), its origin already (1600, 240).
7. **The cleft** [charter default: "a cleft between two tall outcrops, no marker", so it is
   stumbled upon]: a new shared stamp, **`StampCleft`** in `field_stamps.go`, laid on its gate point:
   two tall keep-outs of a new kind **`cliff`** flanking a 200 px wide gap that runs north to south,
   and a third `cliff` keep-out closing the gap's south end, so the cleft is a dead-end pocket with
   the gate at its inner end. Starting rects, relative to the gate point: west `(-300, -200, 200,
   360)`, east `(100, -200, 200, 360)`, back `(-100, 100, 200, 60)`; the gate stands 100 px clear of
   each. Round the cliffs' outer flanks the stamp heaps **8 `dune` dressing entries** close together,
   so the dunes stand tallest here [write-a-spec: the hint in Ishra's line, §F, must be true on the
   ground]. The cleft carries no lore object, no stele and nothing that reads as a sign.
8. **The cleft's place, all asserted by the Sands' tests** [charter default: ">=1800 px from every
   tomb door"]:
   - its gate stands **at least 1800 px from every tomb door** (the Scribe-Priest's (5100, 2300) is
     the nearest at ~1845);
   - no spawn point within `AshmarSandsArrivalExclusion` (450) of its arrival, as for every other
     Sands arrival (FS-RSRDG §A R7);
   - its arrival is reachable on foot from the Sands' origin (3000, 240) (FS-RSRDG §A R8's flood);
   - no obstacle within the gate's range or over its arrival;
   - the Sands still keeps its wall budget (150) and dressing budget (160); today it lays 66 and 106,
     so 3 keep-outs and 8 dunes fit.
   This is an **addition to the Sands' layout** recorded here, not an edit of FS-RSRDG's text (see
   "Supersessions and additions").

### §C. The layout (game-service)

Starting points; the §C R16 tests, not these points, are what hold [write-a-spec: FS-6J5F3 §E's
rule, "the §D tests, not these points, are what hold"].

9. **The plaza** at the map's middle: a paved **ground patch** (R11) of 720 × 600 px, `(1240, 900)`
   to `(1960, 1500)`, centre (1600, 1200). The arrival at (1600, 240) looks straight down the open
   ground to the fountain [write-a-spec: the first sight of the town is its miracle].
10. **Keep-outs**, each naming its dressing kind (FS-X2F2H §J R73) [charter default for the fountain;
    write-a-spec for the rest: each object a player should walk round is a keep-out, as the Sands'
    steles and statues are]. New kinds this FS adds: **`fountain`**, **`shrine`**, **`shaft`**,
    **`dovecote`**, and `cliff` (R7). Each is a value of `components.WallDressing`; the server's rules
    never read it.
    - **The fountain**: one `fountain` keep-out, 200 × 200, `(1500, 1100)`, the plaza's centre.
    - **Veshani's shrine**: one `shrine` keep-out, 120 × 70, `(1540, 910)`, on the plaza's north side
      facing the fountain.
    - **The dry shaft**: one `shaft` keep-out, 80 × 80, `(1300, 1360)`, on the plaza's south-west, a
      stride from the fountain [charter: "dug beside the fountain"].
    - **The dovecote**: one `dovecote` keep-out, 60 × 60, `(2640, 1150)`, between the east plots.
    - **Water channels** [charter default: "channels running from the fountain ... `water` keep-outs
      where they should block"]: two runs, one west and one east, each a chain of 40 px wide `water`
      keep-outs leaving the plaza's edge at about y 1180–1220 (the water carried under the paving
      from the basin), running out to its side's plots and branching along their near edge. Each run
      is broken by **at least one 120 px crossing gap** so the ground between the huts stays one
      walk. Water keep-outs block walking and shots as every keep-out does.
    - **Date palms**: about **16 `palm` keep-outs** (the Sands' kind, 40 × 40): one at each plaza
      corner, the rest along the channels' banks and round the plots.
11. **Ground patches: ground paint the server never sends** [write-a-spec: the plaza and the plots
    are areas, not points; the Road's roads are the precedent for non-wire ground paint]. A field
    layout gains a list of **ground patches** (`FieldGroundPatch`: a rect and a look), offset by
    `LayStamps` like every other entry. The server never blocks on one, never makes an entity of one
    and never sends one; the client paints them from the golden file (R15). Looks in v1:
    **`paving`** (the plaza) and **`tilled`** (a plot). Every other field lays none, unchanged.
12. **Irrigated plots** [charter: "green irrigated plots"]: four `tilled` ground patches, each about
    520 × 360: two west of the huts (`(200, 700)`, `(200, 1340)`) and two east (`(2480, 700)`,
    `(2480, 1340)`). Crops are dressing (R14). Nothing grows on the plaza.
13. **About seven huts** [charter default: "~7 adobe huts via FS-6J5F3 §C walk-in huts"]: **7**
    buildings of the town building type (FS-6J5F3 §C R19), each **240 × 240** (deep enough that a
    resident at its middle stands out of talk range of every wall, FS-6J5F3 §E R32), ringed round
    the plaza with their doors facing it [write-a-spec: the town looks inward to its spring].
    Starting sites (top-left, door face): `(880, 760)` e (**Old Yessa's**), `(2080, 760)` w
    (**Master Ferrand's**), `(880, 1340)` e, `(2080, 1340)` w, `(1180, 1640)` n, `(1780, 1640)` n,
    `(1960, 360)` s. No furnishing walls (FS-6J5F3 R23).
14. **Dressing entries** (FS-RSRDG §A R9's `FieldDressing`: a look at a point, never an entity, never
    on the wire): **`crops`** in rows over each plot; **`reeds`** along the channels' banks;
    **`scrub`** at the town's rim. **At most 120 dressing entries**, asserted.
15. **A golden file for what the wire does not carry** [charter default: "the FS-RSRDG / FS-W7RM2
    pattern incl. a golden file for non-wire dressing and the client FIELD_SIZE mirror"]: a Go test
    (`ain_veshan_golden_test.go`) writes the town's map size, its ground patches and its dressing
    entries, in its stamps' order, to `game-client/src/render/world/ainVeshan.golden.json`, holds the
    layout to it, and is rerun with `-update` on a deliberate change; never hand-edited. The client's
    `FIELD_SIZE` entry and its golden reader are its mirrors, held to it by vitest. Walls with their
    kinds, the gate, lore objects and residents reach the client on the wire as in every field.
16. **Placement and budgets, all tested** [write-a-spec, the FS-W7RM2 R12–R13 and FS-6J5F3 §D
    pattern]:
    - FS-6J5F3 §D R25–R31 pass over the town (residents on reachable ground, no talking through a
      hut's walls, doors onto open ground, buildings clear of obstacles and of the gate and its
      arrival by 200 px, lore objects reachable, keys unique, the client's lore table mirrored);
    - every lore object, every resident, every hut door and every plot is **reachable on foot** from
      the origin (1600, 240) (a flood fill at 40 px cells with the keep-outs and hut walls blocked,
      FS-W7RM2 R12's test; inside a hut, from its door, FS-6J5F3 R26, R30);
    - no keep-out or hut overlaps the plaza's fountain clear ring (every point of the plaza within
      60 px of the fountain's rect is open ground) [write-a-spec: the fountain is walked all round];
    - **wall budget: at most 120 walls** in the built world (hut walls counted as built), declared in
      `fieldWallBudgets` [write-a-spec: the Forest's 120; today's layout lays about 75];
    - the place lays no spawn of any kind and has an empty creature table (R4).

### §D. Residents (game-service)

17. **Five field residents** (FS-6J5F3 §B: name, appearance, point; talk-only, function `""`, never
    attacked or targeted) [charter default: the five the owner's lore needs]. Ids are frozen map data
    (`npc_ids_test.go`: unique within the world). Starting values:

    | NPC id | Name | Appearance | Point | Where |
    |---|---|---|---|---|
    | `tamsa` | Tamsa | `spring_keeper` | (1740, 1200) | on the plaza, by the fountain's east rim |
    | `kemmat` | Kemmat | `ochre_robe` | (1430, 1400) | beside his dry shaft |
    | `ferrand` | Master Ferrand | `slate_trousers` | (2210, 880) | inside his hut, `(2080, 760)` |
    | `yessa` | Old Yessa | `indigo_robe` | (990, 880) | inside her hut, `(880, 760)` |
    | `nim` | Nim | `sand_robe` | (2600, 1270) | by the dovecote |

    Two of the five live inside huts [charter: "2-3 with a resident inside"]. Master Ferrand wears the
    town folk's existing road clothes (`slate_trousers`): he is an outsider, stranded [write-a-spec:
    the one figure not in desert dress is the one who came from outside].
18. **No monster clearance to keep**: the place lays no spawn points, so FS-6J5F3 R27's
    `ResidentSpawnClearance` and its aggro check hold trivially; the test still runs over the town.
19. **The resident cap rises to eight per field world** [charter default: "lifts FS-6J5F3 R13's
    one-resident cap to at most 8 per world; other fields keep their one"]. This **supersedes
    FS-6J5F3 §B R13** ("at most one resident per field in v1"): a named constant
    **`MaxFieldResidents = 8`** (tuning from here on) replaces the `<= 1` in
    `TestFieldLayouts_AtMostOneTalkOnlyResident`, which keeps its talk-only and named checks. Every
    other field's layout keeps the one resident it lays (content, unchanged). The `FieldLayout`
    comment's "(at most one, FS-6J5F3 §B R13)" follows. The client already draws several residents
    and E already answers the nearest (FS-6J5F3 R7); a client test pins two residents in reach.

### §E. Lore objects (game-service points; client copy)

20. **Six lore objects** (FS-6J5F3 §A: a key and a point on the server; look and line in the client's
    table, `Content: FS-6J5F3`, tone `lore`) [charter default: "5-6 lore objects (fountain
    inscription, Veshani's shrine, the digger's dry shaft, a births ledger with no departures, and
    1-2 more)"; the two more, write-a-spec: the map-maker's chart and the empty dovecote, each a
    detail that agrees with a resident's telling]. Each stands on open ground before its keep-out
    (FS-6J5F3 R2), or inside its hut reachable from the door.

    | Key | Point | Before / in |
    |---|---|---|
    | `veshan_fountain_inscription` | (1600, 1330) | the fountain's south rim |
    | `veshan_shrine` | (1600, 1020) | Veshani's shrine, between it and the fountain |
    | `veshan_dry_shaft` | (1340, 1470) | the dry shaft's south side |
    | `veshan_births_ledger` | (1055, 880) | Old Yessa's hut, between her and the door |
    | `veshan_chart` | (2145, 880) | Master Ferrand's hut, between him and the door |
    | `veshan_dovecote` | (2670, 1250) | the dovecote's south side |

### §F. Lines (content, game-client)

**The tone is strictly subtle** [charter default]: nobody ever says the town should not exist; the
wrongness is only in details (water that never runs low, a cool stone in the sun, a shaft of dry
sand, a ledger with no leavings, a map with a blank, no birds, an elder older than memory, a
stranger who keeps not leaving); **faith in Veshani is the town's answer**. House voice: terse, plain,
FS-RSRDG §H's and FS-T1V3G's lines. All copy is a starting value.

21. **Lore lines** (`fieldLore.ts`, `Content: FS-6J5F3`, tone `lore`). Looks are existing baked sheets
    from groups the town loads (FS-6J5F3 R5), starting picks [write-a-spec: a small marker before its
    keep-out's prop, never a second copy of the prop]:

    | Key | Look | Line |
    |---|---|---|
    | `veshan_fountain_inscription` | `desert_well_stone` | "Words cut in the basin's rim, worn soft by hands: *She asks only to be loved.* The stone is cool, though the sun has been on it all day." |
    | `veshan_shrine` | `desert_stele` | "Veshani's shrine. Fresh petals in her bowl, from a flower you have never seen growing. No one has ever lifted her veil." |
    | `veshan_dry_shaft` | `desert_well_stone`, tinted dark | "A shaft dug a stride from the spring. The tally on its stone says forty feet. At the bottom, dry sand." |
    | `veshan_births_ledger` | `lectern` | "The town's ledger of births, in many hands. Page on page of names. There is no column for those who left." |
    | `veshan_chart` | `crate` | "A map-maker's chart of the Sands, every dune and tomb in a careful hand. Where this town stands, he has drawn nothing. Three times." |
    | `veshan_dovecote` | `barrel` | "A dovecote, swept and whitewashed, a bin of seed full beside it. No feather on the floor. No mark of a nest." |

22. **The residents' tellings** (`fieldResidents.ts`, `Content: FS-6J5F3`; one to six passages each,
    FS-6J5F3 R17; *Go on* / *Farewell*, from the first every time):

    **Tamsa**, role *"Keeper of the Spring"*, facing `w` (the water) [charter: "the priestess who
    keeps the fountain (believes wholly ...)"]:
    1. "Drink, traveller. No one is turned from the spring. Veshani would not have it."
    2. "It has never once run low. Not in my time, nor my mother's, nor hers. She asks only to be loved, and we love her."
    3. "Kemmat dug for the water's root. I let him. Faith that is never tested is only habit."
    4. "You came in by the cleft? Few find it. The ones who do were meant to, I think."
    5. "We do not leave. Why would anyone leave? Everything the heart needs runs here."
    6. "Sit by the water a while. You may find the Sands harder to remember than you would think."

    **Kemmat**, role *"Well-digger"*, facing `w` (his shaft) [charter: "dug beside the fountain and
    found only dry sand"]:
    1. "Mind the shaft. It is deeper than it looks, and there is nothing at the bottom worth falling for."
    2. "Water comes from somewhere. Rock, a seam, a buried river. I have dug in four kingdoms. It always comes from somewhere."
    3. "So I dug a stride from the spring. Forty feet. Sand, then dry sand, then drier sand under that."
    4. "The Keeper says it flows for love of Veshani. I said I would find where love keeps its pipes. She laughed at me. Kindly."
    5. "I have stopped digging. Some nights I sit here and listen for it under the stone. I never hear it."

    **Master Ferrand**, role *"Map-maker"*, facing `w` (his door) [charter: "a stranded map-maker
    whose maps show nothing here"]:
    1. "Mind the papers. That is a season's walking, every sheet."
    2. "I charted the Sands from the Road to the far tombs. Every dune that holds its shape, every stone that will not move."
    3. "Three times I have paced this place out and sighted it on the tombs. Three times I came back with nothing drawn."
    4. "The sums come out the same each time. I must be making the same mistake. I will walk it again tomorrow."
    5. "A season here, I would say. My boots say longer."
    6. "They are kind people. They tell me the way out is the way I came. I am sure it is."

    **Old Yessa**, role *"Eldest of Ain Veshan"*, facing `e` (her door) [charter: "an elder nobody
    remembers arriving (no one's grandmother remembers coming)"]:
    1. "Come in out of the sun, child. Everyone is a child to me. Everyone always has been."
    2. "I keep the ledger. Every birth in Ain Veshan is in it, back to the first page."
    3. "Where did we come from? From the spring, child, like the water. Ask anyone's grandmother. Ask hers."
    4. "The spring was here before the town, and the town before the Sands had a name. So it has always been told."
    5. "You will want to go back out, I expect. They mostly do, at first."

    **Nim**, role *"Child of the spring"*, facing `n` (the dovecote) [charter: "a child who asks why
    birds never come"]:
    1. "Are you from outside? Is it all sand out there? Tamsa says it is all sand."
    2. "Why do birds never come? Master Ferrand says birds go where the water is. We have the most water in the world."
    3. "I put seed out every morning. Nobody eats it. Grandmother Yessa says birds are shy."
    4. "If you see a bird out there, will you tell it about us?"

23. **Ishra's one line** [charter default: "Ishra gains one line hinting at 'water where the dunes
    stand tallest', the only pointer to the town"]. Ishra already tells six passages, FS-6J5F3 R17's
    most (and `fieldResidents.test.ts` holds it), so the line **joins her sixth passage** as two
    closing sentences rather than making a seventh [write-a-spec: the smallest form that keeps R17]:
    6. "North is the Road and the cold country. South is only sand, and sand forgets everything. Some say there is water where the dunes stand tallest. Some say a great many things."
    No other line anywhere names or points to the town. This is an **addition to FS-RSRDG §H.3**,
    recorded here.
24. **NPC names** (`data/npcNames.ts`, the fields' residents): `tamsa` "Tamsa", `kemmat` "Kemmat",
    `ferrand` "Master Ferrand", `yessa` "Old Yessa", `nim` "Nim".

### §G. The look (game-client)

The look is a client constant keyed by field id (`fieldLook.ts`'s pattern), never on the wire.

25. **The field id joins the client's tables** [write-a-spec, FS-W7RM2 R23's pattern]: `FieldId`
    gains `ain_veshan`; `FIELD_SIZE` gains 3200 × 2400 (held to the golden, R15); `FIELD_LOOKS`,
    `SCENE_ART.FieldScene` and `PLACE_CARDS.field` gain their entries. It is an outdoor world
    (`isInteriorField` false), so its gate to the Sands is a road gate (`gateKind`).
26. **`AIN_VESHAN_LOOK`** [charter default: the Sands' re-tinted kit, ADR-0117]:
    - **ground**: the Sands' sun-pale sand (`SANDS_LOOK.ground`), roadless (no dirt laid from its
      gate, as the Sands);
    - **ambient**: the Sands' warm daylight;
    - **no heat shimmer**: the Sands' mist is not laid here [write-a-spec: one more quiet wrongness,
      the air over the town is still];
    - **ground patches** from the golden (R15), laid as `overlay` ground pieces (`GroundOptions.overlay`,
      the Fen's path): `paving` in the town houses' flagstone floor tinted sandstone, `tilled` in the
      outdoor grass family tinted a deep irrigated green (both from `BARROW_HEX` tokens, ADR-0013);
    - **keep-outs dressed by kind** (FS-X2F2H §J R74): `water` the shared water ground at the Sands'
      tint (FS-RSRDG `§Change: Owner review 2026-12-06` OR6), `desert_reeds` at its edge; `palm`
      `desert_palm`; `fountain` `veshan_fountain` playing its `flow` loop (§J R41); `shrine`
      `veshan_shrine`; `shaft` `veshan_shaft`; `dovecote` `veshan_dovecote`; a wall with no kind or
      one the look does not know, `desert_outcrop`. **Stand-ins until baked** [charter: art never
      blocks]: `fountain` draws as `water` (the water ground filling its rect); `shrine` as
      `desert_stele`; `shaft` as `desert_well_stone`; `dovecote` as `desert_obelisk`;
    - **golden dressing** (`goldenDressing`, the Sands' mechanism, from `ainVeshan.golden.json`):
      `crops` flat rows from the resident nature kit (`decal_grass_tuft`, `fern`; the developer's
      pick), `reeds` `desert_reeds`, `scrub` `desert_scrub`;
    - held to the readability floor (field marker outline) against its lit ground, as every look.
27. **The art groups** [write-a-spec]: `SCENE_ART.FieldScene.ain_veshan: ["folk", "desert", "veshan",
    "adobe"]` (and `wilds_sandstone`, §I R40), the bake slices' groups taken over from
    `AWAITING_WORLD_ART` when this line lands.
28. **The place card** (FS-PQ2TW) [write-a-spec]: *"Ain Veshan"* / *"Veshani's spring. It has never
    once run dry."* The Sands' cleft gate's display name is the same title, though it is never drawn
    (§H R38).
29. **The town's north gate** is an ordinary road gate: its signpost reads *"The Ashmar Sands"*
    (`gateSign`), on the town side only. The way out is marked; the way in is not.
30. **Residents are drawn as the town's folk** (FS-6J5F3 R14, `folkLook`) [charter default: "desert
    clothing on the existing folk look (folkLook appearances)"]: `ochre_robe`, `indigo_robe` and
    `sand_robe` resolve to the new desert build's sheet `folk_resident_robe` and its palettes (§J
    R43) with no change to `folkLook`; `slate_trousers` is the town build's existing palette; Tamsa's
    `spring_keeper` is a bespoke sheet (`BESPOKE_FOLK_SHEETS`). Until a sheet is baked the figure is
    the default villager (`folkLook`'s fallback).
31. **Nim is drawn small** [write-a-spec: a child at an adult's height reads wrong in the wrong way]:
    `FieldResidentLines` gains an optional **`scale`** (as the shade's `alpha`, FS-94CK3 §I R48),
    Nim's **0.72**, applied to the figure and its name plate's height; the dialogue bust is cut as
    any resident's. No other resident sets it.
32. **Lore objects and residents' lines** as §F, from the tables named there.
33. **Huts in adobe** [charter default: "re-tinted sandstone/adobe kit (ADR-0117 re-tinted kits)"]:
    a field's huts may name their **house look**: `FIELD_HUTS` (`hutKit.ts`) gains an optional
    `look` (a `TownHouseLook`: wall sheets and roof set), which the field scene passes to
    `townBuildingsOnScene` in place of `townHouseLook` for its huts; a field naming none keeps the
    timber town look, so the Meadows' and the Fen's huts are unchanged. `ain_veshan` names
    **`ADOBE_LOOK`**: the `adobe_` wall sheets and an `adobe_` roof set with no chimney (§J R42),
    stand-in the town's timber sheets and `roof_` set until baked. Its kit is the town's own
    **`VESHAN_HUT_KIT`** from existing sheets (a flat `rug`, a `pot` with the water butt as its
    stand-in, a `stool`), laid against the back wall as every kit is, so the room's middle, where a
    resident stands, and the walk from the door stay clear.
34. **Nearness**: residents, lore objects and the gate come and go as FS-JMQ16 sends them; walls
    arrive whole with the field's `world_entered` (FS-JMQ16 R30d), so the huts and the fountain are
    drawn once on arrival.

### §H. The Sands side (game-client)

35. **The cleft's cliffs** [write-a-spec: "two tall outcrops"; FS-J08ZC already bakes a sandstone
    cliff face that joins into a run]: in `SANDS_LOOK` a `cliff` keep-out is laid as a run of
    **`wild_cliff`** pieces along its rect's long side, standing tall; stand-in `desert_outcrop`
    until `wild_cliff` is baked (I-J08ZC-1). The Sands' look loads `wilds_sandstone` (FS-J08ZC R28).
36. **The heaped dunes** round the cleft draw as every Sands dune does, from the Sands' golden, rewritten
    by §B's change.
37. **Ishra's line** per §F R23.
38. **A hidden gate** [charter default: "no marker"]: a pure client table names the gates drawn with
    nothing, by world and destination; v1 holds one, **`ashmar_sands` → `ain_veshan`**. A hidden gate
    draws **no signpost, no words, no amber ring and no light pool**: `drawGates` skips it. Walking
    into it crosses as any gate does (server-side it is an ordinary gate). The field map (FS-P0HSP)
    is unchanged: it marks the gate only once its cell is charted, as any gate, which records the
    find rather than giving it away; and the cleft, standing well inside the map, opens no edge gap
    on it. Its gate back (the town's north gate) is not hidden (R29). The term is in
    `game-client/CONTEXT.md` ("Hidden gate").

### §I. The wild edge (game-client)

39. **Ain Veshan's wild edge is FS-J08ZC R25's row** [charter default: "sandstone cliffs ringing the
    hollow, palms at their foot"]: a new kit file **`render/world/edgeKits/ain_veshan.ts`** and one
    entry in `render/world/edgeKits/index.ts` (both shaped by I-J08ZC-4): `wild_cliff` (stand-in
    `desert_outcrop`) as a **run on every side**, `desert_palm` at their foot; ground runs on in the
    town's sand. The north gate, on the edge, keeps its opening (FS-J08ZC R14). Nothing here edits
    FS-J08ZC.
40. **Its group**: `wilds_sandstone` joins `SCENE_ART.FieldScene.ain_veshan` (FS-J08ZC R28: "Ain
    Veshan's FS names its own").

### §J. Art (bake tool)

Built in code (ADR-0020, ADR-0021) from `BARROW` tokens through `palette.js`, every sheet with its
`authored:` source, added to the manifest on new groups or appended pages so no existing atlas page
changes its bytes; a contact sheet for each for the end-of-run review; accepted as baked [charter].
Until a world names a group, it waits in `AWAITING_WORLD_ART` (`sceneArt.ts`).

41. **The town's props**, group **`veshan`** (new `models/veshan.js`):
    - **`veshan_fountain`**: a three-tiered round stone basin, about 5 tiles across at its foot, in the
      desert kit's sandstone family, worn smooth at the lip; water spilling from the top bowl into
      each tier below and brimming in the foot basin. Animation **`flow`**: a looped run of about 8
      frames of falling sheets and rippling pools [charter: "baked animated water"]. No light, no
      glow, no sparkle: it is only water that should not be there.
    - **`veshan_shrine`**: a small domed sandstone niche, the veiled figure of Veshani inside, an
      offering bowl of petals and lamp stubs before her.
    - **`veshan_shaft`**: a ring of mud brick round a dark hole, a rope windlass over it, a heap of
      pale dry spoil beside it.
    - **`veshan_dovecote`**: a tall whitewashed mud-brick tower pierced with nesting holes, clean.
42. **The adobe hut kit**, group **`adobe`** [charter default: "re-tinted sandstone/adobe kit"]: the
    town house's pieces re-made in a sun-baked mud-plaster material over the same geometry (ADR-0117:
    a re-tint, not a new model): the back wall and exterior pieces and door heads as the timber set's
    (`adobe_` + each timber piece's name, the same kinds, frame sizes and anchors), and a roof set
    cut as the town's `roof_` pieces in dry palm thatch, prefix `adobe_`, so `planRoof` and
    `planGables` lay it unchanged. Plaster from the sand and ochre end of `BARROW`.
43. **The desert folk**, on appended folk pages (`lib/pack.mjs` `appendPage`, so folk-0 keeps its
    bytes) [charter default: "desert clothing on the existing folk look; a bespoke baked folk sheet
    for the priestess only"]:
    - **`folk_resident_robe`**: a third resident build on the folk rig, an ankle-length robe, a head
      wrap with a tail over the shoulder, a sash and sandals, with three new palettes in
      `FOLK_PALETTES` (appended, so the existing palettes keep their seeds): **`sand`**, **`indigo`**,
      **`ochre`**; idle and walk (`FOLK_ANIMATIONS`). The first palette is the plain clips.
    - **`folk_spring_keeper`** (Tamsa, appearance `spring_keeper`): the robe build re-dressed, an
      undyed pale linen robe, a long head-veil, a cord at the waist in a water tint, a shallow copper
      bowl held in both hands; bespoke, wired in `BESPOKE_FOLK_SHEETS`.

### Supersessions and additions

Records only, written here because this FS's brief writes no other FS. **Wanted** (for the
coordinator's records pass): a pointer stub on each owner, `## Change: Ain Veshan → FS-R1SG7`, on
FS-6J5F3 and on FS-RSRDG.

- **FS-6J5F3 §B R13 is superseded** by §D R19: at most `MaxFieldResidents` (8) residents per field,
  every other field's content unchanged. Its Out of Scope line "More than one resident per field"
  falls with it.
- **FS-RSRDG is added to, not edited**: the Sands' layout gains the cleft (§B R7–R8: `StampCleft`, a
  gate, three `cliff` keep-outs, eight dunes); its golden is rewritten by that change; `SANDS_LOOK`
  gains the `cliff` kind and `wilds_sandstone` (§H R35); Ishra's §H.3 sixth passage gains two
  sentences (§F R23); its gate list gains the cleft gate. FS-RSRDG §A R4's "three doors" and one
  gate stand; this is a fourth gate.
- **FS-J08ZC** is not changed: this FS is the "own FS" its R1, R25 and R28 point to.

## User Stories

1. As a player crossing the Ashmar Sands, I want a place where the dunes stand tallest that rewards walking there, so that the desert hides something.
2. As a player, I want the way into the town to be a cleft with no sign, so that finding it feels like my discovery.
3. As a player who listened to Ishra, I want her hint about water among the tallest dunes to be true on the ground, so that her words were worth hearing.
4. As a player walking into the cleft's end, I want to cross into the town as through any gate, so that I need no key or quest.
5. As a player arriving, I want to see the fountain straight ahead down the open ground, so that the first thing I meet is the miracle.
6. As a player, I want the town to be safe, with no monsters, so that it reads as a place people live.
7. As a player, I want a tiered stone fountain with running water at the plaza's heart, so that the town's centre is unmistakable.
8. As a player, I want to read the fountain's inscription, so that I learn what the town believes.
9. As a player, I want to talk to the Keeper of the Spring and hear her certainty, so that I meet the town's faith first-hand.
10. As a player, I want to meet a well-digger who dug beside the spring and found dry sand, so that I sense the water has no source.
11. As a player, I want to read the tally at the dry shaft, so that the digger's story has a thing I can see.
12. As a player, I want a stranded map-maker whose chart is blank where the town stands, so that I sense the place is missing from the world.
13. As a player, I want to find the map-maker's chart in his hut, so that his words and the object agree.
14. As a player, I want an elder whose answers about where everyone came from are all the spring, so that the town's origin stays a mystery.
15. As a player, I want to read the births ledger and notice it has no column for leaving, so that I find the wrongness myself.
16. As a player, I want a child asking why birds never come, and a full, untouched seed bin by a clean dovecote, so that a small detail unsettles me.
17. As a player, I want to visit Veshani's shrine, so that the goddess the town loves has a place.
18. As a player, I want nobody to tell me the town should not exist, so that I draw the conclusion myself.
19. As a player, I want each resident's telling to start from the beginning each time, so that I can hear it again whole.
20. As a player, I want to walk into adobe huts whose roofs lift, so that the town is a town and not a set.
21. As a player, I want two residents inside their huts, so that going indoors is worth it.
22. As a player, I want E to answer whichever resident or lore object is nearest, so that a busy plaza is easy to use.
23. As a player, I want date palms, green plots and water channels, so that the town looks watered and alive in the sand.
24. As a player, I want the channels to have crossings, so that I can walk the whole town.
25. As a player, I want the townsfolk in desert clothing and the map-maker in road clothes, so that I can tell the outsider at a glance.
26. As a player, I want the child drawn as a child, so that the town has more than adults.
27. As a player, I want sandstone cliffs ringing the town past its edge, so that it feels sunk in a hollow, hidden.
28. As a player leaving, I want the town's gate signposted back to the Sands, so that the way out is plain.
29. As a player in a party, I want to bring my party through the cleft together, so that we find the town as a group.
30. As a player who disconnects in the town, I want to come back home in the town as from any field, so that the town is not a trap.
31. As the owner, I want every name and line in the client's tables, so that I can change the words in one place.
32. As the owner, I want the town's layout held by tests (reachability, doors, budgets, no spawns), so that a hand-laid town cannot quietly break.
33. As the owner, I want the cleft held at least 1800 px from every tomb, so that it is never found on the way to a tomb door.
34. As the owner, I want the fountain, shrine, shaft, dovecote, adobe huts, desert folk and the Keeper baked in code and shown on contact sheets, so that I approve the look without holding up the build.
35. As a developer, I want the town's ground patches and dressing held to a golden the server writes, so that the two sides cannot drift.
36. As a zone designer, I want up to eight residents in a field, so that a settlement can speak with more than one voice.

## Acceptance Criteria

### game-service (Go tests beside the code, `internal/game`)

- [ ] A pod builds an `ain_veshan` channel at boot, 3200 × 2400, from a fixed layout; two channels hold equal but unshared layouts (§A R1–R3).
- [ ] The place lays no spawn point, elite point, camp, patrol, boss, dormant slot, chest or personal container, and its creature table is empty (§A R4).
- [ ] The town's north gate at (1600, 60) takes a player to the Sands' cleft arrival (5240, 3980); the Sands' cleft gate at (5240, 4140) takes a player to the town's arrival (1600, 240); both arrivals lie outside their gates' ranges; the pod's gate check passes (§B R6).
- [ ] `StampCleft` lays two `cliff` flanks and a `cliff` back round its gate point, 100 px clear of it, and eight dunes; the cleft gate stands at least 1800 px from every tomb door; no Sands spawn point within 450 px of its arrival; its arrival is reachable from (3000, 240); the Sands keeps its 150 wall and 160 dressing budgets (§B R7–R8).
- [ ] `fountain`, `shrine`, `shaft`, `dovecote` and `cliff` are `WallDressing` values; the town lays one fountain, one shrine, one shaft, one dovecote, two channel runs of `water` keep-outs with crossing gaps, and about 16 palms (§C R10).
- [ ] `FieldLayout` carries ground patches, offset by `LayStamps`; the town lays one `paving` plaza and four `tilled` plots; no other field lays any; no ground patch is an entity or on the wire (§C R9, R11–R12).
- [ ] Seven 240 × 240 huts stand with their doors facing the plaza, walled by the hub's own cut; `hub_town_golden_test.go` passes without `-update` (§C R13).
- [ ] At most 120 dressing entries; at most 120 walls in the built world, declared in `fieldWallBudgets` (§C R14, R16).
- [ ] `TestAinVeshan_MatchesTheGolden` holds the layout to `ainVeshan.golden.json` (map size, ground patches, dressing); `-update` rewrites it (§C R15).
- [ ] FS-6J5F3 §D R25–R31 pass over the town; every lore object, resident, hut door and plot is reachable from (1600, 240); the fountain's 60 px ring is open ground (§C R16).
- [ ] Five residents stand at §D R17's points with their ids, names and appearances, talk-only; NPC ids unique in the world (§D R17).
- [ ] `MaxFieldResidents` is 8; every field lays at most that many residents; every other field still lays exactly the one it did (§D R19).
- [ ] Six lore objects stand with §E R20's keys, two of them inside their huts and reachable from the doors (§E R20).
- [ ] `make test` (and `make lint`, `make check`) green in `game-server/game-service`.

### game-client (vitest)

- [ ] `FieldId` has `ain_veshan`; `FIELD_SIZE` is 3200 × 2400 and matches the golden; `FIELD_LOOKS`, `SCENE_ART.FieldScene` and `PLACE_CARDS.field` have their entries; the place card reads §G R28 (§G R25, R27–R28).
- [ ] `AIN_VESHAN_LOOK`: the Sands' sand and daylight, no mist, roadless; the golden's `paving` and `tilled` patches painted as overlay; keep-outs dressed by kind, each new kind with its stand-in when its sheet is missing; the golden's dressing drawn by look (§G R26).
- [ ] The fountain plays `flow` once `veshan_fountain` is baked, and draws as water before (§G R26).
- [ ] The town's huts draw in `ADOBE_LOOK` with `VESHAN_HUT_KIT`; the Meadows' and the Fen's huts draw exactly as before (§G R33).
- [ ] Every §F R21 key resolves to its look and line; the lore mirror test holds the six keys; each §F R22 resident has its role, facing and passages (one to six); Nim draws at 0.72; Ishra's sixth passage reads §F R23 and she still has six (§F R21–R24, §G R31).
- [ ] With two residents in reach E opens the nearest one's telling (§D R19).
- [ ] A hidden gate (`ashmar_sands` → `ain_veshan`) draws no signpost, no words, no ring and no pool; every other gate draws as before; the Sands' field map opens no edge gap for it (§H R38).
- [ ] A `cliff` keep-out in the Sands draws as a run of `wild_cliff`, or `desert_outcrop` before it is baked (§H R35).
- [ ] `edgeKits/ain_veshan.ts` is registered in `edgeKits/index.ts` and matches FS-J08ZC R25's row; `wilds_sandstone` is in the town's `SCENE_ART` line (§I R39–R40).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

### Art (bake tool tests; owner review after, never blocking)

- [ ] `veshan_fountain` (with `flow`), `veshan_shrine`, `veshan_shaft`, `veshan_dovecote` on group `veshan`; the `adobe_` wall pieces and roof set on group `adobe`, cut as the timber set's; `folk_resident_robe` (palettes `sand`, `indigo`, `ochre`) and `folk_spring_keeper` on appended folk pages; every sheet with its `authored:` source; no existing atlas page changes its bytes (§J R41–R43).
- [ ] Contact sheets of the props, the adobe hut and the folk exist and their paths are reported.

## Edge States

- **Arriving in an empty town:** it wakes (ADR-0115); nothing needs filling, since it has no spawns.
- **The pair not yet landed:** the town is built with no gates and no one can reach it; the Sands has no cleft gate yet (the cleft's cliffs may already stand).
- **A client that does not know `ain_veshan`** (a server ahead of the client): the Sands' cleft gate is a gate to an unnamed field, so `gateSign` gives no words and it draws its amber ring (FS-JMQ16 D2), and the town draws as the Meadows. Shipping the client with the server avoids it.
- **Walking into the cleft by chance:** the player crosses; the place card says where they are.
- **Dying in the town:** cannot happen (no monsters, ADR-0130). A player who died in the Sands respawns at their way in there, as ever; the town is never a way in for the Sands.
- **Way in after crossing:** a player who came in through the cleft has the town's north gate arrival as their way in here, and the cleft arrival as theirs in the Sands once they go back.
- **Disconnect in the town:** the journey settles; home in the hub on reconnect (ADR-0114).
- **Two players at one gate:** they share the arrival point (FS-JMQ16).
- **Several residents and a lore object in reach** (the plaza is close-packed): the nearest answers (FS-6J5F3 R7); a mashed E never stacks a line (R9).
- **Talking while another player stands in the hut door:** nothing changes; the card closes only on its own rules (FS-6J5F3 R18).
- **A hut's roof on, the player outside:** Old Yessa and Master Ferrand, their lore objects and their plates are hidden, as any occupant (FS-6J5F3 R22).
- **A sheet missing** (`veshan`, `adobe`, the robe build, the Keeper, `wild_cliff`): each draws its named stand-in; play is unaffected. A resident with no sheet is the default villager.
- **Reduced motion:** the fountain shows `flow`'s first frame, as the client's other looping props do under it.
- **A party enters through the hidden gate:** each member crosses on their own step into it, as at any gate.
- **Nearness:** residents and lore objects beyond the interest radius are not sent; walls arrive whole on arrival (FS-JMQ16 R30d).

## Out of Scope

- Any effect of the fountain: healing, buffs, drinking, refilling, a light or a sound [charter].
- Shops, a stash, quests or a notice board in the town; residents with memory or choices [charter].
- Music and new sound effects, the fountain's included [charter].
- Interiors beyond FS-6J5F3's walk-in huts; multi-room houses; furnishings that collide [charter].
- Monsters, elites, bosses or any fight in the town; a level band.
- A second way in, a marker, a map pin or a quest that points to the town; any line beyond Ishra's that names it.
- Explaining the town: the lore stays unresolved by design.
- Wild-edge mechanics (FS-J08ZC); changing any other field's residents, lines or huts.
- A per-resident idle beyond facing (FS-6J5F3 R14); a child rig (Nim is the robe build scaled).
