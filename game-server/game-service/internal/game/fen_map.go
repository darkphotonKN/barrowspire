package game

import (
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* ForlornFen is the haunted swamp west of the hub, entered from the hub's west
* gate: boardwalks and mud banks winding between black bog water, past the
* Sunken Graves, the Peat Cuts, the drowned village of Hollowmere and its
* drowned chapel. Hand-laid from placed stamps (ADR-0117), the same map on
* every pod and every call. FS-T1V3G §A R1–R3, R9, R10, §B R13, R17.
*
* The entrance is at the middle of the east edge, the road back to the hub; a
* player arrives on the Landing's mud bank just inside it, beyond its range.
* Its standard points roll the ghost and the drowned zombie; its elite points,
* one in each lurker pool, the mire lurker alone, always elite (§B R11–R13).
**/
func ForlornFen() FieldPlace {
	return FieldPlace{
		ID:     FieldForlornFen,
		Width:  constants.FenMapWidth,
		Height: constants.FenMapHeight,
		Layout: fenLayout{},
		Gates: []FieldGate{
			{At: fenEntrance, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: fenArrival},
		},
		HubGate: components.GateDestinationFen,

		// ghosts the most, drowned zombies the rest; a mire lurker in every
		// pool (R11, R12)
		Creatures: []FieldCreature{
			{Archetype: components.MonsterArchetypeGhost, Weight: FenGhostShare},
			{Archetype: components.MonsterArchetypeDrownedZombie, Weight: 1 - FenGhostShare},
		},
		EliteCreatures: []FieldCreature{{Archetype: components.MonsterArchetypeMireLurker}},

		MinLevel:   FenMinLevel,
		MaxLevel:   FenMaxLevel,
		StatFactor: FieldStatFactor,
		DropFactor: FenDropFactor,

		// standard points roll elite at the Spire's floor-1 chance, elite
		// points always are; both named from the barrow prefixes (R13)
		RespawnDelay:   FenRespawnDelay,
		ElitePrefixes:  ElitePrefixes,
		StandardElites: FieldEliteRolled,

		// its chests fill again 5 minutes after first opened (R10)
		ChestRestockDelay: FenChestRestockDelay,
	}
}

// The way in, at the middle of the east edge facing the hub's west gate, and
// the arrival point 140 px inward on the Landing, beyond the gate's range (R3).
var (
	fenEntrance = FieldPoint{X: constants.FenMapWidth - 40, Y: constants.FenMapHeight / 2}
	fenArrival  = FieldPoint{X: constants.FenMapWidth - 180, Y: constants.FenMapHeight / 2}
)

/**
* Mother Silt's stilt hut stands on the hut island south of Hollowmere, in its
* north-west corner, its west and north walls at the water's edge, its door
* gap in the east face (a door faces the camera: south or east) opening onto
* the ground just below the mouth of the spur that reaches the island. Mother
* Silt stands at its middle. FS-T1V3G §C R26, §D R33.
**/
var (
	fenHutSite      = FieldPoint{X: 1280, Y: 2280}
	fenHutDoor      = FieldPoint{X: 1460, Y: 2280}
	fenHutSpurMouth = FieldPoint{X: 1500, Y: 2150}
)

// fenHutSide is Mother Silt's hut's side, as Old Mosswick's: deep enough that
// she stands out of talk range of every wall (FS-6J5F3 §D R26).
const fenHutSide = 240

// fenHut is Mother Silt's stilt hut, a town building centred on her site, its
// door in the east face (FS-6J5F3 §C R19). The server lays only its walls: the
// client raises it on its plank platform and posts at the faces it finds the
// water keep-outs against, west and north (hutKit.ts planHutStilts), and
// furnishes it with its hearth and kit.
var fenHut = townBuilding{
	Name: "Mother Silt's hut",
	X:    fenHutSite.X - fenHutSide/2, Y: fenHutSite.Y - fenHutSide/2,
	W: fenHutSide, H: fenHutSide,
	DoorFace: hubDoorEast,
}

// The Fen's one field resident: Mother Silt the bog-witch, Hollowmere's
// midwife, at the middle of her hut, out of talk range of its walls; her look
// and lines are the client's, keyed by her name. FS-T1V3G §D R33.
var fenResidents = []FixedResident{
	{ID: "mother_silt", Name: "Mother Silt", Appearance: "bog_witch", X: fenHutSite.X, Y: fenHutSite.Y},
}

/**
* fenLoreObjects are the Fen's eleven lore objects, telling how the fen took
* Hollowmere: the Landing's waymark and ferry post, three graves in the Sunken
* Graves, four in the Peat Cuts, the lectern and the fallen bell on the chapel
* island. Each on open ground clear of spawns; their looks and lines are the
* client's (`fieldLore.ts`), keyed by them. FS-T1V3G §D R32 (FS-6J5F3 §A).
**/
var fenLoreObjects = []FieldLoreObject{
	{Key: "fen_waymark", At: FieldPoint{X: 3720, Y: 1460}},
	{Key: "fen_ferry_post", At: FieldPoint{X: 3720, Y: 1760}},
	{Key: "fen_grave_cutter", At: FieldPoint{X: 2620, Y: 560}},
	{Key: "fen_grave_small", At: FieldPoint{X: 2600, Y: 760}},
	{Key: "fen_grave_empty", At: FieldPoint{X: 2100, Y: 880}},
	{Key: "fen_cutters_tally", At: FieldPoint{X: 2200, Y: 2310}},
	{Key: "fen_last_cut", At: FieldPoint{X: 2850, Y: 2865}},
	{Key: "fen_kings_barrow", At: FieldPoint{X: 3250, Y: 2880}},
	{Key: "fen_drowned_saint", At: FieldPoint{X: 3400, Y: 2320}},
	{Key: "fen_chapel_lectern", At: FieldPoint{X: 450, Y: 1450}},
	{Key: "fen_chapel_bell", At: FieldPoint{X: 620, Y: 1300}},
}

/**
* What the client draws on the Fen's ground that no wall or entity carries:
* the walkable boardwalk strips, the wisp lights, the grave markers and the
* drowned houses' roofs (R6). Laid by the Fen's stamps beside their keep-outs,
* written to the client's fenDressing.golden.json by a Go test, never sent on
* the wire and never colliding.
**/
type fenDressing struct {
	Boardwalks []fenBoardwalk
	Wisps      []FieldPoint
	Graves     []FieldPoint
	Houses     []FieldPoint
}

// fenBoardwalk is one boardwalk strip: its rect, and the axis its planks run
// along ("x" west to east, "y" north to south).
type fenBoardwalk struct {
	X, Y, W, H float64
	Axis       string
}

// fenStamp is a Fen stamp: a shared-type stamp and the ground dressing it lays,
// both relative to its origin.
type fenStamp struct {
	FieldStamp
	Dressing fenDressing
}

// placedFenStamp is a Fen stamp laid with its origin at At.
type placedFenStamp struct {
	Stamp fenStamp
	At    FieldPoint
}

// layFenStamps composes the placed Fen stamps: their keep-outs and points
// through LayStamps, their dressing offset alike. Fresh on every call.
func layFenStamps(placed []placedFenStamp) (FieldLayout, fenDressing) {
	stamps := make([]PlacedStamp, len(placed))
	var dressing fenDressing
	for i, p := range placed {
		stamps[i] = PlacedStamp{Stamp: p.Stamp.FieldStamp, At: p.At}
		dx, dy, d := p.At.X, p.At.Y, p.Stamp.Dressing
		for _, b := range d.Boardwalks {
			b.X, b.Y = b.X+dx, b.Y+dy
			dressing.Boardwalks = append(dressing.Boardwalks, b)
		}
		dressing.Wisps = append(dressing.Wisps, offsetPoints(d.Wisps, dx, dy)...)
		dressing.Graves = append(dressing.Graves, offsetPoints(d.Graves, dx, dy)...)
		dressing.Houses = append(dressing.Houses, offsetPoints(d.Houses, dx, dy)...)
	}
	return LayStamps(stamps), dressing
}

// The Fen's stamps. Bog water keep-outs carry the `water` dressing, the
// chapel's broken walls `ruin`, a dead stand none (R4).

// fenBoardwalkWidth is a boardwalk crossing's lane, and fenCrossingPool the
// depth of the bog pool either side of it.
const (
	fenBoardwalkWidth = 120.0
	fenCrossingPool   = 120.0
)

// fenBogPool is black bog water, w x h.
func fenBogPool(w, h float64) fenStamp {
	return fenStamp{FieldStamp: FieldStamp{Name: "bog pool", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: w, H: h, Dressing: components.WallDressingWater}},
	}}}
}

/**
* fenCrossing is a boardwalk crossing: a lane of open ground length px long
* between two bog pools, its boardwalk strip laid along the lane. Across
* (axis x) its pools lie north and south of the lane; otherwise west and east.
* Its origin is the first pool's top-left corner.
**/
func fenCrossing(length float64, across bool) fenStamp {
	lane, far := fenCrossingPool, fenCrossingPool+fenBoardwalkWidth
	water := components.WallDressingWater
	if across {
		return fenStamp{
			FieldStamp: FieldStamp{Name: "boardwalk crossing", Piece: FieldLayout{Obstacles: []FieldObstacle{
				{W: length, H: fenCrossingPool, Dressing: water},
				{Y: far, W: length, H: fenCrossingPool, Dressing: water},
			}}},
			Dressing: fenDressing{Boardwalks: []fenBoardwalk{{Y: lane, W: length, H: fenBoardwalkWidth, Axis: "x"}}},
		}
	}
	return fenStamp{
		FieldStamp: FieldStamp{Name: "boardwalk crossing", Piece: FieldLayout{Obstacles: []FieldObstacle{
			{W: fenCrossingPool, H: length, Dressing: water},
			{X: far, W: fenCrossingPool, H: length, Dressing: water},
		}}},
		Dressing: fenDressing{Boardwalks: []fenBoardwalk{{X: lane, W: fenBoardwalkWidth, H: length, Axis: "y"}}},
	}
}

// fenDeadStand is a stand of dead trees on a bank, w x h, its keep-out
// unkinded (R22).
func fenDeadStand(w, h float64) fenStamp {
	return fenStamp{FieldStamp: FieldStamp{Name: "dead stand", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: w, H: h}},
	}}}
}

// fenGraveRow is a row of n grave markers on a mud hummock, 70 px apart, west
// to east from its origin: dressing only.
func fenGraveRow(n int) fenStamp {
	graves := make([]FieldPoint, n)
	for i := range graves {
		graves[i] = FieldPoint{X: float64(i) * 70}
	}
	return fenStamp{FieldStamp: FieldStamp{Name: "grave row"}, Dressing: fenDressing{Graves: graves}}
}

// fenDrownedHouse is one of Hollowmere's houses, sunk in a pool of bog water
// w x h, its roof ridge showing at the pool's middle.
func fenDrownedHouse(w, h float64) fenStamp {
	return fenStamp{
		FieldStamp: FieldStamp{Name: "drowned house", Piece: FieldLayout{
			Obstacles: []FieldObstacle{{W: w, H: h, Dressing: components.WallDressingWater}},
		}},
		Dressing: fenDressing{Houses: []FieldPoint{{X: w / 2, Y: h / 2}}},
	}
}

// fenPeatCut is one of Hollowmere's straight peat trenches, length px of black
// water 50 px across, west to east.
func fenPeatCut(length float64) fenStamp {
	return fenStamp{FieldStamp: FieldStamp{Name: "peat cut", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: length, H: 50, Dressing: components.WallDressingWater}},
	}}}
}

// fenLurkerPool is a deep pool of bog water w x h with an elite spawn point on
// its bank at (eliteX, eliteY), where a mire lurker waits (R9).
func fenLurkerPool(w, h, eliteX, eliteY float64) fenStamp {
	return fenStamp{FieldStamp: FieldStamp{Name: "lurker pool", Piece: FieldLayout{
		Obstacles:        []FieldObstacle{{W: w, H: h, Dressing: components.WallDressingWater}},
		EliteSpawnPoints: []FieldPoint{{X: eliteX, Y: eliteY}},
	}}}
}

/**
* fenChapelRuin is the Drowned Chapel's broken walls, 300 x 260 from its
* origin, open at a gap in each face but the west, and the chest at its heart
* that pays for walking furthest (R5, R9).
**/
var fenChapelRuin = fenStamp{FieldStamp: FieldStamp{Name: "chapel ruin", Piece: FieldLayout{
	Obstacles: []FieldObstacle{
		{W: 120, H: 30, Dressing: components.WallDressingRuin},
		{X: 200, W: 100, H: 30, Dressing: components.WallDressingRuin},
		{W: 30, H: 260, Dressing: components.WallDressingRuin},
		{Y: 230, W: 110, H: 30, Dressing: components.WallDressingRuin},
		{X: 190, Y: 230, W: 110, H: 30, Dressing: components.WallDressingRuin},
		{X: 270, W: 30, H: 90, Dressing: components.WallDressingRuin},
		{X: 270, Y: 170, W: 30, H: 90, Dressing: components.WallDressingRuin},
	},
	Chests: []FieldPoint{{X: 150, Y: 130}},
}}}

// fenWispHollowRadius is how far round a wisp hollow's chest its wisps hang.
const fenWispHollowRadius = 170.0

// fenWispHollow is a dead-end mud bank's heart: a chest at its origin, ringed
// by six wisp lights (R5, R9).
var fenWispHollow = func() fenStamp {
	wisps := make([]FieldPoint, 6)
	for i := range wisps {
		angle := float64(i) * math.Pi / 3
		wisps[i] = FieldPoint{X: math.Round(fenWispHollowRadius * math.Cos(angle)), Y: math.Round(fenWispHollowRadius * math.Sin(angle))}
	}
	return fenStamp{
		FieldStamp: FieldStamp{Name: "wisp hollow", Piece: FieldLayout{Chests: []FieldPoint{{}}}},
		Dressing:   fenDressing{Wisps: wisps},
	}
}()

// fenCuttersBox is the peat-cutters' strongbox, left on the Peat Cuts' west
// bank: a chest at its origin (R9).
var fenCuttersBox = fenStamp{FieldStamp: FieldStamp{Name: "cutters' box", Piece: FieldLayout{Chests: []FieldPoint{{}}}}}

// fenWisp is one wisp light drifting over the water: dressing only.
var fenWisp = fenStamp{FieldStamp: FieldStamp{Name: "wisp"}, Dressing: fenDressing{Wisps: []FieldPoint{{}}}}

/**
* fenStamps is the Fen laid from stamps (R2, R5). The open ground is its banks
* and its boardwalk lanes: the Landing by the entrance; the Long Boardwalk
* west across two crossings, through the junction its north and south arms
* branch from, to Hollowmere and on over a third crossing to the chapel
* island; the north arm up to the Sunken Graves, the south arm down to the
* Peat Cuts; a spur north from the Landing to the north-east wisp hollow, one
* south from Hollowmere to Mother Silt's island, one south from the chapel
* island to the south-west wisp hollow. Everything else is black water.
**/
var fenStamps = []placedFenStamp{
	// the black water round every bank and lane
	{Stamp: fenBogPool(4000, 300), At: FieldPoint{X: 0, Y: 0}},
	{Stamp: fenBogPool(3300, 50), At: FieldPoint{X: 0, Y: 300}},
	{Stamp: fenBogPool(100, 500), At: FieldPoint{X: 3900, Y: 300}},
	{Stamp: fenBogPool(1900, 650), At: FieldPoint{X: 0, Y: 350}},
	{Stamp: fenBogPool(200, 450), At: FieldPoint{X: 3100, Y: 350}},
	{Stamp: fenBogPool(320, 200), At: FieldPoint{X: 3100, Y: 800}},
	{Stamp: fenBogPool(220, 500), At: FieldPoint{X: 3780, Y: 800}},
	{Stamp: fenBogPool(2520, 250), At: FieldPoint{X: 0, Y: 1000}},
	{Stamp: fenBogPool(540, 300), At: FieldPoint{X: 2880, Y: 1000}},
	{Stamp: fenBogPool(150, 700), At: FieldPoint{X: 0, Y: 1250}},
	{Stamp: fenBogPool(300, 170), At: FieldPoint{X: 700, Y: 1250}},
	{Stamp: fenBogPool(620, 170), At: FieldPoint{X: 1900, Y: 1250}},
	{Stamp: fenBogPool(420, 120), At: FieldPoint{X: 2880, Y: 1300}},
	{Stamp: fenBogPool(300, 170), At: FieldPoint{X: 700, Y: 1780}},
	{Stamp: fenBogPool(620, 170), At: FieldPoint{X: 1900, Y: 1780}},
	{Stamp: fenBogPool(420, 120), At: FieldPoint{X: 2880, Y: 1780}},
	{Stamp: fenBogPool(1120, 350), At: FieldPoint{X: 2880, Y: 1900}},
	{Stamp: fenBogPool(320, 500), At: FieldPoint{X: 0, Y: 1950}},
	{Stamp: fenBogPool(640, 200), At: FieldPoint{X: 680, Y: 1950}},
	{Stamp: fenBogPool(840, 200), At: FieldPoint{X: 1680, Y: 1950}},
	{Stamp: fenBogPool(470, 300), At: FieldPoint{X: 680, Y: 2150}},
	{Stamp: fenBogPool(670, 100), At: FieldPoint{X: 1850, Y: 2150}},
	{Stamp: fenBogPool(250, 350), At: FieldPoint{X: 1850, Y: 2250}},
	{Stamp: fenBogPool(500, 700), At: FieldPoint{X: 3500, Y: 2250}},
	{Stamp: fenBogPool(250, 500), At: FieldPoint{X: 0, Y: 2450}},
	{Stamp: fenBogPool(300, 150), At: FieldPoint{X: 850, Y: 2450}},
	{Stamp: fenBogPool(1250, 350), At: FieldPoint{X: 850, Y: 2600}},
	{Stamp: fenBogPool(4000, 250), At: FieldPoint{X: 0, Y: 2950}},

	// the Landing (3300-4000 x 1300-1900): dead stands at its back corners
	{Stamp: fenDeadStand(90, 80), At: FieldPoint{X: 3360, Y: 1360}},
	{Stamp: fenDeadStand(90, 80), At: FieldPoint{X: 3360, Y: 1760}},

	// the Long Boardwalk: the Landing to the junction (2520-2880 x
	// 1450-1750), on to Hollowmere, and over to the chapel island
	{Stamp: fenCrossing(420, true), At: FieldPoint{X: 2880, Y: 1420}},
	{Stamp: fenCrossing(620, true), At: FieldPoint{X: 1900, Y: 1420}},
	{Stamp: fenCrossing(300, true), At: FieldPoint{X: 700, Y: 1420}},
	{Stamp: fenWisp, At: FieldPoint{X: 3100, Y: 1470}},
	{Stamp: fenWisp, At: FieldPoint{X: 2200, Y: 1720}},
	{Stamp: fenWisp, At: FieldPoint{X: 850, Y: 1480}},

	// the north arm up to the Sunken Graves (1900-3100 x 350-1000): grave
	// rows on its hummocks, a dead stand, the lurker pool at its far end
	{Stamp: fenCrossing(450, false), At: FieldPoint{X: 2520, Y: 1000}},
	{Stamp: fenWisp, At: FieldPoint{X: 2580, Y: 1250}},
	{Stamp: fenGraveRow(5), At: FieldPoint{X: 2480, Y: 640}},
	{Stamp: fenGraveRow(4), At: FieldPoint{X: 2700, Y: 520}},
	{Stamp: fenGraveRow(5), At: FieldPoint{X: 2300, Y: 470}},
	{Stamp: fenGraveRow(4), At: FieldPoint{X: 2760, Y: 760}},
	{Stamp: fenDeadStand(110, 90), At: FieldPoint{X: 2900, Y: 450}},
	{Stamp: fenLurkerPool(230, 300, 340, 160), At: FieldPoint{X: 1990, Y: 480}},

	// the south arm down to the Peat Cuts (2100-3500 x 2250-2950): three
	// cuts and the last one, the lurker pool at its east end, a chest by
	// the west bank
	{Stamp: fenCrossing(500, false), At: FieldPoint{X: 2520, Y: 1750}},
	{Stamp: fenWisp, At: FieldPoint{X: 2820, Y: 2000}},
	{Stamp: fenPeatCut(600), At: FieldPoint{X: 2300, Y: 2370}},
	{Stamp: fenPeatCut(600), At: FieldPoint{X: 2300, Y: 2530}},
	{Stamp: fenPeatCut(600), At: FieldPoint{X: 2300, Y: 2690}},
	{Stamp: fenPeatCut(400), At: FieldPoint{X: 2400, Y: 2840}},
	{Stamp: fenLurkerPool(220, 300, -120, 150), At: FieldPoint{X: 3180, Y: 2420}},
	{Stamp: fenCuttersBox, At: FieldPoint{X: 2200, Y: 2880}},

	// Hollowmere (1000-1900 x 1250-1950): its drowned houses either side of
	// the boardwalk, a dead stand by the spur south to Mother Silt's island
	{Stamp: fenDrownedHouse(180, 130), At: FieldPoint{X: 1080, Y: 1320}},
	{Stamp: fenDrownedHouse(160, 120), At: FieldPoint{X: 1400, Y: 1300}},
	{Stamp: fenDrownedHouse(130, 120), At: FieldPoint{X: 1700, Y: 1330}},
	{Stamp: fenDrownedHouse(170, 120), At: FieldPoint{X: 1100, Y: 1760}},
	{Stamp: fenDrownedHouse(150, 120), At: FieldPoint{X: 1650, Y: 1760}},
	{Stamp: fenDeadStand(100, 90), At: FieldPoint{X: 1380, Y: 1800}},
	{Stamp: fenCrossing(200, false), At: FieldPoint{X: fenHutSpurMouth.X - fenCrossingPool - fenBoardwalkWidth/2, Y: fenHutSpurMouth.Y - 200}},

	// the Drowned Chapel on its island (150-700 x 1250-1950): the ruin, the
	// third lurker pool south of it
	{Stamp: fenChapelRuin, At: FieldPoint{X: 250, Y: 1380}},
	{Stamp: fenLurkerPool(200, 160, 310, 100), At: FieldPoint{X: 230, Y: 1720}},

	// the two wisp hollows, each at the end of its spur: north-east off the
	// Landing, south-west off the chapel island
	{Stamp: fenCrossing(500, false), At: FieldPoint{X: 3420, Y: 800}},
	{Stamp: fenWispHollow, At: FieldPoint{X: 3600, Y: 550}},
	{Stamp: fenCrossing(500, false), At: FieldPoint{X: 320, Y: 1950}},
	{Stamp: fenWispHollow, At: FieldPoint{X: 550, Y: 2700}},
}

// Where the Fen's dead stand, 24 less the three patrols (fenPatrols): along
// the boardwalks and over every bank, none within FenEntranceExclusion of the
// arrival, ResidentSpawnClearance of Mother Silt or 200 px of a lore object,
// each FenSpawnSpacing from every other (R9).
var fenSpawnPoints = []FieldPoint{
	// the Landing and the Long Boardwalk
	{X: 3400, Y: 1600}, {X: 3100, Y: 1600}, {X: 2300, Y: 1600}, {X: 2060, Y: 1600},
	// Hollowmere and the chapel
	{X: 1750, Y: 1580}, {X: 1450, Y: 1520}, {X: 1150, Y: 1600}, {X: 1550, Y: 1880}, {X: 850, Y: 1600},
	{X: 200, Y: 1310},
	// the south-west spur and hollow
	{X: 500, Y: 2200}, {X: 750, Y: 2850},
	// the north arm and the Sunken Graves
	{X: 2450, Y: 420}, {X: 2900, Y: 820}, {X: 3000, Y: 600},
	// the south arm and the Peat Cuts
	{X: 2450, Y: 2300}, {X: 2700, Y: 2470}, {X: 3000, Y: 2330}, {X: 2500, Y: 2780},
	// the north-east spur and hollow
	{X: 3600, Y: 1050}, {X: 3400, Y: 400},
}

/**
* fenPatrols are the dead that drift the boardwalks in the mist, three FS-THHST
* patrols in place of three standard points: one round the Long Boardwalk's
* junction where its arms branch, one up and down the north arm to the Sunken
* Graves' bank, one up and down the south arm. Each walks its loop at THHST's
* pause, rolled from the place's creatures, and on leash walks back to its
* nearest route point. Every route point keeps the spawn points' spacing and
* clearances. FS-T1V3G §E R35.
**/
var fenPatrols = []FieldPatrol{
	{Route: []FieldPoint{{X: 2540, Y: 1600}, {X: 2840, Y: 1560}, {X: 2840, Y: 1700}, {X: 2660, Y: 1700}}},
	{Route: []FieldPoint{{X: 2700, Y: 1320}, {X: 2700, Y: 1120}, {X: 2700, Y: 940}}},
	{Route: []FieldPoint{{X: 2700, Y: 1940}, {X: 2700, Y: 2100}, {X: 2700, Y: 2240}}},
}

// fenLayout hands back the fixed map: its placed stamps, then its own spawn
// points, patrols, lore objects, resident and hut. Copies, so no channel shares the map data with another or with a
// caller. It never fails and never reads a seed (R2).
type fenLayout struct{}

func (fenLayout) Layout() (FieldLayout, error) {
	layout, _ := layFenStamps(fenStamps)
	layout.SpawnPoints = append(layout.SpawnPoints, fenSpawnPoints...)
	for _, patrol := range fenPatrols {
		patrol.Route = slices.Clone(patrol.Route)
		layout.Patrols = append(layout.Patrols, patrol)
	}
	layout.LoreObjects = append(layout.LoreObjects, fenLoreObjects...)
	layout.Residents = append(layout.Residents, fenResidents...)
	layout.Buildings = append(layout.Buildings, fenHut)
	return layout, nil
}

// fenGroundDressing is what the Fen's stamps lay on its ground for the client
// to draw (R6): the golden's source.
func fenGroundDressing() fenDressing {
	_, dressing := layFenStamps(fenStamps)
	return dressing
}
