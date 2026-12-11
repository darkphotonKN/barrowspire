package game

import (
	"fmt"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* WayfarersRoad is the open country east of Gentle Meadows: soft grass, copses
* and winding dirt roads forking north and south, hand-laid from stamps
* (FS-W7RM2 §A R1–R4, ADR-0117). Levels 8–12, at the field stat factor, a 0.6
* drop factor and a 90 s respawn; no chests.
*
* Each gate lands in one change with its far side (§B R6): the west gate, to
* the Meadows' east gate, is its first, so the Road is reached through the
* Meadows; the south gate came with the Sands, and the north gate with the
* Barrens, each after the west gate. It never has a road home (R5), so it
* names its reachability origin, the west gate's arrival (R12).
**/
func WayfarersRoad() FieldPlace {
	return FieldPlace{
		ID:     FieldWayfarersRoad,
		Width:  constants.WayfarersRoadMapWidth,
		Height: constants.WayfarersRoadMapHeight,
		Layout: wayfarersRoadLayout{},
		Gates: []FieldGate{
			// paired with the Meadows' east gate (FS-X2F2H §N R84)
			{At: wayfarersRoadWestEnd, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldGentleMeadows), Arrival: wayfarersRoadWestArrival},
			// paired with the Sands' north gate (FS-RSRDG §A R4)
			{At: wayfarersRoadSouthEnd, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: wayfarersRoadSouthArrival},
			// paired with the Barrens' south gate (FS-94CK3 §A R2)
			{At: wayfarersRoadNorthEnd, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldGreywoldBarrens), Arrival: wayfarersRoadNorthArrival},
		},
		Origin: wayfarersRoadWestArrival,

		Creatures:  []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 1}},
		MinLevel:   WayfarersRoadMinLevel,
		MaxLevel:   WayfarersRoadMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: WayfarersRoadDropFactor,

		RespawnDelay:   WayfarersRoadRespawnDelay,
		ElitePrefixes:  FieldElitePrefixes,
		StandardElites: FieldEliteRolled,
	}
}

// FieldRoadCrossingKind is how a road crosses a stream: by a whole bridge or
// by a ford (FS-W7RM2 §C R11). The client dresses it; to the server both are
// a gap in the water.
type FieldRoadCrossingKind string

const (
	// FieldRoadBridge is a whole bridge over the gap.
	FieldRoadBridge FieldRoadCrossingKind = "bridge"
	// FieldRoadFord is a ford through the gap.
	FieldRoadFord FieldRoadCrossingKind = "ford"
)

// FieldRoadCrossing is a stream gap a road passes through: At is the gap's
// centre, on the road.
type FieldRoadCrossing struct {
	At   FieldPoint
	Kind FieldRoadCrossingKind
}

// The road ends, where each road meets its edge and its gate stands, each
// arrival point just inside its gate, beyond its range (§B R6, R7).
var (
	wayfarersRoadWestEnd      = FieldPoint{X: 40, Y: constants.WayfarersRoadMapHeight / 2}
	wayfarersRoadWestArrival  = FieldPoint{X: 180, Y: constants.WayfarersRoadMapHeight / 2}
	wayfarersRoadNorthEnd     = FieldPoint{X: 3400, Y: 40}
	wayfarersRoadNorthArrival = FieldPoint{X: 3400, Y: 180}
	wayfarersRoadSouthEnd     = FieldPoint{X: 5400, Y: constants.WayfarersRoadMapHeight - 40}
	wayfarersRoadSouthArrival = FieldPoint{X: 5400, Y: constants.WayfarersRoadMapHeight - 180}
)

// The road's forks: the main fork, where the west road splits three ways and
// the waystation stands; the east fork; and where each pair of routes rejoins
// before its gate.
var (
	wayfarersRoadMainFork  = FieldPoint{X: 2200, Y: 2000}
	wayfarersRoadEastFork  = FieldPoint{X: 3550, Y: 1960}
	wayfarersRoadNorthJoin = FieldPoint{X: 3400, Y: 320}
	wayfarersRoadSouthJoin = FieldPoint{X: 5400, Y: 3680}
)

/**
* wayfarersRoads is the Road's road plan (§C R9): the west road winds east to
* the main fork; from there the north-west road and, by the east road and the
* east fork, the north-east road rejoin before the north road's end; the ford
* road and, from the east fork over the stream's bridge, the bridge road
* rejoin before the south road's end. Every bend turns, so no run goes
* straight for long.
**/
var wayfarersRoads = []FieldRoad{
	{Name: "west road", Points: []FieldPoint{
		{X: 0, Y: 2000}, {X: 440, Y: 1940}, {X: 880, Y: 2060}, {X: 1320, Y: 1960}, {X: 1760, Y: 2070}, wayfarersRoadMainFork,
	}},
	{Name: "north-west road", Points: []FieldPoint{
		wayfarersRoadMainFork, {X: 2080, Y: 1600}, {X: 2260, Y: 1200}, {X: 2120, Y: 800}, {X: 2380, Y: 460}, {X: 2820, Y: 300}, wayfarersRoadNorthJoin,
	}},
	{Name: "east road", Points: []FieldPoint{
		wayfarersRoadMainFork, {X: 2650, Y: 1920}, {X: 3100, Y: 2050}, wayfarersRoadEastFork,
	}},
	{Name: "north-east road", Points: []FieldPoint{
		wayfarersRoadEastFork, {X: 3450, Y: 1560}, {X: 3650, Y: 1160}, {X: 3480, Y: 760}, {X: 3600, Y: 480}, wayfarersRoadNorthJoin,
	}},
	{Name: "north road", Points: []FieldPoint{wayfarersRoadNorthJoin, {X: 3400, Y: 0}}},
	{Name: "bridge road", Points: []FieldPoint{
		wayfarersRoadEastFork, {X: 4000, Y: 2090}, wayfarersRoadBridge, {X: 4850, Y: 2000}, {X: 5250, Y: 2250},
		{X: 5500, Y: 2650}, {X: 5300, Y: 3050}, {X: 5450, Y: 3400}, wayfarersRoadSouthJoin,
	}},
	{Name: "ford road", Points: []FieldPoint{
		wayfarersRoadMainFork, {X: 2320, Y: 2420}, {X: 2160, Y: 2840}, {X: 2480, Y: 3200}, {X: 2940, Y: 3360},
		{X: 3420, Y: 3280}, {X: 3900, Y: 3480}, wayfarersRoadFord, {X: 4880, Y: 3460}, wayfarersRoadSouthJoin,
	}},
	{Name: "south road", Points: []FieldPoint{wayfarersRoadSouthJoin, {X: 5400, Y: constants.WayfarersRoadMapHeight}}},
}

// Where the roads cross the stream (§C R11): the bridge road by a whole
// bridge, the ford road by the ford beside the ruined bridge, whose broken
// span stands in the stream's line in its own gap just north of the ford.
var (
	wayfarersRoadBridge     = FieldPoint{X: 4400, Y: 2080}
	wayfarersRoadFord       = FieldPoint{X: 4400, Y: 3400}
	wayfarersRoadRuinedSpan = FieldPoint{X: 4400, Y: 3130}
	wayfarersRoadCrossings  = []FieldRoadCrossing{
		{At: wayfarersRoadBridge, Kind: FieldRoadBridge},
		{At: wayfarersRoadFord, Kind: FieldRoadFord},
	}
)

/**
* The reserved ground the later slices build on, laid clear here so they only
* add (FS-W7RM2 §B R8, §D R16–R19): the seven bandit camps, each 320–480 px
* from the nearest road and 1100 px from every other camp and den; the four
* wolf dens; the ten boar points, 500 px apart and 600 px from every camp and
* den; and the waystation by the main fork, the shrine and the pilgrim's, 840
* px from every camp and den (their 140 px posts and the resident's 700) and
* 700 px from every boar point. No camp or den stands within 600 px of a road
* end's arrival point, and no boar point within 400. The camps, packs and
* boars stand on them (I-W7RM2-6); the shrine and Brother Wend on the
* waystation (I-W7RM2-9).
**/
var (
	wayfarersRoadCampSites = []FieldPoint{
		{X: 1500, Y: 1560}, {X: 750, Y: 2450}, {X: 2700, Y: 1250}, {X: 3950, Y: 1500},
		{X: 3000, Y: 2500}, {X: 5250, Y: 1780}, {X: 4780, Y: 3000},
	}
	wayfarersRoadDenSites   = []FieldPoint{{X: 600, Y: 600}, {X: 5600, Y: 600}, {X: 6000, Y: 3000}, {X: 1200, Y: 3500}}
	wayfarersRoadBoarGround = []FieldPoint{
		{X: 300, Y: 1200}, {X: 1300, Y: 900}, {X: 3050, Y: 700}, {X: 2700, Y: 3750}, {X: 3350, Y: 3750},
		{X: 3700, Y: 2700}, {X: 4900, Y: 1100}, {X: 5800, Y: 2100}, {X: 5900, Y: 3700}, {X: 1500, Y: 2950},
	}
	wayfarersRoadWaystation = FieldPoint{X: 1980, Y: 2250}
)

/**
* wayfarersRoadStream is the stream, north edge to south edge through the
* eastern half (§C R10, R11), winding as its legs drift: open at the bridge
* road's crossing, at the ruined bridge's span and at the ford road's
* crossing beside it, and nowhere else.
**/
var wayfarersRoadStream = LayStream(FieldPoint{X: 4290, Y: 0}, []StreamLeg{
	{Length: 1000, Drift: 20},
	{Length: 920, Drift: -5, Gap: StreamCrossingGap}, // the bridge
	{Length: 400, Drift: -20},
	{Length: 430, Drift: 10, Gap: 120},   // the ruined bridge's span
	{Length: 50, Gap: StreamCrossingGap}, // the ford
	{Length: 440, Drift: -20},
})

/**
* wayfarersRoadCountry is the open country between the roads (§C R10): groves
* and copses, thinner than a forest, and scattered rocks, none within a
* road's corridor, on a crossing, by a road end or on reserved ground.
**/
var wayfarersRoadCountry = []PlacedStamp{
	// north-west
	{Stamp: StampGrovePair, At: FieldPoint{X: 2000, Y: 90}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 1080, Y: 130}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 290, Y: 280}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1700, Y: 280}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 750, Y: 300}},
	{Stamp: StampRock, At: FieldPoint{X: 1460, Y: 540}},
	{Stamp: StampRock, At: FieldPoint{X: 870, Y: 630}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 1100, Y: 640}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 230, Y: 720}},
	{Stamp: StampRock, At: FieldPoint{X: 1670, Y: 720}},
	{Stamp: StampCopse, At: FieldPoint{X: 1650, Y: 980}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1170, Y: 1140}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 550, Y: 1180}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 160, Y: 1460}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 730, Y: 1590}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 1040, Y: 1590}},
	{Stamp: StampRock, At: FieldPoint{X: 1730, Y: 1760}},
	// south-west
	{Stamp: StampRockPair, At: FieldPoint{X: 1300, Y: 2200}},
	{Stamp: StampRockPair, At: FieldPoint{X: 310, Y: 2280}},
	{Stamp: StampGrovePair, At: FieldPoint{X: 1230, Y: 2440}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 180, Y: 2490}},
	{Stamp: StampRockPair, At: FieldPoint{X: 970, Y: 2660}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 130, Y: 2790}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 700, Y: 2810}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 1710, Y: 2810}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 1210, Y: 2910}},
	{Stamp: StampRockPair, At: FieldPoint{X: 410, Y: 2990}},
	{Stamp: StampRock, At: FieldPoint{X: 170, Y: 3170}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 230, Y: 3370}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 1910, Y: 3380}},
	{Stamp: StampCopse, At: FieldPoint{X: 560, Y: 3430}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 1460, Y: 3440}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 2030, Y: 3640}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 220, Y: 3680}},
	{Stamp: StampRock, At: FieldPoint{X: 1670, Y: 3720}},
	{Stamp: StampRock, At: FieldPoint{X: 620, Y: 3890}},
	// north middle
	{Stamp: StampRock, At: FieldPoint{X: 3660, Y: 180}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 3940, Y: 270}},
	{Stamp: StampRock, At: FieldPoint{X: 2680, Y: 520}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 4000, Y: 640}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2500, Y: 700}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 3800, Y: 1010}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2980, Y: 1110}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 3290, Y: 1150}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2930, Y: 1480}},
	// south middle
	{Stamp: StampRock, At: FieldPoint{X: 3570, Y: 2190}},
	{Stamp: StampRock, At: FieldPoint{X: 2620, Y: 2280}},
	{Stamp: StampCopse, At: FieldPoint{X: 3750, Y: 2320}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 3390, Y: 2390}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 2480, Y: 2540}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 3990, Y: 2770}},
	{Stamp: StampCopse, At: FieldPoint{X: 3290, Y: 2780}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 2600, Y: 2920}},
	{Stamp: StampRockPair, At: FieldPoint{X: 3200, Y: 3540}},
	{Stamp: StampRock, At: FieldPoint{X: 2570, Y: 3560}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 3540, Y: 3730}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 2890, Y: 3740}},
	{Stamp: StampRock, At: FieldPoint{X: 2330, Y: 3870}},
	// north-east, over the stream
	{Stamp: StampGroveSmall, At: FieldPoint{X: 4930, Y: 70}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 5680, Y: 160}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 6060, Y: 280}},
	{Stamp: StampRockPair, At: FieldPoint{X: 4830, Y: 330}},
	{Stamp: StampRock, At: FieldPoint{X: 5960, Y: 580}},
	{Stamp: StampGrovePair, At: FieldPoint{X: 4720, Y: 700}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 4660, Y: 970}},
	{Stamp: StampRockPair, At: FieldPoint{X: 5310, Y: 970}},
	{Stamp: StampGrovePair, At: FieldPoint{X: 5670, Y: 1040}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 5360, Y: 1190}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 4790, Y: 1390}},
	{Stamp: StampCopse, At: FieldPoint{X: 5780, Y: 1430}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 5640, Y: 1860}},
	// south-east, over the stream
	{Stamp: StampRock, At: FieldPoint{X: 6010, Y: 2200}},
	{Stamp: StampRock, At: FieldPoint{X: 5790, Y: 2210}},
	{Stamp: StampRockPair, At: FieldPoint{X: 4580, Y: 2410}},
	{Stamp: StampGroveRound, At: FieldPoint{X: 4890, Y: 2420}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 5670, Y: 2430}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 6230, Y: 2560}},
	{Stamp: StampRock, At: FieldPoint{X: 5630, Y: 2900}},
	{Stamp: StampRockPair, At: FieldPoint{X: 5830, Y: 3270}},
	{Stamp: StampGroveWide, At: FieldPoint{X: 5620, Y: 3460}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 6150, Y: 3840}},
	{Stamp: StampGroveSmall, At: FieldPoint{X: 4830, Y: 3850}},
}

// wayfarersRoadPlan is the road plan as the one Road-only stamp, laid at the
// map's corner so its points stay world points.
var wayfarersRoadPlan = FieldStamp{Name: "the Wayfarers' Road's roads", Piece: FieldLayout{Roads: wayfarersRoads}}

// wayfarersRoadCamp is one bandit camp's dressing and make-up: its tents and
// the bandit on each of its spots, in the bandit camp stamp's spot order.
type wayfarersRoadCamp struct {
	tents   int
	members []components.MonsterArchetype
}

/**
* wayfarersRoadCamps are the seven bandit camps, by their sites in
* wayfarersRoadCampSites (§D R16): 21 bandits, 3 of them brutes. A camp of two
* pitches one tent, a bigger camp two.
**/
var wayfarersRoadCamps = []wayfarersRoadCamp{
	{tents: 1, members: []components.MonsterArchetype{banditCutthroat, banditArcher}},
	{tents: 1, members: []components.MonsterArchetype{banditCutthroat, banditArcher}},
	{tents: 2, members: []components.MonsterArchetype{banditCutthroat, banditCutthroat, banditArcher}},
	{tents: 2, members: []components.MonsterArchetype{banditCutthroat, banditCutthroat, banditArcher}},
	{tents: 2, members: []components.MonsterArchetype{banditCutthroat, banditArcher, banditBrute}},
	{tents: 2, members: []components.MonsterArchetype{banditCutthroat, banditCutthroat, banditArcher, banditBrute}},
	{tents: 2, members: []components.MonsterArchetype{banditCutthroat, banditArcher, banditArcher, banditBrute}},
}

const (
	banditCutthroat = components.MonsterArchetypeBanditCutthroat
	banditArcher    = components.MonsterArchetypeBanditArcher
	banditBrute     = components.MonsterArchetypeBanditBrute
)

// wayfarersRoadDenPacks is each den's pack, by its site in
// wayfarersRoadDenSites: 10 wolves (§D R18).
var wayfarersRoadDenPacks = []int{3, 2, 3, 2}

/**
* stamp is the camp as the bandit camp stamp laid with its make-up: each spot
* naming its bandit, the brute's spot always elite and every other spot
* never (§D R15, R16). A make-up the stamp refuses is its error.
**/
func (c wayfarersRoadCamp) stamp() (FieldStamp, error) {
	camp, err := StampBanditCamp(c.tents, len(c.members))
	if err != nil {
		return FieldStamp{}, err
	}
	spots := camp.Piece.Camps[0].Spots
	for i, bandit := range c.members {
		rule := FieldEliteNever
		if bandit == banditBrute {
			rule = FieldEliteAlways
		}
		spots[i].Archetype, spots[i].Elite = bandit, eliteRule(rule)
	}
	return camp, nil
}

/**
* wayfarersRoadCampsAndDens is the bandit camps on their sites, then the wolf
* dens on theirs, each den naming the wolf and no band of its own, so its
* wolves roll in the Road's 8–12 (§D R16, R18). Every camp and pack respawns
* as a group at the camp default, 180 s.
**/
func wayfarersRoadCampsAndDens() ([]PlacedStamp, error) {
	placed := make([]PlacedStamp, 0, len(wayfarersRoadCamps)+len(wayfarersRoadDenPacks))
	for i, camp := range wayfarersRoadCamps {
		stamp, err := camp.stamp()
		if err != nil {
			return nil, fmt.Errorf("camp %d: %w", i+1, err)
		}
		placed = append(placed, PlacedStamp{Stamp: stamp, At: wayfarersRoadCampSites[i]})
	}
	for i, pack := range wayfarersRoadDenPacks {
		den, err := StampWolfDen(pack, 0, 0)
		if err != nil {
			return nil, fmt.Errorf("den %d: %w", i+1, err)
		}
		placed = append(placed, PlacedStamp{Stamp: den, At: wayfarersRoadDenSites[i]})
	}
	return placed, nil
}

/**
* wayfarersRoadLoreObjects are the Road's eleven lore objects (§E R21), each
* beside a road, off its paint and within 200 px of its edge: the signpost at
* the main fork, a milestone on the west road and one on the east, the broken
* wagon by camp 2 and the burned caravan at the bridge road's bend by camp 6,
* the ruined bridge on its broken span by the ford, the notice by camp 5, the
* cairn and the sun-warm stone on the south road, the frost-split stone on the
* north road's; and the shrine at the waystation, by Brother Wend. Their
* looks and lines are the client's (`fieldLore.ts`), keyed by them.
**/
var wayfarersRoadLoreObjects = []FieldLoreObject{
	{Key: "road_crossroads_sign", At: FieldPoint{X: 2300, Y: 1870}},
	{Key: "road_milestone_worn", At: FieldPoint{X: 700, Y: 1890}},
	{Key: "road_milestone_tally", At: FieldPoint{X: 3350, Y: 1880}},
	{Key: "road_wagon", At: FieldPoint{X: 800, Y: 2180}},
	{Key: "road_burned_caravan", At: FieldPoint{X: 5290, Y: 2110}},
	{Key: "road_bridge", At: wayfarersRoadRuinedSpan},
	{Key: "road_shrine", At: FieldPoint{X: 1920, Y: 2215}},
	{Key: "road_notice", At: FieldPoint{X: 2950, Y: 2160}},
	{Key: "road_cairn", At: FieldPoint{X: 5520, Y: 3720}},
	{Key: "road_stone_north", At: FieldPoint{X: 3290, Y: 180}},
	{Key: "road_stone_south", At: FieldPoint{X: 5280, Y: 3870}},
}

// The Road's one field resident (§E R22): Brother Wend, a road-worn pilgrim,
// on the waystation beside the shrine near the main fork, 700 px clear of
// every spawn and camp post (§D R19). His look, his facing and his lines are
// the client's, keyed by his name.
var wayfarersRoadResidents = []FixedResident{
	{ID: "brother_wend", Name: "Brother Wend", Appearance: "road_pilgrim", X: wayfarersRoadWaystation.X, Y: wayfarersRoadWaystation.Y},
}

// wayfarersRoadLayout hands back the fixed map: the stream, the open country,
// the bandit camps and wolf dens, the roads, a lone boar's spawn point on
// every boar point (§D R18), the lore objects and Brother Wend (§E). Copies,
// so no channel shares the map data with another or with a caller.
type wayfarersRoadLayout struct{}

func (wayfarersRoadLayout) Layout() (FieldLayout, error) {
	camps, err := wayfarersRoadCampsAndDens()
	if err != nil {
		return FieldLayout{}, fmt.Errorf("wayfarers road: %w", err)
	}
	layout := LayStamps(slices.Concat(wayfarersRoadStream, wayfarersRoadCountry, camps, []PlacedStamp{{Stamp: wayfarersRoadPlan}}))
	layout.SpawnPoints = slices.Clone(wayfarersRoadBoarGround)
	layout.LoreObjects = append(layout.LoreObjects, wayfarersRoadLoreObjects...)
	layout.Residents = append(layout.Residents, wayfarersRoadResidents...)
	return layout, nil
}
