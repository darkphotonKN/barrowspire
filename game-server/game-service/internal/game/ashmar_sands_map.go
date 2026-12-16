package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* AshmarSands is the wide, hot, roadless desert south of the Wayfarers' Road,
* hand-laid from the desert stamps (FS-RSRDG §A R1–R3, ADR-0117): dunes,
* sandstone, bones, statues and steles, an oasis with Ishra at it, and three
* tombs' mastabas far apart. Levels 12–16, at the field stat factor, a 0.65
* drop factor and a 90 s respawn; no chests.
*
* It is reached only through the Road (R4): each gate lands in one change with
* its far side, the north gate, its first, with the Road's south gate, and each
* mastaba's door with its tomb after it: the Veiled Queen's west door, the
* Scribe-Priest's east door, then the Nine Kings' far south door. Last, the
* cleft's gate in the far south-east, paired with Ain Veshan's north gate
* (FS-R1SG7 §B R6). It never has a road home, so it names its reachability
* origin, the north gate's arrival (R8).
**/
func AshmarSands() FieldPlace {
	return FieldPlace{
		ID:     FieldAshmarSands,
		Width:  constants.AshmarSandsMapWidth,
		Height: constants.AshmarSandsMapHeight,
		Layout: ashmarSandsLayout{},
		Gates: []FieldGate{
			// paired with the Road's south gate (FS-W7RM2 §B R5–R6)
			{At: ashmarSandsNorthGate, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldWayfarersRoad), Arrival: ashmarSandsNorthArrival},
			// the west door, paired with the Veiled Queen's hall (§B R12)
			ashmarSandsTombs[0].door(FieldTombVeiledQueen),
			// the east door, paired with the Scribe-Priest's upper hall
			ashmarSandsTombs[1].door(FieldTombScribePriest1),
			// the far south door, paired with the Nine Kings' upper hall
			ashmarSandsTombs[2].door(FieldTombNineKings1),
			// the cleft's gate, paired with Ain Veshan's north gate (FS-R1SG7 §B R6)
			{At: ashmarSandsCleftGate, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAinVeshan), Arrival: ashmarSandsCleftArrival},
		},
		Origin: ashmarSandsNorthArrival,

		Creatures: []FieldCreature{
			{Archetype: components.MonsterArchetypeSunHusk, Weight: 5},
			{Archetype: components.MonsterArchetypeJackal, Weight: 3},
			{Archetype: components.MonsterArchetypeDustGhost, Weight: 2},
		},
		MinLevel:   AshmarSandsMinLevel,
		MaxLevel:   AshmarSandsMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: AshmarSandsDropFactor,

		RespawnDelay:   AshmarSandsRespawnDelay,
		ElitePrefixes:  AshmarSandsElitePrefixes,
		StandardElites: FieldEliteRolled,
	}
}

// The north gate, on the north edge, and where a body coming in through it is
// set down: outside the gate's range (R4).
var (
	ashmarSandsNorthGate    = FieldPoint{X: 3000, Y: 60}
	ashmarSandsNorthArrival = FieldPoint{X: 3000, Y: 240}
)

// The cleft's gate, at the inner end of the cleft in the far south-east, at
// least AshmarSandsCleftTombClearance from every tomb door, and where a body
// coming in through it from Ain Veshan is set down: in the cleft's mouth,
// outside the gate's range (FS-R1SG7 §B R6–R8).
var (
	ashmarSandsCleftGate    = FieldPoint{X: 5240, Y: 4140}
	ashmarSandsCleftArrival = FieldPoint{X: 5240, Y: 3980}
)

// ashmarSandsOasis is the oasis' centre, in the first stretch of sand south
// of the north gate (R5).
var ashmarSandsOasis = FieldPoint{X: 3000, Y: 1300}

// sandsTomb is one tomb's entrance: its mastaba's door point, where the tomb
// slice stands its door gate, and the lore key of the stele before it.
type sandsTomb struct {
	Door  FieldPoint
	Stele string
}

// door is the tomb's door gate in the Sands, to the tomb world id: on the
// mastaba's door point, arriving at its MastabaArrival (R4).
func (t sandsTomb) door(id FieldID) FieldGate {
	return FieldGate{At: t.Door, Range: constants.FieldEntranceRange, Destination: FieldGateTo(id), Arrival: MastabaArrival(t.Door)}
}

// ashmarSandsTombs are the three tombs, far apart (R4): the Veiled Queen's in
// the west, the Scribe-Priest's in the east, the Nine Kings' far south. Each
// arrives at MastabaArrival of its door.
var ashmarSandsTombs = []sandsTomb{
	{Door: FieldPoint{X: 900, Y: 2700}, Stele: "sands_stele_queen"},
	{Door: FieldPoint{X: 5100, Y: 2300}, Stele: "sands_stele_scribe"},
	{Door: FieldPoint{X: 3000, Y: 4500}, Stele: "sands_stele_nine"},
}

/**
* The open sand: the dune clusters, which hold every spawn point (R7), and
* the bare rock between them, none within AshmarSandsArrivalExclusion of an
* arrival point nor AshmarSandsOasisClearance of the oasis.
**/
var (
	ashmarSandsDunes = []FieldPoint{
		{X: 700, Y: 600}, {X: 1700, Y: 500}, {X: 4300, Y: 450}, {X: 5400, Y: 700},
		{X: 1300, Y: 1500}, {X: 3700, Y: 1100}, {X: 4900, Y: 1500}, {X: 600, Y: 3600},
		{X: 2000, Y: 2300}, {X: 3300, Y: 2200}, {X: 4300, Y: 2500},
	}
	ashmarSandsSmallDunes = []FieldPoint{
		{X: 2300, Y: 1500}, {X: 3900, Y: 1800}, {X: 1500, Y: 2900},
		{X: 2600, Y: 3800}, {X: 4600, Y: 3700}, {X: 5600, Y: 4300},
	}
	ashmarSandsOutcrops = []FieldPoint{
		{X: 1200, Y: 900}, {X: 4800, Y: 800}, {X: 500, Y: 1800},
		{X: 5500, Y: 3300}, {X: 2400, Y: 3100}, {X: 4000, Y: 4200},
	}
)

// ashmarSandsStamps is the Sands as placed stamps (R2, R5, R6): the open
// sand, the lore props, the oasis with Ishra and its well-stone, the three
// mastabas and the cleft on its gate (FS-R1SG7 §B R7).
func ashmarSandsStamps() []PlacedStamp {
	var placed []PlacedStamp
	for _, at := range ashmarSandsDunes {
		placed = append(placed, PlacedStamp{Stamp: StampDuneCluster, At: at})
	}
	for _, at := range ashmarSandsSmallDunes {
		placed = append(placed, PlacedStamp{Stamp: StampDuneClusterSmall, At: at})
	}
	for _, at := range ashmarSandsOutcrops {
		placed = append(placed, PlacedStamp{Stamp: StampOutcrop, At: at})
	}
	placed = append(placed,
		// the gate stele, by the north gate, beside its arrival
		PlacedStamp{Stamp: StampStele("sands_gate_stele"), At: FieldPoint{X: 3160, Y: 220}},
		PlacedStamp{Stamp: StampOasis("ishra", "Ishra", "lantern_bearer"), At: ashmarSandsOasis},
		// the well-stone on the pool's south-west bank
		PlacedStamp{Stamp: StampStele("sands_well_stone"), At: FieldPoint{X: 2830, Y: 1480}},
		PlacedStamp{Stamp: StampBuriedStatue("sands_statue_north"), At: FieldPoint{X: 2200, Y: 900}},
		PlacedStamp{Stamp: StampBuriedStatue("sands_statue_east"), At: FieldPoint{X: 4400, Y: 1300}},
		PlacedStamp{Stamp: StampObelisk("sands_obelisk"), At: FieldPoint{X: 3900, Y: 3300}},
		// the water skin a day's walk south-west of the oasis
		PlacedStamp{Stamp: StampBoneField("sands_bones_skin"), At: FieldPoint{X: 2600, Y: 1900}},
		PlacedStamp{Stamp: StampBoneField("sands_bones_caravan"), At: FieldPoint{X: 1700, Y: 3700}},
		PlacedStamp{Stamp: StampBoneField(""), At: FieldPoint{X: 1100, Y: 4300}},
		PlacedStamp{Stamp: StampBoneField(""), At: FieldPoint{X: 5300, Y: 1100}},
	)
	for _, tomb := range ashmarSandsTombs {
		placed = append(placed, PlacedStamp{Stamp: StampMastaba(tomb.Stele), At: tomb.Door})
	}
	return append(placed, PlacedStamp{Stamp: StampCleft, At: ashmarSandsCleftGate})
}

// ashmarSandsLayout hands back the fixed map, laid fresh from its stamps on
// every call, so no channel shares the map data with another or with a
// caller. It never fails and never reads a seed (R2).
type ashmarSandsLayout struct{}

func (ashmarSandsLayout) Layout() (FieldLayout, error) {
	return LayStamps(ashmarSandsStamps()), nil
}
