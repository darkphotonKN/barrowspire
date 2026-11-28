# FS-KHVYR: Races and character creation

> Status: draft · SPECIFICATION.md: `game-client/SPECIFICATION.md` "### Character" (race, gender and appearance at character creation); `game-server/api-gateway/SPECIFICATION.md` "### Characters" (race catalogue read · race, gender and appearance on character create and read); `game-server/game-service/SPECIFICATION.md` "### Races" (race stat bonuses at seating · race, gender and appearance in the state broadcast) → this FS · Sibling (same scoping session, 2026-11-29): [FS-4X983](4X983-layered-player-figures.md) (how race, gender and appearance are drawn) · Related: [FS-BDA7X](BDA7X-character-leveling.md) (the character row, seating and level growth), [FS-HRH2J](HRH2J-gear-and-stats-overlay.md) (the stats overlay), [FS-KCQ06](KCQ06-whisper.md) (a name is one word), [FS-E1ZDG](E1ZDG-specializations.md) (specialization on the character read and the broadcast, the nearest precedent), [FS-67QQY](67QQY-faces-on-the-human-cast.md) (the one shared face) · Related ADRs: [ADR-0105](../adr/0105-a-player-figure-is-a-baked-body-and-a-baked-head-layer-composited-and-recoloured-at-runtime.md) (the layered figure, realized by FS-4X983)

## Scoping notes (raw)

Residue from the 2026-11-29 scope-it session. Kranti's ask: a character creator with race and
gender; slight visual changes and small baseline stat bonuses ("balance not too big a deal since
they're small, but not 0"); race-fitting hair; "no other visual tweaks till later"; choices saved on
the character; a new race table holding the tracked stat bonuses and the lore; lore deepened from
his direction and stored somewhere. Not challenged: every decision below locked without pushback,
and the challenge-me offer at the pre-lock gate was declined ("Lock now"). Expensive pieces:
the `characters` migration and backfill, the public contract (a new read, new fields on create and
read, and new fields in the state broadcast).

### What today does

- `characters` (character-service, migration 000001): `id, player_id, class_id, name, level, exp,
  created_at, updated_at, deleted_at`. Unique lower(name) among live rows; one-word name check
  (000003). Passive ranks in `passive_ranks`. No race, no gender, no appearance.
- `CharacterCreate` carries `MemberID, Name, Class`. The proto `CharacterService` has
  Create/List/Get/Delete plus SpendPassivePoint. `/api/characters` and `/api/characters/{id}`
  are already in the OpenAPI contract, so there is **no serialize-on-touch slice ⓪**.
- Stats are `Strength, Agility, Intelligence, Vitality` (`components.StatsComponent`). Class bases
  in `game/session.go` (warrior 8/4/2/9, mage 2/3/9/3, archer 4/8/3/5, mercenary 7/7/2/7), grown per
  level by `ClassGrowth` in `classAtLevel` (`game/class_growth.go`). The passive tree's bonus is a
  separate `PassiveBonusComponent` built at seating (FS-8RZ51 R25), never written into the stats.
- Each class has a fixed gender today: knight and mercenary men, archer and wizard women
  (`tools/bake/page/characters/cast.js`, the per-class `*_BUILD` constants).
- `CharacterCreationScene` (client) picks class and name only; class lore is client data
  (`src/data/classLore.ts`), with a random name list per class.
- character-service has **no SPECIFICATION.md** (CLAUDE.md says so). The gateway lines carry its
  capabilities; this FS names character-service as the race table's owner.

### Decisions

1. **Four races:** Human (the default, today's look), Orc, Dusk Elf, Erfanthan (the game's own).
2. **The race table lives in character-service's database** and is the source of truth for the
   races, their stat bonuses and their lore (Kranti: "should be a new race table ofc with the
   tracked stats bonuses and lore"). A character row references its race. The client reads the
   catalogue through a gateway route (the creator's race cards); game-service gets the bonuses
   with the character it seats (the read it already makes), not from a copy of its own.
   *Reading:* the bonus travelling on the character read keeps one source; whether it is the
   race id plus a catalogue lookup or the bonus inline is for write-a-spec.
3. **Bonuses are flat attribute points, added once to the class base at seating, not grown with
   level.** Starting values (Kranti: "Yes, as drafted"):

   | Race | Str | Agi | Int | Vit | Natural fit |
   |---|---|---|---|---|---|
   | Human | +1 | +1 | +1 | +1 | anyone |
   | Orc | +3 | | | +2 | warrior, mercenary |
   | Dusk Elf | | +2 | +3 | | mage |
   | Erfanthan | | +3 | | +2 | archer, mercenary |

   Human is "all-round but lowest per bonus" (+4 total, spread); the others put +5 into two
   attributes. Every class has a natural race and no race is useless to anyone. No penalties.
   Retuning is a data change in the race table. Rejected: Erfanthan +3 Vit +2 Int (offered; it
   would leave Agi to the Dusk Elf and Human alone).
4. **Gender is male or female on every class, with no stat effect.** It chooses the body build
   (FS-4X983). Each class gains the build it lacks today (a female knight and mercenary, a male
   archer and wizard).
5. **Appearance is picked at creation, per race:** 3 hairstyles, 4 hair colours, 3 skin shades
   (Kranti chose this over "style + colour" without shades, and over "race and gender only").
   A male hairstyle may carry its beard; a beard is not a separate pick (Kranti, over a separate
   beard pick and over no beards). The concrete palettes and styles are FS-4X983 content.
6. **Race, gender and appearance are fixed forever** once the character is created. A barber or
   rebirth service is a later feature (Kranti picked "fixed forever" over "looks changeable
   later").
7. **Existing characters become Human, with the gender their class has today** (knight and
   mercenary male, archer and wizard female), and today's look as their appearance (the class's
   current hair, human skin). The backfill must reproduce today's figure, so nobody's character
   changes on the day this ships.
8. **game-service carries race, gender and appearance in the state broadcast** for the owner and
   for other players, so every client draws every figure right (as specialization rides
   `current_player` and `other_players`, FS-E1ZDG).
9. **The server validates a create's choices:** the race exists, the gender is one of the two, and
   each appearance index is in range for that race. A bad choice is refused with a reason, like
   the spaced or taken name today.

### Lore (Kranti: "add lore somewhere after you deepen it")

Voice: terse, grim, barrow-delve. Anchor: the Warden's story (FS-0XMCP R24) says that one morning
the town woke to a tower standing on the old barrow field. The client copy rule (game-client
CLAUDE.md): the enemy is the Spire and its Lich Lord. The creator card text, stored in the race
table:

- **Human.** The barrow-folk. They farmed the old field for a hundred years and buried their dead
  in it, and when the Spire rose on it one morning, they were the first to go in. Best at nothing,
  and so good enough at everything.
- **Orc.** Clan-reavers out of the burnt hills, who came for the Spire the way they come for
  anything: it was there, and it was guarded. They count a life by its scars and a death by who
  saw it.
- **Dusk Elf.** High-born of a court that keeps only twilight. They watched the barrow field long
  before men ploughed it, and they alone had a name for the Spire before it rose. They will not say
  it aloud.
- **Erfanthan.** They came up out of the deep places the week the Spire stood, grey as its stone
  and as cold, and asked the way to its door. They say they have come to fight for the Spire. No one
  has asked them which side.

Deeper background, not on the card, for later story beats (the Warden, lore lines, floor
carvings): the Erfanthan skin is the exact grey-blue of the Spire's stone. The oldest carvings on
its lower floors show figures with their slight ears. The Erfanthan don't say whether they
remember the place or were made by it. Kranti's direction: "mysterious and dark, hailed from the
depths to come fight for the spire, some strange mystery about spire might be related to them cuz
of their appearance". "Fight for the Spire" is deliberately two-edged: the Spire is the enemy.

### Edge cases raised

- **A soft-deleted character's name is freed today; its race is irrelevant.** Nothing new.
- **A character created by an old client** (no race, gender or appearance in the create): refuse,
  or default to Human and the class's old gender? Unsettled; see the open questions.
- **Class lore uses pronouns** ("He turns the barrow's blows aside", the mercenary); with gender
  open on every class, class copy needs neutral wording or per-gender variants.
- **Random names are per class** today; with race and gender they may want to be per race and
  gender (an orc called Aldric reads wrong).
- **The stats overlay (FS-HRH2J)** shows totals; whether the race bonus shows as its own part is
  open.
- **Monsters, hub residents and NPCs are untouched.** Races are a player choice only for now.

### Open questions (not settled)

- Creator layout and step order: race and gender before class, after it, or on one screen? Does
  the preview turn and show the figure bareheaded (the hidden-head rule, FS-4X983)?
- The race catalogue's shape on the wire: inline bonuses on the character read versus a race id
  plus the catalogue; whether game-service caches the catalogue.
- How appearance is stored: three small ints validated against per-race counts held in the race
  table, or ids of rows in per-race option tables. Counts in the race table keep the server
  ignorant of art while still validating.
- Old-client creates during rollout (refuse, or default).
- Name lists per race and gender; class lore pronouns.
- Whether the stats overlay itemises the race bonus.
- Slicing: game-server work is the human lane (CLAUDE.md); whether Kranti wants it as a few big
  human blocks is asked at `spec-to-issues`, not here.
