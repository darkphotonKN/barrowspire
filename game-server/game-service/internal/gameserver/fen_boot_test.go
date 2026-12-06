package gameserver

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	grpcauth "github.com/darkphotonKN/barrowspire-server/game-service/grpc/auth"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-T1V3G §A R1–R3, §F R36, R37; Acceptance Criteria "FieldPlaces()", "The
// hub's west gate". I-T1V3G-1.

// newTestServer is NewServer for a test: a construction error fails it.
func newTestServer(t testing.TB, ctx context.Context, authClient grpcauth.AuthClient, queueService QueueManager, eventEmitter game.EventEmitter, itemsClient grpcitems.ItemsClient, characters CharacterReader, podID, podAddr string, announcer HandoffAnnouncer, opts ...Option) *Server {
	t.Helper()

	server, err := NewServer(ctx, authClient, queueService, eventEmitter, itemsClient, characters, podID, podAddr, announcer, opts...)
	require.NoError(t, err)
	return server
}

// bootedServer is a server built with opts and otherwise idle doubles.
func bootedServer(t *testing.T, opts ...Option) *Server {
	t.Helper()

	return newTestServer(t, context.Background(), &MockAuthClient{}, NewMockQueueService(), &MockEventEmitter{}, &MockItemsClient{}, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{}, opts...)
}

// fenField is the Fen's id on the wire.
const fenField = "forlorn_fen"

// The pod builds the Fen at boot, hand-laid: a field world of the Fen's size
// whose walls are its layout's keep-outs and its hut's, the same on every
// boot; no Forest is built. R1, R2, R3, R26, R37.
func TestNewServer_BuildsTheFenAndNoForest(t *testing.T) {
	want, err := game.ForlornFen().Layout.Layout()
	require.NoError(t, err)

	for range 2 {
		server := bootedServer(t)

		fen, ok := server.FieldSession(game.FieldForlornFen)
		require.True(t, ok, "the server builds the Fen at startup")
		assert.Equal(t, types.WorldTypeField, fen.WorldType())
		place, ok := fen.FieldPlace()
		require.True(t, ok)
		assert.Equal(t, constants.FenMapWidth, place.Width)
		assert.Equal(t, constants.FenMapHeight, place.Height)

		walls := make([]rect, 0, len(want.Obstacles))
		for _, o := range want.Obstacles {
			walls = append(walls, rect{X: o.X, Y: o.Y, W: o.W, H: o.H})
		}
		built := wallsIn(fen.EntityManager.GetAllEntities())
		assert.Subset(t, built, walls, "one wall per keep-out, on every boot")
		// the rest are Mother Silt's hut's walls, each inside its footprint (R26)
		require.Len(t, want.Buildings, 1)
		hut := want.Buildings[0]
		for _, w := range built {
			if !slices.Contains(walls, w) {
				assert.True(t, w.X >= hut.X && w.Y >= hut.Y && w.X+w.W <= hut.X+hut.W && w.Y+w.H <= hut.Y+hut.H, "the wall %+v is neither a keep-out nor the hut's", w)
			}
		}

		_, forest := server.FieldSession(game.FieldID("forlorn_forest"))
		assert.False(t, forest, "the Forest is retired")
	}
}

// enter_field { field: "forlorn_fen" } at the hub's west gate seats the player
// at the Fen's arrival point. R36.
func TestEnterField_AtTheWestGate_SeatsAtTheFenArrival(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	fen, ok := rig.server.FieldSession(game.FieldForlornFen)
	require.True(t, ok)
	place, _ := fen.FieldPlace()

	wren, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, 60, 580)
	require.Eventually(t, func() bool {
		return rig.hub.AtGate(wren.ID, components.GateDestinationFen)
	}, startSoloSettle, 10*time.Millisecond, "the hub never measured them at the west gate")

	sendEnterField(rig.server, conn, fenField)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, fenField, reply.Payload["field"])
	assert.Equal(t, fen.ID.String(), reply.Payload["session_id"])

	body := bodyIn(fen, wren.ID)
	require.NotNil(t, body, "a body in the Fen")
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	arrival := place.Gates[0].Arrival
	assert.Equal(t, [2]float64{arrival.X, arrival.Y}, [2]float64{at.X, at.Y}, "seated at the Fen's arrival")
}
