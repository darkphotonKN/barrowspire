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

// A run broadcast carries the floor's stairs every tick, an empty list on the
// top floor; the hub has no stairs and no key for them. FS-F6F88 §Requirements 27.
func TestFormatStateToClientState_CarriesStairsOnlyInARun(t *testing.T) {
	tests := []struct {
		name       string
		world      types.WorldType
		withStairs bool
		wantKey    bool
	}{
		{"a run below the top", types.WorldTypeRun, true, true},
		{"a run on the top floor", types.WorldTypeRun, false, true},
		{"the hub", types.WorldTypeHub, false, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			var stairsID uuid.UUID
			if tt.withStairs {
				stairs := em.CreateEntity()
				stairs.AddComponent(components.NewStairsComponent(components.StairsUp))
				stairs.AddComponent(components.NewTransformComponent(300, 400))
				stairsID = stairs.ID
			}
			s := NewStateSerializer(em, nil)

			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), tt.world, em.GetAllEntities())
			require.NoError(t, err)
			clientState := s.FormatStateToClientState(backendState, uuid.New())

			raw, err := json.Marshal(clientState)
			require.NoError(t, err)
			var wire map[string]any
			require.NoError(t, json.Unmarshal(raw, &wire))

			stairs, hasStairs := wire["stairs"]
			require.Equal(t, tt.wantKey, hasStairs, "stairs on the wire")
			if !tt.wantKey {
				return
			}

			list, ok := stairs.([]any)
			require.True(t, ok, "stairs is a list, never null: %v", stairs)
			if !tt.withStairs {
				assert.Empty(t, list)
				return
			}
			require.Len(t, list, 1)
			assert.Equal(t, map[string]any{
				"entity_id": stairsID.String(),
				"position":  map[string]any{"x": 300.0, "y": 400.0},
			}, list[0])
		})
	}
}

// A run's state splits its stairs by direction: `stairs` the way up only, so
// the top floor's is still an empty list, and `stairs_down` the way down, an
// empty list on a floor with none. The hub carries neither key. FS-2A6D8 §F R34.
func TestFormatStateToClientState_CarriesStairsDownApartFromTheWayUp(t *testing.T) {
	tests := []struct {
		name     string
		world    types.WorldType
		up, down bool
		wantKeys bool
	}{
		{"a run's first floor: up, no down", types.WorldTypeRun, true, false, true},
		{"a floor between: up and down", types.WorldTypeRun, true, true, true},
		{"the top floor: down, no up", types.WorldTypeRun, false, true, true},
		{"the hub", types.WorldTypeHub, false, false, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			add := func(direction components.StairsDirection, x, y float64) uuid.UUID {
				stairs := em.CreateEntity()
				stairs.AddComponent(components.NewStairsComponent(direction))
				stairs.AddComponent(components.NewTransformComponent(x, y))
				return stairs.ID
			}
			var upID, downID uuid.UUID
			if tt.up {
				upID = add(components.StairsUp, 300, 400)
			}
			if tt.down {
				downID = add(components.StairsDown, 900, 100)
			}
			s := NewStateSerializer(em, nil)

			backendState, err := s.SerializeBackendState(context.Background(), uuid.New(), tt.world, em.GetAllEntities())
			require.NoError(t, err)
			wire := wireKeys(t, s.FormatStateToClientState(backendState, uuid.New()))

			listOf := func(key string, present bool, id uuid.UUID, x, y float64) {
				t.Helper()
				value, hasKey := wire[key]
				require.Equal(t, tt.wantKeys, hasKey, "%s on the wire", key)
				if !tt.wantKeys {
					return
				}
				list, ok := value.([]any)
				require.True(t, ok, "%s is a list, never null: %v", key, value)
				if !present {
					assert.Empty(t, list, key)
					return
				}
				require.Len(t, list, 1, key)
				assert.Equal(t, map[string]any{
					"entity_id": id.String(),
					"position":  map[string]any{"x": x, "y": y},
				}, list[0], key)
			}
			listOf("stairs", tt.up, upID, 300, 400)
			listOf("stairs_down", tt.down, downID, 900, 100)
		})
	}
}
