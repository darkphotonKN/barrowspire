package game

import (
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// stateSender keeps the latest state each recipient was sent.
type stateSender struct {
	orderedSender
	mu     sync.Mutex
	states map[uuid.UUID]*types.ClientGameState
}

func (s *stateSender) SendStateToPlayer(playerID uuid.UUID, state *types.ClientGameState) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.states == nil {
		s.states = map[uuid.UUID]*types.ClientGameState{}
	}
	s.states[playerID] = state
	return nil
}

func (s *stateSender) latest(playerID uuid.UUID) *types.ClientGameState {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.states[playerID]
}

// A run's broadcast on a dungeon floor cuts each recipient's monsters and
// containers to those near its own body, while the teammate far away is still
// sent; on a floor of buildings everyone is sent everything. A floor reached by
// climbing is cut from its own build. FS-KE075 §G R36, R39; ADR-0060 Decision
// 4; FS-M8CSE §C R14.
func TestBroadcastFullState_DungeonFloorCutsEachRecipientToItsOwnInterest(t *testing.T) {
	tests := []struct {
		name     string
		cellSize float64
		climb    bool
		cut      bool
	}{
		{name: "a dungeon floor", cellSize: 80, cut: true},
		{name: "a floor of buildings", cellSize: 0, cut: false},
		{name: "floor 2, built by the climb", climb: true, cut: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newRun(t, &countingItemsClient{})
			west, east := uuid.New(), uuid.New()
			s.AddPlayer(west, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, "")
			s.AddPlayer(east, types.CharacterInPlay{Name: "Kaelen", Class: "mage"}, "")
			if tt.climb {
				require.NoError(t, s.stepFloor(components.StairsUp))
				require.Equal(t, 80.0, currentFloor(t, s).CellSize, "the climb's own build sets the cut")
			}
			westBody := bodyAt(t, s, delverEntity(t, s, west).ID)
			westBody.X, westBody.Y = 100, 100
			eastBody := bodyAt(t, s, delverEntity(t, s, east).ID)
			eastBody.X, eastBody.Y = 5600, 3700

			for _, e := range s.EntityManager.GetAllEntities() {
				if fc, ok := e.GetComponent(ecs.ComponentTypeFloor); ok && !tt.climb {
					fc.(*components.FloorComponent).CellSize = tt.cellSize
				}
			}
			byWest := s.EntityManager.CreateEntity()
			byWest.AddComponent(&components.MonsterComponent{Archetype: components.MonsterArchetypeGhoul, Name: "Ghoul", Level: 1})
			byWest.AddComponent(components.NewTransformComponent(200, 100))
			byWest.AddComponent(components.NewHealthComponent(40, 40))
			byEast := s.EntityManager.CreateEntity()
			byEast.AddComponent(components.NewContainerComponent(uuid.New()))
			byEast.AddComponent(components.NewTransformComponent(5500, 3700))
			byEast.AddComponent(components.NewItemIDListComponent(nil))

			sender := &stateSender{}
			s.sender = sender
			s.stateSerializer = serializer.NewStateSerializer(s.EntityManager, nil)
			require.NoError(t, s.broadcastFullState(s.EntityManager.GetAllEntities()))

			for _, playerID := range []uuid.UUID{west, east} {
				require.Eventually(t, func() bool { return sender.latest(playerID) != nil }, time.Second, time.Millisecond)
			}
			westState, eastState := sender.latest(west), sender.latest(east)

			assert.Equal(t, true, hasMonster(westState, byWest.ID))
			assert.Equal(t, !tt.cut, hasMonster(eastState, byWest.ID))
			assert.Equal(t, true, hasContainer(eastState, byEast.ID))
			assert.Equal(t, !tt.cut, hasContainer(westState, byEast.ID))

			require.Len(t, westState.OtherPlayers, 1, "the far teammate is always sent")
			assert.Equal(t, east, westState.OtherPlayers[0].ID)
		})
	}
}

func hasMonster(state *types.ClientGameState, id uuid.UUID) bool {
	for _, m := range state.Monsters {
		if m.EntityID == id {
			return true
		}
	}
	return false
}

func hasContainer(state *types.ClientGameState, id uuid.UUID) bool {
	for _, c := range state.Containers {
		if c.EntityID == id {
			return true
		}
	}
	return false
}

// FS-JMQ16 §G R30d, R30e, D27; Acceptance Criteria "Nearness" (no field state
// carries walls; hub unchanged); Edge States "A respawn at the way in", "Two
// arrivals by one player in a row". A field's walls ride its world_entered
// (the gameserver package's tests); its states never carry them. I-JMQ16-7.

// broadcastTo broadcasts the world's state and hands back what recipient was
// sent, once the send has run.
func broadcastTo(t *testing.T, s *Session, sender *stateSender, recipient uuid.UUID) *types.ClientGameState {
	t.Helper()

	sender.mu.Lock()
	delete(sender.states, recipient)
	sender.mu.Unlock()

	require.NoError(t, s.broadcastFullState(s.EntityManager.GetAllEntities()))
	require.Eventually(t, func() bool { return sender.latest(recipient) != nil }, time.Second, time.Millisecond)
	return sender.latest(recipient)
}

// sending puts a recording sender and the real serializer on the world.
func sending(s *Session) *stateSender {
	sender := &stateSender{}
	s.sender = sender
	s.stateSerializer = serializer.NewStateSerializer(s.EntityManager, nil)
	return sender
}

// assertNoWallsKey checks the state leaves the walls out, on the wire too.
func assertNoWallsKey(t *testing.T, state *types.ClientGameState) {
	t.Helper()
	require.NotNil(t, state, "the state was sent")
	assert.Nil(t, state.Walls)
	raw, err := json.Marshal(state)
	require.NoError(t, err)
	assert.NotContains(t, string(raw), `"walls"`)
}

// No field state carries the walls, for any recipient: not the first after an
// arrival from the hub or across a gate (either way, and back), nor any after
// a respawn at the way in. R30d, R30e.
func TestFieldBroadcast_NoStateCarriesTheWalls(t *testing.T) {
	tests := []struct {
		name   string
		arrive func(t *testing.T, a, b *Session, memberID uuid.UUID) *Session
	}{
		{
			name:   "entered from the hub",
			arrive: func(_ *testing.T, a, _ *Session, _ uuid.UUID) *Session { return a },
		},
		{
			name: "back from the hub",
			arrive: func(t *testing.T, a, _ *Session, memberID uuid.UUID) *Session {
				_, ended := a.EndVisit(memberID)
				require.True(t, ended)
				_, err := a.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
				require.NoError(t, err)
				return a
			},
		},
		{
			name: "across a gate",
			arrive: func(t *testing.T, a, b *Session, memberID uuid.UUID) *Session {
				cross(t, a, b, memberID)
				return b
			},
		},
		{
			name: "back across a gate",
			arrive: func(t *testing.T, a, b *Session, memberID uuid.UUID) *Session {
				cross(t, a, b, memberID)
				cross(t, b, a, memberID)
				return a
			},
		},
		{
			name: "risen at the way in",
			arrive: func(t *testing.T, a, _ *Session, memberID uuid.UUID) *Session {
				fallInField(t, a, memberID)
				tickFor(a, FieldPlayerRespawnDelay)
				require.False(t, a.Resolved(memberID), "risen at the way in")
				return a
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a, b := linkedFields(t)
			senders := map[*Session]*stateSender{a: sending(a), b: sending(b)}
			memberID := visitor(t, a, fieldWren)

			in := tt.arrive(t, a, b, memberID)

			for i := 0; i < 2; i++ {
				assertNoWallsKey(t, broadcastTo(t, in, senders[in], memberID))
			}
		})
	}
}

// The hub is unchanged: every hub state carries the hub's walls. R30e.
func TestHubBroadcast_EveryStateCarriesTheWalls(t *testing.T) {
	hub := newHubWorld()
	sender := sending(hub)
	memberID := uuid.New()
	hub.AddPlayer(memberID, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, "")

	for i := 0; i < 3; i++ {
		state := broadcastTo(t, hub, sender, memberID)
		require.NotNil(t, state)
		assert.NotNil(t, state.Walls, "hub state %d carries its walls", i)
	}
}
