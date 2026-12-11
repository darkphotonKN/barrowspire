package gameserver

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R10; ADR-0122 Decision 2. I-VHYYH-1.

// The hub, every field and every kind of run the pod builds publish to the pod's one
// fact outlet, the same one for all of them.
func TestNewServer_TheHubEveryRunAndFieldPublishToTheOneOutlet(t *testing.T) {
	outlet := facts.NewOutlet()
	server := bootedServer(t, WithFactOutlet(outlet), WithDevTestRoom(true))

	// the hub states its talks to it too (FS-VHYYH §G R56, I-VHYYH-7)
	hub, built := server.HubSession()
	require.True(t, built)
	assert.Same(t, outlet, hub.FactOutlet(), "the hub")

	places := append(game.FieldPlaces(), game.DevTestRoom())
	places = append(places, game.DevCellars()...)
	for _, place := range places {
		field, built := server.FieldSession(place.ID)
		require.True(t, built, "field %s", place.ID)
		assert.Same(t, outlet, field.FactOutlet(), "field %s", place.ID)
	}

	runs := []struct {
		name   string
		create func(*types.Player) *game.Session
	}{
		{"spire run", func(p *types.Player) *game.Session {
			return server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{p}})
		}},
		{"endgame test run", server.CreateEndgameRun},
		{"room trial", func(p *types.Player) *game.Session { return server.CreateRoomTrial([]*types.Player{p}) }},
	}
	for _, run := range runs {
		t.Run(run.name, func(t *testing.T) {
			player := &types.Player{ID: uuid.New(), Username: "Wren",
				Character: types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 20}}

			session := run.create(player)
			t.Cleanup(session.Shutdown)

			assert.Same(t, outlet, session.FactOutlet())
		})
	}
}

// A pod built without an outlet builds worlds that publish nothing.
func TestNewServer_NoOutlet_WorldsPublishNothing(t *testing.T) {
	server := bootedServer(t)

	field, built := server.FieldSession(game.FieldPlaces()[0].ID)
	require.True(t, built)
	assert.Nil(t, field.FactOutlet())
}
