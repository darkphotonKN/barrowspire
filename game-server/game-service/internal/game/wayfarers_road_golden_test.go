package game

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
)

// wayfarersRoadGoldenPath is what the wire does not carry of the Road, as
// wayfarers_road_map.go lays it, checked in where the client reads it: its
// size, its roads and its crossings, ground paint the server never sends.
// This test holds the map to it; the client's road plan (WAYFARERS_ROADS)
// and FIELD_SIZE entry are its mirrors, held to it by vitest. A deliberate
// change is `go test ./internal/game -run TestWayfarersRoad_MatchesTheGolden
// -update` (the package's one golden flag, hub_town_golden_test.go), then the
// client's mirrors. Never hand-edited. FS-W7RM2 §C R14.
var wayfarersRoadGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "wayfarersRoad.golden.json")

type roadGolden struct {
	MapSize   townGoldenSize       `json:"mapSize"`
	Roads     []roadGoldenRoad     `json:"roads"`
	Crossings []roadGoldenCrossing `json:"crossings"`
}

type roadGoldenRoad struct {
	Name   string            `json:"name"`
	Points []roadGoldenPoint `json:"points"`
}

type roadGoldenPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// roadGoldenCrossing is one stream gap a road passes through: its centre, the
// way the road runs through it ("east_west" or "north_south", the way a
// bridge's deck spans) and whether it is a bridge or a ford.
type roadGoldenCrossing struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Run  string  `json:"run"`
	Kind string  `json:"kind"`
}

// roadFromWayfarersMap is the golden's shape filled from the Road's layout, as
// wayfarers_road_map.go lays it, in its order.
func roadFromWayfarersMap(t *testing.T) roadGolden {
	t.Helper()

	roads := wayfarersRoadLayoutOf(t).Roads
	golden := roadGolden{
		MapSize:   townGoldenSize{W: constants.WayfarersRoadMapWidth, H: constants.WayfarersRoadMapHeight},
		Roads:     []roadGoldenRoad{},
		Crossings: []roadGoldenCrossing{},
	}
	for _, road := range roads {
		r := roadGoldenRoad{Name: road.Name, Points: []roadGoldenPoint{}}
		for _, p := range road.Points {
			r.Points = append(r.Points, roadGoldenPoint(p))
		}
		golden.Roads = append(golden.Roads, r)
	}
	for _, c := range wayfarersRoadCrossings {
		golden.Crossings = append(golden.Crossings, roadGoldenCrossing{X: c.At.X, Y: c.At.Y, Run: crossingRun(t, roads, c.At), Kind: string(c.Kind)})
	}
	return golden
}

// crossingRun is the way the road through the crossing runs there: from the
// point before it on its road to the point after.
func crossingRun(t *testing.T, roads []FieldRoad, at FieldPoint) string {
	t.Helper()
	for _, road := range roads {
		for i := 1; i+1 < len(road.Points); i++ {
			if road.Points[i] != at {
				continue
			}
			before, after := road.Points[i-1], road.Points[i+1]
			if math.Abs(after.X-before.X) >= math.Abs(after.Y-before.Y) {
				return "east_west"
			}
			return "north_south"
		}
	}
	t.Fatalf("the crossing at %+v is no road's inner point", at)
	return ""
}

// The client mirrors the Road's ground by hand; the golden ties the two
// together. A road nudged here without -update goes red here, and one
// rewritten with -update goes red in the client until its mirror follows.
func TestWayfarersRoad_MatchesTheGolden(t *testing.T) {
	got := roadFromWayfarersMap(t)

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(wayfarersRoadGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(wayfarersRoadGoldenPath)
	require.NoError(t, err, "read the Road's golden (run with -update to write it)")
	var want roadGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse the Road's golden")

	assert.Equal(t, want, got, "wayfarers_road_map.go differs from %s: run with -update if intended, then bring the client's mirrors in line", wayfarersRoadGoldenPath)
}
