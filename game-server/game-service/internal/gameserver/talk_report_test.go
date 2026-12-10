package gameserver

import (
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R11, R14; §G R56; ADR-0079, ADR-0122. I-VHYYH-7.

// talkFacts keeps every npc_talked fact the pod's outlet is handed.
type talkFacts struct {
	mu    sync.Mutex
	facts []facts.Fact
}

func (r *talkFacts) ConsumeFact(fact facts.Fact) {
	if fact.Kind != facts.KindNPCTalked {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.facts = append(r.facts, fact)
}

func (r *talkFacts) got() []facts.Fact {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]facts.Fact(nil), r.facts...)
}

// talkRig is a field rig whose pod states its facts to an outlet the
// returned recorder listens on.
func talkRig(t *testing.T) (*fieldRig, *talkFacts) {
	t.Helper()
	outlet := facts.NewOutlet()
	recorder := &talkFacts{}
	outlet.Subscribe(recorder)
	return newFieldRig(t, &MockItemsClient{}, WithFactOutlet(outlet)), recorder
}

// sendTalk reports a talk as the client does: { npc_id } and nothing else;
// with npcID nil, a payload naming no NPC.
func sendTalk(server *Server, conn *websocket.Conn, npcID *string) {
	payload := map[string]interface{}{}
	if npcID != nil {
		payload["npc_id"] = *npcID
	}
	server.serverChan <- types.ClientPackage{Conn: conn, Message: types.Message{
		Action: string(constants.ActionTalkToNPC), Payload: payload,
	}}
}

func npc(id string) *string { return &id }

// assertNeverAnswered fails on any reply the connection was sent: on the
// report's action, a refusal's empty one, or one carrying an error.
func assertNeverAnswered(t *testing.T, inbox *startSoloInbox) {
	t.Helper()
	for {
		select {
		case msg := <-inbox.messages:
			assert.NotEqual(t, string(constants.ActionTalkToNPC), msg.Action, "a talk report is never answered")
			assert.NotEmpty(t, msg.Action, "nor refused with an empty reply")
			assert.Nil(t, msg.Error, "nor with an error, on %q", msg.Action)
		default:
			return
		}
	}
}

// In the hub, a report of the warden from beside him is stated as
// npc_talked for the connection's member and character; one from beyond
// talk range, of an NPC this world does not have, of no NPC, or naming none,
// is dropped. Every report is stated as often as it is made. None is ever
// answered. R14, R56; Edge States: a talk reported many times.
func TestTalkToNPC_Hub_InRangeStatedTheRestDropped_NeverAnswered(t *testing.T) {
	rig, recorder := talkRig(t)
	wardenX, wardenY := wardenStands(t, rig.hub)
	wren, wrenConn, wrenInbox := rig.inHubAt(t, "Wren", &websocket.Conn{}, wardenX+10, wardenY)
	kaelen, kaelenConn, kaelenInbox := rig.inHubAt(t, "Kaelen", &websocket.Conn{}, wardenX, wardenY+constants.NPCInteractRange+1)
	require.Eventually(t, func() bool { return rig.server.NPCInReach(wren.ID, "warden") }, startSoloSettle, 10*time.Millisecond,
		"the hub's tick measures Wren beside the warden")

	sendTalk(rig.server, kaelenConn, npc("warden"))
	sendTalk(rig.server, wrenConn, npc("ishra"))
	sendTalk(rig.server, wrenConn, npc("nobody"))
	sendTalk(rig.server, wrenConn, nil)
	for range 3 {
		sendTalk(rig.server, wrenConn, npc("warden"))
	}

	// the world judges reports in the order they came: once the last is
	// stated, every one before it has been judged
	require.Eventually(t, func() bool { return len(recorder.got()) == 3 }, startSoloSettle, 10*time.Millisecond)
	for _, fact := range recorder.got() {
		assert.Equal(t, facts.Fact{
			Kind:        facts.KindNPCTalked,
			MemberID:    wren.ID,
			CharacterID: wren.Character.ID,
			Attributes:  map[string]string{facts.AttrNPC: "warden"},
			Count:       1,
		}, fact)
	}
	assert.NotContains(t, creditedMembers(recorder.got()), kaelen.ID)
	assertNeverAnswered(t, wrenInbox)
	assertNeverAnswered(t, kaelenInbox)
}

// A report from a connection in no world is dropped with no reply, as every
// other failing report is, where a world action is refused. R14.
func TestTalkToNPC_InNoWorld_DroppedUnanswered(t *testing.T) {
	rig, recorder := talkRig(t)
	conn := &websocket.Conn{}
	registerTestConn(rig.server, conn, &types.Player{ID: uuid.New(), Username: "Wren"})
	inbox := startSoloListen(t, rig.server, conn)

	sendTalk(rig.server, conn, npc("warden"))

	_, answered := inbox.await(string(constants.ActionTalkToNPC), "")
	assert.False(t, answered, "a talk report is never answered")
	assert.Empty(t, recorder.got())
}

// creditedMembers is the member each fact was credited to.
func creditedMembers(got []facts.Fact) []uuid.UUID {
	members := make([]uuid.UUID, 0, len(got))
	for _, fact := range got {
		members = append(members, fact.MemberID)
	}
	return members
}
