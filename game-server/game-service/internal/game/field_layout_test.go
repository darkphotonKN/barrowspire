package game

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-6J5F3 §D: the placement rules, held over every field place's layout, so
// each zone FS's layout is held to them as it lands.

// laidOutPlaces is every field place this pod builds, each with its layout.
func laidOutPlaces(t *testing.T) map[FieldID]struct {
	place  FieldPlace
	layout FieldLayout
} {
	t.Helper()
	out := map[FieldID]struct {
		place  FieldPlace
		layout FieldLayout
	}{}
	for _, place := range FieldPlaces() {
		layout, err := place.Layout.Layout()
		require.NoError(t, err, "field %s lays out", place.ID)
		out[place.ID] = struct {
			place  FieldPlace
			layout FieldLayout
		}{place, layout}
	}
	return out
}

// obstacleBox is a keep-out's rect, without its dressing kind.
func obstacleBox(o FieldObstacle) box {
	return box{X: o.X, Y: o.Y, W: o.W, H: o.H}
}

// reachOriginOf is where a place's placement tests flood from: its hub gate's
// arrival, else its named origin (FS-W7RM2 §C R12). Where a body is set down
// is homeArrival's rule, not this.
func reachOriginOf(place FieldPlace) FieldPoint {
	if home, ok := place.GateTo(components.GateDestinationHub); ok {
		return home.Arrival
	}
	return place.Origin
}

// layoutWalls is every wall a layout stands: its keep-out areas and its
// buildings' walls.
func layoutWalls(layout FieldLayout) []box {
	walls := make([]box, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		walls = append(walls, obstacleBox(o))
	}
	for _, b := range layout.Buildings {
		walls = append(walls, buildingBoxes(b)...)
	}
	return walls
}

// buildingBoxes is a building's walls as the channel stands them.
func buildingBoxes(b townBuilding) []box {
	var walls []box
	for _, w := range buildingWalls(b) {
		walls = append(walls, box{X: w.X, Y: w.Y, W: w.Width, H: w.Height})
	}
	return walls
}

// walkableFrom is every point of a cell-px grid a player can walk to from the
// place's reach origin without crossing a keep-out area or a wall, inside the
// map's movement clamp.
func walkableFrom(place FieldPlace, layout FieldLayout, cell float64) []point {
	r := constants.PlayerRadius
	foot := box{X: r, Y: r, W: place.Width - 2*r, H: place.Height - 2*r}
	origin := reachOriginOf(place)
	return reachableWithin(point{x: origin.X, y: origin.Y}, foot, layoutWalls(layout), cell)
}

// walkableFromHome is the flood fill from the place's reach origin at the
// placement rules' grid.
func walkableFromHome(place FieldPlace, layout FieldLayout) []point {
	return walkableFrom(place, layout, reachCell)
}

// A lore object stands inside the map, never inside a keep-out area, outside
// every gate's range, and within reach of ground walkable from the home
// arrival. R30.
func TestFieldLayouts_LoreObjectsStandOnReachableGround(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		if len(laid.layout.LoreObjects) == 0 {
			continue
		}
		t.Run(string(id), func(t *testing.T) {
			walkable := walkableFromHome(laid.place, laid.layout)
			require.NotEmpty(t, walkable, "the home arrival stands on open ground")

			for _, object := range laid.layout.LoreObjects {
				at := object.At
				assert.True(t, at.X > 0 && at.Y > 0 && at.X < laid.place.Width && at.Y < laid.place.Height,
					"%s inside the map", object.Key)
				for _, w := range layoutWalls(laid.layout) {
					assert.False(t, w.contains(at.X, at.Y),
						"%s stands inside the wall %+v", object.Key, w)
				}
				for _, gate := range laid.place.Gates {
					assert.Greater(t, math.Hypot(at.X-gate.At.X, at.Y-gate.At.Y), gate.Range,
						"%s stands outside the range of the gate to %s", object.Key, gate.Destination)
				}
				reached := false
				for _, p := range walkable {
					if math.Hypot(p.x-at.X, p.y-at.Y) <= constants.DefaultInteractableRange {
						reached = true
						break
					}
				}
				assert.True(t, reached, "%s is within reach of ground walkable from the home arrival", object.Key)
			}
		})
	}
}

// loreKeyShape is a key's shape: snake_case, never shown to a player.
var loreKeyShape = regexp.MustCompile(`^[a-z][a-z0-9]*(_[a-z0-9]+)*$`)

// Every lore object's key is snake_case and unique within its field. R1, R31.
// (The client's half of R31, its table holding every key, is its mirror test.)
func TestFieldLayouts_LoreKeysAreUniqueWithinAField(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		t.Run(string(id), func(t *testing.T) {
			seen := map[string]bool{}
			for _, object := range laid.layout.LoreObjects {
				assert.Regexp(t, loreKeyShape, object.Key)
				assert.False(t, seen[object.Key], "the key %s is laid twice", object.Key)
				seen[object.Key] = true
			}
		})
	}
}

// FS-6J5F3 §B R13, §D R25, R27: a field's residents.

// residentSpawnProblems is what is wrong with where a layout's monsters spawn
// round its residents: each spawn point, standard or elite, each camp spot,
// each patrol's first route point, each boss point and each dormant slot's
// prop, where its riser stands (FS-THHST §E R19), standing nearer a resident
// than ResidentSpawnClearance. R27.
func residentSpawnProblems(layout FieldLayout) []string {
	spawns := append(append([]FieldPoint{}, layout.SpawnPoints...), layout.EliteSpawnPoints...)
	for _, camp := range layout.Camps {
		for _, spot := range camp.Spots {
			spawns = append(spawns, spot.At)
		}
	}
	for _, patrol := range layout.Patrols {
		if len(patrol.Route) > 0 {
			spawns = append(spawns, patrol.Route[0])
		}
	}
	for _, boss := range layout.Bosses {
		spawns = append(spawns, boss.At)
	}
	for _, slot := range layout.Dormant {
		spawns = append(spawns, slot.At)
	}

	var problems []string
	for _, resident := range layout.Residents {
		for _, at := range spawns {
			if d := math.Hypot(at.X-resident.X, at.Y-resident.Y); d < constants.ResidentSpawnClearance {
				problems = append(problems, fmt.Sprintf("a spawn at (%.0f, %.0f) stands %.0f px from %s", at.X, at.Y, d, resident.Name))
			}
		}
	}
	return problems
}

// The helper passes a spawn point at the clearance and fails one 300 px from
// a resident, whichever kind of spawn it is, a dormant slot's prop among
// them. R27; the issue's RED.
func TestResidentSpawnProblems_RejectsASpawnInsideTheClearance(t *testing.T) {
	hermit := FixedResident{Name: "Test Hermit", X: 1000, Y: 500}
	near := FieldPoint{X: 1300, Y: 500}
	clear := FieldPoint{X: 1000 + constants.ResidentSpawnClearance, Y: 500}
	tests := []struct {
		name   string
		layout FieldLayout
		ok     bool
	}{
		{"a spawn point at the clearance", FieldLayout{SpawnPoints: []FieldPoint{clear}}, true},
		{"a spawn point 300 px off", FieldLayout{SpawnPoints: []FieldPoint{near}}, false},
		{"an elite spawn point 300 px off", FieldLayout{EliteSpawnPoints: []FieldPoint{near}}, false},
		{"a camp spot 300 px off", FieldLayout{Camps: []FieldCamp{{Spots: []FieldCampSpot{{At: near}}}}}, false},
		{"a patrol starting 300 px off", FieldLayout{Patrols: []FieldPatrol{{Route: []FieldPoint{near, clear}}}}, false},
		{"a boss point 300 px off", FieldLayout{Bosses: []FieldBoss{{At: near}}}, false},
		// the riser stands on its prop's point (FS-THHST §E R19)
		{"a dormant slot 300 px off", FieldLayout{Dormant: []FieldDormant{{Name: "tomb_left", At: near}}}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.layout.Residents = []FixedResident{hermit}
			if tt.ok {
				assert.Empty(t, residentSpawnProblems(tt.layout))
			} else {
				assert.Len(t, residentSpawnProblems(tt.layout), 1)
			}
		})
	}
}

// residentProblems is what is wrong with a layout's field residents: more of
// them than MaxFieldResidents, or one that opens something or has no name.
// R11; FS-R1SG7 §D R19 (supersedes R13's one).
func residentProblems(layout FieldLayout) []string {
	var problems []string
	if n := len(layout.Residents); n > MaxFieldResidents {
		problems = append(problems, fmt.Sprintf("%d residents, over the cap of %d", n, MaxFieldResidents))
	}
	for _, resident := range layout.Residents {
		if resident.Function != components.NPCFunctionNone {
			problems = append(problems, fmt.Sprintf("%s opens %s", resident.Name, resident.Function))
		}
		if resident.Name == "" {
			problems = append(problems, fmt.Sprintf("the resident %q has no name: the client keys its lines by name", resident.ID))
		}
	}
	return problems
}

// The helper passes eight talk-only, named residents and fails a ninth, one
// that opens something and one with no name. FS-R1SG7 §D R19; the issue's RED.
func TestResidentProblems_RejectsANinthResident(t *testing.T) {
	residents := func(n int) []FixedResident {
		out := make([]FixedResident, n)
		for i := range out {
			out[i] = FixedResident{ID: fmt.Sprintf("folk_%d", i), Name: fmt.Sprintf("Folk %d", i)}
		}
		return out
	}

	assert.Equal(t, 8, MaxFieldResidents)
	assert.Empty(t, residentProblems(FieldLayout{Residents: residents(MaxFieldResidents)}), "eight fit")
	assert.Len(t, residentProblems(FieldLayout{Residents: residents(MaxFieldResidents + 1)}), 1, "a ninth is over the cap")

	opens := residents(1)
	opens[0].Function = components.NPCFunctionStoryteller
	assert.Len(t, residentProblems(FieldLayout{Residents: opens}), 1, "a resident opens nothing")
	unnamed := residents(1)
	unnamed[0].Name = ""
	assert.Len(t, residentProblems(FieldLayout{Residents: unnamed}), 1, "a resident is named")
}

// Every field lays at most MaxFieldResidents residents, talk-only and named;
// only Ain Veshan lays more than one, every other field the one it did. R11;
// FS-R1SG7 §D R19.
func TestFieldLayouts_AtMostMaxFieldResidentsTalkOnly(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		t.Run(string(id), func(t *testing.T) {
			assert.Empty(t, residentProblems(laid.layout))
			if id != FieldAinVeshan {
				assert.LessOrEqual(t, len(laid.layout.Residents), 1, "every other field keeps its one")
			}
		})
	}
}

// A resident stands inside the map, more than PlayerRadius clear of every
// keep-out area, and within talk range of ground walkable from the home
// arrival. R25.
func TestFieldLayouts_ResidentsStandOnReachableGround(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		if len(laid.layout.Residents) == 0 {
			continue
		}
		t.Run(string(id), func(t *testing.T) {
			walkable := walkableFromHome(laid.place, laid.layout)
			require.NotEmpty(t, walkable, "the home arrival stands on open ground")

			for _, resident := range laid.layout.Residents {
				assert.True(t, resident.X > 0 && resident.Y > 0 && resident.X < laid.place.Width && resident.Y < laid.place.Height,
					"%s inside the map", resident.Name)
				for _, w := range layoutWalls(laid.layout) {
					assert.Greater(t, w.distanceTo(resident.X, resident.Y), constants.PlayerRadius,
						"%s stands clear of the wall %+v", resident.Name, w)
				}
				reached := false
				for _, p := range walkable {
					if math.Hypot(p.x-resident.X, p.y-resident.Y) <= constants.NPCInteractRange {
						reached = true
						break
					}
				}
				assert.True(t, reached, "%s is within talk range of ground walkable from the home arrival", resident.Name)
			}
		})
	}
}

// spawnedCreatures is every creature a place's layout may stand: the place's
// table, which its spawn points and any slot naming none roll from, and each
// camp's (a spot's own archetype among them), patrol's, boss point's and
// dormant slot's own. R27.
func spawnedCreatures(place FieldPlace, layout FieldLayout) []FieldCreature {
	creatures := slices.Clone(place.Creatures)
	for _, camp := range layout.Camps {
		creatures = append(creatures, camp.Creatures...)
		for _, spot := range camp.Spots {
			if spot.Archetype != "" {
				creatures = append(creatures, FieldCreature{Archetype: spot.Archetype})
			}
		}
	}
	for _, patrol := range layout.Patrols {
		creatures = append(creatures, patrol.Creatures...)
	}
	for _, boss := range layout.Bosses {
		creatures = append(creatures, FieldCreature{Archetype: boss.Creature})
	}
	for _, slot := range layout.Dormant {
		creatures = append(creatures, slot.Creatures...)
	}
	return creatures
}

// The aggro check reads every creature a layout may stand, a dormant slot's
// own table among them: a riser is a spawn under R27 (FS-THHST §E R19).
func TestSpawnedCreatures_CountsEveryPlacementsOwnTable(t *testing.T) {
	place := FieldPlace{Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeBoar}}}
	layout := FieldLayout{
		Camps:   []FieldCamp{{Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeWolf}}}},
		Patrols: []FieldPatrol{{Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeGhoul}}}},
		Bosses:  []FieldBoss{{Creature: components.MonsterArchetypeTroll}},
		Dormant: []FieldDormant{{Name: "tomb_left", Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeMummy}}}},
	}

	var got []components.MonsterArchetype
	for _, creature := range spawnedCreatures(place, layout) {
		got = append(got, creature.Archetype)
	}
	assert.ElementsMatch(t, []components.MonsterArchetype{
		components.MonsterArchetypeBoar, components.MonsterArchetypeWolf, components.MonsterArchetypeGhoul,
		components.MonsterArchetypeTroll, components.MonsterArchetypeMummy,
	}, got)
}

// Every spawn stands at least ResidentSpawnClearance from every resident, and
// for a place with a resident the clearance is no less than the largest aggro
// radius among its creatures plus the talk range, so a longer-sighted creature
// fails here rather than the player. R27.
func TestFieldLayouts_MonstersSpawnClearOfResidents(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		if len(laid.layout.Residents) == 0 {
			continue
		}
		t.Run(string(id), func(t *testing.T) {
			assert.Empty(t, residentSpawnProblems(laid.layout))

			for _, creature := range spawnedCreatures(laid.place, laid.layout) {
				sheet, ok := monsterSheets[creature.Archetype]
				require.True(t, ok, "the %s has a sheet", creature.Archetype)
				assert.GreaterOrEqual(t, constants.ResidentSpawnClearance, sheet.AggroRadius+constants.NPCInteractRange,
					"the clearance outreaches the %s's sight plus the talk range", creature.Archetype)
			}
		})
	}
}

// The Meadows holds Old Mosswick, the hermit, on the hut site the regrown map
// reserves for him, where his hut is built round him (I-6J5F3-3). FS-6J5F3 §E
// R33 (FS-X2F2H R81, R82).
func TestGentleMeadows_HoldsOldMosswick(t *testing.T) {
	assert.Equal(t,
		[]FixedResident{{ID: "old_mosswick", Name: "Old Mosswick", Appearance: "hermit", X: meadowsHutSite.X, Y: meadowsHutSite.Y}},
		laidOutPlaces(t)[FieldGentleMeadows].layout.Residents)
}

// FS-6J5F3 §D R26, R28, R29: a field's huts.

// doorGroundDepth is how deep the ground before a building's door gap runs,
// out from its door face. R28.
const doorGroundDepth = 120

// buildingGateClearance is how far a building stands from every gate and every
// gate's arrival point. R29.
const buildingGateClearance = 200

// footOf is a building's footprint.
func footOf(b townBuilding) box {
	return box{X: b.X, Y: b.Y, W: b.W, H: b.H}
}

// doorGround is the ground before a building's door gap: the gap's width plus
// a body either side, doorGroundDepth out from its door face. R28.
func doorGround(b townBuilding) box {
	gap := streetDoorGap(b)
	r := constants.PlayerRadius
	switch b.DoorFace {
	case hubDoorEast:
		return box{X: b.X + b.W, Y: gap.Y - r, W: doorGroundDepth, H: gap.Height + 2*r}
	case hubDoorWest:
		return box{X: b.X - doorGroundDepth, Y: gap.Y - r, W: doorGroundDepth, H: gap.Height + 2*r}
	case hubDoorNorth:
		return box{X: gap.X - r, Y: b.Y - doorGroundDepth, W: gap.Width + 2*r, H: doorGroundDepth}
	default:
		return box{X: gap.X - r, Y: b.Y + b.H, W: gap.Width + 2*r, H: doorGroundDepth}
	}
}

// doorway is where a body stands in a building's door gap, on the flood fill's
// grid along the wall.
func doorway(b townBuilding) point {
	gap := streetDoorGap(b)
	at := point{x: gap.X + gap.Width/2, y: gap.Y + gap.Height/2}
	if b.DoorFace == hubDoorEast || b.DoorFace == hubDoorWest {
		at.y = math.Round(at.y/reachCell) * reachCell
	} else {
		at.x = math.Round(at.x/reachCell) * reachCell
	}
	return at
}

// standingPoints is every point a layout stands a monster or a chest on: its
// spawn points, camp spots, patrol routes, boss points, dormant slots and
// chests.
func standingPoints(layout FieldLayout) []FieldPoint {
	points := append(append([]FieldPoint{}, layout.SpawnPoints...), layout.EliteSpawnPoints...)
	for _, camp := range layout.Camps {
		for _, spot := range camp.Spots {
			points = append(points, spot.At)
		}
	}
	for _, patrol := range layout.Patrols {
		points = append(points, patrol.Route...)
	}
	for _, boss := range layout.Bosses {
		points = append(points, boss.At)
	}
	for _, slot := range layout.Dormant {
		points = append(points, slot.At)
	}
	return append(points, layout.Chests...)
}

// buildingProblems is what is wrong with where a place's buildings stand, each
// tagged with the rule it breaks: a hut carrying a furnishing, which the client
// has no mirror for and could only draw as a placeholder (§C R23: a v1 hut has
// none, as the Quartermaster's store has none); a resident inside one in talk range of an
// outer wall or out of reach of its door (R26); its door ground off the map or
// on a keep-out, another building or a gate's range (R28); a building over a
// keep-out or another building, holding a spawn or a chest, or nearer a gate
// or an arrival than buildingGateClearance (R29).
func buildingProblems(place FieldPlace, layout FieldLayout) []string {
	world := box{W: place.Width, H: place.Height}
	var problems []string
	for i, b := range layout.Buildings {
		foot, walls, ground := footOf(b), buildingBoxes(b), doorGround(b)

		if len(b.Furnishings) > 0 {
			problems = append(problems, fmt.Sprintf("R23: %s carries %d furnishings, which no client mirror draws", b.Name, len(b.Furnishings)))
		}

		for _, o := range layout.Obstacles {
			if foot.overlaps(obstacleBox(o)) {
				problems = append(problems, fmt.Sprintf("R29: %s stands over the keep-out %+v", b.Name, o))
			}
			if ground.overlaps(obstacleBox(o)) {
				problems = append(problems, fmt.Sprintf("R28: %s's door opens onto the keep-out %+v", b.Name, o))
			}
		}
		for j, other := range layout.Buildings {
			if j == i {
				continue
			}
			if foot.overlaps(footOf(other)) {
				problems = append(problems, fmt.Sprintf("R29: %s stands over %s", b.Name, other.Name))
			}
			if ground.overlaps(footOf(other)) {
				problems = append(problems, fmt.Sprintf("R28: %s's door opens onto %s", b.Name, other.Name))
			}
		}
		for _, at := range standingPoints(layout) {
			if foot.contains(at.X, at.Y) {
				problems = append(problems, fmt.Sprintf("R29: %s holds a spawn or chest at (%.0f, %.0f)", b.Name, at.X, at.Y))
			}
		}
		for _, gate := range place.Gates {
			for _, at := range []FieldPoint{gate.At, gate.Arrival} {
				if d := foot.distanceTo(at.X, at.Y); d < buildingGateClearance {
					problems = append(problems, fmt.Sprintf("R29: %s stands %.0f px from the gate to %s or its arrival", b.Name, d, gate.Destination))
				}
			}
			if ground.distanceTo(gate.At.X, gate.At.Y) <= gate.Range {
				problems = append(problems, fmt.Sprintf("R28: %s's door opens into the range of the gate to %s", b.Name, gate.Destination))
			}
		}
		if ground.X < world.X || ground.Y < world.Y || ground.X+ground.W > world.W || ground.Y+ground.H > world.H {
			problems = append(problems, fmt.Sprintf("R28: %s's door ground %+v runs off the map", b.Name, ground))
		}

		reached := reachableFrom(doorway(b), walls)
		for _, r := range layout.Residents {
			if !foot.contains(r.X, r.Y) {
				continue
			}
			for _, wall := range edgeWallsOf(walls) {
				if d := wall.distanceTo(r.X, r.Y); d <= constants.NPCInteractRange {
					problems = append(problems, fmt.Sprintf("R26: %s is talked to through %s's wall %+v (%.0f px)", r.Name, b.Name, wall, d))
				}
			}
			if !withinTalkRange(reached, r.X, r.Y) {
				problems = append(problems, fmt.Sprintf("R26: %s is out of reach of %s's door", r.Name, b.Name))
			}
		}
	}
	return problems
}

// The helper passes a hut standing clear with its resident in the middle, and
// fails each rule broken. R23, R26, R28, R29; the issue's layout tests.
func TestBuildingProblems_RejectsEachRuleBroken(t *testing.T) {
	place := FieldPlace{Width: 2000, Height: 1000, Gates: []FieldGate{
		{At: FieldPoint{X: 40, Y: 500}, Range: 60, Destination: components.GateDestinationHub, Arrival: FieldPoint{X: 180, Y: 500}},
	}}
	hut := townBuilding{Name: "hut", X: 600, Y: 200, W: 240, H: 240}
	hermit := FixedResident{Name: "hermit", X: 720, Y: 320}
	// 400 deep, a furnishing wall right across it between the door and the hermit
	walledOff := townBuilding{Name: "hut", X: 600, Y: 200, W: 240, H: 400, Furnishings: []hubFurnishing{{X: 620, Y: 400, W: 200, H: 20}}}
	tests := []struct {
		name   string
		layout FieldLayout
		rule   string
	}{
		{"standing clear", FieldLayout{}, ""},
		{"over a keep-out", FieldLayout{Obstacles: []FieldObstacle{{X: 580, Y: 180, W: 60, H: 60}}}, "R29"},
		{"over another building", FieldLayout{Buildings: []townBuilding{hut, {Name: "shed", X: 700, Y: 150, W: 100, H: 100}}}, "R29"},
		{"holding a spawn point", FieldLayout{SpawnPoints: []FieldPoint{{X: 650, Y: 260}}}, "R29"},
		{"holding a chest", FieldLayout{Chests: []FieldPoint{{X: 650, Y: 260}}}, "R29"},
		{"near the arrival", FieldLayout{Buildings: []townBuilding{{Name: "hut", X: 300, Y: 380, W: 240, H: 240}}}, "R29"},
		{"a keep-out before its door", FieldLayout{Obstacles: []FieldObstacle{{X: 700, Y: 500, W: 40, H: 40}}}, "R28"},
		{"its door off the map", FieldLayout{Buildings: []townBuilding{{Name: "hut", X: 600, Y: 700, W: 240, H: 240}}}, "R28"},
		{"its resident in talk range of a wall", FieldLayout{Residents: []FixedResident{{Name: "hermit", X: 720, Y: 280}}}, "R26"},
		{"its resident walled off from its door", FieldLayout{Buildings: []townBuilding{walledOff}}, "R26"},
		{"carrying a furnishing", FieldLayout{Buildings: []townBuilding{{Name: "hut", X: 600, Y: 200, W: 240, H: 240, Furnishings: []hubFurnishing{{X: 620, Y: 220, W: 40, H: 40}}}}}, "R23"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			layout := tt.layout
			if layout.Buildings == nil {
				layout.Buildings = []townBuilding{hut}
			}
			if layout.Residents == nil {
				layout.Residents = []FixedResident{hermit}
			}
			problems := buildingProblems(place, layout)
			if tt.rule == "" {
				assert.Empty(t, problems)
				return
			}
			assert.True(t, slices.ContainsFunc(problems, func(p string) bool { return strings.HasPrefix(p, tt.rule+":") }),
				"a %s problem among %v", tt.rule, problems)
		})
	}
}

// Every field's buildings stand clear, carry no furnishing, their doors open
// onto ground, and nobody inside one is talked to through its walls. R23, R26,
// R28, R29.
func TestFieldLayouts_BuildingsStandClear(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		t.Run(string(id), func(t *testing.T) {
			assert.Empty(t, buildingProblems(laid.place, laid.layout))
		})
	}
}

// The Meadows holds Old Mosswick's hut, 240 × 240 on his site, its door in the
// south face opening onto the ground the map keeps for it, Old Mosswick inside.
// FS-6J5F3 §E R32 (FS-X2F2H R81).
func TestGentleMeadows_HoldsOldMosswicksHutRoundHim(t *testing.T) {
	layout := laidOutPlaces(t)[FieldGentleMeadows].layout
	require.Len(t, layout.Buildings, 1, "one hut")
	hut := layout.Buildings[0]
	assert.Equal(t, box{X: meadowsHutSite.X - 120, Y: meadowsHutSite.Y - 120, W: 240, H: 240}, footOf(hut), "240 × 240, on his site")
	assert.Less(t, meadowsHutSite.Y, constants.MeadowsMapHeight/3, "on the hermit's rise in the north (FS-X2F2H R81)")
	assert.Equal(t, hubDoorSouth, hut.DoorFace)
	assert.True(t, doorGround(hut).contains(meadowsHutDoor.X, meadowsHutDoor.Y), "its door opens onto the kept ground")
	require.Len(t, layout.Residents, 1)
	assert.True(t, footOf(hut).contains(layout.Residents[0].X, layout.Residents[0].Y), "Old Mosswick stands in it")
}

// FS-THHST §B R7: a camp holds 2–4 member spots.

// campProblems is what is wrong with a layout's camps: each camp laid with
// fewer than 2 or more than 4 member spots, or with a band of its own that is
// half-set, inverted or below level 1. A zone's layout test calls it, so a
// mis-laid stamp fails there, never at boot. R7; FS-X2F2H §Change: A sprawling
// Meadows R76.
func campProblems(layout FieldLayout) []string {
	var problems []string
	for i, camp := range layout.Camps {
		if n := len(camp.Spots); n < 2 || n > 4 {
			problems = append(problems, fmt.Sprintf("camp %d at (%.0f, %.0f) has %d spots, not 2-4", i, camp.Centre.X, camp.Centre.Y, n))
		}
		ownBand := camp.MinLevel != 0 || camp.MaxLevel != 0
		if ownBand && (camp.MinLevel < 1 || camp.MaxLevel < camp.MinLevel) {
			problems = append(problems, fmt.Sprintf("camp %d at (%.0f, %.0f) has the band %d-%d, not both ends from 1 up in order",
				i, camp.Centre.X, camp.Centre.Y, camp.MinLevel, camp.MaxLevel))
		}
	}
	return problems
}

// The helper passes camps of 2–4 spots and fails camps of 1 and 5. R7; AC
// "the layout helper rejects camps of 1 and 5 spots".
func TestCampProblems_RejectsCampsOutsideTwoToFourSpots(t *testing.T) {
	for spots, ok := range map[int]bool{0: false, 1: false, 2: true, 3: true, 4: true, 5: false} {
		t.Run(fmt.Sprintf("%d spots", spots), func(t *testing.T) {
			camp := FieldCamp{Centre: FieldPoint{X: 500, Y: 500}, Spots: make([]FieldCampSpot, spots)}
			problems := campProblems(FieldLayout{Camps: []FieldCamp{camp}})
			if ok {
				assert.Empty(t, problems)
			} else {
				assert.Len(t, problems, 1)
			}
		})
	}
}

// A camp's own band is both ends or neither, its floor at least 1 and no
// higher than its ceiling: a half-set band (a floor alone switches it on, a
// ceiling alone is ignored) or an inverted one would roll quietly in a band
// nobody laid. FS-X2F2H §Change: A sprawling Meadows R76, W2.
func TestCampProblems_RejectsAHalfSetOrInvertedBand(t *testing.T) {
	tests := []struct {
		name     string
		min, max int
		ok       bool
	}{
		{"the place's band", 0, 0, true},
		{"its own band", 2, 4, true},
		{"one level", 3, 3, true},
		{"a floor alone", 2, 0, false},
		{"a ceiling alone", 0, 4, false},
		{"inverted", 4, 2, false},
		{"below level 1", -2, 4, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			camp := FieldCamp{Centre: FieldPoint{X: 500, Y: 500}, Spots: make([]FieldCampSpot, 2), MinLevel: tt.min, MaxLevel: tt.max}
			problems := campProblems(FieldLayout{Camps: []FieldCamp{camp}})
			if tt.ok {
				assert.Empty(t, problems)
			} else {
				assert.Len(t, problems, 1)
			}
		})
	}
}

// FS-THHST §D R16: a patrol's route holds 2–4 points.

// patrolProblems is what is wrong with a layout's patrols: each route laid
// with fewer than 2 or more than 4 points. A zone's layout test calls it, as
// it calls campProblems. R16; Edge States "a route of 1 or 5 points".
func patrolProblems(layout FieldLayout) []string {
	var problems []string
	for i, patrol := range layout.Patrols {
		if n := len(patrol.Route); n < 2 || n > 4 {
			problems = append(problems, fmt.Sprintf("patrol %d has %d route points, not 2-4", i, n))
		}
	}
	return problems
}

// The helper passes routes of 2–4 points and fails routes of 1 and 5. AC
// "the layout helper rejects routes of 1 and 5 points".
func TestPatrolProblems_RejectsRoutesOutsideTwoToFourPoints(t *testing.T) {
	for points, ok := range map[int]bool{1: false, 2: true, 3: true, 4: true, 5: false} {
		t.Run(fmt.Sprintf("%d points", points), func(t *testing.T) {
			patrol := FieldPatrol{Route: make([]FieldPoint, points)}
			problems := patrolProblems(FieldLayout{Patrols: []FieldPatrol{patrol}})
			if ok {
				assert.Empty(t, problems)
			} else {
				assert.Len(t, problems, 1)
			}
		})
	}
}

// FS-THHST §F R24: a boss point names its boss.

// bossProblems is what is wrong with a layout's boss points: each laid with
// no name or no creature. A zone's layout test calls it, as it calls
// campProblems. R24; Edge States "a boss with no name".
func bossProblems(layout FieldLayout) []string {
	var problems []string
	for i, boss := range layout.Bosses {
		if boss.Name == "" {
			problems = append(problems, fmt.Sprintf("boss point %d at (%.0f, %.0f) has no name", i, boss.At.X, boss.At.Y))
		}
		if boss.Creature == "" {
			problems = append(problems, fmt.Sprintf("boss point %d at (%.0f, %.0f) has no creature", i, boss.At.X, boss.At.Y))
		}
	}
	return problems
}

// The helper passes a boss point naming its boss and its creature, and fails
// one missing either.
func TestBossProblems_RejectsABossPointWithNoNameOrCreature(t *testing.T) {
	tests := []struct {
		name     string
		boss     FieldBoss
		problems int
	}{
		{"named, of a creature", FieldBoss{Name: "Gorrath the Unburied", Creature: "troll"}, 0},
		{"no name", FieldBoss{Creature: "troll"}, 1},
		{"no creature", FieldBoss{Name: "Gorrath the Unburied"}, 1},
		{"neither", FieldBoss{}, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Len(t, bossProblems(FieldLayout{Bosses: []FieldBoss{tt.boss}}), tt.problems)
		})
	}
}

// FS-THHST §E R20: the wake seam finds a dormant slot by its name.

// dormantProblems is what is wrong with a layout's dormant slots: each laid
// with no name, or with a name another slot of the layout already has, so the
// wake seam could not tell them apart. A zone's layout test calls it, as it
// calls campProblems. R20.
func dormantProblems(layout FieldLayout) []string {
	var problems []string
	seen := map[string]bool{}
	for i, slot := range layout.Dormant {
		switch {
		case slot.Name == "":
			problems = append(problems, fmt.Sprintf("dormant slot %d at (%.0f, %.0f) has no name", i, slot.At.X, slot.At.Y))
		case seen[slot.Name]:
			problems = append(problems, fmt.Sprintf("dormant slot %d at (%.0f, %.0f) repeats the name %s", i, slot.At.X, slot.At.Y, slot.Name))
		}
		seen[slot.Name] = true
	}
	return problems
}

// The helper passes slots named apart and fails one with no name and one
// whose name is taken.
func TestDormantProblems_RejectsASlotUnnamedOrNamedTwice(t *testing.T) {
	tests := []struct {
		name     string
		names    []string
		problems int
	}{
		{"named apart", []string{"left", "right"}, 0},
		{"no name", []string{"left", ""}, 1},
		{"named twice", []string{"left", "left"}, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var layout FieldLayout
			for _, name := range tt.names {
				layout.Dormant = append(layout.Dormant, FieldDormant{Name: name})
			}
			assert.Len(t, dormantProblems(layout), tt.problems)
		})
	}
}

// Every field this pod lays out, the dev test room's yard included, lays its
// camps with 2–4 spots, its patrols with 2–4 route points, its boss points
// named and its dormant slots named apart. R7, R16, R20, R24.
func TestFieldLayouts_CampsAndPatrolsHoldTwoToFour(t *testing.T) {
	layouts := map[FieldID]FieldLayout{}
	for id, laid := range laidOutPlaces(t) {
		layouts[id] = laid.layout
	}
	room, err := DevTestRoom().Layout.Layout()
	require.NoError(t, err)
	layouts[FieldDevTestRoom] = room

	for id, layout := range layouts {
		assert.Empty(t, campProblems(layout), "field %s", id)
		assert.Empty(t, patrolProblems(layout), "field %s", id)
		assert.Empty(t, bossProblems(layout), "field %s", id)
		assert.Empty(t, dormantProblems(layout), "field %s", id)
	}
}

// Every boss point a field this pod lays out names a creature with a stat
// sheet: a sheetless one would stand its point empty, retrying, for good.
// FS-THHST §F R24; FS-RSRDG §D R25 (the kings).
func TestFieldLayouts_EveryBossHasASheet(t *testing.T) {
	for id, laid := range laidOutPlaces(t) {
		for _, boss := range laid.layout.Bosses {
			_, ok := monsterSheets[boss.Creature]
			assert.True(t, ok, "field %s: %s, a %s, has a sheet", id, boss.Name, boss.Creature)
		}
	}
}
