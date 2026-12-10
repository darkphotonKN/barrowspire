package gameserver

import (
	"context"
	"encoding/json"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/matchmaker"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/metadata"
)

// FS-VHYYH §C R21, R22, R25, R26; §D R28, R30; ADR-0079. I-VHYYH-4. The quest
// module itself is never imported here (§B R18): a fake stands in for it, and
// its rules are tested in its own package.

// questSeat is one seat the quest module was told of.
type questSeat struct {
	memberID, characterID uuid.UUID
}

// questCall is one quest command the quest module was asked.
type questCall struct {
	command               string
	memberID, characterID uuid.UUID
	questID               string
}

// fakeRefusal is a refusal as the quest module's read.
type fakeRefusal struct{ words, reason string }

func (r fakeRefusal) Error() string                        { return r.reason }
func (r fakeRefusal) QuestRefusal() (words, reason string) { return r.words, r.reason }

// fakeQuests records what the game tells and asks the quest module.
type fakeQuests struct {
	seats    chan questSeat
	calls    chan questCall
	released chan uuid.UUID
	handoffs chan uuid.UUID
	// the authorization each command's context carries outgoing
	auths chan string
	// the authorization each seat's context carries outgoing
	seatAuths chan string

	mu sync.Mutex
	// every command waits for it to close
	hold chan struct{}
	// every command answers it
	answer error
}

func newFakeQuests() *fakeQuests {
	return &fakeQuests{seats: make(chan questSeat, 64), calls: make(chan questCall, 64), released: make(chan uuid.UUID, 64), handoffs: make(chan uuid.UUID, 64), auths: make(chan string, 64), seatAuths: make(chan string, 64)}
}

func (q *fakeQuests) Seated(ctx context.Context, memberID, characterID uuid.UUID) {
	md, _ := metadata.FromOutgoingContext(ctx)
	q.seatAuths <- strings.Join(md.Get("authorization"), ",")
	q.seats <- questSeat{memberID, characterID}
}

func (q *fakeQuests) Released(memberID uuid.UUID) { q.released <- memberID }

func (q *fakeQuests) HandingOff(memberID uuid.UUID) { q.handoffs <- memberID }

func (q *fakeQuests) Accept(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	return q.command(ctx, questCall{"accept", memberID, characterID, questID})
}

func (q *fakeQuests) Abandon(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	return q.command(ctx, questCall{"abandon", memberID, characterID, questID})
}

func (q *fakeQuests) TurnIn(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	return q.command(ctx, questCall{"turn_in", memberID, characterID, questID})
}

func (q *fakeQuests) command(ctx context.Context, call questCall) error {
	md, _ := metadata.FromOutgoingContext(ctx)
	q.auths <- strings.Join(md.Get("authorization"), ",")
	q.calls <- call
	q.mu.Lock()
	hold, answer := q.hold, q.answer
	q.mu.Unlock()
	if hold != nil {
		select {
		case <-hold:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	return answer
}

// awaitSeat is the next seat the module is told of.
func (q *fakeQuests) awaitSeat(t *testing.T) questSeat {
	t.Helper()
	select {
	case seat := <-q.seats:
		return seat
	case <-time.After(startSoloSettle):
		t.Fatal("the quest module was never told of the seat")
		return questSeat{}
	}
}

func (q *fakeQuests) awaitCall(t *testing.T) questCall {
	t.Helper()
	select {
	case call := <-q.calls:
		return call
	case <-time.After(startSoloSettle):
		t.Fatal("the quest module was never asked")
		return questCall{}
	}
}

// sendQuest sends a quest command as the client does.
func sendQuest(server *Server, conn *websocket.Conn, action constants.Action, questID string) {
	server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
		Action: string(action), Payload: map[string]interface{}{"quest_id": questID},
	}}
}

// questRig is a field rig with the fake quest module, and one member seated
// in the hub at (x, y).
func newQuestRig(t *testing.T, x, y float64) (*fieldRig, *fakeQuests, *types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()
	quests := newFakeQuests()
	rig := newFieldRig(t, &MockItemsClient{}, WithQuests(quests))
	player, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, x, y)
	return rig, quests, player, conn, inbox
}

// A quest command runs off the message hub's loop: while one waits on the
// module, the loop goes on answering; it is asked as the connection's player
// and character; a refusal answers on the action with the quest id, words
// and reason (R25, R26; ADR-0079).
func TestQuestCommand_RunsOffTheLoop_RefusalAnsweredOnTheAction(t *testing.T) {
	for _, action := range []constants.Action{constants.ActionAcceptQuest, constants.ActionAbandonQuest, constants.ActionTurnInQuest} {
		t.Run(string(action), func(t *testing.T) {
			rig, quests, wren, conn, inbox := newQuestRig(t, 600, 600)
			quests.hold = make(chan struct{})
			quests.answer = fakeRefusal{words: "Speak to them face to face.", reason: "not_here"}

			sendQuest(rig.server, conn, action, "thin_the_dead")
			call := quests.awaitCall(t)
			assert.Equal(t, questCall{strings.TrimSuffix(string(action), "_quest"), wren.ID, wren.Character.ID, "thin_the_dead"}, call)

			// the loop is not waiting on the module: it answers the next message
			sendAction(rig.server, conn, constants.Action("no_such_action"))
			_, answered := inbox.await("no_such_action")
			require.True(t, answered, "the loop answered while the quest command waited")

			close(quests.hold)
			reply, answered := inbox.await(string(action))
			require.True(t, answered, "the refusal is answered on the action")
			require.NotNil(t, reply.Error)
			assert.Equal(t, "Speak to them face to face.", *reply.Error)
			assert.Equal(t, map[string]interface{}{"quest_id": "thin_the_dead", "message": "Speak to them face to face.", "reason": "not_here"}, reply.Payload)
		})
	}
}

// A quest command acts as the connection's player: whatever it asks another
// service carries their token (ADR-0079), a turn-in's reward calls above all
// (FS-VHYYH §F R40, R42).
func TestQuestCommand_CarriesTheConnectionsToken(t *testing.T) {
	quests := newFakeQuests()
	rig := newFieldRig(t, &MockItemsClient{}, WithQuests(quests))
	_, conn, _ := rig.seatAt(t, &types.Player{ID: uuid.New(), Username: "Wren", Token: "wren-token"}, &websocket.Conn{}, 600, 600)

	sendQuest(rig.server, conn, constants.ActionTurnInQuest, "thin_the_dead")
	call := quests.awaitCall(t)

	assert.Equal(t, "turn_in", call.command)
	assert.Equal(t, "Bearer wren-token", <-quests.auths)
}

// A seat tells the quest module the connection's token, the one it pays the
// character's owed rewards with (FS-VHYYH §F R45, ADR-0079).
func TestSeats_CarryTheConnectionsToken(t *testing.T) {
	quests := newFakeQuests()
	server := bootedServer(t, WithQuests(quests))
	characters := server.characters.(*fakeCharacters)
	player := &types.Player{ID: uuid.New(), Username: "Wren", Token: "wren-token"}
	conn := &websocket.Conn{}
	registerTestConn(server, conn, player)
	character := characters.give(player.ID, "warrior", "Wren", 3, 0)

	sendEnterHub(server, conn, map[string]interface{}{"characterId": character.ID.String()})

	assert.Equal(t, questSeat{player.ID, character.ID}, quests.awaitSeat(t))
	assert.Equal(t, "Bearer wren-token", <-quests.seatAuths)
}

// A command that lands is answered by the quest list the module sends, never
// on the action.
func TestQuestCommand_Applied_NothingOnTheAction(t *testing.T) {
	rig, quests, _, conn, inbox := newQuestRig(t, 600, 600)

	sendQuest(rig.server, conn, constants.ActionAcceptQuest, "thin_the_dead")
	quests.awaitCall(t)

	_, answered := inbox.await(string(constants.ActionAcceptQuest))
	assert.False(t, answered)
}

// A second command while one waits reaches the module too: the busy answer
// is the module's guard's, never the loop's (R26).
func TestQuestCommand_SecondWhileOneWaits_AlsoAsked(t *testing.T) {
	rig, quests, _, conn, _ := newQuestRig(t, 600, 600)
	quests.hold = make(chan struct{})
	defer close(quests.hold)
	quests.answer = fakeRefusal{words: "One thing at a time.", reason: "busy"}

	sendQuest(rig.server, conn, constants.ActionAcceptQuest, "thin_the_dead")
	sendQuest(rig.server, conn, constants.ActionAbandonQuest, "thin_the_dead")

	quests.awaitCall(t)
	quests.awaitCall(t)
}

// A pod built without a quest module answers every command try_again.
func TestQuestCommand_NoQuestModule_TryAgain(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	_, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, 600, 600)

	sendQuest(rig.server, conn, constants.ActionAcceptQuest, "thin_the_dead")

	reply, answered := inbox.await(string(constants.ActionAcceptQuest))
	require.True(t, answered)
	assert.Equal(t, "try_again", reply.Payload["reason"])
	assert.Equal(t, "thin_the_dead", reply.Payload["quest_id"])
}

// awaitSeatsOf waits until the module has been told a seat for each of want,
// and returns the seats told, by member. A seat for anyone else fails.
func (q *fakeQuests) awaitSeatsOf(t *testing.T, want ...*types.Player) map[uuid.UUID]questSeat {
	t.Helper()
	seats := make(map[uuid.UUID]questSeat, len(want))
	for range want {
		seat := q.awaitSeat(t)
		seats[seat.memberID] = seat
	}
	for _, player := range want {
		assert.Equal(t, questSeat{player.ID, player.Character.ID}, seats[player.ID], "%s seated as their character", player.Username)
	}
	return seats
}

// assertNoSeatYet fails if the module has already been told a seat: what
// follows is the seat under test, never one left over from the setup.
func (q *fakeQuests) assertNoSeatYet(t *testing.T) {
	t.Helper()
	require.Empty(t, q.seats, "the setup told the quest module of a seat")
}

// The module is told of every seat, as the character seated, so it sends the
// quest list: entering the hub, walking into a field, crossing a field's gate
// into the next, walking home from a field, a run of one, a matched run and a
// party's run, coming home from a run at its end or by leaving it early, a
// resumed run, and a reconnect's announcement (R28; FS-29KSH §Requirements 15).
func TestSeats_EveryWorld_QuestModuleTold(t *testing.T) {
	t.Run("hub", func(t *testing.T) {
		quests := newFakeQuests()
		server := bootedServer(t, WithQuests(quests))
		characters := server.characters.(*fakeCharacters)
		player := &types.Player{ID: uuid.New(), Username: "Wren"}
		conn := &websocket.Conn{}
		registerTestConn(server, conn, player)
		character := characters.give(player.ID, "warrior", "Wren", 3, 0)
		inbox := startSoloListen(t, server, conn)

		sendEnterHub(server, conn, map[string]interface{}{"characterId": character.ID.String()})

		_, entered := inbox.await(string(constants.ActionWorldEntered))
		require.True(t, entered)
		assert.Equal(t, questSeat{player.ID, character.ID}, quests.awaitSeat(t))
	})

	t.Run("field", func(t *testing.T) {
		rig, quests, wren, conn, inbox := newQuestRig(t, 1960, 360)
		rig.awaitAtMeadowsGate(t, wren)

		sendEnterField(rig.server, conn, meadowsField)

		reply, _ := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterField))
		require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t))
	})

	t.Run("run and home again", func(t *testing.T) {
		rig, quests, wren, conn, inbox := newQuestRig(t, 1000, 50)
		require.Eventually(t, func() bool { return rig.hub.AtGate(wren.ID, components.GateDestinationSpire) },
			startSoloSettle, 10*time.Millisecond)

		startSoloSend(rig.server, conn)
		run := startSoloAwaitRun(t, rig.server, inbox)
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated in the run")

		rig.server.ReturnPlayersToHub(run.ID)
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated home in the hub")
	})

	t.Run("across a field's gate", func(t *testing.T) {
		quests := newFakeQuests()
		rig := newLinkedRig(t, WithQuests(quests))
		wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
		rig.enterA(t, wren, conn, inbox)
		quests.awaitSeat(t) // seated in A

		crossTo(t, rig.server, conn, inbox, testFieldB)

		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated in B")
	})

	t.Run("home from a field", func(t *testing.T) {
		rig, quests, wren, conn, inbox := newQuestRig(t, 1960, 360)
		rig.enterMeadows(t, wren, conn, inbox)
		quests.awaitSeat(t) // seated in the Meadows
		rig.walkToEntrance(t, wren, conn)

		sendAction(rig.server, conn, constants.ActionLeaveField)

		reply, _ := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
		require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
		require.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated home in the hub")
	})

	t.Run("home from a run left early", func(t *testing.T) {
		rig, quests, wren, conn, inbox := newQuestRig(t, 600, 600)
		// a teammate still in play keeps the run going past Wren's escape
		kaelen, _, _ := rig.inHubAt(t, "Kaelen", &websocket.Conn{}, 640, 600)
		run := rig.server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{wren, kaelen}})
		t.Cleanup(run.Shutdown)
		leaveRunEscape(t, run, wren.ID)
		require.Eventually(t, func() bool {
			frame := inbox.latestFrame(run.ID)
			return frame != nil && frame.EscapedCount > 0
		}, startSoloSettle, 5*time.Millisecond, "the tick never saw the escape")
		quests.assertNoSeatYet(t)

		leaveRunSend(rig.server, conn)

		reply, _ := inbox.await(string(constants.ActionWorldEntered), leaveRunAction)
		require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
		require.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"])
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated home in the hub")
	})

	t.Run("resumed run", func(t *testing.T) {
		rig, quests, wren, conn, inbox := newQuestRig(t, 600, 600)
		run := rig.server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{wren}})
		t.Cleanup(run.Shutdown)
		quests.assertNoSeatYet(t)

		send(rig.server, conn, constants.ActionFindGame)

		reply, _ := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionFindGame))
		require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
		require.Equal(t, run.ID.String(), reply.Payload["session_id"], "the run they are already in")
		assert.Equal(t, questSeat{wren.ID, wren.Character.ID}, quests.awaitSeat(t), "seated in the run again")
	})

	t.Run("matched run", func(t *testing.T) {
		rig, quests, wren, _, wrenInbox := newQuestRig(t, 600, 600)
		kaelen, _, _ := rig.inHubAt(t, "Kaelen", &websocket.Conn{}, 640, 600)
		quests.assertNoSeatYet(t)

		rig.queue.matchedChan <- matchmaker.MatchStart{PodID: testPodID, Step: matchmaker.MatchStepCreate, Players: []matchmaker.MatchStartPlayer{
			{ID: wren.ID, Pod: testPodID, Character: wren.Character},
			{ID: kaelen.ID, Pod: testPodID, Character: kaelen.Character},
		}}

		reply, entered := wrenInbox.await(string(constants.ActionWorldEntered))
		require.True(t, entered)
		require.Equal(t, string(types.WorldTypeRun), reply.Payload["world_type"])
		quests.awaitSeatsOf(t, wren, kaelen)
	})

	t.Run("party run", func(t *testing.T) {
		quests := newFakeQuests()
		rig := newPartyEntryRig(t, &MockItemsClient{}, WithQuests(quests))
		wren, kaelen, wrenConn, kaelenConn, wrenInbox, kaelenInbox := partyOfTwo(t, rig)
		quests.assertNoSeatYet(t)

		sendEnter(rig.server, wrenConn)
		awaitReadyCheck(t, wrenInbox, "Wren")
		open := awaitReadyCheck(t, kaelenInbox, "Kaelen")
		sendReady(rig.server, kaelenConn, open.checkID, true)
		awaitRunEntered(t, rig.server, wrenInbox, "Wren")
		awaitRunEntered(t, rig.server, kaelenInbox, "Kaelen")

		quests.awaitSeatsOf(t, wren, kaelen)
	})

	t.Run("reconnect", func(t *testing.T) {
		authClient := &oneMemberAuth{memberID: uuid.New()}
		quests := newFakeQuests()
		server := newTestServer(t, context.Background(), authClient, NewMockQueueService(), &MockEventEmitter{}, &MockItemsClient{}, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{}, WithQuests(quests))
		route := newConnectRoute(t, server, authClient)
		hub, _ := server.HubSession()

		route.connect(t, "token")
		record, ok := server.PlayerByID(authClient.memberID)
		require.True(t, ok)
		character := types.CharacterInPlay{ID: uuid.New(), Class: "warrior", Name: "Wren"}
		server.mu.Lock()
		record.Character = character
		server.mu.Unlock()
		hub.AddPlayer(record.ID, character, "token")
		server.setCurrentWorld(record, hub.ID)
		quests.assertNoSeatYet(t)

		route.connect(t, "token")

		assert.Equal(t, questSeat{authClient.memberID, character.ID}, quests.awaitSeat(t), "seated where they were")
	})
}

// A handoff's arrival is a seat in the run, told once the connection is the
// member's (R28).
func TestSeats_HandoffArrival_QuestModuleTold(t *testing.T) {
	authClient := &oneMemberAuth{memberID: uuid.New()}
	quests := newFakeQuests()
	server := newTestServer(t, context.Background(), authClient, NewMockQueueService(), &MockEventEmitter{}, &loadoutAuthRecorder{}, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{}, WithQuests(quests))
	route := newConnectRoute(t, server, authClient)
	run := runExpecting(server, authClient.memberID)

	route.dialHandoff(t, "token", run.ID.String())
	route.awaitHandled(t)

	seat := quests.awaitSeat(t)
	assert.Equal(t, authClient.memberID, seat.memberID)
	assert.Equal(t, recordOf(t, server, authClient.memberID).Character.ID, seat.characterID)
}

// A member who goes off record is released from the quest module.
func TestCleanUpClient_QuestModuleReleased(t *testing.T) {
	quests := newFakeQuests()
	rig := newFieldRig(t, &MockItemsClient{}, WithQuests(quests))
	serverSide, _ := wsPair(t)
	wren, conn, _ := rig.inHubAt(t, "Wren", serverSide, 600, 600)

	rig.server.cleanUpClient(conn)

	select {
	case released := <-quests.released:
		assert.Equal(t, wren.ID, released)
	case <-time.After(startSoloSettle):
		t.Fatal("the quest module was never told")
	}
}

// A member sent a world_handoff is being handed to another pod: the quest
// module is told, so it saves their progress at once (FS-VHYYH §E R34). Both
// places a handoff is sent tell it: a matched run's handoff to its host, and
// a party member's travel to their leader's hub.
func TestWorldHandoff_QuestModuleToldHandingOff(t *testing.T) {
	awaitHandoff := func(t *testing.T, quests *fakeQuests) uuid.UUID {
		t.Helper()
		select {
		case memberID := <-quests.handoffs:
			return memberID
		case <-time.After(startSoloSettle):
			t.Fatal("the quest module was never told")
			return uuid.Nil
		}
	}

	t.Run("to a matched run's host", func(t *testing.T) {
		quests := newFakeQuests()
		queue := NewMockQueueService()
		server := newTestServer(t, context.Background(), &MockAuthClient{}, queue, &MockEventEmitter{}, &MockItemsClient{}, newFakeCharacters(), testPodID, testPodAddr, noopAnnouncer{}, WithQuests(quests))
		conn := &websocket.Conn{}
		player := &types.Player{ID: uuid.New(), Username: "Kaelen"}
		registerTestConn(server, conn, player)

		queue.handoffChan <- matchmaker.MatchStart{
			PodID: testPodID, Step: matchmaker.MatchStepHandoff, SessionID: uuid.New(), HostAddr: "ws://pod-a:5668/game/ws",
			Players: []matchmaker.MatchStartPlayer{{ID: player.ID}},
		}

		assert.Equal(t, player.ID, awaitHandoff(t, quests))
	})
	t.Run("travelling to the leader's hub", func(t *testing.T) {
		rig, quests, wren, conn, _ := newQuestRig(t, 600, 600)
		// a registry of its own, off any loop, so the test may drive it
		registry := newPartyRegistry(rig.server, rig.server.sender, newLoopJobs(), partyRegistryConfig{podID: testPodID, podAddr: testPodAddr, size: defaultPartySize, now: time.Now, newID: uuid.New})

		registry.handOff(conn, wren, "10.0.0.2:8080")

		assert.Equal(t, wren.ID, awaitHandoff(t, quests))
	})
}

// A seat is told where the member is seated, never read off the messages
// they are sent: a world_entered or a world_handoff queued by itself tells
// the quest module nothing.
func TestSeats_NotReadOffTheMessages(t *testing.T) {
	rig, quests, wren, conn, _ := newQuestRig(t, 600, 600)

	hub, _ := rig.server.HubSession()
	require.NoError(t, rig.server.sender.SendMessageToPlayer(wren.ID, worldEnteredMessage(hub)))
	require.NoError(t, rig.server.sender.SendMessageToConn(conn, worldEnteredMessage(hub)))
	handoff := types.Message{Action: string(constants.ActionWorldHandoff), Payload: map[string]interface{}{"addr": "10.0.0.2:8080"}}
	require.NoError(t, rig.server.sender.SendMessageToPlayer(wren.ID, handoff))

	select {
	case seat := <-quests.seats:
		t.Fatalf("a message was read as a seat: %v", seat)
	case <-quests.handoffs:
		t.Fatal("a message was read as a handoff")
	case <-time.After(200 * time.Millisecond):
	}
}

// What the quest module asks of the game: the level of the character in
// play, and whether an NPC stands within talk range in the member's world.
func TestServer_AnswersTheQuestModule(t *testing.T) {
	rig, _, wren, _, _ := newQuestRig(t, 600, 600)
	hub := rig.hub

	level, inPlay := rig.server.CharacterLevel(wren.ID, wren.Character.ID)
	assert.True(t, inPlay)
	assert.Equal(t, wren.Character.Level, level)
	_, inPlay = rig.server.CharacterLevel(wren.ID, uuid.New())
	assert.False(t, inPlay, "another character than the one in play")
	_, inPlay = rig.server.CharacterLevel(uuid.New(), wren.Character.ID)
	assert.False(t, inPlay, "off record")

	wardenX, wardenY := wardenStands(t, hub)
	beside, _, _ := rig.inHubAt(t, "Kaelen", &websocket.Conn{}, wardenX+20, wardenY)
	require.Eventually(t, func() bool { return rig.server.NPCInReach(beside.ID, "warden") }, startSoloSettle, 10*time.Millisecond,
		"a member beside the warden is in reach of him")
	assert.False(t, rig.server.NPCInReach(wren.ID, "warden"), "one across the square is not")
	assert.False(t, rig.server.NPCInReach(beside.ID, "nobody"), "nor of an NPC no world has")
}

// wardenStands is where the hub's tick shows the warden.
func wardenStands(t *testing.T, hub *game.Session) (float64, float64) {
	t.Helper()
	for _, entity := range hub.EntityManager.GetAllEntities() {
		if npc, ok := entity.GetComponent(ecs.ComponentTypeNPC); ok && npc.(*components.NPCComponent).ID == "warden" {
			transform, _ := entity.GetComponent(ecs.ComponentTypeTransform)
			at := transform.(*components.TransformComponent)
			return at.X, at.Y
		}
	}
	t.Fatal("no warden in the hub")
	return 0, 0
}

// A quest's experience shows on the member's record and their hub body at
// once, at the level it reaches, without a reseat (FS-VHYYH §F R46).
func TestServer_ExperienceGranted_RecordAndHubBodyShowTheLevel(t *testing.T) {
	rig, _, wren, _, _ := newQuestRig(t, 600, 600)
	before := wren.Character.Experience
	after := before + 5000
	level := int(progression.LevelFor(after))
	require.Greater(t, level, wren.Character.Level, "the test's grant crosses a level")

	rig.server.ExperienceGranted(wren.ID, wren.Character.ID, 5000, types.ExperienceGrant{Applied: true, Level: level, Experience: after})

	shown, inPlay := rig.server.CharacterLevel(wren.ID, wren.Character.ID)
	require.True(t, inPlay)
	assert.Equal(t, level, shown, "the record")
	record, _ := rig.server.PlayerByID(wren.ID)
	assert.Equal(t, after, rig.server.characterOf(record).Experience)
	stats := hubStats(t, rig.hub, wren.ID)
	assert.Equal(t, level, stats.Level, "the live body")
	assert.Equal(t, int(after), stats.Experience)

	// a replayed grant adds nothing: neither is raised again
	rig.server.ExperienceGranted(wren.ID, wren.Character.ID, 0, types.ExperienceGrant{Level: level, Experience: after})
	assert.Equal(t, int(after), hubStats(t, rig.hub, wren.ID).Experience)
	assert.Equal(t, after, rig.server.characterOf(record).Experience)
}

// Another character's experience leaves the member's record and body alone.
func TestServer_ExperienceGranted_AnotherCharacter_Unchanged(t *testing.T) {
	rig, _, wren, _, _ := newQuestRig(t, 600, 600)
	level := wren.Character.Level

	rig.server.ExperienceGranted(wren.ID, uuid.New(), 5000, types.ExperienceGrant{Applied: true, Level: 9, Experience: 99999})

	shown, _ := rig.server.CharacterLevel(wren.ID, wren.Character.ID)
	assert.Equal(t, level, shown)
	assert.Equal(t, level, hubStats(t, rig.hub, wren.ID).Level)
}

// hubStats is the member's hub body's stats.
func hubStats(t *testing.T, hub *game.Session, memberID uuid.UUID) components.StatsComponent {
	t.Helper()
	for _, entity := range hub.EntityManager.GetAllEntities() {
		pc, ok := entity.GetComponent(ecs.ComponentTypePlayer)
		if !ok || pc.(*components.PlayerComponent).MemberID != memberID {
			continue
		}
		sc, ok := entity.GetComponent(ecs.ComponentTypeStats)
		require.True(t, ok)
		return *sc.(*components.StatsComponent)
	}
	t.Fatal("no body of the member in the hub")
	return components.StatsComponent{}
}

// SendToMember reaches the member's live connection.
func TestServer_SendToMember_ReachesTheConnection(t *testing.T) {
	rig, _, wren, _, inbox := newQuestRig(t, 600, 600)

	require.NoError(t, rig.server.SendToMember(wren.ID, string(constants.ActionQuestList), map[string]interface{}{"available": []string{"thin_the_dead"}}))

	reply, answered := inbox.await(string(constants.ActionQuestList))
	require.True(t, answered)
	assert.Equal(t, []string{"thin_the_dead"}, reply.Payload["available"])
}

// Quest state is never in the tick snapshot (R30).
func TestTickSnapshot_CarriesNoQuestState(t *testing.T) {
	rig, _, _, _, inbox := newQuestRig(t, 600, 600)

	var frame *types.ClientGameState
	require.Eventually(t, func() bool { frame = inbox.latestFrame(rig.hub.ID); return frame != nil }, startSoloSettle, 10*time.Millisecond)
	encoded, err := json.Marshal(frame)
	require.NoError(t, err)
	assert.NotContains(t, strings.ToLower(string(encoded)), "quest")
}
