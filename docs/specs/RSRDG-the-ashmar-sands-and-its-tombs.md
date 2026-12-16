# FS-RSRDG: The Ashmar Sands and its tombs

> Status: shipped · SPECIFICATION.md: `game-server/game-service/SPECIFICATION.md` "### Field worlds" → "The Ashmar Sands and its tombs"; `game-client/SPECIFICATION.md` "### Field worlds" → "The Ashmar Sands and tomb look and creatures" → this FS · Builds on: [FS-JMQ16](JMQ16-linked-field-worlds-and-interiors.md) (gates between fields, door gates, interior worlds, stairs, the way in, sleep, nearness culling, the interior look), [FS-THHST](THHST-placed-enemy-behaviours.md) (dormant monsters, field bosses), [FS-6J5F3](6J5F3-field-lore-and-residents.md) (lore objects, field residents), [FS-W7RM2](W7RM2-the-wayfarers-road.md) (the Road's south gate), [FS-3QHQZ](3QHQZ-forlorn-forest-and-branching-trails.md) (zombie and ghost sheets re-toned here), [FS-X2CMM](X2CMM-class-books.md) `§Change: The archer's wolf` (the archer's wolf, re-proportioned here), [FS-8RBQY](8RBQY-tower-interior-run-look.md) (masonry walls, tower ambient, fixed-light budget), [FS-9PN7X](9PN7X-building-exteriors-and-indoor-blackout.md) (indoor dark), [FS-C8VM7](C8VM7-tiered-enemy-roster-and-floor-pools.md) §H (re-toned variants) · Related ADRs: [ADR-0113](../adr/0113-interiors-and-floors-outside-the-spire-are-field-worlds-joined-by-gates.md), [ADR-0114](../adr/0114-a-field-journey-settles-once-when-the-player-leaves-the-linked-fields.md), [ADR-0115](../adr/0115-an-empty-field-channel-stays-built-but-does-not-tick.md), [ADR-0116](../adr/0116-climate-follows-the-compass-south-is-hot-north-is-cold.md) (south is hot), [ADR-0117](../adr/0117-new-field-zones-are-hand-laid-from-reusable-stamps-and-re-tinted-kits-not-generated.md) (hand-laid from stamps), [ADR-0020](../adr/0020-game-canvas-art-is-pre-rendered-3d-baked-to-isometric-sprites.md), [ADR-0021](../adr/0021-characters-are-authored-in-code-not-sourced.md), [ADR-0013](../adr/0013-client-styling-is-token-only-and-the-fence-must-be-watched-to-fail.md) · Art SSOT: [`game-client/docs/design-guideline.md`](../../game-client/docs/design-guideline.md)

> Promoted `--from-thread` on 2026-12-05 from the draft's scoping notes, under the
> `areas-development` charter the owner approved whole ("make all decisions from here on
> yourself, build it, only escalate for big problems"). No interview was held. Provenance:
> **[user]** the owner's call, **[agent, accepted]** proposed and accepted in the session,
> **[charter default]** decided under the charter, **[write-a-spec default]** a gap this promotion
> filled at acceptance-criteria level, with its reason. Every slice is agent lane [user], game-service
> included. Names (the Ashmar Sands, the three tombs, the three kings, Ishra) are working titles
> [user]: ids are never shown, and every display name lives client-side, so a rename is a copy
> change. Code citations are against `d9ffb76c` (`feat/areas-development`).
>
> FS-JMQ16, FS-THHST, FS-6J5F3 and FS-W7RM2 were promoted in parallel with this FS and are read as
> their work orders stand: gates, doors and stairs are FS-JMQ16 §A–§B; dormant slots and boss points
> FS-THHST §E–§F; lore objects and residents FS-6J5F3 §A–§B; keep-out kinds and the layout golden
> file FS-W7RM2 R10, R14. This FS consumes those shapes and never defines a second one. Every
> number here is a starting value (tuning), named once in code.
>
> Finished in a second pass the same day (the first was cut off mid-edit): Acceptance Criteria,
> Edge States and Out of Scope rewritten to match the Requirements. Three alignments with the
> sibling work orders, none re-deciding an owner's call: a keep-out's kind rides the wall's
> existing optional `dressing` on the wire (FS-X2F2H §J R73, the shape FS-W7RM2 R10 and R30 use),
> so the golden files hold only what the wire does not carry (§A R9); the Sands and each tomb
> level name a **reachability origin** for the placement tests, as FS-W7RM2 R12 does for a place
> with no hub gate (§A R8, §B R13); and a wake call that lands with nobody to wake it for is
> defined (§D R29).
>
> **Amended 2026-12-06 [charter cleanup, records only]:** R5's clearance figure, the stun-during-
> the-wake-call ruling, the Sands' arrival-card line, and cites of FS-JMQ16's struck per-wall rule
> (R35) are brought up to what was built, and R37's two lower-hall names are shortened to fit the
> minimap's name plate. See "Amendment 2026-12-06" at the end of Requirements.

## Summary

Take the Wayfarers' Road south and the world turns to sand. The **Ashmar Sands** is a wide, hot,
roadless desert: dunes as far as the eye goes, sandstone outcrops, bleached bones, half-buried
statues and carved stelae that tell a dead kingdom's story to anyone who stops to read them. Sun-
dried husks, jackals and dust ghosts roam it, few and far apart. At an oasis near the gate, Ishra the
lantern-bearer keeps a lamp lit and talks to whoever sits in her shade.

Far apart across the sand stand three **tombs**, each a sunken doorway in a sandstone mastaba. Inside
they are dark: narrow corridors opening onto burial chambers, a brazier here and there, the player's
own small light, and sarcophagi. Most mummies lie dormant in those sarcophagi and climb out when a
player comes near. In each tomb's deepest chamber a named **mummy-king** waits. Wound it to half
and it cries out, and every sleeping sarcophagus in its chamber opens at once.

## Bounds

1. **game-service and game-client only** [user]. No HTTP endpoint, no RPC, no DB migration. One
   WebSocket addition (charter Bounds allows it): the monster ability kind `wake_court` (§D′ R31).
   Keep-out kinds are new values of the wall's existing optional `dressing` (FS-X2F2H §J R73),
   not a new field; non-blocking dressing reaches the client through golden files, never the wire
   (§A R9). Nothing under
   `internal/matchmaker` or `internal/match_queue` changes.
2. **No mechanism is defined here** that FS-JMQ16, FS-THHST or FS-6J5F3 owns: this FS is zone data
   (places, layouts, stamps, creature sheets, lines) plus the zone's look and art.
3. **Art is built in code in the bake tool** (ADR-0020, ADR-0021), never sourced. **Art never blocks
   the chain** [charter]: every creature and prop has a draw path before its sheet is baked (the art
   loader's stand-in), and the owner reviews contact sheets after.
4. **Climate is theme only** [user] (ADR-0116): no heat damage, no thirst, no stat or speed change.

## Requirements

### §A. The Ashmar Sands (game-service)

1. **The place.** A new field `ashmar_sands` (`FieldAshmarSands`), a hand-laid `FieldPlace`
   (`field_place.go`'s type) built at boot on every pod as one more field (ADR-0030), **6000 × 4800
   px** [charter default]. Levels **12–16**, drop factor **0.65** of the Spire's row, respawn **90 s**
   [charter default], the field stat factor (`FieldStatFactor`), elites rolled at the Spire's floor-1
   chance (`FieldEliteRolled`), elite prefixes "Sunbaked", "Old", "Great" [write-a-spec default:
   the field list with a desert word in place of "Scarred"].
2. **Hand-laid from stamps** (ADR-0117). The layout is composed from reusable desert stamps, each a
   function of an origin that returns its keep-outs (each with a kind), spawn points, dressing and lore
   objects offset to that origin. Stamps: **dune cluster** (1–2 sandstone outcrops, up to 2 spawn
   points, dune dressing),
   **outcrop** (a rock group), **bone field** (bleached bones, one lore object in some placements),
   **statue** (a half-buried statue, a lore object), **obelisk** (an obelisk and its stele, a lore
   object), **mastaba** (a tomb entrance: the mastaba's keep-out with a door gate at its sunken
   doorway, a stele before it), **oasis** (a pool keep-out, palms, the resident's spot). The same
   dune-cluster stamp is placed many times [user: "easy to model and copy paste"]. The stamp type is
   the shared one ADR-0117 calls for: if a sibling zone lands it first, this FS uses it; never a
   second copy.
3. **No roads** [user]. Nothing marks a path: the ground is one open sand, the tombs found by
   walking and by Ishra's directions (§H).
4. **Gates.** Through FS-JMQ16's gates (§A R1: each a point, a range, a destination field id and an
   arrival point in its own world; R4's boot check: every field→field gate has its gate back):
   - the **north gate** at (3000, 60), to `wayfarers_road`, paired with the Road's **south gate**
     (FS-W7RM2 §B R5–R6). The pair lands in **one change**, the Road's gate and its arrival point
     placed as FS-W7RM2 lays them; the Sands' own arrival point for it is **(3000, 240)**, outside
     the north gate's range;
   - three **doors**, one at each mastaba's doorway, to each tomb's first level (§B R12): the **Tomb
     of the Veiled Queen** in the west at (900, 2700), the **Tomb of the Scribe-Priest** in the east
     at (5100, 2300), the **Tomb of the Nine Kings** far south at (3000, 4500) [charter default:
     "three tomb entrances spread far apart"]. Each door's arrival point (where a player leaving that
     tomb stands) is 160 px south of its doorway, outside the door's range. Each door lands in the
     same change as its tomb's door back (R4).
   The Sands has **no hub gate**: it is reached only through the Road [user, FS-JMQ16 zone graph].
   Until its north gate lands, the Sands is built with no gates (legal under FS-JMQ16 R4, as the
   Road's place first registers).
5. **The oasis.** About (3000, 1300), well inside the first stretch of sand from the north gate: a
   pool (keep-out), a ring of palms, and **Ishra the lantern-bearer**, the zone's field resident
   (FS-6J5F3 §B), standing at a fixed spot on the pool's south bank. No spawn point lies within
   **500 px** of the oasis centre [write-a-spec default: above FS-6J5F3 R27's
   `ResidentSpawnClearance` (~~400~~ 450, raised for the Road's bandit archer, I-W7RM2-9;
   corrected 2026-12-06), which the Sands' longest aggro (the dust ghost's 300 + 80) also
   satisfies].
6. **Lore objects.** Ten placed lore objects (FS-6J5F3 §A: a key and a point in the layout), their
   keys and lines in §H.1: a gate stele, two statues, an obelisk, two bone fields, the oasis
   well-stone, and one stele before each tomb. Each stands on a keep-out laid with it where the
   prop should block (FS-6J5F3 R2), and passes FS-6J5F3 §D's placement rules.
7. **Creatures** [user: reuse with desert colourings]. The creature table is **sun-dried husk**
   weight 5, **jackal** weight 3, **dust ghost** weight 2 (§C). **Few, spread out** [user]: **28
   spawn points** [write-a-spec default: the Meadows' 12 points per 2 Mpx would give ~170; the
   owner's "few" and FS-THHST's "not swarmed" keep it near one per Mpx], at least **350 px** apart,
   none within **450 px** of the north gate's arrival point or any tomb door's arrival point.
8. **Wall budget.** The Sands' keep-outs number **at most 150**, asserted by a test, as the Forest's
   120 is (FS-JMQ16 R30). Dunes are dressing, never keep-outs: the sand is walked over; only rock,
   stone, statues, the mastabas and water block. Every arrival point, lore object, the resident and
   every door is **reachable on foot** from the north gate's arrival point (a flood fill at 40 px
   cells with the keep-outs blocked, FS-W7RM2 R12's test) [write-a-spec default]. The Sands has no
   hub gate, so its place names that arrival point, **(3000, 240)**, as its **reachability
   origin** (FS-W7RM2 R12's field), which FS-6J5F3 R25 and R30's placement tests flood from. It is
   the origin before the north gate lands too (the Sands first builds gateless, R4).
9. **Keep-out kinds, dressing and the golden file** [write-a-spec default, FS-W7RM2 R10 and R14's
   pattern, so every hand-laid zone reaches the client one way]. Each keep-out in the layout names
   its **kind** as FS-X2F2H §J R73 lets it (the optional `dressing` on its wall in the state
   broadcast; the server's rules never read it): in the Sands `outcrop`, `statue`, `obelisk`,
   `stele`, `mastaba`, `water`, `palm`; in the tombs `wall`, `brazier`, `sarcophagus` (a dressing
   sarcophagus, no monster in it), `canopic`, `rubble`. The layout also carries **dressing**:
   non-blocking `{x, y, look}` entries the server ignores entirely (no entity, never on the wire):
   `dune`, `dune_ripple`, `bones`, `scrub`, `reeds` in the Sands; `gold`, `urn`, `glyph_panel`,
   `sarcophagus_open` in the tombs. **A golden file holds what the wire does not carry**: a Go test
   writes each world's map size and its dressing entries to a golden file under
   `game-client/src/render/world/` (`ashmarSands.golden.json`, `tombs.golden.json` keyed by field
   id), holds the layout to it, and is rerun with `-update` on a deliberate change; it is never
   hand-edited. The client's `FIELD_SIZE` entries are its mirrors, held to it by vitest. Walls with
   their kinds, gates, lore objects, the resident, dormant props and monsters reach the client on
   the wire as in every field. Reason: the dunes, bones and gold must lie where the stamp put them,
   and the server's layout is the one source of truth. At most **160 dressing entries** in the
   Sands and **60** per tomb level, asserted.

### §B. The three tombs (game-service)

10. **Five interior worlds** [user: 3 tombs; charter default: their levels], each an interior field
    world (ADR-0113, FS-JMQ16), **1800 × 1400 px** per level [charter default]:

    | Field id | Tomb, level | Levels | Holds the king |
    |---|---|---|---|
    | `tomb_veiled_queen` | Veiled Queen, the one level | 16–17 | Sethra the Veiled |
    | `tomb_scribe_priest_1` | Scribe-Priest, upper | 16–17 | no |
    | `tomb_scribe_priest_2` | Scribe-Priest, lower | 17–18 | Ombrel the Scribe-Priest |
    | `tomb_nine_kings_1` | Nine Kings, upper | 18–19 | no |
    | `tomb_nine_kings_2` | Nine Kings, lower | 18–19 | Hakar, First of the Nine |

    Every tomb world: drop factor **0.75**, respawn **240 s**, kings **20** with a **15 min**
    respawn [charter default], the field stat factor, elites rolled at the floor-1 chance, elite
    prefixes "Gilded", "Ancient", "Hollow-eyed" [write-a-spec default].
11. **Hand-laid from tomb stamps** [user: "make them from scratch, not like spires"; ADR-0117]. Fixed
    layouts, never generated, composed from a **tomb kit** of stamps: **corridor** (straight, 140 px
    wide between 40 px walls [write-a-spec default: two bodies pass, monster navigation fits]),
    **corridor turn** (L), **entrance hall** (the way in and out), **burial chamber** (small ~420 ×
    320, large ~560 × 440: dormant sarcophagi, a brazier, a lore object or canopic jars), **side
    chamber** (~260 × 220: a container, an urn), **collapsed passage** (a corridor stub ending in
    rubble), **stair landing** (stairs down or up), **king's chamber** (~720 × 560: the boss spawn
    point, its dormant sarcophagi, two braziers). Narrow corridors open onto chambers [charter
    default]. Each level is laid so the way from its way in to its stairs or king's chamber passes
    at least two burial chambers.
12. **Gates in the tombs** (FS-JMQ16 door gates and stairs). Each first level's entrance hall holds a
    **door** back to the Sands, arriving at that mastaba's arrival point (§A R4); a player entering
    from the Sands arrives inside the hall, outside the door's range. A two-level tomb's upper level
    holds **stairs down** to its lower level's stair landing; the lower level holds **stairs up**,
    arriving beside the stairs down. A fallen player respawns at the way in of the world they fell in
    (FS-JMQ16): in a lower level, its stair landing.
13. **Wall budget and reach.** Each tomb level's keep-outs number **at most 120**, asserted per
    world (FS-JMQ16). Each level names its way-in arrival point (the entrance hall's, or the stair
    landing's on a lower level) as its **reachability origin** (§A R8), and every gate, arrival
    point, container point, lore object, dormant slot and the boss point is reachable on foot from
    it by the same 40 px flood fill [write-a-spec default].
14. **Population per level** [write-a-spec default, within "carefully placed" (FS-THHST)]:
    **3–5 awake mummies** holding posts in corridors and chamber mouths; **6–10 dormant slots**
    (FS-THHST §E R18: prop `sarcophagus`, the default 180 px wake radius) in burial chambers; **1–2
    elite spawn points** (always elite) guarding the way to the stairs or the king's chamber. The
    creature table inside is the **mummy** only. A king's level adds the **boss point** (FS-THHST
    §F R24) and **4–6 dormant slots inside the king's chamber**. No spawn point or dormant slot
    stands within **400 px** of a level's way-in arrival point.
15. **Containers** [charter default]. **3–4 container points per level**, in side chambers, rolled as
    every field container is (sack at `SackShare`, else chest), closed and empty until first opened,
    restocking **600 s** after first opened [write-a-spec default: the Forest's 300 s doubled, as
    the tomb's respawn is longer than the Sands']. The client draws a sack in a tomb as a burial urn
    (§E R38); the server's kinds do not change.
16. **The king's chamber.** Each boss point's **chamber** (FS-THHST R24: a centre and a radius) is
    centred on its king's chamber stamp with radius **420 px** [write-a-spec default: covers the
    ~720 × 560 room; FS-THHST's 600 default would reach through the walls]. The chamber is the
    king's tether (FS-THHST §C) and the reach of its wake call (§D R26). Asserted: the dormant slots
    within a king's chamber radius are exactly the 4–6 laid in its chamber stamp.
17. **Dressing and lore in the tombs.** Each level's stamps lay its keep-out kinds and dressing (§A
    R9): braziers (§E R34's light budget: at most **6 per level**, one per burial chamber, two in
    the king's chamber, one in the entrance hall, none in corridors), dressing sarcophagi (no
    monster in them), canopic jars, urns, gold heaps, rubble, glyph panels. Ten lore objects across the five levels,
    two per level (§H.2).

### §C. Desert creatures (game-service)

Three new archetypes with their own ids and sheets [charter default: "baked re-tint variants, new
archetype ids with their own sheets"], so the client can draw each with its own sheet and a later
retune never moves the Forest:

18. **Sun-dried husk** (`sun_husk`, name "Husk"): the zombie's sheet under its own name, as the Barrow
    Thrall is (`monster_tuning.go`): HP 70, damage 9, interval 1.4, wind-up 0.5, range 45, speed 100,
    defense 5, MR 1, aggro 240, leash 480.
19. **Jackal** (`jackal`, name "Jackal"): a quick, frail beast [write-a-spec default: no grave-hound
    sheet exists in game-service, so it gets its own]: HP 34, damage 7, interval 0.9, wind-up 0.3,
    range 45, speed 170, defense 1, MR 0, aggro 260, leash 520.
20. **Dust ghost** (`dust_ghost`, name "Dust Ghost"): the ghost's sheet under its own name: HP 30,
    damage 8, interval 0.9, wind-up 0.3, range 50, speed 175, defense 0, MR 8, aggro 300, leash 560.
21. **Drops and experience.** Each drops as the ghoul (`FieldDropsAs`, X2F2H D23: fodder drops as
    fodder). Kill experience by the C8VM7 §E R33 rule (the ghoul's base × its HP over the ghoul's 40,
    or the base of the sheet it copies): husk 15 (the zombie's), jackal 9, dust ghost 20 (the
    ghost's).

### §D. Mummies and the mummy-kings (game-service)

22. **The mummy** (`mummy`, name "Mummy") [user: a new enemy type]: slow and sturdy, a grasping two-
    hand attack [charter default]: HP 110, damage 13, interval 1.6, wind-up 0.6, range 50, speed 85,
    defense 8, MR 3, aggro 220, leash 480. No special ability. Drops as the troll [write-a-spec
    default: its sheet sits in the brute band, above the zombie's 70 HP]. Kill experience 28 (the
    ghoul's base × 110 / 40, rounded).
23. **The elite mummy** is any elite mummy: the Spire's elite multipliers, a prefix from §B R10, and
    the gilded look client-side (§F). No separate archetype.
24. **Awake and dormant** [user: "the mummy that comes out of a sarcophagus"]. A mummy on a standard or
    elite point stands awake at its post. A mummy in a dormant slot is FS-THHST §E's: no monster
    exists until a player in play comes within the wake radius; then it rises (`rise`, 1.2 s) and
    fights, its sarcophagus its home; when it dies the slot is occupied again after the tomb's
    respawn delay [charter default].
25. **The mummy-king** (`mummy_king`) [user: a boss per tomb]: one archetype on three FS-THHST boss
    points, each naming its king outright (R24): **Sethra the Veiled** (`tomb_veiled_queen`),
    **Ombrel the Scribe-Priest** (`tomb_scribe_priest_2`), **Hakar, First of the Nine**
    (`tomb_nine_kings_2`); level **20**, respawn **15 min** (`FieldBossRespawnDelay`), the chamber of
    §B R16. Its HP and damage are FS-THHST R25's champion promotion at level 20 (never authored
    here); its sheet gives the rest [write-a-spec default]: interval 1.8, wind-up 0.7, range 70,
    speed 90, defense 14, MR 10, aggro 300. Loot and XP are FS-THHST R26's boss rows; its kill
    experience base is the mummy's 28 [write-a-spec default: the boss multiplier does the rest, as
    the Demon's 25 does].
26. **The wake call** [charter default: the king's signature move]. The first time in an engagement the
    king's HP falls to **half or below**, it starts a **wake call**: a monster ability of a new kind
    `wake_court` (§D′ R31) with a **1.0 s** wind-up during which it does not move or attack. When the
    wind-up ends, it wakes every dormant slot within its chamber (§B R16) **that is occupied at that
    moment**, through FS-THHST §E R20's seam, on the king's current target as the waker: each rises
    as if a player had walked up. It deals no damage.
27. **Skips** [charter edge case]. The call never touches a slot that is unoccupied: its mummy is
    already up (rising, fighting, leashing) or dead (waiting on its respawn); the seam skips it. A woken chamber's
    sarcophagi return dormant on their own respawn, each on its own timer [charter edge case].
28. **Re-arm.** The call fires **once per engagement**: a king that resets (FS-THHST §C R13: full
    health, its wind-up dropped) is armed again, and a second call wakes only those sarcophagi that have respawned
    dormant since. A king that dies is armed on its respawn.
29. **Interrupted.** If the king dies during the wind-up, the call does not land. Stuns and other
    controls apply to the wind-up as to any monster ability's (C8VM7 §B); *recorded 2026-12-06:* a
    stun that breaks the wind-up spends the call for the engagement (it re-arms only on a reset or
    respawn, R28). If the king's target has
    fallen or left by the landing, the waker is the nearest player in play inside the chamber; with
    none, the call wakes nothing and the king is armed again, as for a call that never landed
    [write-a-spec default: the seam needs a waker, and a call spent on an empty room would leave
    the next party a king with no turn].
30. **A fallen player wakes nothing** (FS-THHST): neither a dormant mummy's wake radius nor the
    call's trigger counts a fallen player; the call counts only damage taken.

### §D′. The wire

31. **`wake_court`** is added to the monster ability kinds (`components/monster_ability.go`), with
    a new shape `call` that lands no hit and is never chosen by range [write-a-spec default: FS-THHST
    R29 leaves signature moves to the zone]. The monster's existing action and ability fields carry
    it, so the client sees `ability` with kind `wake_court` during the wind-up. No other wire change:
    dormant slots are FS-THHST's `dormant_props`, lore objects FS-6J5F3's `seal_pieces` entries.

### §E. The Sands and tomb look (game-client)

The look is a client constant keyed by field id (`src/render/world/fieldLook.ts`'s pattern), never on
the wire.

32. **The Sands look** (`FIELD_LOOKS.ashmar_sands`) [user: hot, barren, mostly the same throughout]:
    - **ground**: the outdoor family's sheets tinted to sun-pale sand (vellum toward amber-bright),
      lifted so the ground reads bright; no trodden trails (§A R3);
    - **ambient**: a hot, bright daylight, warmer and at least as light as the Meadows' (asserted:
      its relative luminance ≥ the Meadows' ambient's) [charter default: "warm, bright ambient"];
    - **keep-outs dressed by kind**, read from each wall's `dressing` ~~as it arrives~~ (FS-X2F2H §J
      R74, ~~FS-JMQ16 R35~~ FS-JMQ16 R35b, cite corrected 2026-12-06: walls arrive whole in the
      field's `world_entered`; FS-W7RM2 R30's pattern): `outcrop` the baked rock tinted sandstone,
      `statue`, `obelisk`, `stele`, `mastaba`, `palm` their desert-kit props, `water` the oasis pool
      (the shared water ground, FS-W7RM2 R26, whichever zone bakes it first). A wall with no kind,
      or a kind the look does not know, draws as a sandstone outcrop;
    - **dressing** drawn at the golden's points by look (§A R9): dunes and ripples low and walk-over
      (under bodies), bones, scrub, reeds;
    - **lore objects' looks** (FS-6J5F3 R5's table, by key): the desert kit's stele, statue and
      obelisk, the bleached bones, a well-stone (the stele, squat);
    - **heat shimmer**: the existing mist layer (`MistLook`) recoloured a pale warm haze, low alpha,
      quicker drift [charter default: optional polish; it costs one look entry, so it ships];
    - **beyond**: a pale, sun-bleached sand haze past the map's edge (FS-KSD6K);
    - every colour from `BARROW_HEX` tokens (ADR-0013), and the look held to the readability floor
      against its own lit ground (field marker outline), as every field look is.
33. **The tomb look** (one entry for all five tomb ids) [user: "dark and mysterious is important";
    "interiors needn't be drastically different"]: an interior look (FS-JMQ16 R34: dark, the player's
    own light, a black edge, no mist) with the **tomb kit**: keep-outs whose `dressing` is `wall`
    (or that carry none) drawn as
    **sandstone-block wall pieces** cut to the wall's rect, as the run cuts its walls into masonry
    pieces (`walls.ts`, `WallSheets`), carved glyph panels among the pieces; `brazier`, `sarcophagus`,
    `canopic`, `rubble` keep-outs as their props; the floor is the tower ground tinted to sandstone
    flags. No roofs, no Indoor/Outdoor label. Outside a tomb nothing is drawn (ADR-0113). FS-JMQ16
    draws an interior's keep-outs as placeholder blocks; drawing a keep-out as cut masonry is this
    look's work [write-a-spec default], built as a wall-sheet option any interior look may name, so
    Castle Varnhold (FS-94CK3) names its own sheets rather than a second cutter.
34. **The light budget** (tombs) [user: "very dark"; charter default: low ambient, sparse braziers,
    a small light round the player]:
    - **ambient** `TOMB_AMBIENT`, in place of FS-JMQ16 R34's tower ambient: the tower's cold dark
      sunk further toward pitch, with a faint warm
      sandstone undertone so a tomb never reads as the Spire. Asserted: relative luminance **at most
      60 %** of `TOWER_AMBIENT`'s. Never lifted for readability: hostile markers carry it above the
      light-map (FS-8RBQY §B.7);
    - **the player's light**: the carried torch at **radius 180 px** in a tomb (260 elsewhere), its
      colour, intensity and flicker unchanged. A look value, never a rule: what anyone can see or hit
      does not change (CONTEXT.md "Light source");
    - **braziers**: each `brazier` keep-out is a fixed light (the brazier prop's flame), radius **200**, amber, flicker 0.6, at
      most 6 per level (§B R17);
    - **interactable pools**: each container and each lore object stands in the faint interactable
      pool (`interactablePool`), so a coffer or a glyph panel never sinks into the dark;
    - **gate pools**: each door and stairs stands in its pool, never dropped;
    - **cap**: at most **12 fixed lights** stamped per tomb level (`FIXED_LIGHT_CAP`'s rule at a tomb
      value), counted over the level as its walls, containers, lore objects and gates arrive
      (~~FS-JMQ16 R35~~: a light is stamped with the thing that casts it; corrected 2026-12-06: the
      walls, braziers among them, arrive whole on entry, FS-JMQ16 R30d, the rest as they are sent); past it, braziers drop
      first, then interactable pools; gate pools never;
    - **gold glints**: `gold` dressing twinkles (a small sparkle drawn above the light-map, as a
      flame's halo is), and casts **no** pool: a glint in the dark, not a light;
    - corridors carry no fixed light at all: between chambers the player's own light is the only one.
35. **Sarcophagi.** A `dormant_props` entry with prop `sarcophagus` (FS-THHST R23) draws the baked
    sarcophagus in place of FS-THHST R30's placeholder: **closed** while `occupied`; on the change to
    unoccupied it plays **opening** (the lid slides aside) once, then holds **open**; back to
    **closed** when it is occupied again. First seen unoccupied, it is drawn open with no slide. A
    mummy whose action is `rise` plays its baked `rise` clip on the prop's point in place of FS-THHST
    R31's fade (the dust puff kept; reduced motion: the clip without the dust). Dressing sarcophagi
    are drawn closed and never move; `sarcophagus_open` dressing is drawn open.
36. **Creatures** in the monster looks table (`src/render/creatures/monsters.ts`): `sun_husk`,
    `jackal`, `dust_ghost` (fodder), `mummy` (fodder band's top, with an `elite` sheet: the gilded
    mummy), `mummy_king` (boss tier, boss size). A `wake_court` wind-up plays the king's `call` clip
    and shows the lore line "The king cries out, and its court stirs." (tone `dread`) through the
    field's lore slot (FS-6J5F3 R8), once per call (one per wind-up seen, never repeated while it
    lasts).
37. **Names.** Display names by field id: "The Ashmar Sands", "Tomb of the Veiled Queen", "Tomb of the
    Scribe-Priest", ~~"Tomb of the Scribe-Priest, Lower Hall"~~ "Scribe-Priest, Lower Hall", "Tomb of
    the Nine Kings", ~~"Tomb of the Nine Kings, Lower Hall"~~ "Nine Kings, Lower Hall" (tuned
    2026-12-06: the long forms overflowed the minimap's name plate; see the amendment), which the
    arrival card plays (FS-JMQ16 R32). The Road's south gate
    signpost reads "The Ashmar Sands" and the Sands' north gate's "The Wayfarers' Road" (FS-JMQ16
    R33); doors and stairs carry no label. The client's field tables gain the six ids (`FieldId`,
    `FIELD_SIZE` held to the goldens, R9), the five tomb ids marked interior so their gates read
    as doors and stairs (FS-JMQ16 R33–R34), as FS-JMQ16 R37 adds the dev cellars.
    *As built 2026-12-06:* the Sands' arrival-card line, written by the build (this FS gave none)
    and starting copy: "Sand to every edge of the sky, and old kings asleep under it."
38. **Burial urns.** The client draws a sack in a tomb world as a **burial urn** (§B R15), closed
    until opened, then open; elsewhere a sack draws as today.

### §F. Art (game-client bake tool)

Built in code (ADR-0021), from `BARROW` tokens through `palette.js`, every sheet with its
`authored:` source, 8 directions where it turns, added to the manifest without reflowing existing
atlases. The owner reviews each contact sheet after it lands [charter: art never blocks].

39. **Desert kit** (props, new `models/desert.js`): the mastaba with its sunken doorway (big, the
    door gate's frame), obelisk, half-buried statue (a king's head and shoulders out of the sand),
    carved stele (also used in the tombs), palm, reeds, dry scrub, dune mound and dune ripple (low,
    walk-over). Re-tints, not new models: sandstone outcrop (the baked `rock` under a sand tint),
    bleached bones (`bonePile` under a pale tint).
40. **Tomb kit** (new `models/tomb.js`): sandstone-block wall pieces cut as the tower's masonry pieces
    are (`tower.js` `masonry`, `partitionWall` with a sandstone stone material), plus a **glyph panel**
    wall piece (carved rows of glyphs in low relief); the **sarcophagus** (a carved stone coffin with
    a painted lid) with clips `closed`, `opening` (the lid slides aside over ~0.6 s) and `open`,
    baked once and reused by dormant slots and dressing alike [charter default]; canopic jars (four
    lidded jars); burial urn (closed, open: the container look); gold heap (coins and a cup, its
    glint drawn by the client); rubble (the tower's `rubble` under a sand tint). Braziers reuse
    `props.js` `brazier` as baked.
41. **Desert creatures** (re-tones, ADR-0117):
    - **husk**: the zombie (`forlorn.js`) re-toned through `variantTones.js`: sun-dried leather skin,
      a sand-bleached shroud, no moss; same rig and clips;
    - **dust ghost**: the ghost re-toned sand-pale with a dust-brown wisp, its baked translucence
      kept;
    - **jackal**: the archer's wolf (`hound.js`, quadruped rig) re-proportioned leaner, with longer
      ears and a thin tail, toned sand and tawny, and the hostile ember eyes [write-a-spec default:
      the draft's "grave-hound" was never baked; the wolf is the one quadruped canine on the rig. If
      the Meadows' hostile wolf (X2F2H `## Change: A sprawling Meadows`) is baked first, the jackal is
      that wolf re-toned instead].
42. **The mummy** (new `characters/mummy.js`, shared humanoid rig): wrapped from head to foot in
    linen bands (a banded texture, loose trailing ends on springs), hunched, arms forward; clips
    `idle`, `walk` (a slow shamble), `attack` (both hands raised, a two-hand grasp and pull), `death`
    (folds and collapses into its wrappings, no gore), and `rise` (sits up and steps out over the
    wake time). Ember eyes in the wrapping's slit. **Elite**: the same build re-toned with gilded
    wrappings and a gold collar. Fodder band's upper end.
43. **The mummy-king** (on the mummy build): scaled to boss size, a gold death-mask, a striped
    headdress, a gilded collar and a crook; clips as the mummy's plus `call` (arms flung up, head
    back, held for the 1.0 s wind-up). One sheet for all three kings [write-a-spec default: one boss
    look for v1; per-king looks are later content].
44. **Groups** [write-a-spec default]: desert creatures in group `sands`, the mummy and its elite in
    `tomb`, the mummy-king in `mummy_king`, the desert kit in `desert`, the tomb kit in `tomb_kit`, so
    no existing atlas reflows.

### §G. Ishra (field resident)

45. **Ishra the lantern-bearer** [charter default], the Sands' field resident (FS-6J5F3 §B): a layout
    entry with her name, an appearance and a point at the oasis. Drawn as the town's folk (FS-6J5F3
    R14) from a bespoke folk sheet (`BESPOKE_FOLK_SHEETS`): a woman in a long sand-coloured robe and
    a dark head wrap, a hand lantern lit at her side, built in code on the folk rig; the default
    villager until it is baked. Her telling (FS-6J5F3 R15, R17): role "The lantern-bearer" under her
    name, the six passages of §H.3. No light source of her own [write-a-spec default: FS-6J5F3 gives
    residents none; the lantern's flame is baked].

### §H. Lines (content)

Lines are content under FS-6J5F3's tables (`Content: FS-6J5F3`): lore lines by key (R5), Ishra's
telling by name (R17). Tone `lore` unless named.
Voice: terse, grim, rumour (design guideline; `game-client/CLAUDE.md` "Wording").

**H.1 The Sands** (10):

| Key | Object | Line |
|---|---|---|
| `sands_gate_stele` | stele by the north gate | "Ashmar. The sun was a god here once. It still behaves like one." |
| `sands_statue_north` | half-buried statue | "A king's face, sand to the lip. He looks north, at something that never came back." |
| `sands_statue_east` | half-buried statue | "Another king. Someone chiselled the eyes out before the sand could take them." |
| `sands_obelisk` | obelisk | "Glyphs climb the stone and stop halfway, as if the carver was called away. Or taken." |
| `sands_bones_skin` | bone field | "A water skin, bone dry, still slung on a bone shoulder. He was a day from the oasis." |
| `sands_bones_caravan` | bone field | "A caravan's ribs, picked clean. The sand kept the cargo. The jackals kept the rest." |
| `sands_well_stone` | oasis well-stone | "The well-stone reads: drink, and leave the dead their dark." |
| `sands_stele_queen` | stele before the Veiled Queen's tomb | "Here sleeps the Queen who would not be seen. Look upon her and go blind." (tone `dread`) |
| `sands_stele_scribe` | stele before the Scribe-Priest's tomb | "He wrote the names of the dead, and the dead obeyed. He wrote his own name last." (tone `dread`) |
| `sands_stele_nine` | stele before the Nine Kings' tomb | "Nine kings, one tomb, one oath: none would rule alone in death. Not one of them kept it." (tone `dread`) |

**H.2 The tombs** (10, two per level):

| Key | Level | Object | Line |
|---|---|---|---|
| `tomb_queen_mural` | Veiled Queen | glyph panel, entrance hall | "A queen behind a veil, and bowing figures with their eyes put out." |
| `tomb_queen_jars` | Veiled Queen | canopic jars, burial chamber | "Four jars, four lids: jackal, hawk, man, serpent. One lid was lifted from the inside." (tone `dread`) |
| `tomb_scribe_tablet` | Scribe-Priest, upper | a scribe's tablet | "A list of names in a careful hand. The last few are fresh. You stop before you find yours." (tone `dread`) |
| `tomb_scribe_mural` | Scribe-Priest, upper | glyph panel | "Rows of scribes, pens raised. Behind each one a mummy, waiting to be written awake." |
| `tomb_scribe_ink` | Scribe-Priest, lower | ink bowl on a plinth | "Ink, black as tar, dried in a bowl of gold. It smells of myrrh and old blood." |
| `tomb_scribe_warning` | Scribe-Priest, lower | glyph panel by the king's chamber | "He named the dead and they rose. Speak no name in this room." (tone `dread`) |
| `tomb_nine_thrones` | Nine Kings, upper | relief of nine thrones | "Nine thrones in a row. Eight faces chiselled away. One left whole, and smiling." |
| `tomb_nine_collapse` | Nine Kings, upper | rubble at a collapsed passage | "The roof came down here on purpose, from the look of the props. Someone wanted this way shut." |
| `tomb_nine_oath` | Nine Kings, lower | glyph panel | "Nine names under one oath. Eight are scratched through, the scratches fresh as yesterday." |
| `tomb_nine_dais` | Nine Kings, lower | stele at the king's dais | "First of the Nine. Last to die. He made sure of it." (tone `dread`) |

**H.3 Ishra's telling** (role "The lantern-bearer"; six passages, in order):

1. "Sit, if you like. The shade is free. The water costs you a story."
2. "I keep the lamp lit so the dead know where the living are. They have long memories and short tempers."
3. "Three tombs. The Queen's lies west and shallow. The Scribe's lies east and goes down. The Nine lie south, deepest of all."
4. "The sarcophagi are not empty. They are patient. Walk soft past the closed ones."
5. "The kings call their dead when they bleed. Kill the king quick, or kill the court first."
6. "North is the Road and the cold country. South is only sand, and sand forgets everything."

### Amendment 2026-12-06: records catch up with the run [charter cleanup]

Records only; no behaviour changes ~~and no new decision~~ and one copy decision, R37's lower-hall
names (last bullet).

- **R5:** `ResidentSpawnClearance` is 450, not 400: I-W7RM2-9 raised it for Brother Wend (the
  bandit archer's aggro 360 + 80 = 440).
- **Stun during the wake call (R29, Edge States):** I-RSRDG-5 built a stun in the wind-up as
  spending the call; its review judged that sound by FS-04EEA R17/R29 (a stun cancels the ability)
  and asked for it to be written here.
- **R37:** the Sands' arrival-card line written by I-RSRDG-2 is recorded as starting copy.
- **Struck wall cites:** R32, R34, the dressing criterion and the brazier edge state relied on
  FS-JMQ16 R35 (walls drawn as they arrive), struck by the 2026-12-05 walls rulings (walls arrive
  whole in the field's `world_entered`, FS-JMQ16 D26, D27, R30d, R35b).
- **R37, the lower halls' names [charter default, under this FS's tuning clause: names are working
  titles and a rename is a copy change]:** the two lower tomb levels' place-card titles overflowed
  the minimap's map-name plate (FS-56CKV §Change: Map name, E3), which wears the same title, so
  the client names them ~~"Tomb of the Scribe-Priest, Lower Hall"~~ "Scribe-Priest, Lower Hall"
  (`tomb_scribe_priest_2`) and ~~"Tomb of the Nine Kings, Lower Hall"~~ "Nine Kings, Lower Hall"
  (`tomb_nine_kings_2`), shortened as Castle Varnhold's floor names are (FS-94CK3 §J R49). The
  other four names stand as R37 gives them: "The Ashmar Sands", "Tomb of the Veiled Queen", "Tomb
  of the Scribe-Priest" (`tomb_scribe_priest_1`), "Tomb of the Nine Kings" (`tomb_nine_kings_1`).
  The shipped names live in `game-client/src/ui/placeCard.ts`.

## User Stories

1. As a player on the Wayfarers' Road, I want a south gate into a desert, so that the world feels
   larger than the hub's ring.
2. As a player arriving in the Sands, I want to stand clear of the gate and of monsters, so that I can
   get my bearings.
3. As a player, I want the desert to look hot and bright and empty, so that it reads as a different
   place from the Meadows and the Fen.
4. As a player, I want no roads, so that finding a tomb feels like exploring.
5. As a player, I want sandstone outcrops, statues, obelisks and bones scattered over the dunes, so
   that the emptiness has landmarks.
6. As a player, I want to click a stele or a statue and read a line of the dead kingdom's story, so
   that the zone has depth without costing me time.
7. As a player, I want an oasis with someone in it, so that the desert has one living voice.
8. As a player, I want Ishra to tell me where the tombs lie and what waits in them, so that I go in
   warned.
9. As a player, I want husks, jackals and dust ghosts few and far apart, so that crossing the sand is
   tense but never a swarm.
10. As a player, I want each desert creature to look like it belongs to the sand, so that the reuse of
    old bodies never reads as lazy.
11. As a player levelling past the Road, I want monsters in my band (12–16 outside, 16–19 inside),
    so that the Sands is the next step up.
12. As a player, I want three tombs far apart, each a sunken door in a mastaba, so that each one is a
    destination.
13. As a player, I want to walk through a tomb's door and be inside, with the desert gone black, so
    that a tomb feels shut away.
14. As a player inside a tomb, I want it to be dark, lit only by a few braziers and my own small
    light, so that every corridor feels dangerous.
15. As a player, I want chests and urns and gold to catch the eye in the dark, so that I can still find
    what is worth taking.
16. As a player, I want closed sarcophagi in the burial chambers, some of which open as I pass, so that
    I never trust a quiet room.
17. As a player, I want a woken mummy to climb out before it can hit me, so that I have a moment to
    react.
18. As a player, I want some mummies already standing in the corridors, so that not every fight is an
    ambush.
19. As a player, I want gilded elite mummies guarding the way deeper, so that the tomb's danger
    rises toward its heart.
20. As a player, I want stairs down in the two deeper tombs, so that they feel bigger than one room.
21. As a player, I want a named mummy-king in each tomb's deepest chamber, with a boss nameplate, so
    that each tomb ends in a real fight.
22. As a player fighting a king, I want it to call its court at half health, with a cry I can see
    coming, so that the fight has a turn I can plan for (clear the sarcophagi first, or burst the
    king).
23. As a player, I want the call to skip sarcophagi already opened or emptied, so that clearing the
    room first is rewarded.
24. As a player who dies in a tomb, I want to rise at the way I came into that level, so that I am not
    sent back to the hub or to the start of the tomb.
25. As a player, I want the tomb's lore to tell each king's story, so that the boss means something.
26. As a player, I want to leave a tomb by its door and stand outside the mastaba, so that I can carry
    on across the sand.
27. As a player in a group, I want two of us near one sarcophagus to wake one mummy, not two, so that
    the rules read cleanly.
28. As the owner, I want every zone number named once in code, so that I can retune the Sands without
    reading the systems.
29. As the owner, I want the tomb's darkness pinned by a test against the tower's, so that a later
    retune cannot quietly light the tombs up.
30. As the owner, I want each world's wall count asserted, so that a big hand-laid zone never blows the
    per-player broadcast.
31. As the owner, I want every creature and prop built in code, so that the art stays ours and
    re-tintable.
32. As the owner, I want the zone ids free of display names, so that I can rename the Sands, the
    tombs and the kings later as copy.
33. As the owner (perf stories), I want an empty tomb to sleep, so that five dark worlds nobody is in
    cost nothing.

## Acceptance Criteria

### Server (Go tests next to the code, `internal/game`)

- [ ] `FieldPlaces` includes `ashmar_sands` and the five tomb ids; each builds a channel at boot with
      the size, level band, drop factor, respawn and elite prefixes of §A R1 and §B R10, and passes
      FS-JMQ16 R4's boot check (§A R1, §B R10).
- [ ] The Sands is laid from placed desert stamps, the dune-cluster stamp more than once; two
      `Layout()` calls are equal and share nothing; the stamp type is the shared one, not a copy
      (§A R2).
- [ ] The Sands' layout: no road data; ≤ 150 keep-outs and every one inside the map; ≤ 160 dressing
      entries; creature table husk 5, jackal 3, dust ghost 2; 28 spawn points ≥ 350 px apart, none
      inside a keep-out, within 450 px of an arrival point or within 500 px of the oasis centre
      (§A R3, R5, R7–R9).
- [ ] From the reachability origin (3000, 240), every arrival point, door, lore object and Ishra is
      reachable on foot by the 40 px flood fill (§A R8).
- [ ] The Sands' gates: a north gate paired with the Road's south gate, the Sands' arrival point at
      (3000, 240); three doors, each paired with its tomb's door back and arriving 160 px south of
      its doorway; every arrival point outside its own gate's range; no hub gate (§A R4, §B R12).
- [ ] Ten lore objects in the Sands with §H.1's keys; Ishra as its one field resident at the oasis;
      both pass FS-6J5F3 §D's placement rules from the reachability origin (§A R5–R6, §G R45).
- [ ] Each tomb level: laid from the tomb kit's stamps; ≤ 120 keep-outs; ≤ 60 dressing entries;
      ≤ 6 `brazier` keep-outs, none in a corridor stamp; 3–5 awake, 6–10 dormant (prop
      `sarcophagus`, 180 px) and 1–2 always-elite points, creature table the mummy only; 3–4
      container points restocking 600 s after first opened; two lore objects with §H.2's keys; no
      spawn point or dormant slot within 400 px of its way-in arrival point; every gate, arrival
      point, container point, lore object, dormant slot and boss point reachable from that point
      (§B R11, R13–R15, R17).
- [ ] A journey test walks one body Sands → tomb level 1 → level 2 → level 1 → Sands for each
      two-level tomb, and Sands → tomb → Sands for the Veiled Queen, landing at each named arrival
      point with no settlement between (§B R12, FS-JMQ16 §C).
- [ ] A body dying in a lower level respawns at its stair landing; in a first level, inside its
      entrance hall (§B R12).
- [ ] Each king's level holds one boss point: its named king, `mummy_king`, level 20, `Boss: true`,
      a 15 min respawn, a 420 px chamber holding exactly its 4–6 chamber dormant slots (§B R14,
      R16, §D R25).
- [ ] The five new archetypes carry §C and §D's sheets, drops-as and kill experience rows; the
      zombie's, ghost's and troll's rows are unchanged (§C R18–R21, §D R22, R25).
- [ ] A dormant mummy rises on a player's approach and returns dormant after the tomb's respawn
      delay once killed (§D R24, through FS-THHST §E).
- [ ] The wake call: at ≤ 50 % HP, from damage alone, the king starts a `wake_court` ability with a
      1.0 s wind-up and neither moves nor strikes; on landing every occupied slot in its chamber
      rises and none outside it; unoccupied slots are skipped; it deals no damage; once per
      engagement, armed again after a reset and on respawn; a king killed or reset during the
      wind-up wakes nothing; with no target and nobody in play in the chamber at landing it wakes
      nothing and stays armed; a fallen player never triggers it (§D R26–R30).
- [ ] The state broadcast carries the king's ability with kind `wake_court` during the wind-up; a
      Sands or tomb wall carries its kind in `dressing`; nothing else on the wire changes (§D′ R31,
      §A R9).
- [ ] Each world's golden file (map size and dressing) matches its layout; `-update` rewrites it;
      the test fails on drift (§A R9).
- [ ] `make test` (and `make lint`, `make check`) pass in `game-service`.

### Client (vitest)

- [ ] `fieldLook("ashmar_sands")` returns the Sands look: sand ground with no trails, heat shimmer,
      a sand-haze beyond; its ambient's relative luminance ≥ the Meadows'; it passes the
      readability floor against its lit ground (§E R32).
- [ ] Every tomb id resolves to the tomb look and is an interior; `TOMB_AMBIENT`'s relative
      luminance ≤ 60 % of `TOWER_AMBIENT`'s; the carried torch's radius is 180 in a tomb and 260
      elsewhere (§E R33–R34, R37).
- [ ] A tomb level stamps at most 12 fixed lights; past the cap braziers drop before interactable
      pools; gate pools are never dropped; corridors get none; `gold` dressing adds no light source
      (§E R34).
- [ ] Walls are dressed by their `dressing` kind as they arrive (whole, on entry: FS-JMQ16 R30d; a tomb `wall` as cut sandstone
      pieces from a wall-sheet option any interior look may name); a wall with no kind or an
      unknown one takes the look's stand-in; golden dressing draws at its points; a kind or look
      with no art draws its stand-in and throws nothing (§E R32–R33).
- [ ] `FIELD_SIZE` holds the six ids, held to the goldens; display names and signpost labels as §E
      R37; doors and stairs unlabelled.
- [ ] A sarcophagus prop draws closed while occupied, plays opening once on turning unoccupied,
      holds open, and closes when occupied again; first seen unoccupied, it is open with no slide;
      dressing sarcophagi never move (§E R35).
- [ ] `MONSTER_LOOKS` has `sun_husk`, `jackal`, `dust_ghost`, `mummy` (with an elite sheet) and
      `mummy_king` (boss tier); a monster whose sheet is not yet baked draws the stand-in; a `rise`
      on a sheet with a `rise` clip plays the clip (§E R35–R36).
- [ ] A `wake_court` wind-up plays `call` and shows the dread line once per call (§E R36).
- [ ] A sack in a tomb world draws as a burial urn; a sack elsewhere draws as today (§E R38).
- [ ] Every §H.1–H.2 key resolves to its look and line; Ishra's telling has her role and six
      passages; FS-6J5F3 R31's hand-mirrored key list holds every key the Sands and the tombs place
      (§H, §G R45).
- [ ] `npm test`, `npm run lint`, `npm run lint:fence`, `npx tsc --noEmit`: no new failures.

### Art (bake tool tests; owner review after)

- [ ] Each new sheet is in the manifest with its `authored:` source, 8 directions where it turns, its
      clips and its group (§F R39–R45); no existing sheet changes apart from atlas packing.
- [ ] The re-toned sheets are measured against their source body by the variant-tone test's rule
      (`variantTones.test.mjs`) (§F R41).
- [ ] The mummy measures inside the fodder band's top, the mummy-king inside the boss tier (§F
      R42–R43).
- [ ] Contact sheets exist for the desert kit, the tomb kit, the desert creatures, the mummies and
      Ishra.

## Edge States

- **Empty worlds**: an empty Sands or tomb sleeps (ADR-0115); on the first arrival due respawns fill
  at once (FS-JMQ16 R24), dormant slots occupied again, a king in place, armed.
- **Two players at one sarcophagus**: one wake; FS-THHST R19 picks the waker.
- **A player leaves a tomb with a mummy chasing**: it loses its target; nothing crosses a door or
  stairs (FS-JMQ16 R11).
- **A king resets with risen mummies up**: they stay awake at their sarcophagi (FS-THHST R21); the
  king's next call skips their slots while they live.
- **A king reset during the wind-up**: the wind-up is dropped with its target (FS-THHST R13); the
  call wakes nothing and the king is armed again.
- **The king killed during the wind-up**: the call does not land; the king is armed on respawn.
- **The king stunned during the wind-up** (recorded 2026-12-06): the stun breaks the wind-up as it
  breaks any monster ability (C8VM7 §B); the call is spent for the engagement and wakes nothing,
  and the king re-arms only on a reset or respawn (R28).
- **The king's target falls during the wind-up**: the call lands on the nearest player in play in
  the chamber; with none, it wakes nothing and the king stays armed (§D R29).
- **The king's whole court already risen or dead**: the call still winds up and plays its cry and
  line; it wakes nothing and is spent for the engagement.
- **A player dies in the king's chamber**: rises at the level's way in; the king, with no target
  left, resets (FS-THHST §C) and is armed again.
- **Two players in different tombs or levels**: each level is its own world; a call never reaches
  another.
- **A dormant slot outside the chamber but in earshot**: never woken by the call; only the chamber's
  radius counts (§B R16).
- **Light cap overflow**: a level laid past its budget (a later edit) is held by the cap's drop
  order, never by stamping more pools.
- ~~**A brazier not yet sent** (beyond the nearness radius): no light until its wall arrives; once
  stamped it stays, as the wall does (FS-JMQ16 R35).~~ Struck 2026-12-06: walls are never cut by
  nearness (FS-JMQ16 D26, R30d), so every brazier arrives with the level's walls.
- **Unbaked art**: a creature draws its stand-in; a keep-out kind its look's stand-in (a sandstone
  outcrop in the Sands, a placeholder block in a tomb); golden dressing with no sheet draws
  nothing; a sarcophagus with no sheet draws FS-THHST R30's placeholder box; a `rise` with no clip
  plays FS-THHST R31's fade.
- **An unknown dressing kind on the wire**: the stand-in, never a throw.
- **Disconnect in a tomb**: the journey settles; home in the hub on reconnect (FS-JMQ16, ADR-0114).
- **A mummy killed while it rises**: its sarcophagus stays open until the slot is occupied again.
- **The north gate before the Road's south gate exists**: the Sands builds with no gates and is
  unreachable; the pair lands in one change (FS-JMQ16 R4, FS-W7RM2 R6). A tomb's door likewise
  lands with its door back.
- **Arrival on top of a gate**: impossible by construction (every arrival point outside its gate's
  range, FS-JMQ16 R4).
- **A sack opened in a tomb**: the urn draws open; restock closes it again (§B R15).

## Out of Scope

- Traps and puzzles in tombs (later content) [user]; a heat mechanic, thirst, sandstorms [user].
- Per-king looks, per-tomb looks, boss phases beyond the one call (FS-THHST), boss loot tables of
  their own.
- Jackal packs as camps, and patrols in the Sands or the tombs (single posts and dormant slots only
  in v1).
- Roads or trails in the Sands [user].
- Music and ambient sound for the desert and the tombs.
- The field minimap (FS-P0HSP) and the loading bar (FS-C4JWH).
- Hub shortcut gates, fast travel, quests or shops at the oasis.
- Scene-scoped art loading for the new groups (FS-C4JWH covers it when it lands).
- Any new wire field: the Sands and tombs add one ability kind and new `dressing` values only.

## Change: Owner review 2026-12-06

Status: shipped
Date: 2026-12-06

> The owner played the areas-development build on 2026-12-06 and ruled on the Sands and the
> tombs. Recorded `--from-thread` from the rulings, with no interview. **(owner)** marks the
> owner's words; **(write-a-spec default)** a gap this promotion filled at acceptance-criteria
> level, with its reason. Every number is a starting value (tuning), named once in code. Siblings:
> FS-W7RM2 `§Change: Owner review 2026-12-06` (the shared water ground), FS-94CK3 `§Change: Owner
> review 2026-12-06`, FS-X2CMM and FS-7P736 `§Change: Owner review 2026-12-06` (the class book and
> the roll now work in the Sands and the tombs, ADR-0118). Everything in the original order not
> named here stands.

### Requirements

#### (a) Mummies hit much harder

OR1. **The mummy keeps its slow pace and hits much harder (owner).** R22's damage goes from **13
     to 26** (roughly doubled). Its speed (85), interval (1.6 s), wind-up (0.6 s), range, HP,
     defence, MR, aggro, leash, drops and kill experience are unchanged. The elite mummy (R23)
     takes the Spire's elite multipliers on the new base, as before. Supersedes R22's damage only.
OR2. **The mummy-king hits harder than its champion promotion alone (owner).** R25 is noted: its
     HP stays the champion promotion's (FS-THHST R25); its damage is the champion promotion's
     damage × the place's stat factor (as FS-THHST R25 makes it) × a **mummy-king damage
     multiplier of 1.5**, a named tunable of the `mummy_king` archetype applied in the one place
     stats are made (`CreateMonsterEntity`). No other field boss takes it. Its interval, wind-up,
     range, speed, mitigation, wake call (R26–R29), loot and experience are unchanged.

#### (b) Emptier tomb levels

OR3. **Fewer dressing pieces, mostly urns (owner).** Each tomb level's non-blocking dressing
     (R9, R17) is trimmed: **at most 3 urns** per level (built: 8–11) and **at most 4 gold heaps**
     per level (built: up to 7); glyph panels and open sarcophagi (`sarcophagus_open`) stay as laid.
     *(write-a-spec default — reason: urns are the bulk of every level's dressing in the built
     golden, and the owner named them; the gold cap stops the king's levels reading as a hoard.)*
     Keep-out dressing (canopic jars, rubble, dressing sarcophagi) may be thinned where a chamber
     still reads crowded, but need not be.
OR4. **What stays (owner: "they are gameplay").** Braziers per room (R17, §E R34's budget: one per
     burial chamber, two in the king's chamber, one in the entrance hall) and the dormant slots
     (R16's 6–10 per level, the king chamber's 4–6) are unchanged. Containers (R15, drawn as burial
     urns, R38) are not dressing and are unchanged. Lore objects (two per level) are unchanged.
OR5. **The golden follows.** `tombs.golden.json` is regenerated by its Go test (never hand-edited,
     R9), and the client's copies are held to it as before.

#### (c) The oasis reads as water

OR6. **A baked textured water ground (owner).** The oasis pool's `water` keep-out (R5, R32) is
     drawn on the shared **baked textured water ground** (FS-W7RM2 `§Change: Owner review
     2026-12-06`: one baked water ground, built in code in the bake tool, never sourced), not a pale
     flat fill. The Sands' copy is tinted **a little bluer than the Road's** (owner), read from
     `BARROW_HEX` tokens (ADR-0013). The palms, reeds and Ishra's spot on the south bank stay. This
     replaces R32's "the shared water ground, FS-W7RM2 R26, whichever zone bakes it first" with the
     one water ground that change defines; neither zone bakes a second.

#### (d) The mastaba doors

OR7. **No free-standing door at a mastaba's gate (owner).** The client draws no door piece, door
     frame or interior-door prop at the three mastaba door gates (R4). A gate's range ring (FS-JMQ16
     R33's fallback) is drawn only while the mastaba sheet is not baked.
OR8. **The mastaba's own doorway is the door (owner).** Each mastaba is placed so its sunken dark
     doorway (R39's "the door gate's frame") sits **on the gate point**: the player walks into the
     doorway and the crossing fires there (FS-JMQ16 R31). The mastaba stamp's keep-out stops at the
     doorway's face so the gate's range is reached from open sand, with no keep-out between the
     approach and the gate point; the arrival point (160 px south of the doorway, R4) stays outside
     the gate's range. *(write-a-spec default — reason: the server lays the keep-out and the gate,
     the client anchors the prop; both must agree on where the doorway is.)* The R7 placement tests
     keep proving every door reachable from the reachability origin.

#### (e) The tomb interiors: a little brighter, and built as the Sands' people built

> The owner's second ruling on the same review, recorded with no interview. The tomb levels'
> structure, layout, keep-outs and props stay as they are (the owner likes them): this is materials
> and light only, on the five tomb levels (`tomb_veiled_queen`, `tomb_scribe_priest_1/2`,
> `tomb_nine_kings_1/2`). The Sands' exterior, its mastabas and Castle Varnhold are untouched.

OR9. **A little brighter, the dread kept (owner).** A tomb level's ambient (`TOMB_AMBIENT`, R34) is
     lifted to **between 70 % and 90 % of the tower's ambient light** (built: at most 60 %), still
     warm (red over blue) and never brighter than the tower's own dark; the player's torch in a
     tomb goes from **180 to 210 px**, still short of the 260 everywhere else. The braziers' pools
     (R34: radius 200, amber, flicker 0.6) and the gold's glint are unchanged. Supersedes R34's "at
     most 60 %" and its 180. *(write-a-spec default — reason: "a little" read as about half again
     the ambient's light and a sixth more torch reach; the tower's dark stays the ceiling, so a tomb
     is never lit for readability, FS-8RBQY §B.7.)*
OR10. **Walls: plaster and paint over dressed limestone, not small blocks (owner).** The tomb wall
      pieces and corner posts (R33, §F R40) keep their cut, heights, span, frame and anchor (the
      tower's partition pieces), but their faces stop reading as courses of small sandstone blocks.
      Each face is, from the ground up: a **dado of dressed limestone** (one tall course, at most
      one vertical joint a tile); a **painted block border** (faded ochre, red and blue-green
      rectangles between pale lines); then **smooth lime plaster** in a pale buff, aged (mottled,
      hairline cracks, a few flaked patches showing the stone under it, dust darker toward the
      foot); and on a back piece, under its coping, a **painted frieze band**: a row of reed-bundle
      (khekher) finials over a second block border. Every band is periodic in one tile, so
      neighbouring pieces run on, and a corner post carries the same bands at the same heights, so
      a run turns its corner unbroken. The glyph piece's panel is painted on the plaster: a framed
      field of glyph rows in sunk relief, picked out in faded paint. A pillar is a plastered pier on
      a limestone base and capital. Wall ends, base course and copings are dressed limestone with
      few joints. *(write-a-spec default — reason: the owner named the materials and left the
      detail to judgement; a limestone dado, a plastered field and a painted frieze are how an
      Egyptian-inspired tomb is finished.)*
OR11. **Floor: large limestone flags under drifted sand (owner).** A tomb level's ground is its own
      baked sheet, **`ground_tomb_floor`**, built in code in the bake tool's ground painter
      (`ground.js`, four variants, each blending back to the base field at its edges as every ground
      sheet does) and packed on group `tomb_kit`: **dressed limestone flags a tile long and half a
      tile wide**, laid in one offset course, fine joints silted with sand, the faces smooth and
      worn, with **drifts of sand** blown across them; no small, coursed or crenellated stones. Its
      colours are BARROW blends (ADR-0013), and the look lays it as it is baked, with no tint over
      it. Supersedes R33's "the tower's flags tinted to warm sandstone".
OR12. **What stays (owner: the structure, layout and props).** The prop sheets (sarcophagus, canopic
      jars, burial urn, gold heap, glyph slab, rubble, the run's brazier), the dressing, the
      keep-outs and their kinds, and the wall pieces' framing are unchanged. Nothing in the kit casts
      or bakes a light, and nothing is amber. Only group `tomb_kit` is re-baked (the bake's
      group-scoped mode), so no other atlas reflows; the manifest test's `tomb_kit` list gains
      `ground_tomb_floor`.

#### (f) Mummies: weaker and slower, each move a tell to dodge

> The owner's third ruling on the same review, owner tuning with no interview: the mummies hit
> hard, which is fine, but they are too strong; the stress should be on dodging each move.

OR13. **Less health, slower strikes, the same hit (owner).** The mummy (R22) has **30 % less
      health**, HP **110 to 77**, and its strikes come **40 % slower**: wind-up **0.6 to 0.84 s**
      and interval **1.6 to 2.24 s** (each × 1.4). Its damage (OR1's 26), speed (85), range,
      defence, MR, aggro, leash, drops and kill experience are unchanged; the elite (R23) takes the
      Spire's elite multipliers on the new base, as before. The mummy-king's strike timing takes the
      same × 1.4: interval **1.8 to 2.52 s**, wind-up **0.7 to 0.98 s**; its HP stays the champion
      promotion's (FS-THHST R25, never authored on its sheet) and its damage OR2's, unchanged, as do
      its wake call (R26–R29, its own 1.0 s wind-up) and everything else OR2 names. On the client,
      the mummy's and the king's **attack clip plays 1.4 × its baked length** (a playback rate, not a
      re-bake), so the longer wind-up reads as a longer tell to roll through. Supersedes OR1's
      interval, wind-up and HP, and OR2's interval and wind-up.

### Acceptance Criteria

- [ ] game-service: a mummy's strike deals 26 base damage at 85 speed (its interval and wind-up
      OR13's); an elite mummy takes the elite multipliers on 26.
- [ ] game-service: a mummy's sheet is HP 77, wind-up 0.84 s, interval 2.24 s, damage 26; a
      mummy-king's interval is 2.52 s and wind-up 0.98 s, its HP and damage as OR2 makes them
      (OR13).
- [ ] game-client: a mummy's and a mummy-king's attack clip plays at 1 / 1.4 of its baked rate;
      every other monster's attack clip plays as baked (OR13).
- [ ] game-service: a mummy-king's damage equals the champion promotion's at level 20 × the place
      factor × 1.5; its HP equals the champion promotion's × the place factor, unchanged; no other
      field boss's damage changes.
- [ ] game-service: every tomb level lays at most 3 urns and at most 4 gold heaps; its brazier
      count, dormant slots, containers and lore objects are what they were; the tombs golden is
      regenerated.
- [ ] game-client: the oasis pool draws on the baked textured water ground, bluer than the Road's
      stream, from tokens; no flat pale fill remains.
- [ ] game-client: no door piece is drawn at a mastaba's gate; the mastaba's doorway stands on the
      gate point.
- [ ] game-service: each mastaba's gate point lies at its doorway with no keep-out between open sand
      and the gate's range; walking into the doorway crosses into that tomb's first level.
- [ ] game-client: `TOMB_AMBIENT` is between 70 % and 90 % of `TOWER_AMBIENT`'s relative luminance
      and warm; the torch reaches 210 in a tomb and 260 everywhere else; the braziers' pools are as
      they were.
- [ ] game-client (bake): every tomb wall piece and post still frames on the tower's partition
      piece; their faces are a limestone dado, a painted block border, aged plaster and (back pieces)
      a painted frieze band, with no small coursed blocks (owner's eye on the contact sheet).
- [ ] game-client: every tomb level lays `ground_tomb_floor` (group `tomb_kit`, authored in
      `ground.js`) with no tint; every other interior keeps the tower's flags.
- [ ] game-client: `tomb_kit` is re-baked by group alone and holds exactly its listed sheets plus
      `ground_tomb_floor`; no other atlas changes.

### Edge States

- **A mummy and its elite in one corridor:** both slow; the elite's hits now hurt most in the tomb.
- **Mummy-king at its wake call:** the call is unchanged; the 1.5 multiplier applies to its strikes
  only.
- **Water ground not yet baked:** the pool draws the stand-in the art loader gives (art never blocks
  the chain, Bounds 3), never a gap in the keep-out.
- **Mastaba sheet not yet baked:** the gate's range is ringed on the ground (FS-JMQ16 R33); still no
  door piece.
- **A roll into a mastaba's doorway:** crosses as walking would (FS-7P736 `§Change: Owner review
  2026-12-06`).
- **Tomb floor sheet not yet baked:** the ground draws the art loader's stand-in (art never blocks
  the chain), never a hole in the floor.
- **A brazier beside a painted wall:** its pool lights the plaster as it lit the sandstone; the
  frieze's paint carries no glow of its own.

### Out of Scope

- The king's HP; the mummy's or the king's speed or experience; any other creature's numbers
  (the mummy's HP and both strike timings are OR13's).
- New dressing kinds or new tomb stamps.
- Moving the tombs, the oasis or the gate points across the map.
- Animated water (flow, shimmer) beyond what the baked texture gives.
- New tomb props, a new tomb layout, or a new look for any tomb prop (OR12).

## Change: Tomb loot 2026-12-06

Status: shipped
Date: 2026-12-06

> The owner asked directly for a few tomb urns and the open sarcophagus to be lootable, with the
> loot popup the chests and coffers use and per-character lockouts. Recorded `--from-thread` from
> the owner's brief, with no interview. **(owner)** marks the brief; **(write-a-spec default)** a
> gap filled here, with its reason. Every number is a starting value (tuning), named once in code.
> The lockout store is [ADR-0119](../adr/0119-personal-loot-lockouts-live-in-redis-per-character-field-and-container.md).
> The game-service part is in scope: the owner asked for it. Everything in the original order and
> in `§Change: Owner review 2026-12-06` not named here stands.

### Requirements

TL1. **Which pieces (owner: "a couple per tomb level", "not the dormant ones").** On each tomb
     level, **two burial urns and one open sarcophagus** become **personal containers**: each
     character loots their own. They are taken from that level's existing burial-chamber dressing (§B R17,
     §Change: Owner review OR3), never added beside it: a chamber whose urn or open sarcophagus is
     made personal lays it as a container and no longer as dressing, so OR3's caps (at most 3 urns, 4 gold
     heaps) still hold and the level is no fuller. Each level picks its own chambers, by hand (ADR-
     0117). The dormant sarcophagi that wake mummies (§B R14) and the king's chamber's dressing
     sarcophagus are never personal containers. *(write-a-spec default — reason: two urns and one sarcophagus is
     the brief's example; three burial chambers per level is the most the levels lay.)*
TL2. **Two new container kinds:** `urn` and `sarcophagus`, carried on the wire's existing
     container `kind` (no new field). Each personal container is named, stable across boots, from its chamber's
     name (`<chamber>_urn`, `<chamber>_sarcophagus`), unique on its level. A personal container stands shut and
     never rolls shared plunder, never restocks and is never reserved.
TL3. **Personal loot (owner).** A character who opens a personal container rolls their own loot from the
     personal container's kind's row, at an item level uniform in the level's band, kept at the place's drop
     factor, as a field chest rolls (FS-3QHQZ §Requirements 19). Nobody else sees it opened,
     emptied or taken; to every other player the personal container still stands shut. What they rolled is
     theirs alone to take.
TL4. **The rows (owner: an urn "gold, consumables", a sarcophagus "better").** A field rolls no
     currency (FS-T60CR §B R12, FS-KX24C §F R22), so an urn's "gold" is not rolled and its row
     leans on consumables. *(write-a-spec default — reason: the no-currency-outside-a-run rule is a
     standing decision; reversing it is not in this brief.)*
     - **urn:** items 0 / 1 at 70 / 30 %, the containers' split, potion chance **0.50**.
     - **sarcophagus:** items 1 / 2 at 70 / 30 %, the containers' split, **one rarity step up**
       (the better chest's step, FS-5FZ4J §F R39), potion chance **0.25**.
TL5. **Per-character lockout (owner).** Opening a personal container claims a lockout keyed by **(character,
     field, container)** for **15 min (urn)** or **30 min (sarcophagus)**, named tunables (ADR-0119).
     While it runs, that character's open of that personal container is refused, nothing rolled, reason
     **`loot_spent`**, and the personal container draws spent (open, empty) to that player alone. It holds
     across pods, field channels, gates, party travel and the channel's sleep. When it ends the
     personal container draws shut to them again and opens afresh. A reach for their spent copy
     asks the store again, so the copy's own countdown never decides (ADR-0119 Decision 3).
TL6. **Redis decides, fail closed (ADR-0119).** The claim is atomic and off the tick; a click
     while a claim is in flight does nothing more. When the store cannot answer, the open is
     refused, nothing rolled, reason **`loot_unavailable`**. No pod, channel or party memory
     decides an outcome.
TL7. **Arrival shows the lockouts (owner: "the per-recipient state tells the client which look
     opened").** As a body arrives in a tomb level (from the Sands, the hub or a gate), its
     character's running lockouts on that level's personal containers are read, and those personal containers draw spent to
     that player for the time left. A read that fails draws nothing: the personal container draws shut and an
     open asks the store (TL6).
TL8. **Untaken loot lets go.** A character's rolled items still in a personal container go when the lockout
     ends, or when their body leaves the channel (any way out, a gate, a disconnect). The lockout
     stands regardless. *(write-a-spec default — reason: keeping personal loot across a handoff
     would need a store for items; the lockout is the promise, the items are a convenience.)*
TL9. **The client (owner: "the same loot popup").** A personal container is drawn as its look (a burial urn,
     the open sarcophagus) at its point, reached with E as a chest is, and opens the run's
     container view (the satchel the chests and coffers use), wearing its nearest kin's face: an
     urn the sack's satchel (a tomb's sack is already drawn as an urn, §E R38), a sarcophagus the
     chest's coffer. *(write-a-spec default — reason: the faces are an art swap only, FS-1D6BX D8,
     and no new art is in this change; an urn or sarcophagus face of its own is a later art pass.)*
     Spent (open with nothing in it) draws dimmed. `loot_spent` says the personal container is empty for
     now; `loot_unavailable` says to try again. A kind an older client does not know draws as a
     chest (FS-1D6BX D2).

### Acceptance Criteria

- [ ] game-service: each tomb level lays exactly two urn containers and one sarcophagus container, each
      from a burial chamber, named uniquely; its dressing urns plus urn containers are what the level
      laid before; OR3's caps hold; no dormant slot or king's chamber prop is a personal container; the tombs
      golden is regenerated.
- [ ] game-service: opening a personal container with no lockout claims one at the kind's duration and gives
      the opener their own copy of it holding their own roll; another player's state still shows
      the personal container shut and holds no trace of the roll; another player cannot take from it.
- [ ] game-service: a second open by the same character inside the lockout is refused
      `loot_spent`, rolls nothing, and the personal container draws spent to them for the time left.
- [ ] game-service: a claim the store fails is refused `loot_unavailable`, rolls nothing; a click
      while a claim is in flight sends no second claim.
- [ ] game-service: a body arriving with running lockouts sees those personal containers spent; leaving the
      channel, or the lockout ending, removes its personal container and any untaken items.
- [ ] game-service: the Redis store claims with `SET NX PX` and answers the time left when held;
      keys are `loot:lock:<character>:<field>:<container>`.
- [ ] game-client: `urn` and `sarcophagus` containers draw as the burial urn and the open
      sarcophagus, open the container view with their nearest kin's face (satchel, coffer), draw dimmed when spent, and the two
      refusals have their words.

### Edge States

- **Two characters of one player:** each has its own lockouts (keyed by character).
- **A party opening the same urn:** each member rolls their own; nobody sees another's.
- **Opening, then crossing a gate before the claim answers:** the lockout stands, nothing is
  rolled into a world the body has left.
- **Lockout ends while the container view is open:** the personal container goes; the view closes
  as a chest's does when its container is gone, and the personal container draws shut.
- **Redis restarted and keys lost:** personal containers open early once (ADR-0119, accepted).

### Out of Scope

- Personal loot for any other container (field chests, sacks, drop piles stay shared).
- Currency in a field; mailing or banking untaken personal loot.
- New prop art: the burial urn and open sarcophagus sheets are reused.

## Change: Ain Veshan → FS-R1SG7
