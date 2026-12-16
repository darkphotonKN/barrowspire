package game

import (
	"maps"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-R1SG7 §A R1–R5, §C R9–R16, §D R17–R19, §E R20. I-R1SG7-4. The north
// gate and the crossing with the Sands: §B R6, I-R1SG7-5.

// ainVeshanLayoutOf is the town's hand-laid layout, which never fails to build.
func ainVeshanLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := AinVeshan().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// The place's data: `ain_veshan`, 3200 × 2400, its one gate the north gate
// to the Sands (§B R6), its reachability origin that gate's arrival; a town, not a hunting ground: an empty creature table, no
// level band, no factors, and nothing in its layout that spawns or holds
// loot. Registered with the other field places, so a pod builds it at boot.
// R1–R5.
func TestAinVeshan_IsBuiltAtBootWithNoSpawns(t *testing.T) {
	town := AinVeshan()

	assert.Equal(t, FieldID("ain_veshan"), town.ID, "the id the client and the wire use")
	assert.Equal(t, FieldAinVeshan, town.ID)
	assert.Equal(t, constants.AinVeshanMapWidth, town.Width)
	assert.Equal(t, constants.AinVeshanMapHeight, town.Height)
	assert.Equal(t, 3200.0, town.Width)
	assert.Equal(t, 2400.0, town.Height)
	assert.True(t, slices.ContainsFunc(FieldPlaces(), func(p FieldPlace) bool { return p.ID == FieldAinVeshan }), "built at boot with the other field places")

	assert.Len(t, town.Gates, 1, "the north gate only (§B R6)")
	assert.Empty(t, town.HubGate, "no road home (R5)")
	assert.Equal(t, FieldPoint{X: 1600, Y: 240}, town.Origin, "reached from the north gate's arrival (§B R6)")
	assert.Equal(t, town.Origin, town.homeArrival())

	assert.Empty(t, town.Creatures, "an empty creature table")
	assert.Empty(t, town.EliteCreatures)
	assert.Zero(t, town.MinLevel, "no level band")
	assert.Zero(t, town.MaxLevel)
	assert.Zero(t, town.StatFactor, "no stat factor")
	assert.Zero(t, town.DropFactor, "no drop factor")
	assert.Zero(t, town.ChestRestockDelay, "no chests")

	layout := ainVeshanLayoutOf(t)
	assert.Empty(t, layout.SpawnPoints, "no spawn point")
	assert.Empty(t, layout.EliteSpawnPoints, "no elite spawn point")
	assert.Empty(t, layout.Camps, "no camp")
	assert.Empty(t, layout.Patrols, "no patrol")
	assert.Empty(t, layout.Bosses, "no boss point")
	assert.Empty(t, layout.Dormant, "no dormant slot")
	assert.Empty(t, layout.Chests, "no chest")
	assert.Empty(t, layout.PersonalContainers, "no personal container")
	assert.Empty(t, layout.Roads, "roadless")
}

// The town's one gate, the north gate at (1600, 60) on its north edge, to the
// Sands: its arrival (1600, 240), the reachability origin, outside its range
// and on open ground, the gate on open ground too; no hut within
// buildingGateClearance of either (FS-6J5F3 R29); and the pod's gate check
// passing with both sides of the pair. §B R6; FS-JMQ16 R4.
func TestAinVeshan_TheNorthGateLeadsToTheSands(t *testing.T) {
	town := AinVeshan()
	layout := ainVeshanLayoutOf(t)

	require.Len(t, town.Gates, 1)
	assert.Equal(t, FieldGate{
		At: FieldPoint{X: 1600, Y: 60}, Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldAshmarSands), Arrival: FieldPoint{X: 1600, Y: 240},
	}, town.Gates[0])
	north := town.Gates[0]
	assert.Equal(t, town.Origin, north.Arrival, "the arrival is the origin every placement floods from")
	assert.Greater(t, math.Hypot(north.Arrival.X-north.At.X, north.Arrival.Y-north.At.Y), north.Range, "arriving is not standing at the gate")
	assert.False(t, insideObstacle(layout, north.At.X, north.At.Y), "the gate stands on open ground")
	assert.False(t, insideObstacle(layout, north.Arrival.X, north.Arrival.Y), "nobody arrives inside a keep-out")
	for _, hut := range layout.Buildings {
		for _, at := range []FieldPoint{north.At, north.Arrival} {
			assert.GreaterOrEqual(t, footOf(hut).distanceTo(at.X, at.Y), float64(buildingGateClearance), "%s by %+v", hut.Name, at)
		}
	}

	require.NoError(t, CheckFieldGates(FieldPlaces()), "the pair passes the boot check (FS-JMQ16 R4)")
}

// The Sands' cleft gate and the town's north gate are one pair: a body
// crossing Sands -> town -> Sands is the very body, its bag and its XP with
// it, its journey going on unsettled, set down at each side's arrival point.
// §B R6; FS-JMQ16 §B R8.
func TestAinVeshan_ACrossingFromTheSandsAndBack(t *testing.T) {
	built := builtFields(t, []FieldPlace{AshmarSands(), AinVeshan()})
	sands, town := built[0], built[1]
	memberID := visitor(t, sands, fieldWren)
	body := delverEntity(t, sands, memberID)
	began := sands.journeys[memberID].ID
	held := inventory(t, sands, body.ID).ItemIDs
	xp := experienceOf(t, sands, memberID)

	journey := cross(t, sands, town, memberID)
	assert.Same(t, body, delverEntity(t, town, memberID), "the same body, not a copy")
	assert.Equal(t, began, journey.ID, "the journey goes on: nothing settled")
	assert.Equal(t, held, inventory(t, town, body.ID).ItemIDs, "the bag comes along")
	assert.Equal(t, xp, experienceOf(t, town, memberID), "and the XP")
	x, y := positionOf(t, body)
	assert.Equal(t, FieldPoint{X: 1600, Y: 240}, FieldPoint{X: x, Y: y}, "set down at the town's north arrival")

	journey = cross(t, town, sands, memberID)
	assert.Same(t, body, delverEntity(t, sands, memberID))
	assert.Equal(t, began, journey.ID)
	x, y = positionOf(t, body)
	assert.Equal(t, FieldPoint{X: 5240, Y: 3980}, FieldPoint{X: x, Y: y}, "set down in the cleft's mouth")
}

// Every entry comes from a placed stamp, the channel run and the plot each laid
// more than once; two calls lay equal maps, and changing one leaves the next
// as it was, so two channels hold equal, unshared layouts. R3.
func TestAinVeshan_LayoutIsLaidFromStamps(t *testing.T) {
	first := ainVeshanLayoutOf(t)
	assert.Equal(t, LayStamps(ainVeshanStamps()), first, "every entry comes from a placed stamp")
	assert.Equal(t, first, ainVeshanLayoutOf(t), "two calls lay the same map")

	laid := map[string]int{}
	for _, placed := range ainVeshanStamps() {
		laid[placed.Stamp.Name]++
	}
	assert.Equal(t, 2, laid[veshanChannelRun(-1).Name], "a channel run each side")
	assert.Equal(t, 4, laid[stampVeshanPlot.Name], "four plots")

	first.Obstacles[0].X = -1
	first.Ground[0].X = -1
	first.LoreObjects[0].At.X = -1
	first.Residents[0].X = -1
	first.Buildings[0].X = -1
	first.Dressing[0].At.X = -1
	assert.Equal(t, LayStamps(ainVeshanStamps()), ainVeshanLayoutOf(t), "the map data is not shared with a caller")
}

// obstaclesOf is a layout's keep-outs of one kind.
func obstaclesOf(layout FieldLayout, kind components.WallDressing) []FieldObstacle {
	var found []FieldObstacle
	for _, o := range layout.Obstacles {
		if o.Dressing == kind {
			found = append(found, o)
		}
	}
	return found
}

// The keep-outs: one fountain at the plaza's centre, one shrine, one shaft and
// one dovecote at their points; about 16 palms; the rest `water`, every one
// inside the map and none unkinded. R10.
func TestAinVeshan_LaysItsKeepOutsByKind(t *testing.T) {
	layout := ainVeshanLayoutOf(t)

	assert.Equal(t, []FieldObstacle{{X: 1500, Y: 1100, W: 200, H: 200, Dressing: components.WallDressingFountain}},
		obstaclesOf(layout, components.WallDressingFountain), "the fountain, the plaza's centre")
	assert.Equal(t, []FieldObstacle{{X: 1540, Y: 910, W: 120, H: 70, Dressing: components.WallDressingShrine}},
		obstaclesOf(layout, components.WallDressingShrine), "Veshani's shrine")
	assert.Equal(t, []FieldObstacle{{X: 1300, Y: 1360, W: 80, H: 80, Dressing: components.WallDressingShaft}},
		obstaclesOf(layout, components.WallDressingShaft), "the dry shaft")
	assert.Equal(t, []FieldObstacle{{X: 2640, Y: 1150, W: 60, H: 60, Dressing: components.WallDressingDovecote}},
		obstaclesOf(layout, components.WallDressingDovecote), "the dovecote")

	palms := obstaclesOf(layout, components.WallDressingPalm)
	assert.InDelta(t, 16, len(palms), 2, "about 16 date palms")
	for _, p := range palms {
		assert.Equal(t, 40.0, p.W, "the Sands' palm")
		assert.Equal(t, 40.0, p.H)
	}

	townKinds := []components.WallDressing{
		components.WallDressingFountain, components.WallDressingShrine, components.WallDressingShaft,
		components.WallDressingDovecote, components.WallDressingWater, components.WallDressingPalm,
	}
	for _, o := range layout.Obstacles {
		assert.Contains(t, townKinds, o.Dressing, "keep-out %+v of a town kind", o)
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= constants.AinVeshanMapWidth && o.Y+o.H <= constants.AinVeshanMapHeight,
			"keep-out %+v inside the map", o)
	}
}

// Two channel runs, one west and one east of the plaza, each a chain of 40 px
// wide `water` keep-outs leaving the plaza's edge at about y 1180–1220 and
// broken by at least one 120 px crossing gap on its way out. R10.
func TestAinVeshan_TwoChannelRunsWithCrossingGaps(t *testing.T) {
	water := obstaclesOf(ainVeshanLayoutOf(t), components.WallDressingWater)
	for _, w := range water {
		assert.Equal(t, 40.0, math.Min(w.W, w.H), "a channel is 40 px wide: %+v", w)
	}

	plaza := veshanPlaza
	for _, side := range []struct {
		name  string
		edge  float64
		onRun func(FieldObstacle) bool
	}{
		{"west", plaza.X, func(o FieldObstacle) bool { return o.X+o.W <= plaza.X }},
		{"east", plaza.X + plaza.W, func(o FieldObstacle) bool { return o.X >= plaza.X+plaza.W }},
	} {
		t.Run(side.name, func(t *testing.T) {
			// the run's line out of the plaza: its keep-outs crossing y 1200
			var line []FieldObstacle
			for _, w := range water {
				if side.onRun(w) && w.Y < 1200 && w.Y+w.H > 1200 && w.W > w.H {
					line = append(line, w)
				}
			}
			require.NotEmpty(t, line, "a run leaves the plaza")
			slices.SortFunc(line, func(a, b FieldObstacle) int {
				return int(math.Abs(a.X+a.W/2-side.edge) - math.Abs(b.X+b.W/2-side.edge))
			})
			first := line[0]
			assert.True(t, first.X == side.edge || first.X+first.W == side.edge, "the run leaves the plaza's edge: %+v", first)
			assert.InDelta(t, 1180, first.Y, 20, "at about y 1180–1220")

			gap := 0.0
			for i := 1; i < len(line); i++ {
				a, b := line[i-1], line[i]
				gap = math.Max(gap, math.Max(b.X-(a.X+a.W), a.X-(b.X+b.W)))
			}
			assert.GreaterOrEqual(t, gap, 120.0, "a crossing gap of at least 120 px")
		})
	}
}

// One `paving` plaza, 720 × 600 at the map's middle, and four `tilled` plots,
// two each side, each 520 × 360; nothing else. No other field lays a ground
// patch, and a built channel makes no entity of one. R9, R11, R12.
func TestAinVeshan_LaysThePlazaAndFourPlotsAsGround(t *testing.T) {
	layout := ainVeshanLayoutOf(t)

	assert.Equal(t, []FieldGroundPatch{
		{X: 1240, Y: 900, W: 720, H: 600, Look: FieldGroundPaving},
		{X: 200, Y: 700, W: 520, H: 360, Look: FieldGroundTilled},
		{X: 200, Y: 1340, W: 520, H: 360, Look: FieldGroundTilled},
		{X: 2480, Y: 700, W: 520, H: 360, Look: FieldGroundTilled},
		{X: 2480, Y: 1340, W: 520, H: 360, Look: FieldGroundTilled},
	}, layout.Ground)
	plaza := layout.Ground[0]
	assert.Equal(t, FieldPoint{X: 1600, Y: 1200}, FieldPoint{X: plaza.X + plaza.W/2, Y: plaza.Y + plaza.H/2}, "the map's middle")

	for id, laid := range laidOutPlaces(t) {
		if id != FieldAinVeshan {
			assert.Empty(t, laid.layout.Ground, "%s lays no ground patch", id)
		}
	}

	place := AinVeshan()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, layout)
	built := 0
	for _, building := range layout.Buildings {
		built += len(buildingWalls(building))
	}
	assert.Len(t, field.EntityManager.GetAllEntities(), len(layout.Obstacles)+built+len(layout.LoreObjects)+len(layout.Residents)+len(place.Gates),
		"a wall per keep-out and hut wall, a lore piece per lore object, a body per resident, a gate per gate: nothing for a ground patch")
}

// Seven 240 × 240 huts at their sites, no furnishing in any, each door cut by
// the hub's own cut in the face looking at the plaza, Old Yessa's and Master
// Ferrand's among them. R13.
func TestAinVeshan_SevenHutsTheirDoorsFacingThePlaza(t *testing.T) {
	huts := ainVeshanLayoutOf(t).Buildings
	require.Len(t, huts, 7)

	sites := []struct {
		at   FieldPoint
		face hubDoorFace
	}{
		{FieldPoint{X: 880, Y: 760}, hubDoorEast}, {FieldPoint{X: 2080, Y: 760}, hubDoorWest},
		{FieldPoint{X: 880, Y: 1340}, hubDoorEast}, {FieldPoint{X: 2080, Y: 1340}, hubDoorWest},
		{FieldPoint{X: 1180, Y: 1640}, hubDoorNorth}, {FieldPoint{X: 1780, Y: 1640}, hubDoorNorth},
		{FieldPoint{X: 1960, Y: 360}, hubDoorSouth},
	}
	plaza := box{X: veshanPlaza.X, Y: veshanPlaza.Y, W: veshanPlaza.W, H: veshanPlaza.H}
	for i, hut := range huts {
		assert.Equal(t, box{X: sites[i].at.X, Y: sites[i].at.Y, W: 240, H: 240}, footOf(hut), "%s on its site", hut.Name)
		assert.Equal(t, sites[i].face, hut.DoorFace, "%s's door face", hut.Name)
		assert.Empty(t, hut.Furnishings, "no furnishing walls (FS-6J5F3 R23)")

		gap, face, ok := doorGapOf(buildingBoxes(hut))
		require.True(t, ok, "%s has one door gap", hut.Name)
		assert.Equal(t, hut.DoorFace, face, "%s is cut in its door face", hut.Name)
		ground := doorGround(hut)
		door := FieldPoint{X: gap.X + gap.W/2, Y: gap.Y + gap.H/2}
		out := FieldPoint{X: ground.X + ground.W/2, Y: ground.Y + ground.H/2}
		centre := FieldPoint{X: plaza.X + plaza.W/2, Y: plaza.Y + plaza.H/2}
		assert.Less(t, math.Hypot(out.X-centre.X, out.Y-centre.Y), math.Hypot(door.X-centre.X, door.Y-centre.Y),
			"%s's door looks toward the plaza", hut.Name)
	}
	assert.Equal(t, "Old Yessa's hut", huts[0].Name)
	assert.Equal(t, "Master Ferrand's hut", huts[1].Name)
}

// The five residents of R17's table, talk-only, at their points; Old Yessa and
// Master Ferrand inside their huts. R17.
func TestAinVeshan_HoldsItsFiveResidents(t *testing.T) {
	layout := ainVeshanLayoutOf(t)

	assert.Equal(t, []FixedResident{
		{ID: "tamsa", Name: "Tamsa", Appearance: "spring_keeper", X: 1740, Y: 1200},
		{ID: "kemmat", Name: "Kemmat", Appearance: "ochre_robe", X: 1430, Y: 1400},
		{ID: "ferrand", Name: "Master Ferrand", Appearance: "slate_trousers", X: 2210, Y: 880},
		{ID: "yessa", Name: "Old Yessa", Appearance: "indigo_robe", X: 990, Y: 880},
		{ID: "nim", Name: "Nim", Appearance: "sand_robe", X: 2600, Y: 1270},
	}, layout.Residents)

	huts := layout.Buildings
	assert.True(t, footOf(huts[0]).contains(990, 880), "Old Yessa stands in her hut")
	assert.True(t, footOf(huts[1]).contains(2210, 880), "Master Ferrand stands in his")
}

// The six lore objects of R20's table at their points, the births ledger in
// Old Yessa's hut and the chart in Master Ferrand's. R20.
func TestAinVeshan_LaysItsSixLoreObjects(t *testing.T) {
	layout := ainVeshanLayoutOf(t)

	assert.Equal(t, []FieldLoreObject{
		{Key: "veshan_fountain_inscription", At: FieldPoint{X: 1600, Y: 1330}},
		{Key: "veshan_shrine", At: FieldPoint{X: 1600, Y: 1020}},
		{Key: "veshan_dry_shaft", At: FieldPoint{X: 1340, Y: 1470}},
		{Key: "veshan_births_ledger", At: FieldPoint{X: 1055, Y: 880}},
		{Key: "veshan_chart", At: FieldPoint{X: 2145, Y: 880}},
		{Key: "veshan_dovecote", At: FieldPoint{X: 2670, Y: 1250}},
	}, layout.LoreObjects)

	huts := layout.Buildings
	assert.True(t, footOf(huts[0]).contains(1055, 880), "the ledger in Old Yessa's hut")
	assert.True(t, footOf(huts[1]).contains(2145, 880), "the chart in Master Ferrand's")
}

// The dressing: crops over the plots, reeds along the channels, scrub at the
// rim; at most 120 entries, every one inside the map. The keep-outs: at most
// the wall budget, which the built world (hut walls counted) keeps too
// (TestFieldPlaces_EachWorldKeepsItsWallBudget). R14, R16.
func TestAinVeshan_DressingAndWallsWithinTheirBudgets(t *testing.T) {
	layout := ainVeshanLayoutOf(t)

	assert.Equal(t, 120, AinVeshanWallBudget)
	assert.Equal(t, 120, AinVeshanDressingBudget)
	assert.Equal(t, AinVeshanWallBudget, fieldWallBudgets[FieldAinVeshan], "declared in fieldWallBudgets")
	assert.LessOrEqual(t, len(layout.Dressing), AinVeshanDressingBudget, "the dressing budget")

	looks := map[FieldDressingLook]int{}
	for _, d := range layout.Dressing {
		assert.True(t, d.At.X >= 0 && d.At.Y >= 0 && d.At.X <= constants.AinVeshanMapWidth && d.At.Y <= constants.AinVeshanMapHeight,
			"dressing %+v inside the map", d)
		looks[d.Look]++
	}
	assert.Equal(t, []FieldDressingLook{FieldDressingCrops, FieldDressingReeds, FieldDressingScrub},
		slices.Sorted(maps.Keys(looks)), "the town's looks only")

	for _, plot := range layout.Ground[1:] {
		crops := 0
		for _, d := range layout.Dressing {
			if d.Look == FieldDressingCrops && (box{X: plot.X, Y: plot.Y, W: plot.W, H: plot.H}).contains(d.At.X, d.At.Y) {
				crops++
			}
		}
		assert.Positive(t, crops, "crops in rows over the plot at (%.0f, %.0f)", plot.X, plot.Y)
	}
}

// From the origin (1600, 240), by a 40 px flood fill with the keep-outs and
// hut walls blocked, every lore object, every resident, every hut door and
// every plot is reachable on foot; inside a hut, from its door. R16.
func TestAinVeshan_EverythingReachableFromTheOrigin(t *testing.T) {
	layout := ainVeshanLayoutOf(t)
	walkable := walkableFrom(AinVeshan(), layout, floodCell)
	require.NotEmpty(t, walkable, "the origin stands on open ground")
	near := func(at FieldPoint, within float64) bool {
		return slices.ContainsFunc(walkable, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= within })
	}

	for _, object := range layout.LoreObjects {
		assert.True(t, near(object.At, constants.DefaultInteractableRange), "the lore object %s", object.Key)
	}
	for _, r := range layout.Residents {
		assert.True(t, near(FieldPoint{X: r.X, Y: r.Y}, constants.NPCInteractRange), "%s", r.Name)
	}
	for _, hut := range layout.Buildings {
		ground := doorGround(hut)
		assert.True(t, near(FieldPoint{X: ground.X + ground.W/2, Y: ground.Y + ground.H/2}, floodCell), "%s's door", hut.Name)
	}
	for _, plot := range layout.Ground[1:] {
		assert.True(t, near(FieldPoint{X: plot.X + plot.W/2, Y: plot.Y + plot.H/2}, floodCell), "the plot at (%.0f, %.0f)", plot.X, plot.Y)
	}
}

// Every point of the plaza within 60 px of the fountain's rect is open ground:
// no keep-out but the fountain's own, and no hut wall, stands on the ring, so
// the fountain is walked all round. R16.
func TestAinVeshan_TheFountainsRingIsOpen(t *testing.T) {
	layout := ainVeshanLayoutOf(t)
	fountains := obstaclesOf(layout, components.WallDressingFountain)
	require.Len(t, fountains, 1)
	f := fountains[0]
	ring := box{X: f.X - veshanFountainRing, Y: f.Y - veshanFountainRing, W: f.W + 2*veshanFountainRing, H: f.H + 2*veshanFountainRing}

	for _, w := range layoutWalls(layout) {
		if w == obstacleBox(f) {
			continue
		}
		assert.False(t, ring.overlaps(w), "the wall %+v stands on the fountain's ring", w)
	}
}
