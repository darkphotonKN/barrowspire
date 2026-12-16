package game

import (
	"math"

	commonconstants "github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/*
	Monster tuning: every stat sheet and spawn rate in one place, so a developer
	can change a number, or force a monster, in a local build without hunting for
	it. FS-77AB6 §Requirements 19–22, 25. Every number is a starting value,
	expected to move in play.
*/

// Population.
const (
	// standard monsters per floor, a uniform integer in [min, max]
	MonsterCountMin = 8
	MonsterCountMax = 14

	// each standard monster is a brute of the floor's pool with probability
	// base + perFloor × (floor − 1), capped (FS-C8VM7 §C R21, R25)
	BruteShareBase     = 0.25
	BruteSharePerFloor = 0.10
	BruteShareCap      = 0.60

	// monster level = party level + step × (floor − 1) ± spread, at least 1
	MonsterLevelPerFloor = 1
	MonsterLevelSpread   = 1

	// no monster spawns closer than this to any delver, in px
	MonsterDelverExclusion = 350.0
	// minimum centre-to-centre gap between two monsters, in px. Twice the body
	// radius would merely stop them overlapping; this is wide enough that no two
	// share a MovementSystem spatial-hash cell (2 × PlayerRadius square), which
	// keeps one entity per cell (FS-QG1HR D4) from dropping a monster out of the
	// simulation.
	MonsterSpacing = 60.0
	// random positions tried per monster before it is skipped
	MonsterPlacementAttempts = 200
)

// A dungeon floor's population, by room and role (FS-KE075 §C R18–20, ADR-0061
// Decision 7). It replaces MonsterCountMin/Max on a dungeon floor only; the
// mix, levels, elite chance and demon above stay the floor's own.
const (
	// the floor's monsters besides a demon, held to [min, max] by topping up
	// ordinary rooms and trimming ordinary rooms, then corridors, then hall-pack
	// fodder, then treasure-guard packs: a sealed floor's fewer monsters
	// (FS-5FZ4J §D R21, from 30-45), fewer again room by room (FS-KE075
	// §Change: Room variety R83, from 15-25)
	DungeonMonstersMin = 8
	DungeonMonstersMax = 18

	// a hall is a room at least this many cells wide and tall (width × height,
	// as the generator draws rooms: up to 8 × 7; FS-KE075 §Change: Room
	// variety R66)
	HallMinWidth  = 7
	HallMinHeight = 6
	// a hall that is not the start or a treasure room holds one pack: a brute
	// of the floor pool and a uniform [min, max] of the pool's fodder, each
	// within the radius of the brute, in px (R82, from 1-3)
	HallPackFodderMin = 0
	HallPackFodderMax = 1
	HallPackRadius    = 160.0
	// brute spots a hall pack tries before it settles for the one that fitted
	// the most of its fodder
	HallPackBruteTries = 20

	// every room that rolled monsters and is not a hall holds a uniform [min,
	// max] rolled monsters (FS-KE075 §Change: Room variety R79, from 0-2 in
	// every room); a top-up never takes a room past RoomMonstersTopUpMax (R83,
	// from 3)
	RoomMonstersMin      = 1
	RoomMonstersMax      = 2
	RoomMonstersTopUpMax = 2

	// the corridors hold a uniform [min, max] rolled monsters in all, at most one
	// per corridor segment (R83, from 3-5)
	CorridorMonstersMin = 1
	CorridorMonstersMax = 3

	// a treasure room is guarded by one elite, or with this chance by a pack of
	// a uniform [min, max] elites; every guard is elite, its archetype rolled.
	// The floor's one treasure room is always held by a pack of 2-3
	// (FS-KX24C §D R16a, superseding R83's one elite or two at 0.25)
	TreasureGuardPackShare = 1.0
	TreasureGuardPackMin   = 2
	TreasureGuardPackMax   = 3

	// on every dungeon floor, Bone Archers take ghouls' places (FS-B4SG9 §B
	// R14–R17): a monster rolled for an ordinary room, a top-up included, that
	// comes up a ghoul is a Bone Archer instead at this share, and the first of
	// a hall pack's ghouls are Bone Archers, this many. Never a corridor's
	// monster or a treasure guard
	BoneArcherRoomShare = 0.25
	HallPackBoneArchers = 1
)

// Elites: promoted standard monsters, stats-only. FS-77AB6 §Requirements 23.
const (
	// each standard monster is an elite with probability
	// base + perFloor × (floor − 1), capped
	EliteChanceBase     = 0.03
	EliteChancePerFloor = 0.02
	EliteChanceCap      = 0.25

	// over its base at its level; every other stat is unchanged
	EliteHPMultiplier     = 2.5
	EliteDamageMultiplier = 1.5
)

// ElitePrefixes is the authored list an elite's name prefix is drawn from, as
// in "Dread Ghoul".
var ElitePrefixes = []string{"Dread", "Grave-sworn", "Hollow", "Barrow-cursed"}

// spireHeightOdds is how likely each Spire height is, as percentages of a run:
// the only place a run's height comes from. To force a height, edit this table
// in a local build (FS-M8CSE §A Requirements 1-2).
var spireHeightOdds = []struct{ Height, Weight int }{
	{3, 35},
	{4, 23},
	{5, 15},
	{6, 10},
	{7, 7},
	{8, 5},
	{9, 3},
	{10, 2},
}

// rollSpireHeight draws a run's height from spireHeightOdds.
func rollSpireHeight(rng populationRand) int {
	total := 0
	for _, row := range spireHeightOdds {
		total += row.Weight
	}

	draw := rng.IntN(total)
	for _, row := range spireHeightOdds {
		if draw -= row.Weight; draw < 0 {
			return row.Height
		}
	}
	return spireHeightOdds[len(spireHeightOdds)-1].Height
}

// The Tome of Filth and the Altar of Consecration. FS-3103M §B R5.
const (
	// the chance a run has a tome, rolled once with its height; 1 forces a
	// tome into every run in a local build
	TomeRunChance = 0.02
)

/*
	The tiered roster: eight families of variants, each variant unlocked at a
	tier of monster level. FS-C8VM7 §A R1-R9. The types and the functions that
	read it are in monster_roster.go.
*/

// Level tiers and the step rule.
const (
	// a level tier is this many monster levels, level tier 1 being levels 1-5;
	// the last level tier is open-ended
	LevelTierSpan = 5
	MaxLevelTier  = 6

	// step k of a family at level 1 is step 0's HP, damage, defence and magic
	// resistance times these growths to the k (defence at least the step
	// below's + 1), and its move speed plus k × the gain, in px/s (R5), paced
	// as every speed is (FS-TAGWA)
	VariantStepHPGrowth         = 1.2
	VariantStepDamageGrowth     = 1.15
	VariantStepMitigationGrowth = 1.25
	VariantStepSpeedGain        = 8 * commonconstants.PaceScale

	// each goblin spawned of a variant takes its blade + shield look at this
	// share, with this much more defence than the blade look (R8)
	GoblinShieldShare   = 0.5
	GoblinShieldDefense = 3
)

// The floor pool. FS-C8VM7 §C R19-R24.
const (
	// the variants a Spire floor draws from everything its tier unlocks
	FloorPoolSize = 5
	// a dark warrior variant weighs this in a pool draw; every other weighs 1
	DarkWarriorPoolWeight = 2
	// a floor holds at most min(cap, ⌊its monsters / per⌋) dark warriors
	// (FS-KE075 §Change: Room variety R83, from 12: the floor's thinner 8-18
	// keeps the one or two that 15-25 gave)
	DarkWarriorPer    = 8
	DarkWarriorCapMax = 4
)

// spireRoster is R3's table: each family's role and its variants, step 0
// first, with their unlock tiers and their monster abilities (FS-C8VM7 §B
// R11: in an old family only its tier-6 variant has one, in a new family
// every variant). A step past 0 is its family's step 0 under
// the step rule; only step 0 has a sheet of its own in monsterSheets.
var spireRoster = []monsterFamily{
	{Name: "Ghoul", Role: roleFodder, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeGhoul, Name: "Ghoul", Unlock: 1},
		{Archetype: components.MonsterArchetypeGhast, Name: "Ghast", Unlock: 3},
		{Archetype: components.MonsterArchetypeRavener, Name: "Ravener", Unlock: 6, Ability: pounceAbility},
	}},
	{Name: "Skeleton", Role: roleRanged, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeBoneArcher, Name: "Bone Archer", Unlock: 1},
		{Archetype: components.MonsterArchetypeAshenArcher, Name: "Ashen Archer", Unlock: 4},
		{Archetype: components.MonsterArchetypeWightArcher, Name: "Wight Archer", Unlock: 6, Ability: volleyAbility},
	}},
	{Name: "Troll", Role: roleBrute, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeTroll, Name: "Troll", Unlock: 1},
		{Archetype: components.MonsterArchetypeCaveTroll, Name: "Cave Troll", Unlock: 3},
		{Archetype: components.MonsterArchetypeBloodTroll, Name: "Blood Troll", Unlock: 6, Ability: groundSlamAbility},
	}},
	{Name: "Thrall", Role: roleFodder, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeBarrowThrall, Name: "Barrow Thrall", Unlock: 1},
		{Archetype: components.MonsterArchetypePlagueThrall, Name: "Plague Thrall", Unlock: 4},
		{Archetype: components.MonsterArchetypeBlightborn, Name: "Blightborn", Unlock: 6, Ability: deathBurstAbility},
	}},
	{Name: "Ghost", Role: roleFodder, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeSpireWraith, Name: "Spire Wraith", Unlock: 1},
		{Archetype: components.MonsterArchetypeShade, Name: "Shade", Unlock: 2},
		{Archetype: components.MonsterArchetypePhantom, Name: "Phantom", Unlock: 4},
		{Archetype: components.MonsterArchetypeBanshee, Name: "Banshee", Unlock: 6, Ability: wailAbility},
	}},
	{Name: "Goblin", Role: roleFodder, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeGoblin, Name: "Goblin", Unlock: 2,
			ShieldLook: components.MonsterArchetypeGoblinShield, Ability: thrownDaggerAbility},
		{Archetype: components.MonsterArchetypeGoblinCutthroat, Name: "Goblin Cutthroat", Unlock: 3,
			ShieldLook: components.MonsterArchetypeGoblinCutthroatShield, Ability: thrownDaggerAbility},
		{Archetype: components.MonsterArchetypeGoblinReaver, Name: "Goblin Reaver", Unlock: 5,
			ShieldLook: components.MonsterArchetypeGoblinReaverShield, Ability: thrownDaggerAbility},
		{Archetype: components.MonsterArchetypeGoblinWarchief, Name: "Goblin Warchief", Unlock: 6,
			ShieldLook: components.MonsterArchetypeGoblinWarchiefShield, Ability: thrownDaggerAbility},
	}},
	{Name: "Ogre", Role: roleBrute, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeOgre, Name: "Ogre", Unlock: 4, Ability: rockThrowAbility},
		{Archetype: components.MonsterArchetypeOgreMauler, Name: "Ogre Mauler", Unlock: 5, Ability: rockThrowAbility},
		{Archetype: components.MonsterArchetypeOgreTyrant, Name: "Ogre Tyrant", Unlock: 6, Ability: rockThrowAbility},
	}},
	{Name: "Dark Warrior", Role: roleBrute, PoolWeight: DarkWarriorPoolWeight, Capped: true, Variants: []monsterVariant{
		{Archetype: components.MonsterArchetypeDarkWarrior, Name: "Dark Warrior", Unlock: 6, Ability: cleaveAbility},
		{Archetype: components.MonsterArchetypeDarkReaper, Name: "Dark Reaper", Unlock: 6, Ability: cleaveAbility},
	}},
}

/*
	Field tuning: the field worlds' numbers, beside the Spire's they derive from.
	FS-X2F2H §Requirements 26–29, 36–37 (D14–D16, D24, D26). Every number is a
	starting value, carried on each field place.
*/

// Field monsters.
const (
	// a field monster's level stats over the Spire's at the same level; an
	// elite takes the Spire's elite multipliers on top
	FieldStatFactor = 0.75

	// a spawn point rolls its next monster this long after its last one died,
	// in seconds
	FieldRespawnDelay = 45.0
	// how long a due respawn waits, in seconds, before trying again while a
	// player in play stands within MonsterDelverExclusion of the point
	FieldRespawnRetry = 1.0
	// a camp stands all its members again this long after its last one died,
	// in seconds, unless it names its own (FS-THHST §B R9)
	FieldCampRespawnDelay = 180.0
	// a camp member drawn farther than this from its camp's centre, in px,
	// resets the camp, unless it names its own (FS-THHST §B R10, §C R12)
	FieldCampTetherRadius = 600.0
	// a patrol stands this long at each point of its route, in seconds,
	// unless it names its own (FS-THHST §D R16)
	FieldPatrolPause = 2.0
	// a field boss stands again on its point this long after it died, in
	// seconds, unless its point names its own (FS-THHST §F R24)
	FieldBossRespawnDelay = 900.0
	// a field boss drawn farther than this from its chamber's centre, in px,
	// resets, unless its point names its own (FS-THHST §F R24, R27)
	FieldBossChamberRadius = 600.0
	// a dormant slot wakes when a player in play comes this close to its
	// prop, in px, unless it names its own (FS-THHST §E R18)
	FieldDormantWakeRadius = 180.0
	// a woken dormant monster rises this long, in seconds, before it can
	// move or strike (FS-THHST §E R19)
	FieldRiseDuration = 1.2

	// the Gentle Meadows' level band, inclusive
	MeadowsMinLevel = 1
	MeadowsMaxLevel = 2
	// the Gentle Meadows' dens' band, inclusive: a den's, never the place's,
	// so the boars keep theirs (FS-X2F2H §Change: A sprawling Meadows R76, W2)
	MeadowsWolfMinLevel = 2
	MeadowsWolfMaxLevel = 4
	// the Gentle Meadows' drop chance over the Spire's row (fieldDrops)
	MeadowsDropFactor = 0.35

	// the Forlorn Fen's level band, inclusive, and its drop chance over the
	// Spire's: the Forest's band and factor, unchanged (FS-T1V3G §B R17)
	FenMinLevel   = 8
	FenMaxLevel   = 12
	FenDropFactor = 0.5

	// the Wayfarers' Road's level band, inclusive, its drop chance over the
	// Spire's and its loose monsters' respawn delay, in seconds (FS-W7RM2 §A
	// R4)
	WayfarersRoadMinLevel     = 8
	WayfarersRoadMaxLevel     = 12
	WayfarersRoadDropFactor   = 0.6
	WayfarersRoadRespawnDelay = 90.0
)

// The Greywold Barrens. FS-94CK3 §C R18–R20, §B R13 (D2, D15).
const (
	// its level band, inclusive, its drop chance over the Spire's and its
	// points' respawn delay, in seconds
	BarrensMinLevel     = 12
	BarrensMaxLevel     = 16
	BarrensDropFactor   = 0.65
	BarrensRespawnDelay = 90.0
	// each standard spawn and respawn is a fallen soldier with this
	// probability; the rest are fallen ghouls
	BarrensFallenSoldierShare = 0.6
	// a Barrens chest restocks this long after it was first opened, in
	// seconds: the Forest's value, under its own name
	BarrensChestRestockDelay = 300.0
	// minimum centre-to-centre gap between two of its spawn points, in px
	BarrensSpawnSpacing = 260.0
	// no spawn point stands closer than this to the south arrival, in px,
	// nor than BarrensArrivalExclusion to any other arrival
	BarrensSouthArrivalExclusion = 500.0
	BarrensArrivalExclusion      = 400.0
	// the most keep-outs its layout lays, the castle's included
	BarrensWallBudget = 160
)

// Castle Varnhold's floors. FS-94CK3 §F R32, §B R13 (D7, D15).
const (
	// the Great Hall's level band, inclusive (F1)
	VarnholdHallMinLevel = 15
	VarnholdHallMaxLevel = 16
	// the Galleries' level band, inclusive (F2)
	VarnholdGalleriesMinLevel = 16
	VarnholdGalleriesMaxLevel = 17
	// the Royal Quarters' level band, inclusive (F3)
	VarnholdQuartersMinLevel = 17
	VarnholdQuartersMaxLevel = 18
	// the Keep's level band, inclusive (F4)
	VarnholdKeepMinLevel = 18
	VarnholdKeepMaxLevel = 19
	// every floor's drop chance over the Spire's and its posts' respawn
	// delay, in seconds
	VarnholdDropFactor   = 0.75
	VarnholdRespawnDelay = 240.0
	// a floor's chest restocks this long after it was first opened, in seconds
	VarnholdChestRestockDelay = 600.0
	// the most keep-outs a floor's plan derives, its furniture included
	VarnholdFloorWallBudget = 120
	// Sir Corvane's level on the Keep's boss point, and his chamber's radius
	// round the throne room's centre, in px: the room, the great doors outside
	// it. He stands again FieldBossRespawnDelay after he falls (§H R39)
	VarnholdBossLevel         = 20
	VarnholdBossChamberRadius = 650.0
)

// Field loot. FS-X2F2H §Requirements 33–34 (D13, D25).
const (
	// a field drop pile is the killer's alone this long after it lands, in
	// seconds; then anyone's
	FieldLootWindow = 30.0
	// a field drop pile is removed this long after it lands, in seconds, with
	// whatever it still holds
	FieldDropPileLifetime = 120.0
)

// FieldDropsAs names, for each field creature, the Spire archetype whose
// MonsterDrops row it drops as: a reference, never a copied chance. Any elite
// drops as EliteMonsterDrop. A creature with no entry drops nothing.
// FS-X2F2H §Requirements 31 (D17, D23).
var FieldDropsAs = map[components.MonsterArchetype]components.MonsterArchetype{
	// the Greywold Barrens' and Castle Varnhold's dead (FS-94CK3 §D R21, §G
	// R34): the fallen as the ghoul, the knight as the troll
	components.MonsterArchetypeFallenSoldier: components.MonsterArchetypeGhoul,
	components.MonsterArchetypeFallenGhoul:   components.MonsterArchetypeGhoul,
	components.MonsterArchetypeUndeadKnight:  components.MonsterArchetypeTroll,

	// fodder drops as Spire fodder (D23)
	components.MonsterArchetypeBoar: components.MonsterArchetypeGhoul,

	// the Ashmar Sands' creatures, fodder all (FS-RSRDG §C R21)
	components.MonsterArchetypeSunHusk:   components.MonsterArchetypeGhoul,
	components.MonsterArchetypeJackal:    components.MonsterArchetypeGhoul,
	components.MonsterArchetypeDustGhost: components.MonsterArchetypeGhoul,

	// the tombs' mummy: its sheet sits in the brute band, so it drops as the
	// troll (FS-RSRDG §D R22)
	components.MonsterArchetypeMummy: components.MonsterArchetypeTroll,

	components.MonsterArchetypeWolf: components.MonsterArchetypeGhoul,
	// the Forest's dead: FS-3QHQZ named no row, so they drop as the boar does
	components.MonsterArchetypeZombie: components.MonsterArchetypeGhoul,
	components.MonsterArchetypeGhost:  components.MonsterArchetypeGhoul,
	// the Fen's own dead (FS-T1V3G §B R14, R15): the drowned zombie as
	// fodder, the mire lurker as the troll
	components.MonsterArchetypeDrownedZombie: components.MonsterArchetypeGhoul,
	components.MonsterArchetypeMireLurker:    components.MonsterArchetypeTroll,
	// the Road's bandits as fodder; the always-elite brute drops as any elite
	// (FS-W7RM2 §D R15)
	components.MonsterArchetypeBanditCutthroat: components.MonsterArchetypeGhoul,
	components.MonsterArchetypeBanditArcher:    components.MonsterArchetypeGhoul,
	components.MonsterArchetypeBanditBrute:     components.MonsterArchetypeGhoul,
}

// The Forlorn Fen's population. FS-T1V3G §A R7, R9, R10, §B R11, R17.
const (
	// minimum centre-to-centre gap between two of the Fen's spawn points, in
	// px: the roomier Forest's, so its dead spread out as the Forest's did
	FenSpawnSpacing = 220.0
	// no spawn point stands closer than this to the arrival point, in px
	FenEntranceExclusion = 400.0
	// each standard spawn and respawn is a ghost with this probability; the
	// rest are the Fen's other dead
	FenGhostShare = 0.6
	// a Fen chest restocks this long after it was first opened, in seconds
	FenChestRestockDelay = 300.0
	// a dead Fen monster's point refills this long after its death, in
	// seconds: the place's own, not the shared FieldRespawnDelay
	FenRespawnDelay = 60.0
	// the most keep-outs the Fen's layout lays (water, stands, ruin and the
	// hut's walls together)
	FenWallBudget = 200
)

// The Ashmar Sands. FS-RSRDG §A R1, R5, R7–R9.
const (
	// its level band, inclusive, its drop chance over the Spire's and its
	// monsters' respawn delay, in seconds (R1)
	AshmarSandsMinLevel     = 12
	AshmarSandsMaxLevel     = 16
	AshmarSandsDropFactor   = 0.65
	AshmarSandsRespawnDelay = 90.0
	// the least gap between two of its spawn points, in px: few, spread out
	// (R7)
	AshmarSandsSpawnSpacing = 350.0
	// no spawn point stands closer than this to an arrival point, in px (R7)
	AshmarSandsArrivalExclusion = 450.0
	// no spawn point stands closer than this to the oasis' centre, in px:
	// above ResidentSpawnClearance (R5)
	AshmarSandsOasisClearance = 500.0
	// the cleft's gate to Ain Veshan stands at least this far from every
	// tomb door, in px, so it is never come upon on the way to a tomb
	// (FS-R1SG7 §B R8)
	AshmarSandsCleftTombClearance = 1800.0
	// the most keep-outs and dressing entries its layout lays (R8, R9)
	AshmarSandsWallBudget     = 150
	AshmarSandsDressingBudget = 160
)

// The Ashmar Sands' tombs, every level of each (FS-RSRDG §B R10, R13–R17).
const (
	// the Veiled Queen's one level's band, inclusive (R10)
	TombVeiledQueenMinLevel = 16
	TombVeiledQueenMaxLevel = 17
	// the Scribe-Priest's upper and lower levels' bands, inclusive (R10)
	TombScribePriest1MinLevel = 16
	TombScribePriest1MaxLevel = 17
	TombScribePriest2MinLevel = 17
	TombScribePriest2MaxLevel = 18
	// the Nine Kings' upper and lower levels' bands, inclusive (R10)
	TombNineKings1MinLevel = 18
	TombNineKings1MaxLevel = 19
	TombNineKings2MinLevel = 18
	TombNineKings2MaxLevel = 19
	// a tomb level's drop chance over the Spire's and its monsters' respawn
	// delay, in seconds, a woken sarcophagus's re-arm among them (R10, §D R24)
	TombDropFactor   = 0.75
	TombRespawnDelay = 240.0
	// a tomb container restocks this long after it was first opened, in
	// seconds: the Forest's 300 doubled (R15)
	TombChestRestockDelay = 600.0
	// the most keep-outs, dressing entries and braziers a level lays (R13,
	// R17)
	TombLevelWallBudget     = 120
	TombLevelDressingBudget = 60
	TombLevelBrazierBudget  = 6
	// the most urns and gold heaps a level's dressing lays (§Change: Owner
	// review 2026-12-06 OR3)
	TombLevelUrnCap  = 3
	TombLevelGoldCap = 4
	// no spawn point or dormant slot stands closer than this to a level's way
	// in, in px (R14)
	TombArrivalExclusion = 400.0
	// a king's level, its respawn delay in seconds (15 min) and its chamber's
	// radius round its chamber stamp, in px: the room, not through its walls
	// (R16, §D R25)
	TombKingLevel         = 20
	TombKingRespawnDelay  = 900.0
	TombKingChamberRadius = 420.0
)

// TombElitePrefixes names every tomb level's elites, as in "Gilded Mummy"
// (FS-RSRDG §B R10).
var TombElitePrefixes = []string{"Gilded", "Ancient", "Hollow-eyed"}

// AshmarSandsElitePrefixes names the Sands' elites, as in "Sunbaked Jackal":
// the field list with a desert word for "Scarred" (FS-RSRDG §A R1).
var AshmarSandsElitePrefixes = []string{"Sunbaked", "Old", "Great"}

// FieldElitePrefixes is the authored list a field elite's name prefix is drawn
// from, as in "Scarred Boar", in place of the barrow ElitePrefixes.
var FieldElitePrefixes = []string{"Old", "Scarred", "Great"}

// VarnholdElitePrefixes is the list every Greywold Barrens and Castle Varnhold
// world names its elites from, as in "Oathbroken Undead Knight" (FS-94CK3 §C
// R19, §G R36).
var VarnholdElitePrefixes = []string{"Oathbroken", "Rusted", "Forsworn"}

// The demon boss, Vorsk: no floor rolls it (FS-3103M §A R2). FS-77AB6
// §Requirements 21, 24.
const (
	// demon level = party level + floor offset + bonus, with no spread
	DemonLevelBonus = 2
	// random positions sampled for the demon; it takes the valid one farthest
	// from the delvers
	DemonPlacementSamples = 200
)

// The blood demon boss: rarer, tougher, never guaranteed. FS-VHGE7 §A R4, R6.
const (
	// blood demon level = party level + floor offset + bonus, with no spread
	BloodDemonLevelBonus = 3
)

// Daa'gon: the boss of a Master Spire's top floor. FS-M8CSE §E R24-R25.
const (
	// the Spire height that is a Master Spire: a height, not a mode
	MasterSpireHeight = 10
	// Daa'gon's level = party level + floor offset + bonus, with no spread
	DaagonLevelBonus = 5
)

// Champions: the boss of a height 3-9 run's top floor, a variant the floor's
// pool left out. FS-C8VM7 §D R26-R29. Its level is the demon's (demonLevel),
// its HP and damage the Demon sheet's at that level.
const (
	// a champion's defence and magic resistance over its variant's at its level
	ChampionMitigationMultiplier = 1.5
)

// ChampionNames and ChampionEpithets are the authored lists a champion's name,
// "<Name> the <Epithet>", is drawn from: clear of every elite prefix, Vorsk and
// Daa'gon (FS-C8VM7 §D R29, R4).
var (
	ChampionNames = []string{
		"Morgrath", "Skarn", "Ulveth", "Hesk", "Druun", "Caelith",
		"Bellakar", "Ashka", "Thule", "Grend", "Myrrow", "Saelk",
	}
	ChampionEpithets = []string{
		"Unburied", "Gnawer", "Ash-born", "Last Warden", "Rot-king", "Bone-crowned",
		"Patient", "Grieving", "Lantern-eater", "Twice-slain", "Pale", "Unforgiven",
	}
)

// BloodDemonChanceByFloor is the chance of a blood demon on each run floor,
// floor 1 first. A floor past its end uses the last row, so a taller Spire
// never quietly removes it. Its roll is independent of the demon's.
var BloodDemonChanceByFloor = []float64{0.02, 0.05, 0.10}

// MonsterCorpseLifetime is how long, in seconds, a dead monster lies broadcast as
// dead, so every client can play its death, before it is removed. FS-77AB6
// §Requirements 30.
const MonsterCorpseLifetime = 4.0

// The level curve. Speeds, radii and timings do not scale.
//
// Every speed below, a sheet's MoveSpeed and every shot's, is its full-pace
// figure times PaceScale (FS-TAGWA R2, ADR-0099); timings and reach are not.
const (
	// HP and damage × (1 + growth × (level − 1))
	MonsterPowerGrowth = 0.12
	// defense and magic resistance × (1 + growth × (level − 1))
	MonsterMitigationGrowth = 0.05
)

// monsterSheet is an archetype at level 1.
type monsterSheet struct {
	Name            string
	HP              int
	Damage          int
	AttackInterval  float64 // s
	WindUp          float64 // s
	AttackRange     float64 // px
	MoveSpeed       float64 // px/s, paced; delvers walk at DefaultSpeed and outrun every archetype
	Defense         int
	MagicResistance int
	AggroRadius     float64 // px
	LeashRadius     float64 // px
	// Moves is its second move; zero for an archetype with its one strike.
	Moves monsterMoves
	// Shot is the projectile it looses; zero for an archetype that strikes in
	// melee. With one, AttackRange is its shooting range.
	Shot monsterShot
	// Ability is its monster ability; zero for an archetype with none. A
	// roster archetype's is its variant's (spireRoster), never its sheet
	// literal's (FS-C8VM7 §B R10).
	Ability components.MonsterAbility
	// PoisonSeconds is how long each of its hits that costs health poisons
	// for; 0 for an archetype whose hits do not poison (FS-4EC7Z §E R18).
	PoisonSeconds float64
	// DamageMultiplier is its damage over what its level, promotion and
	// place make of it, applied last; 0 for an archetype that takes none.
	DamageMultiplier float64
}

// The mummy-king's strikes over its champion promotion and its place's factor
// (FS-RSRDG §Change: Owner review 2026-12-06 OR2). Starting value.
const MummyKingDamageMultiplier = 1.5

// The demons' two moves: the slam, their wind-up strike doubled and rationed,
// and the fire claw on the swings between. FS-VHGE7 §B R16–18, R24. Starting
// values.
const (
	// seconds from choosing a slam before the next slam can be chosen
	DemonSlamCooldown = 6.0
	// the slam's damage over the demon's level damage
	SlamDamageMultiplier = 2.0
	// seconds a claw is reported as `claw`, standing still, from the tick it
	// lands
	ClawShowFor = 0.4
)

// monsterMoves is an archetype's second move: with Claw, the fire claw beside
// its strike, which then becomes the slam. Which archetypes claw is this data,
// never a check on the archetype (FS-VHGE7 §B R15).
type monsterMoves struct {
	Claw           bool
	SlamCooldown   float64 // s
	SlamMultiplier float64
	ClawShowFor    float64 // s
}

var demonMoves = monsterMoves{
	Claw:           true,
	SlamCooldown:   DemonSlamCooldown,
	SlamMultiplier: SlamDamageMultiplier,
	ClawShowFor:    ClawShowFor,
}

// monsterShot is a ranged archetype's projectile. Which archetypes shoot is
// this data, never a check on the archetype (FS-B4SG9 §A R1).
type monsterShot struct {
	ProjectileType string  // what the client draws
	Speed          float64 // px/s
	Radius         float64 // px
	MaxFlight      float64 // px
}

// The Bone Archer's arrow: a hostile one, drawn apart from a party archer's.
// Its max flight catches a delver at the base speed who runs straight away
// from shooting range from the first tick of the draw (826 px of flight at
// full pace; under 850 at any slower pace, the wind-up not scaling: about
// 725 at 0.5).
// FS-B4SG9 §A R2. Starting values.
var boneArrowShot = monsterShot{
	ProjectileType: "bone_arrow",
	Speed:          420 * commonconstants.PaceScale,
	Radius:         8,
	MaxFlight:      850,
}

// The monster abilities: one special move each, on the archetypes the roster
// gives it to. FS-C8VM7 §B R11. Starting values.
var (
	// the Wight Archer's: three of its arrows fanned, within its shooting
	// range and over its shot's draw (the Bone Archer's sheet, stepped up)
	volleyAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityVolley, Shape: components.AbilityShots,
		MaxRange: 320, WindUp: 0.6, Cooldown: 5, Multiplier: 1.0,
		ProjectileType: boneArrowShot.ProjectileType, ShotSpeed: boneArrowShot.Speed,
		ShotRadius: boneArrowShot.Radius, ShotMaxFlight: boneArrowShot.MaxFlight,
		Shots: 3, Fan: 12,
	}
	// the Ravener's: a leap on the point its target stood on, then a small
	// circle where it lands
	pounceAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityPounce, Shape: components.AbilityLeap,
		MinRange: 120, MaxRange: 300, WindUp: 0.5, Cooldown: 6, Multiplier: 1.5,
		Radius: 60, LeapTime: 0.3,
	}
	// the Blightborn's: once, on its corpse, a fuse after its death
	deathBurstAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityBurst, Shape: components.AbilityDeathBurst,
		WindUp: 0.8, Multiplier: 2.0, Radius: 110,
	}
	// the Blood Troll's: a wide circle round itself, slow to wind
	groundSlamAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityGroundSlam, Shape: components.AbilityAreaAroundSelf,
		MaxRange: 90, WindUp: 0.9, Cooldown: 7, Multiplier: 1.5, Radius: 130,
	}
	// the Banshee's: the widest circle, the lightest hit
	wailAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityWail, Shape: components.AbilityAreaAroundSelf,
		MaxRange: 200, WindUp: 0.7, Cooldown: 8, Multiplier: 1.2, Radius: 180,
	}
	// every goblin's: its reach past melee
	thrownDaggerAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityDagger, Shape: components.AbilityShots,
		MinRange: 90, MaxRange: 260, WindUp: 0.4, Cooldown: 5, Multiplier: 1.0,
		ProjectileType: "thrown_dagger", ShotSpeed: 480 * commonconstants.PaceScale, ShotRadius: 8, ShotMaxFlight: 520, Shots: 1,
	}
	// every ogre's: slow, large and long-wound, easy to dodge but painful
	rockThrowAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityRock, Shape: components.AbilityShots,
		MinRange: 140, MaxRange: 380, WindUp: 1.0, Cooldown: 7, Multiplier: 1.5,
		ProjectileType: "ogre_rock", ShotSpeed: 240 * commonconstants.PaceScale, ShotRadius: 18, ShotMaxFlight: 420, Shots: 1,
	}
	// every dark warrior's: a wide cone in front
	cleaveAbility = components.MonsterAbility{
		Kind: components.MonsterAbilityCleave, Shape: components.AbilityCone,
		MaxRange: 110, WindUp: 0.8, Cooldown: 6, Multiplier: 1.6, Radius: 110, Arc: 120,
	}
)

// I-94CK3-3: the charge, Sir Corvane's signature move (FS-94CK3 §H R40,
// D13). A rooted wind-up on the point its target stood on, a rush there (the
// leap's travel, LeapTime) and a wide cone from where it lands, facing the
// rush. Starting values; the knight-lord's sheet holds it.
var chargeAbility = components.MonsterAbility{
	Kind: components.MonsterAbilityCharge, Shape: components.AbilityCharge,
	MinRange: 160, MaxRange: 420, WindUp: 0.9, LeapTime: 0.45, Cooldown: 9, Multiplier: 1.8,
	Radius: 130, Arc: 140,
}

// I-RSRDG-5: the wake call, the mummy-king's signature move (FS-RSRDG §D
// R26, §D′ R31). It lands no hit and is never chosen by range: the first time
// in an engagement the king's health falls to components.CallThreshold, it
// stands rooted for its wind-up, then calls up its chamber's dormant dead.
var wakeCourtAbility = components.MonsterAbility{
	Kind: components.MonsterAbilityWakeCourt, Shape: components.AbilityCall, WindUp: WakeCallWindUp,
}

// WakeCallWindUp is the seconds the mummy-king stands rooted from starting its
// wake call to its landing (FS-RSRDG §D R26).
const WakeCallWindUp = 1.0

var monsterSheets = map[components.MonsterArchetype]monsterSheet{
	components.MonsterArchetypeGhoul: {
		Name: "Ghoul", HP: 40, Damage: 6,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 45, MoveSpeed: 150 * commonconstants.PaceScale,
		Defense: 2, MagicResistance: 0,
		AggroRadius: 260, LeashRadius: 520,
	},
	// the ghoul with a bow: frailer and slower, and its reach is its shooting
	// range (FS-B4SG9 §A R2)
	components.MonsterArchetypeBoneArcher: {
		Name: "Bone Archer", HP: 30, Damage: 7,
		AttackInterval: 2.0, WindUp: 0.6, AttackRange: 320, MoveSpeed: 130 * commonconstants.PaceScale,
		Defense: 2, MagicResistance: 0,
		AggroRadius: 360, LeashRadius: 560,

		Shot: boneArrowShot,
	},
	components.MonsterArchetypeTroll: {
		Name: "Troll", HP: 140, Damage: 16,
		AttackInterval: 2.0, WindUp: 0.7, AttackRange: 60, MoveSpeed: 90 * commonconstants.PaceScale,
		Defense: 10, MagicResistance: 4,
		AggroRadius: 220, LeashRadius: 480,
	},
	components.MonsterArchetypeDemon: {
		Name: "Vorsk", HP: 1200, Damage: 28,
		AttackInterval: 1.6, WindUp: 0.8, AttackRange: 75, MoveSpeed: 120 * commonconstants.PaceScale,
		Defense: 15, MagicResistance: 15,
		AggroRadius: 320, LeashRadius: 700,

		Moves: demonMoves,
	},
	// the red boss: the demon's sheet, harder and longer (FS-VHGE7 §A R3)
	components.MonsterArchetypeBloodDemon: {
		Name: "Blood Demon", HP: 1600, Damage: 34,
		AttackInterval: 1.6, WindUp: 0.8, AttackRange: 75, MoveSpeed: 120 * commonconstants.PaceScale,
		Defense: 15, MagicResistance: 15,
		AggroRadius: 320, LeashRadius: 700,

		Moves: demonMoves,
	},
	// a Master Spire's boss: the blood demon's sheet, harder (FS-M8CSE §E R25)
	components.MonsterArchetypeDaagon: {
		Name: "Daa'gon", HP: 2200, Damage: 45,
		AttackInterval: 1.6, WindUp: 0.8, AttackRange: 75, MoveSpeed: 120 * commonconstants.PaceScale,
		Defense: 15, MagicResistance: 15,
		AggroRadius: 320, LeashRadius: 700,

		Moves: demonMoves,
	},
	// field wildlife: a lowered-head charge (FS-X2F2H §Requirements 37)
	components.MonsterArchetypeBoar: {
		Name: "Boar", HP: 36, Damage: 5,
		AttackInterval: 1.2, WindUp: 0.45, AttackRange: 45, MoveSpeed: 140 * commonconstants.PaceScale,
		Defense: 2, MagicResistance: 0,
		AggroRadius: 200, LeashRadius: 450,
	},
	// field wildlife in packs: a crouch before the lunge (FS-X2F2H §Change: A
	// sprawling Meadows R75, W4). Its sight stays within a resident's
	// clearance less the talk range (ResidentSpawnClearance)
	components.MonsterArchetypeWolf: {
		Name: "Wolf", HP: 30, Damage: 6,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 45, MoveSpeed: 165 * commonconstants.PaceScale,
		Defense: 1, MagicResistance: 0,
		AggroRadius: 240, LeashRadius: 500,
	},
	// the shambling zombie, kept as an archetype (FS-T1V3G §F R37)
	components.MonsterArchetypeZombie: {
		Name: "Zombie", HP: 70, Damage: 9,
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * commonconstants.PaceScale,
		Defense: 5, MagicResistance: 1,
		AggroRadius: 240, LeashRadius: 480,
	},
	// the Forest's rare drifter: faster and frailer than the zombie
	components.MonsterArchetypeGhost: {
		Name: "Ghost", HP: 30, Damage: 8,
		AttackInterval: 0.9, WindUp: 0.3, AttackRange: 50, MoveSpeed: 175 * commonconstants.PaceScale,
		Defense: 0, MagicResistance: 8,
		AggroRadius: 300, LeashRadius: 560,
	},

	// the Forlorn Fen's own dead, field-only (FS-T1V3G §B R14, R15). The
	// drowned zombie: the zombie's sheet under its own name
	components.MonsterArchetypeDrownedZombie: {
		Name: "Drowned Zombie", HP: 70, Damage: 9,
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * commonconstants.PaceScale,
		Defense: 5, MagicResistance: 1,
		AggroRadius: 240, LeashRadius: 480,
	},
	// the mire lurker, each pool's elite: slow and hard-hitting, its slam on
	// a long, readable wind-up. Held light for the elite multipliers
	components.MonsterArchetypeMireLurker: {
		Name: "Mire Lurker", HP: 150, Damage: 18,
		AttackInterval: 2.2, WindUp: 0.8, AttackRange: 60, MoveSpeed: 80 * commonconstants.PaceScale,
		Defense: 8, MagicResistance: 3,
		AggroRadius: 200, LeashRadius: 420,
	},

	// the Greywold Barrens' and Castle Varnhold's dead, field-only (FS-94CK3
	// §D R21, §G R34). The Fallen Soldier: the zombie, sturdier and armoured
	components.MonsterArchetypeFallenSoldier: {
		Name: "Fallen Soldier", HP: 80, Damage: 10,
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 48, MoveSpeed: 105 * commonconstants.PaceScale,
		Defense: 7, MagicResistance: 1,
		AggroRadius: 230, LeashRadius: 480,
	},
	// the Fallen Ghoul: the ghoul, a little harder
	components.MonsterArchetypeFallenGhoul: {
		Name: "Fallen Ghoul", HP: 48, Damage: 7,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 45, MoveSpeed: 150 * commonconstants.PaceScale,
		Defense: 3, MagicResistance: 0,
		AggroRadius: 260, LeashRadius: 520,
	},
	// the Undead Knight: short of the troll, its aggro small so posts are
	// pulled one at a time
	components.MonsterArchetypeUndeadKnight: {
		Name: "Undead Knight", HP: 110, Damage: 13,
		AttackInterval: 1.5, WindUp: 0.55, AttackRange: 55, MoveSpeed: 115 * commonconstants.PaceScale,
		Defense: 12, MagicResistance: 4,
		AggroRadius: 220, LeashRadius: 520,
	},
	// the Ashmar Sands' creatures (FS-RSRDG §C R18–R20). The husk is the
	// zombie's sheet under its own name, as the Barrow Thrall is
	components.MonsterArchetypeSunHusk: {
		Name: "Husk", HP: 70, Damage: 9,
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * commonconstants.PaceScale,
		Defense: 5, MagicResistance: 1,
		AggroRadius: 240, LeashRadius: 480,
	},
	// the jackal: a quick, frail beast with no sheet to copy
	components.MonsterArchetypeJackal: {
		Name: "Jackal", HP: 34, Damage: 7,
		AttackInterval: 0.9, WindUp: 0.3, AttackRange: 45, MoveSpeed: 170 * commonconstants.PaceScale,
		Defense: 1, MagicResistance: 0,
		AggroRadius: 260, LeashRadius: 520,
	},
	// and the dust ghost the ghost's
	components.MonsterArchetypeDustGhost: {
		Name: "Dust Ghost", HP: 30, Damage: 8,
		AttackInterval: 0.9, WindUp: 0.3, AttackRange: 50, MoveSpeed: 175 * commonconstants.PaceScale,
		Defense: 0, MagicResistance: 8,
		AggroRadius: 300, LeashRadius: 560,
	},

	// the tombs' mummy (FS-RSRDG §D R22): slow, a grasping two-hand attack on
	// a long wind-up, no ability; it hits hard (§Change: Owner review
	// 2026-12-06 OR1) but falls sooner and strikes slower, R22's HP × 0.7 and
	// its wind-up and interval × 1.4, so each strike is a tell to dodge (OR13)
	components.MonsterArchetypeMummy: {
		Name: "Mummy", HP: 77, Damage: 26,
		AttackInterval: 2.24, WindUp: 0.84, AttackRange: 50, MoveSpeed: 85 * commonconstants.PaceScale,
		Defense: 8, MagicResistance: 3,
		AggroRadius: 220, LeashRadius: 480,
	},
	// the tombs' kings (FS-RSRDG §D R25): HP and damage are never authored
	// here, a boss point's champion promotion at its level gives them
	// (FS-THHST §F R25), its damage then × its own multiplier (§Change: Owner
	// review 2026-12-06 OR2); the mummy's leash. Its strike timing is R25's ×
	// 1.4, the mummy's slowdown (OR13). Its one move is the wake call
	components.MonsterArchetypeMummyKing: {
		Name:           "Mummy-King",
		AttackInterval: 2.52, WindUp: 0.98, AttackRange: 70, MoveSpeed: 90 * commonconstants.PaceScale,
		Defense: 14, MagicResistance: 10,
		AggroRadius: 300, LeashRadius: 480,

		Ability:          wakeCourtAbility,
		DamageMultiplier: MummyKingDamageMultiplier,
	},
	// Sir Corvane the Oathbound (FS-94CK3 §H R38): HP and damage are never
	// authored here, his boss point's champion promotion at its level gives
	// them, the Demon's (FS-THHST §F R25). The dark warrior's rhythm, a touch
	// quicker and heavier-armoured; his one move the charge (R40, R42)
	components.MonsterArchetypeKnightLord: {
		Name:           "Knight-Lord",
		AttackInterval: 1.6, WindUp: 0.7, AttackRange: 70, MoveSpeed: 125 * commonconstants.PaceScale,
		Defense: 18, MagicResistance: 10,
		AggroRadius: 320, LeashRadius: 700,

		Ability: chargeAbility,
	},

	// the tower's own dead: the Forest's sheets under their own names, with no
	// field factor (FS-M8CSE §D R19). The Barrow Thrall is the zombie's
	components.MonsterArchetypeBarrowThrall: {
		Name: "Barrow Thrall", HP: 70, Damage: 9,
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * commonconstants.PaceScale,
		Defense: 5, MagicResistance: 1,
		AggroRadius: 240, LeashRadius: 480,
	},
	// and the Spire Wraith the ghost's
	components.MonsterArchetypeSpireWraith: {
		Name: "Spire Wraith", HP: 30, Damage: 8,
		AttackInterval: 0.9, WindUp: 0.3, AttackRange: 50, MoveSpeed: 175 * commonconstants.PaceScale,
		Defense: 0, MagicResistance: 8,
		AggroRadius: 300, LeashRadius: 560,
	},
	// the new families' step 0s (FS-C8VM7 §A R6-R7); their later steps, and
	// every old family's, are built by the step rule (spireRoster). The goblin:
	// the ghoul's reach, quicker and keener, frail with a medium hit
	components.MonsterArchetypeGoblin: {
		Name: "Goblin", HP: 32, Damage: 8,
		AttackInterval: 1.0, WindUp: 0.3, AttackRange: 45, MoveSpeed: 160 * commonconstants.PaceScale,
		Defense: 1, MagicResistance: 0,
		AggroRadius: 280, LeashRadius: 540,
	},
	// the ogre: slower and harder-hitting than the troll
	components.MonsterArchetypeOgre: {
		Name: "Ogre", HP: 200, Damage: 24,
		AttackInterval: 2.4, WindUp: 0.9, AttackRange: 70, MoveSpeed: 75 * commonconstants.PaceScale,
		Defense: 12, MagicResistance: 4,
		AggroRadius: 220, LeashRadius: 480,
	},
	// the dark warrior: a disciplined greatsword, the demons' rhythm
	components.MonsterArchetypeDarkWarrior: {
		Name: "Dark Warrior", HP: 260, Damage: 30,
		AttackInterval: 1.6, WindUp: 0.6, AttackRange: 70, MoveSpeed: 120 * commonconstants.PaceScale,
		Defense: 16, MagicResistance: 10,
		AggroRadius: 320, LeashRadius: 600,
	},
	// a turned Cutthroat (FS-4EC7Z §D R14, §F R24): a quick human blade, the
	// goblin's pace with a fodder's reach, sturdier than a ghoul and well
	// short of a brute. Never in a floor's pool; spawned at the floor's
	// monster level
	components.MonsterArchetypeCutthroat: {
		Name: "Cutthroat", HP: 60, Damage: 10,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 50, MoveSpeed: 165 * commonconstants.PaceScale,
		Defense: 4, MagicResistance: 1,
		AggroRadius: 300, LeashRadius: 560,
	},
	// a contract's mark (FS-4EC7Z §E R17-R18): a human duelist. It is always
	// spawned a champion, so its HP and damage are a champion's at the
	// floor's champion level (FS-C8VM7 §D R28) and the sheet holds none; its
	// mitigation is this sheet's × the champion multiplier; its blades
	// poison as a gas trap does (FS-5FZ4J §D R29). Never in a floor's pool
	components.MonsterArchetypeContractMark: {
		Name:           "Mark",
		AttackInterval: 1.4, WindUp: 0.5, AttackRange: 55, MoveSpeed: 150 * commonconstants.PaceScale,
		Defense: 12, MagicResistance: 10,
		AggroRadius: 320, LeashRadius: 700,

		PoisonSeconds: PoisonDuration,
	},
	// the Road's bandits, field outlaws (FS-W7RM2 §D R15). The cutthroat is
	// the turned Cutthroat's blade, a touch shorter in aggro so the road stays
	// walkable
	components.MonsterArchetypeBanditCutthroat: {
		Name: "Bandit Cutthroat", HP: 60, Damage: 10,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 50, MoveSpeed: 165 * commonconstants.PaceScale,
		Defense: 4, MagicResistance: 1,
		AggroRadius: 280, LeashRadius: 560,
	},
	// the archer shoots as the Bone Archer does, its arrow and all
	components.MonsterArchetypeBanditArcher: {
		Name: "Bandit Archer", HP: 34, Damage: 8,
		AttackInterval: 2.0, WindUp: 0.6, AttackRange: 320, MoveSpeed: 135 * commonconstants.PaceScale,
		Defense: 3, MagicResistance: 1,
		AggroRadius: 360, LeashRadius: 560,

		Shot: boneArrowShot,
	},
	// the brute, its camp's elite: always spawned elite, so held light for
	// the elite multipliers. An axe overhead on a long wind-up, no ability
	components.MonsterArchetypeBanditBrute: {
		Name: "Bandit Brute", HP: 80, Damage: 11,
		AttackInterval: 1.8, WindUp: 0.7, AttackRange: 60, MoveSpeed: 110 * commonconstants.PaceScale,
		Defense: 8, MagicResistance: 2,
		AggroRadius: 260, LeashRadius: 520,
	},
}

// killExperienceBase is what killing a level-1 monster of an archetype is worth,
// before its level and its multiplier. A new archetype adds a row; one without
// a row is worth nothing. FS-BDA7X §Requirements 11.
var killExperienceBase = map[components.MonsterArchetype]int{
	components.MonsterArchetypeGhoul:      10,
	components.MonsterArchetypeTroll:      25,
	components.MonsterArchetypeDemon:      25,
	components.MonsterArchetypeBloodDemon: 35, // FS-VHGE7 §A R13
	components.MonsterArchetypeDaagon:     50, // FS-M8CSE §E R26: scaled by HP over the Blood Demon's
	components.MonsterArchetypeBoar:       8,
	components.MonsterArchetypeWolf:       10, // FS-X2F2H W4
	components.MonsterArchetypeZombie:     15,
	components.MonsterArchetypeGhost:      20,

	// FS-T1V3G §B R14, R15: the drowned zombie the zombie's, the lurker its own
	components.MonsterArchetypeDrownedZombie: 15,
	components.MonsterArchetypeMireLurker:    30,

	// FS-94CK3 §D R21, §G R34: the roster's HP rule against the family each
	// re-tints (the zombie's 15 × 80/70, the ghoul's 10 × 48/40, the troll's
	// 25 × 110/140)
	components.MonsterArchetypeFallenSoldier: 17,
	components.MonsterArchetypeFallenGhoul:   12,
	components.MonsterArchetypeUndeadKnight:  20,
	// FS-RSRDG §C R21, by the C8VM7 §E R33 rule: the husk the zombie's, the
	// dust ghost the ghost's, the jackal the ghoul's 10 × 34/40
	components.MonsterArchetypeSunHusk:   15,
	components.MonsterArchetypeJackal:    9,
	components.MonsterArchetypeDustGhost: 20,
	// FS-RSRDG §D R22: the ghoul's 10 × 110/40, rounded
	components.MonsterArchetypeMummy: 28,
	// FS-RSRDG §D R25: the mummy's; a king on a boss point is a champion,
	// whose kill pays the Demon's base at the boss multiplier (FS-THHST R26)
	components.MonsterArchetypeMummyKing: 28,
	// FS-94CK3 §H R38: the Demon's, whose HP it takes; on its boss point it is
	// a champion, paid the Demon's base at the boss multiplier (FS-THHST R26)
	components.MonsterArchetypeKnightLord: 25,

	// FS-M8CSE §D R20: matching the Forest
	components.MonsterArchetypeBarrowThrall: 15,
	components.MonsterArchetypeSpireWraith:  20,
	// FS-B4SG9 §A R3: the ghoul's
	components.MonsterArchetypeBoneArcher: 10,
	// FS-C8VM7 §E R33: step 0's base × the variant's HP over step 0's; the
	// new families' step 0s by the same rule against the family they drop as.
	// A goblin's shield look takes its blade look's row (spireRoster)
	components.MonsterArchetypeGhast:           12,
	components.MonsterArchetypeRavener:         15,
	components.MonsterArchetypeAshenArcher:     12,
	components.MonsterArchetypeWightArcher:     14,
	components.MonsterArchetypeCaveTroll:       30,
	components.MonsterArchetypeBloodTroll:      36,
	components.MonsterArchetypePlagueThrall:    18,
	components.MonsterArchetypeBlightborn:      22,
	components.MonsterArchetypeShade:           24,
	components.MonsterArchetypePhantom:         29,
	components.MonsterArchetypeBanshee:         35,
	components.MonsterArchetypeGoblin:          8,
	components.MonsterArchetypeGoblinCutthroat: 10,
	components.MonsterArchetypeGoblinReaver:    12,
	components.MonsterArchetypeGoblinWarchief:  14,
	components.MonsterArchetypeOgre:            36,
	components.MonsterArchetypeOgreMauler:      43,
	components.MonsterArchetypeOgreTyrant:      51,
	components.MonsterArchetypeDarkWarrior:     46,
	components.MonsterArchetypeDarkReaper:      56,
	// FS-4EC7Z §D R14: standard experience, the ghoul's base × its HP over
	// the ghoul's
	components.MonsterArchetypeCutthroat: 15,
	// FS-W7RM2 §D R15: the ghoul's base × HP over the ghoul's, the
	// cutthroat's row kept
	components.MonsterArchetypeBanditCutthroat: 15,
	components.MonsterArchetypeBanditArcher:    11,
	components.MonsterArchetypeBanditBrute:     20,
}

// Kill experience scaling. FS-BDA7X §Requirements 10.
const (
	// base × (1 + growth × (level − 1))
	KillExperienceLevelGrowth = 0.15
	// over a standard monster's
	EliteExperienceMultiplier = 3
	BossExperienceMultiplier  = 10
)

// monsterStats is what an archetype's level makes of its sheet.
type monsterStats struct {
	HP, Damage, Defense, MagicResistance int
}

// statsAt scales a sheet to a level along the level curve.
func (sheet monsterSheet) statsAt(level int) monsterStats {
	steps := float64(max(level, 1) - 1)
	power := 1 + MonsterPowerGrowth*steps
	mitigation := 1 + MonsterMitigationGrowth*steps

	return monsterStats{
		HP:              int(math.Round(float64(sheet.HP) * power)),
		Damage:          int(math.Round(float64(sheet.Damage) * power)),
		Defense:         int(math.Round(float64(sheet.Defense) * mitigation)),
		MagicResistance: int(math.Round(float64(sheet.MagicResistance) * mitigation)),
	}
}

// elite is what promotion makes of a monster's stats at its level.
func (stats monsterStats) elite() monsterStats {
	stats.HP = int(math.Round(float64(stats.HP) * EliteHPMultiplier))
	stats.Damage = int(math.Round(float64(stats.Damage) * EliteDamageMultiplier))
	return stats
}

/**
* scaled is a field's factor applied to a monster's level stats: each × factor,
* rounded, with HP and damage at least 1. The one place a field factor touches
* stats; a field never keeps a second sheet. FS-X2F2H §Requirements 29.
**/
func (stats monsterStats) scaled(factor float64) monsterStats {
	scale := func(v int) int { return int(math.Round(float64(v) * factor)) }
	return monsterStats{
		HP:              max(scale(stats.HP), 1),
		Damage:          max(scale(stats.Damage), 1),
		Defense:         scale(stats.Defense),
		MagicResistance: scale(stats.MagicResistance),
	}
}

// hardened is an archetype's damage multiplier applied to its stats: damage ×
// multiplier, rounded, at least 1; 0 leaves them as they are.
func (stats monsterStats) hardened(multiplier float64) monsterStats {
	if multiplier > 0 {
		stats.Damage = max(int(math.Round(float64(stats.Damage)*multiplier)), 1)
	}
	return stats
}

// eliteChance is the chance a standard monster on this floor is an elite.
func eliteChance(floor int) float64 {
	return math.Min(EliteChanceBase+EliteChancePerFloor*float64(floor-1), EliteChanceCap)
}

// bruteShare is the chance a standard monster on this floor is a brute of its
// pool (FS-C8VM7 §C R21).
func bruteShare(floor int) float64 {
	return math.Min(BruteShareBase+BruteSharePerFloor*float64(floor-1), BruteShareCap)
}

// demonLevel is the demon's level: the party's, plus the floor's offset, plus
// its bonus. It has no spread.
func demonLevel(partyLevel, floor int) int {
	return max(partyLevel+MonsterLevelPerFloor*(floor-1)+DemonLevelBonus, 1)
}

// bloodDemonLevel is the blood demon's level, as demonLevel is the demon's but
// with its own bonus. It has no spread.
func bloodDemonLevel(partyLevel, floor int) int {
	return max(partyLevel+MonsterLevelPerFloor*(floor-1)+BloodDemonLevelBonus, 1)
}

// daagonLevel is Daa'gon's level, as demonLevel is the demon's but with its own
// bonus. It has no spread.
func daagonLevel(partyLevel, floor int) int {
	return max(partyLevel+MonsterLevelPerFloor*(floor-1)+DaagonLevelBonus, 1)
}

// bloodDemonChance is the chance of a blood demon on this floor: its row of
// BloodDemonChanceByFloor, the last row past the table's end.
func bloodDemonChance(floor int) float64 {
	rows := BloodDemonChanceByFloor
	return rows[min(max(floor, 1), len(rows))-1]
}
