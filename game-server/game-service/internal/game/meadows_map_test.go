package game

import (
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §Requirements 51–53. I-X2F2H-1.

// meadowsLayoutOf is the Meadows' hand-laid layout, which never fails to build.
func meadowsLayoutOf(t *testing.T) FieldLayout {
	t.Helper()

	layout, err := GentleMeadows().Layout.Layout()
	require.NoError(t, err, "a hand-laid layout always builds")
	return layout
}

// insideObstacle reports whether a body standing at (x, y) would overlap any
// keep-out area.
func insideObstacle(layout FieldLayout, x, y float64) bool {
	for _, o := range layout.Obstacles {
		if x+constants.PlayerRadius > o.X && x-constants.PlayerRadius < o.X+o.W &&
			y+constants.PlayerRadius > o.Y && y-constants.PlayerRadius < o.Y+o.H {
			return true
		}
	}
	return false
}

// The place's data: 4000 x 2600, hanging off the hub's Meadows gate, with the
// boar at levels 1–2 and the stated factors. R53, R63, R71; W1.
func TestGentleMeadows_IsTheEasyFieldEastOfTheHub(t *testing.T) {
	meadows := GentleMeadows()

	assert.Equal(t, FieldGentleMeadows, meadows.ID)
	assert.Equal(t, FieldID("gentle_meadows"), meadows.ID, "the id the client and the wire use")
	assert.Equal(t, constants.MeadowsMapWidth, meadows.Width)
	assert.Equal(t, constants.MeadowsMapHeight, meadows.Height)
	assert.Equal(t, 4000.0, meadows.Width)
	assert.Equal(t, 2600.0, meadows.Height)
	assert.Equal(t, components.GateDestinationMeadows, meadows.HubGate, "entered from the hub's east road")

	assert.Equal(t, []FieldCreature{{Archetype: "boar", Weight: 1}}, meadows.Creatures)
	assert.Equal(t, 1, meadows.MinLevel)
	assert.Equal(t, 2, meadows.MaxLevel)
	assert.Equal(t, 0.75, meadows.StatFactor)
	assert.Equal(t, 0.35, meadows.DropFactor)
	assert.Equal(t, 45.0, meadows.RespawnDelay, "a boar point respawns after 45 s (R72)")
}

// The entrance is on the west edge at its vertical middle, the road back to
// the hub's east gate, and a player arrives just inside it, beyond its range
// so arriving never sends them straight back out. R64; W6.
func TestGentleMeadows_EntranceOnTheWestEdgesMiddle(t *testing.T) {
	meadows := GentleMeadows()
	home := homeGate(meadows)

	assert.Less(t, home.At.X, meadows.Width*0.05, "the entrance is on the west edge")
	assert.Equal(t, meadows.Height/2, home.At.Y, "at the edge's vertical middle")
	assert.Equal(t, constants.FieldEntranceRange, home.Range)

	away := math.Hypot(home.Arrival.X-home.At.X, home.Arrival.Y-home.At.Y)
	assert.Greater(t, away, home.Range, "arriving is not standing at the entrance")
	assert.Less(t, away, 2*home.Range, "but just inside it")
	assert.True(t, home.Arrival.X > 0 && home.Arrival.Y > 0 && home.Arrival.X < meadows.Width && home.Arrival.Y < meadows.Height,
		"the arrival point is inside the map")
	assert.False(t, insideObstacle(meadowsLayoutOf(t), home.Arrival.X, home.Arrival.Y), "nobody arrives inside a tree")
}

// The east gate is on the east edge at its vertical middle and leads to the
// Wayfarers' Road, a player coming back from the Road arriving just inside it,
// beyond its range; the west entrance is still the one way to the hub. §N
// R84, R85; W6. I-X2F2H-17.
func TestGentleMeadows_EastGateLeadsToTheWayfarersRoad(t *testing.T) {
	meadows := GentleMeadows()

	east, ok := meadows.GateTo(FieldGateTo(FieldWayfarersRoad))
	require.True(t, ok, "the Meadows has a gate to the Road")
	assert.Equal(t, meadowsEastGate, east.At, "on the kept-clear east spot")
	assert.Greater(t, east.At.X, meadows.Width*0.95, "on the east edge")
	assert.Equal(t, meadows.Height/2, east.At.Y, "at the edge's vertical middle")
	assert.Equal(t, constants.FieldEntranceRange, east.Range)

	assert.Equal(t, meadowsEastArrival, east.Arrival)
	away := math.Hypot(east.Arrival.X-east.At.X, east.Arrival.Y-east.At.Y)
	assert.Greater(t, away, east.Range, "arriving is not standing at the gate")
	assert.Less(t, away, 2*east.Range, "but just inside it")
	assert.True(t, east.Arrival.X > 0 && east.Arrival.X < meadows.Width, "the arrival point is inside the map")
	assert.False(t, insideObstacle(meadowsLayoutOf(t), east.Arrival.X, east.Arrival.Y), "nobody arrives inside a tree")

	require.Len(t, meadows.Gates, 2, "the road home and the east gate, nothing else")
	assert.Equal(t, components.GateDestinationHub, meadows.Gates[0].Destination, "the west entrance is the road home")
	assert.Equal(t, homeGate(meadows).Arrival, meadows.homeArrival(), "an entrant from the hub still stands at the west arrival")
}

// The keep-outs: every one inside the map, at most 80 (W10), one pond of
// still water about 360 x 220 in the southern half, hedgerows (three runs at
// least), a den's overhang at each of the three dens, and the rest groves and
// rocks, more than the old map's seven and never a forest. R66, R67, R68,
// R70, R73, R76.
func TestGentleMeadows_KeepOutsWithinTheBudget(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)

	assert.LessOrEqual(t, len(layout.Obstacles), 80, "the keep-out budget")
	var water, hedges, dens, plain []FieldObstacle
	for _, o := range layout.Obstacles {
		assert.True(t, o.X >= 0 && o.Y >= 0 && o.X+o.W <= meadows.Width && o.Y+o.H <= meadows.Height,
			"keep-out %+v inside the map", o)
		switch o.Dressing {
		case components.WallDressingWater:
			water = append(water, o)
		case components.WallDressingHedge:
			hedges = append(hedges, o)
		case components.WallDressingDen:
			dens = append(dens, o)
		case components.WallDressingNone:
			plain = append(plain, o)
		default:
			t.Errorf("keep-out %+v has a kind this slice does not lay", o)
		}
	}

	require.Len(t, water, 1, "one pond")
	pond := water[0]
	assert.InDelta(t, 360, pond.W, 40, "about 360 wide")
	assert.InDelta(t, 220, pond.H, 30, "about 220 deep")
	assert.GreaterOrEqual(t, pond.Y, meadows.Height/2, "in the southern half")
	for _, gate := range []FieldPoint{homeGate(meadows).At, meadowsEastGate} {
		assert.Greater(t, (box{X: pond.X, Y: pond.Y, W: pond.W, H: pond.H}).distanceTo(gate.X, gate.Y), 800.0,
			"the pond lies away from the gate at %+v", gate)
	}

	assert.GreaterOrEqual(t, len(hedges), 3, "hedgerows")
	assert.Len(t, dens, 3, "a den's rock overhang at each of the three dens")
	// sparse: more groves and rocks than the old map's seven, under one per
	// 200 000 px² of ground, and no grove or rock larger than a cluster
	assert.Greater(t, len(plain), 7*2)
	assert.Less(t, float64(len(plain)), meadows.Width*meadows.Height/200_000)
	for _, o := range plain {
		assert.LessOrEqual(t, o.W*o.H, 200.0*200, "keep-out %+v is a cluster, not a wood", o)
	}
}

// From the west arrival a player walks to every spawn point, every lore
// object's reach, the hut's door, each den's camp points and the east gate's spot: no
// hedgerow or cluster, alone or together, closes off any ground. A flood fill
// over the walkable grid. R68, R69.
func TestGentleMeadows_EverythingReachableFromTheWestArrival(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)
	walkable := walkableFromHome(meadows, layout)
	require.NotEmpty(t, walkable, "the west arrival stands on open ground")

	reached := func(at FieldPoint, within float64) bool {
		for _, p := range walkable {
			if math.Hypot(p.x-at.X, p.y-at.Y) <= within {
				return true
			}
		}
		return false
	}
	// a grid point within half a cell's diagonal is standing on the spot
	const onTheSpot = reachCell
	for _, p := range layout.SpawnPoints {
		assert.True(t, reached(p, onTheSpot), "spawn point %+v", p)
	}
	for _, object := range layout.LoreObjects {
		assert.True(t, reached(object.At, constants.DefaultInteractableRange), "lore object %s", object.Key)
	}
	assert.True(t, reached(meadowsHutDoor, onTheSpot), "the hut site's door side")
	require.Len(t, layout.Camps, 3)
	for _, den := range layout.Camps {
		for _, spot := range den.Spots {
			assert.True(t, reached(spot.At, onTheSpot), "the den at %+v's camp point %+v", den.Centre, spot.At)
		}
	}
	assert.True(t, reached(meadowsEastArrival, onTheSpot), "the east gate's arrival")
	assert.True(t, reached(meadowsEastGate, constants.FieldEntranceRange), "the east gate's range")
}

// 28–32 boar spawn points over the open ground: none inside a keep-out, none
// within 400 px of either arrival point, none within 500 px of the hut site,
// and none within 400 px of a den site, which is reserved ground. At full
// strength the beasts per px² stay at or under the old map's 12 over 2000 x
// 1000, the three packs (3, 2 and 3 wolves) counted in. R71; W3, W5.
func TestGentleMeadows_SpawnPointsKeepTheirClearances(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)

	assert.GreaterOrEqual(t, len(layout.SpawnPoints), 28)
	assert.LessOrEqual(t, len(layout.SpawnPoints), 32)
	for _, p := range layout.SpawnPoints {
		assert.True(t, p.X > 0 && p.Y > 0 && p.X < meadows.Width && p.Y < meadows.Height,
			"spawn point %+v inside the map", p)
		assert.False(t, insideObstacle(layout, p.X, p.Y), "spawn point %+v clear of every keep-out", p)
		for _, arrival := range []FieldPoint{homeGate(meadows).Arrival, meadowsEastArrival} {
			assert.GreaterOrEqual(t, math.Hypot(p.X-arrival.X, p.Y-arrival.Y), 400.0,
				"spawn point %+v keeps 400 px from the arrival at %+v", p, arrival)
		}
		assert.GreaterOrEqual(t, math.Hypot(p.X-meadowsHutSite.X, p.Y-meadowsHutSite.Y), 500.0,
			"spawn point %+v keeps 500 px from the hut", p)
		for _, den := range meadowsDenSites {
			assert.GreaterOrEqual(t, math.Hypot(p.X-den.X, p.Y-den.Y), 400.0,
				"spawn point %+v keeps clear of the den site at %+v", p, den)
		}
	}

	packs := 0
	for _, den := range layout.Camps {
		packs += len(den.Spots)
	}
	density := float64(len(layout.SpawnPoints)+packs) / (meadows.Width * meadows.Height)
	assert.LessOrEqual(t, density, 12/(2000.0*1000))
}

// The reserved sites keep FS-X2F2H W5's distances from one another: dens 600
// px from either arrival, 800 px from the hut and 900 px apart; and nothing
// stands on them, so the slices that build on them only add. R78; W5.
func TestGentleMeadows_ReservedSitesKeepTheirDistances(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)

	require.Len(t, meadowsDenSites, 3)
	for i, den := range meadowsDenSites {
		for _, arrival := range []FieldPoint{homeGate(meadows).Arrival, meadowsEastArrival} {
			assert.GreaterOrEqual(t, math.Hypot(den.X-arrival.X, den.Y-arrival.Y), 600.0, "den %d from the arrival at %+v", i, arrival)
		}
		assert.GreaterOrEqual(t, math.Hypot(den.X-meadowsHutSite.X, den.Y-meadowsHutSite.Y), 800.0, "den %d from the hut", i)
		for _, other := range meadowsDenSites[i+1:] {
			assert.GreaterOrEqual(t, math.Hypot(den.X-other.X, den.Y-other.Y), 900.0, "den %d from the den at %+v", i, other)
		}
	}

	// each site has open ground round it, for the den, the hut and the gate to
	// stand on: none but a den's own overhang on a den's site
	for _, site := range append([]FieldPoint{meadowsHutSite, meadowsEastGate}, meadowsDenSites...) {
		for _, o := range layout.Obstacles {
			if o.Dressing == components.WallDressingDen && slices.Contains(meadowsDenSites, site) {
				continue
			}
			assert.Greater(t, (box{X: o.X, Y: o.Y, W: o.W, H: o.H}).distanceTo(site.X, site.Y), 200.0,
				"the keep-out %+v stands on the reserved site at %+v", o, site)
		}
	}
	assert.Equal(t, meadows.Width-homeGate(meadows).At.X, meadowsEastGate.X, "the east gate's spot mirrors the west's")
	assert.Equal(t, meadows.Height/2, meadowsEastGate.Y, "at the east edge's vertical middle")
}

// No keep-out pinches a hedgerow: every other keep-out stands at least 120 px
// from each of its runs, the width of a hedgerow's own breaks, so a hedgerow
// never closes off ground with a grove or rock beside it. R68.
func TestGentleMeadows_NothingPinchesAHedgerow(t *testing.T) {
	layout := meadowsLayoutOf(t)
	for i, run := range layout.Obstacles {
		if run.Dressing != components.WallDressingHedge {
			continue
		}
		for j, other := range layout.Obstacles {
			if i == j || (other.Dressing == components.WallDressingHedge && sameLine(run, other)) {
				continue
			}
			assert.GreaterOrEqual(t, gapBetween(run, other), 120.0, "hedgerow run %+v and keep-out %+v", run, other)
		}
	}
}

// gapBetween is the open ground between two keep-outs: zero when they touch.
func gapBetween(a, b FieldObstacle) float64 {
	dx := math.Max(0, math.Max(a.X-(b.X+b.W), b.X-(a.X+a.W)))
	dy := math.Max(0, math.Max(a.Y-(b.Y+b.H), b.Y-(a.Y+a.H)))
	return math.Hypot(dx, dy)
}

// sameLine is true for two runs of one hedgerow; their breaks are
// StampHedgerow's, pinned by its own test.
func sameLine(a, b FieldObstacle) bool {
	return (a.X == b.X && a.W == b.W) || (a.Y == b.Y && a.H == b.H)
}

// Fixed, not generated: every channel on every pod lays the Meadows out the
// same, from its placed stamps, and a caller cannot change the map data
// through what it was handed. R65, R66 (D19).
func TestGentleMeadows_LayoutIsFixedAndLaidFromStamps(t *testing.T) {
	first := meadowsLayoutOf(t)
	assert.Equal(t, first, meadowsLayoutOf(t), "two calls lay the same map")
	dens, err := meadowsDens()
	require.NoError(t, err)
	assert.Equal(t, LayStamps(slices.Concat(meadowsStamps, dens)).Obstacles, first.Obstacles, "every keep-out comes from a placed stamp")

	first.Obstacles[0].X = -1
	first.SpawnPoints[0].X = -1
	first.LoreObjects[0].At.X = -1

	again := meadowsLayoutOf(t)
	assert.NotEqual(t, -1.0, again.Obstacles[0].X, "the map data is not shared with a caller")
	assert.NotEqual(t, -1.0, again.SpawnPoints[0].X)
	assert.NotEqual(t, -1.0, again.LoreObjects[0].At.X)
}

// The Meadows holds its five lore objects: the toppled shrine at the shrine
// ruin's heart, the shepherd's grave north of the pond, and the three boundary
// stones near the west, north and east edges, the east one beside the track to
// the east gate but out of its range; their keys the client's table reads, none
// within 200 px of a spawn point. FS-6J5F3 §E R34, its copy and places FS-X2F2H
// R79, R80.
func TestGentleMeadows_LaysItsFiveLoreObjects(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)

	at := map[string]FieldPoint{}
	for _, object := range layout.LoreObjects {
		at[object.Key] = object.At
		for _, p := range layout.SpawnPoints {
			assert.GreaterOrEqual(t, math.Hypot(p.X-object.At.X, p.Y-object.At.Y), 200.0,
				"%s keeps 200 px from the spawn point %+v", object.Key, p)
		}
	}
	require.Len(t, at, 5)
	for _, key := range []string{
		"meadows_toppled_shrine", "meadows_shepherd_grave",
		"meadows_boundary_stone_west", "meadows_boundary_stone_north", "meadows_boundary_stone_east",
	} {
		require.Contains(t, at, key)
	}

	assert.Equal(t, meadowsShrineRuin, at["meadows_toppled_shrine"], "the shrine lies at its ruin's heart")
	var pond FieldObstacle
	for _, o := range layout.Obstacles {
		if o.Dressing == components.WallDressingWater {
			pond = o
		}
	}
	grave := at["meadows_shepherd_grave"]
	assert.Less(t, grave.Y, pond.Y, "the grave stands north of the pond")
	assert.True(t, grave.X >= pond.X && grave.X <= pond.X+pond.W, "over it")
	assert.Less(t, pond.Y-grave.Y, 300.0, "close by")
	assert.Less(t, at["meadows_boundary_stone_north"].Y, meadows.Height*0.1, "the north stone stands near the north edge")
	assert.Less(t, at["meadows_boundary_stone_west"].X, meadows.Width*0.1, "the west stone stands near the west edge")

	east := at["meadows_boundary_stone_east"]
	assert.Greater(t, east.X, meadows.Width*0.9, "the east stone stands near the east edge")
	assert.Less(t, math.Abs(east.Y-meadowsEastGate.Y), 200.0, "beside the track to the east gate")
	assert.Greater(t, math.Hypot(east.X-meadowsEastGate.X, east.Y-meadowsEastGate.Y),
		constants.FieldEntranceRange+constants.DefaultInteractableRange, "reading it never takes the gate")
}

// Three dens of 3, 2 and 3 wolves, one on each reserved den site: each an
// FS-THHST camp round its den's mouth naming the wolf and its own band, 2–4,
// its den's `den` overhang behind its camp points, and its group respawn
// FS-THHST's camp default, 180 s. The place's own table and band stay the
// boars', so no wolf ever rolls at a standard spawn point. R76–R78; M3, M5,
// W2, W3.
func TestGentleMeadows_ThreeWolfDens(t *testing.T) {
	meadows := GentleMeadows()
	layout := meadowsLayoutOf(t)

	require.Len(t, layout.Camps, 3)
	var packs []int
	for i, den := range layout.Camps {
		packs = append(packs, len(den.Spots))
		assert.Equal(t, meadowsDenSites[i], den.Centre, "den %d stands on its reserved site", i)
		assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeWolf}}, den.Creatures, "den %d names the wolf", i)
		assert.Equal(t, MeadowsWolfMinLevel, den.MinLevel)
		assert.Equal(t, MeadowsWolfMaxLevel, den.MaxLevel)
		assert.Zero(t, den.RespawnDelay, "the camp default")
		assert.Equal(t, 180.0, FieldCampRespawnDelay, "a pack respawns 180 s after its last member dies (R77)")

		var overhangs []FieldObstacle
		for _, o := range layout.Obstacles {
			if o.Dressing == components.WallDressingDen && obstacleBox(o).distanceTo(den.Centre.X, den.Centre.Y) < 200 {
				overhangs = append(overhangs, o)
			}
		}
		require.Len(t, overhangs, 1, "den %d has its overhang", i)
		for _, spot := range den.Spots {
			assert.False(t, insideObstacle(layout, spot.At.X, spot.At.Y), "den %d's camp point %+v stands on open ground", i, spot.At)
			assert.Greater(t, spot.At.Y, overhangs[0].Y+overhangs[0].H, "round the den's mouth, in front of its overhang")
		}
	}
	assert.Equal(t, []int{3, 2, 3}, packs)
	assert.Equal(t, 2, MeadowsWolfMinLevel)
	assert.Equal(t, 4, MeadowsWolfMaxLevel)

	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 1}}, meadows.Creatures, "the boar alone at a standard point")
	assert.Equal(t, 1, meadows.MinLevel)
	assert.Equal(t, 2, meadows.MaxLevel)
}
