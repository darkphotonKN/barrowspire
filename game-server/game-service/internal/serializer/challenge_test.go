package serializer

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-9TR4A §E R31, R32, R34: a locked reliquary is a chest with locked set,
// absent once it unlocks; its key rides seal_pieces as kind reliquary_key
// while it lies; reliquary_key_carried is set while the party carries it, and
// absent otherwise.
func TestFormatStateToClientState_TheLockedReliquaryAndItsKey(t *testing.T) {
	em := ecs.NewEntityManager()
	onTomeRunFloor(em, 2)
	me := uuid.New()
	addDelver(em, me, 0, 0, 100)

	chest := addContainer(em, components.ContainerKindChest, 100, 0, false)
	cc, _ := chest.GetComponent(ecs.ComponentTypeContainer)
	cc.(*components.ContainerComponent).Locked = true
	challenge := &components.ChallengeComponent{Kind: components.ChallengeReliquary, Chest: chest.ID}
	em.CreateEntity().AddComponent(challenge)
	key := em.CreateEntity()
	key.AddComponent(&components.ChallengePieceComponent{Kind: components.ChallengePieceReliquaryKey, Cell: components.Cell{X: 52, Y: 1}})
	key.AddComponent(components.NewTransformComponent(4200, 120))

	sent := tomeWire(t, em, types.WorldTypeRun, me)
	containers := sent["containers"].([]any)
	require.Len(t, containers, 1)
	assert.Equal(t, "chest", containers[0].(map[string]any)["kind"])
	assert.Equal(t, true, containers[0].(map[string]any)["locked"])
	assert.Equal(t, []any{map[string]any{
		"entity_id": key.ID.String(),
		"kind":      "reliquary_key",
		"active":    false,
		"position":  map[string]any{"x": 4200.0, "y": 120.0},
		"cell":      map[string]any{"x": 52.0, "y": 1.0},
	}}, sent["seal_pieces"], "sent whole, however far")
	assert.NotContains(t, sent, "reliquary_key_carried", "lying, not carried")

	em.RemoveEntity(key.ID)
	challenge.KeyCarried = true
	cc.(*components.ContainerComponent).Locked = false
	sent = tomeWire(t, em, types.WorldTypeRun, me)
	assert.NotContains(t, sent, "seal_pieces")
	assert.Equal(t, true, sent["reliquary_key_carried"])
	assert.NotContains(t, sent["containers"].([]any)[0], "locked", "absent once it unlocks")
}
