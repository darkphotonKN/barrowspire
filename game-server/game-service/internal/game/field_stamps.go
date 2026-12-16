package game

import (
	"fmt"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* A field zone is hand-laid from stamps (ADR-0117; FS-X2F2H §Change: A
* sprawling Meadows R65). A stamp is a named, reusable layout piece, its
* entries (keep-outs and, where it has them, spawn points, camps, patrols,
* bosses, dormant slots, chests, lore objects, residents, huts, roads, ground
* patches, dressing)
* given relative to its own origin; placing it at a point offsets every entry by
* that point. A zone owns only its own placements, in its map file; the stamps
* here are shared by every zone that lays from them.
*
* A stamp is data, never a generator: the same placements lay the same map
* on every pod and every call (D19).
**/

// FieldStamp is one reusable layout piece: Piece is its entries, relative to
// its origin. Name is for the reader and a failing test, never the wire.
type FieldStamp struct {
	Name  string
	Piece FieldLayout
}

// PlacedStamp is a stamp laid with its origin at At.
type PlacedStamp struct {
	Stamp FieldStamp
	At    FieldPoint
}

// LayStamps composes the placed stamps into one layout, in order, each entry
// offset by its stamp's origin. What it hands back is fresh, down to a camp's
// spots and their elite rules, a patrol's route, a dormant slot's creatures, a
// chamber's centre, a road's points, its ground patches and its dressing: no
// caller shares the stamps' data.
func LayStamps(placed []PlacedStamp) FieldLayout {
	var layout FieldLayout
	for _, p := range placed {
		piece, dx, dy := p.Stamp.Piece, p.At.X, p.At.Y
		for _, o := range piece.Obstacles {
			o.X, o.Y = o.X+dx, o.Y+dy
			layout.Obstacles = append(layout.Obstacles, o)
		}
		layout.SpawnPoints = append(layout.SpawnPoints, offsetPoints(piece.SpawnPoints, dx, dy)...)
		layout.EliteSpawnPoints = append(layout.EliteSpawnPoints, offsetPoints(piece.EliteSpawnPoints, dx, dy)...)
		layout.Chests = append(layout.Chests, offsetPoints(piece.Chests, dx, dy)...)
		for _, c := range piece.PersonalContainers {
			c.At = c.At.offset(dx, dy)
			layout.PersonalContainers = append(layout.PersonalContainers, c)
		}
		for _, slot := range piece.Dormant {
			slot.At = slot.At.offset(dx, dy)
			slot.Creatures = slices.Clone(slot.Creatures)
			layout.Dormant = append(layout.Dormant, slot)
		}
		for _, resident := range piece.Residents {
			resident.X, resident.Y = resident.X+dx, resident.Y+dy
			layout.Residents = append(layout.Residents, resident)
		}
		for _, camp := range piece.Camps {
			camp.Centre = camp.Centre.offset(dx, dy)
			spots := make([]FieldCampSpot, len(camp.Spots))
			for i, spot := range camp.Spots {
				spot.At = spot.At.offset(dx, dy)
				if spot.Elite != nil {
					spot.Elite = eliteRule(*spot.Elite)
				}
				spots[i] = spot
			}
			camp.Spots = spots
			camp.Creatures = slices.Clone(camp.Creatures)
			layout.Camps = append(layout.Camps, camp)
		}
		for _, patrol := range piece.Patrols {
			patrol.Route = offsetPoints(patrol.Route, dx, dy)
			patrol.Creatures = slices.Clone(patrol.Creatures)
			layout.Patrols = append(layout.Patrols, patrol)
		}
		for _, boss := range piece.Bosses {
			boss.At = boss.At.offset(dx, dy)
			// a chamber with no centre is centred on the boss point, wherever it is laid
			if centre := boss.Chamber.Centre; centre != nil {
				laid := centre.offset(dx, dy)
				boss.Chamber.Centre = &laid
			}
			layout.Bosses = append(layout.Bosses, boss)
		}
		for _, lore := range piece.LoreObjects {
			lore.At = lore.At.offset(dx, dy)
			layout.LoreObjects = append(layout.LoreObjects, lore)
		}
		for _, building := range piece.Buildings {
			layout.Buildings = append(layout.Buildings, building.offset(dx, dy))
		}
		for _, road := range piece.Roads {
			road.Points = offsetPoints(road.Points, dx, dy)
			layout.Roads = append(layout.Roads, road)
		}
		for _, g := range piece.Ground {
			g.X, g.Y = g.X+dx, g.Y+dy
			layout.Ground = append(layout.Ground, g)
		}
		for _, d := range piece.Dressing {
			d.At = d.At.offset(dx, dy)
			layout.Dressing = append(layout.Dressing, d)
		}
	}
	return layout
}

/**
* FieldDressing is one piece of a field's ground dressing (FS-RSRDG §A R9): a
* look at a point, which nothing walks round and the server never reads. It is
* never an entity and never on the wire; the client draws it from the zone's
* golden file.
**/
type FieldDressing struct {
	At   FieldPoint
	Look FieldDressingLook
}

// FieldDressingLook names what a dressing entry is drawn as.
type FieldDressingLook string

// The Ashmar Sands' dressing looks (FS-RSRDG §A R9).
const (
	// FieldDressingDune is a low dune, walked over.
	FieldDressingDune FieldDressingLook = "dune"
	// FieldDressingDuneRipple is wind ripples in the sand.
	FieldDressingDuneRipple FieldDressingLook = "dune_ripple"
	// FieldDressingBones is bleached bones half in the sand.
	FieldDressingBones FieldDressingLook = "bones"
	// FieldDressingScrub is dry desert scrub.
	FieldDressingScrub FieldDressingLook = "scrub"
	// FieldDressingReeds is reeds at the water's edge.
	FieldDressingReeds FieldDressingLook = "reeds"
)

// Ain Veshan's own dressing look (FS-R1SG7 §C R14); its reeds and scrub are
// the Sands'.
const (
	// FieldDressingCrops is a row of green crops on a tilled plot.
	FieldDressingCrops FieldDressingLook = "crops"
)

// The tombs' dressing looks (FS-RSRDG §B R11, R17).
const (
	// FieldDressingGold is a heap of grave gold.
	FieldDressingGold FieldDressingLook = "gold"
	// FieldDressingUrn is a burial urn.
	FieldDressingUrn FieldDressingLook = "urn"
	// FieldDressingGlyphPanel is a carved glyph panel on a wall.
	FieldDressingGlyphPanel FieldDressingLook = "glyph_panel"
	// FieldDressingSarcophagusOpen is an open, empty sarcophagus lid on the
	// floor, walked round by nothing.
	FieldDressingSarcophagusOpen FieldDressingLook = "sarcophagus_open"
)

// offset is the building moved by (dx, dy), its partition and furnishings with
// it, fresh: it shares neither with the building it was moved from.
func (b townBuilding) offset(dx, dy float64) townBuilding {
	b.X, b.Y = b.X+dx, b.Y+dy
	if b.Partition != nil {
		partition := *b.Partition
		partition.X += dx
		b.Partition = &partition
	}
	furnishings := make([]hubFurnishing, len(b.Furnishings))
	for i, f := range b.Furnishings {
		f.X, f.Y = f.X+dx, f.Y+dy
		furnishings[i] = f
	}
	if len(furnishings) == 0 {
		furnishings = nil
	}
	b.Furnishings = furnishings
	return b
}

// offset is the point moved by (dx, dy).
func (p FieldPoint) offset(dx, dy float64) FieldPoint {
	return FieldPoint{X: p.X + dx, Y: p.Y + dy}
}

// offsetPoints is points moved by (dx, dy), fresh; nil for none.
func offsetPoints(points []FieldPoint, dx, dy float64) []FieldPoint {
	if len(points) == 0 {
		return nil
	}
	out := make([]FieldPoint, len(points))
	for i, p := range points {
		out[i] = p.offset(dx, dy)
	}
	return out
}

// The open-country stamps: the Meadows lays from them first, and the zones
// after it (FS-W7RM2 and on) reuse them. A grove's keep-out is 100 px or more
// on its shorter side and a rock outcrop's less, the client's size rule for
// telling them apart (FS-X2F2H R74).
var (
	// StampGroveWide is a tree cluster, wider than deep.
	StampGroveWide = FieldStamp{Name: "grove, wide", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 180, H: 120}},
	}}
	// StampGroveRound is a tree cluster as deep as it is wide.
	StampGroveRound = FieldStamp{Name: "grove, round", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 140, H: 140}},
	}}
	// StampGroveSmall is a few trees together.
	StampGroveSmall = FieldStamp{Name: "grove, small", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 120, H: 100}},
	}}
	// StampGrovePair is two clusters with a walkable gap between them.
	StampGrovePair = FieldStamp{Name: "grove, pair", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 160, H: 120}, {X: 220, Y: 60, W: 120, H: 100}},
	}}
	// StampRock is one rock outcrop.
	StampRock = FieldStamp{Name: "rock outcrop", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 60, H: 50}},
	}}
	// StampRockPair is two outcrops a body can walk between.
	StampRockPair = FieldStamp{Name: "rock outcrop, pair", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 60, H: 50}, {X: 110, Y: 30, W: 50, H: 40}},
	}}
	// StampPond is a still pond, about 360 x 220 (FS-X2F2H R67).
	StampPond = FieldStamp{Name: "pond", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{W: 360, H: 220, Dressing: components.WallDressingWater}},
	}}
	// StampShrineRuin is a toppled shrine's fallen stones round an open
	// centre at its origin, where the shrine itself lies (FS-X2F2H R80).
	StampShrineRuin = FieldStamp{Name: "shrine ruin", Piece: FieldLayout{
		Obstacles: []FieldObstacle{
			{X: -110, Y: -70, W: 44, H: 30},
			{X: 60, Y: -90, W: 36, H: 28},
			{X: 20, Y: 70, W: 50, H: 32},
		},
	}}
)

// HedgerowGap is the open ground between a hedgerow's runs: wide enough for
// two bodies and more (FS-X2F2H R68: at least 120 px).
const HedgerowGap = 140

// hedgerowThickness is a hedgerow's depth across its line.
const hedgerowThickness = 30

/**
* StampHedgerow is a hedgerow along an old field line from its origin: runs
* of length px each, east along the line if across, else south, broken by a
* HedgerowGap between each run and the next (FS-X2F2H R68). Each run is its
* own `hedge` keep-out, so the client dresses the breaks open.
**/
func StampHedgerow(runs int, length float64, across bool) FieldStamp {
	obstacles := make([]FieldObstacle, 0, runs)
	for i := range runs {
		along := float64(i) * (length + HedgerowGap)
		run := FieldObstacle{X: along, W: length, H: hedgerowThickness, Dressing: components.WallDressingHedge}
		if !across {
			run = FieldObstacle{Y: along, W: hedgerowThickness, H: length, Dressing: components.WallDressingHedge}
		}
		obstacles = append(obstacles, run)
	}
	return FieldStamp{Name: "hedgerow", Piece: FieldLayout{Obstacles: obstacles}}
}

/**
* StampWolfDen is a wolf den (FS-X2F2H §Change: A sprawling Meadows R76): a
* `den` keep-out, its rock overhang, behind its origin, and a camp of pack
* wolves, 2 or 3, round its mouth at the origin, rolled in the band minLevel
* to maxLevel, or the place's where it names none (0, 0). Its group respawn,
* tether and elite rule are the camp's defaults (FS-THHST). The overhang is
* under 100 px deep, so a client that knows no `den` dresses it as a rock
* outcrop. A pack outside 2–3, its shape's spots, is ErrStampOutOfRange, for
* the zone's Layout to hand on, as StampBanditCamp's counts are.
**/
func StampWolfDen(pack, minLevel, maxLevel int) (FieldStamp, error) {
	if pack < 2 || pack > len(wolfDenSpots) {
		return FieldStamp{}, fmt.Errorf("wolf den of %d wolves: %w", pack, ErrStampOutOfRange)
	}
	return FieldStamp{Name: "wolf den", Piece: FieldLayout{
		Obstacles: []FieldObstacle{{X: -80, Y: -120, W: 160, H: 90, Dressing: components.WallDressingDen}},
		Camps: []FieldCamp{{
			Spots:     slices.Clone(wolfDenSpots[:pack]),
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeWolf}},
			MinLevel:  minLevel,
			MaxLevel:  maxLevel,
		}},
	}}, nil
}

// wolfDenSpots are where a den's wolves lie round its mouth, the first two
// either side of it and a third in front: a pack of 2 takes the first two.
var wolfDenSpots = []FieldCampSpot{
	{At: FieldPoint{X: -60, Y: 10}},
	{At: FieldPoint{X: 60, Y: 10}},
	{At: FieldPoint{X: 0, Y: 70}},
}

// StampCopse is a denser tree cluster than a grove (FS-W7RM2 §C R10): four
// grove-sized clumps packed so nothing walks between them, about 330 x 290.
var StampCopse = FieldStamp{Name: "copse", Piece: FieldLayout{
	Obstacles: []FieldObstacle{
		{W: 180, H: 140},
		{X: 150, Y: 40, W: 180, H: 130},
		{X: 20, Y: 120, W: 150, H: 170},
		{X: 150, Y: 150, W: 120, H: 110},
	},
}}

// StreamWidth is a stream's breadth across its run: wider than a body, too
// wide to step over.
const StreamWidth = 100

// streamSegment is the length of one of a stream run's water rects along it.
const streamSegment = 200

// StreamCrossingGap is the open ground left between two stream runs where a
// road crosses: a 160 px road's corridor and more, for a ford or a bridge
// (FS-W7RM2 §C R11, R12).
const StreamCrossingGap = 320

/**
* StampStreamRun is a length of `water` running south from its origin, in
* rects StreamWidth wide and up to streamSegment long, each drift px east of
* the one before (west for a negative drift) so the stream winds (FS-W7RM2 §C
* R10). |drift| stays well under StreamWidth, so each rect shares an edge with
* the last and nothing walks or shoots between them. A stream is runs laid end
* to end (LayStream); the open ground left between one run's foot and the next
* run's head is a crossing (StreamCrossingGap) or a ford.
**/
func StampStreamRun(length, drift float64) FieldStamp {
	var rects []FieldObstacle
	for i, along := 0, 0.0; along < length; i, along = i+1, along+streamSegment {
		rects = append(rects, FieldObstacle{
			X: float64(i) * drift, Y: along,
			W: StreamWidth, H: min(streamSegment, length-along),
			Dressing: components.WallDressingWater,
		})
	}
	return FieldStamp{Name: "stream run", Piece: FieldLayout{Obstacles: rects}}
}

// StreamLeg is one leg of a stream: a stream run Length px long drifting
// Drift px east per rect, then Gap px of open ground before the next leg (a
// crossing, a ford, or none for a bend).
type StreamLeg struct {
	Length, Drift, Gap float64
}

// LayStream places a stream from head, one stream run per leg laid end to
// end, each run starting square under the last rect of the one before, past
// that leg's gap (FS-W7RM2 §C R10, R11). A zone places what it hands back with
// its other stamps.
func LayStream(head FieldPoint, legs []StreamLeg) []PlacedStamp {
	placed := make([]PlacedStamp, 0, len(legs))
	for _, leg := range legs {
		placed = append(placed, PlacedStamp{Stamp: StampStreamRun(leg.Length, leg.Drift), At: head})
		rects := math.Ceil(leg.Length / streamSegment)
		head = FieldPoint{X: head.X + (rects-1)*leg.Drift, Y: head.Y + leg.Length + leg.Gap}
	}
	return placed
}

// The bandit camp's tents and member spots, round its fire on the origin, in
// the order StampBanditCamp takes them: every spot within 140 px of the fire
// and clear of the fire and both tents.
var (
	banditCampTents = []FieldObstacle{
		{X: 40, Y: -130, W: 80, H: 60, Dressing: components.WallDressingTent},
		{X: -150, Y: 30, W: 80, H: 60, Dressing: components.WallDressingTent},
	}
	banditCampSpots = []FieldCampSpot{
		{At: FieldPoint{X: -90, Y: -50}},
		{At: FieldPoint{X: 90, Y: 30}},
		{At: FieldPoint{X: 10, Y: 100}},
		{At: FieldPoint{X: -40, Y: -100}},
	}
)

/**
* StampBanditCamp is a bandit camp (FS-W7RM2 §C R10, §D R16): a `camp_fire`
* keep-out on its origin, tents (1–2) `tent` keep-outs beside it, and one camp
* centred on the fire with members (2–4) spots round it. The camp names no
* creatures: the zone that lays it says who stands there. A count outside its
* range is ErrStampOutOfRange, for the zone's Layout to hand on, never a camp
* clamped to one it was not asked for.
**/
func StampBanditCamp(tents, members int) (FieldStamp, error) {
	if tents < 1 || tents > len(banditCampTents) || members < 2 || members > len(banditCampSpots) {
		return FieldStamp{}, fmt.Errorf("bandit camp of %d tents and %d members: %w", tents, members, ErrStampOutOfRange)
	}
	obstacles := append([]FieldObstacle{{X: -24, Y: -24, W: 48, H: 48, Dressing: components.WallDressingCampFire}}, banditCampTents[:tents]...)
	return FieldStamp{Name: "bandit camp", Piece: FieldLayout{
		Obstacles: obstacles,
		Camps:     []FieldCamp{{Spots: slices.Clone(banditCampSpots[:members])}},
	}}, nil
}

// The Barrens' outdoor stamps (FS-94CK3 §B R9), shared for the zones after
// it. Every keep-out names its kind where it has one; a dead grove's is the
// client's size rule, dressed with the zone's dead trees, and a rock is
// StampRock's.
var (
	// StampRuinL is a crumbled wall's corner: a north run and a west run,
	// broken where they would meet.
	StampRuinL = FieldStamp{Name: "ruin, L", Piece: FieldLayout{Obstacles: []FieldObstacle{
		{W: 200, H: 30, Dressing: components.WallDressingRuin},
		{Y: 110, W: 30, H: 150, Dressing: components.WallDressingRuin},
	}}}
	// StampRuinLTurned is StampRuinL turned half round in its own ground: an
	// east run and a south run, broken where they would meet. Laid across
	// from a StampRuinL, the two close a broken room.
	StampRuinLTurned = FieldStamp{Name: "ruin, L turned", Piece: FieldLayout{Obstacles: []FieldObstacle{
		{X: 170, W: 30, H: 150, Dressing: components.WallDressingRuin},
		{Y: 230, W: 200, H: 30, Dressing: components.WallDressingRuin},
	}}}
	// StampRuinU is three walls of a house open to the south, its north wall
	// broken from each side wall.
	StampRuinU = FieldStamp{Name: "ruin, U", Piece: FieldLayout{Obstacles: []FieldObstacle{
		{W: 30, H: 180, Dressing: components.WallDressingRuin},
		{X: 110, W: 120, H: 30, Dressing: components.WallDressingRuin},
		{X: 310, W: 30, H: 180, Dressing: components.WallDressingRuin},
	}}}
	// StampDeadGrove is two stands of dead trees with a walkable gap between.
	StampDeadGrove = FieldStamp{Name: "dead grove", Piece: FieldLayout{Obstacles: []FieldObstacle{
		{W: 150, H: 110},
		{X: 230, Y: 40, W: 110, H: 100},
	}}}
)

/**
* LoreStamp is an outdoor stamp with a lore object beside its keep-out:
* LoreSpot, relative to its origin, is the open ground the object stands on.
* The stamp lays no object; the zone that places it lays one there under its
* own key (FS-94CK3 §B R9; FS-6J5F3 §A R2), and the object collides with
* nothing.
**/
type LoreStamp struct {
	FieldStamp
	LoreSpot FieldPoint
}

// LoreAt is where the stamp's lore object stands with the stamp laid at at.
func (s LoreStamp) LoreAt(at FieldPoint) FieldPoint {
	return s.LoreSpot.offset(at.X, at.Y)
}

var (
	// StampWatchtower is a ruined watchtower, its lore object at its south
	// foot.
	StampWatchtower = LoreStamp{
		FieldStamp: FieldStamp{Name: "watchtower", Piece: FieldLayout{Obstacles: []FieldObstacle{
			{W: 120, H: 120, Dressing: components.WallDressingWatchtower},
		}}},
		LoreSpot: FieldPoint{X: 60, Y: 180},
	}
	// StampStatue is a toppled statue, its lore object at its foot.
	StampStatue = LoreStamp{
		FieldStamp: FieldStamp{Name: "statue", Piece: FieldLayout{Obstacles: []FieldObstacle{
			{W: 60, H: 60, Dressing: components.WallDressingStatue},
		}}},
		LoreSpot: FieldPoint{X: 30, Y: 110},
	}
	// StampCairn is a cairn, its lore object before it.
	StampCairn = LoreStamp{
		FieldStamp: FieldStamp{Name: "cairn", Piece: FieldLayout{Obstacles: []FieldObstacle{
			{W: 80, H: 80, Dressing: components.WallDressingCairn},
		}}},
		LoreSpot: FieldPoint{X: 40, Y: 130},
	}
)

/**
* StampCastle is Castle Varnhold's footprint (FS-94CK3 §E R22), its origin the
* curtain's north-west corner: one solid curtain rect, no courtyard; a 240 x
* 240 tower centred on each of its corners; the gatehouse standing proud of
* its south face, centred on it. Six rects, each naming its kind, the curtain
* first.
**/
var StampCastle = FieldStamp{Name: "castle", Piece: FieldLayout{Obstacles: []FieldObstacle{
	{W: castleCurtainWidth, H: castleCurtainHeight, Dressing: components.WallDressingCastleCurtain},
	castleTower(0, 0), castleTower(castleCurtainWidth, 0),
	castleTower(0, castleCurtainHeight), castleTower(castleCurtainWidth, castleCurtainHeight),
	{X: (castleCurtainWidth - castleGatehouseWidth) / 2, Y: castleCurtainHeight, W: castleGatehouseWidth, H: castleGatehouseDepth, Dressing: components.WallDressingCastleGatehouse},
}}}

// The castle's measures (§E R22).
const (
	castleCurtainWidth   = 1400.0
	castleCurtainHeight  = 1000.0
	castleTowerSide      = 240.0
	castleGatehouseWidth = 320.0
	castleGatehouseDepth = 160.0
)

// castleTower is a corner tower centred on (cx, cy), relative to the castle's origin.
func castleTower(cx, cy float64) FieldObstacle {
	return FieldObstacle{X: cx - castleTowerSide/2, Y: cy - castleTowerSide/2, W: castleTowerSide, H: castleTowerSide, Dressing: components.WallDressingCastleTower}
}

/**
* The desert stamps (FS-RSRDG §A R2): the Ashmar Sands lays from them, and the
* tombs' kit sits beside them later. Dunes, ripples, scrub, bones and reeds are
* dressing, walked over; only rock, stone, statues, mastabas, palms and water
* are keep-outs, each named by its kind (R8, R9). A lore prop's object stands
* on open ground right before its keep-out, so the prop blocks where it is
* drawn and is read from in front (FS-6J5F3 R2).
**/
var (
	// StampDuneCluster is the Sands' common ground, laid many times: two
	// sandstone outcrops, two spawn points AshmarSandsSpawnSpacing apart and
	// clear of the rock, and dunes round them.
	StampDuneCluster = FieldStamp{Name: "dune cluster", Piece: FieldLayout{
		Obstacles: []FieldObstacle{
			{X: -60, Y: -40, W: 80, H: 50, Dressing: components.WallDressingOutcrop},
			{X: 120, Y: 60, W: 60, H: 40, Dressing: components.WallDressingOutcrop},
		},
		SpawnPoints: []FieldPoint{{X: -220, Y: 40}, {X: 200, Y: -120}},
		Dressing: []FieldDressing{
			{At: FieldPoint{X: -160, Y: -100}, Look: FieldDressingDune},
			{At: FieldPoint{X: 60, Y: -60}, Look: FieldDressingDune},
			{At: FieldPoint{X: 260, Y: 120}, Look: FieldDressingDune},
			{At: FieldPoint{X: -40, Y: 90}, Look: FieldDressingDuneRipple},
			{At: FieldPoint{X: 220, Y: 40}, Look: FieldDressingDuneRipple},
			{At: FieldPoint{X: -120, Y: 120}, Look: FieldDressingScrub},
		},
	}}
	// StampDuneClusterSmall is a lesser dune cluster: one outcrop, one spawn
	// point, a few dunes.
	StampDuneClusterSmall = FieldStamp{Name: "dune cluster, small", Piece: FieldLayout{
		Obstacles:   []FieldObstacle{{X: -40, Y: -30, W: 70, H: 45, Dressing: components.WallDressingOutcrop}},
		SpawnPoints: []FieldPoint{{X: 150, Y: 60}},
		Dressing: []FieldDressing{
			{At: FieldPoint{X: -120, Y: 40}, Look: FieldDressingDune},
			{At: FieldPoint{X: 80, Y: -70}, Look: FieldDressingDuneRipple},
			{At: FieldPoint{X: 20, Y: 90}, Look: FieldDressingScrub},
		},
	}}
	// StampOutcrop is a sandstone rock group, broken by gaps too narrow to
	// walk.
	StampOutcrop = FieldStamp{Name: "outcrop", Piece: FieldLayout{
		Obstacles: []FieldObstacle{
			{W: 90, H: 60, Dressing: components.WallDressingOutcrop},
			{X: 100, Y: 30, W: 70, H: 50, Dressing: components.WallDressingOutcrop},
			{X: 30, Y: 70, W: 60, H: 40, Dressing: components.WallDressingOutcrop},
		},
	}}
)

// boneFieldBones is where a bone field's bones lie round its origin.
var boneFieldBones = []FieldDressing{
	{At: FieldPoint{X: -70, Y: -30}, Look: FieldDressingBones},
	{At: FieldPoint{X: 60, Y: -50}, Look: FieldDressingBones},
	{At: FieldPoint{X: -40, Y: 60}, Look: FieldDressingBones},
	{At: FieldPoint{X: 80, Y: 40}, Look: FieldDressingBones},
}

// StampBoneField is bleached bones round its origin, blocking nothing, and
// on the origin the lore object key; none for a key of "".
func StampBoneField(key string) FieldStamp {
	piece := FieldLayout{Dressing: slices.Clone(boneFieldBones)}
	if key != "" {
		piece.LoreObjects = []FieldLoreObject{{Key: key}}
	}
	return FieldStamp{Name: "bone field", Piece: piece}
}

// StampBuriedStatue is a half-buried statue, its `statue` keep-out north of
// the lore object key on its origin.
func StampBuriedStatue(key string) FieldStamp {
	return FieldStamp{Name: "statue", Piece: FieldLayout{
		Obstacles:   []FieldObstacle{{X: -40, Y: -90, W: 80, H: 70, Dressing: components.WallDressingStatue}},
		LoreObjects: []FieldLoreObject{{Key: key}},
	}}
}

// StampStele is a carved stele, its `stele` keep-out north of the lore object
// key on its origin.
func StampStele(key string) FieldStamp {
	return FieldStamp{Name: "stele", Piece: FieldLayout{
		Obstacles:   []FieldObstacle{{X: -20, Y: -50, W: 40, H: 30, Dressing: components.WallDressingStele}},
		LoreObjects: []FieldLoreObject{{Key: key}},
	}}
}

// obeliskStele is where an obelisk's stele stands from its origin, south of
// the stone.
var obeliskStele = FieldPoint{Y: 110}

// StampObelisk is an obelisk on its origin, an `obelisk` keep-out, and its
// stele south of it, the lore object key.
func StampObelisk(key string) FieldStamp {
	stone := FieldStamp{Piece: FieldLayout{
		Obstacles: []FieldObstacle{{X: -30, Y: -30, W: 60, H: 60, Dressing: components.WallDressingObelisk}},
	}}
	return FieldStamp{Name: "obelisk", Piece: LayStamps([]PlacedStamp{
		{Stamp: stone},
		{Stamp: StampStele(key), At: obeliskStele},
	})}
}

// MastabaArrivalDrop is how far south of a mastaba's door its arrival point
// stands: where a player leaving its tomb is set down, outside the door's
// range (FS-RSRDG §A R4).
const MastabaArrivalDrop = 160.0

// mastabaStele is where a mastaba's stele stands from its door.
var mastabaStele = FieldPoint{X: -140, Y: 120}

// MastabaArrival is the arrival point of the mastaba whose door is door.
func MastabaArrival(door FieldPoint) FieldPoint {
	return door.offset(0, MastabaArrivalDrop)
}

/**
* StampMastaba is a tomb's entrance laid on its door, the stamp's origin: the
* `mastaba` keep-out behind it, its sunken doorway in the mastaba's south face
* with the door point just clear of it, and before it, west of the door's
* range and its arrival point (MastabaArrival), a stele, the lore object key.
* The door gate is the tomb slice's: it stands on the origin. The keep-out is
* the baked mastaba's own footprint (3.5 by 2.6 tiles with its plinth,
* models/desert.js MASTABA; the client stands it on the keep-out's middle), so
* its dark doorway opens right behind the door point and what blocks is what is
* drawn (FS-RSRDG § Change: Owner review 2026-12-06).
**/
func StampMastaba(key string) FieldStamp {
	body := FieldStamp{Piece: FieldLayout{
		Obstacles: []FieldObstacle{{X: -70, Y: -124, W: 140, H: 104, Dressing: components.WallDressingMastaba}},
	}}
	return FieldStamp{Name: "mastaba", Piece: LayStamps([]PlacedStamp{
		{Stamp: body},
		{Stamp: StampStele(key), At: mastabaStele},
	})}
}

// The oasis' palms round its pool and the reeds at the water's edge, from its
// origin, the pool's centre: the palms leave the south bank open, where its
// keeper stands.
var (
	oasisPalms = []FieldPoint{
		{X: -250, Y: -80}, {X: -240, Y: 110}, {X: -110, Y: -170}, {X: 90, Y: -170},
		{X: 230, Y: -110}, {X: 250, Y: 90}, {X: 180, Y: 190},
	}
	oasisReeds = []FieldPoint{
		{X: -190, Y: 40}, {X: 185, Y: -40}, {X: -120, Y: -115}, {X: 130, Y: 110}, {X: 60, Y: -118}, {X: -60, Y: 115},
	}
	// oasisKeeperSpot is where its keeper stands, on the pool's south bank
	oasisKeeperSpot = FieldPoint{Y: 140}
)

// oasisPalmSize is a palm's keep-out across.
const oasisPalmSize = 40

// StampOasis is an oasis on its origin: a `water` pool, a ring of `palm`
// keep-outs, reeds, and its keeper, a talk-only field resident of NPC id, name
// and appearance, on the pool's south bank (FS-RSRDG §A R5; FS-VHYYH §A R7).
func StampOasis(id, name, appearance string) FieldStamp {
	piece := FieldLayout{
		Obstacles: []FieldObstacle{{X: -170, Y: -100, W: 340, H: 200, Dressing: components.WallDressingWater}},
		Residents: []FixedResident{{ID: id, Name: name, Appearance: appearance, X: oasisKeeperSpot.X, Y: oasisKeeperSpot.Y}},
	}
	for _, at := range oasisPalms {
		piece.Obstacles = append(piece.Obstacles, FieldObstacle{
			X: at.X - oasisPalmSize/2, Y: at.Y - oasisPalmSize/2, W: oasisPalmSize, H: oasisPalmSize,
			Dressing: components.WallDressingPalm,
		})
	}
	for _, at := range oasisReeds {
		piece.Dressing = append(piece.Dressing, FieldDressing{At: at, Look: FieldDressingReeds})
	}
	return FieldStamp{Name: "oasis", Piece: piece}
}

/**
* StampCleft is the way into Ain Veshan, laid on its gate point, the stamp's
* origin (FS-R1SG7 §B R7): two tall `cliff` flanks either side of a 200 px gap
* running north to south, and a `cliff` back closing the gap's south end, so
* the cleft is a dead-end pocket open to the north with the gate at its inner
* end, 100 px clear of each cliff. Eight dunes heap against the flanks' outer
* sides, so the dunes stand tallest here. No lore object, no stele, nothing
* that reads as a sign: it is stumbled upon.
**/
var StampCleft = FieldStamp{Name: "cleft", Piece: FieldLayout{
	Obstacles: []FieldObstacle{
		{X: -300, Y: -200, W: 200, H: 360, Dressing: components.WallDressingCliff},
		{X: 100, Y: -200, W: 200, H: 360, Dressing: components.WallDressingCliff},
		{X: -100, Y: 100, W: 200, H: 60, Dressing: components.WallDressingCliff},
	},
	Dressing: []FieldDressing{
		{At: FieldPoint{X: -350, Y: -160}, Look: FieldDressingDune},
		{At: FieldPoint{X: -440, Y: -80}, Look: FieldDressingDune},
		{At: FieldPoint{X: -360, Y: 10}, Look: FieldDressingDune},
		{At: FieldPoint{X: -440, Y: 100}, Look: FieldDressingDune},
		{At: FieldPoint{X: 350, Y: -160}, Look: FieldDressingDune},
		{At: FieldPoint{X: 440, Y: -80}, Look: FieldDressingDune},
		{At: FieldPoint{X: 360, Y: 10}, Look: FieldDressingDune},
		{At: FieldPoint{X: 440, Y: 100}, Look: FieldDressingDune},
	},
}}

/**
* The tomb kit (FS-RSRDG §B R11; ADR-0117): the stamps every tomb level is
* laid from, by hand, never generated. A room is a floor round its origin,
* closed by TombWallThickness `wall` keep-outs but where an opening cuts a
* corridor-wide gap in a side; a corridor runs from its origin between two
* walls TombCorridorWidth apart. A level joins one room's opening to the
* next's by a corridor laid from one outer wall face to the other, so nothing
* walks out into the dark between rooms. Braziers stand where R17 puts them:
* one in the entrance hall and in each burial chamber, two in the king's
* chamber, none in a corridor, a side chamber or on a landing.
**/

// The kit's measures (R11), px.
const (
	// TombWallThickness is a tomb wall's thickness.
	TombWallThickness = 40.0
	// TombCorridorWidth is a corridor's and an opening's width: two bodies
	// pass, and a monster's navigation fits.
	TombCorridorWidth = 140.0
	// tombBrazierSize is a brazier's keep-out across.
	tombBrazierSize = 40.0
)

// TombSide is a side of a tomb room, or the way a corridor runs from its
// origin.
type TombSide int

const (
	TombNorth TombSide = iota
	TombEast
	TombSouth
	TombWest
)

// TombOpening is a corridor-wide gap in one side of a room, its middle Along
// px from that side's middle, east or south positive.
type TombOpening struct {
	Side  TombSide
	Along float64
}

// tombWall is a tomb wall's keep-out.
func tombWall(x, y, w, h float64) FieldObstacle {
	return FieldObstacle{X: x, Y: y, W: w, H: h, Dressing: components.WallDressingWall}
}

// tombBrazier is a brazier's keep-out centred on at.
func tombBrazier(at FieldPoint) FieldObstacle {
	half := tombBrazierSize / 2
	return FieldObstacle{X: at.X - half, Y: at.Y - half, W: tombBrazierSize, H: tombBrazierSize, Dressing: components.WallDressingBrazier}
}

/**
* tombRoomWalls is the walls round a w × h floor centred on the origin, each
* opening cut from its side: the north and south walls run over the corners,
* the east and west between them. An opening that runs past the floor's
* corner is ErrStampOutOfRange, never a gap cut into the next side.
**/
func tombRoomWalls(w, h float64, openings []TombOpening) ([]FieldObstacle, error) {
	t, hw, hh := TombWallThickness, w/2, h/2
	gaps := map[TombSide][]castleRun{}
	for _, o := range openings {
		half := hw
		if o.Side == TombEast || o.Side == TombWest {
			half = hh
		}
		gap := castleRun{From: o.Along - TombCorridorWidth/2, To: o.Along + TombCorridorWidth/2}
		if gap.From < -half || gap.To > half {
			return nil, fmt.Errorf("opening %+v in a %g × %g room: %w", o, w, h, ErrStampOutOfRange)
		}
		gaps[o.Side] = append(gaps[o.Side], gap)
	}
	runs := func(side TombSide, from, to float64) []castleRun {
		return castleEdge{castleRun: castleRun{From: from, To: to}}.less(gaps[side])
	}

	var walls []FieldObstacle
	for _, r := range runs(TombNorth, -hw-t, hw+t) {
		walls = append(walls, tombWall(r.From, -hh-t, r.To-r.From, t))
	}
	for _, r := range runs(TombEast, -hh, hh) {
		walls = append(walls, tombWall(hw, r.From, t, r.To-r.From))
	}
	for _, r := range runs(TombSouth, -hw-t, hw+t) {
		walls = append(walls, tombWall(r.From, hh, r.To-r.From, t))
	}
	for _, r := range runs(TombWest, -hh, hh) {
		walls = append(walls, tombWall(-hw-t, r.From, t, r.To-r.From))
	}
	return walls, nil
}

// tombRoom is a room stamp named name: its walls round a w × h floor, then
// what stands on it.
func tombRoom(name string, w, h float64, openings []TombOpening, floor FieldLayout) (FieldStamp, error) {
	walls, err := tombRoomWalls(w, h, openings)
	if err != nil {
		return FieldStamp{}, fmt.Errorf("%s: %w", name, err)
	}
	floor.Obstacles = append(walls, floor.Obstacles...)
	return FieldStamp{Name: name, Piece: floor}, nil
}

// tombCorridorWalls is a corridor's two walls, length px from the origin
// toward run, the origin on its middle line.
func tombCorridorWalls(run TombSide, length float64) []FieldObstacle {
	t, half := TombWallThickness, TombCorridorWidth/2
	switch run {
	case TombNorth:
		return []FieldObstacle{tombWall(-half-t, -length, t, length), tombWall(half, -length, t, length)}
	case TombSouth:
		return []FieldObstacle{tombWall(-half-t, 0, t, length), tombWall(half, 0, t, length)}
	case TombEast:
		return []FieldObstacle{tombWall(0, -half-t, length, t), tombWall(0, half, length, t)}
	default:
		return []FieldObstacle{tombWall(-length, -half-t, length, t), tombWall(-length, half, length, t)}
	}
}

// StampTombCorridor is a straight corridor running length px from its origin
// toward run. No length is ErrStampOutOfRange.
func StampTombCorridor(run TombSide, length float64) (FieldStamp, error) {
	if length <= 0 {
		return FieldStamp{}, fmt.Errorf("corridor of %g px: %w", length, ErrStampOutOfRange)
	}
	return FieldStamp{Name: "tomb corridor", Piece: FieldLayout{Obstacles: tombCorridorWalls(run, length)}}, nil
}

/**
* StampTombCorridorTurn is a corridor's corner: a corridor-wide square on its
* origin, open on sides a and b, walled on the other two, with a post where
* the two open sides meet. Two sides that do not meet (north and south, east
* and west) are ErrStampOutOfRange: a turn turns.
**/
func StampTombCorridorTurn(a, b TombSide) (FieldStamp, error) {
	if a%2 == b%2 {
		return FieldStamp{}, fmt.Errorf("corridor turn %v to %v: %w", a, b, ErrStampOutOfRange)
	}
	t, half := TombWallThickness, TombCorridorWidth/2
	side := map[TombSide]FieldObstacle{
		TombNorth: tombWall(-half-t, -half-t, TombCorridorWidth+2*t, t),
		TombEast:  tombWall(half, -half-t, t, TombCorridorWidth+2*t),
		TombSouth: tombWall(-half-t, half, TombCorridorWidth+2*t, t),
		TombWest:  tombWall(-half-t, -half-t, t, TombCorridorWidth+2*t),
	}
	var walls []FieldObstacle
	for _, s := range []TombSide{TombNorth, TombEast, TombSouth, TombWest} {
		if s != a && s != b {
			walls = append(walls, side[s])
		}
	}
	post := tombWall(-half-t, -half-t, t, t)
	if a == TombEast || b == TombEast {
		post.X = half
	}
	if a == TombSouth || b == TombSouth {
		post.Y = half
	}
	return FieldStamp{Name: "tomb corridor turn", Piece: FieldLayout{Obstacles: append(walls, post)}}, nil
}

// collapsedRubbleDepth is how deep a collapsed passage's rubble fills its far
// end, px.
const collapsedRubbleDepth = 60.0

// StampCollapsedPassage is a corridor stub running length px from its origin
// toward run, its far end filled wall to wall by `rubble`. A length no deeper
// than its rubble is ErrStampOutOfRange.
func StampCollapsedPassage(run TombSide, length float64) (FieldStamp, error) {
	if length <= collapsedRubbleDepth {
		return FieldStamp{}, fmt.Errorf("collapsed passage of %g px: %w", length, ErrStampOutOfRange)
	}
	half, d := TombCorridorWidth/2, collapsedRubbleDepth
	rubble := map[TombSide]FieldObstacle{
		TombNorth: {X: -half, Y: -length, W: TombCorridorWidth, H: d},
		TombSouth: {X: -half, Y: length - d, W: TombCorridorWidth, H: d},
		TombEast:  {X: length - d, Y: -half, W: d, H: TombCorridorWidth},
		TombWest:  {X: -length, Y: -half, W: d, H: TombCorridorWidth},
	}[run]
	rubble.Dressing = components.WallDressingRubble
	return FieldStamp{Name: "collapsed passage", Piece: FieldLayout{Obstacles: append(tombCorridorWalls(run, length), rubble)}}, nil
}

// The entrance hall's floor, its door and arrival spots, and its glyph
// panel's lore spot (R11, R12): the arrival north of the door, outside its
// range, so a body set down there is in the hall and not at the door.
var (
	entranceHallFloor   = FieldPoint{X: 400, Y: 320}
	entranceHallDoor    = FieldPoint{Y: 120}
	entranceHallArrival = FieldPoint{Y: -60}
	entranceHallMural   = FieldPoint{X: 110, Y: -110}
)

// EntranceHallDoor is where the door gate of the hall laid at at stands.
func EntranceHallDoor(at FieldPoint) FieldPoint {
	return entranceHallDoor.offset(at.X, at.Y)
}

// EntranceHallArrival is where a body coming in through the door of the hall
// laid at at is set down: the level's way in.
func EntranceHallArrival(at FieldPoint) FieldPoint {
	return entranceHallArrival.offset(at.X, at.Y)
}

/**
* StampEntranceHall is a tomb's way in and out (R11, R12, R17): a 400 × 320
* hall, a brazier, and the glyph panel on its north wall with the lore object
* lore read before it; no urns (§Change: Owner review 2026-12-06 OR3). Its door gate and arrival point are the level's
* (EntranceHallDoor, EntranceHallArrival); the hall keeps them clear.
**/
func StampEntranceHall(lore string, openings ...TombOpening) (FieldStamp, error) {
	return tombRoom("entrance hall", entranceHallFloor.X, entranceHallFloor.Y, openings, FieldLayout{
		Obstacles:   []FieldObstacle{tombBrazier(FieldPoint{X: -150, Y: 110})},
		LoreObjects: []FieldLoreObject{{Key: lore, At: entranceHallMural}},
		Dressing: []FieldDressing{
			{At: entranceHallMural.offset(0, -50), Look: FieldDressingGlyphPanel},
		},
	})
}

// TombChamberSize is a burial chamber's size (R11).
type TombChamberSize int

const (
	// TombChamberSmall is a 420 × 320 burial chamber.
	TombChamberSmall TombChamberSize = iota
	// TombChamberLarge is a 560 × 440 burial chamber.
	TombChamberLarge
)

// burialChamberShape is a burial chamber size's floor and where its
// sarcophagi lie, in the order a chamber takes them, round the brazier at its
// centre.
var burialChamberShape = map[TombChamberSize]struct {
	Floor      FieldPoint
	Sarcophagi []FieldPoint
}{
	TombChamberSmall: {
		Floor:      FieldPoint{X: 420, Y: 320},
		Sarcophagi: []FieldPoint{{X: -140, Y: -100}, {X: 140, Y: -100}, {X: -140, Y: 100}, {X: 140, Y: 100}},
	},
	TombChamberLarge: {
		Floor: FieldPoint{X: 560, Y: 440},
		Sarcophagi: []FieldPoint{
			{X: -200, Y: -140}, {X: 200, Y: -140}, {X: -200, Y: 140}, {X: 200, Y: 140},
			{X: -90, Y: 150}, {X: 90, Y: -150},
		},
	},
}

/**
* BurialChamber is a burial chamber as a level lays it: Name, unique on its
* level, names its sarcophagi; Sarcophagi is how many dormant slots it lays,
* up to what its Size holds; JarsLore, where given, the lore key of the
* canopic jars on its east wall; Openings its ways in and out; PersonalUrn
* and PersonalSarcophagus lay its urn and its open sarcophagus as personal
* containers in place of their dressing (FS-RSRDG §Change: Tomb loot
* 2026-12-06 TL1).
**/
type BurialChamber struct {
	Name                string
	Size                TombChamberSize
	Sarcophagi          int
	JarsLore            string
	Openings            []TombOpening
	PersonalUrn         bool
	PersonalSarcophagus bool
}

// tombSarcophagi is name's dormant slots at the first n of spots, each a
// sarcophagus at the default wake radius rolling the place's table (FS-THHST
// §E R18), named name_sarcophagus_1 on; more than spots, or fewer than none,
// is ErrStampOutOfRange.
func tombSarcophagi(name string, spots []FieldPoint, n int) ([]FieldDormant, error) {
	if n < 0 || n > len(spots) {
		return nil, fmt.Errorf("%s: %d sarcophagi where %d lie: %w", name, n, len(spots), ErrStampOutOfRange)
	}
	slots := make([]FieldDormant, n)
	for i, at := range spots[:n] {
		slots[i] = FieldDormant{Name: fmt.Sprintf("%s_sarcophagus_%d", name, i+1), Prop: components.DormantPropSarcophagus, At: at}
	}
	return slots, nil
}

/**
* StampBurialChamber is a burial chamber (R11, R14, R17): its floor, a
* brazier at its centre, its sarcophagi as dormant slots, grave gold, an urn
* and an open sarcophagus, and, given its jars' key, a `canopic` keep-out on
* its east wall with the lore object before it. An urn or open sarcophagus
* made personal is laid as a personal container named for the chamber, on the
* same spot, and not as dressing (FS-RSRDG §Change: Tomb loot 2026-12-06 TL1,
* TL2).
**/
func StampBurialChamber(c BurialChamber) (FieldStamp, error) {
	shape := burialChamberShape[c.Size]
	slots, err := tombSarcophagi(c.Name, shape.Sarcophagi, c.Sarcophagi)
	if err != nil {
		return FieldStamp{}, err
	}
	hw, hh := shape.Floor.X/2, shape.Floor.Y/2
	floor := FieldLayout{
		Obstacles: []FieldObstacle{tombBrazier(FieldPoint{})},
		Dormant:   slots,
		Dressing:  []FieldDressing{{At: FieldPoint{X: -60, Y: hh - 50}, Look: FieldDressingGold}},
	}
	urn, sarcophagus := FieldPoint{X: 60, Y: -hh + 50}, FieldPoint{X: -hw + 50, Y: 0}
	if c.PersonalUrn {
		floor.PersonalContainers = append(floor.PersonalContainers, FieldPersonalContainer{Name: c.Name + "_urn", At: urn, Kind: components.ContainerKindUrn})
	} else {
		floor.Dressing = append(floor.Dressing, FieldDressing{At: urn, Look: FieldDressingUrn})
	}
	if c.PersonalSarcophagus {
		floor.PersonalContainers = append(floor.PersonalContainers, FieldPersonalContainer{Name: c.Name + "_sarcophagus", At: sarcophagus, Kind: components.ContainerKindSarcophagus})
	} else {
		floor.Dressing = append(floor.Dressing, FieldDressing{At: sarcophagus, Look: FieldDressingSarcophagusOpen})
	}
	if c.JarsLore != "" {
		floor.Obstacles = append(floor.Obstacles, FieldObstacle{X: hw - 30, Y: -30, W: 30, H: 60, Dressing: components.WallDressingCanopic})
		floor.LoreObjects = []FieldLoreObject{{Key: c.JarsLore, At: FieldPoint{X: hw - 70}}}
	}
	return tombRoom("burial chamber", shape.Floor.X, shape.Floor.Y, c.Openings, floor)
}

// StampSideChamber is a 260 × 220 side chamber (R11, R15): one container
// point, rolled as every field container is and drawn as a burial urn (R38),
// and no dressing urns beside it (§Change: Owner review 2026-12-06 OR3).
func StampSideChamber(openings ...TombOpening) (FieldStamp, error) {
	return tombRoom("side chamber", 260, 220, openings, FieldLayout{
		Chests: []FieldPoint{{X: 70, Y: -50}},
	})
}

// StampTombLore is a lore object standing on its own on a level's floor, on
// the stamp's origin, with the dressing that marks it offset from there: a
// tablet, an ink bowl or a glyph panel no room stamp of the kit lays (R17,
// §H.2).
func StampTombLore(key string, dressing ...FieldDressing) FieldStamp {
	return FieldStamp{Name: "tomb lore", Piece: FieldLayout{
		LoreObjects: []FieldLoreObject{{Key: key}},
		Dressing:    dressing,
	}}
}

// A stair landing's stairs and arrival spots (R11, R12): the arrival south of
// the stairs, outside their range.
var (
	stairLandingStairs  = FieldPoint{Y: -70}
	stairLandingArrival = FieldPoint{Y: 70}
)

// StairLandingStairs is where the stairs gate of the landing laid at at
// stands.
func StairLandingStairs(at FieldPoint) FieldPoint {
	return stairLandingStairs.offset(at.X, at.Y)
}

// StairLandingArrival is where a body coming in by the stairs of the landing
// laid at at is set down: a lower level's way in.
func StairLandingArrival(at FieldPoint) FieldPoint {
	return stairLandingArrival.offset(at.X, at.Y)
}

// StampStairLanding is a 300 × 260 stair landing (R11, R12): bare floor, its
// stairs gate and arrival point the level's (StairLandingStairs,
// StairLandingArrival).
func StampStairLanding(openings ...TombOpening) (FieldStamp, error) {
	return tombRoom("stair landing", 300, 260, openings, FieldLayout{})
}

// The king's chamber's boss point and where its sarcophagi lie, in the order
// it takes them (R11, R16).
var (
	kingsChamberBossPoint  = FieldPoint{Y: -140}
	kingsChamberSarcophagi = []FieldPoint{
		{X: -260, Y: -180}, {X: 260, Y: -180}, {X: -260, Y: 180}, {X: 260, Y: 180},
		{X: -260, Y: 0}, {X: 260, Y: 0},
	}
)

// The fewest and most sarcophagi a king's chamber lays (R14).
const (
	kingsChamberMinSarcophagi = 4
	kingsChamberMaxSarcophagi = 6
)

// KingsChamberBossPoint is where the king of the chamber laid at at stands.
func KingsChamberBossPoint(at FieldPoint) FieldPoint {
	return kingsChamberBossPoint.offset(at.X, at.Y)
}

/**
* KingsChamber is a king's chamber as a level lays it: Name, unique on its
* level, names its sarcophagi; King is its boss as FS-THHST §F R24 names one,
* its point and chamber left to the stamp; Sarcophagi its court, 4–6 dormant
* slots; Openings its ways in.
**/
type KingsChamber struct {
	Name       string
	King       FieldBoss
	Sarcophagi int
	Openings   []TombOpening
}

/**
* StampKingsChamber is a king's chamber (R11, R14, R16, R17): a 720 × 560
* floor, the king on its boss point before a dressing sarcophagus with no
* monster in it, between two braziers, its chamber centred on the stamp's
* origin at TombKingChamberRadius, and its court of sarcophagi inside it. One
* gold heap, so a king's level with three burial chambers stays within
* TombLevelGoldCap (§Change: Owner review 2026-12-06 OR3).
* A court outside 4–6 is ErrStampOutOfRange.
**/
func StampKingsChamber(c KingsChamber) (FieldStamp, error) {
	if c.Sarcophagi < kingsChamberMinSarcophagi || c.Sarcophagi > kingsChamberMaxSarcophagi {
		return FieldStamp{}, fmt.Errorf("%s: a court of %d: %w", c.Name, c.Sarcophagi, ErrStampOutOfRange)
	}
	court, err := tombSarcophagi(c.Name, kingsChamberSarcophagi, c.Sarcophagi)
	if err != nil {
		return FieldStamp{}, err
	}
	king := c.King
	king.At = kingsChamberBossPoint
	king.Chamber = FieldChamber{Centre: &FieldPoint{}, Radius: TombKingChamberRadius}
	return tombRoom("king's chamber", 720, 560, c.Openings, FieldLayout{
		Obstacles: []FieldObstacle{
			{X: -60, Y: -230, W: 120, H: 50, Dressing: components.WallDressingSarcophagus},
			tombBrazier(FieldPoint{X: -120, Y: -200}),
			tombBrazier(FieldPoint{X: 120, Y: -200}),
		},
		Bosses:  []FieldBoss{king},
		Dormant: court,
		Dressing: []FieldDressing{
			{At: FieldPoint{X: -200, Y: -240}, Look: FieldDressingGold},
			{At: FieldPoint{X: -150, Y: -280}, Look: FieldDressingGlyphPanel},
			{At: FieldPoint{X: 150, Y: -280}, Look: FieldDressingGlyphPanel},
		},
	})
}
