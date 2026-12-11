package gameserver

import (
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-29KSH § Change: A resident stops while a player talks to them, R42,
// R43, R47. I-VHYYH-19.

// sendConversation says a dialogue card opened or closed on the NPC, as the
// client does: { npc_id, open }.
func sendConversation(server *Server, conn *websocket.Conn, npcID string, open bool) {
	server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
		Action:  string(constants.ActionNPCConversation),
		Payload: map[string]interface{}{"npc_id": npcID, "open": open},
	}}
}

// npcInFrame is the NPC with the id in the hub's latest frame to the inbox.
func npcInFrame(inbox *startSoloInbox, hubID uuid.UUID, npcID string) *types.NPCState {
	frame := inbox.latestFrame(hubID)
	if frame == nil {
		return nil
	}
	for _, npc := range frame.NPCs {
		if npc.NPCID == npcID {
			return npc
		}
	}
	return nil
}

// assertConversationNeverAnswered fails on any reply the connection was sent
// on the action, a refusal's empty one, or one carrying an error.
func assertConversationNeverAnswered(t *testing.T, inbox *startSoloInbox) {
	t.Helper()
	for {
		select {
		case msg := <-inbox.messages:
			assert.NotEqual(t, string(constants.ActionNPCConversation), msg.Action, "a conversation message is never answered")
			assert.NotEmpty(t, msg.Action, "nor refused with an empty reply")
			assert.Nil(t, msg.Error, "nor with an error, on %q", msg.Action)
		default:
			return
		}
	}
}

// A conversation opened on the Cottar from beside him reaches the hub, which
// stands him turned to the talker in every frame until it closes; then he
// walks on and the frames carry no facing. Neither message is answered.
func TestNPCConversation_Hub_OpenStandsTheResident_CloseLetsHimGo_NeverAnswered(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	// someone far off sees the Cottar first, so Wren can be stood beside him
	_, _, watcher := rig.inHubAt(t, "Kaelen", &websocket.Conn{}, 1000, 1000)
	var cottar *types.NPCState
	require.Eventually(t, func() bool {
		cottar = npcInFrame(watcher, rig.hub.ID, "cottar")
		return cottar != nil
	}, startSoloSettle, 10*time.Millisecond)
	_, wrenConn, wrenInbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, cottar.Position.X+40, cottar.Position.Y)

	sendConversation(rig.server, wrenConn, "cottar", true)

	require.Eventually(t, func() bool {
		npc := npcInFrame(wrenInbox, rig.hub.ID, "cottar")
		return npc != nil && npc.Facing != nil
	}, startSoloSettle, 10*time.Millisecond, "the Cottar stands turned to Wren")
	stood := *npcInFrame(wrenInbox, rig.hub.ID, "cottar").Position
	time.Sleep(200 * time.Millisecond) // six ticks
	assert.Equal(t, stood, *npcInFrame(wrenInbox, rig.hub.ID, "cottar").Position, "and stays where he stood")

	sendConversation(rig.server, wrenConn, "cottar", false)

	require.Eventually(t, func() bool {
		npc := npcInFrame(wrenInbox, rig.hub.ID, "cottar")
		return npc != nil && npc.Facing == nil
	}, startSoloSettle, 10*time.Millisecond, "closed, the Cottar is let go")
	assertConversationNeverAnswered(t, wrenInbox)
}

// A conversation message from a connection in no world is dropped with no
// reply, where a world action is refused.
func TestNPCConversation_InNoWorld_DroppedUnanswered(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	conn := &websocket.Conn{}
	registerTestConn(rig.server, conn, &types.Player{ID: uuid.New(), Username: "Wren"})
	inbox := startSoloListen(t, rig.server, conn)

	sendConversation(rig.server, conn, "cottar", true)

	_, answered := inbox.await(string(constants.ActionNPCConversation), "")
	assert.False(t, answered, "a conversation message is never answered")
}

// A malformed conversation message reaching a world is dropped there with no
// reply.
func TestNPCConversation_Malformed_DroppedUnanswered(t *testing.T) {
	rig := newFieldRig(t, &MockItemsClient{})
	_, conn, inbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, 1000, 1000)

	rig.server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
		Action:  string(constants.ActionNPCConversation),
		Payload: map[string]interface{}{"npc_id": "cottar"},
	}}

	_, answered := inbox.await(string(constants.ActionNPCConversation), "")
	assert.False(t, answered, "a malformed conversation message is never answered")
	assertConversationNeverAnswered(t, inbox)
}
