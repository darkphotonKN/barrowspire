package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
)

// fenDressingGoldenPath is the Fen's ground dressing as fen_map.go's stamps lay
// it, checked in where the client reads it: this test holds fen_map.go to it,
// and the client's Fen look is held to it in turn. A deliberate change to the
// Fen is `go test ./internal/game -run TestForlornFen_DressingMatchesTheGolden
// -update` (the package's one -update flag, which rewrites every golden it
// guards), then the client until vitest is green again. Never hand-edited.
// FS-T1V3G §A R6.
var fenDressingGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "fenDressing.golden.json")

type fenGolden struct {
	MapSize    townGoldenSize       `json:"mapSize"`
	Entrance   fenGoldenPoint       `json:"entrance"`
	Arrival    fenGoldenPoint       `json:"arrival"`
	Boardwalks []fenGoldenBoardwalk `json:"boardwalks"`
	Wisps      []fenGoldenPoint     `json:"wisps"`
	Graves     []fenGoldenPoint     `json:"graves"`
	Houses     []fenGoldenPoint     `json:"houses"`
}

type fenGoldenPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type fenGoldenBoardwalk struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
	Axis string  `json:"axis"`
}

// fenGoldenPoints is points in the golden's shape, in order; never null.
func fenGoldenPoints(points []FieldPoint) []fenGoldenPoint {
	out := make([]fenGoldenPoint, 0, len(points))
	for _, p := range points {
		out = append(out, fenGoldenPoint(p))
	}
	return out
}

// fenFromFenMap is the golden's shape filled from fen_map.go, in its stamps'
// order.
func fenFromFenMap() fenGolden {
	dressing := fenGroundDressing()
	golden := fenGolden{
		MapSize:    townGoldenSize{W: constants.FenMapWidth, H: constants.FenMapHeight},
		Entrance:   fenGoldenPoint(fenEntrance),
		Arrival:    fenGoldenPoint(fenArrival),
		Boardwalks: make([]fenGoldenBoardwalk, 0, len(dressing.Boardwalks)),
		Wisps:      fenGoldenPoints(dressing.Wisps),
		Graves:     fenGoldenPoints(dressing.Graves),
		Houses:     fenGoldenPoints(dressing.Houses),
	}
	for _, b := range dressing.Boardwalks {
		golden.Boardwalks = append(golden.Boardwalks, fenGoldenBoardwalk(b))
	}
	return golden
}

// The client draws the Fen's boardwalks, wisps, graves and drowned houses from
// the golden; the golden is what ties it to fen_map.go. A stamp moved here
// without -update goes red here. R6.
func TestForlornFen_DressingMatchesTheGolden(t *testing.T) {
	got := fenFromFenMap()
	require.NotEmpty(t, got.Boardwalks)
	require.NotEmpty(t, got.Wisps)
	require.NotEmpty(t, got.Graves)
	require.NotEmpty(t, got.Houses)

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(fenDressingGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(fenDressingGoldenPath)
	require.NoError(t, err, "read the Fen dressing golden (run with -update to write it)")
	var want fenGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse the Fen dressing golden")

	assert.Equal(t, want, got, "fen_map.go's dressing differs from %s: run with -update if intended, then bring the client in line", fenDressingGoldenPath)
}
