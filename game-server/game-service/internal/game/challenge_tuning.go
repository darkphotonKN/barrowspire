package game

import (
	commonconstants "github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
)

/*
	Challenge rooms' tunables, in one place (FS-9TR4A): the share of floors
	drawing one, and the kind a build is forced to. Both are copied into the
	world's floorTuning (seal_tuning.go), so a test overrides them on its own
	world.
*/

// ChallengeFloorChance is the share of floors with stairs that draw a
// challenge room: one at most, of a kind that fits (FS-9TR4A §A R1).
const ChallengeFloorChance = 0.6

// ForcedChallengeKind, when set, is every floor's challenge room wherever it
// fits, in place of the draw, as ForcedSealKind forces a seal (§A R8). A kind
// that does not fit leaves the floor without one, and is logged. A local build
// forces one by setting it here.
const ForcedChallengeKind components.ChallengeKind = ""

// A winch's window, the seconds its portcullis stands open after a pull: a
// travel budget, so it scales with pace (ADR-0099, FS-TAGWA R15), sized at the
// pull by who is in play, WinchWindowSolo for one delver (FS-9TR4A §C R22).
const (
	WinchWindow     = 10 / commonconstants.PaceScale
	WinchWindowSolo = 15 / commonconstants.PaceScale
)

// The winch's walk band: its spot's 4-neighbour walk in cells to the nearest
// portcullis cell lies within it. 15 cells is 60% of the walk the group
// window allows at full pace, and 6 keeps the run from being trivial
// (FS-9TR4A §C R20).
const (
	WinchWalkMinCells = 6
	WinchWalkMaxCells = 15
)

// The challenge's own streams, apart from the session's spawn source, so the
// rolls after it draw as they did (§A R2): challengeStream the draw and the
// rooms it picks, of the layout's seed and depth; challengeSpotStream where a
// lay function stands its pieces, of the layout's seed and the rooms it is
// given, so a lay needs no floor draw (§A R9).
const (
	challengeStream     = 0x4348414c
	challengeSpotStream = 0x43535054
)

// The pit-ringed dais's least room, in cells: DaisMinWideCells along its
// doorway wall and DaisMinDeepCells deep from it, the Chasm's own minimum
// (levelgen's chasmWidth and chasmDepth, FS-5FZ4J §E R33), so the ledge, the
// pits either side of the island and the far wall's row all fit
// (FS-9TR4A §A R4, §D R27).
const (
	DaisMinWideCells = 5
	DaisMinDeepCells = 6
)
