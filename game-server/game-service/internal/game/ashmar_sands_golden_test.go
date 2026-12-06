package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ashmarSandsGoldenPath is what the wire does not carry of the Sands, as
// ashmar_sands_map.go's stamps lay it, checked in where the client reads it:
// its size and its dressing, ground the server never blocks on nor sends.
// This test holds the map to it; the client's FIELD_SIZE entry and its
// dressing reader are its mirrors. A deliberate change is `go test
// ./internal/game -run TestAshmarSands_MatchesTheGolden -update` (the
// package's one golden flag, hub_town_golden_test.go), then the client's
// mirrors. Never hand-edited. FS-RSRDG §A R9.
var ashmarSandsGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "ashmarSands.golden.json")

// dressingGolden is one world's golden of what the wire does not carry: its
// size and its dressing, in its stamps' order. The Sands' file is one; the
// tombs' file holds one per level, keyed by field id.
type dressingGolden struct {
	MapSize  townGoldenSize        `json:"mapSize"`
	Dressing []dressingGoldenEntry `json:"dressing"`
}

type dressingGoldenEntry struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	Look string  `json:"look"`
}

// dressingGoldenOf is the golden's shape filled from a place's layout.
func dressingGoldenOf(place FieldPlace, layout FieldLayout) dressingGolden {
	golden := dressingGolden{
		MapSize:  townGoldenSize{W: place.Width, H: place.Height},
		Dressing: make([]dressingGoldenEntry, 0, len(layout.Dressing)),
	}
	for _, d := range layout.Dressing {
		golden.Dressing = append(golden.Dressing, dressingGoldenEntry{X: d.At.X, Y: d.At.Y, Look: string(d.Look)})
	}
	return golden
}

// The client draws the Sands' dunes, bones, scrub and reeds from the golden;
// the golden is what ties it to ashmar_sands_map.go. A stamp moved here
// without -update goes red here. R9.
func TestAshmarSands_MatchesTheGolden(t *testing.T) {
	got := dressingGoldenOf(AshmarSands(), sandsLayoutOf(t))
	require.NotEmpty(t, got.Dressing)

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(ashmarSandsGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(ashmarSandsGoldenPath)
	require.NoError(t, err, "read the Sands' golden (run with -update to write it)")
	var want dressingGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse the Sands' golden")

	assert.Equal(t, want, got, "ashmar_sands_map.go differs from %s: run with -update if intended, then bring the client's mirrors in line", ashmarSandsGoldenPath)
}
