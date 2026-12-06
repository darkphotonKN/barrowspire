package gameserver

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The pod builds the Wayfarers' Road at boot beside the other fields, gate
// graph checked: a field world 6400 x 4000 standing one wall per keep-out of
// its fixed layout, its gates the west gate to the Meadows, the south gate to
// the Sands and the north gate to the Barrens. FS-W7RM2 §A R1–R3, §B R5, R6.
func TestNewServer_BuildsTheWayfarersRoad(t *testing.T) {
	road, ok := bootedServer(t).FieldSession(game.FieldWayfarersRoad)
	require.True(t, ok, "the server builds the Road at startup")
	assert.Equal(t, types.WorldTypeField, road.WorldType())

	place, ok := road.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, constants.WayfarersRoadMapWidth, place.Width)
	assert.Equal(t, constants.WayfarersRoadMapHeight, place.Height)
	require.Len(t, place.Gates, 3)
	assert.Equal(t, game.FieldGateTo(game.FieldGentleMeadows), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldAshmarSands), place.Gates[1].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldGreywoldBarrens), place.Gates[2].Destination)

	layout, err := game.WayfarersRoad().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(road.EntityManager.GetAllEntities()))
}

// The Road is reached only through the Meadows: asked from the hub, even by a
// member standing at a gate, enter_field to it is refused and no body is made
// there. FS-W7RM2 §B R5.
func TestEnterField_TheWayfarersRoadIsRefusedFromTheHub(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	road, ok := rig.server.FieldSession(game.FieldWayfarersRoad)
	require.True(t, ok, "the Road is built")
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.awaitAtMeadowsGate(t, wren)

	sendEnterField(rig.server, conn, string(game.FieldWayfarersRoad))

	assertRefused(t, inbox, constants.ActionEnterField, "not_at_gate")
	assert.False(t, road.HasPlayer(wren.ID), "no body on the Road")
	assert.True(t, rig.hub.HasPlayer(wren.ID), "still standing in the hub")
}
