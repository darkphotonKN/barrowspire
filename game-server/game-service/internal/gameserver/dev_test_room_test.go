package gameserver

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	itemspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-BDRTJ §Requirements 1, 3-4, 8-10; §Acceptance Criteria. I-BDRTJ-1.

const (
	devRoomField = "dev_test_room"
	devGateX     = 120.0
	devGateY     = 900.0
)

// countingItems counts the gear checkouts an entry makes.
type countingItems struct {
	MockItemsClient
	checkouts atomic.Int32
}

func (c *countingItems) CheckOutRunGear(ctx context.Context, req *itemspb.CheckOutRunGearRequest) (*itemspb.CheckOutRunGearResponse, error) {
	c.checkouts.Add(1)
	return c.MockItemsClient.CheckOutRunGear(ctx, req)
}

// enterDevRoom seats a level 3 member at the room's hub gate on conn and walks
// them in, checking the switch was announced.
func enterDevRoom(t *testing.T, rig *fieldRig, conn *websocket.Conn) (*types.Player, *startSoloInbox, *game.Session) {
	t.Helper()

	room, ok := rig.server.FieldSession(game.FieldDevTestRoom)
	require.True(t, ok, "the room is built when on")

	wren, _, inbox := rig.inHubAt(t, "Wren", conn, devGateX, devGateY)
	require.Eventually(t, func() bool {
		return rig.hub.AtGate(wren.ID, components.GateDestinationDevTestRoom)
	}, startSoloSettle, 10*time.Millisecond, "the hub never measured them at the gate")

	sendEnterField(rig.server, conn, devRoomField)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
	require.True(t, answered, "enter_field was never answered")
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	require.Equal(t, devRoomField, reply.Payload["field"])

	return wren, inbox, room
}

// Off, there is no room and no gate, and enter_field answers unknown_field. R3.
func TestDevTestRoom_Off_NoRoomNoGateUnknownField(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})

	_, built := rig.server.FieldSession(game.FieldDevTestRoom)
	assert.False(t, built)
	_, _, hasGate := rig.hub.GateArrival(components.GateDestinationDevTestRoom)
	assert.False(t, hasGate)

	_, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, devGateX, devGateY)
	sendEnterField(rig.server, conn, devRoomField)
	assertRefused(t, inbox, constants.ActionEnterField, "unknown_field")
}

// On, walking in seats a level 20 naked body with no items-service call, and
// the record stays as it was. R4, R8, R9.
func TestDevTestRoom_On_SeatsALevelTwentyNakedBodyWithNoCheckout(t *testing.T) {
	items := &countingItems{}
	rig := newFieldRig(t, items, WithDevTestRoom(true))

	x, y, hasGate := rig.hub.GateArrival(components.GateDestinationDevTestRoom)
	require.True(t, hasGate)
	assert.Equal(t, 260.0, x)
	assert.Equal(t, 900.0, y)

	wren, _, room := enterDevRoom(t, rig, &websocket.Conn{})

	assert.Zero(t, items.checkouts.Load(), "no gear checkout")

	body := bodyIn(room, wren.ID)
	require.NotNil(t, body)
	sc, _ := body.GetComponent(ecs.ComponentTypeStats)
	assert.Equal(t, 20, sc.(*components.StatsComponent).Level)
	ec, _ := body.GetComponent(ecs.ComponentTypeEquipment)
	equipment := ec.(*components.EquipmentComponent)
	assert.Nil(t, equipment.WeaponSlot)
	assert.Nil(t, equipment.ChestSlot)
	lc, _ := body.GetComponent(ecs.ComponentTypeItemIDList)
	assert.Empty(t, lc.(*components.ItemIDListComponent).ItemIDs)

	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, 3, record.Character.Level, "only the body is level 20")
}

// No way out of the room settles: nothing reaches the settler and the record
// keeps its real level and experience. R10; AC "Every way out".
func TestDevTestRoom_EveryWayOut_SettlesNothing(t *testing.T) {
	type way func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox, room *game.Session)

	tests := []struct {
		name string
		out  way
	}{
		{"leave_field", func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox, room *game.Session) {
			rig.server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
				Action:  string(constants.ActionMove),
				Payload: map[string]interface{}{"player_id": wren.ID.String(), "vx": -1.0, "vy": 0.0},
			}}
			require.Eventually(t, func() bool {
				return room.AtGate(wren.ID, components.GateDestinationHub)
			}, spireGateWalk, 10*time.Millisecond, "never reached the road home")

			sendAction(rig.server, conn, constants.ActionLeaveField)
			reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
			require.True(t, answered)
			require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
			assert.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])
		}},
		{"disconnect", func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, _ *startSoloInbox, _ *game.Session) {
			rig.server.handleReadError(conn, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
			assert.True(t, rig.hub.HasPlayer(wren.ID), "home through the grace")
		}},
		{"leave_hub", func(t *testing.T, rig *fieldRig, _ *types.Player, conn *websocket.Conn, inbox *startSoloInbox, _ *game.Session) {
			sendAction(rig.server, conn, constants.ActionLeaveHub)
			reply, answered := inbox.await(string(constants.ActionWorldLeft), string(constants.ActionLeaveHub))
			require.True(t, answered)
			require.Equal(t, string(constants.ActionWorldLeft), reply.Action, "got error %q", startSoloErrorOf(reply))
		}},
		{"enter_hub", func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox, _ *game.Session) {
			sendEnterHub(rig.server, conn, map[string]interface{}{"characterId": wren.Character.ID.String()})
			reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterHub))
			require.True(t, answered)
			require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
			assert.True(t, rig.hub.HasPlayer(wren.ID))
		}},
		{"normal close", func(t *testing.T, rig *fieldRig, _ *types.Player, conn *websocket.Conn, _ *startSoloInbox, _ *game.Session) {
			rig.server.cleanUpClient(conn)
		}},
		{"entry aborted after seating", func(t *testing.T, rig *fieldRig, wren *types.Player, _ *websocket.Conn, _ *startSoloInbox, room *game.Session) {
			// the one call EnterField makes once its move is refused
			_, ended := rig.server.endVisit(context.Background(), room, wren.ID)
			assert.True(t, ended)
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newFieldRig(t, &MockItemsClient{}, WithDevTestRoom(true))
			serverSide, _ := wsPair(t)
			wren, inbox, room := enterDevRoom(t, rig, serverSide)
			before := recordOf(t, rig.server, wren.ID).Character

			tt.out(t, rig, wren, serverSide, inbox, room)

			assert.False(t, room.HasPlayer(wren.ID), "the body is gone")
			assert.Empty(t, rig.settle.settled(), "no visit is published")
			if record, onRecord := recordIfAny(rig.server, wren.ID); onRecord {
				assert.Equal(t, before.Level, record.Character.Level, "the record keeps its level")
				assert.Equal(t, before.Experience, record.Character.Experience, "and its experience")
			}
		})
	}
}

// recordIfAny is the member's record, unless a normal close forgot them.
func recordIfAny(s *Server, id uuid.UUID) (types.Player, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	record, onRecord := s.players[id]
	if !onRecord {
		return types.Player{}, false
	}
	return *record, true
}

// FS-JMQ16 §B R13, §C R16, §E R21–R22, D21, D22; Edge States "Dev test room
// off in production". I-JMQ16-4.

// On, the pod builds both cellars beside the room, and the room's gate index
// holds its door down to cellar 1; cellar 1 leads back up and on down, and
// cellar 2 back up. AC "Crossing" (dev cellar bullet).
func TestDevTestRoom_On_BuildsTheCellarsAndTheDoor(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{}, WithDevTestRoom(true))

	room, ok := rig.server.FieldSession(game.FieldDevTestRoom)
	require.True(t, ok)
	_, _, hasDoor := room.GateArrival(game.FieldGateTo(game.FieldDevCellar1))
	assert.True(t, hasDoor, "the room's door down is indexed")

	wantGates := map[game.FieldID][]game.FieldID{
		game.FieldDevCellar1: {game.FieldDevTestRoom, game.FieldDevCellar2},
		game.FieldDevCellar2: {game.FieldDevCellar1},
	}
	for id, leadsTo := range wantGates {
		cellar, built := rig.server.FieldSession(id)
		require.True(t, built, "%s is built", id)
		assert.Equal(t, id, cellar.FieldID())
		for _, to := range leadsTo {
			_, _, hasGate := cellar.GateArrival(game.FieldGateTo(to))
			assert.True(t, hasGate, "%s has a gate to %s", id, to)
		}
	}
}

// Off, no cellar is built, and leave_field { to: "dev_cellar_1" } from a
// field is refused unknown_gate. Edge States "Dev test room off in
// production".
func TestDevTestRoom_Off_NoCellarAndNoWayToOne(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})

	for _, id := range []game.FieldID{game.FieldDevCellar1, game.FieldDevCellar2} {
		_, built := rig.server.FieldSession(id)
		assert.False(t, built, "%s is not built", id)
	}

	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)
	_, _, hasGate := rig.meadows.GateArrival(game.FieldGateTo(game.FieldDevCellar1))
	assert.False(t, hasGate)

	sendLeaveFieldTo(rig.server, conn, string(game.FieldDevCellar1))

	assertRefused(t, inbox, constants.ActionLeaveField, "unknown_gate")
}

// hub → dev room → cellar 1 → cellar 2 → cellar 1 → dev room → hub, on foot
// through every gate, settles nothing and leaves the record's level and
// experience as they were. §C R16, D21; AC "Journey" (dev bullet).
func TestDevCellar_AJourneyDownAndBack_SettlesNothing(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{}, WithDevTestRoom(true))
	serverSide, _ := wsPair(t)
	wren, inbox, room := enterDevRoom(t, rig, serverSide)
	before := recordOf(t, rig.server, wren.ID).Character

	places := map[game.FieldID]game.FieldPlace{}
	for _, place := range append([]game.FieldPlace{game.DevTestRoom()}, game.DevCellars()...) {
		places[place.ID] = place
	}
	// each leg: the world walked in, where the body was set down in it, and
	// the world its gate leads to
	at := places[game.FieldDevTestRoom].Gates[0].Arrival
	in := game.FieldDevTestRoom
	for _, to := range []game.FieldID{game.FieldDevCellar1, game.FieldDevCellar2, game.FieldDevCellar1, game.FieldDevTestRoom} {
		world, ok := rig.server.FieldSession(in)
		require.True(t, ok)
		gate, ok := places[in].GateTo(game.FieldGateTo(to))
		require.True(t, ok, "%s has a gate to %s", in, to)

		walkOnto(t, rig, serverSide, wren, world, at, gate)
		crossTo(t, rig.server, serverSide, inbox, string(to))

		back, ok := places[to].GateTo(game.FieldGateTo(in))
		require.True(t, ok, "%s has a gate back to %s", to, in)
		at, in = back.Arrival, to
	}
	home, _ := places[game.FieldDevTestRoom].GateTo(components.GateDestinationHub)
	walkOnto(t, rig, serverSide, wren, room, at, home)
	sendAction(rig.server, serverSide, constants.ActionLeaveField)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	assert.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])

	assert.Empty(t, rig.settle.settled(), "no journey is published")
	after := recordOf(t, rig.server, wren.ID).Character
	assert.Equal(t, before.Level, after.Level, "the record keeps its level")
	assert.Equal(t, before.Experience, after.Experience, "and its experience")
}

// walkOnto walks the member, standing at from in world, straight at the gate
// until world's tick has them on it.
func walkOnto(t *testing.T, rig *fieldRig, conn *websocket.Conn, player *types.Player, world *game.Session, from game.FieldPoint, gate game.FieldGate) {
	t.Helper()

	rig.server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
		Action:  string(constants.ActionMove),
		Payload: map[string]interface{}{"player_id": player.ID.String(), "vx": gate.At.X - from.X, "vy": gate.At.Y - from.Y},
	}}
	require.Eventually(t, func() bool {
		return world.AtGate(player.ID, gate.Destination)
	}, spireGateWalk, 10*time.Millisecond, "never reached %s's gate to %s on foot", world.FieldID(), gate.Destination)
}
