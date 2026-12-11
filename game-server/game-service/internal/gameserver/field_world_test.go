package gameserver

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	itemspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §A R1–R8, §B R9–R21, §F R49; Acceptance Criteria 1–9, 21; Edge
// States "Empty field", "Queue unreadable", "Items-service down / slow",
// "Leave races", "Disconnect, reconnect within grace", "Hub full", "A stale
// enter_field". I-X2F2H-1.
//
// The tests drive the message hub as a client would: a message on the server
// channel, routed on the sender's record, answered on the sender's writer
// channel. A member is set down at the Meadows gate directly
// (Session.AddPlayerAt) rather than walked across the hub: the gate is
// measured by the hub's own tick either way.

// The world a field visit opens, as the wire names it.
const meadowsField = "gentle_meadows"

// settleSpy is the visit settlement seam, counting every visit handed to it.
type settleSpy struct {
	mu     sync.Mutex
	visits []game.FieldJourney
}

func (s *settleSpy) PublishFieldVisit(_ context.Context, visit game.FieldJourney) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	s.visits = append(s.visits, visit)
	return nil
}

func (s *settleSpy) settled() []game.FieldJourney {
	s.mu.Lock()
	defer s.mu.Unlock()

	return append([]game.FieldJourney(nil), s.visits...)
}

// fieldRig is a server with its hub and its Meadows channel, the settlement
// seam spied on.
type fieldRig struct {
	server     *Server
	hub        *game.Session
	meadows    *game.Session
	queue      *startSoloQueue
	characters *fakeCharacters
	settle     *settleSpy
}

func newFieldRig(t *testing.T, items grpcitems.ItemsClient, opts ...Option) *fieldRig {
	t.Helper()

	queue := newStartSoloQueue()
	characters := newFakeCharacters()
	server := newTestServer(t, context.Background(), &MockAuthClient{}, queue, &MockEventEmitter{}, items, characters, testPodID, testPodAddr, noopAnnouncer{}, opts...)
	spy := &settleSpy{}
	server.visitSettler = spy

	hub, ok := server.HubSession()
	require.True(t, ok)
	meadows, ok := server.FieldSession(game.FieldGentleMeadows)
	require.True(t, ok, "the server builds the Meadows at startup")

	return &fieldRig{server: server, hub: hub, meadows: meadows, queue: queue, characters: characters, settle: spy}
}

// atMeadowsGate seats a fresh member in the hub standing at the Meadows gate,
// as a character character-service knows, and listens on their connection.
func (r *fieldRig) atMeadowsGate(t *testing.T, name string) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()

	return r.inHubAt(t, name, &websocket.Conn{}, 1960, 360)
}

// inHubAt seats a fresh member in the hub at (x, y) on conn, once the hub's
// tick has measured them there.
func (r *fieldRig) inHubAt(t *testing.T, name string, conn *websocket.Conn, x, y float64) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()

	return r.seatAt(t, &types.Player{ID: uuid.New(), Username: name}, conn, x, y)
}

// seatAt seats player in the hub at (x, y) on conn, as a character character-service knows, and
// listens on their connection: a member another pod already knew keeps their id here.
func (r *fieldRig) seatAt(t *testing.T, player *types.Player, conn *websocket.Conn, x, y float64) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()

	character := r.characters.give(player.ID, "warrior", player.Username, 3, 900)
	player.Character = character
	registerTestConn(r.server, conn, player)

	r.hub.AddPlayerAt(player.ID, character, "", x, y)
	r.server.setCurrentWorld(player, r.hub.ID)

	return player, conn, startSoloListen(t, r.server, conn)
}

// awaitAtMeadowsGate waits for the hub's tick to measure the member at the gate.
func (r *fieldRig) awaitAtMeadowsGate(t *testing.T, player *types.Player) {
	t.Helper()

	require.Eventually(t, func() bool {
		return r.hub.AtGate(player.ID, components.GateDestinationMeadows)
	}, startSoloSettle, 10*time.Millisecond, "the hub never measured them at the Meadows gate")
}

func sendEnterField(server *Server, conn *websocket.Conn, field string) {
	server.serverChan <- types.ClientPackage{
		Conn: conn,
		Message: types.Message{
			Action:  string(constants.ActionEnterField),
			Payload: map[string]interface{}{"field": field},
		},
	}
}

func sendAction(server *Server, conn *websocket.Conn, action constants.Action) {
	server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{Action: string(action)}}
}

// enterMeadows walks a member at the gate into the Meadows and checks the
// switch was announced.
func (r *fieldRig) enterMeadows(t *testing.T, player *types.Player, conn *websocket.Conn, inbox *startSoloInbox) {
	t.Helper()

	r.awaitAtMeadowsGate(t, player)
	sendEnterField(r.server, conn, meadowsField)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered, "enter_field was never answered")
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action,
		"enter_field at the gate is answered with world_entered; got %q with error %q", reply.Action, startSoloErrorOf(reply))
}

// walkToEntrance walks a member west from the field's arrival point until the
// field's tick has them at its entrance.
func (r *fieldRig) walkToEntrance(t *testing.T, player *types.Player, conn *websocket.Conn) {
	t.Helper()

	r.server.serverChan <- types.ClientPackage{
		Conn: conn,
		Message: types.Message{
			Action:  string(constants.ActionMove),
			Payload: map[string]interface{}{"player_id": player.ID.String(), "vx": -1.0, "vy": 0.0},
		},
	}
	require.Eventually(t, func() bool {
		return r.meadows.AtGate(player.ID, components.GateDestinationHub)
	}, spireGateWalk, 10*time.Millisecond, "never reached the road home on foot")
}

// assertRefused checks the one reply a refused field action gets: an error on
// its own action carrying the stable reason the client switches on.
func assertRefused(t *testing.T, inbox *startSoloInbox, action constants.Action, reason string) {
	t.Helper()

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(action))
	require.True(t, answered, "%s was never answered", action)
	require.Equal(t, string(action), reply.Action, "a refusal is answered on its own action, not with %q", reply.Action)
	require.NotNil(t, reply.Error, "the refusal carries an error")
	assert.Equal(t, reason, reply.Payload["reason"], "the stable reason")
	assert.NotEmpty(t, reply.Payload["message"], "and words")
}

// bodyIn is the member's body in world, or nil.
func bodyIn(world *game.Session, memberID uuid.UUID) *ecs.Entity {
	for _, entity := range world.EntityManager.GetAllEntities() {
		pc, ok := entity.GetComponent(ecs.ComponentTypePlayer)
		if ok && pc.(*components.PlayerComponent).MemberID == memberID {
			return entity
		}
	}
	return nil
}

// A pod boots one Meadows channel beside the hub, a field of its own kind.
// R1, R2, R4; AC 1.
func TestServer_BootsTheMeadowsBesideTheHub(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})

	assert.Equal(t, types.WorldTypeField, rig.meadows.WorldType())
	assert.Equal(t, game.FieldGentleMeadows, rig.meadows.FieldID())
	assert.NotEqual(t, rig.hub.ID, rig.meadows.ID)

	registered, ok := rig.server.GetGameSession(rig.meadows.ID)
	require.True(t, ok, "the channel is a registered world")
	assert.Same(t, rig.meadows, registered)
	assert.False(t, rig.meadows.Ended(), "it ticks with nobody in it")
}

// A pod whose field gates do not join up refuses to lay out any field: the
// error names the field and gate, and nothing is built. FS-JMQ16 §A R4, D19.
func TestLayOutPlaces_BrokenGateGraph_FailsBoot(t *testing.T) {
	stranded := game.DevTestRoom()
	stranded.Gates = append(stranded.Gates, game.FieldGate{
		At: game.FieldPoint{X: 860, Y: 300}, Range: constants.FieldEntranceRange,
		Destination: game.FieldGateTo("nowhere_yet"), Arrival: game.FieldPoint{X: 720, Y: 300},
	})

	// every live place (their gates join up) beside the stranded room, so the
	// only broken gate is the stranded one, however many places the pod grows
	fields, err := layOutPlaces(append(append(game.FieldPlaces(), stranded), game.DevCellars()...))

	require.ErrorIs(t, err, game.ErrGateNowhere)
	assert.ErrorContains(t, err, "field dev_test_room gate to nowhere_yet")
	assert.Nil(t, fields, "no field is laid out on a broken graph")
}

// enter_field at the Meadows gate switches the player into the channel on the
// same connection. R9, R11; AC 2.
func TestEnterField_AtTheMeadowsGate_SwitchesWorlds(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.awaitAtMeadowsGate(t, wren)

	sendEnterField(rig.server, conn, meadowsField)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, string(types.WorldTypeField), reply.Payload["world_type"])
	assert.Equal(t, meadowsField, reply.Payload["field"])
	assert.Equal(t, rig.meadows.ID.String(), reply.Payload["session_id"])
	meadowsWalls, _ := rig.meadows.FieldWalls()
	require.NotEmpty(t, meadowsWalls)
	assertCarriesWallsOf(t, rig.meadows, reply)

	assert.False(t, rig.hub.HasPlayer(wren.ID), "the hub body is gone")
	assert.True(t, rig.meadows.HasPlayer(wren.ID), "a body in the Meadows")
	assert.Equal(t, rig.meadows.ID, startSoloWorldOnRecord(t, rig.server, wren.ID), "the record names the field")
	assert.Empty(t, rig.settle.settled(), "entering settles nothing")
	assert.Zero(t, rig.queue.joinCalls(), "the queue is never asked")
}

// Hub and run world_entered messages are unchanged: no field id and no walls.
// A field's names the field and carries every wall of it. R2; FS-JMQ16 §G
// R30d, R30f.
func TestWorldEnteredMessage_FieldIDAndWallsOnlyForAField(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})

	hub := worldEnteredMessage(rig.hub).Payload
	assert.NotContains(t, hub, "field")
	assert.NotContains(t, hub, "walls")

	field := worldEnteredMessage(rig.meadows).Payload
	assert.Equal(t, meadowsField, field["field"])
	assertCarriesWallsOf(t, rig.meadows, types.Message{Payload: field})
}

// assertCarriesWallsOf checks a field's world_entered carries every wall of
// world, whole. FS-JMQ16 §G R30d.
func assertCarriesWallsOf(t *testing.T, world *game.Session, reply types.Message) {
	t.Helper()

	want, ok := world.FieldWalls()
	require.True(t, ok, "a field")
	walls, ok := reply.Payload["walls"].([]*types.WallState)
	require.True(t, ok, "world_entered carries walls, got %T", reply.Payload["walls"])
	assert.ElementsMatch(t, want, walls)
}

// Entry is refused, in order, with a stable reason, and no body is created.
// R10; AC 3; Edge States "A stale enter_field", "Items-service down".
func TestEnterField_Refusals(t *testing.T) {
	tests := []struct {
		name   string
		items  grpcitems.ItemsClient
		setup  func(t *testing.T, rig *fieldRig, player *types.Player, conn *websocket.Conn, inbox *startSoloInbox)
		field  string
		reason string
	}{
		{
			name: "already in the field",
			setup: func(t *testing.T, rig *fieldRig, player *types.Player, conn *websocket.Conn, inbox *startSoloInbox) {
				rig.enterMeadows(t, player, conn, inbox)
			},
			field: meadowsField, reason: "not_in_hub",
		},
		{
			name: "in no world",
			setup: func(t *testing.T, rig *fieldRig, player *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				rig.hub.RemovePlayer(player.ID.String())
				rig.server.setCurrentWorld(player, uuid.Nil)
			},
			field: meadowsField, reason: "not_in_hub",
		},
		{
			name: "no character in play",
			setup: func(t *testing.T, rig *fieldRig, player *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				rig.server.mu.Lock()
				player.Character = types.CharacterInPlay{}
				rig.server.mu.Unlock()
			},
			field: meadowsField, reason: "no_character",
		},
		{name: "unknown field", field: "nowhere", reason: "unknown_field"},
		{name: "a field this pod does not build", field: "sunken_fen", reason: "unknown_field"},
		// an old client's west gate (FS-T1V3G §F R36, Edge States "An old client on the new server")
		{name: "the retired Forest", field: "forlorn_forest", reason: "unknown_field"},
		{
			name: "queued for the Spire",
			setup: func(t *testing.T, rig *fieldRig, player *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				rig.queue.hold(player)
			},
			field: meadowsField, reason: "queued",
		},
		{name: "loadout unreadable", items: &failingLoadoutItems{}, field: meadowsField, reason: "loadout_unavailable"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			items := tt.items
			if items == nil {
				items = &MockItemsClient{}
			}
			rig := newFieldRig(t, items)
			wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
			rig.awaitAtMeadowsGate(t, wren)
			if tt.setup != nil {
				tt.setup(t, rig, wren, conn, inbox)
			}
			bodiesBefore := len(rig.meadows.GetPlayerIDs())

			sendEnterField(rig.server, conn, tt.field)

			assertRefused(t, inbox, constants.ActionEnterField, tt.reason)
			assert.Equal(t, bodiesBefore, len(rig.meadows.GetPlayerIDs()), "no body is created on a refusal")
			assert.Empty(t, rig.settle.settled(), "a refusal settles nothing")
		})
	}

	t.Run("away from the gate", func(t *testing.T) {
		rig := newFieldRig(t, &MockItemsClient{})
		wren, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, constants.HubSpawnX, constants.HubSpawnY)

		sendEnterField(rig.server, conn, meadowsField)

		assertRefused(t, inbox, constants.ActionEnterField, "not_at_gate")
		assert.False(t, rig.meadows.HasPlayer(wren.ID))
		assert.True(t, rig.hub.HasPlayer(wren.ID), "still standing in the hub")
	})

	t.Run("an unreadable queue is not a queue they are in", func(t *testing.T) {
		rig := newFieldRig(t, &MockItemsClient{})
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.queue.unreadable(errors.New("redis down"))

		rig.enterMeadows(t, wren, conn, inbox)

		assert.True(t, rig.meadows.HasPlayer(wren.ID))
	})
}

// stallingItems holds every loadout read and checkout until released (or its
// context ends), saying when one has started.
type stallingItems struct {
	MockItemsClient
	started chan struct{}
	release chan struct{}
}

func (s *stallingItems) stall(ctx context.Context) error {
	select {
	case s.started <- struct{}{}:
	default:
	}
	select {
	case <-s.release:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (s *stallingItems) GetLoadoutWithItems(ctx context.Context, _ *itemspb.GetLoadoutWithItemsRequest) (*itemspb.GetLoadoutWithItemsResponse, error) {
	if err := s.stall(ctx); err != nil {
		return nil, err
	}
	return &itemspb.GetLoadoutWithItemsResponse{}, nil
}

func (s *stallingItems) CheckOutRunGear(ctx context.Context, _ *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	if err := s.stall(ctx); err != nil {
		return nil, err
	}
	return &itemspb.CheckOutRunGearResponse{Loadout: &itemspb.GetLoadoutWithItemsResponse{}}, nil
}

// A slow items-service delays only the one entry: the loadout is read before
// the field's lock, so the field keeps seating and ticking for everyone else.
// R12; AC 4; Edge State "Items-service slow".
func TestEnterField_AStalledLoadoutReadDoesNotHoldTheField(t *testing.T) {
	items := &stallingItems{started: make(chan struct{}, 1), release: make(chan struct{})}
	rig := newFieldRig(t, items)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.awaitAtMeadowsGate(t, wren)

	sendEnterField(rig.server, conn, meadowsField)
	select {
	case <-items.started:
	case <-time.After(startSoloSettle):
		t.Fatal("the loadout read never started")
	}

	within(t, 200*time.Millisecond, "the field's lock while a loadout read stalls", func() {
		_, err := rig.meadows.SeatVisitor(uuid.New(), types.CharacterInPlay{ID: uuid.New(), Class: "mage", Name: "Kaelen"}, uuid.New(), &itemspb.CheckOutRunGearResponse{Loadout: &itemspb.GetLoadoutWithItemsResponse{}})
		require.NoError(t, err)
		_ = rig.meadows.GetPlayerIDs()
	})
	within(t, 200*time.Millisecond, "the message hub while a loadout read stalls", func() {
		sendEnterField(rig.server, &websocket.Conn{}, meadowsField)
	})

	close(items.release)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered)
	assert.Equal(t, string(constants.ActionWorldEntered), reply.Action)
}

// armedStallingItems answers loadout reads at once until armed, then stalls
// them as stallingItems does, so the hub's own seating read is not the one held.
type armedStallingItems struct {
	stallingItems
	armed atomic.Bool
}

func (s *armedStallingItems) GetLoadoutWithItems(ctx context.Context, req *itemspb.GetLoadoutWithItemsRequest) (*itemspb.GetLoadoutWithItemsResponse, error) {
	if !s.armed.Load() {
		return &itemspb.GetLoadoutWithItemsResponse{}, nil
	}
	return s.stallingItems.GetLoadoutWithItems(ctx, req)
}

func (s *armedStallingItems) CheckOutRunGear(ctx context.Context, req *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	if !s.armed.Load() {
		return &itemspb.CheckOutRunGearResponse{Loadout: &itemspb.GetLoadoutWithItemsResponse{}}, nil
	}
	return s.stallingItems.CheckOutRunGear(ctx, req)
}

// A connection that drops while its entry is still under way never lands in
// the field: the entry ends the visit it seated, and the record stays in the
// hub, so a reconnect is never announced the field. R17 (D7), R49.
func TestEnterField_ADropMidEntry_IsNeverResumedInTheField(t *testing.T) {
	items := &armedStallingItems{stallingItems: stallingItems{started: make(chan struct{}, 1), release: make(chan struct{})}}
	rig := newFieldRig(t, items)
	serverSide, _ := wsPair(t)
	wren, _, _ := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
	rig.awaitAtMeadowsGate(t, wren)

	items.armed.Store(true)
	sendEnterField(rig.server, serverSide, meadowsField)
	select {
	case <-items.started:
	case <-time.After(startSoloSettle):
		t.Fatal("the loadout read never started")
	}
	// the drop lands while the entry is off the loop, between its checks and
	// the record's move
	rig.server.handleReadError(serverSide, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
	close(items.release)

	require.Eventually(t, func() bool {
		return len(rig.settle.settled()) == 1 || recordOf(t, rig.server, wren.ID).CurrentGameSessionId == rig.meadows.ID
	}, startSoloSettle, 10*time.Millisecond, "the entry never finished")

	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, rig.hub.ID, record.CurrentGameSessionId, "the record never names the field")
	assert.Equal(t, constants.Reconnecting, *record.ConnectState, "still held through the grace")
	assert.False(t, rig.meadows.HasPlayer(wren.ID), "the seated body is ended")
	assert.True(t, rig.hub.HasPlayer(wren.ID), "a reconnect within the grace finds its hub body")
	assert.Len(t, rig.settle.settled(), 1, "the visit it seated settles once")
}

// loadoutItems answers every loadout read with one loadout, and every checkout
// with it and one bag.
type loadoutItems struct {
	MockItemsClient
	loadout *itemspb.GetLoadoutWithItemsResponse
	bag     []*itemspb.ItemInstance
}

func (l *loadoutItems) GetLoadoutWithItems(context.Context, *itemspb.GetLoadoutWithItemsRequest) (*itemspb.GetLoadoutWithItemsResponse, error) {
	return l.loadout, nil
}

func (l *loadoutItems) CheckOutRunGear(context.Context, *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	return &itemspb.CheckOutRunGearResponse{Loadout: l.loadout, Bag: l.bag}, nil
}

// The field body wears the equipped loadout, an item above the character's
// level carried, as a run's does, and carries its checked-out bag after it.
// R11 (D5); AC 5; FS-18Z5F §C R13, R17.
func TestEnterField_TheBodyWearsTheLoadout(t *testing.T) {
	rig := newFieldRig(t, &loadoutItems{loadout: &itemspb.GetLoadoutWithItemsResponse{
		Weapon: &itemspb.ItemInstance{Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "weapon", Name: "Seax", RequiredLevel: 3},
		Head:   &itemspb.ItemInstance{Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "armor", ArmorSlot: "head", Name: "Barrow Helm", RequiredLevel: 5},
	}, bag: []*itemspb.ItemInstance{
		{Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "consumable", Name: "Rope"},
	}})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")

	rig.enterMeadows(t, wren, conn, inbox)

	body := bodyIn(rig.meadows, wren.ID)
	require.NotNil(t, body)
	ec, _ := body.GetComponent(ecs.ComponentTypeEquipment)
	equipment := ec.(*components.EquipmentComponent)
	assert.NotNil(t, equipment.WeaponSlot, "the level-3 sword is worn")
	assert.Nil(t, equipment.HeadSlot, "the level-5 helm is not worn")
	lc, _ := body.GetComponent(ecs.ComponentTypeItemIDList)
	assert.Len(t, lc.(*components.ItemIDListComponent).ItemIDs, 2, "the helm is carried, then the bag")
}

// leave_field at the entrance settles the visit and seats the player at the
// Meadows gate's arrival point; the field survives its last player. R14, R15;
// AC 1, 6, 10.
func TestLeaveField_AtTheEntrance_ComesHome(t *testing.T) {
	rig := newFieldRig(t, &loadoutItems{loadout: &itemspb.GetLoadoutWithItemsResponse{
		Weapon: &itemspb.ItemInstance{Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "weapon", Name: "Seax"},
	}})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)
	body := bodyIn(rig.meadows, wren.ID)
	require.NotNil(t, body)
	ec, _ := body.GetComponent(ecs.ComponentTypeEquipment)
	sword := *ec.(*components.EquipmentComponent).WeaponSlot
	rig.walkToEntrance(t, wren, conn)

	sendAction(rig.server, conn, constants.ActionLeaveField)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])

	assert.False(t, rig.meadows.HasPlayer(wren.ID), "the field body is gone")
	_, swordLeft := rig.meadows.EntityManager.GetEntity(sword)
	assert.False(t, swordLeft, "and the items it held")
	require.True(t, rig.hub.HasPlayer(wren.ID))
	x, y := positionOf(t, rig.hub.EntityManager.GetAllEntities(), wren.ID)
	assert.Equal(t, 1820.0, x, "set down at the Meadows gate's arrival point")
	assert.Equal(t, 360.0, y)
	assert.Equal(t, rig.hub.ID, startSoloWorldOnRecord(t, rig.server, wren.ID))

	settled := rig.settle.settled()
	require.Len(t, settled, 1, "the visit settles once")
	assert.Equal(t, wren.ID, settled[0].MemberID)
	assert.Equal(t, game.FieldGentleMeadows, settled[0].Field)

	_, registered := rig.server.GetGameSession(rig.meadows.ID)
	assert.True(t, registered, "the field outlives its last player")
	assert.False(t, rig.meadows.Ended())
}

// Away from the entrance, or fallen, leave_field is refused and the body stays;
// from the hub it is not_in_field. R14; AC 6.
func TestLeaveField_Refusals(t *testing.T) {
	t.Run("away from the entrance", func(t *testing.T) {
		rig := newFieldRig(t, &MockItemsClient{})
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.enterMeadows(t, wren, conn, inbox)

		sendAction(rig.server, conn, constants.ActionLeaveField)

		assertRefused(t, inbox, constants.ActionLeaveField, "not_at_gate")
		assert.True(t, rig.meadows.HasPlayer(wren.ID))
		assert.Empty(t, rig.settle.settled())
	})

	t.Run("fallen at the entrance", func(t *testing.T) {
		rig := newFieldRig(t, &MockItemsClient{})
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.enterMeadows(t, wren, conn, inbox)
		rig.walkToEntrance(t, wren, conn)
		forfeitKill(t, rig.meadows, wren.ID)

		sendAction(rig.server, conn, constants.ActionLeaveField)

		assertRefused(t, inbox, constants.ActionLeaveField, "fallen")
		assert.True(t, rig.meadows.HasPlayer(wren.ID))
	})

	t.Run("not in a field", func(t *testing.T) {
		rig := newFieldRig(t, &MockItemsClient{})
		_, conn, inbox := rig.atMeadowsGate(t, "Wren")

		sendAction(rig.server, conn, constants.ActionLeaveField)

		assertRefused(t, inbox, constants.ActionLeaveField, "not_in_field")
	})
}

// A dropped connection in a field settles at once and moves the record to the
// hub, with a body at the Meadows gate held through the grace; a reconnect is
// announced the hub. R17 (D7); AC 7.
func TestDisconnectInAField_ComesHomeHeldThroughTheGrace(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	serverSide, _ := wsPair(t)
	wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
	rig.enterMeadows(t, wren, serverSide, inbox)

	rig.server.handleReadError(serverSide, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})

	require.Len(t, rig.settle.settled(), 1, "the visit settles at once")
	assert.False(t, rig.meadows.HasPlayer(wren.ID))
	assert.True(t, rig.hub.HasPlayer(wren.ID), "a hub body, held through the grace")
	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, rig.hub.ID, record.CurrentGameSessionId)
	assert.Equal(t, constants.Reconnecting, *record.ConnectState)

	announced := make(chan interface{}, 1)
	rig.server.announceCurrentWorld(announced, &record)
	msg := (<-announced).(types.Message)
	assert.Equal(t, string(constants.ActionWorldEntered), msg.Action)
	assert.Equal(t, string(types.WorldTypeHub), msg.Payload["world_type"], "a reconnect is announced the hub")

	assert.False(t, rig.meadows.Ended(), "the field survives a disconnect")
}

// Leaving on purpose from a field: the visit settles, the record goes, the
// field stays. R5, R49.
func TestNormalCloseInAField_SettlesAndTheFieldStays(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	serverSide, _ := wsPair(t)
	wren, conn, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
	rig.enterMeadows(t, wren, conn, inbox)

	rig.server.cleanUpClient(conn)

	assert.Len(t, rig.settle.settled(), 1)
	assert.False(t, rig.meadows.HasPlayer(wren.ID))
	assert.False(t, rig.hub.HasPlayer(wren.ID), "nobody is home for a member who left")
	_, registered := rig.server.GetGameSession(rig.meadows.ID)
	assert.True(t, registered, "the field is never shut down")
	assert.False(t, rig.meadows.Ended())
}

// leave_hub from a field settles and leaves for the roster. R18; AC 8.
func TestLeaveHub_FromAField_SettlesAndLeavesForTheRoster(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)

	sendAction(rig.server, conn, constants.ActionLeaveHub)

	reply, answered := inbox.await(string(constants.ActionWorldLeft), string(constants.ActionLeaveHub))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldLeft), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Len(t, rig.settle.settled(), 1)
	assert.False(t, rig.meadows.HasPlayer(wren.ID))
	assert.False(t, rig.hub.HasPlayer(wren.ID))
	assert.Equal(t, uuid.Nil, startSoloWorldOnRecord(t, rig.server, wren.ID))
}

// enter_hub from a field settles and seats the player in the hub as the
// requested character; a field is never resumed. R19; AC 8.
func TestEnterHub_FromAField_SettlesAndSeatsTheHub(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)
	other := rig.characters.give(wren.ID, "mage", "Wren the Second", 1, 0)

	sendEnterHub(rig.server, conn, map[string]interface{}{"characterId": other.ID.String()})

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterHub))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])
	assert.Len(t, rig.settle.settled(), 1)
	assert.False(t, rig.meadows.HasPlayer(wren.ID))
	assert.True(t, rig.hub.HasPlayer(wren.ID))
	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, rig.hub.ID, record.CurrentGameSessionId)
	assert.Equal(t, other.ID, record.Character.ID, "as the requested character")
}

// find_game and start_solo from a field start nothing: the player is answered
// with the field they are in. R20; AC 8.
func TestFindGameAndStartSolo_FromAField_StartNothing(t *testing.T) {
	for _, action := range []constants.Action{constants.ActionFindGame, constants.ActionStartSolo} {
		t.Run(string(action), func(t *testing.T) {
			rig := newFieldRig(t, &MockItemsClient{})
			wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
			rig.enterMeadows(t, wren, conn, inbox)
			worlds := startSoloSessionCount(rig.server)

			sendAction(rig.server, conn, action)

			reply, answered := inbox.await(string(constants.ActionWorldEntered), string(action))
			require.True(t, answered)
			require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
			assert.Equal(t, string(types.WorldTypeField), reply.Payload["world_type"], "answered with the field")
			assert.Equal(t, meadowsField, reply.Payload["field"])
			assert.Equal(t, worlds, startSoloSessionCount(rig.server), "no run is built")
			assert.Zero(t, rig.queue.joinCalls(), "nobody is queued")
			assert.True(t, rig.meadows.HasPlayer(wren.ID))
		})
	}
}

// A leave racing a disconnect settles exactly once, and the member ends with
// one hub body. R49; AC 9 (run under -race).
func TestLeaveField_RacingADisconnect_SettlesOnce(t *testing.T) {
	for range 5 {
		rig := newFieldRig(t, &MockItemsClient{})
		serverSide, _ := wsPair(t)
		wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
		rig.enterMeadows(t, wren, serverSide, inbox)
		rig.walkToEntrance(t, wren, serverSide)

		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			sendAction(rig.server, serverSide, constants.ActionLeaveField)
		}()
		go func() {
			defer wg.Done()
			rig.server.handleReadError(serverSide, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
		}()
		wg.Wait()

		require.Eventually(t, func() bool {
			return rig.hub.HasPlayer(wren.ID) && !rig.meadows.HasPlayer(wren.ID)
		}, startSoloSettle, 10*time.Millisecond, "the member is never home")
		// the message hub may still be finishing the leave
		time.Sleep(50 * time.Millisecond)

		assert.Len(t, rig.settle.settled(), 1, "settled exactly once")
		assert.Equal(t, 1, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "one hub body")
		assert.Equal(t, rig.hub.ID, recordOf(t, rig.server, wren.ID).CurrentGameSessionId)
	}
}

// FS-JMQ16 §B R6–R11; §C R14, R17; D5, D8, D18, D20; Acceptance Criteria
// "Crossing"; Edge States "Gate destination unknown at runtime". I-JMQ16-2.

// Two linked test fields, as the wire names them.
const (
	testFieldA = "test_field_a"
	testFieldB = "test_field_b"
)

/**
* linkedTestPlaces are two fields joined by a road each way: A hangs off the
* hub's Meadows gate and leads on to B; B leads only back to A and has no road
* home. They are laid out so no test walks far: entering A from the hub sets a
* body down on A's gate to B, crossing back from B sets it down on A's road
* home, and arriving in B sets it down 5 px outside B's gate back.
**/
func linkedTestPlaces() []game.FieldPlace {
	empty := game.DevTestRoom().Layout
	return []game.FieldPlace{
		{
			ID: testFieldA, Width: 1000, Height: 600, Layout: empty, HubGate: components.GateDestinationMeadows,
			Gates: []game.FieldGate{
				{At: game.FieldPoint{X: 300, Y: 200}, Range: constants.GateRange, Destination: components.GateDestinationHub, Arrival: game.FieldPoint{X: 300, Y: 300}},
				{At: game.FieldPoint{X: 360, Y: 300}, Range: constants.GateRange, Destination: game.FieldGateTo(testFieldB), Arrival: game.FieldPoint{X: 240, Y: 220}},
			},
		},
		{
			ID: testFieldB, Width: 1000, Height: 600, Layout: empty,
			Gates: []game.FieldGate{
				{At: game.FieldPoint{X: 500, Y: 300}, Range: constants.GateRange, Destination: game.FieldGateTo(testFieldA), Arrival: game.FieldPoint{X: 500, Y: 385}},
			},
		},
	}
}

// crossingItems is a loadout reader that counts every loadout read and
// checkout, and keeps the id each checkout was made under.
type crossingItems struct {
	loadoutItems
	mu        sync.Mutex
	calls     int
	checkouts []string
	// run once, by the next loadout read, while the world reading it seats a body
	duringNextLoadout func()
}

func (c *crossingItems) GetLoadoutWithItems(ctx context.Context, req *itemspb.GetLoadoutWithItemsRequest) (*itemspb.GetLoadoutWithItemsResponse, error) {
	c.mu.Lock()
	c.calls++
	during := c.duringNextLoadout
	c.duringNextLoadout = nil
	c.mu.Unlock()
	if during != nil {
		during()
	}
	return c.loadoutItems.GetLoadoutWithItems(ctx, req)
}

// duringLoadout runs fn inside the next loadout read: a world seating a body
// reads it under its own lock, so fn lands part way through whatever is
// seating them.
func (c *crossingItems) duringLoadout(fn func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.duringNextLoadout = fn
}

func (c *crossingItems) CheckOutRunGear(ctx context.Context, req *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	c.mu.Lock()
	c.calls++
	c.checkouts = append(c.checkouts, req.GetRunId())
	c.mu.Unlock()
	return c.loadoutItems.CheckOutRunGear(ctx, req)
}

func (c *crossingItems) count() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.calls
}

// lastCheckout is the id the latest checkout was made under: the journey id.
func (c *crossingItems) lastCheckout(t *testing.T) string {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	require.NotEmpty(t, c.checkouts, "no gear was checked out")
	return c.checkouts[len(c.checkouts)-1]
}

// linkedRig is a field rig that also builds the two linked test fields.
type linkedRig struct {
	*fieldRig
	a, b  *game.Session
	items *crossingItems
}

func newLinkedRig(t *testing.T, opts ...Option) *linkedRig {
	t.Helper()

	items := &crossingItems{loadoutItems: *meadowsLoadout()}
	rig := newFieldRig(t, items, opts...)
	fields, err := layOutPlaces(linkedTestPlaces())
	require.NoError(t, err)
	rig.server.createFieldSessions(fields)

	a, ok := rig.server.FieldSession(testFieldA)
	require.True(t, ok)
	b, ok := rig.server.FieldSession(testFieldB)
	require.True(t, ok)
	return &linkedRig{fieldRig: rig, a: a, b: b, items: items}
}

// enterA walks a member at the hub's Meadows gate into A, and waits for A's tick
// to measure them on its gate to B.
func (r *linkedRig) enterA(t *testing.T, player *types.Player, conn *websocket.Conn, inbox *startSoloInbox) types.Message {
	t.Helper()

	r.awaitAtMeadowsGate(t, player)
	sendEnterField(r.server, conn, testFieldA)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered, "enter_field was never answered")
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	awaitAtGate(t, r.a, player.ID, game.FieldGateTo(testFieldB))
	return reply
}

// awaitAtGate waits for world's tick to measure the member at its gate to
// destination.
func awaitAtGate(t *testing.T, world *game.Session, memberID uuid.UUID, destination components.GateDestination) {
	t.Helper()

	require.Eventually(t, func() bool {
		return world.AtGate(memberID, destination)
	}, startSoloSettle, 10*time.Millisecond, "never measured at the gate to %s", destination)
}

func sendLeaveFieldTo(server *Server, conn *websocket.Conn, to string) {
	server.serverChan <- types.ClientPackage{
		Conn: conn,
		Message: types.Message{
			Action:  string(constants.ActionLeaveField),
			Payload: map[string]interface{}{"to": to},
		},
	}
}

// crossTo sends leave_field { to } and checks the crossing was announced as
// that field.
func crossTo(t *testing.T, server *Server, conn *websocket.Conn, inbox *startSoloInbox, to string) types.Message {
	t.Helper()

	sendLeaveFieldTo(server, conn, to)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered, "leave_field was never answered")
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	require.Equal(t, string(types.WorldTypeField), reply.Payload["world_type"])
	require.Equal(t, to, reply.Payload["field"])
	return reply
}

// stepUpToGateBack walks a member just set down in B the 5 px onto its gate
// back to A.
func (r *linkedRig) stepUpToGateBack(t *testing.T, player *types.Player, conn *websocket.Conn) {
	t.Helper()

	r.server.serverChan <- types.ClientPackage{
		Conn: conn,
		Message: types.Message{
			Action:  string(constants.ActionMove),
			Payload: map[string]interface{}{"player_id": player.ID.String(), "vx": 0.0, "vy": -1.0},
		},
	}
	awaitAtGate(t, r.b, player.ID, game.FieldGateTo(testFieldA))
}

// leave_field { to: B } at A's gate to B moves the very body into B at B's gate
// back's arrival point, with its items, makes no items-service call and settles
// nothing. R6, R8, R9; D18.
func TestLeaveField_ToANeighbour_CarriesTheBody(t *testing.T) {
	rig := newLinkedRig(t)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterA(t, wren, conn, inbox)
	body := bodyIn(rig.a, wren.ID)
	require.NotNil(t, body)
	ec, _ := body.GetComponent(ecs.ComponentTypeEquipment)
	sword := *ec.(*components.EquipmentComponent).WeaponSlot
	callsBefore := rig.items.count()

	crossTo(t, rig.server, conn, inbox, testFieldB)

	assert.Nil(t, bodyIn(rig.a, wren.ID), "A no longer holds the body")
	_, swordInA := rig.a.EntityManager.GetEntity(sword)
	assert.False(t, swordInA, "nor the sword it wears")
	assert.Same(t, body, bodyIn(rig.b, wren.ID), "B holds the very body")
	_, swordInB := rig.b.EntityManager.GetEntity(sword)
	assert.True(t, swordInB)
	x, y := positionOf(t, rig.b.EntityManager.GetAllEntities(), wren.ID)
	assert.Equal(t, 500.0, x, "set down at B's gate back's arrival point")
	assert.Equal(t, 385.0, y)
	assert.Equal(t, rig.b.ID, startSoloWorldOnRecord(t, rig.server, wren.ID), "the record names B")

	assert.Equal(t, callsBefore, rig.items.count(), "a crossing makes no items-service call")
	assert.Empty(t, rig.settle.settled(), "a crossing settles nothing")
}

// Every arrival's world_entered carries its own world's walls, however far
// from the arrival point: entering A from the hub, crossing A → B, and back
// B → A. The world's states carry none. FS-JMQ16 §G R30d, R30e; Edge State
// "Two arrivals by one player in a row". I-JMQ16-7.
func TestLeaveField_EveryArrivalCarriesItsWorldsWalls(t *testing.T) {
	rig := newLinkedRig(t)
	// a wall in each, far from every gate: the fields sleep until entered
	for _, world := range []*game.Session{rig.a, rig.b} {
		wall := world.EntityManager.CreateEntity()
		wall.AddComponent(components.NewWallComponent(uuid.Nil, uuid.New(), 40, 20))
		wall.AddComponent(components.NewTransformComponent(10, 10))
	}
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")

	assertCarriesWallsOf(t, rig.a, rig.enterA(t, wren, conn, inbox))
	assertCarriesWallsOf(t, rig.b, crossTo(t, rig.server, conn, inbox, testFieldB))
	rig.stepUpToGateBack(t, wren, conn)
	assertCarriesWallsOf(t, rig.a, crossTo(t, rig.server, conn, inbox, testFieldA))

	require.Eventually(t, func() bool { return inbox.latestFrame(rig.a.ID) != nil }, startSoloSettle, time.Millisecond)
	assert.Nil(t, inbox.latestFrame(rig.a.ID).Walls, "a field's state carries no walls")
}

// leave_field with no to, or to the hub, is the road home, exactly as before.
// R6.
func TestLeaveField_ToTheHub_IsTheRoadHome(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)
	rig.walkToEntrance(t, wren, conn)

	sendLeaveFieldTo(rig.server, conn, "hub")

	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])
	assert.Len(t, rig.settle.settled(), 1)
}

// A crossing is refused, in order, not_in_field, unknown_gate, not_at_gate and
// fallen, each with words, and a refused crossing leaves the body where it is.
// R7; Edge States "Gate destination unknown at runtime", "Crossing while
// fallen".
func TestLeaveField_ToANeighbour_Refusals(t *testing.T) {
	t.Run("not in a field", func(t *testing.T) {
		rig := newLinkedRig(t)
		_, conn, inbox := rig.atMeadowsGate(t, "Wren")

		sendLeaveFieldTo(rig.server, conn, testFieldB)

		assertRefused(t, inbox, constants.ActionLeaveField, "not_in_field")
	})

	for _, to := range []string{"nowhere_yet", meadowsField} {
		t.Run("no gate to "+to+", even away from every gate", func(t *testing.T) {
			rig := newLinkedRig(t)
			wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
			rig.enterA(t, wren, conn, inbox)
			crossTo(t, rig.server, conn, inbox, testFieldB)

			sendLeaveFieldTo(rig.server, conn, to)

			assertRefused(t, inbox, constants.ActionLeaveField, "unknown_gate")
			assert.True(t, rig.b.HasPlayer(wren.ID))
		})
	}

	t.Run("away from the gate", func(t *testing.T) {
		rig := newLinkedRig(t)
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.enterA(t, wren, conn, inbox)
		crossTo(t, rig.server, conn, inbox, testFieldB)

		sendLeaveFieldTo(rig.server, conn, testFieldA)

		assertRefused(t, inbox, constants.ActionLeaveField, "not_at_gate")
		assert.True(t, rig.b.HasPlayer(wren.ID))
	})

	t.Run("fallen at the gate", func(t *testing.T) {
		rig := newLinkedRig(t)
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.enterA(t, wren, conn, inbox)
		forfeitKill(t, rig.a, wren.ID)

		sendLeaveFieldTo(rig.server, conn, testFieldB)

		assertRefused(t, inbox, constants.ActionLeaveField, "fallen")
		assert.True(t, rig.a.HasPlayer(wren.ID))
		assert.Empty(t, rig.settle.settled())
	})
}
