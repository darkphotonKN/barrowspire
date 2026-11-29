package gameserver

import (
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JKGJF §A R1, R2, R5, R6; §B R8, R9; §C R17, R18. I-JKGJF-1. The guards
// themselves are startRunOfOne's, pinned by the endgame run's tests; these
// pin the trial's door, gate and seat.

const (
	roomTrialAction = string(constants.ActionStartDevRoomTrial)
	roomTrialGateX  = 400.0
	roomTrialGateY  = 720.0
)

// atRoomTrialGate seats a fresh level-3 member in the hub at the trial's gate
// and waits for the hub to measure them there.
func atRoomTrialGate(t *testing.T, rig *fieldRig, name string) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()

	player, conn, inbox := rig.inHubAt(t, name, &websocket.Conn{}, roomTrialGateX, roomTrialGateY)
	require.Eventually(t, func() bool {
		return rig.hub.AtGate(player.ID, components.GateDestinationDevRoomTrial)
	}, startSoloSettle, 10*time.Millisecond, "the hub never measured them at the gate")

	return player, conn, inbox
}

// Off, the hub has no gate to the trial and the action is unknown: nothing is
// built. R6.
func TestRoomTrial_Off_NoGateAndUnknownAction(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})

	_, _, hasGate := rig.hub.GateArrival(components.GateDestinationDevRoomTrial)
	assert.False(t, hasGate)

	_, conn, inbox := rig.inHubAt(t, "Ravek", &websocket.Conn{}, roomTrialGateX, roomTrialGateY)
	worldsBefore := startSoloSessionCount(rig.server)
	sendAction(rig.server, conn, constants.ActionStartDevRoomTrial)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), roomTrialAction)
	require.True(t, answered, "start_dev_room_trial was never answered")
	require.Equal(t, roomTrialAction, reply.Action)
	require.NotNil(t, reply.Error)
	assert.Equal(t, "Unknown action", *reply.Error)
	assert.Equal(t, worldsBefore, startSoloSessionCount(rig.server), "no run was built")
}

// On, a solo member at the gate is in one trial at once: a run of one floor,
// floor 1 of 1, their own class seated at level 20 in their worn gear with
// nothing checked out, while their record keeps its own level. R2, R5, R8,
// R9, R17, R18.
func TestRoomTrial_On_StartsTheTrialAtTheGate(t *testing.T) {
	items := &countingItems{}
	rig := newFieldRig(t, items, WithDevTestRoom(true))

	x, y, hasGate := rig.hub.GateArrival(components.GateDestinationDevRoomTrial)
	require.True(t, hasGate)
	assert.Equal(t, [2]float64{400, 620}, [2]float64{x, y})

	ravek, conn, inbox := atRoomTrialGate(t, rig, "Ravek")
	worldsBefore := startSoloSessionCount(rig.server)
	sendAction(rig.server, conn, constants.ActionStartDevRoomTrial)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), roomTrialAction)
	require.True(t, answered, "start_dev_room_trial was never answered")
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
	require.Equal(t, string(types.WorldTypeRun), reply.Payload["world_type"])
	trial := runsOf(rig.server)
	require.Len(t, trial, 1)
	run := trial[0]
	t.Cleanup(run.Shutdown)
	assert.Equal(t, run.ID.String(), reply.Payload["session_id"])
	assert.Equal(t, worldsBefore+1, startSoloSessionCount(rig.server), "one run was built")
	assert.False(t, rig.hub.HasPlayer(ravek.ID), "out of the hub")
	assert.Zero(t, rig.queue.joinCalls(), "the queue was never asked")

	floor, ok := systems.CurrentFloor(run.EntityManager.GetAllEntities())
	require.True(t, ok)
	assert.Equal(t, 1, floor.Depth)
	assert.Equal(t, 1, floor.Count)

	assert.Zero(t, items.checkouts.Load(), "nothing is checked out")
	body := bodyIn(run, ravek.ID)
	require.NotNil(t, body)
	sc, _ := body.GetComponent(ecs.ComponentTypeStats)
	assert.Equal(t, 20, sc.(*components.StatsComponent).Level, "seated at level 20")
	pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
	assert.Equal(t, "warrior", pc.(*components.PlayerComponent).Class, "their own class")

	record, ok := rig.server.PlayerByID(ravek.ID)
	require.True(t, ok)
	assert.Equal(t, 3, record.Character.Level, "the record keeps its level")
	assert.Equal(t, int64(900), record.Character.Experience, "and its experience")
}

// Away from the gate, the trial is refused in the dev gates' words. R5.
func TestRoomTrial_On_AwayFromTheGateIsRefused(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{}, WithDevTestRoom(true))
	_, conn, inbox := rig.inHubAt(t, "Ravek", &websocket.Conn{}, 1000, 600)
	worldsBefore := startSoloSessionCount(rig.server)
	sendAction(rig.server, conn, constants.ActionStartDevRoomTrial)

	reply, answered := inbox.await(string(constants.ActionWorldEntered), roomTrialAction)
	require.True(t, answered)
	require.Equal(t, roomTrialAction, reply.Action)
	require.NotNil(t, reply.Error)
	assert.Equal(t, walkToTheGateCopy, *reply.Error)
	assert.Equal(t, worldsBefore, startSoloSessionCount(rig.server))
}
