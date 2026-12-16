package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ainVeshanGoldenPath is what the wire does not carry of Ain Veshan, as
// ain_veshan_map.go's stamps lay it, checked in where the client reads it:
// its size, its dressing and its ground patches, ground the server never
// blocks on nor sends. This test holds the map to it; the client's FIELD_SIZE
// entry and its golden reader are its mirrors. A deliberate change is `go test
// ./internal/game -run TestAinVeshan_MatchesTheGolden -update` (the package's
// one golden flag, hub_town_golden_test.go), then the client's mirrors. Never
// hand-edited. FS-R1SG7 §C R15.
var ainVeshanGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "ainVeshan.golden.json")

// groundGolden is a dressing golden with the world's ground patches, in its
// stamps' order: the town's file, the one world that lays any.
type groundGolden struct {
	dressingGolden
	Ground []groundGoldenPatch `json:"ground"`
}

type groundGoldenPatch struct {
	X    float64 `json:"x"`
	Y    float64 `json:"y"`
	W    float64 `json:"w"`
	H    float64 `json:"h"`
	Look string  `json:"look"`
}

// groundGoldenOf is the golden's shape filled from a place's layout.
func groundGoldenOf(place FieldPlace, layout FieldLayout) groundGolden {
	golden := groundGolden{
		dressingGolden: dressingGoldenOf(place, layout),
		Ground:         make([]groundGoldenPatch, 0, len(layout.Ground)),
	}
	for _, g := range layout.Ground {
		golden.Ground = append(golden.Ground, groundGoldenPatch{X: g.X, Y: g.Y, W: g.W, H: g.H, Look: string(g.Look)})
	}
	return golden
}

// The client paints the plaza and the plots and draws the crops, reeds and
// scrub from the golden; the golden is what ties it to ain_veshan_map.go. A
// stamp moved here without -update goes red here. R15.
func TestAinVeshan_MatchesTheGolden(t *testing.T) {
	got := groundGoldenOf(AinVeshan(), ainVeshanLayoutOf(t))
	require.NotEmpty(t, got.Ground)
	require.NotEmpty(t, got.Dressing)

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(ainVeshanGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(ainVeshanGoldenPath)
	require.NoError(t, err, "read Ain Veshan's golden (run with -update to write it)")
	var want groundGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse Ain Veshan's golden")

	assert.Equal(t, want, got, "ain_veshan_map.go differs from %s: run with -update if intended, then bring the client's mirrors in line", ainVeshanGoldenPath)
}
