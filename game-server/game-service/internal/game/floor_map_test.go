package game

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// sentFrom is one thing a recipient was sent: a message by its action, or a
// state by its floor.
type sentFrom struct {
	action string
	floor  int
}

// orderedSender keeps, per recipient, everything the session sent them in the
// order it was handed over.
type orderedSender struct {
	mu   sync.Mutex
	sent map[uuid.UUID][]sentFrom
	msgs map[uuid.UUID][]types.Message
}

func (o *orderedSender) record(playerID uuid.UUID, f sentFrom) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.sent == nil {
		o.sent = map[uuid.UUID][]sentFrom{}
	}
	o.sent[playerID] = append(o.sent[playerID], f)
}

func (o *orderedSender) SendMessageToPlayer(playerID uuid.UUID, message types.Message) error {
	floor, _ := message.Payload["floor"].(int)
	o.record(playerID, sentFrom{action: message.Action, floor: floor})
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.msgs == nil {
		o.msgs = map[uuid.UUID][]types.Message{}
	}
	o.msgs[playerID] = append(o.msgs[playerID], message)
	return nil
}

func (o *orderedSender) BroadcastToPlayerList(_ []uuid.UUID, _ types.Message) error { return nil }

func (o *orderedSender) SendStateToPlayer(playerID uuid.UUID, state *types.ClientGameState) error {
	o.record(playerID, sentFrom{action: "state", floor: state.Floor})
	return nil
}

func (o *orderedSender) BroadcastStateToPlayerList(_ []uuid.UUID, _ *types.ClientGameState) error {
	return nil
}

func (o *orderedSender) to(playerID uuid.UUID) []sentFrom {
	o.mu.Lock()
	defer o.mu.Unlock()
	return append([]sentFrom(nil), o.sent[playerID]...)
}

// wireOf is a message as its client reads it.
func wireOf(t *testing.T, message types.Message) map[string]any {
	t.Helper()
	raw, err := json.Marshal(message)
	require.NoError(t, err)
	var wire map[string]any
	require.NoError(t, json.Unmarshal(raw, &wire))
	return wire
}

// A floor change hands every recipient the new floor's map before the new
// floor's first state: the map goes from the loop, the states after it.
// FS-KE075 §F Requirement 32, ADR-0060 Decision 1.
func TestFloorChange_FloorMapBeforeTheNewFloorsFirstState(t *testing.T) {
	c := newClimb(t)
	sender := &orderedSender{}
	c.s.sender = sender
	c.s.stateSerializer = serializer.NewStateSerializer(c.s.EntityManager, nil)
	for _, playerID := range c.delvers {
		c.standAtStairs(t, playerID)
	}
	require.NoError(t, c.interactWithStairs(t, c.delvers[0]))

	c.s.applyRequestedFloorChange()
	require.NoError(t, c.s.broadcastFullState(c.s.EntityManager.GetAllEntities()))

	for _, playerID := range c.delvers {
		require.Eventually(t, func() bool { return len(sender.to(playerID)) == 2 }, time.Second, time.Millisecond)
		assert.Equal(t, []sentFrom{
			{action: string(constants.ActionFloorMap), floor: 2},
			{action: "state", floor: 2},
		}, sender.to(playerID))
	}
}

// A climb that is dropped (its stairs gone) sends no map: nothing changed.
func TestFloorChange_DroppedClimbSendsNoMap(t *testing.T) {
	c := newClimb(t)
	sender := &orderedSender{}
	c.s.sender = sender
	c.s.requestFloorChange(uuid.New())

	c.s.applyRequestedFloorChange()

	for _, playerID := range c.delvers {
		assert.Empty(t, sender.to(playerID))
	}
}

// A run floor's map is its size and its walls in today's shape, the house id
// included; walls exactly what a snapshot used to carry. A floor with no cell
// grid sends neither cell_size nor regions. A floor of buildings is what a
// failed generation leaves. FS-KE075 §F Requirements 31, 35.
func TestFloorMapMessage_FloorsOfBuildingsCarrySizeAndWalls(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	failGeneration(s)

	for depth := 2; depth <= testSpireHeight; depth++ {
		require.NoError(t, s.stepFloor(components.StairsUp))
		message, ok := s.FloorMapMessage()
		require.True(t, ok, "floor %d has a map", depth)
		assert.Equal(t, string(constants.ActionFloorMap), message.Action)

		wire := wireOf(t, message)
		payload := wire["payload"].(map[string]any)
		keys := make([]string, 0, len(payload))
		for k := range payload {
			keys = append(keys, k)
		}
		assert.ElementsMatch(t, []string{"session_id", "floor", "floor_change", "width", "height", "walls"}, keys,
			"no cell_size and no regions on a floor of buildings")
		assert.Equal(t, s.ID.String(), payload["session_id"])
		assert.Equal(t, float64(depth), payload["floor"])
		assert.Equal(t, constants.MapWidth, payload["width"])
		assert.Equal(t, constants.MapHeight, payload["height"])

		// what a snapshot of the same floor carried, read the way the hub's still is
		snapshot, err := serializer.NewStateSerializer(s.EntityManager, nil).SerializeBackendState(
			context.Background(), s.ID, types.WorldTypeHub, s.EntityManager.GetAllEntities())
		require.NoError(t, err)
		require.NotEmpty(t, snapshot.Walls)
		assert.ElementsMatch(t, snapshot.Walls, message.Payload["walls"], "floor %d", depth)
		for _, wall := range snapshot.Walls {
			assert.NotEqual(t, uuid.Nil, wall.HouseID, "a building's wall keeps its house")
		}
	}
}

// The map is published whole and never written after: a reader on another
// goroutine holds the floor it was handed even as the next floor is built.
// FS-KE075 §G Requirement 38's rule, kept for the map: no alias of pooled state.
func TestFloorMapMessage_HandedOutMapOutlivesTheNextFloor(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	first, ok := s.FloorMapMessage()
	require.True(t, ok)
	walls := append([]shellWall(nil), first.Payload["walls"].([]shellWall)...)

	done := make(chan struct{})
	go func() {
		defer close(done)
		for range 50 {
			_ = wireOf(t, first)
		}
	}()
	require.NoError(t, s.stepFloor(components.StairsUp))
	<-done

	assert.Equal(t, 1, first.Payload["floor"])
	assert.Equal(t, walls, first.Payload["walls"])
	next, _ := s.FloorMapMessage()
	assert.Equal(t, 2, next.Payload["floor"])
}

// Every floor_map carries the run's floor-change count, a kept floor's
// restored map too, so the client tells it from an older map of the same
// floor. FS-2A6D8 §F R35.
func TestFloorMapMessage_CarriesTheFloorChange(t *testing.T) {
	// built in the server's order: the run-level entity stands before floor 1
	s, _ := seatedRun(t, 2)
	fixSpireHeight(t, s)
	floorChange := func() any {
		t.Helper()
		message, ok := s.FloorMapMessage()
		require.True(t, ok)
		return wireOf(t, message)["payload"].(map[string]any)["floor_change"]
	}
	assert.Equal(t, 1.0, floorChange(), "the first floor")

	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.Equal(t, 2.0, floorChange(), "a new floor")

	require.NoError(t, s.changeFloor(1))
	assert.Equal(t, 3.0, floorChange(), "a kept floor, restored")
}

// Worlds that are not runs have no floor map: the hub's walls ride its
// state, a field's its world_entered.
func TestFloorMapMessage_NoneOutsideARun(t *testing.T) {
	for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeField, Width: 800, Height: 800}} {
		s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, bounds)
		_, ok := s.FloorMapMessage()
		assert.False(t, ok, "%s", bounds.Type)
	}
}

// A field's walls are every wall of the world, whole, however far from
// anyone, in their wire shape; an empty field says none; the hub and a run
// have no field walls. FS-JMQ16 §G R30d, D27. I-JMQ16-7.
func TestFieldWalls_EveryWallOfAField(t *testing.T) {
	field := builtField(t)
	var want []*types.WallState
	for _, e := range field.EntityManager.GetAllEntities() {
		wc, isWall := e.GetComponent(ecs.ComponentTypeWall)
		if !isWall {
			continue
		}
		tc, _ := e.GetComponent(ecs.ComponentTypeTransform)
		wall, at := wc.(*components.WallComponent), tc.(*components.TransformComponent)
		want = append(want, &types.WallState{
			HouseID: wall.HouseID, EntityID: e.ID,
			Position: &types.Position{X: at.X, Y: at.Y}, Width: wall.Width, Height: wall.Height,
			Dressing: string(wall.Dressing),
		})
	}
	require.NotEmpty(t, want)

	walls, ok := field.FieldWalls()
	require.True(t, ok)
	assert.ElementsMatch(t, want, walls)

	empty := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, WorldBounds{Type: types.WorldTypeField, Width: 800, Height: 800})
	none, ok := empty.FieldWalls()
	require.True(t, ok)
	assert.NotNil(t, none, "an empty list, never null on the wire")
	assert.Empty(t, none)

	for _, bounds := range []WorldBounds{HubBounds(), {Type: types.WorldTypeRun, Width: 800, Height: 800}} {
		s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, bounds)
		_, ok := s.FieldWalls()
		assert.False(t, ok, "%s", bounds.Type)
	}
}

// A field keep-out with a dressing kind carries it on its wall as `dressing`;
// one without sends exactly the keys it always sent, no `dressing` at all.
// FS-X2F2H §Change: A sprawling Meadows R73. I-X2F2H-12.
func TestFieldWalls_DressingOnlyWhenTheKeepOutNamesOne(t *testing.T) {
	place := FieldPlace{ID: "a_meadow", Width: 1000, Height: 1000}
	layout := FieldLayout{Obstacles: []FieldObstacle{
		{X: 100, Y: 100, W: 360, H: 220, Dressing: components.WallDressingWater},
		{X: 600, Y: 600, W: 140, H: 140},
	}}
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, layout)

	walls, ok := field.FieldWalls()
	require.True(t, ok)
	raw, err := json.Marshal(walls)
	require.NoError(t, err)
	var wire []map[string]any
	require.NoError(t, json.Unmarshal(raw, &wire))
	require.Len(t, wire, 2)

	byX := map[float64]map[string]any{}
	for _, wall := range wire {
		byX[wall["position"].(map[string]any)["x"].(float64)] = wall
	}
	assert.Equal(t, "water", byX[100]["dressing"], "the pond names its dressing")
	assert.ElementsMatch(t, []string{"house_id", "entity_id", "position", "width", "height"}, keysOf(byX[600]),
		"a grove is sent as every wall always was")
}

// keysOf is a wire object's keys.
func keysOf(object map[string]any) []string {
	keys := make([]string, 0, len(object))
	for key := range object {
		keys = append(keys, key)
	}
	return keys
}
