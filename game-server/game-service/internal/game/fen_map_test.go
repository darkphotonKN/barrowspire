package game

import (
	"encoding/json"
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-T1V3G §A R1–R10, §F R36, R37. I-T1V3G-1.

// fenLayoutOf is the Fen's hand-laid layout, which never fails to build.
func fenLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := ForlornFen().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// builtFen is a channel of the Fen, not started: the test is the only thing
// ticking it.
func builtFen(t *testing.T) (*Session, FieldPlace) {
	t.Helper()
	return builtFenWith(t, chestsOnly)
}

// builtFenWith is builtFen with each chest point's sack-share draw taken from
// kindRand.
func builtFenWith(t *testing.T, kindRand lootRand) (*Session, FieldPlace) {
	t.Helper()

	place := ForlornFen()
	fen := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	fen.containerKindRand = kindRand
	fen.InitialFieldMapObjects(place, fenLayoutOf(t))
	return fen, place
}

// seatAt seats a fresh player at p and returns their id.
func seatAt(s *Session, p FieldPoint) uuid.UUID {
	playerID := uuid.New()
	s.AddPlayerAt(playerID, types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 5}, "", p.X, p.Y)
	return playerID
}

func velocityOf(e *ecs.Entity) *components.VelocityComponent {
	vc, _ := e.GetComponent(ecs.ComponentTypeVelocity)
	return vc.(*components.VelocityComponent)
}

// fenCell is the Fen's flood fill grid, 20 px, as R8 samples it.
const fenCell = 20

// fenGround is the Fen's open ground on a 20 px grid: every sample a player's
// body fits on (PlayerRadius clear of every keep-out, inside the movement
// clamp), and those of them reached on foot from the arrival point.
func fenGround(t *testing.T) (open, reached map[point]bool) {
	t.Helper()

	layout := fenLayoutOf(t)
	walls := make([]box, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		walls = append(walls, obstacleBox(o))
	}
	r := constants.PlayerRadius
	inside := func(p point) bool {
		return p.x >= r && p.y >= r && p.x <= constants.FenMapWidth-r && p.y <= constants.FenMapHeight-r
	}

	open = map[point]bool{}
	for x := 0.0; x <= constants.FenMapWidth; x += fenCell {
		for y := 0.0; y <= constants.FenMapHeight; y += fenCell {
			if p := (point{x: x, y: y}); inside(p) && walkerFits(p, walls) {
				open[p] = true
			}
		}
	}

	start := point{x: fenArrival.X, y: fenArrival.Y}
	require.True(t, open[start], "the arrival point is a sample of open ground")
	reached = map[point]bool{start: true}
	queue := []point{start}
	for len(queue) > 0 {
		p := queue[0]
		queue = queue[1:]
		for _, step := range [4]point{{x: fenCell}, {x: -fenCell}, {y: fenCell}, {y: -fenCell}} {
			next := point{x: p.x + step.x, y: p.y + step.y}
			if open[next] && !reached[next] {
				reached[next] = true
				queue = append(queue, next)
			}
		}
	}
	return open, reached
}

// reachedNear is true when some reached sample lies within within of at.
func reachedNear(reached map[point]bool, at FieldPoint, within float64) bool {
	for p := range reached {
		if math.Hypot(p.x-at.X, p.y-at.Y) <= within {
			return true
		}
	}
	return false
}

// The place's data: 4 000 x 3 200, hanging off the hub's west gate, its
// standard points ghost 0.6 and drowned zombie 0.4, its elite points the mire
// lurker alone, levels 8–12 at the field
// stat factor, drop 0.5, its own 60 s respawn, barrow elite names, standard
// points rolled and chests restocking at 300 s. R1, R3, R10–R13, R17.
func TestForlornFen_IsTheSwampWestOfTheHub(t *testing.T) {
	fen := ForlornFen()

	assert.Equal(t, FieldID("forlorn_fen"), fen.ID, "the id the client and the wire use")
	assert.Equal(t, 4000.0, fen.Width)
	assert.Equal(t, 3200.0, fen.Height)
	assert.Equal(t, constants.FenMapWidth, fen.Width)
	assert.Equal(t, constants.FenMapHeight, fen.Height)
	assert.Equal(t, components.GateDestinationFen, fen.HubGate, "entered from the hub's west gate")
	assert.Equal(t, components.GateDestination("fen"), components.GateDestinationFen)

	assert.Equal(t, []FieldCreature{
		{Archetype: components.MonsterArchetypeGhost, Weight: 0.6},
		{Archetype: components.MonsterArchetypeDrownedZombie, Weight: 0.4},
	}, fen.Creatures)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeMireLurker}}, fen.EliteCreatures)
	assert.Equal(t, 8, fen.MinLevel)
	assert.Equal(t, 12, fen.MaxLevel)
	assert.Equal(t, FieldStatFactor, fen.StatFactor)
	assert.Equal(t, 0.5, fen.DropFactor)
	assert.Equal(t, 60.0, fen.RespawnDelay, "the Fen's own respawn, not the shared 45 s")
	assert.Equal(t, ElitePrefixes, fen.ElitePrefixes)
	assert.Equal(t, FieldEliteRolled, fen.StandardElites)
	assert.Equal(t, 300.0, fen.ChestRestockDelay)
}

// The entrance is on the east edge at its vertical middle, facing the hub's
// west gate; a player arrives 140 px in, beyond its range, clear of every
// wall by PlayerRadius. R3.
func TestForlornFen_EntranceOnTheEastEdgesMiddle(t *testing.T) {
	fen := ForlornFen()
	home := homeGate(fen)

	require.Len(t, fen.Gates, 1, "the road home is its only gate")
	assert.Greater(t, home.At.X, fen.Width*0.95, "the entrance is on the east edge")
	assert.Equal(t, fen.Height/2, home.At.Y, "at the edge's vertical middle")
	assert.Equal(t, constants.FieldEntranceRange, home.Range)

	assert.Equal(t, 140.0, home.At.X-home.Arrival.X, "the arrival is 140 px inward")
	assert.Equal(t, home.At.Y, home.Arrival.Y)
	assert.Greater(t, math.Hypot(home.Arrival.X-home.At.X, home.Arrival.Y-home.At.Y), home.Range, "arriving is not standing at the entrance")
	assert.False(t, insideObstacle(fenLayoutOf(t), home.Arrival.X, home.Arrival.Y), "nobody arrives in the water")
	assert.False(t, insideObstacle(fenLayoutOf(t), home.At.X, home.At.Y), "the gate stands on the bank")
}

// Fixed, not generated: every call lays the Fen out the same, from its placed
// stamps, and a caller cannot change the map data through what it was handed.
// R2.
func TestForlornFen_LayoutIsFixedAndLaidFromStamps(t *testing.T) {
	first := fenLayoutOf(t)
	assert.Equal(t, first, fenLayoutOf(t), "two calls lay the same map")
	laid, _ := layFenStamps(fenStamps)
	assert.Equal(t, laid.Obstacles, first.Obstacles, "every keep-out comes from a placed stamp")
	assert.Equal(t, laid.EliteSpawnPoints, first.EliteSpawnPoints, "every elite point comes from a placed stamp")
	assert.Equal(t, laid.Chests, first.Chests, "every chest comes from a placed stamp")

	first.Obstacles[0].X = -1
	first.SpawnPoints[0].X = -1
	first.EliteSpawnPoints[0].X = -1
	first.Chests[0].X = -1
	first.Patrols[0].Route[0].X = -1

	again := fenLayoutOf(t)
	assert.NotEqual(t, -1.0, again.Obstacles[0].X, "the map data is not shared with a caller")
	assert.NotEqual(t, -1.0, again.SpawnPoints[0].X)
	assert.NotEqual(t, -1.0, again.EliteSpawnPoints[0].X)
	assert.NotEqual(t, -1.0, again.Chests[0].X)
	assert.NotEqual(t, -1.0, again.Patrols[0].Route[0].X)
}

// The keep-outs: with the hut's walls at most FenWallBudget (200), every one
// inside the map, bog
// water dressed `water`, the chapel ruin `ruin`, dead stands unkinded, and no
// other kind. R4, R7.
func TestForlornFen_KeepOutsWithinTheBudget(t *testing.T) {
	fen := ForlornFen()
	layout := fenLayoutOf(t)

	assert.Equal(t, 200, FenWallBudget)
	assert.LessOrEqual(t, len(layoutWalls(layout)), FenWallBudget, "the keep-outs and the hut's walls together")
	kinds := map[components.WallDressing]int{}
	for _, o := range layout.Obstacles {
		assert.True(t, o.W > 0 && o.H > 0, "keep-out %+v has a size", o)
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= fen.Width && o.Y+o.H <= fen.Height,
			"keep-out %+v inside the map", o)
		kinds[o.Dressing]++
	}
	assert.Positive(t, kinds[components.WallDressingWater], "bog water")
	assert.Positive(t, kinds[components.WallDressingRuin], "the chapel ruin")
	assert.Positive(t, kinds[components.WallDressingNone], "dead stands")
	assert.Len(t, kinds, 3, "water, ruin and stands only: %v", kinds)
	assert.Equal(t, "ruin", string(components.WallDressingRuin))
}

// No boardwalk strands a player: every open sample of the 20 px grid is
// reached on foot from the arrival point, and with it every spawn point,
// chest, lore object and the hut island's door side; every boardwalk
// strip's two ends open onto walkable ground, never onto water alone. R8.
func TestForlornFen_EverythingReachableFromTheArrival(t *testing.T) {
	layout := fenLayoutOf(t)
	open, reached := fenGround(t)

	for p := range open {
		if !reached[p] {
			t.Errorf("the open sample (%.0f, %.0f) is cut off from the arrival", p.x, p.y)
		}
	}

	// a sample within half a cell's diagonal is standing on the spot
	onTheSpot := fenCell * math.Sqrt2 / 2
	for _, p := range standingPoints(layout) {
		assert.True(t, reachedNear(reached, p, onTheSpot), "spawn point, route point or chest %+v", p)
	}
	for _, object := range layout.LoreObjects {
		assert.True(t, reachedNear(reached, object.At, constants.DefaultInteractableRange), "lore object %s", object.Key)
	}
	assert.True(t, reachedNear(reached, fenHutDoor, onTheSpot), "the hut island's door side")

	boardwalks := fenGroundDressing().Boardwalks
	require.NotEmpty(t, boardwalks)
	for _, b := range boardwalks {
		var ends [2]FieldPoint
		switch b.Axis {
		case "x":
			ends = [2]FieldPoint{{X: b.X - fenCell, Y: b.Y + b.H/2}, {X: b.X + b.W + fenCell, Y: b.Y + b.H/2}}
		case "y":
			ends = [2]FieldPoint{{X: b.X + b.W/2, Y: b.Y - fenCell}, {X: b.X + b.W/2, Y: b.Y + b.H + fenCell}}
		default:
			t.Fatalf("boardwalk %+v runs along no axis", b)
		}
		for _, end := range ends {
			assert.True(t, reachedNear(reached, end, onTheSpot), "boardwalk %+v ends at (%.0f, %.0f) on walkable ground", b, end.X, end.Y)
		}
		// the strip itself is open ground down its middle
		mid := FieldPoint{X: b.X + b.W/2, Y: b.Y + b.H/2}
		assert.True(t, reachedNear(reached, mid, onTheSpot), "boardwalk %+v is walkable", b)
	}
}

// Where the Fen's lurker pools lie, by region: the Sunken Graves (north), the
// Peat Cuts (south) and the chapel island (far west).
var fenLurkerRegions = map[string]box{
	"the Sunken Graves": {X: 1900, Y: 350, W: 1200, H: 650},
	"the Peat Cuts":     {X: 2100, Y: 2250, W: 1400, H: 700},
	"the chapel island": {X: 150, Y: 1250, W: 550, H: 700},
}

// 21 standard (24 less the three patrols) and 3 elite spawn points, one elite per lurker pool, and 4
// chests: every spawn point inside the map, clear of every wall by the body's
// radius, at least FenSpawnSpacing from every other and FenEntranceExclusion
// from the arrival, ResidentSpawnClearance from Mother Silt and 200 px from every lore
// object; every chest on open ground clear of every wall. R9.
func TestForlornFen_PopulationPointsKeepTheirClearances(t *testing.T) {
	fen := ForlornFen()
	layout := fenLayoutOf(t)

	require.Len(t, layout.SpawnPoints, 21, "24 less the three patrols (R35)")
	require.Len(t, layout.EliteSpawnPoints, 3)
	require.Len(t, layout.Chests, 4)

	for region, within := range fenLurkerRegions {
		n := 0
		for _, p := range layout.EliteSpawnPoints {
			if within.contains(p.X, p.Y) {
				n++
			}
		}
		assert.Equal(t, 1, n, "one elite point in %s", region)
	}

	spawns := append(append([]FieldPoint{}, layout.SpawnPoints...), layout.EliteSpawnPoints...)
	for i, p := range spawns {
		assert.True(t, p.X > 0 && p.Y > 0 && p.X < fen.Width && p.Y < fen.Height, "spawn point %+v inside the map", p)
		assert.False(t, insideObstacle(layout, p.X, p.Y), "spawn point %+v clear of every keep-out", p)
		assert.GreaterOrEqual(t, math.Hypot(p.X-fenArrival.X, p.Y-fenArrival.Y), FenEntranceExclusion,
			"spawn point %+v keeps clear of the arrival", p)
		assert.GreaterOrEqual(t, math.Hypot(p.X-fenHutSite.X, p.Y-fenHutSite.Y), constants.ResidentSpawnClearance,
			"spawn point %+v keeps clear of Mother Silt", p)
		for _, object := range layout.LoreObjects {
			assert.GreaterOrEqual(t, math.Hypot(p.X-object.At.X, p.Y-object.At.Y), 200.0,
				"spawn point %+v keeps clear of the lore object %s", p, object.Key)
		}
		for _, q := range spawns[i+1:] {
			assert.GreaterOrEqual(t, math.Hypot(p.X-q.X, p.Y-q.Y), FenSpawnSpacing, "spawn points %+v and %+v", p, q)
		}
	}
	for _, c := range layout.Chests {
		assert.False(t, insideObstacle(layout, c.X, c.Y), "chest %+v clear of every keep-out", c)
	}
}

// The Fen lays R32's eleven lore objects, by key, each on open ground outside
// the entrance's range (the placement rules over every field hold the rest:
// reach, key shape, uniqueness). R32; I-T1V3G-6.
func TestForlornFen_LaysItsElevenLoreObjects(t *testing.T) {
	layout := fenLayoutOf(t)

	keys := make([]string, 0, len(layout.LoreObjects))
	for _, object := range layout.LoreObjects {
		keys = append(keys, object.Key)
		for _, o := range layout.Obstacles {
			assert.False(t, obstacleBox(o).contains(object.At.X, object.At.Y), "%s stands inside the keep-out %+v", object.Key, o)
		}
		assert.Greater(t, math.Hypot(object.At.X-fenEntrance.X, object.At.Y-fenEntrance.Y), constants.FieldEntranceRange, "%s outside the entrance's range", object.Key)
	}
	assert.Equal(t, []string{
		"fen_waymark", "fen_ferry_post",
		"fen_grave_cutter", "fen_grave_small", "fen_grave_empty",
		"fen_cutters_tally", "fen_last_cut", "fen_kings_barrow", "fen_drowned_saint",
		"fen_chapel_lectern", "fen_chapel_bell",
	}, keys, "R32's eleven, the Landing's, the Sunken Graves', the Peat Cuts' and the chapel's")
}

// Every keep-out is one wall entity of its own, at the keep-out, the hut's
// walls one house, and the gate and every wall are recorded as occupied. R7,
// R26.
func TestForlornFen_WallsAreTheLayoutsKeepOuts(t *testing.T) {
	fen, place := builtFen(t)
	layout := fenLayoutOf(t)

	want := layoutWalls(layout)
	var walls []box
	houses := map[uuid.UUID]bool{}
	for _, entity := range fen.EntityManager.GetAllEntities() {
		wc, isWall := entity.GetComponent(ecs.ComponentTypeWall)
		if !isWall {
			continue
		}
		wall := wc.(*components.WallComponent)
		at := transformOf(t, entity)
		walls = append(walls, box{X: at.X, Y: at.Y, W: wall.Width, H: wall.Height})
		houses[wall.HouseID] = true
	}
	assert.ElementsMatch(t, want, walls, "one wall per keep-out, at the keep-out, and the hut's walls")
	assert.Len(t, houses, len(layout.Obstacles)+1, "every keep-out has its own house id, the hut's walls share one")

	for _, o := range layout.Obstacles {
		assert.True(t, fen.IsAreaOccupied(PlaceArea{X: o.X + 1, Y: o.Y + 1, W: 1, H: 1}), "keep-out %+v is not occupied", o)
	}
	home := homeGate(place)
	gates := 0
	for _, entity := range fen.EntityManager.GetAllEntities() {
		if gc, isGate := entity.GetComponent(ecs.ComponentTypeGate); isGate {
			gates++
			assert.Equal(t, components.GateDestinationHub, gc.(*components.GateComponent).Destination)
			at := transformOf(t, entity)
			assert.Equal(t, home.At, FieldPoint{X: at.X, Y: at.Y})
		}
	}
	assert.Equal(t, 1, gates, "one entrance gate, the road home")
	assert.True(t, fen.IsAreaOccupied(PlaceArea{X: home.At.X, Y: home.At.Y, W: 1, H: 1}), "the gate is not occupied")
	assert.False(t, fen.IsAreaOccupied(PlaceArea{X: home.Arrival.X, Y: home.Arrival.Y, W: 1, H: 1}), "the arrival is not left free")
}

// Nothing of a run stands in the Fen: no building door, escape door, switch
// or stairs. R1, R7.
func TestForlornFen_BuildsNoRunObject(t *testing.T) {
	fen, _ := builtFen(t)

	runOnly := []ecs.ComponentType{
		ecs.ComponentTypeDoor, ecs.ComponentTypeEscapeDoor, ecs.ComponentTypeSwitch,
		ecs.ComponentTypeStairs,
	}
	for _, entity := range fen.EntityManager.GetAllEntities() {
		for _, kind := range runOnly {
			assert.False(t, entity.HasComponent(kind), "the Fen holds a %s", kind)
		}
	}
}

// A player in the Fen is clamped at its edge and stopped by its water by the
// existing MovementSystem.
func TestForlornFen_PlayerIsClampedAndStoppedByTheWater(t *testing.T) {
	fen, place := builtFen(t)
	layout := fenLayoutOf(t)

	// out east past the entrance: the map's edge stops them
	walker := delverEntity(t, fen, seatAt(fen, homeGate(place).Arrival))
	velocityOf(walker).VX = 1
	for range 120 {
		tick(fen)
	}
	assert.LessOrEqual(t, transformOf(t, walker).X, place.Width-constants.PlayerRadius, "walked off the Fen's edge")

	// north and south off the Landing: the bog stops them
	for _, vy := range []float64{-1, 1} {
		wader := delverEntity(t, fen, seatAt(fen, homeGate(place).Arrival))
		velocityOf(wader).VY = vy
		for range 240 {
			tick(fen)
		}
		at := transformOf(t, wader)
		r := constants.PlayerRadius - 0.5
		body := box{X: at.X - r, Y: at.Y - r, W: 2 * r, H: 2 * r}
		for _, o := range layout.Obstacles {
			assert.False(t, body.overlaps(obstacleBox(o)), "walked into the water %+v heading %v", o, vy)
		}
	}
}

// A Fen wall's dressing goes out on the wire: bog water `water`, the chapel's
// broken walls `ruin`, a dead stand no `dressing` at all. R4.
func TestFieldWalls_FenWallsNameTheirDressing(t *testing.T) {
	fen, _ := builtFen(t)
	layout := fenLayoutOf(t)

	walls, ok := fen.FieldWalls()
	require.True(t, ok)
	raw, err := json.Marshal(walls)
	require.NoError(t, err)
	var wire []map[string]any
	require.NoError(t, json.Unmarshal(raw, &wire))
	require.Len(t, wire, len(layoutWalls(layout)), "the keep-outs and the hut's walls")

	sent := map[box]map[string]any{}
	for _, wall := range wire {
		at := wall["position"].(map[string]any)
		sent[box{X: at["x"].(float64), Y: at["y"].(float64), W: wall["width"].(float64), H: wall["height"].(float64)}] = wall
	}
	for _, o := range layout.Obstacles {
		wall, found := sent[obstacleBox(o)]
		require.True(t, found, "keep-out %+v is sent", o)
		if o.Dressing == components.WallDressingNone {
			assert.NotContains(t, wall, "dressing", "a dead stand %+v is sent as every wall always was", o)
			continue
		}
		assert.Equal(t, string(o.Dressing), wall["dressing"], "keep-out %+v", o)
	}
}

// Mother Silt's stilt hut: a 240 x 240 town building on the hut island, its
// door gap in the east face opening onto the ground below the spur's mouth,
// Mother Silt, the
// bog-witch, talk-only at its middle, out of talk range of its walls. The
// placement rules over every field hold the rest (door ground, building and
// resident clearance, reach). R26, R33; I-T1V3G-7.
func TestForlornFen_HoldsMotherSiltInHerStiltHut(t *testing.T) {
	layout := fenLayoutOf(t)

	require.Len(t, layout.Buildings, 1, "one hut")
	hut := layout.Buildings[0]
	assert.Equal(t, box{X: fenHutSite.X - 120, Y: fenHutSite.Y - 120, W: 240, H: 240}, footOf(hut), "240 x 240, on its site")
	assert.Equal(t, hubDoorEast, hut.DoorFace, "its door faces a camera-facing way, east")
	assert.True(t, doorGround(hut).contains(fenHutDoor.X, fenHutDoor.Y), "its door opens onto the kept ground")
	assert.LessOrEqual(t, math.Hypot(fenHutDoor.X-fenHutSpurMouth.X, fenHutDoor.Y-fenHutSpurMouth.Y), 160.0, "the door faces the spur's mouth")

	assert.Equal(t,
		[]FixedResident{{ID: "mother_silt", Name: "Mother Silt", Appearance: "bog_witch", X: fenHutSite.X, Y: fenHutSite.Y}},
		layout.Residents, "the bog-witch at her hut's middle")
}

// fenHutWaterReach is how near a face's water must lie for the client to raise
// the hut on its plank platform there: hutKit.ts STILT_WATER_REACH.
const fenHutWaterReach = 40.0

// Mother Silt's hut stands at the water's edge on its west and north faces,
// and on dry ground on its east (its door's) and south, so the client, which
// finds its stilt edges from the water keep-outs, raises its plank platform
// and posts on those two edges only. R26; I-T1V3G-7.
func TestForlornFen_HutsWestAndNorthFacesStandAtTheWater(t *testing.T) {
	layout := fenLayoutOf(t)
	foot := footOf(fenHut)
	r := fenHutWaterReach
	strips := map[string]box{
		"west":  {X: foot.X - r, Y: foot.Y, W: r, H: foot.H},
		"north": {X: foot.X, Y: foot.Y - r, W: foot.W, H: r},
		"east":  {X: foot.X + foot.W, Y: foot.Y, W: r, H: foot.H},
		"south": {X: foot.X, Y: foot.Y + foot.H, W: foot.W, H: r},
	}
	atWater := map[string]bool{}
	for face, strip := range strips {
		for _, o := range layout.Obstacles {
			if o.Dressing == components.WallDressingWater && strip.overlaps(box{X: o.X, Y: o.Y, W: o.W, H: o.H}) {
				atWater[face] = true
			}
		}
	}
	assert.Equal(t, map[string]bool{"west": true, "north": true}, atWater, "water at its west and north faces only")
}

// Where the Fen's patrols drift, by region: the Long Boardwalk with the
// junction its arms branch from, the north arm with the Sunken Graves' south
// bank, the south arm.
var fenPatrolRegions = []struct {
	name   string
	within box
}{
	{"the Long Boardwalk", box{X: 1900, Y: 1540, W: 1400, H: 210}},
	{"the north arm", box{X: 2640, Y: 900, W: 120, H: 550}},
	{"the south arm", box{X: 2640, Y: 1750, W: 120, H: 500}},
}

// Three FS-THHST patrols in place of three standard points: one along the
// Long Boardwalk, one on each arm, each a loop of 3–4 route points rolling
// from the place's creatures at THHST's pause. Every route point keeps R9's
// spacing from every other spawn and route point, and its clearances; every
// leg of a loop, the closing one too, is walkable ground for a body. R35;
// I-T1V3G-9.
func TestForlornFen_ThreePatrolsDriftTheBoardwalks(t *testing.T) {
	layout := fenLayoutOf(t)

	require.Len(t, layout.SpawnPoints, 21, "three of the 24 standard points are patrols")
	require.Len(t, layout.Patrols, len(fenPatrolRegions))
	walls := layoutWalls(layout)
	for i, region := range fenPatrolRegions {
		patrol := layout.Patrols[i]
		assert.GreaterOrEqual(t, len(patrol.Route), 3, "%s: a loop of 3–4 points", region.name)
		assert.LessOrEqual(t, len(patrol.Route), 4, "%s: a loop of 3–4 points", region.name)
		assert.Nil(t, patrol.Creatures, "%s: rolls from the place's creatures", region.name)
		assert.Zero(t, patrol.Pause, "%s: THHST's pause", region.name)

		for j, at := range patrol.Route {
			assert.True(t, region.within.contains(at.X, at.Y), "%s: route point %+v", region.name, at)
			next := patrol.Route[(j+1)%len(patrol.Route)]
			for step := 0.0; step <= 1; step += 0.02 {
				p := point{x: at.X + (next.X-at.X)*step, y: at.Y + (next.Y-at.Y)*step}
				assert.True(t, walkerFits(p, walls), "%s: the leg %+v to %+v crosses a wall at (%.0f, %.0f)", region.name, at, next, p.x, p.y)
			}
		}
	}

	type spawn struct {
		at     FieldPoint
		patrol int // -1 for a standard or elite point
	}
	var spawns []spawn
	for _, p := range append(append([]FieldPoint{}, layout.SpawnPoints...), layout.EliteSpawnPoints...) {
		spawns = append(spawns, spawn{p, -1})
	}
	for i, patrol := range layout.Patrols {
		for _, p := range patrol.Route {
			spawns = append(spawns, spawn{p, i})
		}
	}
	for i, s := range spawns {
		if s.patrol < 0 {
			continue
		}
		p := s.at
		assert.GreaterOrEqual(t, math.Hypot(p.X-fenArrival.X, p.Y-fenArrival.Y), FenEntranceExclusion, "route point %+v keeps clear of the arrival", p)
		assert.GreaterOrEqual(t, math.Hypot(p.X-fenHutSite.X, p.Y-fenHutSite.Y), constants.ResidentSpawnClearance, "route point %+v keeps clear of Mother Silt", p)
		for _, object := range layout.LoreObjects {
			assert.GreaterOrEqual(t, math.Hypot(p.X-object.At.X, p.Y-object.At.Y), 200.0, "route point %+v keeps clear of the lore object %s", p, object.Key)
		}
		for j, q := range spawns {
			if j != i && q.patrol != s.patrol {
				assert.GreaterOrEqual(t, math.Hypot(p.X-q.at.X, p.Y-q.at.Y), FenSpawnSpacing, "route point %+v and spawn %+v", p, q.at)
			}
		}
	}
}
