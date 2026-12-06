package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JMQ16 §B R13, §E R21–R22, D7, D22. I-JMQ16-4.

// The two cellars are 900 × 600 interiors with a handful of keep-outs and
// nothing else: no creatures, no spawns, no chests, no road home. Cellar 1
// leads back up to the dev room and down to cellar 2; cellar 2 only back up.
func TestDevCellars_TwoBareInteriorsJoinedByStairs(t *testing.T) {
	cellars := DevCellars()
	require.Len(t, cellars, 2)

	wantGates := map[FieldID][]components.GateDestination{
		FieldDevCellar1: {FieldGateTo(FieldDevTestRoom), FieldGateTo(FieldDevCellar2)},
		FieldDevCellar2: {FieldGateTo(FieldDevCellar1)},
	}
	for _, cellar := range cellars {
		t.Run(string(cellar.ID), func(t *testing.T) {
			require.Contains(t, wantGates, cellar.ID)
			assert.Equal(t, 900.0, cellar.Width)
			assert.Equal(t, 600.0, cellar.Height)
			assert.Empty(t, cellar.Creatures)
			assert.Empty(t, cellar.HubGate, "an interior is never entered from the hub")
			assert.Zero(t, cellar.DropFactor)

			destinations := make([]components.GateDestination, 0, len(cellar.Gates))
			for _, gate := range cellar.Gates {
				destinations = append(destinations, gate.Destination)
			}
			assert.Equal(t, wantGates[cellar.ID], destinations)

			layout, err := cellar.Layout.Layout()
			require.NoError(t, err)
			assert.Equal(t, FieldLayout{Obstacles: layout.Obstacles}, layout, "keep-outs and nothing else")
			assert.GreaterOrEqual(t, len(layout.Obstacles), 3, "a handful of keep-outs")
			assert.LessOrEqual(t, len(layout.Obstacles), 6, "a handful of keep-outs")

			assertGatesClearOfEachOther(t, cellar)
			for _, obstacle := range layout.Obstacles {
				assert.True(t, obstacle.X >= 0 && obstacle.Y >= 0 && obstacle.X+obstacle.W <= cellar.Width && obstacle.Y+obstacle.H <= cellar.Height,
					"%+v lies inside the cellar", obstacle)
				for _, gate := range cellar.Gates {
					assert.False(t, rectNear(obstacle, gate.At, gate.Range), "%+v keeps off the gate to %s", obstacle, gate.Destination)
					assert.False(t, rectNear(obstacle, gate.Arrival, 40), "%+v keeps off the arrival point of the gate to %s", obstacle, gate.Destination)
				}
			}
		})
	}
}

// The dev room's gates are the road home and the door down to cellar 1, and
// the room with its cellars passes the boot graph check. R13; AC "Crossing"
// (dev cellar bullet).
func TestDevTestRoom_DoorDownToTheCellar(t *testing.T) {
	room := DevTestRoom()

	destinations := make([]components.GateDestination, 0, len(room.Gates))
	for _, gate := range room.Gates {
		destinations = append(destinations, gate.Destination)
	}
	assert.Equal(t, []components.GateDestination{components.GateDestinationHub, FieldGateTo(FieldDevCellar1)}, destinations)
	assertGatesClearOfEachOther(t, room)

	assert.NoError(t, CheckFieldGates(append([]FieldPlace{room}, DevCellars()...)))
}

// assertGatesClearOfEachOther checks the place's gates stand 300 px or more
// apart and inside its bounds. §E R22.
func assertGatesClearOfEachOther(t *testing.T, place FieldPlace) {
	t.Helper()

	for i, gate := range place.Gates {
		for _, at := range []FieldPoint{gate.At, gate.Arrival} {
			assert.True(t, at.X > 0 && at.X < place.Width && at.Y > 0 && at.Y < place.Height, "%+v of the gate to %s lies inside %s", at, gate.Destination, place.ID)
		}
		for _, other := range place.Gates[i+1:] {
			assert.GreaterOrEqual(t, math.Hypot(gate.At.X-other.At.X, gate.At.Y-other.At.Y), 300.0,
				"%s's gates to %s and %s stand 300 px apart", place.ID, gate.Destination, other.Destination)
		}
	}
}

// rectNear is whether the rect comes within margin of the point.
func rectNear(r FieldObstacle, at FieldPoint, margin float64) bool {
	dx := math.Max(0, math.Max(r.X-at.X, at.X-(r.X+r.W)))
	dy := math.Max(0, math.Max(r.Y-at.Y, at.Y-(r.Y+r.H)))
	return math.Hypot(dx, dy) <= margin
}
