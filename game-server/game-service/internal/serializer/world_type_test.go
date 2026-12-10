package serializer

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The client is told which world it is in rather than inferring it from the
// shape of the broadcast. FS-29KSH §Requirements 18.
func TestFormatStateToClientState_CarriesTheWorldType(t *testing.T) {
	tests := []struct {
		name  string
		world types.WorldType
	}{
		{"hub", types.WorldTypeHub},
		{"run", types.WorldTypeRun},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			s := NewStateSerializer(em, nil)
			sessionID := uuid.New()

			backendState, err := s.SerializeBackendState(context.Background(), sessionID, tt.world, em.GetAllEntities())
			require.NoError(t, err)

			clientState := s.FormatStateToClientState(backendState, uuid.New())

			assert.Equal(t, tt.world, clientState.WorldType)
			assert.Equal(t, sessionID, clientState.SessionID,
				"session id stays; the world type is what was missing")
		})
	}
}

// A delver cannot talk to someone they cannot see. The hub's residents ride in
// the broadcast alongside players. The ambient ones in I-29KSH-8 will move, so one
// list covers both rather than a static delivery plus a moving one.
// FS-29KSH §Requirements 9.
func TestSerializeBackendState_CarriesNPCs(t *testing.T) {
	em := ecs.NewEntityManager()

	npc := em.CreateEntity()
	npc.AddComponent(components.NewNPCComponent("Elder", components.NPCFunctionStoryteller))
	npc.AddComponent(components.NewTransformComponent(300, 400))

	s := NewStateSerializer(em, nil)

	backendState, err := s.SerializeBackendState(
		context.Background(), uuid.New(), types.WorldTypeHub, em.GetAllEntities(),
	)
	require.NoError(t, err)

	clientState := s.FormatStateToClientState(backendState, uuid.New())

	require.Len(t, clientState.NPCs, 1)
	assert.Equal(t, "Elder", clientState.NPCs[0].Name)
	assert.Equal(t, "storyteller", clientState.NPCs[0].Function)
	assert.Equal(t, 300.0, clientState.NPCs[0].Position.X)
	assert.Equal(t, 400.0, clientState.NPCs[0].Position.Y)
}

// An NPC's stable NPC id rides with its state, under `npc_id`, apart from its
// display name and its function: quest definitions name NPCs by it. FS-VHYYH
// §A R7.
func TestFormatStateToClientState_NPCCarriesItsNPCID(t *testing.T) {
	em := ecs.NewEntityManager()

	npc := em.CreateEntity()
	elder := components.NewNPCComponent("Elder", components.NPCFunctionStoryteller)
	elder.ID = "warden"
	npc.AddComponent(elder)
	npc.AddComponent(components.NewTransformComponent(300, 400))

	s := NewStateSerializer(em, nil)
	backendState, err := s.SerializeBackendState(
		context.Background(), uuid.New(), types.WorldTypeHub, em.GetAllEntities(),
	)
	require.NoError(t, err)
	clientState := s.FormatStateToClientState(backendState, uuid.New())
	require.Len(t, clientState.NPCs, 1)

	raw, err := json.Marshal(clientState.NPCs[0])
	require.NoError(t, err)
	var wire map[string]any
	require.NoError(t, json.Unmarshal(raw, &wire))

	assert.Equal(t, "warden", wire["npc_id"], "the NPC id is on the wire")
	assert.Equal(t, "Elder", wire["name"], "apart from the display name")
	assert.Equal(t, "storyteller", wire["function"], "and from the function")
}
