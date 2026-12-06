package game

import (
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

/*
	Loot tuning: every number the loot roll uses, in one place, so a playtest
	can retune growth without touching logic. FS-4R9M9 §Requirements 13,
	16–18, 21, 23, 64. Balance direction: no loot explosion, slow stat growth —
	a flat curve, narrow affix tiers.

	The base rarity weights are NOT here: they stay in item_rarities
	(drop_rate_multiplier, retuned by UPDATE) and reach the roll as data.
	Fabled's weight is the exception: the row still supplies the rarity id,
	but its weight reaches no roll, Fabled being the flat chance below.
	Base tiers are catalogue data too: each template carries its own
	min_item_level and required_level (FS-4R9M9 §Requirements 1).
*/

// LootTier is one rung of the I / II / III ladder an affix tier sits on: the
// lowest item level it can roll at and the character level it then requires.
// It is the same ladder the catalogue's base tiers use. FS-4R9M9 §Requirements 1, 16, 23.
type LootTier struct {
	MinItemLevel  int
	RequiredLevel int
}

// LootTiers is indexed by tier − 1.
var LootTiers = []LootTier{
	{MinItemLevel: 1, RequiredLevel: 1},   // I
	{MinItemLevel: 8, RequiredLevel: 6},   // II
	{MinItemLevel: 15, RequiredLevel: 13}, // III
}

// RarityRoll is what a rarity does to a rolled item: the multiplier on its
// integer base stats and how many affixes it takes, uniform in
// [AffixMin, AffixMax]. FS-4R9M9 §Requirements 13, 18.
type RarityRoll struct {
	StatMultiplier float64
	AffixMin       int
	AffixMax       int
}

// RarityRolls is keyed by item_rarities.rarity_code. Fabled has no entry: a
// Fabled result is a unique, or a Runed item when none is eligible (R25–27).
var RarityRolls = map[string]RarityRoll{
	rarityNormal:   {StatMultiplier: 1.00, AffixMin: 0, AffixMax: 0},
	rarityUncommon: {StatMultiplier: 1.05, AffixMin: 1, AffixMax: 1},
	rarityRare:     {StatMultiplier: 1.10, AffixMin: 2, AffixMax: 2},
	rarityRuned:    {StatMultiplier: 1.15, AffixMin: 3, AffixMax: 4},
}

// Base stat roll. FS-4R9M9 §Requirements 13.
const (
	// integer stats roll base × uniform(LootStatSpreadMin, LootStatSpreadMax) × rarity multiplier
	LootStatSpreadMin = 0.8
	LootStatSpreadMax = 1.2

	// critical_rate rolls base ± spread, clamped to [0, cap]; no per-tier step
	LootCritSpread = 0.02
	LootCritCap    = 0.50
)

// Rarity weight modifiers, applied in this order. FS-4R9M9 §Requirements 21.
const (
	// Rare and Runed weights × (1 + item level / divisor)
	RarityItemLevelDivisor = 40.0
	// an elite drop multiplies every weight above Normal
	EliteRarityWeightMultiplier = 2.0
	// a demon drop multiplies every weight above Normal and zeroes Normal's
	DemonRarityWeightMultiplier = 4.0
)

// Caps on summed affix percentages, enforced where gear bonuses are applied.
// FS-4R9M9 §Requirements 17.
const (
	AttackSpeedCapPercent = 50
	MoveSpeedCapPercent   = 30
)

// GearCaps hands those caps to the GearSystem.
var GearCaps = systems.GearCaps{AttackSpeedPercent: AttackSpeedCapPercent, MoveSpeedPercent: MoveSpeedCapPercent}

// HealthPerVitality is the max HP each point of Vitality adds: the class's own,
// its level growth and its gear's alike. It never heals. (user decision 2026-10-09)
const HealthPerVitality = 5

// Attributes hands the GearSystem what an attribute point is worth.
var Attributes = systems.AttributeTuning{HealthPerVitality: HealthPerVitality}

// The unique effects' numbers. FS-4R9M9 §Requirements 32–36.
const (
	// kill_frenzy (Wightfang): each kill is a stack of +15% attack speed, up to
	// 3, all expiring 4 s after the latest kill.
	FrenzyAttackSpeedPercent = 15
	FrenzyMaxStacks          = 3
	FrenzyDurationSeconds    = 4.0
	// kill_heal (The Hollow Crown): a kill restores 4% of max health, at least 1.
	KillHealPercent = 4
	// melee_reflect (Gravewarden's Oath): 20% of a monster's strike, at least 1,
	// back at the striker, unmitigated.
	MeleeReflectPercent = 20
	// pierce (Lantern of the Drowned): one more distinct target per projectile.
	PierceExtraTargets = 1
	// burning_dash (Ashwalk Greaves): the dashed path burns for 3 s, hitting
	// every monster within 30 px of it every 0.5 s at power 4 + wearer level.
	BurningTrailSeconds      = 3.0
	BurningTrailPulseSeconds = 0.5
	BurningTrailHalfWidth    = 30.0
	BurningTrailBasePower    = 4
)

// UniqueEffects hands the GearSystem and the CombatSystem the effects' numbers.
var UniqueEffects = systems.UniqueEffectTuning{
	FrenzyAttackSpeedPercent: FrenzyAttackSpeedPercent,
	ReflectPercent:           MeleeReflectPercent,
	PierceExtraTargets:       PierceExtraTargets,
	BurningTrail: systems.BurningTrailTuning{
		Seconds:      BurningTrailSeconds,
		PulseSeconds: BurningTrailPulseSeconds,
		HalfWidth:    BurningTrailHalfWidth,
		BasePower:    BurningTrailBasePower,
	},
}

// AffixBand is one tier's inclusive value range.
type AffixBand struct {
	Min int
	Max int
}

// AffixRule is one row of the affix table: a stat, its band per tier (indexed
// by tier − 1, matching LootTiers) and what it rolls on — item types, or armor
// slots for armor. FS-4R9M9 §Requirements 17.
type AffixRule struct {
	Stat  string
	Bands []AffixBand
	On    []string
}

var (
	onAttributes = []string{string(types.ItemTypeWeapon), string(types.ItemTypeArmor), string(types.ItemTypeRing)}
	onDefensive  = []string{string(types.ItemTypeArmor), string(types.ItemTypeRing)}
	onOffensive  = []string{string(types.ItemTypeWeapon), string(types.ArmorSlotGloves), string(types.ItemTypeRing)}

	attributeBands = []AffixBand{{1, 2}, {3, 4}, {5, 6}}
	poolBands      = []AffixBand{{4, 7}, {8, 12}, {13, 18}}
	percentBands   = []AffixBand{{2, 3}, {4, 5}, {6, 7}}
	stepBands      = []AffixBand{{1, 1}, {2, 2}, {3, 3}}
)

// AffixTable is the affix table. Values are integers: % affixes are whole
// percent, crit is percentage points.
var AffixTable = []AffixRule{
	{Stat: types.AffixStrength, Bands: attributeBands, On: onAttributes},
	{Stat: types.AffixAgility, Bands: attributeBands, On: onAttributes},
	{Stat: types.AffixIntelligence, Bands: attributeBands, On: onAttributes},
	{Stat: types.AffixMaxHealth, Bands: poolBands, On: onDefensive},
	{Stat: types.AffixMaxMana, Bands: poolBands, On: onDefensive},
	{Stat: types.AffixAttackSpeed, Bands: percentBands, On: onOffensive},
	{Stat: types.AffixMoveSpeed, Bands: percentBands, On: []string{string(types.ArmorSlotLegs), string(types.ItemTypeRing)}},
	{Stat: types.AffixCritChance, Bands: stepBands, On: []string{string(types.ItemTypeWeapon), string(types.ArmorSlotHead), string(types.ArmorSlotGloves), string(types.ItemTypeRing)}},
	{Stat: types.AffixFlatDamage, Bands: stepBands, On: onOffensive},
	{Stat: types.AffixDefense, Bands: attributeBands, On: onDefensive},
	{Stat: types.AffixMagicResistance, Bands: attributeBands, On: onDefensive},
}

// ItemCountWeight is one outcome of a container row's item count draw: the
// count, and its weight among the row's outcomes. FS-KX24C §A R3, §B.
type ItemCountWeight struct {
	Count  int
	Weight float64
}

// ContainerRoll is a container row's buckets, rolled on its first open: the
// item count drawn from ItemCounts, each item's type by TypeSplit, its rolled
// rarity lifted RaritySteps, then one draw against PotionChance (a potion
// never stepped up), then its Currency. FS-KX24C §A R2–R7, §B R11; FS-1D6BX
// §Requirements 4–6.
type ContainerRoll struct {
	ItemCounts   []ItemCountWeight
	TypeSplit    []ItemTypeWeight
	RaritySteps  int
	PotionChance float64
	Currency     CurrencyRoll
}

// GoldRoll is a row's gold bucket: one draw against Chance (none at 1 or 0),
// then on a hit an amount uniform in [Min, Max] before the gold floor scale
// and the party bonus. FS-KX24C §A R6.
type GoldRoll struct {
	Chance   float64
	Min, Max int
}

// GemRoll is a row's gem slot: Fulgurite tested first, from
// FulguriteMinFloor on (0: any floor), then Diamond on a miss. No multiplier
// reaches either. FS-KX24C §A R7.
type GemRoll struct {
	Diamond           float64
	Fulgurite         float64
	FulguriteMinFloor int
}

// CurrencyRoll is a row's gold bucket and gem slot. A field never rolls it.
// FS-KX24C §A R6–R7, §F R22.
type CurrencyRoll struct {
	Gold GoldRoll
	Gem  GemRoll
}

// The rows' potion chances: one draw, a hit makes one health potion. A boss
// and Vorsk roll none. FS-KX24C §A R5, §B R11.
const (
	SackPotionChance        = 0.10
	ChestPotionChance       = 0.25 // guarded or not
	RewardChestPotionChance = 0.25
	FodderPotionChance      = 0.01
	BrutePotionChance       = 0.02
	ElitePotionChance       = 0.05
	// FS-0CQS4 §C R12
	HiddenCachePotionChance = 0.15
)

// The rows' gold and gems. FS-KX24C §B R11.
var (
	// sack: gold 60% · 3–8, no gem
	SackCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 0.60, Min: 3, Max: 8}}
	// chest, guarded or not: gold 90% · 15–30, diamond 3%
	ChestCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 0.90, Min: 15, Max: 30}, Gem: GemRoll{Diamond: 0.03}}
	// reward chest: gold always · 25–50, diamond 5%, fulgurite 0.02% on floor 6+
	RewardChestCurrency = CurrencyRoll{
		Gold: GoldRoll{Chance: 1, Min: 25, Max: 50},
		Gem:  GemRoll{Diamond: 0.05, Fulgurite: 0.0002, FulguriteMinFloor: 6},
	}
	// hidden cache: gold always · 10–25, diamond 2%, never fulgurite
	// (FS-0CQS4 §C R12)
	HiddenCacheCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 1, Min: 10, Max: 25}, Gem: GemRoll{Diamond: 0.02}}
	// fodder: gold 25% · 1–4, no gem
	FodderCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 0.25, Min: 1, Max: 4}}
	// brute: gold 40% · 3–8, no gem
	BruteCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 0.40, Min: 3, Max: 8}}
	// elite: gold 80% · 8–16, diamond 0.5%
	EliteCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 0.80, Min: 8, Max: 16}, Gem: GemRoll{Diamond: 0.005}}
	// a boss that is no top boss (a Blood Demon): gold always · 150–300,
	// diamond 25%, never fulgurite
	BossCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 1, Min: 150, Max: 300}, Gem: GemRoll{Diamond: 0.25}}
	// a top boss (the top floor's champion, Daa'gon): the boss's, and
	// fulgurite 0.1%
	TopBossCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 1, Min: 150, Max: 300}, Gem: GemRoll{Diamond: 0.25, Fulgurite: 0.001}}
	// Vorsk: gold always · 150–300, diamond 35%, fulgurite 0.1%
	VorskCurrency = CurrencyRoll{Gold: GoldRoll{Chance: 1, Min: 150, Max: 300}, Gem: GemRoll{Diamond: 0.35, Fulgurite: 0.001}}
)

// The container rows' item counts, ascending by count. A sack's expected count
// must stay below a chest's (FS-1D6BX R6). FS-KX24C §B R11.
var (
	// sack: 1 at 5%, else 0
	SackItemCounts = []ItemCountWeight{{Count: 0, Weight: 95}, {Count: 1, Weight: 5}}
	// chest: 0 / 1 / 2 at 50 / 45 / 5%
	ChestItemCounts = []ItemCountWeight{{Count: 0, Weight: 50}, {Count: 1, Weight: 45}, {Count: 2, Weight: 5}}
	// reward chest: 1 / 2 at 85 / 15%
	RewardChestItemCounts = []ItemCountWeight{{Count: 1, Weight: 85}, {Count: 2, Weight: 15}}
)

// SackShare is the chance each chest spawn point holds a sack instead: the
// run floor's container and every Forest clearing chest. FS-1D6BX D6, D7.
const SackShare = 0.33

// ContainerRolls is the roll by kind. A kind without a row rolls as a chest
// (FS-1D6BX D2): the guarded treasure chest among them, which differs only by
// its Fabled chance (FS-KX24C §A R9). The reward chest is the better chest, a
// rarity step up (FS-5FZ4J §F R39). A hidden cache rolls no item, only its
// potion and currency (FS-0CQS4 §C R12). A drop pile never rolls, it lands
// holding its kill drop.
var ContainerRolls = map[components.ContainerKind]ContainerRoll{
	components.ContainerKindChest: {
		ItemCounts: ChestItemCounts, TypeSplit: chestDropSplit, PotionChance: ChestPotionChance, Currency: ChestCurrency,
	},
	components.ContainerKindSack: {
		ItemCounts: SackItemCounts, TypeSplit: chestDropSplit, PotionChance: SackPotionChance, Currency: SackCurrency,
	},
	containerKindBetterChest: {
		ItemCounts: RewardChestItemCounts, TypeSplit: chestDropSplit, RaritySteps: BetterChestRaritySteps,
		PotionChance: RewardChestPotionChance, Currency: RewardChestCurrency,
	},
	components.ContainerKindHiddenCache: {PotionChance: HiddenCachePotionChance, Currency: HiddenCacheCurrency},
	// a tomb's personal containers roll in a field, so never their currency
	// (FS-RSRDG §Change: Tomb loot 2026-12-06 TL4)
	components.ContainerKindUrn: {
		ItemCounts: UrnItemCounts, TypeSplit: chestDropSplit, PotionChance: UrnPotionChance,
	},
	components.ContainerKindSarcophagus: {
		ItemCounts: SarcophagusItemCounts, TypeSplit: chestDropSplit, RaritySteps: BetterChestRaritySteps,
		PotionChance: SarcophagusPotionChance,
	},
}

// A tomb's personal containers' rows and lockouts (FS-RSRDG §Change: Tomb
// loot 2026-12-06 TL4, TL5; ADR-0119).
var (
	// urn: 0 / 1 at 70 / 30%
	UrnItemCounts = []ItemCountWeight{{Count: 0, Weight: 70}, {Count: 1, Weight: 30}}
	// sarcophagus: 1 / 2 at 70 / 30%
	SarcophagusItemCounts = []ItemCountWeight{{Count: 1, Weight: 70}, {Count: 2, Weight: 30}}
)

const (
	UrnPotionChance         = 0.50
	SarcophagusPotionChance = 0.25
	// how long an open locks its character out of an urn, a sarcophagus
	UrnLootLockout         = 15 * time.Minute
	SarcophagusLootLockout = 30 * time.Minute
)

// MonsterDrop is one row of the monster drop table: its items bucket (the
// chance a kill drops items at all, how many it then drops, uniform in
// [MinItems, MaxItems], the rarity bias they roll with and the weighted item
// type of each), its potion bucket (PotionChance), then its Currency, which a
// field never rolls. FS-4R9M9 §Requirements 44; FS-KX24C §A R2–R8, §B R11,
// §F R22.
type MonsterDrop struct {
	ItemChance         float64
	MinItems, MaxItems int
	Source             lootSource
	TypeSplit          []ItemTypeWeight
	PotionChance       float64
	Currency           CurrencyRoll
}

// ItemTypeWeight is one item type's share of a drop's type split.
type ItemTypeWeight struct {
	ItemType types.ItemType
	Weight   int
}

var (
	// weapon / armor / ring 30 / 40 / 10: a potion rolls in its own bucket
	// (FS-KX24C §A R4)
	standardDropSplit = []ItemTypeWeight{
		{types.ItemTypeWeapon, 30}, {types.ItemTypeArmor, 40}, {types.ItemTypeRing, 10},
	}
	// weapon / armor 20 / 30, never a ring (FS-4R9M9 §Requirements 47) and
	// never a consumable (FS-KX24C §A R4): every container's split
	chestDropSplit = []ItemTypeWeight{
		{types.ItemTypeWeapon, 20}, {types.ItemTypeArmor, 30},
	}
	// weapon / armor / ring 35 / 45 / 20, never a consumable
	demonDropSplit = []ItemTypeWeight{
		{types.ItemTypeWeapon, 35}, {types.ItemTypeArmor, 45}, {types.ItemTypeRing, 20},
	}
)

// MonsterDrops is the drop table by archetype. A new archetype adds a row; one
// without a row drops nothing.
//
// These rows (and EliteMonsterDrop) are also every field's drop table: a field
// creature drops as the row FieldDropsAs names, read at roll time, its chance
// scaled by the place's drop factor (fieldDrops). Retuning a row here retunes
// the fields with it; no field keeps a table of its own. FS-X2F2H §Requirements 31.
var MonsterDrops = map[components.MonsterArchetype]MonsterDrop{
	components.MonsterArchetypeGhoul:      GhoulMonsterDrop,
	components.MonsterArchetypeTroll:      TrollMonsterDrop,
	components.MonsterArchetypeDemon:      VorskMonsterDrop, // FS-3103M §G R21
	components.MonsterArchetypeBloodDemon: BossMonsterDrop,  // FS-VHGE7 §A R12: the boss row, no row of its own
	components.MonsterArchetypeDaagon:     BossMonsterDrop,  // FS-M8CSE §E R26
	// FS-M8CSE §D R20: the ghoul row's values
	components.MonsterArchetypeBarrowThrall: GhoulMonsterDrop,
	components.MonsterArchetypeSpireWraith:  GhoulMonsterDrop,
	// FS-B4SG9 §A R3: the ghoul's row, as a row of its own
	components.MonsterArchetypeBoneArcher: GhoulMonsterDrop,
	// FS-C8VM7 §E R32: each variant on its family's base row, the ghoul's for
	// the fodder and ranged families, the troll's for the brutes. A goblin's
	// shield look takes its blade look's row (spireRoster)
	components.MonsterArchetypeGhast:           GhoulMonsterDrop,
	components.MonsterArchetypeRavener:         GhoulMonsterDrop,
	components.MonsterArchetypeAshenArcher:     GhoulMonsterDrop,
	components.MonsterArchetypeWightArcher:     GhoulMonsterDrop,
	components.MonsterArchetypePlagueThrall:    GhoulMonsterDrop,
	components.MonsterArchetypeBlightborn:      GhoulMonsterDrop,
	components.MonsterArchetypeShade:           GhoulMonsterDrop,
	components.MonsterArchetypePhantom:         GhoulMonsterDrop,
	components.MonsterArchetypeBanshee:         GhoulMonsterDrop,
	components.MonsterArchetypeGoblin:          GhoulMonsterDrop,
	components.MonsterArchetypeGoblinCutthroat: GhoulMonsterDrop,
	components.MonsterArchetypeGoblinReaver:    GhoulMonsterDrop,
	components.MonsterArchetypeGoblinWarchief:  GhoulMonsterDrop,
	components.MonsterArchetypeCaveTroll:       TrollMonsterDrop,
	components.MonsterArchetypeBloodTroll:      TrollMonsterDrop,
	components.MonsterArchetypeOgre:            TrollMonsterDrop,
	components.MonsterArchetypeOgreMauler:      TrollMonsterDrop,
	components.MonsterArchetypeOgreTyrant:      TrollMonsterDrop,
	components.MonsterArchetypeDarkWarrior:     TrollMonsterDrop,
	components.MonsterArchetypeDarkReaper:      TrollMonsterDrop,
	// FS-4EC7Z §D R14: a turned Cutthroat drops as standard fodder does
	components.MonsterArchetypeCutthroat: GhoulMonsterDrop,
}

// GhoulMonsterDrop is the fodder row: the ghoul's, and the tower monsters'
// with it. One item at 2%, a potion at 1%. FS-KX24C §B R11.
var GhoulMonsterDrop = MonsterDrop{ItemChance: 0.02, MinItems: 1, MaxItems: 1, Source: lootSourceStandard, TypeSplit: standardDropSplit, PotionChance: FodderPotionChance, Currency: FodderCurrency}

// TrollMonsterDrop is the brute row: the troll's, and the brute families'
// with it (FS-C8VM7 §E R32). One item at 5%, a potion at 2%. FS-KX24C §B R11.
var TrollMonsterDrop = MonsterDrop{ItemChance: 0.05, MinItems: 1, MaxItems: 1, Source: lootSourceStandard, TypeSplit: standardDropSplit, PotionChance: BrutePotionChance, Currency: BruteCurrency}

// EliteMonsterDrop is any elite's row, whatever its archetype. One item at
// 25%, a potion at 5%. FS-KX24C §B R11.
var EliteMonsterDrop = MonsterDrop{ItemChance: 0.25, MinItems: 1, MaxItems: 1, Source: lootSourceElite, TypeSplit: standardDropSplit, PotionChance: ElitePotionChance, Currency: EliteCurrency}

// BossMonsterDrop is every boss's row but Vorsk's and a top boss's: always 2
// or 3 items, no potion, and never a fulgurite. A Blood Demon rolls it.
var BossMonsterDrop = MonsterDrop{ItemChance: 1, MinItems: 2, MaxItems: 3, Source: lootSourceDemon, TypeSplit: demonDropSplit, Currency: BossCurrency}

// TopBossMonsterDrop is a top boss's row (the top floor's champion, Daa'gon):
// the boss row's items and no potion, with a fulgurite chance. FS-KX24C §B R11.
var TopBossMonsterDrop = MonsterDrop{ItemChance: 1, MinItems: 2, MaxItems: 3, Source: lootSourceDemon, TypeSplit: demonDropSplit, Currency: TopBossCurrency}

// VorskMonsterDrop is Vorsk's own row: the boss row's source and split, and
// more of it, always 3 or 4 items, and no potion. FS-3103M §G R21.
var VorskMonsterDrop = MonsterDrop{ItemChance: 1, MinItems: 3, MaxItems: 4, Source: lootSourceDemon, TypeSplit: demonDropSplit, Currency: VorskCurrency}

// The floor factor's shape. FS-M8CSE §F R28.
const (
	// floors up to this one take no factor
	FloorFactorFlatFloors = 5
	// what each floor above them adds
	FloorFactorPerFloor = 0.05
)

// The party bonus's shape: 1 + PartyBonusPerMember for each delver in play
// past the first, counting at most PartyBonusMaxExtra of them. FS-KX24C §C R13.
const (
	PartyBonusPerMember = 0.2
	PartyBonusMaxExtra  = 2
)

// GoldFloorScalePerFloor is what each Spire floor above the first adds to its
// gold amounts: the gold floor scale, a knob apart from the floor factor.
// FS-KX24C §A R6.
const GoldFloorScalePerFloor = 0.15

// goldFloorScale is what a Spire floor multiplies its gold amounts by:
// 1 + 0.15 × (floor − 1). No floor is floor 1. FS-KX24C §A R6.
func goldFloorScale(floor int) float64 {
	return 1 + GoldFloorScalePerFloor*float64(max(0, floor-1))
}

// The Fabled chance per item, before the floor factor. A flat roll, ahead of
// the item type: consumables and the rarity weight multipliers cannot move it.
// Anything without a rate here rolls no Fabled. FS-M8CSE §G R31, R32; the
// table as FS-3103M §G R22 replaces it.
const (
	// Vorsk's, on any floor
	VorskFabledChance  = 0.003
	DaagonFabledChance = 0.004 // 0.5% per item on floor 10
	// any other boss's: champions, the blood demon
	BossFabledChance = 0.002
	// any other boss below this floor rolls no Fabled
	BossFabledMinFloor = 6
	EliteFabledChance  = 0.001
	// an elite below this floor rolls no Fabled
	EliteFabledMinFloor = 6
	// per item, from a chest in a treasure room that had guards placed at the
	// build; every other container has no rate
	GuardedTreasureFabledChance = 0.001
	// such a chest below this floor rolls no Fabled
	GuardedTreasureFabledMinFloor = 6
)

// floorFactor is what a Spire floor multiplies its kill drop chances and Fabled
// chances by. One rule for both, Spire-only: a field never takes it, and it is
// applied where the roll is made so the rows above stay the fields' source.
// FS-M8CSE §F R28, R30.
func floorFactor(floor int) float64 {
	return 1 + FloorFactorPerFloor*float64(max(0, floor-FloorFactorFlatFloors))
}
