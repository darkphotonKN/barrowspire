package game

import (
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

// FieldGreywoldBarrens is the bleak north round Castle Varnhold, reached from
// the Wayfarers' Road (FS-94CK3 §A R1, D19).
const FieldGreywoldBarrens FieldID = "greywold_barrens"

/**
* GreywoldBarrens is the outdoor world of the north: ash and old roads
* converging on Castle Varnhold, a ruined hamlet west and a ruined chapel east,
* the old battlefield north of the castle, three watchtowers and dead groves,
* hand-laid from stamps (FS-94CK3 §A R1, §C R15–R20, ADR-0117). Levels 12–16 at
* the field stat factor, a 0.65 drop factor and a 90 s respawn; its fallen
* soldiers and ghouls come elite at the Spire's floor-1 chance, named from
* Varnhold's prefixes.
*
* Its south gate, to the Road's north gate, goes first in Gates, so a body
* with no other way in is set down at the south arrival (homeArrival); its
* castle door, into the castle's first floor, comes after it (§A R2, R3). It
* never has a road home, so it names its reachability origin, the south
* arrival (§B R14).
**/
func GreywoldBarrens() FieldPlace {
	return FieldPlace{
		ID:     FieldGreywoldBarrens,
		Width:  constants.GreywoldBarrensMapWidth,
		Height: constants.GreywoldBarrensMapHeight,
		Layout: barrensLayout{},
		Gates:  []FieldGate{barrensSouthGate, barrensCastleDoor},
		Origin: barrensSouthArrival,

		Creatures: []FieldCreature{
			{Archetype: components.MonsterArchetypeFallenSoldier, Weight: BarrensFallenSoldierShare},
			{Archetype: components.MonsterArchetypeFallenGhoul, Weight: 1 - BarrensFallenSoldierShare},
		},
		MinLevel:   BarrensMinLevel,
		MaxLevel:   BarrensMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: BarrensDropFactor,

		RespawnDelay:   BarrensRespawnDelay,
		ElitePrefixes:  VarnholdElitePrefixes,
		StandardElites: FieldEliteRolled,

		ChestRestockDelay: BarrensChestRestockDelay,
	}
}

// The arrivals the gates set a player down at (§C R15), each 100 px outside
// its gate's range (§A R6): north of the south gate, up the south road, and
// south of the castle door, on the path to the gatehouse.
var (
	barrensSouthArrival      = FieldPoint{X: 2800, Y: 4580}
	barrensCastleDoorArrival = FieldPoint{X: 2800, Y: 2880}
)

// barrensSouthGate is the south road's end on the south edge, paired with the
// Wayfarers' Road's north gate (§A R2; FS-W7RM2 §B R5, R6).
var barrensSouthGate = FieldGate{
	At:          FieldPoint{X: 2800, Y: 4760},
	Range:       constants.FieldEntranceRange,
	Destination: FieldGateTo(FieldWayfarersRoad),
	Arrival:     barrensSouthArrival,
}

// barrensCastleDoor is the gatehouse door, the only way into the castle: into
// the Great Hall's entry landing (§A R3, §E R23).
var barrensCastleDoor = FieldGate{
	At:          FieldPoint{X: 2800, Y: 2700},
	Range:       constants.FieldEntranceRange,
	Destination: FieldGateTo(FieldVarnholdHall),
	Arrival:     barrensCastleDoorArrival,
}

// barrensCastleAt is where the castle stamp is laid: the curtain's north-west
// corner, so the footprint stands at §E R22's coordinates in the middle of
// the map.
var barrensCastleAt = FieldPoint{X: 2100, Y: 1500}

/**
* barrensRoads converge on the castle (§C R16): the south road from the south
* edge past the south arrival up to the gatehouse's foot; the west road from
* the ruined hamlet's heart to the castle's west side; the east road from the
* ruined chapel's door to its east side. Each ends in the clear ring, short of
* the castle by more than a road's clearance. Drawn ground, never walls: the
* server holds them only as clearance data, for the golden.
**/
var barrensRoads = []FieldRoad{
	{Name: "south road", Points: []FieldPoint{
		{X: 2800, Y: constants.GreywoldBarrensMapHeight}, barrensSouthArrival, {X: 2720, Y: 4250},
		barrensSouthKnightRoute[0], barrensSouthKnightRoute[1], {X: 2840, Y: 3160}, {X: 2800, Y: 2780},
	}},
	{Name: "west road", Points: []FieldPoint{
		{X: 760, Y: 2020}, barrensWestKnightRoute[0], barrensWestKnightRoute[1], {X: 1760, Y: 2000},
	}},
	{Name: "east road", Points: []FieldPoint{
		{X: 4700, Y: 2200}, barrensEastKnightRoute[0], barrensEastKnightRoute[1], {X: 3840, Y: 2000},
	}},
}

/**
* The ground held open for the roads' walkers, the Gatewarden and the lore.
* The road knights' routes (§C R18), two points about 300 px apart on the
* middle stretch of each road, walked by barrensRoadKnights; the Gatewarden's
* spot west of the castle-door path (§I R47), where barrensResidents stands
* him; and the zone's nine lore objects in R46's order (§I R46), each 200 px
* from every spawn and every knight's walk, the watchtower's, the toppled
* king's and the helm cairn's on their stamps' lore spots. Their looks and
* lines are the client's (`fieldLore.ts`), keyed by them.
**/
var (
	barrensSouthKnightRoute = []FieldPoint{{X: 2820, Y: 3800}, {X: 2780, Y: 3500}}
	barrensWestKnightRoute  = []FieldPoint{{X: 1080, Y: 1960}, {X: 1420, Y: 2060}}
	barrensEastKnightRoute  = []FieldPoint{{X: 4380, Y: 2120}, {X: 4060, Y: 2060}}

	barrensGatewardenSpot = FieldPoint{X: 2600, Y: 2820}

	barrensLoreSites = []FieldLoreObject{
		{Key: "barrens_milestone", At: FieldPoint{X: 2900, Y: 4300}},
		{Key: "barrens_oath_stone", At: FieldPoint{X: 1720, Y: 2110}},
		{Key: "barrens_toppled_king", At: StampStatue.LoreAt(barrensToppledKingAt)},
		{Key: "barrens_helm_cairn", At: StampCairn.LoreAt(barrensHelmCairnAt)},
		{Key: "barrens_banner", At: FieldPoint{X: 3200, Y: 560}},
		{Key: "barrens_watchtower", At: StampWatchtower.LoreAt(barrensSouthWestTowerAt)},
		{Key: "barrens_letter", At: FieldPoint{X: 690, Y: 2270}},
		{Key: "barrens_chapel_bell", At: barrensChapelBell},
		{Key: "barrens_wildflowers", At: FieldPoint{X: 4150, Y: 3170}},
	}
)

// Where the stamps with a lore object are laid: the south-west watchtower,
// the toppled king and the helm cairn; and the fallen bell, in the ruined
// chapel's south-west corner, across the room from its elite.
var (
	barrensSouthWestTowerAt = FieldPoint{X: 1140, Y: 3740}
	barrensToppledKingAt    = FieldPoint{X: 2500, Y: 650}
	barrensHelmCairnAt      = FieldPoint{X: 2900, Y: 400}
	barrensChapelBell       = FieldPoint{X: 4960, Y: 2300}
)

// barrensChapelRoom is the ground the ruined chapel's two broken corners close
// (§C R17): its elite point, its chest and its fallen bell stand inside it.
var barrensChapelRoom = FieldObstacle{X: 4840, Y: 2040, W: 320, H: 380}

// barrensGrassPatch is the grass-and-wildflower patch south-east of the castle
// (§C R17): ground paint, no keep-out in it, where the zone's one hopeful lore
// line stands.
var barrensGrassPatch = FieldObstacle{X: 3900, Y: 3000, W: 500, H: 350}

// barrensFurnishing is a non-colliding piece of dressing the client draws at
// a point (§B R8, §K R60): never a wall, never on the wire.
type barrensFurnishing struct {
	Kind string
	At   FieldPoint
}

// barrensFurnishings are the old battlefield's banners and bone piles (§C R17).
var barrensFurnishings = []barrensFurnishing{
	{Kind: "banner", At: FieldPoint{X: 2350, Y: 900}},
	{Kind: "banner", At: FieldPoint{X: 3050, Y: 760}},
	{Kind: "bone_pile", At: FieldPoint{X: 2700, Y: 820}},
	{Kind: "bone_pile", At: FieldPoint{X: 3450, Y: 560}},
	{Kind: "bone_pile", At: FieldPoint{X: 2150, Y: 480}},
	{Kind: "bone_pile", At: FieldPoint{X: 3150, Y: 1020}},
}

/**
* barrensPlaces are the map's places (§C R17): the castle in the middle; the
* ruined hamlet west, four ruins round the west road's head; the ruined
* chapel east, two broken corners round its fallen bell; the old battlefield
* north of the castle, two toppled statues and a helm cairn; and the three
* watchtowers.
**/
var barrensPlaces = []PlacedStamp{
	{Stamp: StampCastle, At: barrensCastleAt},

	// the ruined hamlet
	{Stamp: StampRuinU, At: FieldPoint{X: 380, Y: 1640}},
	{Stamp: StampRuinL, At: FieldPoint{X: 860, Y: 1620}},
	{Stamp: StampRuinLTurned, At: FieldPoint{X: 380, Y: 2140}},
	{Stamp: StampRuinU, At: FieldPoint{X: 780, Y: 2180}},

	// the ruined chapel
	{Stamp: StampRuinL, At: FieldPoint{X: 4840, Y: 2040}},
	{Stamp: StampRuinLTurned, At: FieldPoint{X: 4960, Y: 2160}},

	// the old battlefield
	{Stamp: StampStatue.FieldStamp, At: barrensToppledKingAt},
	{Stamp: StampStatue.FieldStamp, At: FieldPoint{X: 3300, Y: 820}},
	{Stamp: StampCairn.FieldStamp, At: barrensHelmCairnAt},

	// the watchtowers, south-west, south-east and north-west
	{Stamp: StampWatchtower.FieldStamp, At: barrensSouthWestTowerAt},
	{Stamp: StampWatchtower.FieldStamp, At: FieldPoint{X: 4340, Y: 3540}},
	{Stamp: StampWatchtower.FieldStamp, At: FieldPoint{X: 940, Y: 740}},
}

/**
* barrensCountry is the open ground between the places (§C R17): dead groves
* and rocks scattered thin, so the ash reads bleak and open, never a maze; none
* in a road's clearance, in the castle's ring or the grass patch, or on
* reserved ground.
**/
var barrensCountry = []PlacedStamp{
	// north-west
	{Stamp: StampDeadGrove, At: FieldPoint{X: 150, Y: 150}},
	{Stamp: StampRock, At: FieldPoint{X: 800, Y: 300}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 1100, Y: 250}},
	{Stamp: StampRockPair, At: FieldPoint{X: 300, Y: 900}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1350, Y: 800}},
	{Stamp: StampRock, At: FieldPoint{X: 200, Y: 1450}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 900, Y: 1150}},
	{Stamp: StampRock, At: FieldPoint{X: 1600, Y: 1500}},
	// the battlefield's edges
	{Stamp: StampRock, At: FieldPoint{X: 2000, Y: 250}},
	{Stamp: StampRockPair, At: FieldPoint{X: 3500, Y: 300}},
	{Stamp: StampRock, At: FieldPoint{X: 2650, Y: 1000}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 1850, Y: 950}},
	// north-east
	{Stamp: StampDeadGrove, At: FieldPoint{X: 4000, Y: 200}},
	{Stamp: StampRock, At: FieldPoint{X: 4800, Y: 350}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 5250, Y: 300}},
	{Stamp: StampRockPair, At: FieldPoint{X: 4550, Y: 950}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 5050, Y: 1300}},
	{Stamp: StampRock, At: FieldPoint{X: 4000, Y: 1700}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 5300, Y: 1800}},
	// east, round the chapel
	{Stamp: StampRock, At: FieldPoint{X: 4300, Y: 2400}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 4500, Y: 2600}},
	{Stamp: StampRockPair, At: FieldPoint{X: 5250, Y: 2600}},
	{Stamp: StampRock, At: FieldPoint{X: 4100, Y: 1850}},
	// south-east
	{Stamp: StampDeadGrove, At: FieldPoint{X: 4800, Y: 3300}},
	{Stamp: StampRock, At: FieldPoint{X: 5300, Y: 4000}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 4100, Y: 4300}},
	{Stamp: StampRockPair, At: FieldPoint{X: 5300, Y: 4300}},
	{Stamp: StampRock, At: FieldPoint{X: 3700, Y: 3700}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 4800, Y: 4550}},
	// south, either side of the south road
	{Stamp: StampRock, At: FieldPoint{X: 2400, Y: 3300}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 3150, Y: 3500}},
	{Stamp: StampRock, At: FieldPoint{X: 2300, Y: 4100}},
	{Stamp: StampRockPair, At: FieldPoint{X: 3200, Y: 4200}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 2350, Y: 4550}},
	{Stamp: StampRock, At: FieldPoint{X: 3300, Y: 4650}},
	// south-west
	{Stamp: StampDeadGrove, At: FieldPoint{X: 200, Y: 3150}},
	{Stamp: StampRock, At: FieldPoint{X: 1300, Y: 2650}},
	{Stamp: StampRockPair, At: FieldPoint{X: 1500, Y: 3200}},
	{Stamp: StampDeadGrove, At: FieldPoint{X: 300, Y: 3800}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 1700, Y: 4300}},
	{Stamp: StampRock, At: FieldPoint{X: 900, Y: 4600}},
	{Stamp: StampRock, At: FieldPoint{X: 150, Y: 4500}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 850, Y: 3250}},
	// west, round the hamlet
	{Stamp: StampRock, At: FieldPoint{X: 150, Y: 2000}},
	{Stamp: StampRock, At: FieldPoint{X: 1300, Y: 1700}},
	{Stamp: StampRockPair, At: FieldPoint{X: 1250, Y: 2300}},
}

/**
* Where the Barrens' monsters stand and its chests wait (§C R18, R20): 22
* standard points spread over the open ground; an elite point in each ruin,
* the hamlet's by the west road's head and the chapel's inside its walls; and
* a chest in each ruin and on the battlefield. Every point at least
* BarrensSpawnSpacing from every other and from the road knights' route
* points, BarrensSouthArrivalExclusion from the south arrival,
* BarrensArrivalExclusion from the castle door's and ResidentSpawnClearance
* from the Gatewarden's spot; and 200 px from every lore object, so a reader
* never stands on a monster's spot.
**/
var (
	barrensSpawnPoints = []FieldPoint{
		// south-west
		{X: 500, Y: 2900}, {X: 1000, Y: 3000}, {X: 1600, Y: 2900}, {X: 700, Y: 3500},
		{X: 600, Y: 4200}, {X: 1300, Y: 4300}, {X: 2050, Y: 3900},
		// south-east
		{X: 3550, Y: 3300}, {X: 4600, Y: 3000}, {X: 5100, Y: 3500}, {X: 3800, Y: 4000}, {X: 4700, Y: 4200},
		// north-west
		{X: 500, Y: 500}, {X: 1500, Y: 500}, {X: 600, Y: 1300}, {X: 1400, Y: 1200},
		// the battlefield
		{X: 2250, Y: 700}, {X: 3050, Y: 820}, {X: 3400, Y: 1000},
		// north-east
		{X: 4300, Y: 600}, {X: 5000, Y: 900}, {X: 4400, Y: 1400},
	}
	barrensElitePoints = []FieldPoint{{X: 600, Y: 1990}, {X: 5060, Y: 2115}}
	barrensChests      = []FieldPoint{{X: 540, Y: 1760}, {X: 5070, Y: 2330}, {X: 2780, Y: 640}}
)

/**
* barrensRoadKnights are the three lone undead knights walking the roads
* (§C R18, §G R35; I-94CK3-12): an FS-THHST patrol over each road's reserved
* route, on the place's respawn and elite rule, naming the knight alone as its
* own table, never the place's fallen.
**/
var barrensRoadKnights = []FieldPatrol{
	{Route: barrensSouthKnightRoute, Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}},
	{Route: barrensWestKnightRoute, Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}},
	{Route: barrensEastKnightRoute, Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}},
}

// barrensPlan is the road plan and the population as the one Barrens-only
// stamp, laid at the map's corner so its points stay world points.
var barrensPlan = FieldStamp{Name: "the Greywold Barrens' roads and population", Piece: FieldLayout{
	Roads:            barrensRoads,
	SpawnPoints:      barrensSpawnPoints,
	EliteSpawnPoints: barrensElitePoints,
	Patrols:          barrensRoadKnights,
	Chests:           barrensChests,
}}

// The Barrens' one field resident (§I R47): the Gatewarden's shade, on his
// spot west of the castle-door path, ResidentSpawnClearance clear of every
// spawn. His look, his facing, his lines and his translucence are the
// client's, keyed by his name.
var barrensResidents = []FixedResident{
	{ID: "gatewarden", Name: "Gatewarden", Appearance: "gatewarden", X: barrensGatewardenSpot.X, Y: barrensGatewardenSpot.Y},
}

// barrensLayout hands back the fixed map: its places, its open country, its
// roads and its population, its road knights among it, its nine lore objects
// (§I R46) and the Gatewarden (§I R47). Copies, so no channel shares the map
// data with another or with a caller.
type barrensLayout struct{}

func (barrensLayout) Layout() (FieldLayout, error) {
	layout := LayStamps(slices.Concat(barrensPlaces, barrensCountry, []PlacedStamp{{Stamp: barrensPlan}}))
	layout.LoreObjects = append(layout.LoreObjects, barrensLoreSites...)
	layout.Residents = append(layout.Residents, barrensResidents...)
	return layout, nil
}
