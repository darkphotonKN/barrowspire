package game

import (
	"encoding/json"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-RSRDG §A R1–R9, §G R45, §H.1. I-RSRDG-2, I-RSRDG-3. The cleft and its
// gate to Ain Veshan: FS-R1SG7 §B R6–R8, I-R1SG7-5.

// sandsLayoutOf is the Sands' hand-laid layout, which never fails to build.
func sandsLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := AshmarSands().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// The place's data: 6000 x 4800, levels 12–16 at the field stat factor, a
// 0.65 drop factor and a 90 s respawn, elites rolled and named from the desert
// list, the husk, jackal and dust ghost its table; no hub gate, and a
// reachability origin at the north gate's arrival. R1, R4, R7, R8.
func TestAshmarSands_IsTheDesertSouthOfTheRoad(t *testing.T) {
	sands := AshmarSands()

	assert.Equal(t, FieldID("ashmar_sands"), sands.ID, "the id the client and the wire use")
	assert.Equal(t, FieldAshmarSands, sands.ID)
	assert.Equal(t, constants.AshmarSandsMapWidth, sands.Width)
	assert.Equal(t, constants.AshmarSandsMapHeight, sands.Height)
	assert.Equal(t, 6000.0, sands.Width)
	assert.Equal(t, 4800.0, sands.Height)

	assert.Equal(t, 12, sands.MinLevel)
	assert.Equal(t, 16, sands.MaxLevel)
	assert.Equal(t, FieldStatFactor, sands.StatFactor)
	assert.Equal(t, 0.65, sands.DropFactor)
	assert.Equal(t, 90.0, sands.RespawnDelay)
	assert.Equal(t, FieldEliteRolled, sands.StandardElites)
	assert.Equal(t, []string{"Sunbaked", "Old", "Great"}, sands.ElitePrefixes)
	assert.Equal(t, []FieldCreature{
		{Archetype: components.MonsterArchetypeSunHusk, Weight: 5},
		{Archetype: components.MonsterArchetypeJackal, Weight: 3},
		{Archetype: components.MonsterArchetypeDustGhost, Weight: 2},
	}, sands.Creatures)
	assert.Zero(t, sands.ChestRestockDelay, "no chests")

	assert.Empty(t, sands.HubGate, "never entered from the hub (R4)")
	assert.Equal(t, FieldPoint{X: 3000, Y: 240}, sands.Origin, "reached from the north gate's arrival (R8)")
	assert.Equal(t, sands.Origin, sands.homeArrival(), "a body with no road home stands at the north gate's arrival")
}

// The Sands' first gate is the north gate, at (3000, 60) on the north edge, to
// the Wayfarers' Road: its arrival point (3000, 240) just inside it and beyond
// its range, on open ground, and no gate home to the hub. The doors follow it,
// each landing with its tomb. R4; FS-W7RM2 §B R5–R6. I-RSRDG-3.
func TestAshmarSands_TheNorthGateLeadsToTheRoad(t *testing.T) {
	sands := AshmarSands()

	require.NotEmpty(t, sands.Gates)
	north := sands.Gates[0]
	assert.Equal(t, FieldGateTo(FieldWayfarersRoad), north.Destination)
	assert.Equal(t, FieldPoint{X: 3000, Y: 60}, north.At, "on the north edge")
	assert.Equal(t, constants.FieldEntranceRange, north.Range)

	assert.Equal(t, FieldPoint{X: 3000, Y: 240}, north.Arrival)
	assert.Greater(t, math.Hypot(north.Arrival.X-north.At.X, north.Arrival.Y-north.At.Y), north.Range, "arriving is not standing at the gate")
	assert.False(t, insideObstacle(sandsLayoutOf(t), north.At.X, north.At.Y), "the gate stands on open sand")
	assert.False(t, insideObstacle(sandsLayoutOf(t), north.Arrival.X, north.Arrival.Y), "nobody arrives inside a rock")

	_, home := sands.GateTo(components.GateDestinationHub)
	assert.False(t, home, "no gate home: the Sands is reached only through the Road (R4)")
}

// After the north gate, the Veiled Queen's west door, on its mastaba's door
// point at (900, 2700), the Scribe-Priest's east door at (5100, 2300), then
// the Nine Kings' far south door at (3000, 4500), each on open sand, to its
// tomb's first level, arriving 160 px south of it, outside its range and
// inside the map; the cleft's gate to Ain Veshan after them. R4; §B R12.
// I-RSRDG-6, -7, -8.
func TestAshmarSands_TheDoorsLeadToTheirTombs(t *testing.T) {
	sands := AshmarSands()

	require.Len(t, sands.Gates, 5, "the north gate, the west door, the east door, the south door and the cleft's gate")
	assert.Equal(t, FieldGate{
		At: FieldPoint{X: 900, Y: 2700}, Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldTombVeiledQueen), Arrival: FieldPoint{X: 900, Y: 2860},
	}, sands.Gates[1], "the west door")
	assert.Equal(t, FieldGate{
		At: FieldPoint{X: 5100, Y: 2300}, Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldTombScribePriest1), Arrival: FieldPoint{X: 5100, Y: 2460},
	}, sands.Gates[2], "the east door")
	assert.Equal(t, FieldGate{
		At: FieldPoint{X: 3000, Y: 4500}, Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldTombNineKings1), Arrival: FieldPoint{X: 3000, Y: 4660},
	}, sands.Gates[3], "the south door")
	for i, door := range sands.Gates[1:4] {
		assert.Equal(t, ashmarSandsTombs[i].Door, door.At)
		assert.Greater(t, math.Hypot(door.Arrival.X-door.At.X, door.Arrival.Y-door.At.Y), door.Range, "arriving is not standing at the door")
		assert.False(t, insideObstacle(sandsLayoutOf(t), door.At.X, door.At.Y), "the door stands on open sand")
		assert.False(t, insideObstacle(sandsLayoutOf(t), door.Arrival.X, door.Arrival.Y))
		assert.Less(t, door.Arrival.Y, sands.Height, "arriving inside the map")
	}
}

// The Road's south gate and the Sands' north gate are one pair: they pass the
// boot check together, and a body crossing Road -> Sands -> Road is the very
// body, its journey going on unsettled, set down at each side's arrival point.
// R4; FS-W7RM2 §B R5–R6; FS-JMQ16 R4, §B R8. I-RSRDG-3.
func TestAshmarSands_ACrossingFromTheRoadAndBack(t *testing.T) {
	require.NoError(t, CheckFieldGates(FieldPlaces()), "the pair passes the boot check (FS-JMQ16 R4)")
	built := builtFields(t, []FieldPlace{WayfarersRoad(), AshmarSands()})
	road, sands := built[0], built[1]
	memberID := visitor(t, road, fieldWren)
	body := delverEntity(t, road, memberID)
	began := road.journeys[memberID].ID

	journey := cross(t, road, sands, memberID)
	assert.Same(t, body, delverEntity(t, sands, memberID), "the same body, not a copy")
	assert.Equal(t, began, journey.ID, "the journey goes on: nothing settled")
	x, y := positionOf(t, body)
	assert.Equal(t, FieldPoint{X: 3000, Y: 240}, FieldPoint{X: x, Y: y}, "set down at the Sands' north arrival")

	journey = cross(t, sands, road, memberID)
	assert.Same(t, body, delverEntity(t, road, memberID))
	assert.Equal(t, began, journey.ID)
	x, y = positionOf(t, body)
	assert.Equal(t, wayfarersRoadSouthArrival, FieldPoint{X: x, Y: y}, "set down at the Road's south arrival")
}

// The cleft's gate, at (5240, 4140) in the far south-east, to Ain Veshan: its
// arrival (5240, 3980) in the cleft's mouth, outside its range; the cleft
// stamped on the gate point; no keep-out within the gate's range or over its
// arrival; and the gate at least AshmarSandsCleftTombClearance from every
// tomb door, so it is never come upon on the way to a tomb. The spawn
// exclusion and the flood from the origin hold its arrival too, through
// sandsArrivals. FS-R1SG7 §B R6–R8.
func TestAshmarSands_CleftGateKeepsFromTheTombs(t *testing.T) {
	sands := AshmarSands()
	layout := sandsLayoutOf(t)

	cleft, ok := sands.GateTo(FieldGateTo(FieldAinVeshan))
	require.True(t, ok, "the Sands has a gate to Ain Veshan")
	assert.Equal(t, FieldGate{
		At: FieldPoint{X: 5240, Y: 4140}, Range: constants.FieldEntranceRange,
		Destination: FieldGateTo(FieldAinVeshan), Arrival: FieldPoint{X: 5240, Y: 3980},
	}, cleft)
	assert.Greater(t, math.Hypot(cleft.Arrival.X-cleft.At.X, cleft.Arrival.Y-cleft.At.Y), cleft.Range, "arriving is not standing at the gate")
	assert.Contains(t, ashmarSandsStamps(), PlacedStamp{Stamp: StampCleft, At: cleft.At}, "the cleft laid on its gate")

	for _, o := range layout.Obstacles {
		assert.Greater(t, obstacleBox(o).distanceTo(cleft.At.X, cleft.At.Y), cleft.Range, "the keep-out %+v in the gate's range", o)
		assert.Greater(t, obstacleBox(o).distanceTo(cleft.Arrival.X, cleft.Arrival.Y), constants.PlayerRadius, "the keep-out %+v over the arrival", o)
	}

	assert.Equal(t, 1800.0, AshmarSandsCleftTombClearance)
	for _, tomb := range ashmarSandsTombs {
		assert.GreaterOrEqual(t, math.Hypot(cleft.At.X-tomb.Door.X, cleft.At.Y-tomb.Door.Y), AshmarSandsCleftTombClearance,
			"the cleft by the door of the tomb with %s", tomb.Stele)
	}
}

// Fixed and laid from placed desert stamps, the dune cluster many times: two
// calls lay the same map, and a caller changes nothing through what it was
// handed. No road data. R2, R3.
func TestAshmarSands_LayoutIsLaidFromStamps(t *testing.T) {
	first := sandsLayoutOf(t)
	assert.Equal(t, LayStamps(ashmarSandsStamps()), first, "every entry comes from a placed stamp")
	assert.Equal(t, first, sandsLayoutOf(t), "two calls lay the same map")
	assert.Empty(t, first.Roads, "no roads (R3)")

	clusters := 0
	for _, placed := range ashmarSandsStamps() {
		if placed.Stamp.Name == StampDuneCluster.Name {
			clusters++
		}
	}
	assert.Greater(t, clusters, 1, "the dune cluster is placed more than once")

	first.Obstacles[0].X = -1
	first.SpawnPoints[0].X = -1
	first.LoreObjects[0].At.X = -1
	first.Residents[0].X = -1
	first.Dressing[0].At.X = -1
	assert.Equal(t, LayStamps(ashmarSandsStamps()), sandsLayoutOf(t), "the map data is not shared with a caller")
}

// The keep-outs: at most 150, every one inside the map and of a Sands kind,
// none unkinded; the dressing: at most 160 entries, every one inside the map
// and of a Sands look. R8, R9.
func TestAshmarSands_KeepOutsAndDressingWithinTheirBudgets(t *testing.T) {
	sands := AshmarSands()
	layout := sandsLayoutOf(t)

	assert.Equal(t, 150, AshmarSandsWallBudget)
	assert.Equal(t, 160, AshmarSandsDressingBudget)
	assert.LessOrEqual(t, len(layout.Obstacles), AshmarSandsWallBudget, "the keep-out budget")
	assert.LessOrEqual(t, len(layout.Dressing), AshmarSandsDressingBudget, "the dressing budget")

	kinds := map[components.WallDressing]int{}
	for _, o := range layout.Obstacles {
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= sands.Width && o.Y+o.H <= sands.Height, "keep-out %+v inside the map", o)
		kinds[o.Dressing]++
	}
	sandsKinds := []components.WallDressing{
		components.WallDressingOutcrop, components.WallDressingStatue, components.WallDressingObelisk,
		components.WallDressingStele, components.WallDressingMastaba, components.WallDressingWater, components.WallDressingPalm,
		components.WallDressingCliff,
	}
	for kind, n := range kinds {
		assert.Contains(t, sandsKinds, kind, "%d keep-outs of a kind the Sands does not lay", n)
	}
	assert.Equal(t, 3, kinds[components.WallDressingMastaba], "three mastabas")
	assert.Equal(t, 3, kinds[components.WallDressingCliff], "the cleft's two flanks and its back (FS-R1SG7 §B R7)")

	looks := map[FieldDressingLook]int{}
	for _, d := range layout.Dressing {
		assert.True(t, d.At.X >= 0 && d.At.Y >= 0 && d.At.X <= sands.Width && d.At.Y <= sands.Height, "dressing %+v inside the map", d)
		looks[d.Look]++
	}
	for _, look := range []FieldDressingLook{FieldDressingDune, FieldDressingDuneRipple, FieldDressingBones, FieldDressingScrub, FieldDressingReeds} {
		assert.Positive(t, looks[look], "the Sands lays %s", look)
	}
	assert.Len(t, looks, 5, "the Sands' looks only: %v", looks)
}

// sandsArrivals is every arrival point the Sands will set a body down at: the
// north gate's, each mastaba's and the cleft's.
func sandsArrivals() []FieldPoint {
	arrivals := []FieldPoint{AshmarSands().Origin}
	for _, tomb := range ashmarSandsTombs {
		arrivals = append(arrivals, MastabaArrival(tomb.Door))
	}
	return append(arrivals, ashmarSandsCleftArrival)
}

// The three tombs: the Veiled Queen's door west at (900, 2700), the
// Scribe-Priest's east at (5100, 2300), the Nine Kings' far south at
// (3000, 4500), each arriving 160 px south of its door; the oasis about
// (3000, 1300) with Ishra on its south bank. R4, R5; §G R45.
func TestAshmarSands_TombsAndOasisStandWhereTheyShould(t *testing.T) {
	doors := map[string]FieldPoint{}
	for _, tomb := range ashmarSandsTombs {
		doors[tomb.Stele] = tomb.Door
	}
	assert.Equal(t, map[string]FieldPoint{
		"sands_stele_queen":  {X: 900, Y: 2700},
		"sands_stele_scribe": {X: 5100, Y: 2300},
		"sands_stele_nine":   {X: 3000, Y: 4500},
	}, doors)
	assert.ElementsMatch(t, []FieldPoint{{X: 3000, Y: 240}, {X: 900, Y: 2860}, {X: 5100, Y: 2460}, {X: 3000, Y: 4660}, {X: 5240, Y: 3980}}, sandsArrivals())

	assert.Equal(t, FieldPoint{X: 3000, Y: 1300}, ashmarSandsOasis)
	layout := sandsLayoutOf(t)
	require.Len(t, layout.Residents, 1, "Ishra is its one field resident")
	ishra := layout.Residents[0]
	assert.Equal(t, FixedResident{ID: "ishra", Name: "Ishra", Appearance: "lantern_bearer", X: ishra.X, Y: ishra.Y}, ishra)
	assert.Less(t, math.Hypot(ishra.X-ashmarSandsOasis.X, ishra.Y-ashmarSandsOasis.Y), 200.0, "at the oasis")
	assert.Greater(t, ishra.Y, ashmarSandsOasis.Y, "south of the pool")
}

// Ten lore objects, §H.1's keys, one stele before each tomb. R6.
func TestAshmarSands_LaysItsTenLoreObjects(t *testing.T) {
	var keys []string
	for _, object := range sandsLayoutOf(t).LoreObjects {
		keys = append(keys, object.Key)
	}
	assert.ElementsMatch(t, []string{
		"sands_gate_stele", "sands_statue_north", "sands_statue_east", "sands_obelisk",
		"sands_bones_skin", "sands_bones_caravan", "sands_well_stone",
		"sands_stele_queen", "sands_stele_scribe", "sands_stele_nine",
	}, keys)
}

// 28 spawn points, few and spread out: each inside the map and clear of every
// keep-out, at least 350 px from every other, 450 px from every arrival point
// and 500 px from the oasis' centre. R5, R7.
func TestAshmarSands_SpawnPointsAreFewAndSpreadOut(t *testing.T) {
	sands := AshmarSands()
	layout := sandsLayoutOf(t)

	require.Len(t, layout.SpawnPoints, 28)
	assert.Empty(t, layout.EliteSpawnPoints)
	assert.Empty(t, layout.Chests)
	for i, p := range layout.SpawnPoints {
		assert.True(t, p.X > 0 && p.Y > 0 && p.X < sands.Width && p.Y < sands.Height, "spawn point %+v inside the map", p)
		assert.False(t, insideObstacle(layout, p.X, p.Y), "spawn point %+v clear of every keep-out", p)
		for _, at := range sandsArrivals() {
			assert.GreaterOrEqual(t, math.Hypot(p.X-at.X, p.Y-at.Y), AshmarSandsArrivalExclusion, "spawn point %+v by the arrival %+v", p, at)
		}
		assert.GreaterOrEqual(t, math.Hypot(p.X-ashmarSandsOasis.X, p.Y-ashmarSandsOasis.Y), AshmarSandsOasisClearance, "spawn point %+v by the oasis", p)
		for _, q := range layout.SpawnPoints[i+1:] {
			assert.GreaterOrEqual(t, math.Hypot(p.X-q.X, p.Y-q.Y), AshmarSandsSpawnSpacing, "spawn points %+v and %+v", p, q)
		}
	}
}

// From the reachability origin, by a 40 px flood fill, every arrival point,
// every door, every lore object and Ishra are reachable on foot. R8.
func TestAshmarSands_EverythingReachableFromTheOrigin(t *testing.T) {
	layout := sandsLayoutOf(t)
	walkable := walkableFrom(AshmarSands(), layout, floodCell)
	require.NotEmpty(t, walkable, "the origin stands on open ground")
	near := func(at FieldPoint, within float64) bool {
		return slices.ContainsFunc(walkable, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= within })
	}

	for _, at := range sandsArrivals() {
		assert.True(t, near(at, floodCell), "the arrival %+v", at)
	}
	for _, tomb := range ashmarSandsTombs {
		assert.True(t, near(tomb.Door, floodCell), "the door of the tomb with %s", tomb.Stele)
	}
	for _, object := range layout.LoreObjects {
		assert.True(t, near(object.At, constants.DefaultInteractableRange), "the lore object %s", object.Key)
	}
	for _, r := range layout.Residents {
		assert.True(t, near(FieldPoint{X: r.X, Y: r.Y}, constants.NPCInteractRange), "%s", r.Name)
	}
}

// A Sands or tomb wall's kind goes out on the wire, in its `dressing`, every
// wall naming one. R9, §B R11; the wire bullet's `dressing` half.
func TestFieldWalls_SandsAndTombWallsNameTheirDressing(t *testing.T) {
	for _, place := range []FieldPlace{AshmarSands(), TombVeiledQueen()} {
		t.Run(string(place.ID), func(t *testing.T) {
			layout := mustLayout(t, place)
			field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
			field.InitialFieldMapObjects(place, layout)

			walls, ok := field.FieldWalls()
			require.True(t, ok)
			raw, err := json.Marshal(walls)
			require.NoError(t, err)
			var wire []map[string]any
			require.NoError(t, json.Unmarshal(raw, &wire))
			require.Len(t, wire, len(layout.Obstacles))

			sent := map[box]any{}
			for _, wall := range wire {
				at := wall["position"].(map[string]any)
				sent[box{X: at["x"].(float64), Y: at["y"].(float64), W: wall["width"].(float64), H: wall["height"].(float64)}] = wall["dressing"]
			}
			for _, o := range layout.Obstacles {
				assert.Equal(t, string(o.Dressing), sent[obstacleBox(o)], "keep-out %+v", o)
			}
		})
	}
}
