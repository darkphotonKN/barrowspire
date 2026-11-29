# FS-KHVYR: Races and character creation

> Status: work-order · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Character" (race, gender and appearance at character creation); `game-server/api-gateway/SPECIFICATION.md` "### Characters" (race catalogue read · race, gender and appearance on character create and read); `game-server/game-service/SPECIFICATION.md` "### Races" (race stat bonuses at seating · race, gender and appearance in the state broadcast) → this FS · character-service (no SPECIFICATION.md of its own) owns the race table and the choices under this FS · Sibling (same scoping session, 2026-11-29): [FS-4X983](4X983-layered-player-figures.md) (how race, gender and appearance are drawn) · Related: [FS-BDA7X](BDA7X-character-leveling.md) (the character row, seating and level growth), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the stats overlay), [FS-KCQ06](KCQ06-whisper.md) (a name is one word), [FS-E1ZDG](E1ZDG-specializations.md) (specialization on the character read and the broadcast, the nearest precedent), [FS-8RZ51](8RZ51-passive-skill-tree.md) (passive ranks ride the character in play the same way), [FS-67QQY](67QQY-faces-on-the-human-cast.md) (the one shared face), [FS-2325V](2325V-pre-rendered-isometric-art.md) §F (the menu figure) · Related ADRs: ADR-0001 (the edge checks shape, the owner decides), [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (the layered figure, realized by FS-4X983) · Vocabulary: `game-client/CONTEXT.md` and `game-server/game-service/CONTEXT.md` (*race*, *race bonus*, *gender*, *appearance*, *hairstyle*, *hair colour*, *skin shade*)
>
> *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*:
> R11, R16, R30, two acceptance criteria and the `create-character` row of §API surface are
> corrected, each marked. A refused choice reaches the client as `400 · VALIDATION_FAILED` with the
> gateway's generic detail, exactly as a spaced name does; the creator shows its own fixed line.
>
> R32's starting name table and Out of Scope's eye-colour line are also corrected, each marked
> with its own reason: six names tuned in code, and the Erfanthan's oxblood irises (FS-4X983).
>
> §E R23–R24 also reach each member entry of `party_update` ([FS-NCC9J](NCC9J-party-membership-across-pods.md)
> R21, its `## Change:` stub points here), and R36 gains a reading, with User Story 22, an
> acceptance criterion, an edge state, Out of Scope's party-frames line and §API surface's
> world-state note following; each is marked with its own reason.

## Summary

A new character is made in two steps. The first is today's class screen. The second picks the
character's **race** (Human, Orc, Dusk Elf or Erfanthan), each shown on a card with its lore and a
small starting attribute bonus, then a **gender** (male or female, on every class), three
**appearance** picks (hairstyle, hair colour, skin shade) and the name. All of it is saved on the
character and fixed forever. game-service adds the race's bonus to the class base when it seats
the character, and sends race, gender and appearance to every client in the state broadcast so
FS-4X983 can draw each figure right. Every character that exists today becomes a Human of its
class's old gender with today's look, so nobody's character changes on ship day.

## Requirements

Values marked **(charter default — reason: …)** were set by the charter Kranti approved on
2026-11-29. Values marked **(decided)** came from the 2026-11-29 scoping session. Values marked
**(v1)** are the smaller first version picked where neither covered the question. Every number is a
starting value; retuning a bonus or a count is a data change in the race table.

### §A. The races (character-service)

1. **Four races** *(decided)*: Human (the default, today's look), Orc, Dusk Elf and Erfanthan (the
   game's own). Monsters, hub residents and NPCs have no race.
2. **A race id is a text slug**, as a class id is *(charter default — reason: like `class_id`)*:
   `human`, `orc`, `dusk_elf`, `erfanthan`.
3. **The race table lives in character-service's database** and is the one source of the races,
   their bonuses, their lore and their appearance ranges *(charter default — reason: the server
   validates appearance without knowing art)*. Table `races`, created and seeded by a
   character-service migration:

   | Column | Type | Rule |
   |---|---|---|
   | `id` | `VARCHAR(32)` primary key | the slug, as `characters.class_id` |
   | `name` | text, not null | the display name ("Dusk Elf") |
   | `lore` | text, not null | the creator card's text (R5) |
   | `strength_bonus`, `agility_bonus`, `intelligence_bonus`, `vitality_bonus` | `SMALLINT` not null, default 0, `CHECK (≥ 0)` | flat attribute points; no penalties *(decided)* |
   | `hairstyles`, `hair_colours`, `skin_shades` | `SMALLINT` not null, `CHECK (> 0)` | how many of each the race offers |
   | `position` | `SMALLINT` not null, unique | the catalogue's order *(v1 — reason: the cards need a stable order with Human first, and no other column gives one)* |

4. **The seed** *(charter default)*:

   | `id` | `name` | Str | Agi | Int | Vit | Hairstyles | Hair colours | Skin shades | `position` |
   |---|---|---|---|---|---|---|---|---|---|
   | `human` | Human | 1 | 1 | 1 | 1 | 3 | 4 | 3 | 1 |
   | `orc` | Orc | 3 | 0 | 0 | 2 | 3 | 4 | 3 | 2 |
   | `dusk_elf` | Dusk Elf | 0 | 2 | 3 | 0 | 3 | 4 | 3 | 3 |
   | `erfanthan` | Erfanthan | 0 | 3 | 0 | 2 | 3 | 4 | 3 | 4 |

   Human is all-round but lowest per bonus (+4, spread); the others put +5 into two attributes, so
   every class has a natural race and no race is useless to anyone *(decided)*.
5. **The lore**, seeded verbatim into `lore` *(charter default)*:
   - **Human:** "The barrow-folk. They farmed the old field for a hundred years and buried their
     dead in it, and when the Spire rose on it one morning, they were the first to go in. Best at
     nothing, and so good enough at everything."
   - **Orc:** "Clan-reavers out of the burnt hills, who came for the Spire the way they come for
     anything: it was there, and it was guarded. They count a life by its scars and a death by who
     saw it."
   - **Dusk Elf:** "High-born of a court that keeps only twilight. They watched the barrow field
     long before men ploughed it, and they alone had a name for the Spire before it rose. They will
     not say it aloud."
   - **Erfanthan:** "They came up out of the deep places the week the Spire stood, grey as its stone
     and as cold, and asked the way to its door. They say they have come to fight for the Spire. No
     one has asked them which side."
6. **Background not on the card** (recorded here for later story beats: the Warden, lore lines,
   floor carvings; not stored, not shown by this FS): the Erfanthan skin is the exact grey-blue of
   the Spire's stone. The oldest carvings on its lower floors show figures with their slight ears.
   The Erfanthan don't say whether they remember the place or were made by it. "Fight for the
   Spire" is two-edged on purpose: the Spire is the enemy.
7. **Reading the catalogue:** character-service answers every race in `position` order, each with
   its id, name, lore, four bonuses and three counts. It is the same for every member.

### §B. A character's race, gender and appearance (character-service)

8. **`characters` gains** *(charter default)*: `race_id VARCHAR(32) NOT NULL REFERENCES races(id)`,
   `gender` not null with `CHECK (gender IN ('male', 'female'))`, and three `SMALLINT NOT NULL`
   appearance picks `hairstyle`, `hair_colour`, `skin_shade`, each `CHECK (≥ 0)`. A pick is a
   0-based index into its race's range: `0 ≤ hairstyle < races.hairstyles`, and so on.
9. **Gender is male or female on every class, with no stat effect** *(decided)*. It picks the body
   build FS-4X983 draws and nothing else.
10. **The backfill** *(charter default — reason: nobody's character changes on ship day)*. The
    migration gives every existing row, live and soft-deleted alike, race `human`, the gender its
    class has today, and the picks that draw today's figure, then sets the columns `NOT NULL`:

    | `class_id` | `gender` | `hairstyle` | `hair_colour` | `skin_shade` |
    |---|---|---|---|---|
    | `warrior` | `male` | 0 (cropped; under the helm) | 2 (dark) | 1 (today's tone) |
    | `mercenary` | `male` | 1 (tied at the nape, with its beard) | 2 (dark) | 1 (today's tone) |
    | `archer` | `female` | 1 (tied at the nape; under the cowl) | 2 (dark) | 1 (today's tone) |
    | `mage` | `female` | 2 (long loose) | 2 (dark) | 1 (today's tone) |
    | any other | `male` | 0 | 2 | 1 |

    The indices follow FS-4X983's Human lists (hairstyles: cropped · tied at the nape · long loose;
    hair colours: flax · brown · dark · grey; skin shades: fair · today's tone · weathered brown),
    and FS-4X983 keeps that order so these picks draw today's figure *(v1 — reason: the migration
    needs literal numbers before FS-4X983's art lands)*.
11. **A create carries race, gender and appearance**, and character-service refuses it *(charter
    default — reason: like the spaced or taken name)* as `ErrInvalidInput` with a reason, writing
    nothing, when:
    - the race is empty or no row of `races` has that id: "No such people.";
    - the gender is not `male` or `female`: "A hero is a man or a woman.";
    - a pick is below 0 or not below its race's count: "No such hairstyle for that people." (and
      "hair colour", "skin shade" alike).
    The reasons are *(v1 starting copy; the implementer may tune the wording)*. They are logged by
    character-service and never reach the client (R16) *(integrator correction 2026-11-29 — reason:
    FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*. The checks run after
    the class check and before the name checks, so a bad class still reads as today.
12. **Fixed forever** *(decided)*: no call changes a character's race, gender or appearance after
    the create. A soft-deleted character's name is freed as today; its choices go with it.
13. **Every character read** (create, list, get) carries the character's race id, gender and three
    picks, and the **race bonus**: its race row's four bonuses, joined in by character-service on
    the read *(charter default — reason: one source; game-service gets the bonus with the character
    it seats and keeps no copy of the catalogue)*.

### §C. The wire (common proto, api-gateway)

14. **`character.proto`** (game-server/common) gains *(charter default)*, on the next free field
    numbers:
    - `message Attributes { int32 strength; int32 agility; int32 intelligence; int32 vitality; }`
    - `message Appearance { int32 hairstyle; int32 hair_colour; int32 skin_shade; }`
    - `message Race { string id; string name; string lore; Attributes bonus; int32 hairstyles;
      int32 hair_colours; int32 skin_shades; }`
    - `rpc ListRaces(google.protobuf.Empty) returns (ListRacesResponse)`, with
      `ListRacesResponse { repeated Race races; }`, in `position` order (R7);
    - `CreateCharacterRequest` gains `string race`, `string gender`, `Appearance appearance`;
    - `Character` gains `string race`, `string gender`, `Appearance appearance` and
      `Attributes race_bonus` (R13).
    The `.proto` is edited and the Go regenerated with `make gen`; the generated Go is never
    hand-edited.
15. **New gateway route `GET /api/races`** (`list-races`) *(charter default)*: the catalogue, with
    lore, bonuses and the per-race counts (§API surface), authed like the other character routes
    (the `characters` tag, `protect`, the bearer scheme). The gateway passes the catalogue through
    and decides nothing about it.
16. **`POST /api/characters` requires `race`, `gender` and `appearance`** *(charter default)*. A body
    missing any of them, or an `appearance` missing any of its three members, is a shape failure at
    the edge (`422 · VALIDATION_FAILED`, naming the missing member). Whether a race exists, a gender
    is one of the two and a pick is in range is character-service's rule (R11; ADR-0001: the edge
    never restates a downstream rule). An unknown race, a gender that is neither `male` nor
    `female`, or a pick out of its race's range is refused by character-service with R11's reason,
    which is logged server-side. Through the gateway it is `400 · VALIDATION_FAILED` with the
    gateway's generic detail, exactly as a spaced name is today: character-service's
    `InvalidArgument` crosses gRPC as a fixed message, and no downstream text reaches the client
    (FS-22WKC R9–R10). No new cross-service mechanism carries the reason *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*.
17. **The gateway's `Character`** (create, list, get) gains `race`, `gender` and `appearance`, always
    present *(charter default)*. The race bonus stays off the public read: the creator reads
    bonuses from the catalogue *(v1 — reason: the charter lists race, gender and appearance on the
    reads; the bonus has one public home)*.
18. **The contract is generated** *(charter default)*: the handlers are edited, then `make openapi
    client` (game-server/api-gateway) regenerates `openapi.yaml` and
    `game-client/src/api/generated/`, committed with the change; neither is hand-edited
    (`docs/contract-guide.md`). `/api/characters` is already serialized, so there is no
    serialize-on-touch slice.
19. **The new required request members are a deliberate break.** `make openapi-breaking` flags
    them; each is allowlisted in `game-server/.oasdiff-ignore` (one line per member, in the file's
    documented format), with a comment naming FS-KHVYR R16. The new response members and the new
    route are additive.

### §D. Seating: the race bonus (game-service)

20. **The character in play carries the choices.** `types.CharacterInPlay` gains the race id, the
    gender, the three appearance picks and the race bonus, filled from the character read
    (`grpc/character` `toCharacterInPlay`). Every copy of the character in play carries them as it
    carries `PassiveRanks` (FS-8RZ51): the queue entry, a run handoff and a field visit serialize
    the struct whole, so no matchmaker or match-queue code changes *(charter default — reason: never
    touch the matchmaker)*.
21. **The bonus is added once, at seating** *(charter default)*: the body's attributes are the
    class base plus `(level − 1) ×` its growth (FS-BDA7X R18–19, `classAtLevel`), plus the race
    bonus. It is not grown with level: a level-up in a run adds the class growth alone, as today.
    It is part of the base (`StatsComponent`), never the passive tree's `PassiveBonusComponent`,
    and it applies wherever a body is seated: the town, a field and a run.
22. **No catalogue in game-service** *(charter default — reason: one source)*. game-service never
    reads the race table or a copy of it, never validates a race, and never accepts a race, gender,
    appearance or bonus from a client. A character in play with no race bonus (an all-zero one)
    seats with nothing added.

### §E. The state broadcast (game-service, game-client types)

23. **Race, gender and appearance on every player entry** *(charter default — reason: as
    specialization rides there, FS-E1ZDG R9)*: `PublicPlayerState` gains `race` (string), `gender`
    (string) and `appearance` (`{hairstyle, hair_colour, skin_shade}`, snake_case like the rest of
    the world state), so `current_player` and every `other_players` entry carry them, in every
    world. They come from the character the body was seated from, never from a client. Each is
    absent when the character in play has none (`omitempty`), which after the backfill happens only
    for a character in play built before this change (R20, Edge States).
    **They also ride on each member entry of `party_update`** (FS-NCC9J R21, FS-R82NV R21):
    `race`, `gender` and `appearance` `{hairstyle, hair_colour, skin_shade}`, snake_case and shaped
    exactly as on `PublicPlayerState`, taken from the character the member is seated as, never
    from a client. They are carried through the party's Redis record (FS-NCC9J R1, beside the
    member's name and class), written once by the member's own pod as they join (a create, an
    invite that creates the party, an accept, a matched party), and travel in the cross-pod
    `party_update` letter (FS-NCC9J R5) as built from that record, so an off-pod member arrives
    with them too. The three are absent, never `null`, when the member's race is not set or their
    record was written before this change; absence keys on the race, never on a zero appearance
    (picks of 0/0/0 are valid). `reserved` entries are unchanged *(integrator correction
    2026-11-29 — reason: FS-4X983 R32–R33 want party busts in each member's own race, gender and
    appearance, and the party wire carried none; found in I-4X983-3's review, built as
    I-KHVYR-9)*.
24. **The race bonus is not on the broadcast.** It is already in the body's attributes. Nor is it
    on a `party_update` member entry or the party's Redis record *(integrator correction
    2026-11-29 — reason: FS-4X983 R32–R33 want party busts in each member's own race, gender and
    appearance, and the party wire carried none; found in I-4X983-3's review, built as
    I-KHVYR-9)*.
25. **game-client's world-state types mirror the fields** (`src/types/gameState.ts`,
    `PublicPlayerState`), all optional. Nothing in this FS draws them; FS-4X983 does.

### §F. The creator (game-client)

26. **Two steps** *(charter default — reason: keeps today's class screen untouched)*.
    **Step 1** is today's `CharacterCreationScene` class screen: its title, class cards, plinth
    figure and lore and stats panel are unchanged. Its name row moves to step 2, and its
    primary button reads **NEXT** in place of CONFIRM CREATION. CANCEL still returns to the main
    menu.
27. **Step 2** is the race and appearance step, laid out in the menu chrome step 1 uses
    (design guideline; Bone & Soot menus). It holds:
    - **race cards**, one per race the catalogue answers, in its order, each with the race's name;
      the chosen card's **lore** and **bonus** show in the panel. The bonus is worded from the
      catalogue's four numbers, non-zero ones only, in Str, Agi, Int, Vit order: "+3 Strength · +2
      Vitality", "+1 Strength · +1 Agility · +1 Intelligence · +1 Vitality" *(v1)*;
    - a **gender pick**: Male · Female;
    - three **appearance pickers**: Hairstyle, Hair colour, Skin shade, each stepping through the
      chosen race's count (from the catalogue), shown as "Hairstyle 2 / 3" until FS-4X983 gives
      them swatches *(v1)*;
    - a **turning preview** of the figure: it turns through the eight facings, one step every 0.8 s
      *(v1)*, idle. The figure art is FS-4X983's (bareheaded, raced, recoloured). Until that lands
      the preview draws the chosen class's base sheet *(charter default)*;
    - the **name field** with REROLL (step 1's, moved);
    - **BACK** (to step 1, keeping the class pick) and **CONFIRM CREATION**.
28. **The catalogue is read from `GET /api/races`** *(charter default)*, once per visit to the
    scene; the race cards never come from client data (`game-client/CONTEXT.md`, *Race*).
29. **Step 2's starting picks** *(v1 — reason: an untouched step 2 makes today's character)*: race
    Human, the class's old gender (R10), and the class's backfill picks (R10). Changing race keeps
    each pick, held into the new race's range (all four ranges are equal today). Changing class on
    step 1 and coming back resets gender and picks to the new class's starting ones, unless the
    player has changed them.
30. **CONFIRM CREATION** sends the class, name, race, gender and appearance. The creator never
    offers an out-of-range pick: its pickers show only the race's counts (R27). A refusal keeps the
    player on step 2 with a line shown (`creationRefusal`). A `400 · VALIDATION_FAILED` shows the
    creator's own fixed line, keyed on the code and never on the server's detail: "The ledger will
    not take this hero." *(v1 starting copy; the implementer may tune the wording)*. A 409 still
    shows the "taken" line, and anything else the ledger unreachable, as today *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*. A spaced
    name is refused on the client before sending, as today (FS-KCQ06). Success goes to the main
    menu, as today.
31. **The legacy local import** (`src/characters/roster.ts`, FS-BDA7X R40) creates its characters
    as the backfill would: race Human, the class's old gender and the class's backfill picks *(v1 —
    reason: a character carried over from the browser must arrive as one already on the server
    did)*. One client table of the class defaults (R10) serves the import and R29.

### §G. Names and class copy (game-client)

32. **Random names per race × gender** *(charter default)*, client data, replacing each class's
    `randomNames` in `classLore.ts`. REROLL and the first name step 2 shows draw from the chosen
    race's and gender's list. A change of race or gender re-rolls the name only while it is still a
    rolled one; a name the player typed stays *(v1)*. A race id with no list (a race added later)
    draws from Human's list for that gender. Every name is one word of at most 16 characters
    (FS-KCQ06; the creator's 16-character cut). Starting lists *(v1; the implementer may tune)*,
    as tuned in `game-client/src/data/raceNames.ts` *(integrator correction 2026-11-29 — reason:
    six names were tuned in code under R32's leave (4df2619f) to keep the medieval barrow voice:
    Human male Valerius → Osric, Human female Astra → Hild (sci-fi), Orc male Gragas → Thrag
    (another game's champion), Dusk Elf male Zephyrus → Aelthir, Dusk Elf female Valence → Vespera
    and Arcana → Evaine (words, not names))*:

    | Race | Male | Female |
    |---|---|---|
    | Human | Gareth, Osric, Tharon, Ulric, Corvane, Aldric | Maelis, Fallon, Hild, Isolde, Wenna, Elsabet |
    | Orc | Thrag, Brannoch, Hask, Urzog, Krull, Morgash | Vesh, Grisha, Uzra, Sharog, Yagra, Murza |
    | Dusk Elf | Kaelen, Sylvan, Aelthir, Vaelor, Caelith, Ithrandel | Lirael, Sereth, Ysolde, Nimariel, Vespera, Evaine |
    | Erfanthan | Mordaunt, Orvek, Thessal, Gaunvar, Skeld, Ivarn | Ashka, Veyl, Sorrin, Ilvenne, Quessa, Dravh |

33. **Class lore is gender-neutral** *(charter default)*. The one gendered line, the mercenary's
    description, becomes: "Sworn to no banner, bound by no oath but the coin. Turns the barrow's
    blows aside on a notched blade, and when the dead have spent their strength, answers every one
    of them at once." The other three are already neutral and stay as they are.

### §H. What does not change

34. **The stats overlay** (FS-HRH2J) shows totals only, with no race line *(charter default)*. It
    is not changed by this FS. (It shows the class card's numbers, gear and passives today, and no
    attribute totals, so the race bonus shows only on the creator's race card.)
35. **The matchmaker** (game-service `match_queue`, the K2HKP matchmaker) is not touched *(charter
    default)*. R20 rides the struct it already carries.
36. **The main menu's hero, the character list, party frames, nameplates, chat and the settlement
    record** show no race *(charter default)*. *(Reading, integrator correction 2026-11-29 —
    reason: "show no race" was open to reading as a figure drawn in no race, against FS-4X983
    R32–R33):* "no race" means no race text or label. A party frame names no race, but its bust's
    figure is drawn in the member's race, gender and appearance (FS-4X983 R32, from R23's
    `party_update` fields).

## User Stories

1. As a new player, I want to choose my character's people, so that my hero is someone, not only
   a class.
2. As a new player, I want to read each race's lore on its card, so that I choose a people I like
   the story of.
3. As a new player, I want to see each race's starting bonus, so that I can pick one that suits my
   class.
4. As a new player, I want every race to be a fair pick for my class, so that I choose by taste and
   not by a big number.
5. As a warrior or mercenary, I want the Orc's strength and vitality on offer, so that my class has
   a natural people.
6. As a mage, I want the Dusk Elf's intelligence on offer, so that my class has a natural people.
7. As an archer, I want the Erfanthan's agility on offer, so that my class has a natural people.
8. As a player who can't decide, I want Human to be good enough at everything, so that the default
   is never a mistake.
9. As a new player, I want to choose male or female on any class, so that the class does not pick
   my hero's gender for me.
10. As a new player, I want gender to change nothing but the body, so that I never pick it for
    stats.
11. As a new player, I want to pick a hairstyle, a hair colour and a skin shade from my race's own
    set, so that my hero looks like one of their people.
12. As a new player, I want to see my figure turn while I choose, so that I see the choice from
    every side.
13. As a new player, I want today's class screen first, unchanged, so that I choose what I play
    before who I am.
14. As a new player, I want to go back to the class screen without losing my class, so that I can
    reconsider.
15. As a new player, I want a random name that fits my race and gender, so that an orc is not
    called Aldric.
16. As a new player, I want a name I typed kept when I change race, so that my choice is not
    thrown away.
17. As a new player, I want a refused choice to tell me why, so that I can fix it.
18. As a player, I want my race, gender and look fixed once made, so that my hero stays who they
    are.
19. As a player with characters made before races, I want them unchanged in look and in stats,
    except the Human bonus, so that ship day changes nothing I chose.
20. As a player, I want my race's bonus in my attributes wherever I play, so that the choice
    matters in town, the fields and the Spire.
21. As a player, I want the bonus to stay the same as I level, so that it stays small.
22. As a player in a party, I want my teammates drawn with their race, gender and look, so that I
    know who is who (drawn by FS-4X983 from the broadcast, and in the party frames' busts from
    `party_update` *(integrator correction 2026-11-29 — reason: FS-4X983 R32–R33 want party busts
    in each member's own race, gender and appearance, and the party wire carried none; found in
    I-4X983-3's review, built as I-KHVYR-9)*).
23. As a player carried over from browser-kept characters, I want them imported as Humans with
    their class's old look, so that they arrive as every other old character did.
24. As the owner, I want the races, bonuses and lore in one table, so that retuning a bonus is a
    data change, not a release of two services.
25. As the owner, I want character-service to validate the choices without knowing the art, so
    that adding a hairstyle is a count and a bake.
26. As a developer, I want the race bonus to come with the character read, so that game-service
    keeps no second copy of the catalogue.
27. As a developer, I want race, gender and appearance on the state broadcast, so that every client
    draws every figure from one source.
28. As a developer, I want the contract regenerated and the request break allowlisted on purpose,
    so that the break is chosen, not discovered.
29. As a developer, I want game-service never to take a race or a look from a client, so that no
    one can claim a bonus they did not pick.

## Acceptance Criteria

**The race table and the catalogue**

- [ ] A character-service migration creates `races` with the columns and checks of R3 and seeds the
      four rows of R4 with R5's lore verbatim; its down migration drops the table.
- [ ] `ListRaces` answers the four races in `position` order: human, orc, dusk_elf, erfanthan, each
      with name, lore, bonus and counts as seeded.
- [ ] `GET /api/races` answers 200 `RaceList` with the same four, camelCase (§API surface); without
      a token it answers `401 · UNAUTHENTICATED`; with character-service down, `503 ·
      SERVICE_UNAVAILABLE`.

**The character's choices**

- [ ] A migration adds `race_id` (FK to `races`), `gender` (CHECK male/female) and the three
      `SMALLINT` picks (CHECK ≥ 0) to `characters`, backfilled per R10 for live and soft-deleted
      rows, then `NOT NULL`; its down migration drops them.
- [ ] After the migration a warrior row reads `human`, `male`, picks 0/2/1; a mercenary `human`,
      `male`, 1/2/1; an archer `human`, `female`, 1/2/1; a mage `human`, `female`, 2/2/1.
- [ ] A create with race `orc`, gender `female`, picks 2/3/2 makes the character and every read
      returns those choices and race bonus 3/0/0/2.
- [ ] A create with an unknown race, a gender of `other`, a pick of −1, or a pick equal to its
      race's count is refused `ErrInvalidInput` with R11's reason, logged server-side, and writes
      nothing; through the gateway each is `400 · VALIDATION_FAILED` with the gateway's generic
      detail, as a spaced name is, and no R11 reason in the body *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*.
- [ ] A gateway create missing `race`, `gender`, `appearance` or one of `appearance`'s members is
      `422 · VALIDATION_FAILED` and never reaches character-service.
- [ ] A bad class still reads "unknown class" first; a spaced name with good choices is refused as
      today (FS-KCQ06).
- [ ] `list-my-characters` and `get-character` return `race`, `gender` and `appearance` on every
      character, and no race bonus.
- [ ] `character.proto` carries R14's messages and fields; the Go is regenerated by `make gen`, not
      hand-edited.
- [ ] `openapi.yaml` and `game-client/src/api/generated/` are regenerated by `make openapi client`,
      not hand-edited, and committed with the change; `make openapi-breaking` passes with only R16's
      required request members allowlisted in `.oasdiff-ignore`, each line commented with FS-KHVYR.

**Seating and the broadcast**

- [ ] An Orc warrior at level 1 is seated at Str 11, Agi 4, Int 2, Vit 11; at level 5, at Str 19,
      Agi 4, Int 2, Vit 19 (base 8/4/2/9, four levels of +2 Str +2 Vit, then +3 Str +2 Vit).
- [ ] A Human mage at level 1 is seated at 3/4/10/4.
- [ ] A level-up in a run adds the class growth alone; the race bonus does not grow.
- [ ] The bonus applies in the town, a field and a run alike, and is in `StatsComponent`, not in
      `PassiveBonusComponent`.
- [ ] A character in play through a queue entry and a run handoff arrives with its race, gender,
      appearance and bonus; no file under the matchmaker or match-queue code changed.
- [ ] game-service holds no race table or catalogue copy, and no client message sets a race,
      gender, appearance or bonus.
- [ ] `current_player` and every `other_players` entry carry `race`, `gender` and `appearance`
      (`hairstyle`, `hair_colour`, `skin_shade`) for a seated character; a character in play
      without them sends none of the three. `gameState.ts` mirrors them as optional fields.
- [ ] Every `party_update` member entry carries `race`, `gender` and `appearance` (`hairstyle`,
      `hair_colour`, `skin_shade`) matching the character that member is seated as, a Human with
      picks 0/0/0 included, for a member on the same pod, one on another pod (told through a
      `party_update` letter) and a matched party's remote member; a member without a race, or
      whose record predates this change, sends none of the three keys; no member entry or record
      carries the race bonus. (R23, R24) *(integrator correction 2026-11-29 — reason: FS-4X983
      R32–R33 want party busts in each member's own race, gender and appearance, and the party
      wire carried none; found in I-4X983-3's review, built as I-KHVYR-9)*

**The creator**

- [ ] Step 1 shows today's title, class cards, plinth figure and lore and stats panel, with no name
      row, and NEXT and CANCEL buttons.
- [ ] NEXT opens step 2 with the class kept; BACK returns to step 1 with the class kept.
- [ ] Step 2 shows a card per race from `GET /api/races` in its order; the chosen card's lore and
      bonus wording (R27) show in the panel; nothing about a race comes from client data.
- [ ] Step 2 starts at Human, the class's old gender and the class's backfill picks.
- [ ] Each appearance picker steps through the chosen race's count and wraps; changing race keeps
      the picks within range.
- [ ] The preview turns through the eight facings every 0.8 s and draws the chosen class's base
      sheet until FS-4X983 lands.
- [ ] CONFIRM CREATION sends class, name, race, gender and appearance; a `400 ·
      VALIDATION_FAILED` shows the creator's fixed line (R30), not the server's detail, and keeps
      the player on step 2; a 409 shows the "taken" line and anything else the ledger unreachable,
      as today; success goes to the main menu *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*.
- [ ] With the catalogue unreachable, step 2 says the ledger is out of reach and offers RETRY, and
      CONFIRM CREATION sends nothing.
- [ ] The legacy local import sends Human, the class's old gender and the class's backfill picks.
- [ ] REROLL draws from the chosen race × gender list (R32); a typed name survives a race or gender
      change; a rolled one is re-rolled. `classLore` has no `randomNames`.
- [ ] The mercenary's class description reads as R33, and no class copy has a gendered pronoun.
- [ ] The stats overlay is unchanged.
- [ ] Browser check (HITL): on the local stack, make a character of each race and both genders,
      reload, enter the hub and a run, and see the choices kept, an existing character unchanged,
      and the class screen as it was.

## Edge States

- **Empty catalogue or catalogue read failed:** step 2 shows "The ledger is out of reach." with
  RETRY in the race card area; no race is chosen and CONFIRM CREATION refuses locally without
  sending. Step 1 is not affected.
- **Slow catalogue:** step 2 opens at once with the race area loading; the gender pick, the name
  and BACK work; CONFIRM waits for the catalogue.
- **A race added later** (a fifth row): it shows as a card, its counts drive the pickers, and its
  names fall back to Human's lists (R32). FS-4X983 must bake its heads before it is seeded.
- **A count lowered later:** existing picks beyond the new count stay stored and are read as they
  are; FS-4X983 draws an out-of-range pick as index 0. A count is never lowered without a
  migration that remaps the picks *(v1)*.
- **A race removed:** the foreign key refuses deleting a race any character holds.
- **A race deleted between the check and the insert** (data change mid-create): the foreign key
  refuses the insert, answered as the unknown-race refusal.
- **Old client during rollout** (a cached page sending only name and class): `422 ·
  VALIDATION_FAILED` at the edge; that page's creator shows "the ledger is out of reach" (it maps
  only 400 and 409) until it reloads. Accepted: client and gateway ship together.
- **A character in play built before this change** (a queue entry or handoff written by a pod on
  the old code during a rolling deploy): it seats with no race bonus and broadcasts no race, gender
  or appearance; FS-4X983 draws today's figure for a player with none. The next seat reads the
  character again and carries them.
- **A party record written before this change** (a party already in Redis at deploy, or a
  `party_update` letter from a pod not yet rolled): its members carry no race, gender or
  appearance, and their entries send none; FS-4X983 draws their bust as it draws a player with none. A member who joins
  afterwards carries theirs *(integrator correction 2026-11-29 — reason: FS-4X983 R32–R33 want
  party busts in each member's own race, gender and appearance, and the party wire carried none;
  found in I-4X983-3's review, built as I-KHVYR-9)*.
- **Two creates racing for one name:** as today, the unique index decides; the loser is `409 ·
  ALREADY_EXISTS`.
- **Concurrent edits to a character's choices:** none exist; nothing writes them after the create.
- **Soft-deleted character:** keeps its stored choices; its name is freed as today.
- **Unauthorized:** `GET /api/races` and `POST /api/characters` without a valid token are `401 ·
  UNAUTHENTICATED`, as every character route.
- **Disconnected mid-create:** as today; a create that reached the server exists on the next list.
- **The Guardian's great helm** shows no race at all except on bare skin (FS-4X983, accepted).

## API surface

**Conventions:** as FS-BDA7X §API surface: typed Huma operations under the `characters` tag, all
protected, camelCase wire, problem+json errors through the seam as `status · code`, identity from
the token only. Domain rules (race exists, gender, pick ranges) are character-service's; the edge
checks shape only.

| Op | Method + Path | Query/Params | Request body | Response | Errors |
|----|---------------|--------------|--------------|----------|--------|
| `list-races` **(new)** | GET `/api/races` | — | — | 200 `RaceList` | `401 · UNAUTHENTICATED`; `500 · INTERNAL_ERROR`; `503 · SERVICE_UNAVAILABLE` |
| `create-character` **(changed; request break allowlisted, R19)** | POST `/api/characters` | — | `CharacterCreate` (gains required `race`, `gender`, `appearance`) | 201 `Character` | unchanged, plus: `400 · VALIDATION_FAILED` (unknown race, gender not male or female, a pick out of its race's range — character-service's rule, R11; the gateway's generic detail, never R11's reason, R16 *(integrator correction 2026-11-29 — reason: R16's "as today" was false, and FS-22WKC R9–R10 rule out carrying a downstream reason to the client)*); `422 · VALIDATION_FAILED` (missing `race`, `gender`, `appearance` or an `appearance` member) |
| `list-my-characters` **(changed, additive)** | GET `/api/characters` | unchanged | — | unchanged; each `Character` gains `race`, `gender`, `appearance` | unchanged |
| `get-character` **(changed, additive)** | GET `/api/characters/{characterId}` | unchanged | — | unchanged; `Character` gains `race`, `gender`, `appearance` | unchanged |

**`RaceList` (new):**

| Field | Type | Notes |
|---|---|---|
| `races` | `Race[]` | required; in catalogue order (R7); no paging |

**`Race` (new, read-only):**

| Field | Type | Notes |
|---|---|---|
| `id` | string | required; the slug (`human`, `orc`, `dusk_elf`, `erfanthan`) |
| `name` | string | required; display name |
| `lore` | string | required; the card text |
| `bonus` | `Attributes` | required |
| `hairstyles` | int32 ≥ 1 | required; how many the race offers |
| `hairColours` | int32 ≥ 1 | required |
| `skinShades` | int32 ≥ 1 | required |

**`Attributes` (new, read-only):** `strength`, `agility`, `intelligence`, `vitality`: int32 ≥ 0,
all required.

**`Appearance` (new; request and response):**

| Field | Type | Notes |
|---|---|---|
| `hairstyle` | int32 | required; 0-based; range decided by character-service |
| `hairColour` | int32 | required; as `hairstyle` |
| `skinShade` | int32 | required; as `hairstyle` |

**`CharacterCreate` (request; writable fields only), additions:**

| Field | Type | Notes |
|---|---|---|
| `race` | string | required; a race id (decided by character-service) |
| `gender` | string | required; `male` or `female` (decided by character-service) |
| `appearance` | `Appearance` | required; no unknown members |

**`Character` (response), additions:** `race` (string, required), `gender` (string, required,
`male` or `female`), `appearance` (`Appearance`, required). No race bonus.

**gRPC (character-service, not OpenAPI):** R14. **World state (game-service, not OpenAPI):** R23,
`PublicPlayerState` and each `party_update` member entry *(integrator correction 2026-11-29 —
reason: FS-4X983 R32–R33 want party busts in each member's own race, gender and appearance, and
the party wire carried none; found in I-4X983-3's review, built as I-KHVYR-9)*.

## Out of Scope

- A barber, rebirth or any change of race, gender or appearance after creation.
- Races for NPCs, hub residents or monsters.
- Race in party frames, nameplates, the main menu's hero or the character list, as text or a
  label (R36's reading; a party bust's figure is drawn in the member's race, FS-4X983 R32)
  *(integrator correction 2026-11-29 — reason: as R36's reading)*.
- How race, gender and appearance are drawn: the body sheets, head layers, ears, tusks, recolour,
  swatches on the pickers and the bareheaded preview figure (FS-4X983, ADR-0105).
- A race line in the stats overlay, or attribute totals on the wire.
- Eye colour, a separate beard pick, penalties, race-locked classes. The one exception to eye
  colour: the Erfanthan's irises are a muted oxblood, fixed by the race and never a pick, drawn
  by FS-4X983 (P3, R38, R38a) *(integrator correction 2026-11-29 — reason: Kranti's "make
  erfanthan's eyes a little red", taken into FS-4X983 after this FS was written)*.
- The deeper Erfanthan background in any shipped text (R6).
- Monster magic, balance passes on the bonuses beyond the starting values.
