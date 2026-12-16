package game

import (
	"fmt"
	"math"
	"reflect"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ADR-0117; FS-X2F2H §Change: A sprawling Meadows R65. I-X2F2H-12.

// A stamp of every kind of entry a layout holds, given relative to its origin.
// The first of each list fills every field it has (TestLayStamps_EveryEntryFixtureIsFilled
// holds it to that), so a field LayStamps drops shows in the laying.
var everyEntryStamp = FieldStamp{
	Name: "every entry",
	Piece: FieldLayout{
		Obstacles:        []FieldObstacle{{X: 3, Y: 4, W: 40, H: 30, Dressing: components.WallDressingWater}},
		SpawnPoints:      []FieldPoint{{X: 10, Y: 20}},
		EliteSpawnPoints: []FieldPoint{{X: 5, Y: 5}},
		Camps: []FieldCamp{{
			Centre:       FieldPoint{X: 50, Y: 50},
			Spots:        []FieldCampSpot{{At: FieldPoint{X: 40, Y: 60}, Archetype: components.MonsterArchetypeBanditBrute, Elite: eliteRule(FieldEliteNever)}},
			Creatures:    []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 2}},
			MinLevel:     2,
			MaxLevel:     4,
			RespawnDelay: 45,
			TetherRadius: 300,
		}},
		Patrols: []FieldPatrol{{
			Route:     []FieldPoint{{X: 6, Y: 7}, {X: 100, Y: 7}},
			Pause:     2,
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeGhoul, Weight: 1}},
		}},
		Bosses: []FieldBoss{
			{
				At: FieldPoint{X: 1, Y: 1}, Creature: components.MonsterArchetypeTroll, Name: "Gorrath", Level: 4,
				Chamber: FieldChamber{Centre: &FieldPoint{X: 2, Y: 2}, Radius: 90}, RespawnDelay: 600,
			},
			{At: FieldPoint{X: 70, Y: 70}, Chamber: FieldChamber{Radius: 90}},
		},
		Dormant: []FieldDormant{{
			Name: "crypt_sarcophagus", Prop: components.DormantPropSarcophagus, At: FieldPoint{X: 12, Y: 14}, WakeRadius: 80,
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeGhoul, Weight: 3}},
		}},
		Chests:             []FieldPoint{{X: 30, Y: 8}},
		PersonalContainers: []FieldPersonalContainer{{Name: "chamber_urn", At: FieldPoint{X: 12, Y: 6}, Kind: components.ContainerKindUrn}},
		LoreObjects:        []FieldLoreObject{{Key: "a_stone", At: FieldPoint{X: 15, Y: 25}}},
		Residents: []FixedResident{
			{ID: "a_hermit", Name: "a hermit", Appearance: "hermit", X: 22, Y: 33, Function: components.NPCFunctionStoryteller},
		},
		Buildings: []townBuilding{{
			Name: "a hut", X: 100, Y: 100, W: 240, H: 240, DoorFace: hubDoorEast,
			Partition:   &hubPartition{X: 200, DoorOnEastFace: true},
			Furnishings: []hubFurnishing{{Kind: "cot", X: 150, Y: 150, W: 30, H: 60}},
		}},
		Roads:    []FieldRoad{{Name: "a track", Points: []FieldPoint{{X: 4, Y: 9}, {X: 80, Y: 12}}}},
		Ground:   []FieldGroundPatch{{X: 9, Y: 11, W: 520, H: 360, Look: FieldGroundTilled}},
		Dressing: []FieldDressing{{At: FieldPoint{X: 8, Y: 16}, Look: FieldDressingDune}},
	},
}

// Every field of FieldLayout, and of the first entry of each of its lists,
// down through its nested lists and structs, is filled in everyEntryStamp. A
// field added later and left zero here fails, naming what LayStamps must
// learn to lay; the laying test then catches LayStamps dropping it.
func TestLayStamps_EveryEntryFixtureIsFilled(t *testing.T) {
	assertFilled(t, reflect.ValueOf(everyEntryStamp.Piece), "FieldLayout")
}

// assertFilled fails for every zero field under v, by its path from root.
func assertFilled(t *testing.T, v reflect.Value, path string) {
	t.Helper()
	if v.IsZero() {
		t.Errorf("%s is zero in everyEntryStamp: fill it there, and teach LayStamps (field_stamps.go) to lay %s, offset by the stamp's origin if it is a point, copied if it is a list", path, path)
		return
	}
	switch v.Kind() {
	case reflect.Struct:
		for i := range v.NumField() {
			assertFilled(t, v.Field(i), path+"."+v.Type().Field(i).Name)
		}
	case reflect.Slice:
		assertFilled(t, v.Index(0), path+"[0]")
	case reflect.Pointer:
		assertFilled(t, v.Elem(), path)
	}
}

// Placing a stamp offsets every entry by its origin, keeping each entry's
// size, kind, names and timings; a boss chamber with no centre still has none
// (it means the boss point). R65.
func TestLayStamps_OffsetsEveryEntryByItsOrigin(t *testing.T) {
	layout := LayStamps([]PlacedStamp{{Stamp: everyEntryStamp, At: FieldPoint{X: 1000, Y: 200}}})

	assert.Equal(t, FieldLayout{
		Obstacles:        []FieldObstacle{{X: 1003, Y: 204, W: 40, H: 30, Dressing: components.WallDressingWater}},
		SpawnPoints:      []FieldPoint{{X: 1010, Y: 220}},
		EliteSpawnPoints: []FieldPoint{{X: 1005, Y: 205}},
		Camps: []FieldCamp{{
			Centre:       FieldPoint{X: 1050, Y: 250},
			Spots:        []FieldCampSpot{{At: FieldPoint{X: 1040, Y: 260}, Archetype: components.MonsterArchetypeBanditBrute, Elite: eliteRule(FieldEliteNever)}},
			Creatures:    []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 2}},
			MinLevel:     2,
			MaxLevel:     4,
			RespawnDelay: 45,
			TetherRadius: 300,
		}},
		Patrols: []FieldPatrol{{
			Route:     []FieldPoint{{X: 1006, Y: 207}, {X: 1100, Y: 207}},
			Pause:     2,
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeGhoul, Weight: 1}},
		}},
		Bosses: []FieldBoss{
			{
				At: FieldPoint{X: 1001, Y: 201}, Creature: components.MonsterArchetypeTroll, Name: "Gorrath", Level: 4,
				Chamber: FieldChamber{Centre: &FieldPoint{X: 1002, Y: 202}, Radius: 90}, RespawnDelay: 600,
			},
			{At: FieldPoint{X: 1070, Y: 270}, Chamber: FieldChamber{Radius: 90}},
		},
		Dormant: []FieldDormant{{
			Name: "crypt_sarcophagus", Prop: components.DormantPropSarcophagus, At: FieldPoint{X: 1012, Y: 214}, WakeRadius: 80,
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeGhoul, Weight: 3}},
		}},
		Chests:             []FieldPoint{{X: 1030, Y: 208}},
		PersonalContainers: []FieldPersonalContainer{{Name: "chamber_urn", At: FieldPoint{X: 1012, Y: 206}, Kind: components.ContainerKindUrn}},
		LoreObjects:        []FieldLoreObject{{Key: "a_stone", At: FieldPoint{X: 1015, Y: 225}}},
		Residents: []FixedResident{
			{ID: "a_hermit", Name: "a hermit", Appearance: "hermit", X: 1022, Y: 233, Function: components.NPCFunctionStoryteller},
		},
		Buildings: []townBuilding{{
			Name: "a hut", X: 1100, Y: 300, W: 240, H: 240, DoorFace: hubDoorEast,
			Partition:   &hubPartition{X: 1200, DoorOnEastFace: true},
			Furnishings: []hubFurnishing{{Kind: "cot", X: 1150, Y: 350, W: 30, H: 60}},
		}},
		Roads:    []FieldRoad{{Name: "a track", Points: []FieldPoint{{X: 1004, Y: 209}, {X: 1080, Y: 212}}}},
		Ground:   []FieldGroundPatch{{X: 1009, Y: 211, W: 520, H: 360, Look: FieldGroundTilled}},
		Dressing: []FieldDressing{{At: FieldPoint{X: 1008, Y: 216}, Look: FieldDressingDune}},
	}, layout)
	assert.Equal(t, 200.0, everyEntryStamp.Piece.Buildings[0].Partition.X, "the stamp's partition is untouched")
	assert.Equal(t, 150.0, everyEntryStamp.Piece.Buildings[0].Furnishings[0].X, "the stamp's furnishings are untouched")
}

// A chamber centred on the stamp's own origin is a centre like any other: it
// is offset with the stamp, never read as "no centre". R65; FS-THHST §F R27.
func TestLayStamps_OffsetsAChamberCentredOnTheStampOrigin(t *testing.T) {
	tomb := FieldStamp{Name: "tomb", Piece: FieldLayout{Bosses: []FieldBoss{
		{At: FieldPoint{X: 80, Y: 0}, Chamber: FieldChamber{Centre: &FieldPoint{X: 0, Y: 0}}},
	}}}

	layout := LayStamps([]PlacedStamp{{Stamp: tomb, At: FieldPoint{X: 2000, Y: 900}}})

	require.Len(t, layout.Bosses, 1)
	assert.Equal(t, FieldPoint{X: 2080, Y: 900}, layout.Bosses[0].At)
	require.NotNil(t, layout.Bosses[0].Chamber.Centre)
	assert.Equal(t, FieldPoint{X: 2000, Y: 900}, *layout.Bosses[0].Chamber.Centre)
	assert.Equal(t, FieldPoint{X: 0, Y: 0}, *tomb.Piece.Bosses[0].Chamber.Centre, "the stamp's centre is untouched")
}

// Several placed stamps compose in order, one stamp laid twice making two of
// each of its entries; laying none is an empty layout. R65.
func TestLayStamps_ComposesThePlacedStampsInOrder(t *testing.T) {
	rock := FieldStamp{Name: "rock", Piece: FieldLayout{Obstacles: []FieldObstacle{{W: 60, H: 50}}}}
	pond := FieldStamp{Name: "pond", Piece: FieldLayout{Obstacles: []FieldObstacle{{W: 360, H: 220, Dressing: components.WallDressingWater}}}}

	layout := LayStamps([]PlacedStamp{
		{Stamp: rock, At: FieldPoint{X: 10, Y: 10}},
		{Stamp: pond, At: FieldPoint{X: 500, Y: 900}},
		{Stamp: rock, At: FieldPoint{X: 20, Y: 30}},
	})

	assert.Equal(t, []FieldObstacle{
		{X: 10, Y: 10, W: 60, H: 50},
		{X: 500, Y: 900, W: 360, H: 220, Dressing: components.WallDressingWater},
		{X: 20, Y: 30, W: 60, H: 50},
	}, layout.Obstacles)
	assert.Empty(t, layout.SpawnPoints)
	assert.Equal(t, FieldLayout{}, LayStamps(nil))
}

// What LayStamps hands back shares nothing with the stamp: changing it, down
// to a camp's spots and their elite rules, a patrol's route, a dormant slot's
// creatures, a resident's spot, a road's points, a ground patch and a
// dressing entry's point, leaves the next laying as it was.
// R66 (copies, as the Meadows' layout always handed out).
func TestLayStamps_HandsOutCopies(t *testing.T) {
	placed := []PlacedStamp{{Stamp: everyEntryStamp, At: FieldPoint{X: 100, Y: 100}}}
	first := LayStamps(placed)
	first.Obstacles[0].X = -1
	first.Camps[0].Spots[0].At.X = -1
	*first.Camps[0].Spots[0].Elite = FieldEliteAlways
	first.Camps[0].Creatures[0].Weight = 9
	first.Patrols[0].Route[0].X = -1
	first.Bosses[0].Chamber.Centre.X = -1
	first.Dormant[0].At.X = -1
	first.Dormant[0].Creatures[0].Weight = 9
	first.Residents[0].X = -1
	first.Roads[0].Points[0].X = -1
	first.Ground[0].X = -1
	first.Dressing[0].At.X = -1

	assert.Equal(t, LayStamps(placed), LayStamps(placed))
	again := LayStamps(placed)
	assert.Equal(t, 103.0, again.Obstacles[0].X)
	assert.Equal(t, 140.0, again.Camps[0].Spots[0].At.X)
	assert.Equal(t, FieldEliteNever, *again.Camps[0].Spots[0].Elite)
	assert.Equal(t, 2.0, again.Camps[0].Creatures[0].Weight)
	assert.Equal(t, 106.0, again.Patrols[0].Route[0].X)
	assert.Equal(t, FieldPoint{X: 102, Y: 102}, *again.Bosses[0].Chamber.Centre)
	assert.Equal(t, FieldPoint{X: 112, Y: 114}, again.Dormant[0].At)
	assert.Equal(t, 3.0, again.Dormant[0].Creatures[0].Weight)
	assert.Equal(t, 122.0, again.Residents[0].X)
	assert.Equal(t, 104.0, again.Roads[0].Points[0].X)
	assert.Equal(t, 109.0, again.Ground[0].X)
	assert.Equal(t, 108.0, again.Dressing[0].At.X)
	assert.Equal(t, 3.0, everyEntryStamp.Piece.Obstacles[0].X, "the stamp itself is untouched")
}

// A hedgerow is its runs, each a `hedge` keep-out, along its line from the
// origin, broken by gaps of at least 120 px; across runs east, else south.
// R68, R73.
func TestStampHedgerow_RunsBrokenByGaps(t *testing.T) {
	for _, across := range []bool{true, false} {
		runs := StampHedgerow(3, 280, across).Piece.Obstacles
		assert.Len(t, runs, 3)
		for i, run := range runs {
			assert.Equal(t, components.WallDressingHedge, run.Dressing)
			if i == 0 {
				assert.Equal(t, FieldPoint{}, FieldPoint{X: run.X, Y: run.Y}, "the first run starts at the origin")
				continue
			}
			prev := runs[i-1]
			if across {
				assert.Equal(t, prev.Y, run.Y, "one line")
				assert.GreaterOrEqual(t, run.X-(prev.X+prev.W), 120.0, "the gap before run %d", i)
				assert.Greater(t, run.W, run.H, "a run is long and thin along its line")
			} else {
				assert.Equal(t, prev.X, run.X, "one line")
				assert.GreaterOrEqual(t, run.Y-(prev.Y+prev.H), 120.0, "the gap before run %d", i)
				assert.Greater(t, run.H, run.W, "a run is long and thin along its line")
			}
		}
	}
}

// FS-W7RM2 §C R10: the Road's stamps, shared for later zones. I-W7RM2-1.

// A copse is a denser tree cluster: several grove-sized keep-outs with no
// kind, packed so nothing walks between them, still a cluster and not a wood.
func TestStampCopse_IsADenseClusterOfGroves(t *testing.T) {
	trees := StampCopse.Piece.Obstacles
	require.GreaterOrEqual(t, len(trees), 3, "denser than a grove")

	cluster := box{X: trees[0].X, Y: trees[0].Y, W: trees[0].W, H: trees[0].H}
	for _, tree := range trees {
		assert.Equal(t, components.WallDressingNone, tree.Dressing, "trees carry no kind")
		assert.GreaterOrEqual(t, min(tree.W, tree.H), 100.0, "each keep-out reads as a grove by the client's size rule")
		cluster = cluster.union(obstacleBox(tree))
	}
	for i, tree := range trees[1:] {
		touches := false
		for _, other := range trees[:i+1] {
			touches = touches || obstacleBox(tree).overlaps(obstacleBox(other))
		}
		assert.True(t, touches, "keep-out %+v shares ground with one before it: no body walks through the copse", tree)
	}
	assert.LessOrEqual(t, max(cluster.W, cluster.H), 400.0, "a copse, not a wood")
}

// A stream run is a length of `water` running south from its origin in rects
// StreamWidth wide, each one drift px east of the last and sharing an edge
// with it, so nothing walks or shoots between them; its length is the whole
// run's.
func TestStampStreamRun_IsAnUnbrokenLengthOfWater(t *testing.T) {
	for _, drift := range []float64{0, 30, -45} {
		rects := StampStreamRun(1050, drift).Piece.Obstacles
		require.NotEmpty(t, rects)

		assert.Equal(t, FieldPoint{}, FieldPoint{X: rects[0].X, Y: rects[0].Y}, "the run starts at its origin")
		last := rects[len(rects)-1]
		assert.Equal(t, 1050.0, last.Y+last.H, "the run is as long as asked")
		for i, rect := range rects {
			assert.Equal(t, components.WallDressingWater, rect.Dressing)
			assert.Equal(t, float64(StreamWidth), rect.W)
			if i == 0 {
				continue
			}
			prev := rects[i-1]
			assert.Equal(t, prev.Y+prev.H, rect.Y, "rect %d follows on from the one before", i)
			assert.Equal(t, prev.X+drift, rect.X, "rect %d drifts by %g", i, drift)
			assert.Greater(t, StreamWidth-math.Abs(rect.X-prev.X), 2*constants.PlayerRadius, "rect %d shares an edge wider than a body with the one before", i)
		}
	}
}

// A stream is its legs laid end to end from its head: each leg a stream run,
// starting square under the last rect of the one before, after that leg's gap
// (none for a bend), so the open ground between runs is the gaps and nothing
// else. R10, R11.
func TestLayStream_LaysItsLegsEndToEnd(t *testing.T) {
	legs := []StreamLeg{{Length: 450, Drift: 20, Gap: StreamCrossingGap}, {Length: 300, Drift: -10}, {Length: 200}}

	placed := LayStream(FieldPoint{X: 1000}, legs)

	require.Len(t, placed, 3)
	for i, p := range placed {
		assert.Equal(t, StampStreamRun(legs[i].Length, legs[i].Drift), p.Stamp, "leg %d is a stream run", i)
	}
	assert.Equal(t, FieldPoint{X: 1000}, placed[0].At, "from its head")
	// three rects drifting 20 east, then the crossing's gap
	assert.Equal(t, FieldPoint{X: 1040, Y: 450 + StreamCrossingGap}, placed[1].At, "under the first run's last rect, past its gap")
	// two rects drifting 10 west, and a bend: no gap
	assert.Equal(t, FieldPoint{X: 1030, Y: 450 + StreamCrossingGap + 300}, placed[2].At, "under the second run's last rect, straight on")
	water := LayStamps(placed).Obstacles
	last := water[len(water)-1]
	assert.Equal(t, 450.0+StreamCrossingGap+300+200, last.Y+last.H, "as long as its legs and gaps")
}

// The bandit camp's shape: a `camp_fire` keep-out on its centre, one or two
// `tent` keep-outs, and one camp of 2–4 member spots within 140 px of the fire,
// each spot clear of every keep-out. FS-W7RM2 §C R10, §D R16.
func TestStampBanditCamp_IsAFireTentsAndMemberSpots(t *testing.T) {
	for _, tt := range []struct{ tents, members int }{{1, 2}, {2, 3}, {2, 4}, {1, 4}} {
		stamp, err := StampBanditCamp(tt.tents, tt.members)
		require.NoError(t, err)
		piece := stamp.Piece

		var fires, tents []FieldObstacle
		for _, o := range piece.Obstacles {
			switch o.Dressing {
			case components.WallDressingCampFire:
				fires = append(fires, o)
			case components.WallDressingTent:
				tents = append(tents, o)
			default:
				t.Errorf("the camp lays a keep-out of kind %q", o.Dressing)
			}
		}
		require.Len(t, fires, 1, "one fire")
		assert.True(t, obstacleBox(fires[0]).contains(0, 0), "the fire is on the camp's centre")
		assert.Len(t, tents, tt.tents)

		require.Len(t, piece.Camps, 1)
		camp := piece.Camps[0]
		assert.Equal(t, FieldPoint{}, camp.Centre)
		assert.Len(t, camp.Spots, tt.members)
		for _, spot := range camp.Spots {
			assert.LessOrEqual(t, math.Hypot(spot.At.X, spot.At.Y), 140.0, "spot %+v round the fire", spot.At)
			for _, o := range piece.Obstacles {
				assert.Greater(t, obstacleBox(o).distanceTo(spot.At.X, spot.At.Y), constants.PlayerRadius, "spot %+v clear of %+v", spot.At, o)
			}
		}
	}
}

// A camp of more or fewer tents or members than its shape has is refused,
// never quietly clamped to one it does have: the zone laying it hears so from
// its layout. FS-W7RM2 §C R10, §D R16.
func TestStampBanditCamp_RefusesCountsOutOfRange(t *testing.T) {
	for _, tt := range []struct{ tents, members int }{{0, 2}, {3, 2}, {1, 1}, {1, 5}, {-1, -1}} {
		_, err := StampBanditCamp(tt.tents, tt.members)
		assert.ErrorIs(t, err, ErrStampOutOfRange, "%d tents, %d members", tt.tents, tt.members)
	}
}

// FS-RSRDG §A R2, R5, R6, R9: the desert stamps. I-RSRDG-2.

// kindsOf is how many keep-outs of each kind a piece lays.
func kindsOf(piece FieldLayout) map[components.WallDressing]int {
	kinds := map[components.WallDressing]int{}
	for _, o := range piece.Obstacles {
		kinds[o.Dressing]++
	}
	return kinds
}

// A dune cluster is 1–2 sandstone outcrops, up to 2 spawn points the Sands'
// spacing apart and clear of its rock, and dune dressing; dunes never block.
// R2, R7, R8.
func TestStampDuneCluster_IsOutcropsSpawnsAndDunes(t *testing.T) {
	for _, stamp := range []FieldStamp{StampDuneCluster, StampDuneClusterSmall} {
		t.Run(stamp.Name, func(t *testing.T) {
			piece := stamp.Piece
			assert.Equal(t, map[components.WallDressing]int{components.WallDressingOutcrop: len(piece.Obstacles)}, kindsOf(piece), "outcrops only")
			assert.True(t, len(piece.Obstacles) >= 1 && len(piece.Obstacles) <= 2, "1-2 outcrops")
			assert.True(t, len(piece.SpawnPoints) >= 1 && len(piece.SpawnPoints) <= 2, "up to 2 spawn points")
			for i, p := range piece.SpawnPoints {
				for _, o := range piece.Obstacles {
					assert.Greater(t, obstacleBox(o).distanceTo(p.X, p.Y), 2*constants.PlayerRadius, "spawn point %+v clear of %+v", p, o)
				}
				for _, q := range piece.SpawnPoints[i+1:] {
					assert.GreaterOrEqual(t, math.Hypot(p.X-q.X, p.Y-q.Y), AshmarSandsSpawnSpacing)
				}
			}
			require.NotEmpty(t, piece.Dressing)
			for _, d := range piece.Dressing {
				assert.Contains(t, []FieldDressingLook{FieldDressingDune, FieldDressingDuneRipple, FieldDressingScrub}, d.Look)
			}
		})
	}
	assert.Len(t, StampDuneCluster.Piece.SpawnPoints, 2, "the full cluster holds two")
}

// An outcrop is a rock group: two or more `outcrop` keep-outs and nothing
// else. R2.
func TestStampOutcrop_IsARockGroup(t *testing.T) {
	piece := StampOutcrop.Piece
	assert.GreaterOrEqual(t, len(piece.Obstacles), 2)
	assert.Equal(t, map[components.WallDressing]int{components.WallDressingOutcrop: len(piece.Obstacles)}, kindsOf(piece))
	assert.Equal(t, FieldLayout{Obstacles: piece.Obstacles}, piece, "rock only")
}

// The lore props: a statue, a stele, an obelisk with its stele, each its
// lore object on open ground right before a keep-out of its kind, within
// reach of it, so the prop blocks where it is drawn (FS-6J5F3 R2). A bone
// field is bones and, where it is given a key, its lore object, and blocks
// nothing. R2, R6, R9.
func TestDesertLoreStamps_StandTheirObjectBeforeTheirProp(t *testing.T) {
	tests := []struct {
		name  string
		stamp FieldStamp
		kinds map[components.WallDressing]int
	}{
		{"statue", StampBuriedStatue("a_statue"), map[components.WallDressing]int{components.WallDressingStatue: 1}},
		{"stele", StampStele("a_statue"), map[components.WallDressing]int{components.WallDressingStele: 1}},
		{"obelisk", StampObelisk("a_statue"), map[components.WallDressing]int{components.WallDressingObelisk: 1, components.WallDressingStele: 1}},
		{"mastaba", StampMastaba("a_statue"), map[components.WallDressing]int{components.WallDressingMastaba: 1, components.WallDressingStele: 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			piece := tt.stamp.Piece
			assert.Equal(t, tt.kinds, kindsOf(piece))
			require.Len(t, piece.LoreObjects, 1)
			lore := piece.LoreObjects[0]
			assert.Equal(t, "a_statue", lore.Key)
			nearest := math.Inf(1)
			for _, o := range piece.Obstacles {
				assert.False(t, obstacleBox(o).contains(lore.At.X, lore.At.Y), "the object stands outside %+v", o)
				nearest = min(nearest, obstacleBox(o).distanceTo(lore.At.X, lore.At.Y))
			}
			assert.Less(t, nearest, constants.DefaultInteractableRange, "its prop stands right behind it")
		})
	}

	bones := StampBoneField("a_skin").Piece
	assert.Empty(t, bones.Obstacles, "bones are walked over")
	assert.Equal(t, []FieldLoreObject{{Key: "a_skin"}}, bones.LoreObjects)
	require.NotEmpty(t, bones.Dressing)
	for _, d := range bones.Dressing {
		assert.Equal(t, FieldDressingBones, d.Look)
	}
	assert.Empty(t, StampBoneField("").Piece.LoreObjects, "a bone field with no key holds no lore")
}

// A mastaba stands on its door, its origin: the `mastaba` keep-out behind
// the doorway, its door point clear of it on open ground, its arrival point
// 160 px south of the door and outside a door's range, its stele outside that
// range too, so the tomb slices only add the door gate. R2, R4.
func TestStampMastaba_KeepsItsDoorAndArrivalClear(t *testing.T) {
	piece := StampMastaba("a_stele").Piece
	door, arrival := FieldPoint{}, MastabaArrival(FieldPoint{})

	assert.Equal(t, FieldPoint{Y: 160}, arrival)
	assert.Greater(t, math.Hypot(arrival.X-door.X, arrival.Y-door.Y), constants.FieldEntranceRange, "arriving is not standing at the door")
	for _, o := range piece.Obstacles {
		box := obstacleBox(o)
		assert.GreaterOrEqual(t, box.distanceTo(door.X, door.Y), constants.PlayerRadius, "the door point stands clear of %+v", o)
		assert.Greater(t, box.distanceTo(arrival.X, arrival.Y), constants.PlayerRadius, "the arrival point stands clear of %+v", o)
		if o.Dressing == components.WallDressingMastaba {
			assert.LessOrEqual(t, box.Y+box.H, door.Y, "the mastaba stands behind, north of, its door")
			assert.True(t, box.X < door.X && door.X < box.X+box.W, "its doorway is in its south face")
		}
	}
	stele := piece.LoreObjects[0].At
	assert.Greater(t, math.Hypot(stele.X-door.X, stele.Y-door.Y), constants.FieldEntranceRange, "the stele stands outside the door's range")
}

// The oasis is a `water` pool, a ring of `palm` keep-outs, reeds, and its
// keeper on the pool's south bank, standing clear of every wall and within
// talk range of open ground. R2, R5.
func TestStampOasis_IsAPoolPalmsAndItsKeeper(t *testing.T) {
	piece := StampOasis("ishra", "Ishra", "lantern_bearer").Piece

	kinds := kindsOf(piece)
	assert.Equal(t, 1, kinds[components.WallDressingWater], "one pool")
	assert.GreaterOrEqual(t, kinds[components.WallDressingPalm], 5, "a ring of palms")
	assert.Len(t, kinds, 2, "water and palms only")

	require.Len(t, piece.Residents, 1)
	keeper := piece.Residents[0]
	assert.Equal(t, "Ishra", keeper.Name)
	assert.Equal(t, "lantern_bearer", keeper.Appearance)
	assert.Equal(t, components.NPCFunctionNone, keeper.Function)
	var pool box
	for _, o := range piece.Obstacles {
		assert.Greater(t, obstacleBox(o).distanceTo(keeper.X, keeper.Y), constants.PlayerRadius, "%s stands clear of %+v", keeper.Name, o)
		if o.Dressing == components.WallDressingWater {
			pool = obstacleBox(o)
		}
	}
	assert.Greater(t, keeper.Y, pool.Y+pool.H, "on the south bank")
	assert.Less(t, keeper.Y-(pool.Y+pool.H), constants.NPCInteractRange, "right at the water")
	assert.True(t, pool.contains(0, 0), "the pool is at the oasis' centre")

	require.NotEmpty(t, piece.Dressing)
	for _, d := range piece.Dressing {
		assert.Equal(t, FieldDressingReeds, d.Look)
	}
}

// The cleft, on its gate point: two tall `cliff` flanks either side of a
// 200 px gap running north to south and a `cliff` back closing its south end,
// each 100 px clear of the gate, so the gate stands at a dead-end pocket's
// inner end, open only to the north; eight dunes heaped against the flanks'
// outer sides; no lore object, no stele, nothing that reads as a sign.
// FS-R1SG7 §B R7.
func TestStampCleft_IsTwoCliffsAndABackRoundItsGate(t *testing.T) {
	piece := StampCleft.Piece
	gate := FieldPoint{}

	assert.Equal(t, []FieldObstacle{
		{X: -300, Y: -200, W: 200, H: 360, Dressing: components.WallDressingCliff},
		{X: 100, Y: -200, W: 200, H: 360, Dressing: components.WallDressingCliff},
		{X: -100, Y: 100, W: 200, H: 60, Dressing: components.WallDressingCliff},
	}, piece.Obstacles, "the west flank, the east flank and the back")
	for _, o := range piece.Obstacles {
		assert.Equal(t, 100.0, obstacleBox(o).distanceTo(gate.X, gate.Y), "the gate stands 100 px clear of %+v", o)
	}
	west, east := obstacleBox(piece.Obstacles[0]), obstacleBox(piece.Obstacles[1])
	assert.Equal(t, 200.0, east.X-(west.X+west.W), "a 200 px gap between the flanks")

	require.Len(t, piece.Dressing, 8, "eight dunes")
	for _, d := range piece.Dressing {
		assert.Equal(t, FieldDressingDune, d.Look)
		outside := d.At.X < west.X || d.At.X > east.X+east.W
		assert.True(t, outside, "the dune at %+v is heaped on a flank's outer side, not in the gap", d.At)
		assert.Less(t, min(west.distanceTo(d.At.X, d.At.Y), east.distanceTo(d.At.X, d.At.Y)), 200.0, "the dune at %+v stands close against a flank", d.At)
	}

	assert.Empty(t, piece.LoreObjects, "no lore object, no stele")
	assert.Equal(t, FieldLayout{Obstacles: piece.Obstacles, Dressing: piece.Dressing}, piece, "cliffs and dunes only")
}

// union is the smallest box holding both.
func (b box) union(o box) box {
	x, y := min(b.X, o.X), min(b.Y, o.Y)
	return box{X: x, Y: y, W: max(b.X+b.W, o.X+o.W) - x, H: max(b.Y+b.H, o.Y+o.H) - y}
}

// A den lays 2 or 3 wolves, its shape's spots; a pack of any other size is
// refused, never a boot panic nor an empty camp: the zone laying it hears so
// from its layout. FS-X2F2H §Change: A sprawling Meadows R76; FS-THHST §B R7.
func TestStampWolfDen_RefusesAPackOutOfRange(t *testing.T) {
	for _, pack := range []int{2, 3} {
		stamp, err := StampWolfDen(pack, 0, 0)
		require.NoError(t, err, "a pack of %d", pack)
		require.Len(t, stamp.Piece.Camps, 1)
		assert.Len(t, stamp.Piece.Camps[0].Spots, pack)
	}
	for _, pack := range []int{-1, 0, 1, 4} {
		_, err := StampWolfDen(pack, 0, 0)
		assert.ErrorIs(t, err, ErrStampOutOfRange, "a pack of %d", pack)
	}
}

// FS-94CK3 §B R9, §E R22: the Barrens' outdoor stamps, shared for later
// zones. I-94CK3-4.

// The castle stamp laid at the curtain's north-west corner is §E R22's solid
// footprint: one curtain rect, no courtyard, a 240 x 240 tower centred on
// each of its corners and the gatehouse proud of its south face, each naming
// its kind.
func TestStampCastle_IsTheSolidFootprint(t *testing.T) {
	laid := LayStamps([]PlacedStamp{{Stamp: StampCastle, At: FieldPoint{X: 2100, Y: 1500}}}).Obstacles

	tower := func(cx, cy float64) FieldObstacle {
		return FieldObstacle{X: cx - 120, Y: cy - 120, W: 240, H: 240, Dressing: components.WallDressingCastleTower}
	}
	assert.Equal(t, []FieldObstacle{
		{X: 2100, Y: 1500, W: 1400, H: 1000, Dressing: components.WallDressingCastleCurtain},
		tower(2100, 1500), tower(3500, 1500), tower(2100, 2500), tower(3500, 2500),
		{X: 2640, Y: 2500, W: 320, H: 160, Dressing: components.WallDressingCastleGatehouse},
	}, laid)
}

// Each outdoor stamp's keep-outs name their kind where it has one: a ruin is
// 2–4 `ruin` rects broken by gaps a body walks through; a watchtower, a
// statue and a cairn one rect of their size and kind, their lore object's
// spot beside it on open ground; a dead grove unkinded, each keep-out a
// grove by the client's size rule.
func TestBarrensStamps_KeepOutsNameTheirKind(t *testing.T) {
	for _, ruin := range []FieldStamp{StampRuinL, StampRuinLTurned, StampRuinU} {
		t.Run(ruin.Name, func(t *testing.T) {
			walls := ruin.Piece.Obstacles
			assert.True(t, len(walls) >= 2 && len(walls) <= 4, "2–4 rects, not %d", len(walls))
			for i, w := range walls {
				assert.Equal(t, components.WallDressingRuin, w.Dressing)
				for _, other := range walls[i+1:] {
					assert.GreaterOrEqual(t, gapBetween(w, other), 2*constants.PlayerRadius,
						"%+v and %+v are broken by a gap a body walks through", w, other)
				}
			}
		})
	}

	for _, tt := range []struct {
		stamp LoreStamp
		size  float64
		kind  components.WallDressing
	}{
		{StampWatchtower, 120, components.WallDressingWatchtower},
		{StampStatue, 60, components.WallDressingStatue},
		{StampCairn, 80, components.WallDressingCairn},
	} {
		t.Run(tt.stamp.Name, func(t *testing.T) {
			require.Len(t, tt.stamp.Piece.Obstacles, 1)
			o := tt.stamp.Piece.Obstacles[0]
			assert.Equal(t, FieldObstacle{W: tt.size, H: tt.size, Dressing: tt.kind}, o)
			near := obstacleBox(o).distanceTo(tt.stamp.LoreSpot.X, tt.stamp.LoreSpot.Y)
			assert.Greater(t, near, constants.PlayerRadius, "the lore object stands on open ground")
			assert.LessOrEqual(t, near, constants.DefaultInteractableRange, "beside its keep-out")
			assert.Equal(t, FieldPoint{X: 1000 + tt.stamp.LoreSpot.X, Y: 500 + tt.stamp.LoreSpot.Y}, tt.stamp.LoreAt(FieldPoint{X: 1000, Y: 500}))
		})
	}

	trees := StampDeadGrove.Piece.Obstacles
	require.NotEmpty(t, trees)
	for _, tree := range trees {
		assert.Equal(t, components.WallDressingNone, tree.Dressing, "dressed by the size rule")
		assert.GreaterOrEqual(t, min(tree.W, tree.H), 100.0, "a grove, not a rock")
	}
}

// FS-RSRDG §B R11, R12, R14–R17: the tomb kit. I-RSRDG-6.

// roomUnderTest is a tomb kit room under test: its stamp, the inner floor it
// encloses round its origin, and an open spot inside to flood from.
type roomUnderTest struct {
	name  string
	stamp FieldStamp
	inner box
	start point
}

// tombRoomsOpenedOn is every room stamp of the kit with the openings given,
// each at a size the FS names.
func tombRoomsOpenedOn(t *testing.T, openings ...TombOpening) []roomUnderTest {
	t.Helper()
	must := func(s FieldStamp, err error) FieldStamp {
		t.Helper()
		require.NoError(t, err)
		return s
	}
	inner := func(w, h float64) box { return box{X: -w / 2, Y: -h / 2, W: w, H: h} }
	return []roomUnderTest{
		{"entrance hall", must(StampEntranceHall("a_mural", openings...)), inner(400, 320), point{x: 0, y: -60}},
		{"burial chamber, small", must(StampBurialChamber(BurialChamber{Name: "west", Size: TombChamberSmall, Sarcophagi: 4, Openings: openings})), inner(420, 320), point{x: 0, y: 60}},
		{"burial chamber, large", must(StampBurialChamber(BurialChamber{Name: "east", Size: TombChamberLarge, Sarcophagi: 4, JarsLore: "some_jars", Openings: openings})), inner(560, 440), point{x: 0, y: 60}},
		{"side chamber", must(StampSideChamber(openings...)), inner(260, 220), point{x: 0, y: 60}},
		{"stair landing", must(StampStairLanding(openings...)), inner(300, 260), point{x: 0, y: 60}},
		{"king's chamber", must(StampKingsChamber(KingsChamber{Name: "kings", King: FieldBoss{Name: "A King", Creature: components.MonsterArchetypeMummyKing, Level: 20}, Sarcophagi: 6, Openings: openings})), inner(720, 560), point{x: 0, y: 60}},
	}
}

// floodRoom is every grid point a body walks to from the room's start,
// within margin of its inner floor.
func floodRoom(room roomUnderTest, margin float64) []point {
	foot := box{X: room.inner.X - margin, Y: room.inner.Y - margin, W: room.inner.W + 2*margin, H: room.inner.H + 2*margin}
	return reachableWithin(room.start, foot, layoutWalls(room.stamp.Piece), 10)
}

// Every room of the kit is closed by its `wall` keep-outs but for its
// openings: shut, nothing inside walks out; opened on each side, a body walks
// out through each opening, a corridor's width, and nowhere else. R11.
func TestTombRooms_AreClosedButForTheirOpenings(t *testing.T) {
	for _, room := range tombRoomsOpenedOn(t) {
		t.Run(room.name+", shut", func(t *testing.T) {
			reached := floodRoom(room, 200)
			require.NotEmpty(t, reached, "the start stands on open floor")
			for _, p := range reached {
				require.True(t, room.inner.contains(p.x, p.y), "walked out of the shut room at %+v", p)
			}
			assert.Positive(t, kindsOf(room.stamp.Piece)[components.WallDressingWall])
		})
	}

	sides := []TombOpening{{Side: TombNorth}, {Side: TombEast, Along: 20}, {Side: TombSouth, Along: -40}, {Side: TombWest}}
	for _, room := range tombRoomsOpenedOn(t, sides...) {
		t.Run(room.name+", opened", func(t *testing.T) {
			// within its walls: the only ground off the floor is in an opening
			out := map[TombSide]bool{}
			for _, p := range floodRoom(room, TombWallThickness) {
				side, along, ok := bandOf(room.inner, p)
				if !ok {
					continue
				}
				out[side] = true
				for _, o := range sides {
					if o.Side == side {
						assert.LessOrEqual(t, math.Abs(along-o.Along), TombCorridorWidth/2, "in the %v wall at %+v, out of its opening", side, p)
					}
				}
			}
			assert.Len(t, out, len(sides), "a body walks out through every opening")
		})
	}
}

// bandOf is which wall band round the floor inner p stands in, and how far
// along that side from its middle; not ok on the floor.
func bandOf(inner box, p point) (TombSide, float64, bool) {
	midX, midY := inner.X+inner.W/2, inner.Y+inner.H/2
	switch {
	case p.y < inner.Y:
		return TombNorth, p.x - midX, true
	case p.y > inner.Y+inner.H:
		return TombSouth, p.x - midX, true
	case p.x > inner.X+inner.W:
		return TombEast, p.y - midY, true
	case p.x < inner.X:
		return TombWest, p.y - midY, true
	}
	return 0, 0, false
}

// An opening that would run over a room's corner is refused, never a gap cut
// into the next side. R11.
func TestTombRooms_RefuseAnOpeningPastTheirCorner(t *testing.T) {
	_, err := StampSideChamber(TombOpening{Side: TombNorth, Along: 100})
	assert.ErrorIs(t, err, ErrStampOutOfRange, "260 wide: a 140 gap 100 off its middle runs past the corner")
	_, err = StampEntranceHall("a_mural", TombOpening{Side: TombWest, Along: -100})
	assert.ErrorIs(t, err, ErrStampOutOfRange)
	_, err = StampSideChamber(TombOpening{Side: TombNorth, Along: 60})
	assert.NoError(t, err)
}

// pointsOf is every point a body must stand at or beside in a stamp: its
// dormant slots, chests, lore objects, spawn points and boss points.
func pointsOf(piece FieldLayout) []FieldPoint {
	points := append(append(append([]FieldPoint{}, piece.Chests...), piece.SpawnPoints...), piece.EliteSpawnPoints...)
	for _, slot := range piece.Dormant {
		points = append(points, slot.At)
	}
	for _, lore := range piece.LoreObjects {
		points = append(points, lore.At)
	}
	for _, boss := range piece.Bosses {
		points = append(points, boss.At)
	}
	return points
}

// What stands in each room stands on its floor, clear of every keep-out and
// walked to from inside: its slots, chest, lore object and boss point, and the
// hall's door and arrival, the landing's stairs and arrival. Each room's
// braziers are R17's: one in the hall and a burial chamber, two in the king's
// chamber, none in a side chamber or on a landing; its dressing the tombs'
// looks. R11, R17.
func TestTombRooms_StandTheirContentsOnTheirFloor(t *testing.T) {
	braziers := map[string]int{
		"entrance hall": 1, "burial chamber, small": 1, "burial chamber, large": 1,
		"side chamber": 0, "stair landing": 0, "king's chamber": 2,
	}
	spots := map[string][]FieldPoint{
		"entrance hall": {EntranceHallDoor(FieldPoint{}), EntranceHallArrival(FieldPoint{})},
		"stair landing": {StairLandingStairs(FieldPoint{}), StairLandingArrival(FieldPoint{})},
	}
	tombLooks := []FieldDressingLook{FieldDressingGold, FieldDressingUrn, FieldDressingGlyphPanel, FieldDressingSarcophagusOpen}
	for _, room := range tombRoomsOpenedOn(t) {
		t.Run(room.name, func(t *testing.T) {
			piece := room.stamp.Piece
			assert.Equal(t, braziers[room.name], kindsOf(piece)[components.WallDressingBrazier], "braziers")
			reached := floodRoom(room, 0)
			for _, at := range append(pointsOf(piece), spots[room.name]...) {
				assert.True(t, room.inner.contains(at.X, at.Y), "%+v on the floor", at)
				assert.False(t, insideObstacle(piece, at.X, at.Y), "%+v clear of every keep-out", at)
				assert.True(t, slices.ContainsFunc(reached, func(p point) bool { return math.Hypot(p.x-at.X, p.y-at.Y) <= 20 }), "%+v walked to", at)
			}
			for _, d := range piece.Dressing {
				assert.Contains(t, tombLooks, d.Look)
			}
		})
	}
}

// The hall's arrival point stands outside its door's range, so arriving
// never takes a body straight back out; its lore object is its glyph panel's.
// R12, R17.
func TestStampEntranceHall_ArrivesOutsideItsDoorsRange(t *testing.T) {
	at := FieldPoint{X: 300, Y: 1100}
	door, arrival := EntranceHallDoor(at), EntranceHallArrival(at)
	assert.Greater(t, math.Hypot(arrival.X-door.X, arrival.Y-door.Y), constants.FieldEntranceRange)

	hall, err := StampEntranceHall("a_mural")
	require.NoError(t, err)
	require.Len(t, hall.Piece.LoreObjects, 1)
	assert.Equal(t, "a_mural", hall.Piece.LoreObjects[0].Key)
	assert.Greater(t, math.Hypot(hall.Piece.LoreObjects[0].At.X-EntranceHallDoor(FieldPoint{}).X, hall.Piece.LoreObjects[0].At.Y-EntranceHallDoor(FieldPoint{}).Y), constants.FieldEntranceRange, "read outside the door's range")
	assert.Contains(t, hall.Piece.Dressing, FieldDressing{At: hall.Piece.LoreObjects[0].At.offset(0, -50), Look: FieldDressingGlyphPanel}, "the panel it reads")

	landing := StairLandingStairs(at)
	assert.Greater(t, math.Hypot(StairLandingArrival(at).X-landing.X, StairLandingArrival(at).Y-landing.Y), constants.FieldEntranceRange)
}

// A burial chamber lays its sarcophagi as dormant slots named from it, the
// prop a sarcophagus at the default wake radius, rolling the place's table;
// more than its floor holds is refused. Given its jars' key, it stands a
// `canopic` keep-out with the lore object right before it. R11, R14, R17;
// FS-THHST §E R18, R20.
func TestStampBurialChamber_LaysNamedSarcophagiAndItsJars(t *testing.T) {
	chamber, err := StampBurialChamber(BurialChamber{Name: "west", Size: TombChamberSmall, Sarcophagi: 3})
	require.NoError(t, err)
	var names []string
	for _, slot := range chamber.Piece.Dormant {
		names = append(names, slot.Name)
		assert.Equal(t, components.DormantPropSarcophagus, slot.Prop)
		assert.Zero(t, slot.WakeRadius, "the default 180 px")
		assert.Empty(t, slot.Creatures, "the place's table: the mummy")
	}
	assert.Equal(t, []string{"west_sarcophagus_1", "west_sarcophagus_2", "west_sarcophagus_3"}, names)
	assert.Empty(t, chamber.Piece.LoreObjects, "no jars named, none laid")
	assert.Zero(t, kindsOf(chamber.Piece)[components.WallDressingCanopic])

	for _, size := range []TombChamberSize{TombChamberSmall, TombChamberLarge} {
		_, err := StampBurialChamber(BurialChamber{Name: "x", Size: size, Sarcophagi: 7})
		assert.ErrorIs(t, err, ErrStampOutOfRange)
		_, err = StampBurialChamber(BurialChamber{Name: "x", Size: size, Sarcophagi: -1})
		assert.ErrorIs(t, err, ErrStampOutOfRange)
	}

	jars, err := StampBurialChamber(BurialChamber{Name: "east", Size: TombChamberLarge, Sarcophagi: 2, JarsLore: "some_jars"})
	require.NoError(t, err)
	require.Len(t, jars.Piece.LoreObjects, 1)
	lore := jars.Piece.LoreObjects[0]
	assert.Equal(t, "some_jars", lore.Key)
	require.Equal(t, 1, kindsOf(jars.Piece)[components.WallDressingCanopic])
	for _, o := range jars.Piece.Obstacles {
		if o.Dressing == components.WallDressingCanopic {
			assert.Less(t, obstacleBox(o).distanceTo(lore.At.X, lore.At.Y), constants.DefaultInteractableRange, "the jars stand right behind it")
		}
	}
}

// The king's chamber stands its king on its boss point, the chamber centred
// on the stamp's origin at 420 px, and lays its 4–6 sarcophagi inside that
// radius, named from it; a dressing sarcophagus with no monster in it stands
// behind the king. R11, R14, R16; §D R25.
func TestStampKingsChamber_StandsItsKingAndItsCourt(t *testing.T) {
	king := FieldBoss{Name: "A King", Creature: components.MonsterArchetypeMummyKing, Level: 20, RespawnDelay: 900}
	stamp, err := StampKingsChamber(KingsChamber{Name: "kings", King: king, Sarcophagi: 5})
	require.NoError(t, err)

	laid := LayStamps([]PlacedStamp{{Stamp: stamp, At: FieldPoint{X: 1000, Y: 700}}})
	require.Len(t, laid.Bosses, 1)
	boss := laid.Bosses[0]
	assert.Equal(t, KingsChamberBossPoint(FieldPoint{X: 1000, Y: 700}), boss.At)
	require.NotNil(t, boss.Chamber.Centre)
	assert.Equal(t, FieldPoint{X: 1000, Y: 700}, *boss.Chamber.Centre, "centred on the stamp")
	assert.Equal(t, TombKingChamberRadius, boss.Chamber.Radius)
	assert.Equal(t, 420.0, TombKingChamberRadius)
	boss.At, boss.Chamber = FieldPoint{}, FieldChamber{}
	assert.Equal(t, king, boss, "the king as given")

	require.Len(t, laid.Dormant, 5)
	for i, slot := range laid.Dormant {
		assert.Equal(t, fmt.Sprintf("kings_sarcophagus_%d", i+1), slot.Name)
		assert.Equal(t, components.DormantPropSarcophagus, slot.Prop)
		assert.Less(t, math.Hypot(slot.At.X-1000, slot.At.Y-700), TombKingChamberRadius, "inside the chamber")
	}
	assert.Equal(t, 1, kindsOf(laid)[components.WallDressingSarcophagus], "a dressing sarcophagus")

	for _, n := range []int{3, 7} {
		_, err := StampKingsChamber(KingsChamber{Name: "kings", King: king, Sarcophagi: n})
		assert.ErrorIs(t, err, ErrStampOutOfRange, "%d sarcophagi", n)
	}
}

// A side chamber holds one container point; a corridor is two `wall`
// keep-outs a corridor's width apart running length px from its origin; a
// corridor turn is open on its two sides and walled on the others; a
// collapsed passage is a corridor sealed at its far end by `rubble`. R11.
func TestTombPassages_RunAndTurnAsLaid(t *testing.T) {
	side, err := StampSideChamber()
	require.NoError(t, err)
	assert.Len(t, side.Piece.Chests, 1)

	for _, run := range []TombSide{TombNorth, TombEast, TombSouth, TombWest} {
		corridor, err := StampTombCorridor(run, 200)
		require.NoError(t, err)
		require.Len(t, corridor.Piece.Obstacles, 2)
		a, b := corridor.Piece.Obstacles[0], corridor.Piece.Obstacles[1]
		assert.Equal(t, map[components.WallDressing]int{components.WallDressingWall: 2}, kindsOf(corridor.Piece))
		assert.Equal(t, TombCorridorWidth, gapBetween(a, b), "two bodies pass")
		assert.Equal(t, obstacleBox(a).union(obstacleBox(b)), corridorBox(run, 200), "running %v", run)
	}
	_, err = StampTombCorridor(TombEast, 0)
	assert.ErrorIs(t, err, ErrStampOutOfRange)

	turn, err := StampTombCorridorTurn(TombWest, TombSouth)
	require.NoError(t, err)
	inner := box{X: -TombCorridorWidth / 2, Y: -TombCorridorWidth / 2, W: TombCorridorWidth, H: TombCorridorWidth}
	out := map[TombSide]bool{}
	for _, p := range floodRoom(roomUnderTest{stamp: turn, inner: inner}, TombWallThickness) {
		if side, _, ok := bandOf(inner, p); ok {
			out[side] = true
		}
	}
	assert.Equal(t, map[TombSide]bool{TombWest: true, TombSouth: true}, out, "open west and south, walled north and east")
	_, err = StampTombCorridorTurn(TombWest, TombEast)
	assert.ErrorIs(t, err, ErrStampOutOfRange, "a turn turns")

	collapsed, err := StampCollapsedPassage(TombNorth, 160)
	require.NoError(t, err)
	assert.Equal(t, 1, kindsOf(collapsed.Piece)[components.WallDressingRubble])
	shut := floodRoom(roomUnderTest{stamp: collapsed, inner: box{X: -70, Y: -160, W: 140, H: 160}, start: point{y: -10}}, 20)
	require.NotEmpty(t, shut)
	for _, p := range shut {
		assert.Greater(t, p.y, -100.0, "sealed by its rubble at its far end: %+v", p)
	}
}

// corridorBox is where a corridor of length running from the origin stands,
// walls and all.
func corridorBox(run TombSide, length float64) box {
	across := TombCorridorWidth/2 + TombWallThickness
	switch run {
	case TombNorth:
		return box{X: -across, Y: -length, W: 2 * across, H: length}
	case TombEast:
		return box{X: 0, Y: -across, W: length, H: 2 * across}
	case TombSouth:
		return box{X: -across, Y: 0, W: 2 * across, H: length}
	default:
		return box{X: -length, Y: -across, W: length, H: 2 * across}
	}
}
