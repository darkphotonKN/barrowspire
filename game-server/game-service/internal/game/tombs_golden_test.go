package game

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// tombsGoldenPath is what the wire does not carry of the tombs, as
// tombs_map.go's stamps lay them, checked in where the client reads it: one
// file for every tomb level, keyed by its field id, each its size and its
// dressing (gold, urns, glyph panels, open sarcophagi), ground the server
// never blocks on nor sends. This test holds the levels to it; the client's
// FIELD_SIZE entries and its dressing reader are its mirrors. A deliberate
// change is `go test ./internal/game -run TestTombs_MatchTheGolden -update`
// (the package's one golden flag, hub_town_golden_test.go), then the client's
// mirrors. Never hand-edited. FS-RSRDG §A R9, §B R17.
var tombsGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "render", "world", "tombs.golden.json")

// tombPlaces is every tomb level this pod builds.
func tombPlaces() []FieldPlace {
	return []FieldPlace{TombVeiledQueen(), TombScribePriest1(), TombScribePriest2(), TombNineKings1(), TombNineKings2()}
}

// tombsFromTombsMap is the golden's shape filled from each tomb level's
// layout.
func tombsFromTombsMap(t *testing.T) map[FieldID]dressingGolden {
	t.Helper()

	golden := map[FieldID]dressingGolden{}
	for _, place := range tombPlaces() {
		golden[place.ID] = dressingGoldenOf(place, mustLayout(t, place))
	}
	return golden
}

// The client draws each tomb level's dressing from the golden, keyed by its
// field id; the golden is what ties it to tombs_map.go. A stamp moved here
// without -update goes red here. §A R9.
func TestTombs_MatchTheGolden(t *testing.T) {
	got := tombsFromTombsMap(t)
	for _, place := range tombPlaces() {
		require.Contains(t, got, place.ID)
		require.NotEmpty(t, got[place.ID].Dressing)
	}

	if *updateGoldens {
		out, err := json.MarshalIndent(got, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(tombsGoldenPath, append(out, '\n'), 0o644))
	}

	raw, err := os.ReadFile(tombsGoldenPath)
	require.NoError(t, err, "read the tombs' golden (run with -update to write it)")
	var want map[FieldID]dressingGolden
	require.NoError(t, json.Unmarshal(raw, &want), "parse the tombs' golden")

	assert.Equal(t, want, got, "tombs_map.go differs from %s: run with -update if intended, then bring the client's mirrors in line", tombsGoldenPath)
}
