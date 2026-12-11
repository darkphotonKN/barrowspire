package game

import (
	"fmt"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-94CK3 §A R1, R6, R7, §B R9, R13, R14, §C R15–R20, §E R22, R23. I-94CK3-4.

// barrensLayoutOf is the Barrens' hand-laid layout, which never fails to build.
func barrensLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := GreywoldBarrens().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// The place's data: 5600 x 4800, levels 12–16 at the field stat factor, a
// 0.65 drop factor and a 90 s respawn, the fallen soldier 0.6 and the fallen
// ghoul 0.4 its table, standard points rolled, Varnhold's prefixes, chests
// restocking at 300 s, its castle door and its reachability origin the south
// arrival. R1, R3, R14, R15, R18–R20.
func TestGreywoldBarrens_IsTheBleakFieldRoundTheCastle(t *testing.T) {
	barrens := GreywoldBarrens()

	assert.Equal(t, FieldID("greywold_barrens"), barrens.ID, "the id the client and the wire use (D19)")
	assert.Equal(t, constants.GreywoldBarrensMapWidth, barrens.Width)
	assert.Equal(t, constants.GreywoldBarrensMapHeight, barrens.Height)
	assert.Equal(t, 5600.0, barrens.Width)
	assert.Equal(t, 4800.0, barrens.Height)

	assert.Equal(t, 12, barrens.MinLevel)
	assert.Equal(t, 16, barrens.MaxLevel)
	assert.Equal(t, FieldStatFactor, barrens.StatFactor)
	assert.Equal(t, 0.65, barrens.DropFactor)
	assert.Equal(t, 90.0, barrens.RespawnDelay)
	assert.Equal(t, FieldEliteRolled, barrens.StandardElites)
	assert.Equal(t, VarnholdElitePrefixes, barrens.ElitePrefixes)
	assert.Equal(t, []FieldCreature{
		{Archetype: components.MonsterArchetypeFallenSoldier, Weight: 0.6},
		{Archetype: components.MonsterArchetypeFallenGhoul, Weight: 0.4},
	}, barrens.Creatures)
	assert.Empty(t, barrens.EliteCreatures, "its elite points roll the same table")
	assert.Equal(t, 300.0, barrens.ChestRestockDelay)

	require.Len(t, barrens.Gates, 2, "the south gate and the castle door")
	assert.Equal(t, barrensCastleDoor, barrens.Gates[1], "the castle door, after the south gate")
	assert.Empty(t, barrens.HubGate, "never entered from the hub (R2)")
	assert.Equal(t, FieldPoint{X: 2800, Y: 4580}, barrensSouthArrival, "R15")
	assert.Equal(t, FieldPoint{X: 2800, Y: 2880}, barrensCastleDoorArrival, "R15")
	assert.Equal(t, barrensSouthArrival, barrens.Origin, "reached from the south arrival (R14)")
}

// The Barrens' first gate is the south gate, at the south road's end on the
// south edge, to the Wayfarers' Road: its arrival 100 px outside its range,
// on the south road and open ground. Being first, it is where a body with no
// other way in stands: the south arrival, never the castle door's. §A R2, R6;
// §C R15; I-94CK3-6.
func TestGreywoldBarrens_TheSouthGateLeadsToTheRoad(t *testing.T) {
	barrens := GreywoldBarrens()

	require.NotEmpty(t, barrens.Gates)
	south := barrens.Gates[0]
	assert.Equal(t, FieldGateTo(FieldWayfarersRoad), south.Destination, "the south gate goes first")
	assert.Equal(t, FieldPoint{X: 2800, Y: 4760}, south.At, "on the south edge (R15)")
	assert.Equal(t, constants.FieldEntranceRange, south.Range)
	assert.Equal(t, barrensSouthArrival, south.Arrival)
	assert.GreaterOrEqual(t, math.Hypot(south.Arrival.X-south.At.X, south.Arrival.Y-south.At.Y), south.Range+100,
		"the arrival stands 100 px outside the gate's range (R6)")
	assert.False(t, insideObstacle(barrensLayoutOf(t), south.At.X, south.At.Y), "the gate stands on open ground")
	assert.Equal(t, barrensSouthArrival, barrens.homeArrival(), "a body with no other way in stands at the south arrival")
}

// isCastle is whether a keep-out is one of the castle's.
func isCastle(o FieldObstacle) bool {
	switch o.Dressing {
	case components.WallDressingCastleCurtain, components.WallDressingCastleTower, components.WallDressingCastleGatehouse:
		return true
	}
	return false
}

// The keep-outs: at most BarrensWallBudget (160), the count logged, every one
// inside the map, of a kind this slice lays; the castle's six are the castle
// stamp at §E R22's coordinates, laid once. R9, R13, R22.
func TestGreywoldBarrens_KeepOutsWithinTheBudget(t *testing.T) {
	barrens := GreywoldBarrens()
	layout := barrensLayoutOf(t)

	t.Logf("the Greywold Barrens lays %d keep-outs of %d", len(layout.Obstacles), BarrensWallBudget)
	assert.LessOrEqual(t, len(layout.Obstacles), 160, "the wall budget (R13)")
	assert.Equal(t, 160, BarrensWallBudget)

	var castle []FieldObstacle
	for _, o := range layout.Obstacles {
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= barrens.Width && o.Y+o.H <= barrens.Height, "keep-out %+v inside the map", o)
		switch {
		case isCastle(o):
			castle = append(castle, o)
		case o.Dressing == components.WallDressingNone, o.Dressing == components.WallDressingRuin,
			o.Dressing == components.WallDressingWatchtower, o.Dressing == components.WallDressingStatue,
			o.Dressing == components.WallDressingCairn:
		default:
			t.Errorf("keep-out %+v has a kind this slice does not lay", o)
		}
	}
	assert.Equal(t, LayStamps([]PlacedStamp{{Stamp: StampCastle, At: FieldPoint{X: 2100, Y: 1500}}}).Obstacles, castle,
		"the footprint is the six castle rects, at R22's coordinates")
	assert.Equal(t, FieldPoint{X: 2800, Y: 2660}, FieldPoint{X: castle[5].X + castle[5].W/2, Y: castle[5].Y + castle[5].H},
		"the gatehouse's foot faces the castle-door arrival")
}

// barrensRingWidth is how wide the clear ring round the castle's footprint
// runs (R16).
const barrensRingWidth = 240.0

// castleRingOf is the castle's clear ring: its footprint's bounds, towers and
// gatehouse included, grown by barrensRingWidth on every side.
func castleRingOf(layout FieldLayout) box {
	var feet box
	for i, o := range slices.DeleteFunc(slices.Clone(layout.Obstacles), func(o FieldObstacle) bool { return !isCastle(o) }) {
		if i == 0 {
			feet = obstacleBox(o)
		}
		feet = feet.union(obstacleBox(o))
	}
	return box{X: feet.X - barrensRingWidth, Y: feet.Y - barrensRingWidth, W: feet.W + 2*barrensRingWidth, H: feet.H + 2*barrensRingWidth}
}

// A clear ring at least 240 px wide runs all the way round the castle: no
// keep-out but the castle's within 240 px of its footprint's bounds. R16, R22.
func TestGreywoldBarrens_TheCastleStandsInItsClearRing(t *testing.T) {
	layout := barrensLayoutOf(t)

	ring := castleRingOf(layout)
	for _, o := range layout.Obstacles {
		if !isCastle(o) {
			assert.False(t, ring.overlaps(obstacleBox(o)), "keep-out %+v stands in the castle's ring %+v", o, ring)
		}
	}
	assert.True(t, ring.contains(barrensCastleDoorArrival.X, barrensCastleDoorArrival.Y), "the castle-door arrival stands in the ring")
}

// The roads converge on the castle: the south road from the south edge past
// the south arrival, the west road from the hamlet and the east road from the
// chapel, each ending in the castle's ring; no keep-out, the castle's
// included, stands within 100 px of a road's centre line. R15–R17.
func TestGreywoldBarrens_RoadsConvergeOnTheCastleAndStayClear(t *testing.T) {
	layout := barrensLayoutOf(t)
	require.Len(t, layout.Roads, 3)
	roads := map[string]FieldRoad{}
	for _, road := range layout.Roads {
		roads[road.Name] = road
	}
	start := func(name string) FieldPoint { return roads[name].Points[0] }
	end := func(name string) FieldPoint { return roads[name].Points[len(roads[name].Points)-1] }
	dist := func(a, b FieldPoint) float64 { return math.Hypot(a.X-b.X, a.Y-b.Y) }

	assert.Equal(t, FieldPoint{X: 2800, Y: 4800}, start("south road"), "from the south edge, under the south gate")
	assert.Less(t, roadDistance([]FieldRoad{roads["south road"]}, barrensSouthArrival), 1.0, "past the south arrival")
	assert.Less(t, dist(start("west road"), FieldPoint{X: 700, Y: 2000}), 150.0, "from the west ruins")
	assert.Less(t, dist(start("east road"), FieldPoint{X: 4900, Y: 2200}), 250.0, "from the east ruins")
	for _, name := range []string{"south road", "west road", "east road"} {
		assert.True(t, castleRingOf(layout).contains(end(name).X, end(name).Y), "the %s ends in the castle's ring", name)
	}
	assert.Less(t, dist(end("south road"), FieldPoint{X: 2800, Y: 2700}), 100.0, "the south road reaches the gatehouse")

	for _, o := range layout.Obstacles {
		for _, road := range layout.Roads {
			for i := 1; i < len(road.Points); i++ {
				a, b := road.Points[i-1], road.Points[i]
				assert.GreaterOrEqual(t, obstacleBox(o).distanceToSegment(a.X, a.Y, b.X, b.Y), 100.0,
					"keep-out %+v stands within 100 px of the %s", o, road.Name)
			}
		}
	}
}

// barrensKnightRoutes are the road knights' reserved routes, by road.
var barrensKnightRoutes = map[string][]FieldPoint{
	"south road": barrensSouthKnightRoute,
	"west road":  barrensWestKnightRoute,
	"east road":  barrensEastKnightRoute,
}

// nearAny is whether at stands within r of any of the points.
func nearAny(at FieldPoint, points []FieldPoint, r float64) bool {
	return slices.ContainsFunc(points, func(p FieldPoint) bool { return math.Hypot(at.X-p.X, at.Y-p.Y) < r })
}

// About 22 standard spawn points and 2 elite points, one in each ruin; 3
// chests, one in each ruin and on the battlefield. Every spawn point clear of
// every keep-out by PlayerRadius + 20, at least 260 px from every other and
// from the road knights' route points, 500 px from the south arrival, 400 px
// from the castle-door arrival and ResidentSpawnClearance from the
// Gatewarden's spot; every chest on open ground. R14, R18, R20.
func TestGreywoldBarrens_PopulationPointsKeepTheirClearances(t *testing.T) {
	barrens := GreywoldBarrens()
	layout := barrensLayoutOf(t)
	assert.Len(t, layout.SpawnPoints, 22)
	require.Len(t, layout.EliteSpawnPoints, 2)
	require.Len(t, layout.Chests, 3)

	hamlet, chapel := FieldPoint{X: 700, Y: 2000}, obstacleBox(barrensChapelRoom)
	within := func(at, place FieldPoint, r float64) bool { return math.Hypot(at.X-place.X, at.Y-place.Y) <= r }
	assert.True(t, within(layout.EliteSpawnPoints[0], hamlet, 300), "an elite in the west ruins")
	assert.True(t, chapel.contains(layout.EliteSpawnPoints[1].X, layout.EliteSpawnPoints[1].Y), "an elite in the ruined chapel")
	assert.True(t, within(layout.Chests[0], hamlet, 400), "a chest in the west ruins")
	assert.True(t, chapel.contains(layout.Chests[1].X, layout.Chests[1].Y), "a chest in the ruined chapel")
	assert.Less(t, layout.Chests[2].Y, castleRingOf(layout).Y, "a chest on the battlefield, north of the castle")

	var routePoints []FieldPoint
	for _, route := range barrensKnightRoutes {
		routePoints = append(routePoints, route...)
	}
	spawns := slices.Concat(layout.SpawnPoints, layout.EliteSpawnPoints)
	for i, at := range spawns {
		assert.True(t, at.X > 0 && at.Y > 0 && at.X < barrens.Width && at.Y < barrens.Height, "%+v inside the map", at)
		for _, o := range layout.Obstacles {
			assert.GreaterOrEqual(t, obstacleBox(o).distanceTo(at.X, at.Y), constants.PlayerRadius+20, "spawn %+v by the keep-out %+v", at, o)
		}
		assert.False(t, nearAny(at, spawns[i+1:], BarrensSpawnSpacing), "spawn %+v within 260 px of another", at)
		assert.False(t, nearAny(at, routePoints, BarrensSpawnSpacing), "spawn %+v within 260 px of a road knight's route", at)
		assert.False(t, nearAny(at, []FieldPoint{barrensSouthArrival}, 500), "spawn %+v by the south arrival", at)
		assert.False(t, nearAny(at, []FieldPoint{barrensCastleDoorArrival}, 400), "spawn %+v by the castle-door arrival", at)
		assert.False(t, nearAny(at, []FieldPoint{barrensGatewardenSpot}, constants.ResidentSpawnClearance), "spawn %+v in the Gatewarden's clearance", at)
	}
	for _, at := range layout.Chests {
		for _, o := range layout.Obstacles {
			assert.Greater(t, obstacleBox(o).distanceTo(at.X, at.Y), constants.PlayerRadius, "chest %+v by the keep-out %+v", at, o)
		}
	}
}

// The ground the later slices build on is open: every lore site, its key one
// of §I's nine, the Gatewarden's spot, the grass patch's wildflowers and the
// arrivals more than PlayerRadius from every keep-out; every road knight's
// route two points about 300 px apart on its road, its stretch clear of every
// keep-out by PlayerRadius + 20; no keep-out in the grass patch; every
// battlefield furnishing on open ground off the routes. R14, R17, R18; §I
// R46, R47.
func TestGreywoldBarrens_ReservesOpenGroundForTheLaterSlices(t *testing.T) {
	layout := barrensLayoutOf(t)
	keys := make([]string, 0, len(barrensLoreSites))
	for _, site := range barrensLoreSites {
		keys = append(keys, site.Key)
	}
	assert.ElementsMatch(t, []string{
		"barrens_milestone", "barrens_oath_stone", "barrens_toppled_king", "barrens_helm_cairn", "barrens_banner",
		"barrens_watchtower", "barrens_letter", "barrens_chapel_bell", "barrens_wildflowers",
	}, keys)

	open := map[string]FieldPoint{
		"the Gatewarden": barrensGatewardenSpot, "the south arrival": barrensSouthArrival, "the castle-door arrival": barrensCastleDoorArrival,
	}
	for _, site := range barrensLoreSites {
		open[site.Key] = site.At
	}
	for name, at := range open {
		for _, o := range layout.Obstacles {
			assert.Greater(t, obstacleBox(o).distanceTo(at.X, at.Y), constants.PlayerRadius, "%s at %+v by the keep-out %+v", name, at, o)
		}
	}
	grass := obstacleBox(barrensGrassPatch)
	for _, site := range barrensLoreSites {
		if site.Key == "barrens_wildflowers" {
			assert.True(t, grass.contains(site.At.X, site.At.Y), "the wildflowers grow in the grass patch")
		}
	}

	for name, route := range barrensKnightRoutes {
		require.Len(t, route, 2, "the %s knight's route", name)
		assert.InDelta(t, 300, math.Hypot(route[0].X-route[1].X, route[0].Y-route[1].Y), 60, "the %s knight's points about 300 px apart", name)
		road := slices.IndexFunc(layout.Roads, func(r FieldRoad) bool { return r.Name == name })
		require.GreaterOrEqual(t, road, 0)
		for _, at := range route {
			assert.Less(t, roadDistance(layout.Roads[road:road+1], at), 1.0, "the %s knight walks its road", name)
		}
		for _, o := range layout.Obstacles {
			assert.GreaterOrEqual(t, obstacleBox(o).distanceToSegment(route[0].X, route[0].Y, route[1].X, route[1].Y), constants.PlayerRadius+20,
				"the %s knight's route by the keep-out %+v", name, o)
		}
		for _, f := range barrensFurnishings {
			assert.GreaterOrEqual(t, segmentDistance(f.At, route[0], route[1]), 60.0, "the %s at %+v on the %s knight's route", f.Kind, f.At, name)
		}
	}
	for _, o := range layout.Obstacles {
		assert.False(t, grass.overlaps(obstacleBox(o)), "keep-out %+v in the grass patch", o)
		for _, f := range barrensFurnishings {
			assert.False(t, obstacleBox(o).contains(f.At.X, f.At.Y), "the %s at %+v inside the keep-out %+v", f.Kind, f.At, o)
		}
	}
}

// FS-94CK3 §I R46, R47. I-94CK3-14.

// barrensLoreClearance is how far every Barrens lore object stands from every
// spawn point, elite point and road knight's walk, so a reader is never on a
// monster's spot (FS-T1V3G's 200 px).
const barrensLoreClearance = 200.0

// The Barrens lays R46's nine lore objects, in its table's order, each on its
// reserved site: the watchtower's, the toppled king's and the helm cairn's on
// their stamps' lore spots, the wildflowers in the grass patch, the fallen
// bell inside the ruined chapel. Every one stands barrensLoreClearance from
// every spawn and elite point and every road knight's walk. FS-6J5F3's
// placement tests hold each off the keep-outs and reachable. R46.
func TestGreywoldBarrens_LaysItsNineLoreObjects(t *testing.T) {
	layout := barrensLayoutOf(t)

	keys := make([]string, 0, len(layout.LoreObjects))
	at := map[string]FieldPoint{}
	for _, object := range layout.LoreObjects {
		keys = append(keys, object.Key)
		at[object.Key] = object.At
	}
	require.Equal(t, []string{
		"barrens_milestone", "barrens_oath_stone", "barrens_toppled_king", "barrens_helm_cairn", "barrens_banner",
		"barrens_watchtower", "barrens_letter", "barrens_chapel_bell", "barrens_wildflowers",
	}, keys)
	assert.Equal(t, barrensLoreSites, layout.LoreObjects, "each on its reserved site")
	assert.Equal(t, StampWatchtower.LoreAt(barrensSouthWestTowerAt), at["barrens_watchtower"])
	assert.Equal(t, StampStatue.LoreAt(barrensToppledKingAt), at["barrens_toppled_king"])
	assert.Equal(t, StampCairn.LoreAt(barrensHelmCairnAt), at["barrens_helm_cairn"])
	assert.True(t, obstacleBox(barrensChapelRoom).contains(at["barrens_chapel_bell"].X, at["barrens_chapel_bell"].Y), "the bell inside the ruined chapel")

	for key, p := range at {
		for _, s := range slices.Concat(layout.SpawnPoints, layout.EliteSpawnPoints) {
			assert.GreaterOrEqual(t, math.Hypot(p.X-s.X, p.Y-s.Y), barrensLoreClearance, "%s by the spawn point %+v", key, s)
		}
		for name, route := range barrensKnightRoutes {
			assert.GreaterOrEqual(t, segmentDistance(p, route[0], route[1]), barrensLoreClearance, "%s on the %s knight's walk", key, name)
		}
	}

	layout.LoreObjects[0].At.X = -1
	assert.Equal(t, barrensLoreSites, barrensLayoutOf(t).LoreObjects, "handed out fresh")
}

// The Gatewarden's shade stands on his spot west of the castle-door path, his
// look his own and talk his only function (FS-6J5F3's placement tests hold
// him reachable, talk-only and clear of every spawn over every field); no
// spawn point, elite point or road knight's walk comes within
// ResidentSpawnClearance of him. R47.
func TestGreywoldBarrens_TheGatewardenKeepsTheGate(t *testing.T) {
	layout := barrensLayoutOf(t)

	require.Equal(t, []FixedResident{{ID: "gatewarden", Name: "Gatewarden", Appearance: "gatewarden", X: 2600, Y: 2820}}, layout.Residents)
	assert.Equal(t, barrensGatewardenSpot, FieldPoint{X: layout.Residents[0].X, Y: layout.Residents[0].Y})
	assert.Less(t, layout.Residents[0].X, barrensCastleDoor.At.X, "west of the castle-door path")
	assert.Empty(t, residentSpawnProblems(layout))
	for name, route := range barrensKnightRoutes {
		assert.GreaterOrEqual(t, segmentDistance(barrensGatewardenSpot, route[0], route[1]), constants.ResidentSpawnClearance, "the %s knight's walk", name)
	}
}

// Three lone undead knights walk the roads, one on the south road's middle
// stretch and one on each of the west and east roads: each an FS-THHST patrol
// over its road's reserved route, naming the knight alone as its own table,
// at THHST's pause. Every leg stays 500 px from the south arrival, 400 px
// from the castle-door arrival and ResidentSpawnClearance from the
// Gatewarden's spot; its clearance from the keep-outs, its spacing from the
// other spawns and its reach are the reserved-ground, population and
// reachability tests'. Routes are handed out fresh. R14, R18, §G R35.
func TestGreywoldBarrens_ThreeKnightsWalkTheRoads(t *testing.T) {
	layout := barrensLayoutOf(t)
	knight := []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}

	require.Len(t, layout.Patrols, 3)
	assert.Empty(t, patrolProblems(layout))
	walked := map[string]bool{}
	for _, patrol := range layout.Patrols {
		road := ""
		for name, route := range barrensKnightRoutes {
			if slices.Equal(route, patrol.Route) {
				road = name
			}
		}
		require.NotEmpty(t, road, "the route %+v is a road knight's", patrol.Route)
		walked[road] = true
		assert.Equal(t, knight, patrol.Creatures, "the %s knight names the knight alone", road)
		assert.Zero(t, patrol.Pause, "the %s knight: THHST's pause", road)

		from, to := patrol.Route[0], patrol.Route[1]
		assert.GreaterOrEqual(t, segmentDistance(barrensSouthArrival, from, to), 500.0, "the %s knight by the south arrival", road)
		assert.GreaterOrEqual(t, segmentDistance(barrensCastleDoorArrival, from, to), 400.0, "the %s knight by the castle-door arrival", road)
		assert.GreaterOrEqual(t, segmentDistance(barrensGatewardenSpot, from, to), constants.ResidentSpawnClearance, "the %s knight in the Gatewarden's clearance", road)
	}
	assert.Len(t, walked, 3, "one knight on each road")
	assert.Empty(t, residentSpawnProblems(layout))

	layout.Patrols[0].Route[0].X = -1
	layout.Patrols[0].Creatures[0].Archetype = components.MonsterArchetypeBoar
	again := barrensLayoutOf(t)
	assert.NotEqual(t, -1.0, again.Patrols[0].Route[0].X, "routes handed out fresh")
	assert.Equal(t, knight, again.Patrols[0].Creatures, "tables handed out fresh")
	assert.Equal(t, []FieldPoint{{X: 2820, Y: 3800}, {X: 2780, Y: 3500}}, barrensSouthKnightRoute, "the reserved route untouched")
}

// Every spawn point, chest, reserved point and the castle-door arrival is
// reachable on foot from the south arrival, the Barrens' reachability origin,
// by a 40 px flood fill. R14.
func TestGreywoldBarrens_EverythingReachableFromTheSouthArrival(t *testing.T) {
	layout := barrensLayoutOf(t)
	walkable := walkableFrom(GreywoldBarrens(), layout, floodCell)
	require.NotEmpty(t, walkable, "the south arrival stands on open ground")

	targets := map[string]FieldPoint{"the castle-door arrival": barrensCastleDoorArrival, "the Gatewarden": barrensGatewardenSpot}
	for _, site := range barrensLoreSites {
		targets[site.Key] = site.At
	}
	for name, route := range barrensKnightRoutes {
		targets[name+" knight's first point"], targets[name+" knight's second point"] = route[0], route[1]
	}
	for _, at := range slices.Concat(layout.SpawnPoints, layout.EliteSpawnPoints, layout.Chests) {
		targets[fmt.Sprintf("the point %v", at)] = at
	}
	for name, at := range targets {
		reached := slices.ContainsFunc(walkable, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= floodCell })
		assert.True(t, reached, "%s at %+v is reachable from the south arrival", name, at)
	}
}

// Two layouts are equal and share nothing. R1 (ADR-0117).
func TestGreywoldBarrens_HandsOutEqualUnsharedLayouts(t *testing.T) {
	first, second := barrensLayoutOf(t), barrensLayoutOf(t)
	require.Equal(t, first, second)

	first.Obstacles[0].X = -1
	first.Roads[0].Points[0].X = -1
	first.SpawnPoints[0].X = -1
	assert.Equal(t, second, barrensLayoutOf(t), "the keep-outs, roads and points are handed out fresh")
}

// A built Barrens holds a fallen soldier or fallen ghoul on every point and
// an undead knight on each road, each in the 12–16 band at the field factor;
// its elite points always hold an elite, named from Varnhold's prefixes; each
// road knight stands on its route's first point. R18, R19.
func TestGreywoldBarrens_BootedPopulation(t *testing.T) {
	place := GreywoldBarrens()
	layout := barrensLayoutOf(t)
	barrens := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	barrens.InitialFieldMapObjects(place, layout)

	standard, elites := len(layout.SpawnPoints), len(layout.EliteSpawnPoints)
	require.Len(t, monstersIn(barrens), standard+elites+len(layout.Patrols))
	for i := range barrens.fieldPopulation.spawns {
		m := spawnedAt(t, barrens, i)
		monster := monsterOf(m)
		if p := i - standard - elites; p >= 0 {
			assert.Equal(t, components.MonsterArchetypeUndeadKnight, monster.Archetype, "road knight %d", p)
			x, y := positionOf(t, m)
			assert.Equal(t, layout.Patrols[p].Route[0], FieldPoint{X: x, Y: y}, "road knight %d on its first point", p)
		} else {
			assert.Contains(t, []components.MonsterArchetype{components.MonsterArchetypeFallenSoldier, components.MonsterArchetypeFallenGhoul}, monster.Archetype)
		}
		assert.GreaterOrEqual(t, monster.Level, 12)
		assert.LessOrEqual(t, monster.Level, 16)
		assert.Equal(t, fieldFactored(monster.Archetype, monster.Level, place.StatFactor, monster.Elite), statsOf(t, m))
		if i >= standard && i < standard+elites {
			assert.True(t, monster.Elite, "point %d: an elite point is always elite", i)
		}
		if monster.Elite {
			var names []string
			for _, prefix := range VarnholdElitePrefixes {
				names = append(names, prefix+" "+monsterSheets[monster.Archetype].Name)
			}
			assert.Contains(t, names, monster.Name, "point %d: named from Varnhold's prefixes", i)
		}
	}
}
