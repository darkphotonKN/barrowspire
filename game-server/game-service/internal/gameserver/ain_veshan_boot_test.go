package gameserver

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The pod builds Ain Veshan at boot beside the other fields, gate graph
// checked: a field world 3200 x 2400 whose one gate, the north gate, leads to
// the Sands' cleft, standing one wall per keep-out of its fixed layout and the
// walls of its seven huts. FS-R1SG7 §A R1–R3, §B R6; FS-JMQ16 R4.
func TestNewServer_BuildsAinVeshan(t *testing.T) {
	town, ok := bootedServer(t).FieldSession(game.FieldAinVeshan)
	require.True(t, ok, "the server builds Ain Veshan at startup")
	assert.Equal(t, types.WorldTypeField, town.WorldType())

	place, ok := town.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, constants.AinVeshanMapWidth, place.Width)
	assert.Equal(t, constants.AinVeshanMapHeight, place.Height)
	require.Len(t, place.Gates, 1, "the north gate only")
	_, toSands := place.GateTo(game.FieldGateTo(game.FieldAshmarSands))
	assert.True(t, toSands, "the north gate leads to the Sands")

	layout, err := game.AinVeshan().Layout.Layout()
	require.NoError(t, err)
	require.Len(t, layout.Buildings, 7)
	walls := wallsIn(town.EntityManager.GetAllEntities())
	for _, o := range layout.Obstacles {
		assert.Contains(t, walls, rect{X: o.X, Y: o.Y, W: o.W, H: o.H}, "the keep-out %+v", o)
	}
	assert.Len(t, walls, len(layout.Obstacles)+5*len(layout.Buildings), "each keep-out, and each hut's five walls")
}
