package gameserver

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The pod builds the Ashmar Sands at boot beside the other fields, gate graph
// checked: a field world 6000 x 4800 standing one wall per keep-out of its
// fixed layout, its gates the north gate to the Road, the west door to the
// Veiled Queen, the east door to the Scribe-Priest, the south door to the
// Nine Kings and the cleft's gate to Ain Veshan. FS-RSRDG §A R1, R4;
// FS-R1SG7 §B R6; FS-JMQ16 R4.
func TestNewServer_BuildsTheAshmarSands(t *testing.T) {
	sands, ok := bootedServer(t).FieldSession(game.FieldAshmarSands)
	require.True(t, ok, "the server builds the Sands at startup")
	assert.Equal(t, types.WorldTypeField, sands.WorldType())

	place, ok := sands.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, constants.AshmarSandsMapWidth, place.Width)
	assert.Equal(t, constants.AshmarSandsMapHeight, place.Height)
	require.Len(t, place.Gates, 5, "the north gate, the west door, the east door, the south door and the cleft's gate")
	assert.Equal(t, game.FieldGateTo(game.FieldWayfarersRoad), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldTombVeiledQueen), place.Gates[1].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldTombScribePriest1), place.Gates[2].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldTombNineKings1), place.Gates[3].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldAinVeshan), place.Gates[4].Destination)
	for _, gate := range place.Gates {
		_, _, indexed := sands.GateArrival(gate.Destination)
		assert.True(t, indexed, "the gate to %s is indexed", gate.Destination)
	}

	layout, err := game.AshmarSands().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(sands.EntityManager.GetAllEntities()))
}

// The pod builds the Tomb of the Veiled Queen at boot, gate graph checked: an
// interior field world 1800 x 1400 standing one wall per keep-out of its
// fixed layout, its one gate the hall's door back to the Sands. FS-RSRDG §B
// R10, R12; FS-JMQ16 R4; ADR-0113.
func TestNewServer_BuildsTheTombOfTheVeiledQueen(t *testing.T) {
	tomb, ok := bootedServer(t).FieldSession(game.FieldTombVeiledQueen)
	require.True(t, ok, "the server builds the tomb at startup")
	assert.Equal(t, types.WorldTypeField, tomb.WorldType())

	place, ok := tomb.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, constants.TombMapWidth, place.Width)
	assert.Equal(t, constants.TombMapHeight, place.Height)
	require.Len(t, place.Gates, 1, "the hall's door")
	assert.Equal(t, game.FieldGateTo(game.FieldAshmarSands), place.Gates[0].Destination)

	layout, err := game.TombVeiledQueen().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(tomb.EntityManager.GetAllEntities()))
}
