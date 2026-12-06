package game

import (
	"fmt"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-94CK3 §B R10–R14, D8. I-94CK3-1.

// wallsOf is the plan's keep-outs dressed `wall`.
func wallsOf(t *testing.T, plan CastleFloorPlan) []FieldObstacle {
	t.Helper()
	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	var walls []FieldObstacle
	for _, r := range rects {
		if r.Dressing == components.WallDressingWall {
			walls = append(walls, r)
		}
	}
	return walls
}

// Two cells side by side with one door: the edge they share is walled from
// end to end less a 120 px gap round the door, once though both cells see it,
// and nothing stands on the bounds.
func TestCastleFloorPlan_KeepOuts_WallsASharedEdgeOnceLessItsDoorGap(t *testing.T) {
	plan := CastleFloorPlan{
		Width: 800, Height: 400,
		Cells: []CastleCell{
			{Name: "west", Kind: CastleCellRoom, X: 0, Y: 0, W: 400, H: 400},
			{Name: "east", Kind: CastleCellRoom, X: 400, Y: 0, W: 400, H: 400},
		},
		Doors: []CastleDoor{{A: "west", B: "east", At: FieldPoint{X: 400, Y: 160}}},
	}

	assert.ElementsMatch(t, []FieldObstacle{
		{X: 390, Y: 0, W: 20, H: 100, Dressing: components.WallDressingWall},
		{X: 390, Y: 220, W: 20, H: 180, Dressing: components.WallDressingWall},
	}, wallsOf(t, plan))
}

// Two cells stacked against one tall cell: the two walls on the tall cell's
// side lie on one line and touch, so they stand as one rect.
func TestCastleFloorPlan_KeepOuts_MergesCollinearTouchingWalls(t *testing.T) {
	plan := CastleFloorPlan{
		Width: 800, Height: 800,
		Cells: []CastleCell{
			{Name: "north", Kind: CastleCellRoom, X: 0, Y: 0, W: 400, H: 400},
			{Name: "south", Kind: CastleCellRoom, X: 0, Y: 400, W: 400, H: 400},
			{Name: "tall", Kind: CastleCellHall, X: 400, Y: 0, W: 400, H: 800},
		},
	}

	assert.ElementsMatch(t, []FieldObstacle{
		{X: 390, Y: 0, W: 20, H: 800, Dressing: components.WallDressingWall},
		{X: 0, Y: 390, W: 400, H: 20, Dressing: components.WallDressingWall},
	}, wallsOf(t, plan))
}

// castleBoxes is the rects as boxes, for the flood fill.
func castleBoxes(rects []FieldObstacle) []box {
	boxes := make([]box, len(rects))
	for i, r := range rects {
		boxes[i] = obstacleBox(r)
	}
	return boxes
}

// A T: one cell across the top, two below it, no doors. A player standing in
// any of the three, walked on a 10 px grid, never gets out of it.
func TestCastleFloorPlan_KeepOuts_LeavesNoGapAtATJunction(t *testing.T) {
	plan := CastleFloorPlan{
		Width: 800, Height: 800,
		Cells: []CastleCell{
			{Name: "top", Kind: CastleCellHall, X: 0, Y: 0, W: 800, H: 400},
			{Name: "left", Kind: CastleCellRoom, X: 0, Y: 400, W: 400, H: 400},
			{Name: "right", Kind: CastleCellRoom, X: 400, Y: 400, W: 400, H: 400},
		},
	}
	rects, err := plan.KeepOuts()
	require.NoError(t, err)

	foot := box{X: 20, Y: 20, W: 760, H: 760}
	for _, c := range plan.Cells {
		cell := box{X: c.X, Y: c.Y, W: c.W, H: c.H}
		reached := reachableWithin(point{x: c.X + c.W/2, y: c.Y + c.H/2}, foot, castleBoxes(rects), reachCell)
		require.NotEmpty(t, reached, "%s", c.Name)
		for _, p := range reached {
			require.True(t, cell.contains(p.x, p.y), "a player in %s slips out to %+v", c.Name, p)
		}
	}
}

// A hall's pillars stand as 40 × 40 rects round their centres dressed
// `pillar`, its furnishings as laid, each in its own kind: every rect the plan
// derives names its dressing.
func TestCastleFloorPlan_KeepOuts_StandsPillarsAndFurnishingsEachDressed(t *testing.T) {
	plan := CastleFloorPlan{
		Width: 800, Height: 400,
		Cells: []CastleCell{
			{
				Name: "hall", Kind: CastleCellHall, X: 0, Y: 0, W: 600, H: 400,
				Pillars:     []FieldPoint{{X: 200, Y: 120}},
				Furnishings: []FieldObstacle{{X: 240, Y: 240, W: 240, H: 60, Dressing: components.WallDressingLongTable}},
			},
			{Name: "side", Kind: CastleCellRoom, X: 600, Y: 0, W: 200, H: 400},
		},
		Doors: []CastleDoor{{A: "hall", B: "side", At: FieldPoint{X: 600, Y: 200}}},
	}

	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	assert.Contains(t, rects, FieldObstacle{X: 180, Y: 100, W: 40, H: 40, Dressing: components.WallDressingPillar})
	assert.Contains(t, rects, FieldObstacle{X: 240, Y: 240, W: 240, H: 60, Dressing: components.WallDressingLongTable})
	assert.Len(t, rects, 4, "two wall runs, a pillar and a table")
	for _, r := range rects {
		assert.NotEmpty(t, r.Dressing, "%+v names no dressing", r)
	}
}

// A plain room's few pieces stand as keep-outs of their own kinds (FS-94CK3
// §Change: Owner review 2026-12-06, OR8): a bench, an armour stand, a weapon
// rack, a bed, a cradle and a map table, each reused from the castle's baked
// dressing, so each collides.
func TestCastleFloorPlan_KeepOuts_StandsThePlainRoomPieces(t *testing.T) {
	kinds := []components.WallDressing{
		components.WallDressingBench, components.WallDressingArmourStand, components.WallDressingWeaponRack,
		components.WallDressingBed, components.WallDressingCradle, components.WallDressingMapTable,
	}
	plan := sampleCastlePlan()
	for i, kind := range kinds {
		plan.Cells[3].Furnishings = append(plan.Cells[3].Furnishings, FieldObstacle{X: 160 + float64(i)*40, Y: 760, W: 20, H: 20, Dressing: kind})
	}

	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	for _, kind := range kinds {
		assert.True(t, slices.ContainsFunc(rects, func(r FieldObstacle) bool { return r.Dressing == kind }), "%s stands as a keep-out", kind)
	}
}

// A plan whose walls cannot be derived as drawn is refused, never stood with
// a door silently walled up or a rect the client cannot dress.
func TestCastleFloorPlan_KeepOuts_RefusesAPlanThatCannotStand(t *testing.T) {
	cells := func() []CastleCell {
		return []CastleCell{
			{Name: "west", Kind: CastleCellRoom, X: 0, Y: 0, W: 400, H: 400},
			{Name: "east", Kind: CastleCellRoom, X: 400, Y: 0, W: 400, H: 400},
		}
	}
	furnished := func(kind components.WallDressing) []CastleCell {
		c := cells()
		c[0].Furnishings = []FieldObstacle{{X: 100, Y: 100, W: 80, H: 40, Dressing: kind}}
		return c
	}
	// two cells named room: a door hall–room checked on hall's south edge must
	// not also cut hall's east edge, so the plan is refused as ambiguous
	twinNames := CastleFloorPlan{
		Width: 800, Height: 800,
		Cells: []CastleCell{
			{Name: "hall", Kind: CastleCellHall, X: 0, Y: 0, W: 400, H: 400},
			{Name: "room", Kind: CastleCellRoom, X: 400, Y: 0, W: 400, H: 400},
			{Name: "room", Kind: CastleCellRoom, X: 0, Y: 400, W: 400, H: 400},
			{Name: "far", Kind: CastleCellRoom, X: 400, Y: 400, W: 400, H: 400},
		},
		Doors: []CastleDoor{{A: "hall", B: "room", At: FieldPoint{X: 200, Y: 400}}},
	}

	for name, plan := range map[string]CastleFloorPlan{
		"a door naming a cell the plan lacks":   {Cells: cells(), Doors: []CastleDoor{{A: "west", B: "cellar", At: FieldPoint{X: 400, Y: 200}}}},
		"a door off its cells' shared edge":     {Cells: cells(), Doors: []CastleDoor{{A: "west", B: "east", At: FieldPoint{X: 200, Y: 200}}}},
		"a door gap running past the edge":      {Cells: cells(), Doors: []CastleDoor{{A: "west", B: "east", At: FieldPoint{X: 400, Y: 380}}}},
		"two cells of one name":                 twinNames,
		"a furnishing with no dressing kind":    {Cells: furnished(components.WallDressingNone)},
		"a furnishing dressed as water":         {Cells: furnished(components.WallDressingWater)},
		"a furnishing dressed as a wall":        {Cells: furnished(components.WallDressingWall)},
		"a furnishing dressed as a pillar":      {Cells: furnished(components.WallDressingPillar)},
		"a furnishing of a kind no one dresses": {Cells: furnished("long_tabel")},
	} {
		if plan.Width == 0 {
			plan.Width, plan.Height = 800, 400
		}
		_, err := plan.KeepOuts()
		assert.ErrorIs(t, err, ErrCastlePlanInvalid, name)
	}

	for _, kind := range []components.WallDressing{
		components.WallDressingLongTable, components.WallDressingHighTable, components.WallDressingAltarDais,
		components.WallDressingBookcase, components.WallDressingReadingTable, components.WallDressingThrone,
	} {
		_, err := CastleFloorPlan{Width: 800, Height: 400, Cells: furnished(kind)}.KeepOuts()
		assert.NoError(t, err, "a furnishing dressed %q stands", kind)
	}
}

// A floor's arrivals are its entries' and each stair hall's, 200 px south of
// its stair gate.
func TestCastleFloorPlan_Arrivals_AreItsEntriesAndEachStairsLanding(t *testing.T) {
	plan := CastleFloorPlan{
		Cells: []CastleCell{
			{Name: "hall", Kind: CastleCellHall},
			{Name: "up", Kind: CastleCellStairHall, Stair: &FieldPoint{X: 2200, Y: 100}},
		},
		Entries: []FieldPoint{{X: 1200, Y: 1580}},
	}

	assert.Equal(t, []FieldPoint{{X: 1200, Y: 1580}, {X: 2200, Y: 300}}, plan.Arrivals())
}

/**
* The plan checks (FS-94CK3 §B R10, R12–R14): every castle floor's test holds
* its plan to them. Each hands back what it found wrong, one line each, so a
* failing floor names its fault; none means the plan passes.
**/

// sampleCastlePlan is a small plan that passes every check, fresh per call so
// a case may break one thing in it: a pillared hall and a stair hall on top, a
// corridor with a patrol below them, a room and a sealed store at the bottom.
func sampleCastlePlan() CastleFloorPlan {
	return CastleFloorPlan{
		Width: 1200, Height: 800,
		Cells: []CastleCell{
			{
				Name: "hall", Kind: CastleCellHall, X: 0, Y: 0, W: 800, H: 400,
				Pillars:     []FieldPoint{{X: 600, Y: 120}},
				Furnishings: []FieldObstacle{{X: 440, Y: 260, W: 240, H: 60, Dressing: components.WallDressingLongTable}},
				Posts:       []FieldPoint{{X: 200, Y: 200}},
				Lore:        []FieldLoreObject{{Key: "a_tapestry", At: FieldPoint{X: 100, Y: 100}}},
				Decor:       []CastleDecor{{Kind: "banner", At: FieldPoint{X: 300, Y: 40}}},
			},
			{Name: "stair", Kind: CastleCellStairHall, X: 800, Y: 0, W: 400, H: 400, Stair: &FieldPoint{X: 1000, Y: 40}},
			{
				Name: "corridor", Kind: CastleCellCorridor, X: 0, Y: 400, W: 1200, H: 200,
				Route: []FieldPoint{{X: 100, Y: 500}, {X: 500, Y: 500}},
			},
			{
				Name: "room", Kind: CastleCellRoom, X: 0, Y: 600, W: 800, H: 200,
				ElitePosts: []FieldPoint{{X: 600, Y: 700}},
				Chest:      &FieldPoint{X: 100, Y: 700},
			},
			{Name: "store", Kind: CastleCellSealed, X: 800, Y: 600, W: 400, H: 200},
		},
		Doors: []CastleDoor{
			{A: "hall", B: "stair", At: FieldPoint{X: 800, Y: 200}},
			{A: "hall", B: "corridor", At: FieldPoint{X: 400, Y: 400}},
			{A: "corridor", B: "room", At: FieldPoint{X: 400, Y: 600}},
		},
	}
}

// castleTilingProblems is where the plan's cells fail to tile its bounds
// exactly: a cell off the 40 px grid or outside the bounds, two cells
// overlapping, or ground no cell covers. R10, R12.
func castleTilingProblems(plan CastleFloorPlan) []string {
	var problems []string
	bounds := box{W: plan.Width, H: plan.Height}
	covered := 0.0
	for i, c := range plan.Cells {
		cell := box{X: c.X, Y: c.Y, W: c.W, H: c.H}
		for _, v := range []float64{c.X, c.Y, c.W, c.H} {
			if math.Mod(v, CastleGrid) != 0 {
				problems = append(problems, fmt.Sprintf("cell %q at %+v is off the %d px grid", c.Name, cell, CastleGrid))
				break
			}
		}
		if c.W <= 0 || c.H <= 0 || c.X < 0 || c.Y < 0 || c.X+c.W > plan.Width || c.Y+c.H > plan.Height {
			problems = append(problems, fmt.Sprintf("cell %q at %+v is not inside the bounds %+v", c.Name, cell, bounds))
		}
		for _, o := range plan.Cells[i+1:] {
			if cell.overlaps(box{X: o.X, Y: o.Y, W: o.W, H: o.H}) {
				problems = append(problems, fmt.Sprintf("cells %q and %q overlap", c.Name, o.Name))
			}
		}
		covered += c.W * c.H
	}
	// cells inside the bounds that overlap nowhere tile them exactly when
	// their areas add up to the bounds'
	if covered != plan.Width*plan.Height {
		problems = append(problems, fmt.Sprintf("the cells cover %.0f px² of the bounds' %.0f", covered, plan.Width*plan.Height))
	}
	return problems
}

func TestCastleTilingProblems_RejectsAGapAndAnOverlap(t *testing.T) {
	assert.Empty(t, castleTilingProblems(sampleCastlePlan()), "the sample plan tiles")

	gap := sampleCastlePlan()
	gap.Cells[3].W = 760 // the room stops 40 px short of the store
	// each break below keeps the cells' areas summing to the bounds', so it
	// trips its own rule and not the coverage one
	overlap := sampleCastlePlan()
	overlap.Cells[4].X = 760 // the store slides 40 px into the room
	offGrid := sampleCastlePlan()
	offGrid.Cells[3].W, offGrid.Cells[4].X, offGrid.Cells[4].W = 780, 780, 420
	outside := sampleCastlePlan()
	outside.Cells[4].X = 840 // the store slides 40 px past the east bound

	for name, c := range map[string]struct {
		plan CastleFloorPlan
		rule string
	}{
		"a gap":                  {gap, "the cells cover"},
		"an overlap":             {overlap, "overlap"},
		"a cell off the grid":    {offGrid, "off the 40 px grid"},
		"a cell past the bounds": {outside, "not inside the bounds"},
	} {
		assertOnlyCastleRule(t, castleTilingProblems(c.plan), c.rule, name)
	}
}

// assertOnlyCastleRule is a plan check's problems held to the one rule a case
// breaks: at least one, and each naming rule, so a case proves its rule fires
// on its own and not by tripping another.
func assertOnlyCastleRule(t *testing.T, problems []string, rule, name string) {
	t.Helper()
	if assert.NotEmpty(t, problems, "%s: no problem found", name) {
		for _, p := range problems {
			assert.Contains(t, p, rule, "%s trips another rule", name)
		}
	}
}

// castleStairNorthBand is the most a stair hall's stair gate stands south of
// its north edge and still stands against its north wall, px: the FS's stairs
// stand 100 px south of it (§F R27).
const castleStairNorthBand = 120

// castleCellProblems is where a cell breaks its kind's rule: a name missing
// or taken twice, a corridor wider than CastleCorridorMaxSide both ways, a
// stair hall with no stair, its stair or arrival outside it or its stair not
// against its north wall (castleStairNorthBand), a stair in a cell not a
// stair hall, pillars outside a hall, furnishings in a stair hall or a
// sealed cell or not wholly inside their own cell, a sealed cell holding
// anything. R10; a room or a corridor stands furniture too (FS-94CK3 §Change:
// Owner review 2026-12-06), its stair halls kept clear for the stair.
func castleCellProblems(plan CastleFloorPlan) []string {
	var problems []string
	named := map[string]bool{}
	for _, c := range plan.Cells {
		cell := box{X: c.X, Y: c.Y, W: c.W, H: c.H}
		if c.Name == "" || named[c.Name] {
			problems = append(problems, fmt.Sprintf("the cell at %+v is unnamed or its name %q is taken", cell, c.Name))
		}
		named[c.Name] = true

		if c.Kind == CastleCellCorridor && min(c.W, c.H) > CastleCorridorMaxSide {
			problems = append(problems, fmt.Sprintf("corridor %q is %.0f × %.0f, wider than %d px both ways", c.Name, c.W, c.H, CastleCorridorMaxSide))
		}
		switch {
		case c.Kind == CastleCellStairHall && c.Stair == nil:
			problems = append(problems, fmt.Sprintf("stair hall %q has no stair", c.Name))
		case c.Kind == CastleCellStairHall:
			arrival := c.Stair.offset(0, CastleStairArrivalDrop)
			if !cell.contains(c.Stair.X, c.Stair.Y) || !cell.contains(arrival.X, arrival.Y) {
				problems = append(problems, fmt.Sprintf("stair hall %q: its stair %+v or arrival %+v stands outside it", c.Name, *c.Stair, arrival))
			}
			if c.Stair.Y-c.Y > castleStairNorthBand {
				problems = append(problems, fmt.Sprintf("stair hall %q: its stair %+v stands %.0f px from its north edge, not against its north wall", c.Name, *c.Stair, c.Stair.Y-c.Y))
			}
		case c.Stair != nil:
			problems = append(problems, fmt.Sprintf("%s %q has a stair, and only a stair hall may", c.Kind, c.Name))
		}
		if c.Kind != CastleCellHall && len(c.Pillars) > 0 {
			problems = append(problems, fmt.Sprintf("%s %q stands pillars, and only a hall may", c.Kind, c.Name))
		}
		if (c.Kind == CastleCellStairHall || c.Kind == CastleCellSealed) && len(c.Furnishings) > 0 {
			problems = append(problems, fmt.Sprintf("%s %q stands furnishings, and a stair hall or a sealed cell may not", c.Kind, c.Name))
		}
		for _, f := range c.Furnishings {
			if f.X < c.X || f.Y < c.Y || f.X+f.W > c.X+c.W || f.Y+f.H > c.Y+c.H {
				problems = append(problems, fmt.Sprintf("%s %q: its furnishing %+v is not wholly inside it", c.Kind, c.Name, f))
			}
		}
		holds := len(c.Posts) + len(c.ElitePosts) + len(c.Route) + len(c.Lore) + len(c.Decor)
		if c.Kind == CastleCellSealed && (holds > 0 || c.Chest != nil) {
			problems = append(problems, fmt.Sprintf("sealed cell %q holds what no one can reach", c.Name))
		}
	}
	return problems
}

func TestCastleCellProblems_RejectsACellBreakingItsKind(t *testing.T) {
	assert.Empty(t, castleCellProblems(sampleCastlePlan()), "the sample plan's cells keep their kinds")

	breaks := map[string]struct {
		breakIt func(p *CastleFloorPlan)
		rule    string
	}{
		"an unnamed cell":            {func(p *CastleFloorPlan) { p.Cells[3].Name = "" }, "unnamed or its name"},
		"a name taken twice":         {func(p *CastleFloorPlan) { p.Cells[3].Name = "hall" }, "unnamed or its name"},
		"a wide corridor":            {func(p *CastleFloorPlan) { p.Cells[2].H = 440 }, "wider than 400 px both ways"},
		"a stair hall with no stair": {func(p *CastleFloorPlan) { p.Cells[1].Stair = nil }, "has no stair"},
		"a stair arriving outside":   {func(p *CastleFloorPlan) { p.Cells[1].H = 200 }, "stands outside it"}, // its arrival lands past its south edge
		"a stair off its north wall": {func(p *CastleFloorPlan) { p.Cells[1].Stair = &FieldPoint{X: 1000, Y: 160} }, "against its north wall"},
		"a stair in a room":          {func(p *CastleFloorPlan) { p.Cells[3].Stair = &FieldPoint{X: 400, Y: 620} }, "only a stair hall may"},
		"pillars outside a hall":     {func(p *CastleFloorPlan) { p.Cells[3].Pillars = []FieldPoint{{X: 200, Y: 700}} }, "only a hall may"},
		"furniture in a stair hall": {func(p *CastleFloorPlan) {
			p.Cells[1].Furnishings = []FieldObstacle{{X: 880, Y: 280, W: 240, H: 60, Dressing: components.WallDressingLongTable}}
		}, "a stair hall or a sealed cell may not"},
		"furniture past its cell": {func(p *CastleFloorPlan) {
			p.Cells[3].Furnishings = []FieldObstacle{{X: 680, Y: 640, W: 240, H: 60, Dressing: components.WallDressingLongTable}}
		}, "not wholly inside it"},
		"a sealed cell holding a chest": {func(p *CastleFloorPlan) {
			p.Cells[4].Chest = &FieldPoint{X: 1000, Y: 700}
		}, "holds what no one can reach"},
	}
	for name, c := range breaks {
		plan := sampleCastlePlan()
		c.breakIt(&plan)
		assertOnlyCastleRule(t, castleCellProblems(plan), c.rule, name)
	}

	atTheBound := sampleCastlePlan()
	atTheBound.Cells[2].H = CastleCorridorMaxSide
	assert.Empty(t, castleCellProblems(atTheBound), "a corridor 400 px across is narrow enough")

	furnished := sampleCastlePlan()
	furnished.Cells[3].Furnishings = []FieldObstacle{{X: 160, Y: 640, W: 240, H: 60, Dressing: components.WallDressingLongTable}}
	furnished.Cells[2].Furnishings = []FieldObstacle{{X: 720, Y: 440, W: 200, H: 40, Dressing: components.WallDressingBookcase}}
	assert.Empty(t, castleCellProblems(furnished), "a room and a corridor may stand furniture")
}

// castleFloodProblems is where a flood fill on the 40 px grid, from each of
// the plan's arrivals, inside its bounds less PlayerRadius, through its
// derived keep-outs, misses a cell that is not sealed or reaches one that is.
// A plan whose walls cannot be derived is one problem. R12; also the
// reachability origins of R14.
func castleFloodProblems(plan CastleFloorPlan) []string {
	rects, err := plan.KeepOuts()
	if err != nil {
		return []string{err.Error()}
	}
	arrivals := plan.Arrivals()
	if len(arrivals) == 0 {
		return []string{"the plan has no arrival to flood from"}
	}

	var problems []string
	for _, at := range arrivals {
		reached := castleReachedFrom(plan, rects, at)
		if len(reached) == 0 {
			problems = append(problems, fmt.Sprintf("the arrival %+v stands where no player fits", at))
			continue
		}
		for _, c := range plan.Cells {
			if in, sealed := castleCellReached(c, reached), c.Kind == CastleCellSealed; in == sealed {
				problems = append(problems, fmt.Sprintf("from the arrival %+v, %s %q is reached: %t", at, c.Kind, c.Name, in))
			}
		}
	}
	return problems
}

// castleReachedFrom is every point of the 40 px grid a player set down at
// the arrival walks to, inside the plan's bounds less PlayerRadius, through
// its keep-outs.
func castleReachedFrom(plan CastleFloorPlan, rects []FieldObstacle, arrival FieldPoint) []point {
	r := constants.PlayerRadius
	foot := box{X: r, Y: r, W: plan.Width - 2*r, H: plan.Height - 2*r}
	return reachableWithin(point{x: arrival.X, y: arrival.Y}, foot, castleBoxes(rects), CastleGrid)
}

// castleCellReached is whether a reached point stands inside the cell; a
// point on a cell's edge is in a doorway, in neither cell.
func castleCellReached(c CastleCell, reached []point) bool {
	return slices.ContainsFunc(reached, func(p point) bool {
		return p.x > c.X && p.x < c.X+c.W && p.y > c.Y && p.y < c.Y+c.H
	})
}

func TestCastleFloodProblems_RejectsADoorlessRoomAndAReachableSealedCell(t *testing.T) {
	assert.Empty(t, castleFloodProblems(sampleCastlePlan()), "the sample plan floods")

	doorless := sampleCastlePlan()
	doorless.Doors = doorless.Doors[:2] // the room loses its only door
	opened := sampleCastlePlan()
	opened.Doors = append(opened.Doors, CastleDoor{A: "corridor", B: "store", At: FieldPoint{X: 1000, Y: 600}})
	noArrival := sampleCastlePlan()
	noArrival.Cells[1].Stair = nil

	for name, plan := range map[string]CastleFloorPlan{
		"a room with no door": doorless, "a sealed cell with a door": opened, "a floor with no arrival": noArrival,
	} {
		assert.NotEmpty(t, castleFloodProblems(plan), name)
	}
}

// castleBudgetProblems is the plan's keep-outs counted against its budget
// (R13: 120 a castle floor), the count logged either way; a problem when it
// is over, or when its walls cannot be derived.
func castleBudgetProblems(t *testing.T, plan CastleFloorPlan, budget int) []string {
	t.Helper()
	rects, err := plan.KeepOuts()
	if err != nil {
		return []string{err.Error()}
	}
	t.Logf("%d keep-out rects of a budget of %d", len(rects), budget)
	if len(rects) > budget {
		return []string{fmt.Sprintf("%d keep-out rects, over the budget of %d", len(rects), budget)}
	}
	return nil
}

func TestCastleBudgetProblems_RejectsAPlanOverItsBudget(t *testing.T) {
	// the sample stands nine rects: seven wall runs, a pillar and a table
	assert.Empty(t, castleBudgetProblems(t, sampleCastlePlan(), 9), "at its budget")
	assert.NotEmpty(t, castleBudgetProblems(t, sampleCastlePlan(), 8), "one over its budget")
}

// castleArrivalClearance is how far every spawn entry stands from an arrival
// on a castle floor, px (R14).
const castleArrivalClearance = 400

// castleFurnitureDoorClearance is how far a room's or a corridor's furniture
// stands from a door gap, px (FS-94CK3 §Change: Owner review 2026-12-06, OR9):
// the ground before a door kept clear, not only the doorway itself. A hall's
// furniture is R14's, clear of the doorway (OR10 leaves it as it stands).
const castleFurnitureDoorClearance = 80

/**
* castleClearanceProblems is where the plan's placements crowd (R14): a post
* nearer a keep-out than PlayerRadius + 20 px; a patrol route, walked as its
* closed loop, nearer one than that (so it crosses a wall only through a door
* gap); a post, route point, chest, lore object or piece of decor in a
* doorway, the ground a player stands on passing a door gap; a chest, lore
* object or piece of decor on a patrol route; a post or a route within
* castleArrivalClearance of an arrival; a post, route point or chest outside
* the bounds, or in a cell that is sealed or that no arrival's flood reaches
* (R10), or a chest not on open ground (standing in a keep-out; a post or route
* is held clear of every keep-out by the margin already); a furnishing over a
* doorway, or over a lore object or a piece of decor; a room's or a
* corridor's furnishing within castleFurnitureDoorClearance of a door gap. A
* plan whose walls cannot be derived is one problem.
**/
func castleClearanceProblems(plan CastleFloorPlan) []string {
	rects, err := plan.KeepOuts()
	if err != nil {
		return []string{err.Error()}
	}
	margin := constants.PlayerRadius + 20
	walls := castleBoxes(rects)
	doorways := castleDoorways(plan)
	doorGaps := castleDoorGaps(plan, castleFurnitureDoorClearance)
	arrivals := plan.Arrivals()

	var problems []string
	crowd := func(format string, args ...any) { problems = append(problems, fmt.Sprintf(format, args...)) }
	inDoorway := func(what string, at FieldPoint) {
		if slices.ContainsFunc(doorways, func(d box) bool { return d.contains(at.X, at.Y) }) {
			crowd("%s %+v stands in a doorway", what, at)
		}
	}
	nearArrival := func(what string, dist func(FieldPoint) float64) {
		for _, a := range arrivals {
			if dist(a) < castleArrivalClearance {
				crowd("%s is within %d px of the arrival %+v", what, castleArrivalClearance, a)
			}
		}
	}

	var reached []point
	for _, a := range arrivals {
		reached = append(reached, castleReachedFrom(plan, rects, a)...)
	}
	standsIn := func(what string, at FieldPoint) {
		if !(box{W: plan.Width, H: plan.Height}).contains(at.X, at.Y) {
			crowd("%s %+v stands outside the bounds", what, at)
			return
		}
		i := slices.IndexFunc(plan.Cells, func(c CastleCell) bool {
			return (box{X: c.X, Y: c.Y, W: c.W, H: c.H}).contains(at.X, at.Y)
		})
		if i < 0 {
			crowd("%s %+v stands in no cell", what, at)
			return
		}
		if c := plan.Cells[i]; c.Kind == CastleCellSealed || !castleCellReached(c, reached) {
			crowd("%s %+v stands in %q, a sealed or unreached cell", what, at, c.Name)
		}
	}

	var routes [][2]FieldPoint
	for _, c := range plan.Cells {
		for i, from := range c.Route {
			routes = append(routes, [2]FieldPoint{from, c.Route[(i+1)%len(c.Route)]})
		}
	}
	for _, c := range plan.Cells {
		for _, post := range slices.Concat(c.Posts, c.ElitePosts) {
			what := fmt.Sprintf("%q's post", c.Name)
			for _, w := range walls {
				if w.distanceTo(post.X, post.Y) < margin {
					crowd("%s %+v is within %.0f px of the keep-out %+v", what, post, margin, w)
				}
			}
			inDoorway(what, post)
			standsIn(what, post)
			nearArrival(fmt.Sprintf("%s %+v", what, post), func(a FieldPoint) float64 { return math.Hypot(a.X-post.X, a.Y-post.Y) })
		}
		for i, from := range c.Route {
			to := c.Route[(i+1)%len(c.Route)]
			what := fmt.Sprintf("%q's route %+v→%+v", c.Name, from, to)
			for _, w := range walls {
				if w.distanceToSegment(from.X, from.Y, to.X, to.Y) < margin {
					crowd("%s comes within %.0f px of the keep-out %+v", what, margin, w)
				}
			}
			inDoorway(fmt.Sprintf("%q's route point", c.Name), from)
			standsIn(fmt.Sprintf("%q's route point", c.Name), from)
			nearArrival(what, func(a FieldPoint) float64 { return pointToSegment(a.X, a.Y, from.X, from.Y, to.X, to.Y) })
		}

		for _, f := range c.Furnishings {
			furniture := box{X: f.X, Y: f.Y, W: f.W, H: f.H}
			if slices.ContainsFunc(doorways, furniture.overlaps) {
				crowd("%q's furnishing %+v stands over a doorway", c.Name, f)
			} else if c.Kind != CastleCellHall && slices.ContainsFunc(doorGaps, furniture.overlaps) {
				crowd("%q's furnishing %+v stands within %d px of a door gap", c.Name, f, castleFurnitureDoorClearance)
			}
			for _, l := range c.Lore {
				if furniture.contains(l.At.X, l.At.Y) {
					crowd("%q's furnishing %+v stands over the lore object %q", c.Name, f, l.Key)
				}
			}
			for _, d := range c.Decor {
				if furniture.contains(d.At.X, d.At.Y) {
					crowd("%q's furnishing %+v stands over its %s", c.Name, f, d.Kind)
				}
			}
		}

		var still []FieldPoint
		if c.Chest != nil {
			chest := *c.Chest
			what := fmt.Sprintf("%q's chest", c.Name)
			standsIn(what, chest)
			if slices.ContainsFunc(walls, func(w box) bool { return w.contains(chest.X, chest.Y) }) {
				crowd("%s %+v is not on open ground: it stands in a keep-out", what, chest)
			}
			still = append(still, chest)
		}
		for _, l := range c.Lore {
			still = append(still, l.At)
		}
		for _, f := range c.Decor {
			still = append(still, f.At)
		}
		for _, at := range still {
			what := fmt.Sprintf("%q's chest, lore object or decor", c.Name)
			inDoorway(what, at)
			for _, r := range routes {
				if pointToSegment(at.X, at.Y, r[0].X, r[0].Y, r[1].X, r[1].Y) < margin {
					crowd("%s %+v stands on the route %+v→%+v", what, at, r[0], r[1])
				}
			}
		}
	}
	return problems
}

// castleDoorways is the ground a player stands on passing each door: the gap
// along its edge, CastleWallThickness and a body either side across it.
func castleDoorways(plan CastleFloorPlan) []box {
	return castleDoorBoxes(plan, CastleDoorWidth/2.0, CastleWallThickness/2.0+constants.PlayerRadius)
}

// castleDoorGaps is each door's gap, CastleDoorWidth along its edge and
// CastleWallThickness across, grown by `by` on every side.
func castleDoorGaps(plan CastleFloorPlan, by float64) []box {
	return castleDoorBoxes(plan, CastleDoorWidth/2.0+by, CastleWallThickness/2.0+by)
}

// castleDoorBoxes is a box round each door's middle, `along` either side of
// it on its edge and `across` either side of the edge.
func castleDoorBoxes(plan CastleFloorPlan, along, across float64) []box {
	cells := make(map[string]CastleCell, len(plan.Cells))
	for _, c := range plan.Cells {
		cells[c.Name] = c
	}
	var doorways []box
	for _, d := range plan.Doors {
		edge, ok := sharedEdge(cells[d.A], cells[d.B])
		if !ok {
			continue
		}
		doorway := box{X: d.At.X - along, Y: d.At.Y - across, W: 2 * along, H: 2 * across}
		if edge.Vertical {
			doorway = box{X: d.At.X - across, Y: d.At.Y - along, W: 2 * across, H: 2 * along}
		}
		doorways = append(doorways, doorway)
	}
	return doorways
}

func TestCastleClearanceProblems_RejectsEachCrowdedPlacement(t *testing.T) {
	assert.Empty(t, castleClearanceProblems(sampleCastlePlan()), "the sample plan's placements stand clear")

	const (
		nearRect    = "px of the keep-out"
		inDoorway   = "in a doorway"
		onRoute     = "stands on the route"
		nearArrival = "px of the arrival"
		pastBounds  = "outside the bounds"
		unreached   = "a sealed or unreached cell"
		offGround   = "not on open ground"
		overDoor    = "stands over a doorway"
		byDoor      = "px of a door gap"
		overLore    = "stands over the lore object"
	)
	breaks := map[string]struct {
		breakIt func(p *CastleFloorPlan)
		rule    string
	}{
		"a post against a wall":     {func(p *CastleFloorPlan) { p.Cells[0].Posts = []FieldPoint{{X: 200, Y: 370}} }, nearRect},
		"an elite post by a pillar": {func(p *CastleFloorPlan) { p.Cells[0].ElitePosts = []FieldPoint{{X: 600, Y: 170}} }, nearRect},
		"a route through a wall": {func(p *CastleFloorPlan) {
			p.Cells[2].Route = []FieldPoint{{X: 100, Y: 500}, {X: 200, Y: 700}}
		}, nearRect},
		"a route point in a doorway": {func(p *CastleFloorPlan) {
			p.Cells[2].Route = []FieldPoint{{X: 400, Y: 480}, {X: 400, Y: 580}}
		}, inDoorway},
		"a chest in a door gap": {func(p *CastleFloorPlan) { p.Cells[3].Chest = &FieldPoint{X: 420, Y: 610} }, inDoorway},
		"lore in a doorway":     {func(p *CastleFloorPlan) { p.Cells[0].Lore[0].At = FieldPoint{X: 780, Y: 200} }, inDoorway},
		"decor on the route": {func(p *CastleFloorPlan) {
			p.Cells[2].Decor = []CastleDecor{{Kind: "rug", At: FieldPoint{X: 300, Y: 510}}}
		}, onRoute},
		"a post near the arrival": {func(p *CastleFloorPlan) { p.Cells[0].Posts = []FieldPoint{{X: 640, Y: 200}} }, nearArrival},
		"a route near the arrival": {func(p *CastleFloorPlan) {
			p.Cells[2].Route = []FieldPoint{{X: 100, Y: 500}, {X: 900, Y: 500}}
		}, nearArrival},
		// each below is listed on a cell that may hold it, so only where it
		// stands is wrong
		"a post in the sealed store": {func(p *CastleFloorPlan) {
			p.Cells[0].Posts = append(p.Cells[0].Posts, FieldPoint{X: 1000, Y: 700})
		}, unreached},
		"an elite post in the sealed store": {func(p *CastleFloorPlan) { p.Cells[3].ElitePosts = []FieldPoint{{X: 1000, Y: 700}} }, unreached},
		"a post past the bounds": {func(p *CastleFloorPlan) {
			p.Cells[0].Posts = append(p.Cells[0].Posts, FieldPoint{X: 1500, Y: 200})
		}, pastBounds},
		"a chest in the sealed store": {func(p *CastleFloorPlan) { p.Cells[3].Chest = &FieldPoint{X: 1000, Y: 720} }, unreached},
		// (a route into a sealed cell crosses a wall, the margin's to refuse)
		"a route point past the bounds": {func(p *CastleFloorPlan) {
			p.Cells[2].Route = []FieldPoint{{X: 100, Y: 500}, {X: -100, Y: 500}}
		}, pastBounds},
		"a chest under the table": {func(p *CastleFloorPlan) { p.Cells[0].Chest = &FieldPoint{X: 560, Y: 290} }, offGround},
		"a bookcase over a door gap": {func(p *CastleFloorPlan) {
			p.Cells[2].Furnishings = []FieldObstacle{{X: 450, Y: 540, W: 240, H: 40, Dressing: components.WallDressingBookcase}}
		}, overDoor},
		// a plain room's piece keeps castleFurnitureDoorClearance from a gap,
		// clear of the doorway itself but not of the ground before it (OR9)
		"a bench beside a door gap": {func(p *CastleFloorPlan) {
			p.Cells[2].Furnishings = []FieldObstacle{{X: 500, Y: 560, W: 120, H: 20, Dressing: components.WallDressingBench}}
		}, byDoor},
		"a bookcase over the lore": {func(p *CastleFloorPlan) {
			p.Cells[0].Furnishings = append(p.Cells[0].Furnishings, FieldObstacle{X: 40, Y: 80, W: 200, H: 40, Dressing: components.WallDressingBookcase})
		}, overLore},
	}
	for name, c := range breaks {
		plan := sampleCastlePlan()
		c.breakIt(&plan)
		assertOnlyCastleRule(t, castleClearanceProblems(plan), c.rule, name)
	}
}

// A floor plan stamps as its keep-outs and what its cells place: posts as
// spawn points, elite posts as elite spawn points, each route a patrol rolling
// from the place's table, chests, lore objects. Its decor stays on the
// plan, for the golden.
func TestCastleFloorPlan_Stamp_CarriesItsKeepOutsAndPlacements(t *testing.T) {
	plan := sampleCastlePlan()
	rects, err := plan.KeepOuts()
	require.NoError(t, err)

	stamp, err := plan.Stamp("sample floor")
	require.NoError(t, err)

	assert.Equal(t, FieldStamp{Name: "sample floor", Piece: FieldLayout{
		Obstacles:        rects,
		SpawnPoints:      []FieldPoint{{X: 200, Y: 200}},
		EliteSpawnPoints: []FieldPoint{{X: 600, Y: 700}},
		Patrols:          []FieldPatrol{{Route: []FieldPoint{{X: 100, Y: 500}, {X: 500, Y: 500}}}},
		Chests:           []FieldPoint{{X: 100, Y: 700}},
		LoreObjects:      []FieldLoreObject{{Key: "a_tapestry", At: FieldPoint{X: 100, Y: 100}}},
	}}, stamp)

	plan.Doors[0].A = "cellar"
	_, err = plan.Stamp("sample floor")
	assert.ErrorIs(t, err, ErrCastlePlanInvalid, "a plan that cannot stand stamps nothing")
}
