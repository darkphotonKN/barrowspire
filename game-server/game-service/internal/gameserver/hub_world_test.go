package gameserver

import (
	"context"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The hub is a world type, not a run: it exists before anyone connects and
// outlives every run. FS-29KSH §Requirements 1.
func TestNewServer_BuildsTheHubWorld(t *testing.T) {
	server := newTestServer(t, context.Background(), &MockAuthClient{}, NewMockQueueService(), &MockEventEmitter{}, &MockItemsClient{}, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{})

	t.Run("only the hub and the field channels exist with nobody connected", func(t *testing.T) {
		server.mu.RLock()
		defer server.mu.RUnlock()

		// every hand-laid field (the Meadows, the Fen, the Road, the Barrens,
		// the Sands and the castle's floors) is built beside the hub at boot
		// (FS-X2F2H §Requirements 4, FS-T1V3G §A R1, FS-W7RM2 §A R3, FS-94CK3
		// §A R1, FS-RSRDG §A R1)
		assert.Len(t, server.sessions, 1+len(server.fields), "the hub and the fields, and no runs")
		assert.Len(t, server.fields, len(game.FieldPlaces()), "one channel of each field place")
	})

	t.Run("it is reachable as the hub", func(t *testing.T) {
		hub, exists := server.HubSession()

		require.True(t, exists)
		require.NotNil(t, hub)
		assert.NotEqual(t, uuid.Nil, hub.ID)
	})

	t.Run("the hub is the session that is registered", func(t *testing.T) {
		hub, _ := server.HubSession()

		registered, exists := server.GetGameSession(hub.ID)

		require.True(t, exists, "the hub must be routable like any other world")
		assert.Same(t, hub, registered)
	})
}
