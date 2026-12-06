package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// varnholdGoldenPath is the Greywold Barrens and Castle Varnhold as their map
// files lay them, checked in where the client reads it: one file for all five
// worlds, each world's size, keep-outs by kind, gates and arrivals, roads,
// castle footprint, furnishing slots, lore objects and resident, and each
// castle floor's cells by kind (the rooms its walls stand up round, FS-94CK3
// §Change: Owner review 2026-12-06). This test
// holds the maps to it; the client's road, castle-piece, furnishing and lore
// tables are its mirrors, held to it by vitest. A deliberate change is `go test
// ./internal/game -run TestVarnhold_MatchesTheGolden -update` (the package's one
// golden flag, hub_town_golden_test.go), then the client's mirrors. Never
// hand-edited. FS-94CK3 §K R60, D18.
var varnholdGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "varnhold.golden.json")

type varnholdGolden struct {
	Worlds []varnholdGoldenWorld `json:"worlds"`
}

type varnholdGoldenWorld struct {
	Field           string                   `json:"field"`
	MapSize         townGoldenSize           `json:"mapSize"`
	KeepOuts        []varnholdGoldenRect     `json:"keepOuts"`
	Gates           []varnholdGoldenGate     `json:"gates"`
	Arrivals        []varnholdGoldenArrival  `json:"arrivals"`
	Roads           []roadGoldenRoad         `json:"roads"`
	CastleFootprint []varnholdGoldenRect     `json:"castleFootprint"`
	GrassPatches    []varnholdGoldenRect     `json:"grassPatches"`
	Furnishings     []varnholdGoldenFurnish  `json:"furnishings"`
	LoreObjects     []varnholdGoldenLore     `json:"loreObjects"`
	Residents       []varnholdGoldenResident `json:"residents"`
	Cells           []varnholdGoldenRect     `json:"cells"`
}

// varnholdGoldenRect is a rect with its dressing kind, none for the size rule.
type varnholdGoldenRect struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
	Kind string  `json:"kind,omitempty"`
}

type varnholdGoldenGate struct {
	X           float64         `json:"x"`
	Y           float64         `json:"y"`
	Destination string          `json:"destination"`
	Arrival     roadGoldenPoint `json:"arrival"`
}

// varnholdGoldenArrival is a named arrival point: where a gate's far side sets
// a player down in this world, named before its gate lands.
type varnholdGoldenArrival struct {
	Name string  `json:"name"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

type varnholdGoldenFurnish struct {
	Kind string  `json:"kind"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

type varnholdGoldenLore struct {
	Key string  `json:"key"`
	X   float64 `json:"x"`
	Y   float64 `json:"y"`
}

type varnholdGoldenResident struct {
	Name string  `json:"name"`
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
}

// varnholdGoldenRects is obstacles in the golden's shape, in order; never null.
func varnholdGoldenRects(obstacles []FieldObstacle) []varnholdGoldenRect {
	out := make([]varnholdGoldenRect, 0, len(obstacles))
	for _, o := range obstacles {
		out = append(out, varnholdGoldenRect{X: o.X, Y: o.Y, W: o.W, H: o.H, Kind: string(o.Dressing)})
	}
	return out
}

// varnholdWorldOf is one world's golden entry, from its place and layout, in
// the layout's order.
func varnholdWorldOf(place FieldPlace, layout FieldLayout) varnholdGoldenWorld {
	world := varnholdGoldenWorld{
		Field:           string(place.ID),
		MapSize:         townGoldenSize{W: place.Width, H: place.Height},
		KeepOuts:        varnholdGoldenRects(layout.Obstacles),
		Gates:           []varnholdGoldenGate{},
		Arrivals:        []varnholdGoldenArrival{},
		Roads:           []roadGoldenRoad{},
		CastleFootprint: []varnholdGoldenRect{},
		GrassPatches:    []varnholdGoldenRect{},
		Furnishings:     []varnholdGoldenFurnish{},
		LoreObjects:     []varnholdGoldenLore{},
		Residents:       []varnholdGoldenResident{},
		Cells:           []varnholdGoldenRect{},
	}
	for _, gate := range place.Gates {
		world.Gates = append(world.Gates, varnholdGoldenGate{X: gate.At.X, Y: gate.At.Y, Destination: string(gate.Destination), Arrival: roadGoldenPoint(gate.Arrival)})
	}
	for _, road := range layout.Roads {
		r := roadGoldenRoad{Name: road.Name, Points: []roadGoldenPoint{}}
		for _, p := range road.Points {
			r.Points = append(r.Points, roadGoldenPoint(p))
		}
		world.Roads = append(world.Roads, r)
	}
	for _, lore := range layout.LoreObjects {
		world.LoreObjects = append(world.LoreObjects, varnholdGoldenLore{Key: lore.Key, X: lore.At.X, Y: lore.At.Y})
	}
	for _, resident := range layout.Residents {
		world.Residents = append(world.Residents, varnholdGoldenResident{Name: resident.Name, X: resident.X, Y: resident.Y})
	}
	return world
}

// varnholdFloorOf is a castle floor's golden entry: its place and layout, its
// plan's arrivals named (each entry "entry", then each stair's landing by its
// stair hall, in the order Arrivals gives them), its cells' decor, the
// floor's furnishing slots, and its cells, each its rect and kind, in plan
// order.
func varnholdFloorOf(t *testing.T, place FieldPlace, plan CastleFloorPlan) varnholdGoldenWorld {
	t.Helper()

	floor := varnholdWorldOf(place, mustLayout(t, place))
	var names []string
	for range plan.Entries {
		names = append(names, "entry")
	}
	for _, c := range plan.Cells {
		if c.Stair != nil {
			names = append(names, c.Name)
		}
	}
	arrivals := plan.Arrivals()
	require.Len(t, arrivals, len(names), "an arrival per entry and stair hall")
	for i, at := range arrivals {
		floor.Arrivals = append(floor.Arrivals, varnholdGoldenArrival{Name: names[i], X: at.X, Y: at.Y})
	}
	for _, c := range plan.Cells {
		for _, d := range c.Decor {
			floor.Furnishings = append(floor.Furnishings, varnholdGoldenFurnish{Kind: d.Kind, X: d.At.X, Y: d.At.Y})
		}
		floor.Cells = append(floor.Cells, varnholdGoldenRect{X: c.X, Y: c.Y, W: c.W, H: c.H, Kind: string(c.Kind)})
	}
	return floor
}

// varnholdFromMaps is the golden's shape filled from the zone's map files: the
// Barrens, with its named arrivals, castle footprint, grass patch and
// battlefield furnishings; then the four castle floors, F1 to F4.
func varnholdFromMaps(t *testing.T) varnholdGolden {
	t.Helper()

	barrens := varnholdWorldOf(GreywoldBarrens(), barrensLayoutOf(t))
	barrens.Arrivals = []varnholdGoldenArrival{
		{Name: "south", X: barrensSouthArrival.X, Y: barrensSouthArrival.Y},
		{Name: "castle_door", X: barrensCastleDoorArrival.X, Y: barrensCastleDoorArrival.Y},
	}
	barrens.CastleFootprint = varnholdGoldenRects(LayStamps([]PlacedStamp{{Stamp: StampCastle, At: barrensCastleAt}}).Obstacles)
	barrens.GrassPatches = varnholdGoldenRects([]FieldObstacle{barrensGrassPatch})
	for _, f := range barrensFurnishings {
		barrens.Furnishings = append(barrens.Furnishings, varnholdGoldenFurnish{Kind: f.Kind, X: f.At.X, Y: f.At.Y})
	}
	hall := varnholdFloorOf(t, VarnholdHall(), varnholdHallPlan())
	galleries := varnholdFloorOf(t, VarnholdGalleries(), varnholdGalleriesPlan())
	quarters := varnholdFloorOf(t, VarnholdQuarters(), varnholdQuartersPlan())
	keep := varnholdFloorOf(t, VarnholdKeep(), varnholdKeepPlan())
	return varnholdGolden{Worlds: []varnholdGoldenWorld{barrens, hall, galleries, quarters, keep}}
}

// The client mirrors the zone's layouts by hand; the golden ties the two
// together. A layout nudged here without -update goes red here, and one
// rewritten with -update goes red in the client until its mirror follows.
// FS-94CK3 §K R60.
func TestVarnhold_MatchesTheGolden(t *testing.T) {
	got := varnholdFromMaps(t)

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(varnholdGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(varnholdGoldenPath)
	require.NoError(t, err, "read the Varnhold golden (run with -update to write it)")
	var want varnholdGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse the Varnhold golden")

	assert.Equal(t, want, got, "barrens_map.go differs from %s: run with -update if intended, then bring the client's mirrors in line", varnholdGoldenPath)
}
