package game

import (
	"cmp"
	"fmt"
	"maps"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/**
* The castle floor kit (FS-94CK3 §B R10–R11, D8). A castle floor is a plan:
* its bounds, tiled by axis-aligned cells on the 40 px grid, and the doors
* between them. Its walls are never laid by hand: KeepOuts derives them from
* the cells' shared edges less the door gaps, so a floor is composition, not a
* build. The plan is data, the same on every pod and every call (D19).
**/

// The kit's measures (FS-94CK3 §B R10–R11).
const (
	// CastleGrid is the grid every cell's corners stand on, px.
	CastleGrid = 40
	// CastleWallThickness is a derived wall's thickness, straddling its edge, px.
	CastleWallThickness = 20
	// CastleDoorWidth is a door gap's length along its edge, px.
	CastleDoorWidth = 120
	// CastleCorridorMaxSide is the most a corridor's narrow side may be, px.
	CastleCorridorMaxSide = 400
	// CastlePillarSize is a pillar's side, px.
	CastlePillarSize = 40
	// CastleStairArrivalDrop is how far south of its stair gate a stair
	// hall's arrival stands, px.
	CastleStairArrivalDrop = 200
)

// CastleCellKind is what a cell of a castle floor is (FS-94CK3 §B R10). The
// kinds keep the FS's names; `room` here is a castle chamber, not the
// dungeon floor's Room region (levelgen).
type CastleCellKind string

const (
	// CastleCellRoom is a castle chamber: posts, a chest, lore and decor, no
	// keep-out of its own. Not a dungeon floor's Room.
	CastleCellRoom CastleCellKind = "room"
	// CastleCellHall is a large chamber that also stands pillars and furnishings.
	CastleCellHall CastleCellKind = "hall"
	// CastleCellCorridor is a long, narrow cell, one side at most
	// CastleCorridorMaxSide; it may carry a patrol route.
	CastleCellCorridor CastleCellKind = "corridor"
	// CastleCellStairHall stands one stair gate against its north wall.
	CastleCellStairHall CastleCellKind = "stair_hall"
	// CastleCellSealed has no door and is never reached; it costs only the
	// walls it shares.
	CastleCellSealed CastleCellKind = "sealed"
)

/**
* CastleCell is one cell of a castle floor: a named rect of its kind, its
* corners on the CastleGrid, any size. Not levelgen's Cell (one 80 px square
* of a dungeon floor's grid) nor the movement system's spatial-hash cell: a
* castle floor is tiled by a handful of these, each a whole chamber, hall,
* corridor or stair hall. Its Name is unique on its floor; doors name it.
*
* A hall stands Pillars (each the centre of a CastlePillarSize square). A
* hall, a room or a corridor stands Furnishings: the large furniture, each a
* colliding keep-out naming its furniture kind (R11's six), as a town
* building's furnishings are; a stair hall and a sealed cell stand none
* (FS-94CK3 §Change: Owner review 2026-12-06). A stair
* hall's Stair is its stair gate slot, its arrival CastleStairArrivalDrop south
* of it. The rest is what later slices place in it as plain data: posts
* (standard and elite spawn points), a patrol Route (a corridor's, a closed
* loop that may pass through doors), a Chest, Lore objects, Decor and a
* field Boss point (the Keep's throne room's, FS-94CK3 §H R39).
**/
type CastleCell struct {
	Name       string
	Kind       CastleCellKind
	X, Y, W, H float64

	Pillars     []FieldPoint
	Furnishings []FieldObstacle
	Stair       *FieldPoint

	Posts      []FieldPoint
	ElitePosts []FieldPoint
	Route      []FieldPoint
	Chest      *FieldPoint
	Lore       []FieldLoreObject
	Decor      []CastleDecor
	Boss       *FieldBoss
}

// CastleDecor is one piece of decor, what the FS calls a furnishing slot: a
// non-colliding piece of client dressing of Kind standing At (a banner, a
// rug, a candle stand), sent to the client through the golden, never the wire
// (FS-94CK3 §B R8, §K R60). It collides with nothing, so it is not a
// Furnishing.
type CastleDecor struct {
	Kind string
	At   FieldPoint
}

// CastleDoor is a CastleDoorWidth gap in the wall the cells named A and B
// share, centred At.
type CastleDoor struct {
	A, B string
	At   FieldPoint
}

/**
* CastleFloorPlan is a castle floor: Width × Height bounds from the origin,
* the Cells tiling them, the Doors between cells, and Entries, the arrivals of
* the floor's gates that are not stairs (F1's, from the castle door).
**/
type CastleFloorPlan struct {
	Width, Height float64
	Cells         []CastleCell
	Doors         []CastleDoor
	Entries       []FieldPoint
}

// KeepOuts is the floor's keep-out rects, each naming its dressing kind
// (FS-94CK3 §B R11): every edge two cells share is a CastleWallThickness wall
// straddling it, less its door gaps, emitted once; the bounds stand no wall.
// Walls on one line that touch stand as one rect, so a long wall costs one
// rect of the budget and a junction leaves no seam. A hall's pillars and each
// cell's furnishings follow as they are. The rects come in a fixed order: horizontal
// lines before vertical, each line by its place, each line's walls along it,
// then each cell's pillars and furnishings.
//
// A plan that cannot stand as drawn is ErrCastlePlanInvalid, never a floor
// with a door walled up or cut where it was never drawn: two cells of one
// name, a door naming a cell the plan lacks, or whose gap does not lie wholly
// on its two cells' shared edge, or a furnishing dressed as anything but one
// of R11's six furniture kinds.
func (p CastleFloorPlan) KeepOuts() ([]FieldObstacle, error) {
	gaps, err := p.doorGaps()
	if err != nil {
		return nil, err
	}
	walled := map[castleLine][]castleRun{}
	for i, a := range p.Cells {
		for j := i + 1; j < len(p.Cells); j++ {
			edge, ok := sharedEdge(a, p.Cells[j])
			if !ok {
				continue
			}
			walled[edge.castleLine] = append(walled[edge.castleLine], edge.less(gaps[castlePair{i, j}])...)
		}
	}

	lines := slices.SortedFunc(maps.Keys(walled), func(a, b castleLine) int {
		if a.Vertical != b.Vertical {
			if a.Vertical {
				return 1
			}
			return -1
		}
		return cmp.Compare(a.At, b.At)
	})
	var rects []FieldObstacle
	for _, line := range lines {
		for _, run := range mergeRuns(walled[line]) {
			rects = append(rects, line.wall(run))
		}
	}
	for _, c := range p.Cells {
		for _, at := range c.Pillars {
			half := CastlePillarSize / 2.0
			rects = append(rects, FieldObstacle{X: at.X - half, Y: at.Y - half, W: CastlePillarSize, H: CastlePillarSize, Dressing: components.WallDressingPillar})
		}
		rects = append(rects, c.Furnishings...)
	}
	return rects, nil
}

// castleFurnishingKinds is the furniture kinds a cell's furnishings may be
// dressed as: a hall's six (FS-94CK3 §B R11) and the plain rooms' reused
// pieces (§Change: Owner review 2026-12-06, OR8).
var castleFurnishingKinds = []components.WallDressing{
	components.WallDressingLongTable, components.WallDressingHighTable, components.WallDressingAltarDais,
	components.WallDressingBookcase, components.WallDressingReadingTable, components.WallDressingThrone,
	components.WallDressingBench, components.WallDressingArmourStand, components.WallDressingWeaponRack,
	components.WallDressingBed, components.WallDressingCradle, components.WallDressingMapTable,
}

// castlePair is two cells by their places in the plan, the lower first.
type castlePair struct{ A, B int }

// doorGaps is each door's gap, filed under the one pair of cells it stands
// between and cut from their shared edge alone; ErrCastlePlanInvalid for the
// first cell name, furnishing or door KeepOuts cannot stand as drawn.
func (p CastleFloorPlan) doorGaps() (map[castlePair][]castleRun, error) {
	named := make(map[string]int, len(p.Cells))
	for i, c := range p.Cells {
		if _, taken := named[c.Name]; taken {
			return nil, fmt.Errorf("two cells are named %q, so a door naming it is ambiguous: %w", c.Name, ErrCastlePlanInvalid)
		}
		named[c.Name] = i
		for _, f := range c.Furnishings {
			if !slices.Contains(castleFurnishingKinds, f.Dressing) {
				return nil, fmt.Errorf("furnishing %+v in %q is dressed %q, not a furniture kind: %w", f, c.Name, f.Dressing, ErrCastlePlanInvalid)
			}
		}
	}
	gaps := map[castlePair][]castleRun{}
	for _, d := range p.Doors {
		a, okA := named[d.A]
		b, okB := named[d.B]
		if !okA || !okB || a == b {
			return nil, fmt.Errorf("door %q–%q at %+v names no two cells of the plan: %w", d.A, d.B, d.At, ErrCastlePlanInvalid)
		}
		edge, ok := sharedEdge(p.Cells[a], p.Cells[b])
		gap, on := edge.gapOf(d)
		if !ok || !on {
			return nil, fmt.Errorf("door %q–%q at %+v: its gap is not on the edge they share: %w", d.A, d.B, d.At, ErrCastlePlanInvalid)
		}
		pair := castlePair{min(a, b), max(a, b)}
		gaps[pair] = append(gaps[pair], gap)
	}
	return gaps, nil
}

// castleLine is a line cells' edges lie on: vertical at x = At when Vertical,
// else horizontal at y = At.
type castleLine struct {
	Vertical bool
	At       float64
}

// castleRun is a stretch along a line, From to To.
type castleRun struct{ From, To float64 }

// castleEdge is the stretch of a line two cells share.
type castleEdge struct {
	castleLine
	castleRun
}

// sharedEdge is the edge cells a and b share, if they touch along more than a
// point.
func sharedEdge(a, b CastleCell) (castleEdge, bool) {
	overlap := func(a0, a1, b0, b1 float64) (castleRun, bool) {
		lo, hi := max(a0, b0), min(a1, b1)
		return castleRun{From: lo, To: hi}, hi > lo
	}
	if a.X+a.W == b.X || b.X+b.W == a.X {
		at := max(a.X, b.X)
		if run, ok := overlap(a.Y, a.Y+a.H, b.Y, b.Y+b.H); ok {
			return castleEdge{castleLine{Vertical: true, At: at}, run}, true
		}
	}
	if a.Y+a.H == b.Y || b.Y+b.H == a.Y {
		at := max(a.Y, b.Y)
		if run, ok := overlap(a.X, a.X+a.W, b.X, b.X+b.W); ok {
			return castleEdge{castleLine{At: at}, run}, true
		}
	}
	return castleEdge{}, false
}

// gapOf is the door's gap along the edge's line, and whether the door stands
// on the line with its gap wholly on the edge.
func (e castleEdge) gapOf(d CastleDoor) (castleRun, bool) {
	on, along := d.At.Y, d.At.X
	if e.Vertical {
		on, along = d.At.X, d.At.Y
	}
	gap := castleRun{From: along - CastleDoorWidth/2, To: along + CastleDoorWidth/2}
	return gap, on == e.At && gap.From >= e.From && gap.To <= e.To
}

// less is the edge's runs left once the gaps are cut from it, in order.
func (e castleEdge) less(gaps []castleRun) []castleRun {
	runs := []castleRun{e.castleRun}
	for _, g := range gaps {
		var cut []castleRun
		for _, r := range runs {
			if g.From > r.From {
				cut = append(cut, castleRun{From: r.From, To: min(r.To, g.From)})
			}
			if g.To < r.To {
				cut = append(cut, castleRun{From: max(r.From, g.To), To: r.To})
			}
		}
		runs = cut
	}
	return runs
}

// mergeRuns is the runs sorted along their line, each that touches or
// overlaps the next joined with it.
func mergeRuns(runs []castleRun) []castleRun {
	slices.SortFunc(runs, func(a, b castleRun) int { return cmp.Compare(a.From, b.From) })
	var merged []castleRun
	for _, r := range runs {
		if n := len(merged); n > 0 && r.From <= merged[n-1].To {
			merged[n-1].To = max(merged[n-1].To, r.To)
			continue
		}
		merged = append(merged, r)
	}
	return merged
}

// wall is the run of the line walled: CastleWallThickness across, straddling
// the line, dressed `wall`.
func (l castleLine) wall(r castleRun) FieldObstacle {
	half := CastleWallThickness / 2.0
	if l.Vertical {
		return FieldObstacle{X: l.At - half, Y: r.From, W: CastleWallThickness, H: r.To - r.From, Dressing: components.WallDressingWall}
	}
	return FieldObstacle{X: r.From, Y: l.At - half, W: r.To - r.From, H: CastleWallThickness, Dressing: components.WallDressingWall}
}

// Arrivals is every point a player is set down on this floor: its Entries,
// then each stair hall's arrival, CastleStairArrivalDrop south of its stair.
func (p CastleFloorPlan) Arrivals() []FieldPoint {
	arrivals := slices.Clone(p.Entries)
	for _, c := range p.Cells {
		if c.Stair != nil {
			arrivals = append(arrivals, c.Stair.offset(0, CastleStairArrivalDrop))
		}
	}
	return arrivals
}

/**
* Stamp is the floor as a stamp named name, laid at the origin with LayStamps:
* its keep-outs, its cells' posts as spawn points and elite posts as elite
* spawn points, each route a patrol rolling from the place's table, its
* chests and its lore objects. Decor stays on the plan, for the golden
* (§K R60). A plan whose walls cannot be derived is KeepOuts' error.
**/
func (p CastleFloorPlan) Stamp(name string) (FieldStamp, error) {
	rects, err := p.KeepOuts()
	if err != nil {
		return FieldStamp{}, fmt.Errorf("castle floor %q: %w", name, err)
	}
	piece := FieldLayout{Obstacles: rects}
	for _, c := range p.Cells {
		piece.SpawnPoints = append(piece.SpawnPoints, c.Posts...)
		piece.EliteSpawnPoints = append(piece.EliteSpawnPoints, c.ElitePosts...)
		if len(c.Route) > 0 {
			piece.Patrols = append(piece.Patrols, FieldPatrol{Route: slices.Clone(c.Route)})
		}
		if c.Chest != nil {
			piece.Chests = append(piece.Chests, *c.Chest)
		}
		piece.LoreObjects = append(piece.LoreObjects, c.Lore...)
		if c.Boss != nil {
			piece.Bosses = append(piece.Bosses, *c.Boss)
		}
	}
	return FieldStamp{Name: name, Piece: piece}, nil
}
