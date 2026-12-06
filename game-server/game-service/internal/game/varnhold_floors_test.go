package game

import (
	"math"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-94CK3 §A R1, R3, R5, R6, §B R10–R14, §F R27, R28, R32, R33; Edge State
// "Death on F1 after arriving from the Barrens". I-94CK3-7.

// The Great Hall's place: 2 400 × 1 800, levels 15–16 at the field stat
// factor, a 0.75 drop factor and a 240 s respawn, the undead knight alone its
// table, standard posts rolled, Varnhold's prefixes, chests restocking at
// 600 s; its gates the entry door back to the Barrens and the stair up to
// the Galleries, its reachability origin the entry arrival. R27, R28, R32,
// §B R14.
func TestVarnholdHall_IsTheCastlesFirstFloor(t *testing.T) {
	hall := VarnholdHall()

	assert.Equal(t, FieldID("varnhold_hall"), hall.ID, "the id the client and the wire use (D19)")
	assert.Equal(t, 2400.0, hall.Width)
	assert.Equal(t, 1800.0, hall.Height)

	assert.Equal(t, 15, hall.MinLevel)
	assert.Equal(t, 16, hall.MaxLevel)
	assert.Equal(t, FieldStatFactor, hall.StatFactor)
	assert.Equal(t, 0.75, hall.DropFactor)
	assert.Equal(t, 240.0, hall.RespawnDelay)
	assert.Equal(t, 600.0, hall.ChestRestockDelay)
	assert.Equal(t, FieldEliteRolled, hall.StandardElites)
	assert.Equal(t, VarnholdElitePrefixes, hall.ElitePrefixes)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}, hall.Creatures, "only knights stand inside (D11)")
	assert.Empty(t, hall.EliteCreatures, "its elite posts roll the same table")

	assert.Empty(t, hall.HubGate, "never entered from the hub")
	assert.Equal(t, []FieldGate{
		{
			At: FieldPoint{X: 1200, Y: 1760}, Range: constants.FieldEntranceRange,
			Destination: FieldGateTo(FieldGreywoldBarrens), Arrival: FieldPoint{X: 1200, Y: 1580},
		},
		{
			At: FieldPoint{X: 2200, Y: 100}, Range: constants.FieldEntranceRange,
			Destination: FieldGateTo(FieldVarnholdGalleries), Arrival: FieldPoint{X: 2200, Y: 300},
		},
	}, hall.Gates, "the entry door back to the Barrens first, then the stair up to F2")
	assert.Equal(t, FieldPoint{X: 1200, Y: 1580}, hall.Origin, "reached from the entry arrival (R14)")
}

// The plan stands as the kit's checks ask: its cells tile the bounds on the
// 40 px grid, each keeps its kind, a flood from each arrival reaches every
// cell but the sealed store, its rects fit the floor budget (the count
// logged) and its posts, chests and decor stand clear. R10–R14, R33.
func TestVarnholdHall_PassesTheFloorKitsChecks(t *testing.T) {
	plan := varnholdHallPlan()

	assert.Empty(t, castleTilingProblems(plan))
	assert.Empty(t, castleCellProblems(plan))
	assert.Empty(t, castleFloodProblems(plan))
	assert.Empty(t, castleBudgetProblems(t, plan, VarnholdFloorWallBudget))
	assert.Empty(t, castleClearanceProblems(plan))

	assert.Equal(t, []FieldPoint{{X: 1200, Y: 1580}, {X: 2200, Y: 300}}, plan.Arrivals(),
		"the entry arrival and the north-east stair's landing (R27)")
	var sealed []string
	for _, c := range plan.Cells {
		if c.Kind == CastleCellSealed {
			sealed = append(sealed, c.Name)
		}
	}
	assert.Equal(t, []string{"store"}, sealed, "the store alone is sealed")
}

// Its layout is the plan stamped: the derived walls and furniture, 7 posts
// and 2 elite posts (barracks B's and the chapel's), none in the stair hall,
// and a chest in the vestry and the guardroom. Two layouts are equal and
// share nothing. R28.
func TestVarnholdHall_LaysItsPlan(t *testing.T) {
	layout, err := VarnholdHall().Layout.Layout()
	require.NoError(t, err)

	rects, err := varnholdHallPlan().KeepOuts()
	require.NoError(t, err)
	assert.Equal(t, rects, layout.Obstacles)
	assert.Len(t, layout.SpawnPoints, 7)
	assert.Len(t, layout.EliteSpawnPoints, 2)
	assert.Len(t, layout.Chests, 2)

	cell := func(at FieldPoint) string { return castleCellAt(varnholdHallPlan(), at) }
	for _, at := range append(layout.SpawnPoints, layout.EliteSpawnPoints...) {
		assert.NotEqual(t, "north-east stair hall", cell(at), "no post in a stair hall (R28)")
	}
	assert.Equal(t, []string{"barracks B", "chapel"}, []string{cell(layout.EliteSpawnPoints[0]), cell(layout.EliteSpawnPoints[1])})
	assert.ElementsMatch(t, []string{"vestry", "guardroom"}, []string{cell(layout.Chests[0]), cell(layout.Chests[1])})

	again, err := VarnholdHall().Layout.Layout()
	require.NoError(t, err)
	layout.Obstacles[0].X = -1
	layout.SpawnPoints[0].X = -1
	assert.Equal(t, again, mustLayout(t, VarnholdHall()), "handed out fresh")
}

// castleCellAt is the name of the plan's cell standing at, none outside them.
func castleCellAt(plan CastleFloorPlan, at FieldPoint) string {
	for _, c := range plan.Cells {
		if (box{X: c.X, Y: c.Y, W: c.W, H: c.H}).contains(at.X, at.Y) {
			return c.Name
		}
	}
	return ""
}

// castleCellsAt is the name of the plan's cell at each point, in order.
func castleCellsAt(plan CastleFloorPlan, points []FieldPoint) []string {
	names := make([]string, 0, len(points))
	for _, at := range points {
		names = append(names, castleCellAt(plan, at))
	}
	return names
}

// mustLayout is a hand-laid place's layout, which never fails to build.
func mustLayout(t *testing.T, place FieldPlace) FieldLayout {
	t.Helper()
	layout, err := place.Layout.Layout()
	require.NoError(t, err)
	return layout
}

// The castle door is a pair: the Barrens' gatehouse door leads to F1 and F1's
// entry door back, each arrival at least 100 px outside its own gate's range,
// and the pod's gate graph holds. R3, R6.
func TestVarnholdHall_TheCastleDoorIsAPair(t *testing.T) {
	barrens, hall := GreywoldBarrens(), VarnholdHall()

	door, ok := barrens.GateTo(FieldGateTo(FieldVarnholdHall))
	require.True(t, ok, "the Barrens has its castle door")
	assert.Equal(t, FieldPoint{X: 2800, Y: 2700}, door.At, "at the gatehouse's foot (R15)")
	assert.Equal(t, barrensCastleDoorArrival, door.Arrival)
	back, ok := hall.GateTo(FieldGateTo(FieldGreywoldBarrens))
	require.True(t, ok)

	for _, gate := range []FieldGate{door, back} {
		assert.GreaterOrEqual(t, math.Hypot(gate.Arrival.X-gate.At.X, gate.Arrival.Y-gate.At.Y), gate.Range+100,
			"the arrival of the gate to %s stands 100 px outside its range", gate.Destination)
	}
	assert.NoError(t, CheckFieldGates(FieldPlaces()))
}

// The very body crosses Barrens → F1 to the entry arrival and, fallen there,
// rises at it, its way in; it crosses back to the castle-door arrival; the
// journey keeps its id and settles nothing on the way. R5; Edge State "Death
// on F1 after arriving from the Barrens".
func TestCrossing_TheBarrensAndTheGreatHallAreOneDoorPair(t *testing.T) {
	built := builtFields(t, []FieldPlace{GreywoldBarrens(), VarnholdHall()})
	barrens, hall := built[0], built[1]
	memberID := visitor(t, barrens, fieldWren)
	entered := barrens.journeys[memberID]
	body := delverEntity(t, barrens, memberID)

	journey := cross(t, barrens, hall, memberID)
	assert.Same(t, body, delverEntity(t, hall, memberID), "the very body crosses")
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assertStandsAt(t, hall, memberID, varnholdHallEntryArrival, "set down at the entry arrival")
	moveBody(t, hall, memberID, 1200, 1300)
	fallAndRise(t, hall, memberID)
	assertStandsAt(t, hall, memberID, varnholdHallEntryArrival, "rises at the entry arrival, the way in")

	cross(t, hall, barrens, memberID)
	assertStandsAt(t, barrens, memberID, barrensCastleDoorArrival, "set down outside the gatehouse")
	_, onF1 := hall.EndVisit(memberID)
	assert.False(t, onF1, "nothing is left open on F1")
	ended, ok := barrens.EndVisit(memberID)
	require.True(t, ok)
	assert.Equal(t, entered.ID, ended.ID, "the journey minted at entry ends, once")
}

// FS-94CK3 §A R4–R6, §F R27, R29, R32, R33; Edge State "Two players taking
// the same stair together". I-94CK3-8.

// The north-east stair is a pair: F1's stair up and F2's stair down both
// stand at (2 200, 100), each landing on the other floor's arrival at
// (2 200, 300), the stair landing of each plan; each arrival at least 100 px
// outside its own gate's range; and the pod's gate graph holds. R4, R6, R27.
func TestVarnholdStairs_TheGreatHallAndTheGalleriesPairAtTheNorthEastStair(t *testing.T) {
	hall, galleries := VarnholdHall(), VarnholdGalleries()

	up, ok := hall.GateTo(FieldGateTo(FieldVarnholdGalleries))
	require.True(t, ok, "F1's stair up leads to F2")
	down, ok := galleries.GateTo(FieldGateTo(FieldVarnholdHall))
	require.True(t, ok, "F2's stair down leads to F1")

	stair, landing := FieldPoint{X: 2200, Y: 100}, FieldPoint{X: 2200, Y: 300}
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdGalleries), Arrival: landing}, up)
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdHall), Arrival: landing}, down)
	assert.Contains(t, varnholdHallPlan().Arrivals(), landing, "F1's plan stands the landing")
	assert.Contains(t, varnholdGalleriesPlan().Arrivals(), landing, "F2's plan stands the landing")

	for _, gate := range []FieldGate{up, down} {
		assert.GreaterOrEqual(t, math.Hypot(gate.Arrival.X-gate.At.X, gate.Arrival.Y-gate.At.Y), gate.Range+100,
			"the arrival of the stair to %s stands 100 px outside its range", gate.Destination)
	}
	assert.NoError(t, CheckFieldGates(FieldPlaces()))
}

// The Galleries' place: 2 400 × 1 800, levels 16–17, every other number the
// Great Hall's; its gates the stair down to F1's landing, first, then the
// south-west stair up to F3's, its reachability origin its down-stair
// landing. R27, R29, R32, §B R14.
func TestVarnholdGalleries_IsTheCastlesSecondFloor(t *testing.T) {
	galleries := VarnholdGalleries()

	assert.Equal(t, FieldID("varnhold_galleries"), galleries.ID, "the id the client and the wire use (D19)")
	assert.Equal(t, 2400.0, galleries.Width)
	assert.Equal(t, 1800.0, galleries.Height)

	assert.Equal(t, 16, galleries.MinLevel)
	assert.Equal(t, 17, galleries.MaxLevel)
	assert.Equal(t, FieldStatFactor, galleries.StatFactor)
	assert.Equal(t, 0.75, galleries.DropFactor)
	assert.Equal(t, 240.0, galleries.RespawnDelay)
	assert.Equal(t, 600.0, galleries.ChestRestockDelay)
	assert.Equal(t, FieldEliteRolled, galleries.StandardElites)
	assert.Equal(t, VarnholdElitePrefixes, galleries.ElitePrefixes)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}, galleries.Creatures, "only knights stand inside (D11)")
	assert.Empty(t, galleries.EliteCreatures)

	assert.Empty(t, galleries.HubGate, "never entered from the hub")
	require.Len(t, galleries.Gates, 2, "the stair down, then the south-west stair up")
	assert.Equal(t, FieldGateTo(FieldVarnholdHall), galleries.Gates[0].Destination, "the stair down first")
	assert.Equal(t, FieldGateTo(FieldVarnholdQuarters), galleries.Gates[1].Destination)
	assert.Equal(t, FieldPoint{X: 2200, Y: 300}, galleries.Origin, "reached from the down-stair landing (R14)")
}

// The plan stands as the kit's checks ask, tuned onto the 40 px grid: it
// tiles, a flood from each arrival (the two stair landings) reaches every
// cell, it fits the budget and its posts, chests and decor stand clear; its
// library stands four 200 × 40 bookcases and two reading tables. R10–R14,
// R29, R33.
func TestVarnholdGalleries_PassesTheFloorKitsChecks(t *testing.T) {
	plan := varnholdGalleriesPlan()

	assert.Empty(t, castleTilingProblems(plan))
	assert.Empty(t, castleCellProblems(plan))
	assert.Empty(t, castleFloodProblems(plan))
	assert.Empty(t, castleBudgetProblems(t, plan, VarnholdFloorWallBudget))
	assert.Empty(t, castleClearanceProblems(plan))

	assert.Equal(t, []FieldPoint{{X: 2200, Y: 300}, {X: 200, Y: 1520}}, plan.Arrivals(),
		"the north-east stair's landing and the south-west stair's (R27)")

	var bookcases, readingTables int
	furnished := map[string]bool{}
	for _, c := range plan.Cells {
		assert.NotEqual(t, CastleCellSealed, c.Kind, "%s: no cell of F2 is sealed", c.Name)
		if len(c.Furnishings) > 0 {
			furnished[c.Name] = true
		}
		if c.Name != "library" {
			continue
		}
		for _, f := range c.Furnishings {
			switch f.Dressing {
			case components.WallDressingBookcase:
				bookcases++
				assert.Equal(t, [2]float64{200, 40}, [2]float64{f.W, f.H})
			case components.WallDressingReadingTable:
				readingTables++
			}
		}
	}
	assert.Equal(t, 4, bookcases, "the library's bookcases")
	assert.Equal(t, 2, readingTables, "the library's reading tables")
	// the plain cells' few pieces (§Change: Owner review 2026-12-06)
	assert.Equal(t, map[string]bool{"library": true, "west gallery": true, "east gallery": true}, furnished)
}

// Its layout is the plan stamped: 6 posts and 2 elite posts (the library's
// and the armoury's), placed by cell as R29 asks, none in a stair hall, a
// chest in the armoury and the strongroom. R29.
func TestVarnholdGalleries_LaysItsPlan(t *testing.T) {
	layout := mustLayout(t, VarnholdGalleries())

	plan := varnholdGalleriesPlan()
	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	assert.Equal(t, rects, layout.Obstacles)

	assert.ElementsMatch(t, []string{"library", "library", "armoury", "strongroom", "south gallery", "south gallery"}, castleCellsAt(plan, layout.SpawnPoints))
	assert.ElementsMatch(t, []string{"library", "armoury"}, castleCellsAt(plan, layout.EliteSpawnPoints))
	assert.ElementsMatch(t, []string{"armoury", "strongroom"}, castleCellsAt(plan, layout.Chests))
}

// The very body climbs F1 → F2 to the down-stair landing and, fallen there,
// rises at it, its way in; it goes back down to F1's up-stair landing; the
// journey keeps its id. Two players taking the stair land on the same point.
// R5; §F R27; Edge State "Two players taking the same stair together".
func TestCrossing_TheGreatHallAndTheGalleriesAreOneStairPair(t *testing.T) {
	built := builtFields(t, []FieldPlace{VarnholdHall(), VarnholdGalleries()})
	hall, galleries := built[0], built[1]
	memberID := visitor(t, hall, fieldWren)
	other := visitor(t, hall, types.CharacterInPlay{ID: uuid.New(), Name: "Ash", Class: "warrior", Level: 16})
	entered := hall.journeys[memberID]
	body := delverEntity(t, hall, memberID)

	journey := cross(t, hall, galleries, memberID)
	cross(t, hall, galleries, other)
	assert.Same(t, body, delverEntity(t, galleries, memberID), "the very body climbs")
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assertStandsAt(t, galleries, memberID, varnholdNorthEastLanding, "set down at the down-stair landing")
	assertStandsAt(t, galleries, other, varnholdNorthEastLanding, "both land on the one landing")

	moveBody(t, galleries, memberID, 960, 1640)
	fallAndRise(t, galleries, memberID)
	assertStandsAt(t, galleries, memberID, varnholdNorthEastLanding, "rises at the down-stair landing, the way in")

	cross(t, galleries, hall, memberID)
	assertStandsAt(t, hall, memberID, varnholdNorthEastLanding, "set down at F1's up-stair landing")
	assert.Same(t, body, delverEntity(t, hall, memberID), "the very body comes back down")
}

// FS-94CK3 §A R4–R6, §F R27, R30, R32, R33. I-94CK3-9.

// The south-west stair is a pair: F2's stair up and F3's stair down both
// stand at (200, 1 320), each landing on the other floor's arrival at
// (200, 1 520), the south-west stair landing of each plan; each arrival at
// least 100 px outside its own gate's range; and the pod's gate graph holds.
// R4, R6, R27.
func TestVarnholdStairs_TheGalleriesAndTheRoyalQuartersPairAtTheSouthWestStair(t *testing.T) {
	galleries, quarters := VarnholdGalleries(), VarnholdQuarters()

	up, ok := galleries.GateTo(FieldGateTo(FieldVarnholdQuarters))
	require.True(t, ok, "F2's stair up leads to F3")
	down, ok := quarters.GateTo(FieldGateTo(FieldVarnholdGalleries))
	require.True(t, ok, "F3's stair down leads to F2")

	stair, landing := FieldPoint{X: 200, Y: 1320}, FieldPoint{X: 200, Y: 1520}
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdQuarters), Arrival: landing}, up)
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdGalleries), Arrival: landing}, down)
	assert.Contains(t, varnholdGalleriesPlan().Arrivals(), landing, "F2's plan stands the landing")
	assert.Contains(t, varnholdQuartersPlan().Arrivals(), landing, "F3's plan stands the landing")

	for _, gate := range []FieldGate{up, down} {
		assert.GreaterOrEqual(t, math.Hypot(gate.Arrival.X-gate.At.X, gate.Arrival.Y-gate.At.Y), gate.Range+100,
			"the arrival of the stair to %s stands 100 px outside its range", gate.Destination)
	}
	assert.NoError(t, CheckFieldGates(FieldPlaces()))
}

// The Royal Quarters' place: 2 400 × 1 800, levels 17–18, every other number
// the Great Hall's; its gates the stair down to F2's south-west landing,
// first, then the north-east stair up to the Keep's, its reachability origin
// its own down-stair landing. R27, R30, R32, §B R14.
func TestVarnholdQuarters_IsTheCastlesThirdFloor(t *testing.T) {
	quarters := VarnholdQuarters()

	assert.Equal(t, FieldID("varnhold_quarters"), quarters.ID, "the id the client and the wire use (D19)")
	assert.Equal(t, 2400.0, quarters.Width)
	assert.Equal(t, 1800.0, quarters.Height)

	assert.Equal(t, 17, quarters.MinLevel)
	assert.Equal(t, 18, quarters.MaxLevel)
	assert.Equal(t, FieldStatFactor, quarters.StatFactor)
	assert.Equal(t, 0.75, quarters.DropFactor)
	assert.Equal(t, 240.0, quarters.RespawnDelay)
	assert.Equal(t, 600.0, quarters.ChestRestockDelay)
	assert.Equal(t, FieldEliteRolled, quarters.StandardElites)
	assert.Equal(t, VarnholdElitePrefixes, quarters.ElitePrefixes)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}, quarters.Creatures, "only knights stand inside (D11)")
	assert.Empty(t, quarters.EliteCreatures)

	assert.Empty(t, quarters.HubGate, "never entered from the hub")
	require.Len(t, quarters.Gates, 2, "the stair down, then the north-east stair up")
	assert.Equal(t, FieldGateTo(FieldVarnholdGalleries), quarters.Gates[0].Destination, "the stair down first")
	assert.Equal(t, FieldGateTo(FieldVarnholdKeep), quarters.Gates[1].Destination)
	assert.Equal(t, FieldPoint{X: 200, Y: 1520}, quarters.Origin, "reached from the down-stair landing (R14)")
}

// The plan stands as the kit's checks ask, tuned onto the 40 px grid: it
// tiles, a flood from each arrival (the two stair landings) reaches every
// cell but the sealed closet, it fits the budget and its posts, chests and
// decor stand clear. R10–R14, R30, R33.
func TestVarnholdQuarters_PassesTheFloorKitsChecks(t *testing.T) {
	plan := varnholdQuartersPlan()

	assert.Empty(t, castleTilingProblems(plan))
	assert.Empty(t, castleCellProblems(plan))
	assert.Empty(t, castleFloodProblems(plan))
	assert.Empty(t, castleBudgetProblems(t, plan, VarnholdFloorWallBudget))
	assert.Empty(t, castleClearanceProblems(plan))

	assert.Equal(t, []FieldPoint{{X: 2200, Y: 300}, {X: 200, Y: 1520}}, plan.Arrivals(),
		"the north-east stair's landing and the south-west stair's (R27)")
	var sealed []string
	for _, c := range plan.Cells {
		if c.Kind == CastleCellSealed {
			sealed = append(sealed, c.Name)
		}
	}
	assert.Equal(t, []string{"closet"}, sealed, "the closet alone is sealed")
}

// Its layout is the plan stamped: 6 posts and 2 elite posts (the
// bedchamber's and the study's), placed by cell as R30 asks, none in a stair
// hall, and a chest in the bedchamber, the wardrobe and the study. R30.
func TestVarnholdQuarters_LaysItsPlan(t *testing.T) {
	layout := mustLayout(t, VarnholdQuarters())

	plan := varnholdQuartersPlan()
	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	assert.Equal(t, rects, layout.Obstacles)

	assert.ElementsMatch(t, []string{"royal bedchamber", "solar", "study", "wardrobe", "nursery", "nursery"}, castleCellsAt(plan, layout.SpawnPoints))
	assert.ElementsMatch(t, []string{"royal bedchamber", "study"}, castleCellsAt(plan, layout.EliteSpawnPoints))
	assert.ElementsMatch(t, []string{"royal bedchamber", "wardrobe", "study"}, castleCellsAt(plan, layout.Chests))
}

// The very body climbs F2 → F3 by the south-west stair to the down-stair
// landing and, fallen there, rises at it, its way in; it goes back down to
// F2's up-stair landing; the journey keeps its id. R5; §F R27.
func TestCrossing_TheGalleriesAndTheRoyalQuartersAreOneStairPair(t *testing.T) {
	built := builtFields(t, []FieldPlace{VarnholdGalleries(), VarnholdQuarters()})
	galleries, quarters := built[0], built[1]
	memberID := visitor(t, galleries, fieldWren)
	entered := galleries.journeys[memberID]
	body := delverEntity(t, galleries, memberID)

	journey := cross(t, galleries, quarters, memberID)
	assert.Same(t, body, delverEntity(t, quarters, memberID), "the very body climbs")
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assertStandsAt(t, quarters, memberID, varnholdSouthWestLanding, "set down at the down-stair landing")

	moveBody(t, quarters, memberID, 1440, 880)
	fallAndRise(t, quarters, memberID)
	assertStandsAt(t, quarters, memberID, varnholdSouthWestLanding, "rises at the down-stair landing, the way in (R5)")

	cross(t, quarters, galleries, memberID)
	assertStandsAt(t, galleries, memberID, varnholdSouthWestLanding, "set down at F2's up-stair landing")
	assert.Same(t, body, delverEntity(t, galleries, memberID), "the very body comes back down")
}

// FS-94CK3 §A R4–R6, §F R27, R31–R33, §H R44; Edge State "Sir Corvane killed
// with his guards alive" (the guards' half). I-94CK3-10.

// The north-east stair is a pair at the top too: F3's stair up and F4's stair
// down both stand at (2 200, 100), each landing on the other floor's arrival
// at (2 200, 300); each arrival at least 100 px outside its own gate's range;
// and the pod's gate graph holds. R4, R6, R27.
func TestVarnholdStairs_TheRoyalQuartersAndTheKeepPairAtTheNorthEastStair(t *testing.T) {
	quarters, keep := VarnholdQuarters(), VarnholdKeep()

	up, ok := quarters.GateTo(FieldGateTo(FieldVarnholdKeep))
	require.True(t, ok, "F3's stair up leads to F4")
	down, ok := keep.GateTo(FieldGateTo(FieldVarnholdQuarters))
	require.True(t, ok, "F4's stair down leads to F3")

	stair, landing := FieldPoint{X: 2200, Y: 100}, FieldPoint{X: 2200, Y: 300}
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdKeep), Arrival: landing}, up)
	assert.Equal(t, FieldGate{At: stair, Range: constants.FieldEntranceRange, Destination: FieldGateTo(FieldVarnholdQuarters), Arrival: landing}, down)
	assert.Contains(t, varnholdQuartersPlan().Arrivals(), landing, "F3's plan stands the landing")
	assert.Contains(t, varnholdKeepPlan().Arrivals(), landing, "F4's plan stands the landing")

	for _, gate := range []FieldGate{up, down} {
		assert.GreaterOrEqual(t, math.Hypot(gate.Arrival.X-gate.At.X, gate.Arrival.Y-gate.At.Y), gate.Range+100,
			"the arrival of the stair to %s stands 100 px outside its range", gate.Destination)
	}
	assert.NoError(t, CheckFieldGates(FieldPlaces()))
}

// The Keep's place: 2 400 × 1 800, levels 18–19, every other number the Great
// Hall's; its one gate the stair down to F3's north-east landing (the top
// floor has no way up), its reachability origin that landing. R27, R31, R32,
// §B R14.
func TestVarnholdKeep_IsTheCastlesFourthFloor(t *testing.T) {
	keep := VarnholdKeep()

	assert.Equal(t, FieldID("varnhold_keep"), keep.ID, "the id the client and the wire use (D19)")
	assert.Equal(t, 2400.0, keep.Width)
	assert.Equal(t, 1800.0, keep.Height)

	assert.Equal(t, 18, keep.MinLevel)
	assert.Equal(t, 19, keep.MaxLevel)
	assert.Equal(t, FieldStatFactor, keep.StatFactor)
	assert.Equal(t, 0.75, keep.DropFactor)
	assert.Equal(t, 240.0, keep.RespawnDelay)
	assert.Equal(t, 600.0, keep.ChestRestockDelay)
	assert.Equal(t, FieldEliteRolled, keep.StandardElites)
	assert.Equal(t, VarnholdElitePrefixes, keep.ElitePrefixes)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight}}, keep.Creatures, "only knights stand inside (D11)")
	assert.Empty(t, keep.EliteCreatures)

	assert.Empty(t, keep.HubGate, "never entered from the hub")
	require.Len(t, keep.Gates, 1, "the stair down; the top floor has no way up")
	assert.Equal(t, FieldGateTo(FieldVarnholdQuarters), keep.Gates[0].Destination)
	assert.Equal(t, FieldPoint{X: 2200, Y: 300}, keep.Origin, "reached from the down-stair landing (R14)")
}

// The plan stands as the kit's checks ask: it tiles, a flood from its one
// arrival (the down-stair landing) reaches every cell, none sealed, it fits
// the budget and its posts, chest and decor stand clear; the throne room is a
// hall of two rows of four pillars and the throne. R10–R14, R31, R33.
func TestVarnholdKeep_PassesTheFloorKitsChecks(t *testing.T) {
	plan := varnholdKeepPlan()

	assert.Empty(t, castleTilingProblems(plan))
	assert.Empty(t, castleCellProblems(plan))
	assert.Empty(t, castleFloodProblems(plan))
	assert.Empty(t, castleBudgetProblems(t, plan, VarnholdFloorWallBudget))
	assert.Empty(t, castleClearanceProblems(plan))

	assert.Equal(t, []FieldPoint{{X: 2200, Y: 300}}, plan.Arrivals(), "the north-east stair's landing alone (R27)")

	var pillars []FieldPoint
	var furniture []FieldObstacle
	for _, c := range plan.Cells {
		assert.NotEqual(t, CastleCellSealed, c.Kind, "%s: no cell of F4 is sealed", c.Name)
		if len(c.Pillars)+len(c.Furnishings) > 0 {
			assert.Equal(t, "throne room", c.Name, "only the throne room stands pillars and furniture")
		}
		pillars = append(pillars, c.Pillars...)
		furniture = append(furniture, c.Furnishings...)
	}
	assert.ElementsMatch(t, []FieldPoint{
		{X: 700, Y: 700}, {X: 700, Y: 950}, {X: 700, Y: 1200}, {X: 700, Y: 1450},
		{X: 1700, Y: 700}, {X: 1700, Y: 950}, {X: 1700, Y: 1200}, {X: 1700, Y: 1450},
	}, pillars, "two rows of four")
	assert.Equal(t, []FieldObstacle{{X: 1160, Y: 1680, W: 80, H: 60, Dressing: components.WallDressingThrone}}, furniture, "the throne")
}

// Its layout is the plan stamped: the three throne guards at §H R44's points,
// the elite inside the great doors, two posts outside them on the north
// corridor, two on the west corridor and two in the east guardroom (one
// elite), none in the stair hall; the chest in the east guardroom. Sir
// Corvane's boss point stands on open ground with no post on it, and the
// great doors lie outside his chamber. R31, §H R39, R44.
func TestVarnholdKeep_LaysItsPlan(t *testing.T) {
	layout := mustLayout(t, VarnholdKeep())

	plan := varnholdKeepPlan()
	rects, err := plan.KeepOuts()
	require.NoError(t, err)
	assert.Equal(t, rects, layout.Obstacles)

	assert.Subset(t, layout.SpawnPoints, []FieldPoint{{X: 1000, Y: 1500}, {X: 1400, Y: 1500}}, "the guards flanking the dais (§H R44)")
	assert.Contains(t, layout.EliteSpawnPoints, FieldPoint{X: 1200, Y: 520}, "the elite guard inside the great doors (§H R44)")
	assert.ElementsMatch(t, []string{"north corridor", "north corridor", "west corridor", "west corridor", "east guardroom", "throne room", "throne room"}, castleCellsAt(plan, layout.SpawnPoints))
	assert.ElementsMatch(t, []string{"east guardroom", "throne room"}, castleCellsAt(plan, layout.EliteSpawnPoints))
	assert.Equal(t, []string{"east guardroom"}, castleCellsAt(plan, layout.Chests))

	centre := FieldPoint{X: 1200, Y: 1100}
	assert.Equal(t, []FieldBoss{{
		At: FieldPoint{X: 1200, Y: 1560}, Creature: components.MonsterArchetypeKnightLord,
		Name: "Sir Corvane the Oathbound", Level: 20,
		Chamber: FieldChamber{Centre: &centre, Radius: 650},
	}}, layout.Bosses, "Sir Corvane on the throne dais, the throne room his chamber, on the field boss respawn (§H R39)")
	assert.Equal(t, varnholdKeepBossPoint, layout.Bosses[0].At)

	greatDoors := FieldPoint{X: 1200, Y: 400}
	assert.Greater(t, math.Hypot(greatDoors.X-varnholdKeepChamberCentre.X, greatDoors.Y-varnholdKeepChamberCentre.Y), VarnholdBossChamberRadius, "the great doors stand outside the chamber")
	for _, w := range castleBoxes(rects) {
		assert.GreaterOrEqual(t, w.distanceTo(varnholdKeepBossPoint.X, varnholdKeepBossPoint.Y), constants.PlayerRadius+20, "the boss point stands on open ground, clear of %+v", w)
	}
	assert.NotContains(t, append(layout.SpawnPoints, layout.EliteSpawnPoints...), varnholdKeepBossPoint, "the boss point is Sir Corvane's")
}

// The very body climbs F3 → F4 by the north-east stair to the down-stair
// landing and, fallen there, rises at it, its way in; it goes back down to
// F3's up-stair landing; the journey keeps its id. R5; §F R27.
func TestCrossing_TheRoyalQuartersAndTheKeepAreOneStairPair(t *testing.T) {
	built := builtFields(t, []FieldPlace{VarnholdQuarters(), VarnholdKeep()})
	quarters, keep := built[0], built[1]
	memberID := visitor(t, quarters, fieldWren)
	entered := quarters.journeys[memberID]
	body := delverEntity(t, quarters, memberID)

	journey := cross(t, quarters, keep, memberID)
	assert.Same(t, body, delverEntity(t, keep, memberID), "the very body climbs")
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assertStandsAt(t, keep, memberID, varnholdNorthEastLanding, "set down at the down-stair landing")

	moveBody(t, keep, memberID, 200, 1000)
	fallAndRise(t, keep, memberID)
	assertStandsAt(t, keep, memberID, varnholdNorthEastLanding, "rises at the down-stair landing, the way in (R5)")

	cross(t, keep, quarters, memberID)
	assertStandsAt(t, quarters, memberID, varnholdNorthEastLanding, "set down at F3's up-stair landing")
	assert.Same(t, body, delverEntity(t, quarters, memberID), "the very body comes back down")
}

// varnholdPlainRoomKinds is the furniture a plain room or corridor may stand
// (FS-94CK3 §Change: Owner review 2026-12-06, OR8): the castle's baked
// benches, armour stands, weapon racks, beds, cradles and map tables, never a
// hall's long table or bookcase.
var varnholdPlainRoomKinds = []components.WallDressing{
	components.WallDressingBench, components.WallDressingArmourStand, components.WallDressingWeaponRack,
	components.WallDressingBed, components.WallDressingCradle, components.WallDressingMapTable,
}

// Only a plain room or corridor of a castle floor stands added furniture, and
// at most two pieces of the plain-room kinds: a room with a lore object or a
// chest is themed and holds none (OR8, OR10). Each floor names the cells it
// furnishes, so a piece moved into a themed room shows here.
func TestVarnholdFloors_FurnishOnlyPlainRooms(t *testing.T) {
	for _, floor := range []struct {
		name      string
		plan      CastleFloorPlan
		furnished []string
	}{
		{"the Great Hall", varnholdHallPlan(), []string{"kitchens", "north corridor", "barracks B", "entry landing"}},
		{"the Galleries", varnholdGalleriesPlan(), []string{"west gallery", "east gallery"}},
		{"the Royal Quarters", varnholdQuartersPlan(), []string{"west corridor", "south corridor"}},
		{"the Keep", varnholdKeepPlan(), nil},
	} {
		var furnished []string
		for _, c := range floor.plan.Cells {
			if c.Kind == CastleCellHall || len(c.Furnishings) == 0 {
				continue
			}
			furnished = append(furnished, c.Name)
			assert.Empty(t, c.Lore, "%s: %q holds lore, a themed room, and stands furniture", floor.name, c.Name)
			assert.Nil(t, c.Chest, "%s: %q holds a chest, a themed room, and stands furniture", floor.name, c.Name)
			assert.LessOrEqual(t, len(c.Furnishings), 2, "%s: %q stands more than two pieces", floor.name, c.Name)
			for _, f := range c.Furnishings {
				assert.Contains(t, varnholdPlainRoomKinds, f.Dressing, "%s: %q stands %+v, not a plain room's piece", floor.name, c.Name, f)
			}
		}
		assert.ElementsMatch(t, floor.furnished, furnished, floor.name)
	}
}

// Every floor's knights walk the corridor beats §F gives it: F1's north
// corridor, F2's north and east galleries, F3's north and central corridors
// and F4's north corridor, each route in its own corridor, rolling from the
// floor's knight-only table at THHST's pause. Every leg's clearance, every
// route point's doorway, cell and arrival distance is the kit's clearance
// check, run in each floor's PassesTheFloorKitsChecks. R28–R31, R35, §B R14.
func TestVarnholdFloors_KnightsWalkTheirCorridors(t *testing.T) {
	for _, floor := range []struct {
		place  FieldPlace
		plan   func() CastleFloorPlan
		routes map[string][]FieldPoint
	}{
		{VarnholdHall(), varnholdHallPlan, map[string][]FieldPoint{
			"north corridor": {{X: 300, Y: 640}, {X: 1700, Y: 640}},
		}},
		{VarnholdGalleries(), varnholdGalleriesPlan, map[string][]FieldPoint{
			"north gallery": {{X: 200, Y: 160}, {X: 1600, Y: 160}},
			"east gallery":  {{X: 2200, Y: 760}, {X: 2200, Y: 1600}},
		}},
		{VarnholdQuarters(), varnholdQuartersPlan, map[string][]FieldPoint{
			"north corridor":   {{X: 300, Y: 120}, {X: 1800, Y: 120}},
			"central corridor": {{X: 600, Y: 880}, {X: 1500, Y: 880}, {X: 2200, Y: 880}},
		}},
		{VarnholdKeep(), varnholdKeepPlan, map[string][]FieldPoint{
			"north corridor": {{X: 300, Y: 200}, {X: 1700, Y: 200}},
		}},
	} {
		t.Run(string(floor.place.ID), func(t *testing.T) {
			layout := mustLayout(t, floor.place)
			plan := floor.plan()

			require.Len(t, layout.Patrols, len(floor.routes))
			assert.Empty(t, patrolProblems(layout))
			for _, patrol := range layout.Patrols {
				cell := castleCellAt(plan, patrol.Route[0])
				assert.Equal(t, floor.routes[cell], patrol.Route, "the %s's beat", cell)
				for _, c := range plan.Cells {
					if c.Name == cell {
						assert.Equal(t, CastleCellCorridor, c.Kind, "%s: a patrol walks a corridor", cell)
					}
				}
				assert.Equal(t, []string{cell}, slices.Compact(castleCellsAt(plan, patrol.Route)), "%s: its route keeps to its corridor", cell)
				assert.Nil(t, patrol.Creatures, "%s: rolls from the floor's knight-only table", cell)
				assert.Zero(t, patrol.Pause, "%s: THHST's pause", cell)
			}

			layout.Patrols[0].Route[0].X = -1
			assert.NotEqual(t, -1.0, mustLayout(t, floor.place).Patrols[0].Route[0].X, "routes handed out fresh")
		})
	}
}

// The castle's twelve lore objects stand where §I puts them, three a floor,
// each in its cell, and nothing else on the floor is lore: the feast, the
// altar and the muster roll on F1; the chronicle, the portraits and the bare
// racks on F2; the cradle, the letters and the war map on F3; the plaque by
// the great doors, the window and the oath book beside the throne's dais on
// F4. Their doorway and route clearance is the kit's clearance check, run in
// each floor's PassesTheFloorKitsChecks; their reach and keys, the field
// layout tests'. §I R46; User Story 24.
func TestVarnholdFloors_LayTheCastlesLore(t *testing.T) {
	for _, floor := range []struct {
		place FieldPlace
		plan  func() CastleFloorPlan
		lore  map[string]string // key → cell
	}{
		{VarnholdHall(), varnholdHallPlan, map[string]string{
			"varnhold_high_table": "great hall", "varnhold_altar": "chapel", "varnhold_muster_roll": "barracks A",
		}},
		{VarnholdGalleries(), varnholdGalleriesPlan, map[string]string{
			"varnhold_chronicle": "library", "varnhold_portraits": "north gallery", "varnhold_bare_racks": "armoury",
		}},
		{VarnholdQuarters(), varnholdQuartersPlan, map[string]string{
			"varnhold_cradle": "nursery", "varnhold_letters": "royal bedchamber", "varnhold_war_map": "study",
		}},
		{VarnholdKeep(), varnholdKeepPlan, map[string]string{
			"varnhold_plaque": "north corridor", "varnhold_window": "west corridor", "varnhold_oath_book": "throne room",
		}},
	} {
		t.Run(string(floor.place.ID), func(t *testing.T) {
			layout := mustLayout(t, floor.place)
			got := map[string]string{}
			for _, object := range layout.LoreObjects {
				got[object.Key] = castleCellAt(floor.plan(), object.At)
			}
			assert.Equal(t, floor.lore, got)
		})
	}

	keep := mustLayout(t, VarnholdKeep())
	for _, object := range keep.LoreObjects {
		switch object.Key {
		case "varnhold_plaque":
			assert.LessOrEqual(t, math.Abs(object.At.X-1200), 120.0, "the plaque faces the great doors (1 200, 400)")
		case "varnhold_oath_book":
			throne := box{X: 1160, Y: 1680, W: 80, H: 60}
			assert.LessOrEqual(t, throne.distanceTo(object.At.X, object.At.Y), 100.0, "the oath book stands beside the dais")
		}
	}
}

// Every built floor holds an undead knight on each of its posts and patrols,
// ten in all, within the 8–12 a floor holds, each in its floor's band at the
// field factor; its elite posts (the Keep's elite throne guard among them)
// always hold an elite named from Varnhold's prefixes; each patrolling knight
// stands on its route's first point walking the route at THHST's pause (its
// walk, pause and leash are THHST's, tested there). The Keep holds Sir
// Corvane besides, on his boss point: a level-20 boss, home on the dais and
// tethered to the throne room. R28–R32, R35, §H R39, R44, §K R61.
func TestVarnholdFloors_BootedPopulation(t *testing.T) {
	for _, floor := range []struct {
		place              FieldPlace
		knights            int
		minLevel, maxLevel int
		bosses             int
	}{
		{VarnholdHall(), 10, 15, 16, 0},
		{VarnholdGalleries(), 10, 16, 17, 0},
		{VarnholdQuarters(), 10, 17, 18, 0},
		{VarnholdKeep(), 10, 18, 19, 1},
	} {
		t.Run(string(floor.place.ID), func(t *testing.T) {
			layout := mustLayout(t, floor.place)
			field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(floor.place))
			field.InitialFieldMapObjects(floor.place, layout)

			standard, elites := len(layout.SpawnPoints), len(layout.EliteSpawnPoints)
			require.Len(t, monstersIn(field), floor.knights+floor.bosses)
			assert.GreaterOrEqual(t, floor.knights, 8, "a floor holds 8–12 knights (§K R61)")
			assert.LessOrEqual(t, floor.knights, 12, "a floor holds 8–12 knights (§K R61)")
			for i := range field.fieldPopulation.spawns {
				spawned := spawnedAt(t, field, i)
				if i >= floor.knights {
					boss := monsterOf(spawned)
					assert.Equal(t, components.MonsterArchetypeKnightLord, boss.Archetype)
					assert.Equal(t, "Sir Corvane the Oathbound", boss.Name)
					assert.Equal(t, 20, boss.Level)
					assert.True(t, boss.Boss)
					assert.False(t, boss.Elite)
					x, y := positionOf(t, spawned)
					assert.Equal(t, varnholdKeepBossPoint, FieldPoint{X: x, Y: y}, "on the dais")
					assert.Equal(t, components.Tether{X: 1200, Y: 1100, Radius: 650}, boss.Tether, "the throne room his chamber")
					continue
				}
				monster := monsterOf(spawned)
				assert.Equal(t, components.MonsterArchetypeUndeadKnight, monster.Archetype, "post %d", i)
				assert.GreaterOrEqual(t, monster.Level, floor.minLevel, "post %d", i)
				assert.LessOrEqual(t, monster.Level, floor.maxLevel, "post %d", i)
				if i >= standard && i < standard+elites {
					assert.True(t, monster.Elite, "post %d: an elite post is always elite", i)
				}
				if monster.Elite {
					assert.Contains(t, VarnholdElitePrefixes, strings.TrimSuffix(monster.Name, " "+monsterSheets[monster.Archetype].Name), "post %d: named from Varnhold's prefixes", i)
				}
				if p := i - standard - elites; p >= 0 {
					route := layout.Patrols[p].Route
					want := components.Patrol{Pause: FieldPatrolPause}
					for _, at := range route {
						want.Points = append(want.Points, components.PatrolPoint{X: at.X, Y: at.Y})
					}
					assert.Equal(t, want, monster.Patrol, "patrol %d walks its route", p)
					x, y := positionOf(t, spawned)
					assert.Equal(t, route[0], FieldPoint{X: x, Y: y}, "patrol %d stands on its first point", p)
				}
			}
		})
	}
}
