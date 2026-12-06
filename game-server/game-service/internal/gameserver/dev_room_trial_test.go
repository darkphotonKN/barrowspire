package gameserver

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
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

// idleWallet is a pod wallet nothing here debits.
type idleWallet struct{}

func (idleWallet) Debit(context.Context, int64, string) (bool, error) {
	return false, errors.New("idleWallet: not debited in this test")
}

// A room trial is built without the pod's wallet, so a buy is paid from the
// pouch or refused wallet_unavailable; a Spire run and the endgame test run
// still pay from it. FS-JKGJF §Change: Every variant in the trial, R32.
func TestCreateRun_ARoomTrialHasNoWallet_ASpireRunAndTheEndgameRunDo(t *testing.T) {
	server := bootedServer(t, WithWallet(idleWallet{}), WithDevTestRoom(true))
	runs := []struct {
		name   string
		create func(*types.Player) *game.Session
		wallet bool
	}{
		{"spire run", func(p *types.Player) *game.Session {
			return server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{p}})
		}, true},
		{"endgame test run", server.CreateEndgameRun, true},
		{"room trial", func(p *types.Player) *game.Session { return server.CreateRoomTrial([]*types.Player{p}) }, false},
	}
	for _, run := range runs {
		t.Run(run.name, func(t *testing.T) {
			player := &types.Player{ID: uuid.New(), Username: "Wren",
				Character: types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 20}}

			session := run.create(player)
			t.Cleanup(session.Shutdown)

			assert.Equal(t, run.wallet, session.PaysFromWallet())
		})
	}
}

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

// On, a solo member at the gate is in one trial at once: a run on floor 1
// of 2, their own class seated at level 20 in their worn gear with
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
	assert.Equal(t, 2, floor.Count, "height 2 (§Change: Every variant in the trial, R27)")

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

// FS-JKGJF §Change: Every variant in the trial, §E R23-R25. I-JKGJF-9. A party
// member's start_dev_room_trial is answered by FS-BJNYC's party entry with the
// trial's gate in place of the Spire's door, and builds one trial for the
// whole roster. Party entry's own rules are pinned by its tests; these pin the
// trial's gate, its build and the one check across both gates.

// inTownForTrial seats name in rig's hub at the trial's gate, or elsewhere in
// the town, dressed as class, once the hub has measured where they stand.
func inTownForTrial(t *testing.T, rig *partyEntryRig, name, class string, atGate bool) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()

	x, y := awayFromGateX, awayFromGateY
	if atGate {
		x, y = roomTrialGateX, roomTrialGateY
	}
	player, conn, inbox := rig.seatedAs(t, name, func(c *types.CharacterInPlay) { c.Class = class }, rig.hub, x, y)
	require.Eventually(t, func() bool {
		return rig.hub.AtGate(player.ID, components.GateDestinationDevRoomTrial) == atGate
	}, startSoloSettle, 10*time.Millisecond, "the hub never measured %s where they were seated", name)

	return player, conn, inbox
}

// trialPartyOfTwo forms Wren's party with Kaelen, Wren a warrior at the
// trial's gate and Kaelen a mage elsewhere in the town.
func trialPartyOfTwo(t *testing.T, rig *partyEntryRig) (wren, kaelen *types.Player, wrenConn, kaelenConn *websocket.Conn, wrenInbox, kaelenInbox *startSoloInbox) {
	t.Helper()
	wren, wrenConn, wrenInbox = inTownForTrial(t, rig, "Wren", "warrior", true)
	kaelen, kaelenConn, kaelenInbox = inTownForTrial(t, rig, "Kaelen", "mage", false)
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	return
}

// The leader at the trial's gate presses into it: both are shown the ready
// check, the leader accepted; the member accepts and the whole party goes into
// one trial, each their own class at level 20 in their worn gear, nothing
// checked out, nobody queued, the records keeping their levels. R23, R24, R25.
func TestRoomTrial_PartyLeader_ReadyCheckThenOneTrialForTheRoster(t *testing.T) {
	items := &countingItems{}
	rig := newPartyEntryRig(t, items, WithDevTestRoom(true))
	wren, kaelen, wrenConn, kaelenConn, wrenInbox, kaelenInbox := trialPartyOfTwo(t, rig)

	sendAction(rig.server, wrenConn, constants.ActionStartDevRoomTrial)

	open := awaitReadyOutcome(t, kaelenInbox, "Kaelen", "open")
	assert.Equal(t, wren.ID.String(), open.leaderID)
	assert.Equal(t, "accepted", open.stateOf(wren.ID), "the leader's press is their acceptance")
	assert.Equal(t, "waiting", open.stateOf(kaelen.ID))
	awaitReadyOutcome(t, wrenInbox, "Wren", "open")

	sendReady(rig.server, kaelenConn, open.checkID, true)

	awaitReadyOutcome(t, wrenInbox, "Wren", "started")
	awaitReadyOutcome(t, kaelenInbox, "Kaelen", "started")
	wrenRun := awaitRunEntered(t, rig.server, wrenInbox, "Wren")
	kaelenRun := awaitRunEntered(t, rig.server, kaelenInbox, "Kaelen")
	assert.Equal(t, wrenRun.ID, kaelenRun.ID, "one trial for the whole party")
	assert.ElementsMatch(t, []uuid.UUID{wren.ID, kaelen.ID}, wrenRun.GetPlayerIDs())
	assert.Zero(t, rig.joins.joinCalls(), "the queue was never asked")
	assert.Zero(t, items.checkouts.Load(), "nothing is checked out")

	for _, member := range []struct {
		player *types.Player
		class  string
	}{{wren, "warrior"}, {kaelen, "mage"}} {
		body := bodyIn(wrenRun, member.player.ID)
		require.NotNil(t, body, member.class)
		sc, _ := body.GetComponent(ecs.ComponentTypeStats)
		assert.Equal(t, 20, sc.(*components.StatsComponent).Level, "%s seated at level 20", member.class)
		pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
		assert.Equal(t, member.class, pc.(*components.PlayerComponent).Class, "their own class")
		record, ok := rig.server.PlayerByID(member.player.ID)
		require.True(t, ok)
		assert.Equal(t, 3, record.Character.Level, "%s's record keeps its level", member.class)
	}
}

// Party entry's refusals answer a press at the trial's gate as its
// party_notice codes, in its order: each row also meets a later guard. Off the
// trial's gate counts as away even at the Spire's door. R23.
func TestRoomTrial_PartyPress_RefusedAsPartyEntry(t *testing.T) {
	tests := []struct {
		name  string
		setup func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox)
		want  string
	}{
		{
			name: "a member, not the leader, at the gate, the leader away: not_leader",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				_, wrenConn, wrenInbox := inTownForTrial(t, rig, "Wren", "warrior", false)
				_, kaelenConn, kaelenInbox := inTownForTrial(t, rig, "Kaelen", "mage", true)
				rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
				return kaelenConn, kaelenInbox
			},
			want: "not_leader",
		},
		{
			name: "the party in its run, the leader back in the town at the gate, the member still in the run: locked",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				wren, _, wrenConn, kaelenConn, wrenInbox, kaelenInbox := partyOfTwo(t, rig)
				run := pairIntoItsRun(t, rig, wrenConn, kaelenConn, wrenInbox, kaelenInbox)
				var remembered bool
				rig.onLoop(t, func(reg *partyRegistry) { _, remembered = reg.partyRuns[run.ID] })
				require.True(t, remembered, "the pod remembers the party's run")
				backInTownEarly(t, rig, wren)
				rig.moveTo(t, wren, rig.hub, rig.hub, roomTrialGateX, roomTrialGateY)
				require.Eventually(t, func() bool { return rig.server.AtRoomTrialGate(wren.ID) }, startSoloSettle, 10*time.Millisecond)
				return wrenConn, wrenInbox
			},
			want: "locked",
		},
		{
			name: "a party of just the leader, away from the gate: too_few",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				wren, conn, inbox := inTownForTrial(t, rig, "Wren", "warrior", false)
				sendParty(rig.server, conn, partyCreateAction, map[string]interface{}{})
				awaitUpdate(t, inbox, "joined", wren.ID, "Wren")
				return conn, inbox
			},
			want: "too_few",
		},
		{
			name: "the leader at the Spire's door, the member in a field: not_at_gate",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				_, wrenConn, wrenInbox := rig.standing(t, "Wren", true)
				_, kaelenConn, kaelenInbox := rig.seated(t, "Kaelen", rig.meadows, 200, 200)
				rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
				return wrenConn, wrenInbox
			},
			want: "not_at_gate",
		},
		{
			name: "the leader at the gate, the member in a field: not_in_town",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				_, wrenConn, wrenInbox := inTownForTrial(t, rig, "Wren", "warrior", true)
				_, kaelenConn, kaelenInbox := rig.seated(t, "Kaelen", rig.meadows, 200, 200)
				rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
				return wrenConn, wrenInbox
			},
			want: "not_in_town",
		},
		{
			name: "everything in order, Redis unreachable: unavailable",
			setup: func(t *testing.T, rig *partyEntryRig) (*websocket.Conn, *startSoloInbox) {
				_, _, wrenConn, _, wrenInbox, _ := trialPartyOfTwo(t, rig)
				rig.mini.SetError("redis down")
				t.Cleanup(func() { rig.mini.SetError("") })
				return wrenConn, wrenInbox
			},
			want: "unavailable",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newPartyEntryRig(t, &MockItemsClient{}, WithDevTestRoom(true))
			conn, inbox := tt.setup(t, rig)
			before := startSoloSessionCount(rig.server)

			sendAction(rig.server, conn, constants.ActionStartDevRoomTrial)

			assertNoticeCode(t, inbox, "the presser", tt.want)
			assert.Equal(t, before, startSoloSessionCount(rig.server), "no run was built")
		})
	}
}

// A party holds one open check, from either gate: a check opened at the
// Spire's door refuses a press at the trial's checking, and one opened at the
// trial's gate refuses party_enter at the Spire's door. R24.
func TestRoomTrial_PartyPress_OneCheckAcrossBothGates(t *testing.T) {
	t.Run("opened at the Spire's door, pressed at the trial", func(t *testing.T) {
		rig := newPartyEntryRig(t, &MockItemsClient{}, WithDevTestRoom(true))
		wren, _, wrenConn, _, wrenInbox, _ := partyOfTwo(t, rig)
		sendEnter(rig.server, wrenConn)
		awaitReadyOutcome(t, wrenInbox, "Wren", "open")
		rig.moveTo(t, wren, rig.hub, rig.hub, roomTrialGateX, roomTrialGateY)
		require.Eventually(t, func() bool { return rig.server.AtRoomTrialGate(wren.ID) }, startSoloSettle, 10*time.Millisecond)

		sendAction(rig.server, wrenConn, constants.ActionStartDevRoomTrial)

		assertNoticeCode(t, wrenInbox, "Wren", "checking")
	})

	t.Run("opened at the trial, pressed at the Spire's door", func(t *testing.T) {
		rig := newPartyEntryRig(t, &MockItemsClient{}, WithDevTestRoom(true))
		wren, _, wrenConn, _, wrenInbox, _ := trialPartyOfTwo(t, rig)
		sendAction(rig.server, wrenConn, constants.ActionStartDevRoomTrial)
		awaitReadyOutcome(t, wrenInbox, "Wren", "open")
		rig.moveTo(t, wren, rig.hub, rig.hub, spireGateX, spireGateY)
		require.Eventually(t, func() bool { return rig.server.AtSpireGate(wren.ID) }, startSoloSettle, 10*time.Millisecond)

		sendEnter(rig.server, wrenConn)

		assertNoticeCode(t, wrenInbox, "Wren", "checking")
	})
}

// Off, a party leader's press where the trial's gate would stand is an unknown
// action, refused on the action itself, ahead of party entry: no ready check
// and no run. R23 (R6).
func TestRoomTrial_Off_PartyLeaderIsUnknownAction(t *testing.T) {
	rig := newPartyEntryRig(t, &MockItemsClient{})
	_, wrenConn, wrenInbox := rig.seated(t, "Wren", rig.hub, roomTrialGateX, roomTrialGateY)
	_, kaelenConn, kaelenInbox := rig.seated(t, "Kaelen", rig.hub, awayFromGateX, awayFromGateY)
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	before := startSoloSessionCount(rig.server)

	sendAction(rig.server, wrenConn, constants.ActionStartDevRoomTrial)

	reply, answered := wrenInbox.await(roomTrialAction, partyReadyCheckAction)
	require.True(t, answered, "start_dev_room_trial was never answered")
	require.Equal(t, roomTrialAction, reply.Action, "refused on the action itself, no ready check")
	require.NotNil(t, reply.Error)
	assert.Equal(t, "Unknown action", *reply.Error)
	assert.Equal(t, before, startSoloSessionCount(rig.server), "no run was built")
}
