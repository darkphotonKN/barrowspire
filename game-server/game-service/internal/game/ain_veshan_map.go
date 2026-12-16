package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* AinVeshan is the oasis town in a sunken hollow off the Ashmar Sands' far
* south-east, hand-laid from stamps (FS-R1SG7 §A R1–R3, ADR-0117): a paved
* plaza round a miracle fountain, Veshani's shrine, a dry shaft, seven adobe
* huts with their doors on the plaza, two channels running out to four tilled
* plots, date palms and an empty dovecote. Five people live here.
*
* A town, not a hunting ground (R4): no creature table, no level band, no
* factors, and its layout lays nothing that spawns or holds loot. It never has
* a road home (R5); its one way in and out is the north gate, paired with the
* Sands' cleft (§B R6), so its reachability origin is that gate's arrival.
**/
func AinVeshan() FieldPlace {
	return FieldPlace{
		ID:     FieldAinVeshan,
		Width:  constants.AinVeshanMapWidth,
		Height: constants.AinVeshanMapHeight,
		Layout: ainVeshanLayout{},
		Gates: []FieldGate{
			// paired with the Sands' cleft gate (§B R6)
			{At: ainVeshanNorthGate, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldAshmarSands), Arrival: ainVeshanNorthArrival},
		},
		Origin: ainVeshanNorthArrival,
	}
}

// The north gate, on the north edge, and where a body coming in through it is
// set down, outside its range, looking straight down the open ground to the
// fountain (§B R6, §C R9).
var (
	ainVeshanNorthGate    = FieldPoint{X: 1600, Y: 60}
	ainVeshanNorthArrival = FieldPoint{X: 1600, Y: 240}
)

const (
	// AinVeshanWallBudget is the most walls the built town stands, hut walls
	// counted (§C R16).
	AinVeshanWallBudget = 120
	// AinVeshanDressingBudget is the most dressing entries its layout lays
	// (§C R14).
	AinVeshanDressingBudget = 120
)

// veshanPlaza is the paved plaza at the map's middle, centre (1600, 1200)
// (§C R9).
var veshanPlaza = FieldGroundPatch{X: 1240, Y: 900, W: 720, H: 600, Look: FieldGroundPaving}

// veshanFountainRing is how far round the fountain the plaza stays open
// ground, so it is walked all round (§C R16).
const veshanFountainRing = 60

// veshanHutSide is a hut's side: deep enough that a resident at its middle
// stands out of talk range of every wall (§C R13; FS-6J5F3 §E R32).
const veshanHutSide = 240

// veshanHut is a hut of the town building type on its site, its door in face.
func veshanHut(name string, x, y float64, face hubDoorFace) townBuilding {
	return townBuilding{Name: name, X: x, Y: y, W: veshanHutSide, H: veshanHutSide, DoorFace: face}
}

// veshanTown is the town's own placements, in map points (§C R9–R14, §D R17,
// §E R20): the plaza with its fountain, shrine and shaft, the dovecote, the
// palms the stamps do not lay, the seven huts round the plaza, its five
// residents, its six lore objects and the scrub at its rim.
var veshanTown = FieldStamp{Name: "Ain Veshan", Piece: FieldLayout{
	Ground: []FieldGroundPatch{veshanPlaza},
	Obstacles: []FieldObstacle{
		{X: 1500, Y: 1100, W: 200, H: 200, Dressing: components.WallDressingFountain},
		// on the plaza's north side, facing the fountain
		{X: 1540, Y: 910, W: 120, H: 70, Dressing: components.WallDressingShrine},
		// on the plaza's south-west, a stride from the fountain
		{X: 1300, Y: 1360, W: 80, H: 80, Dressing: components.WallDressingShaft},
		// between the east plots
		{X: 2640, Y: 1150, W: 60, H: 60, Dressing: components.WallDressingDovecote},
		// a palm at each plaza corner
		veshanPalm(1250, 910), veshanPalm(1910, 910), veshanPalm(1250, 1450), veshanPalm(1910, 1450),
		// round the west plots, and the east's
		veshanPalm(440, 620), veshanPalm(300, 1180), veshanPalm(440, 1740),
		veshanPalm(2720, 620), veshanPalm(2860, 1180), veshanPalm(2720, 1740),
	},
	Buildings: []townBuilding{
		veshanHut("Old Yessa's hut", 880, 760, hubDoorEast),
		veshanHut("Master Ferrand's hut", 2080, 760, hubDoorWest),
		veshanHut("the lower west hut", 880, 1340, hubDoorEast),
		veshanHut("the lower east hut", 2080, 1340, hubDoorWest),
		veshanHut("the south-west hut", 1180, 1640, hubDoorNorth),
		veshanHut("the south-east hut", 1780, 1640, hubDoorNorth),
		veshanHut("the north hut", 1960, 360, hubDoorSouth),
	},
	// ids frozen map data (FS-VHYYH §A R7); talk-only
	Residents: []FixedResident{
		{ID: "tamsa", Name: "Tamsa", Appearance: "spring_keeper", X: 1740, Y: 1200},
		{ID: "kemmat", Name: "Kemmat", Appearance: "ochre_robe", X: 1430, Y: 1400},
		{ID: "ferrand", Name: "Master Ferrand", Appearance: "slate_trousers", X: 2210, Y: 880},
		{ID: "yessa", Name: "Old Yessa", Appearance: "indigo_robe", X: 990, Y: 880},
		{ID: "nim", Name: "Nim", Appearance: "sand_robe", X: 2600, Y: 1270},
	},
	LoreObjects: []FieldLoreObject{
		{Key: "veshan_fountain_inscription", At: FieldPoint{X: 1600, Y: 1330}},
		{Key: "veshan_shrine", At: FieldPoint{X: 1600, Y: 1020}},
		{Key: "veshan_dry_shaft", At: FieldPoint{X: 1340, Y: 1470}},
		// between Old Yessa and her door
		{Key: "veshan_births_ledger", At: FieldPoint{X: 1055, Y: 880}},
		// between Master Ferrand and his door
		{Key: "veshan_chart", At: FieldPoint{X: 2145, Y: 880}},
		{Key: "veshan_dovecote", At: FieldPoint{X: 2670, Y: 1250}},
	},
	Dressing: veshanRimScrub(),
}}

// veshanPalm is a date palm, the Sands' `palm` keep-out, its top-left at (x, y).
func veshanPalm(x, y float64) FieldObstacle {
	return FieldObstacle{X: x, Y: y, W: oasisPalmSize, H: oasisPalmSize, Dressing: components.WallDressingPalm}
}

// veshanRimScrub is the scrub at the town's rim, under the cliffs: along the
// north edge either side of the way in, the south edge, and the west and east.
func veshanRimScrub() []FieldDressing {
	var scrub []FieldDressing
	for _, x := range []float64{300, 700, 1100, 2100, 2500, 2900} {
		scrub = append(scrub, FieldDressing{At: FieldPoint{X: x, Y: 140}, Look: FieldDressingScrub})
	}
	for _, x := range []float64{300, 800, 1300, 1900, 2400, 2900} {
		scrub = append(scrub, FieldDressing{At: FieldPoint{X: x, Y: 2260}, Look: FieldDressingScrub})
	}
	for _, y := range []float64{500, 1000, 1500, 1950} {
		scrub = append(scrub,
			FieldDressing{At: FieldPoint{X: 120, Y: y}, Look: FieldDressingScrub},
			FieldDressing{At: FieldPoint{X: 3080, Y: y}, Look: FieldDressingScrub},
		)
	}
	return scrub
}

// veshanChannelWidth is a channel's width across (§C R10).
const veshanChannelWidth = 40

/**
* veshanChannelRun is one of the two channels, laid with its origin on the
* plaza's edge where the water, carried under the paving from the basin,
* comes out (§C R10): dir -1 runs west from the west edge, 1 east from the
* east edge. A 160 px reach, a 120 px crossing gap so the ground between the
* huts stays one walk, a 200 px reach out to its side's plots, and there a
* branch north and south along their near edge; reeds along its banks and
* three palms on them. Every distance is along the run, outward.
**/
func veshanChannelRun(dir float64) FieldStamp {
	// out is a rect from from to to px out along the run, y and h across it
	out := func(from, to, y, h float64) (float64, float64, float64, float64) {
		if dir < 0 {
			return -to, y, to - from, h
		}
		return from, y, to - from, h
	}
	water := func(from, to, y, h float64) FieldObstacle {
		x, y, w, h := out(from, to, y, h)
		return FieldObstacle{X: x, Y: y, W: w, H: h, Dressing: components.WallDressingWater}
	}
	palm := func(from, y float64) FieldObstacle {
		x, y, _, _ := out(from, from+oasisPalmSize, y, oasisPalmSize)
		return veshanPalm(x, y)
	}
	reeds := func(along, y float64) FieldDressing {
		return FieldDressing{At: FieldPoint{X: dir * along, Y: y}, Look: FieldDressingReeds}
	}

	half := veshanChannelWidth / 2.0
	return FieldStamp{Name: "channel run", Piece: FieldLayout{
		Obstacles: []FieldObstacle{
			water(0, 160, -half, veshanChannelWidth),
			// the crossing gap: 160 to 280
			water(280, 480, -half, veshanChannelWidth),
			// the branches along the plots' near edge, north and south
			water(440, 480, -460, 460-half),
			water(440, 480, half, 460),
			palm(40, half+20),
			palm(320, -half-60),
			palm(320, half+20),
		},
		Dressing: []FieldDressing{
			reeds(30, -34), reeds(120, 34), reeds(300, -34), reeds(400, 34),
			reeds(420, -300), reeds(420, 300),
			reeds(500, -400), reeds(500, -200), reeds(500, 200), reeds(500, 400),
		},
	}}
}

// stampVeshanPlot is an irrigated plot from its top-left corner: a `tilled`
// ground patch, 520 × 360, and three rows of crops over it (§C R12, R14).
var stampVeshanPlot = func() FieldStamp {
	piece := FieldLayout{Ground: []FieldGroundPatch{{W: 520, H: 360, Look: FieldGroundTilled}}}
	for _, y := range []float64{60, 180, 300} {
		for _, x := range []float64{65, 195, 325, 455} {
			piece.Dressing = append(piece.Dressing, FieldDressing{At: FieldPoint{X: x, Y: y}, Look: FieldDressingCrops})
		}
	}
	return FieldStamp{Name: "irrigated plot", Piece: piece}
}()

// ainVeshanStamps is the town as placed stamps: its own placements, the two
// channel runs out of the plaza's west and east edges, and the four plots, two
// west of the huts and two east (§C R10, R12).
func ainVeshanStamps() []PlacedStamp {
	plazaMidY := veshanPlaza.Y + veshanPlaza.H/2
	return []PlacedStamp{
		{Stamp: veshanTown},
		{Stamp: veshanChannelRun(-1), At: FieldPoint{X: veshanPlaza.X, Y: plazaMidY}},
		{Stamp: veshanChannelRun(1), At: FieldPoint{X: veshanPlaza.X + veshanPlaza.W, Y: plazaMidY}},
		{Stamp: stampVeshanPlot, At: FieldPoint{X: 200, Y: 700}},
		{Stamp: stampVeshanPlot, At: FieldPoint{X: 200, Y: 1340}},
		{Stamp: stampVeshanPlot, At: FieldPoint{X: 2480, Y: 700}},
		{Stamp: stampVeshanPlot, At: FieldPoint{X: 2480, Y: 1340}},
	}
}

// ainVeshanLayout hands back the fixed map, laid fresh from its stamps on
// every call, so no channel shares the map data with another or with a
// caller. It never fails and never reads a seed (§A R3).
type ainVeshanLayout struct{}

func (ainVeshanLayout) Layout() (FieldLayout, error) {
	return LayStamps(ainVeshanStamps()), nil
}
