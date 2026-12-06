package gameserver

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The pod builds the Greywold Barrens at boot beside the other fields, gate
// graph checked: a field world 5600 x 4800 standing one wall per keep-out of
// its fixed layout, its gates the south gate to the Road and the castle door,
// the south gate first. FS-94CK3 §A R1, R2, R3, §C R15.
func TestNewServer_BuildsTheGreywoldBarrens(t *testing.T) {
	barrens, ok := bootedServer(t).FieldSession(game.FieldGreywoldBarrens)
	require.True(t, ok, "the server builds the Barrens at startup")
	assert.Equal(t, types.WorldTypeField, barrens.WorldType())

	place, ok := barrens.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, constants.GreywoldBarrensMapWidth, place.Width)
	assert.Equal(t, constants.GreywoldBarrensMapHeight, place.Height)
	require.Len(t, place.Gates, 2, "the south gate and the castle door")
	assert.Equal(t, game.FieldGateTo(game.FieldWayfarersRoad), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdHall), place.Gates[1].Destination)
	_, _, hasGate := barrens.GateArrival(game.FieldGateTo(game.FieldWayfarersRoad))
	assert.True(t, hasGate, "the south gate is indexed")

	layout, err := game.GreywoldBarrens().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(barrens.EntityManager.GetAllEntities()))
}

// The pod builds Castle Varnhold's first floor at boot, gate graph checked: an
// interior field world 2400 x 1800 standing one wall per rect its plan
// derives, its entry door leading back to the Barrens and its stair up to the
// Galleries. FS-94CK3 §A R1, R3, R4, §F R27, R28; ADR-0113.
func TestNewServer_BuildsTheGreatHall(t *testing.T) {
	hall, ok := bootedServer(t).FieldSession(game.FieldVarnholdHall)
	require.True(t, ok, "the server builds the Great Hall at startup")
	assert.Equal(t, types.WorldTypeField, hall.WorldType())

	place, ok := hall.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, float64(game.VarnholdFloorWidth), place.Width)
	assert.Equal(t, float64(game.VarnholdFloorHeight), place.Height)
	require.Len(t, place.Gates, 2, "the entry door, then the stair up")
	assert.Equal(t, game.FieldGateTo(game.FieldGreywoldBarrens), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdGalleries), place.Gates[1].Destination)

	layout, err := game.VarnholdHall().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(hall.EntityManager.GetAllEntities()))
}

// The pod builds Castle Varnhold's second floor at boot, gate graph checked:
// an interior field world 2400 x 1800 standing one wall per rect its plan
// derives, its gates the stair down to the Great Hall, then the stair up to
// the Royal Quarters. FS-94CK3 §A R1, R4, §F R27, R29; ADR-0113.
func TestNewServer_BuildsTheGalleries(t *testing.T) {
	galleries, ok := bootedServer(t).FieldSession(game.FieldVarnholdGalleries)
	require.True(t, ok, "the server builds the Galleries at startup")
	assert.Equal(t, types.WorldTypeField, galleries.WorldType())

	place, ok := galleries.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, float64(game.VarnholdFloorWidth), place.Width)
	assert.Equal(t, float64(game.VarnholdFloorHeight), place.Height)
	require.Len(t, place.Gates, 2, "the stair down, then the stair up")
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdHall), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdQuarters), place.Gates[1].Destination)

	layout, err := game.VarnholdGalleries().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(galleries.EntityManager.GetAllEntities()))
}

// The pod builds Castle Varnhold's third floor at boot, gate graph checked:
// an interior field world 2400 x 1800 standing one wall per rect its plan
// derives, its gates the stair down to the Galleries, then the stair up to the
// Keep. FS-94CK3 §A R1, R4, §F R27, R30; ADR-0113.
func TestNewServer_BuildsTheRoyalQuarters(t *testing.T) {
	quarters, ok := bootedServer(t).FieldSession(game.FieldVarnholdQuarters)
	require.True(t, ok, "the server builds the Royal Quarters at startup")
	assert.Equal(t, types.WorldTypeField, quarters.WorldType())

	place, ok := quarters.FieldPlace()
	require.True(t, ok)
	require.Len(t, place.Gates, 2, "the stair down, then the stair up")
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdGalleries), place.Gates[0].Destination)
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdKeep), place.Gates[1].Destination)

	layout, err := game.VarnholdQuarters().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(quarters.EntityManager.GetAllEntities()))
}

// The pod builds Castle Varnhold's fourth floor at boot, gate graph checked:
// an interior field world 2400 x 1800 standing one wall per rect its plan
// derives, its one gate the stair down to the Royal Quarters. FS-94CK3 §A R1,
// R4, §F R27, R31; ADR-0113.
func TestNewServer_BuildsTheKeep(t *testing.T) {
	keep, ok := bootedServer(t).FieldSession(game.FieldVarnholdKeep)
	require.True(t, ok, "the server builds the Keep at startup")
	assert.Equal(t, types.WorldTypeField, keep.WorldType())

	place, ok := keep.FieldPlace()
	require.True(t, ok)
	assert.Equal(t, float64(game.VarnholdFloorWidth), place.Width)
	assert.Equal(t, float64(game.VarnholdFloorHeight), place.Height)
	require.Len(t, place.Gates, 1, "the stair down; the top floor has no way up")
	assert.Equal(t, game.FieldGateTo(game.FieldVarnholdQuarters), place.Gates[0].Destination)

	layout, err := game.VarnholdKeep().Layout.Layout()
	require.NoError(t, err)
	want := make([]rect, 0, len(layout.Obstacles))
	for _, o := range layout.Obstacles {
		want = append(want, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
	}
	assert.ElementsMatch(t, want, wallsIn(keep.EntityManager.GetAllEntities()))
}
