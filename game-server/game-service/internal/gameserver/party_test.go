package gameserver

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/alicebob/miniredis/v2"
	grpcauth "github.com/darkphotonKN/barrowspire-server/game-service/grpc/auth"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/partypresence"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/partystore"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/testutil"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/redis/go-redis/v9"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-R82NV §Requirements R1–R6, R8, R11–R17 (same pod), R21, R25. I-R82NV-1.
//
// A party is formed on the message hub's loop, like a chat line is relayed:
// the tests drive the hub as a client would, an action on the server channel
// routed on the sender's record, answered on each player's writer channel.

// The wire names, spelled out so a renamed constant cannot quietly move the
// contract the client reads.
const (
	partyInviteAction = "party_invite"
	partyNoticeAction = "party_notice"
)

// partyRig is a pod with its hub at hand, for players to form parties in, its
// parties on a miniredis of its own (FS-NCC9J R1; I-NCC9J-1 D8). The registry
// reads a clock the test turns and ticks only when the test ticks, so no test
// sleeps through an invite's minute.
type partyRig struct {
	*chatRig
	// where the pod's parties live
	mini       *miniredis.Miniredis
	client     redis.UniversalClient
	partyClock *chatClock
	ticks      chan time.Time
	queue      *mockQueueService
	// shutdown stops the pod as SIGTERM does: its context ends
	shutdown context.CancelFunc
	// players seated with inHubTracked, for table rows that pick one up again
	conns   map[uuid.UUID]*websocket.Conn
	inboxes map[uuid.UUID]*startSoloInbox
}

// newPartyRig builds the pod; opts add to the party clock, ticks and store, a
// party size for instance.
func newPartyRig(t *testing.T, opts ...Option) *partyRig {
	t.Helper()
	return newPartyRigOn(t, func(redis.UniversalClient) []Option { return opts })
}

// newPartyRigOn is newPartyRig with options that need the rig's Redis client.
func newPartyRigOn(t *testing.T, extra func(client redis.UniversalClient) []Option) *partyRig {
	t.Helper()
	return newPartyRigAuthed(t, &MockAuthClient{}, extra)
}

// newPartyRigAuthed is newPartyRigOn with connections authenticated by authClient.
func newPartyRigAuthed(t *testing.T, authClient grpcauth.AuthClient, extra func(client redis.UniversalClient) []Option) *partyRig {
	t.Helper()
	return newPartyRigAnnouncing(t, authClient, noopAnnouncer{}, extra)
}

// newPartyRigAnnouncing is newPartyRigAuthed with handoffs announced through announcer.
func newPartyRigAnnouncing(t *testing.T, authClient grpcauth.AuthClient, announcer HandoffAnnouncer, extra func(client redis.UniversalClient) []Option) *partyRig {
	t.Helper()

	client, mini := testutil.NewRedis(t)
	opts := append([]Option{WithPartyStore(partystore.NewRedis(client))}, extra(client)...)
	characters := newFakeCharacters()
	partyClock := newChatClock()
	ticks := make(chan time.Time)
	queue := NewMockQueueService()
	var server *Server
	t.Cleanup(func() { stopWorlds(server) })
	ctx, shutdown := context.WithCancel(context.Background())
	t.Cleanup(shutdown)
	server = newTestServer(t, ctx, authClient, queue, &MockEventEmitter{}, &MockItemsClient{}, characters, testPodID, testPodAddr, announcer,
		append([]Option{WithPartyClock(partyClock.now), withPartyTicks(ticks)}, opts...)...,
	)
	hub, ok := server.HubSession()
	require.True(t, ok, "the server builds a hub at startup")
	meadows, ok := server.FieldSession(game.FieldGentleMeadows)
	require.True(t, ok, "the server builds the Meadows at startup")

	return &partyRig{
		chatRig:    &chatRig{server: server, clock: newChatClock(), hub: hub, meadows: meadows, characters: characters},
		mini:       mini,
		client:     client,
		partyClock: partyClock,
		ticks:      ticks,
		queue:      queue,
		shutdown:   shutdown,
		conns:      make(map[uuid.UUID]*websocket.Conn),
		inboxes:    make(map[uuid.UUID]*startSoloInbox),
	}
}

// inHubTracked is inHub, remembering the player's connection and inbox.
func (r *partyRig) inHubTracked(t *testing.T, name string) (*types.Player, *websocket.Conn, *startSoloInbox) {
	t.Helper()
	player, conn, inbox := r.inHub(t, name)
	r.conns[player.ID] = conn
	r.inboxes[player.ID] = inbox
	return player, conn, inbox
}

// intoRun takes players, already seated here, down into a run of their own on this pod.
func (r *partyRig) intoRun(t *testing.T, players ...*types.Player) {
	t.Helper()
	run := r.server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: players})
	for _, p := range players {
		require.Equal(t, run.ID, p.CurrentGameSessionId, "the run seats %s", p.Character.Name)
	}
}

// queued puts player in the Spire queue, alone, so no match pops.
func (r *partyRig) queued(t *testing.T, player *types.Player) {
	t.Helper()
	require.NoError(t, r.queue.PlayerJoinQueue(context.Background(), player))
}

// partied has leader invite member by name and member accept, and drains both
// inboxes of what that said.
func (r *partyRig) partied(t *testing.T, leaderConn *websocket.Conn, leaderInbox *startSoloInbox, memberName string, memberConn *websocket.Conn, memberInbox *startSoloInbox) {
	t.Helper()

	inviteID := r.invited(t, leaderConn, memberName, memberInbox)
	awaitParty(t, leaderInbox, partyNoticeAction, "the leader") // sent
	sendParty(r.server, memberConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	joined := awaitParty(t, memberInbox, partyUpdateAction, memberName)
	member := uuid.MustParse(joined.Payload["subject_id"].(string))
	awaitUpdateAbout(t, leaderInbox, member, "the leader")
}

// tick hands the registry one tick and returns once the hub's loop has taken it.
func (r *partyRig) tick() {
	r.ticks <- r.partyClock.now()
}

// sendParty sends a party action as the client does, routed on the sender's
// record: nothing in payload says who is asking (FS-R82NV Edge States "Unauthorized").
func sendParty(server *Server, conn *websocket.Conn, action string, payload map[string]interface{}) {
	server.serverChan <- types.ClientPackage{
		Conn:    conn,
		Message: types.Message{Action: action, Payload: payload},
	}
}

// awaitParty waits for one message of action on the inbox. Anything else the
// hub answers with, its "Unknown action" fallback included, is dropped, so a
// missing reply fails here rather than matching the wrong one.
func awaitParty(t *testing.T, inbox *startSoloInbox, action, who string) types.Message {
	t.Helper()

	reply, answered := inbox.await(action)
	require.True(t, answered, "%s never received %s", who, action)
	require.Nil(t, reply.Error, "a party message is not an error reply")

	return reply
}

// awaitUpdateAbout waits for the party_update about subject, dropping updates
// about anyone else (the leader's own, when the party formed).
func awaitUpdateAbout(t *testing.T, inbox *startSoloInbox, subject uuid.UUID, who string) types.Message {
	t.Helper()
	for {
		update := awaitParty(t, inbox, partyUpdateAction, who)
		if update.Payload["subject_id"] == subject.String() {
			return update
		}
	}
}

// A player with no party invites another seated in the same hub by name: the
// target is prompted with an invite naming the new party's leader, and the
// inviter is told it was sent. FS-R82NV R4, R12, R13.
func TestPartyInvite_SamePod_TargetPromptedInviterToldSent(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, _, kaelenInbox := rig.inHub(t, "Kaelen")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})

	invite := awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
	inviteID, _ := invite.Payload["invite_id"].(string)
	_, err := uuid.Parse(inviteID)
	assert.NoError(t, err, "the invite carries an id to answer it by")
	partyID, _ := invite.Payload["party_id"].(string)
	_, err = uuid.Parse(partyID)
	assert.NoError(t, err, "the first invite creates a party, minted here (R1, R4)")
	assert.Equal(t, "Wren", invite.Payload["leader_name"], "the inviter leads the new party (R4)")
	assert.EqualValues(t, 1, invite.Payload["member_count"], "a party of one: the leader alone")
	assert.Equal(t, testPodAddr, invite.Payload["party_pod_addr"], "still sent for the client that reads it (I-NCC9J-1 D9)")

	sent := awaitParty(t, wrenInbox, partyNoticeAction, "Wren")
	assert.Equal(t, "sent", sent.Payload["code"])
	assert.Equal(t, "Kaelen", sent.Payload["name"], "the notice names whom it was sent to (R13)")
}

const (
	partyAcceptAction = "party_accept"
	partyUpdateAction = "party_update"
)

// invited has inviter invite target by name and returns the invite id the
// target was prompted with.
func (r *partyRig) invited(t *testing.T, inviterConn *websocket.Conn, targetName string, targetInbox *startSoloInbox) string {
	t.Helper()

	sendParty(r.server, inviterConn, partyInviteAction, map[string]interface{}{"name": targetName})
	invite := awaitParty(t, targetInbox, partyInviteAction, targetName)
	inviteID, _ := invite.Payload["invite_id"].(string)
	require.NotEmpty(t, inviteID)

	return inviteID
}

// Accepting on the party pod itself adds the member at once, with no handoff:
// both members get the party as it now stands, leader marked, in join order.
// FS-R82NV R16 (same pod), R17, R21.
func TestPartyAccept_SamePod_BothGetUpdateWithTwoMembers(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	inviteID := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})

	for who, inbox := range map[string]*startSoloInbox{"Wren": wrenInbox, "Kaelen": kaelenInbox} {
		update := awaitUpdateAbout(t, inbox, kaelen.ID, who)
		assert.Equal(t, wren.ID.String(), update.Payload["leader_id"], "%s: the inviter leads", who)
		assert.EqualValues(t, 2, update.Payload["size"], "%s", who)
		assert.Equal(t, "joined", update.Payload["reason"], "%s", who)
		assert.Equal(t, kaelen.ID.String(), update.Payload["subject_id"], "%s: the update is about who joined", who)

		members, _ := update.Payload["members"].([]map[string]interface{})
		require.Len(t, members, 2, "%s", who)
		for i, want := range []*types.Player{wren, kaelen} {
			assert.Equal(t, want.ID.String(), members[i]["player_id"], "%s: members in join order", who)
			assert.Equal(t, want.Character.Name, members[i]["name"], "%s", who)
			assert.Equal(t, want.Character.Class, members[i]["class"], "%s", who)
			assert.Equal(t, "hub", members[i]["where"], "%s: every member stands in the hub for now", who)
			assert.Equal(t, true, members[i]["online"], "%s", who)
			assert.NotEmpty(t, members[i]["joined_at"], "%s", who)
		}
	}
	assertNoWorldHandoff(t, kaelenInbox)
}

// assertNoWorldHandoff fails if a world_handoff reaches the inbox within chatSilence.
func assertNoWorldHandoff(t *testing.T, inbox *startSoloInbox) {
	t.Helper()
	assertNoParty(t, inbox, "world_handoff", "a same-pod accepter")
}

const partyDeclineAction = "party_decline"

// Declining tells the inviter, by name, and spends the invite: accepting it
// afterwards does nothing. FS-R82NV R15; Edge States "Two accepts of the same invite".
func TestPartyDecline_SamePod_InviterToldDeclinedInviteSpent(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	inviteID := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent

	sendParty(rig.server, kaelenConn, partyDeclineAction, map[string]interface{}{"invite_id": inviteID})

	declined := awaitParty(t, wrenInbox, partyNoticeAction, "Wren")
	assert.Equal(t, "declined", declined.Payload["code"])
	assert.Equal(t, "Kaelen", declined.Payload["name"])

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	assertNoParty(t, kaelenInbox, partyUpdateAction, "Kaelen")
}

// assertNoParty fails if a message of action reaches the inbox within chatSilence.
func assertNoParty(t *testing.T, inbox *startSoloInbox, action, who string) {
	t.Helper()

	deadline := time.After(chatSilence)
	for {
		select {
		case msg := <-inbox.messages:
			if msg.Action == action {
				t.Fatalf("%s should get no %s; got %v", who, action, msg.Payload)
			}
		case <-deadline:
			return
		}
	}
}

// An invite nobody answers expires a minute after it is sent, by its expiry,
// with no notice from the server: the leader's client says so (FS-NCC9J R12,
// R27). An accept after that is refused expired, and the place is free again.
// The prompt says when. FS-NCC9J R12; FS-R82NV R13.
func TestPartyInvite_Unanswered_ExpiresAtSixtySeconds(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	_, _, idrisInbox := rig.inHub(t, "Idris")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})
	invite := awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
	assert.Equal(t, "2026-10-31T09:31:15Z", invite.Payload["expires_at"], "sent at 09:30:15, open for sixty seconds")
	inviteID, _ := invite.Payload["invite_id"].(string)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent

	rig.partyClock.advance(time.Minute)
	rig.tick()
	assertNoParty(t, wrenInbox, partyNoticeAction, "Wren: the server sends no expiry notice (R12)")

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	expired := awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen")
	assert.Equal(t, "expired", expired.Payload["code"])
	assertNoParty(t, kaelenInbox, partyUpdateAction, "Kaelen, accepting an expired invite")

	// at size 2 the lapsed invite would fill the party; its place is free
	rig.invited(t, wrenConn, "Idris", idrisInbox)
}

// Every refusal an invite can meet, each a party_notice by code, in order: the
// sender's own standing first (not in a run, the leader, not queued), then the rest of
// FS-NCC9J R10's list (in_run after not_found). Rows that would meet two refusals prove the
// earlier one wins. Nothing reaches the named target. FS-R82NV R11, R12, R16; Edge States
// "Invitee is in a field or run", "Invitee is queued".
func TestPartyInvite_Refusals_InOrder(t *testing.T) {
	tests := []struct {
		name string
		opts []Option
		// arrange seats whoever the row needs and returns the inviter's
		// connection and inbox, and the name the inviter will send
		arrange  func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string)
		wantCode string
		// the name the notice carries for the client's copy (R36); "" for none
		wantName string
	}{
		{
			// nobody forms a party inside the tower (FS-NCC9J R9, R10 amended)
			name: "inviter in a run, ahead of not the leader",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, wrenConn, wrenInbox := r.inHub(t, "Wren")
				kaelen, kaelenConn, kaelenInbox := r.inHub(t, "Kaelen")
				r.inHub(t, "Idris")
				r.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
				r.intoRun(t, kaelen)
				return kaelenConn, kaelenInbox, "Idris"
			},
			wantCode: "locked",
		},
		{
			name: "not the leader, ahead of a full party",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, wrenConn, wrenInbox := r.inHub(t, "Wren")
				_, kaelenConn, kaelenInbox := r.inHub(t, "Kaelen")
				r.inHub(t, "Idris")
				r.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
				return kaelenConn, kaelenInbox, "Idris"
			},
			wantCode: "not_leader",
		},
		{
			name: "inviter queued for the Spire",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				wren, conn, inbox := r.inHub(t, "Wren")
				r.inHub(t, "Kaelen")
				r.queued(t, wren)
				return conn, inbox, "Kaelen"
			},
			wantCode: "queued",
		},
		{
			name: "party full counting a pending invite, ahead of naming yourself",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				_, _, kaelenInbox := r.inHub(t, "Kaelen")
				r.invited(t, conn, "Kaelen", kaelenInbox)
				awaitParty(t, inbox, partyNoticeAction, "Wren") // sent
				return conn, inbox, "Wren"
			},
			wantCode: "party_full",
		},
		{
			name: "naming yourself",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				return conn, inbox, "Wren"
			},
			wantCode: "self",
		},
		{
			name: "naming yourself by player id",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				wren, conn, inbox := r.inHub(t, "Wren")
				return conn, inbox, wren.ID.String()
			},
			wantCode: "self",
		},
		{
			name: "no such name",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				return conn, inbox, " Nobody "
			},
			wantCode: "not_found",
			wantName: "Nobody",
		},
		{
			// a target in a run could never accept, so is never asked (FS-NCC9J R10 amended)
			name: "target in a run, ahead of already in a party",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				_, idrisConn, idrisInbox := r.inHub(t, "Idris")
				kaelen, kaelenConn, kaelenInbox := r.inHub(t, "Kaelen")
				r.partied(t, idrisConn, idrisInbox, "Kaelen", kaelenConn, kaelenInbox)
				r.intoRun(t, kaelen)
				return conn, inbox, "kaelen"
			},
			wantCode: "in_run",
			wantName: "Kaelen",
		},
		{
			name: "target already in a party",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				_, idrisConn, idrisInbox := r.inHub(t, "Idris")
				_, kaelenConn, kaelenInbox := r.inHub(t, "Kaelen")
				r.partied(t, idrisConn, idrisInbox, "Kaelen", kaelenConn, kaelenInbox)
				return conn, inbox, "kaelen"
			},
			wantCode: "already_in_party",
			wantName: "Kaelen",
		},
		{
			// at size 2 a pending invite fills the party, so pending needs room
			name: "an invite to them is still open",
			opts: []Option{WithPartySize(3)},
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox, string) {
				_, conn, inbox := r.inHub(t, "Wren")
				_, _, kaelenInbox := r.inHub(t, "Kaelen")
				r.invited(t, conn, "Kaelen", kaelenInbox)
				awaitParty(t, inbox, partyNoticeAction, "Wren") // sent
				return conn, inbox, "Kaelen"
			},
			wantCode: "pending",
			wantName: "Kaelen",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newPartyRig(t, tt.opts...)
			conn, inbox, name := tt.arrange(t, rig)

			sendParty(rig.server, conn, partyInviteAction, map[string]interface{}{"name": name})

			refused := awaitParty(t, inbox, partyNoticeAction, "the inviter")
			assert.Equal(t, tt.wantCode, refused.Payload["code"])
			if tt.wantName == "" {
				assert.NotContains(t, refused.Payload, "name", "a refusal about the inviter names nobody")
			} else {
				assert.Equal(t, tt.wantName, refused.Payload["name"],
					"a refusal about the target names them: as typed when nobody has that name, as their character otherwise")
			}
		})
	}
}

// An invite to a player delving on this pod is refused in_run before anything is written: the
// target is never asked, no slot is reserved, and an inviter with no party is left in none
// (FS-NCC9J R10 amended; AC "An invite to a player in a run is refused in_run").
func TestPartyInvite_TargetInARun_InRunAndNothingFormed(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, _, kaelenInbox := rig.inRun(t, "Kaelen")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})

	refused := awaitParty(t, wrenInbox, partyNoticeAction, "Wren")
	assert.Equal(t, "in_run", refused.Payload["code"])
	assert.Equal(t, "Kaelen", refused.Payload["name"])
	assertNoParty(t, kaelenInbox, partyInviteAction, "Kaelen: never asked")
	assertNoParty(t, wrenInbox, partyUpdateAction, "Wren: no party formed, no slot reserved")
	assert.False(t, rig.mini.Exists(pointerKey(wren.ID)), "the invite script never ran: Wren leads no party")
}

// An accept is refused when the accepter could not join now: inside a run,
// queued for the Spire, or already in a party. The invite stays open for when
// they can. FS-NCC9J R14.
func TestPartyAccept_Refusals(t *testing.T) {
	tests := []struct {
		name string
		// arrange turns Kaelen, holding Wren's invite, into someone who cannot join
		arrange  func(t *testing.T, r *partyRig, kaelen *types.Player, kaelenConn *websocket.Conn, kaelenInbox *startSoloInbox)
		wantCode string
	}{
		{
			// until FS-BJNYC gives every run a party (FS-NCC9J R14, ADR-0035)
			name: "accepter went down into a run",
			arrange: func(t *testing.T, r *partyRig, kaelen *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				r.hub.RemovePlayer(kaelen.ID.String())
				r.server.setCurrentWorld(kaelen, uuid.New())
			},
			wantCode: "locked",
		},
		{
			name: "accepter queued for the Spire",
			arrange: func(t *testing.T, r *partyRig, kaelen *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				r.queued(t, kaelen)
			},
			wantCode: "queued",
		},
		{
			// joining another party would void the invite instead (R17); leading
			// one's own is how an open invite meets a grouped accepter
			name: "accepter leads a party of their own meanwhile",
			arrange: func(t *testing.T, r *partyRig, _ *types.Player, kaelenConn *websocket.Conn, kaelenInbox *startSoloInbox) {
				_, _, idrisInbox := r.inHub(t, "Idris")
				r.invited(t, kaelenConn, "Idris", idrisInbox)
				awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen") // sent
			},
			wantCode: "already_in_party",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newPartyRig(t)
			_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
			kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
			inviteID := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)
			awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent

			tt.arrange(t, rig, kaelen, kaelenConn, kaelenInbox)
			sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})

			refused := awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen")
			assert.Equal(t, tt.wantCode, refused.Payload["code"])
			assertNoParty(t, wrenInbox, partyUpdateAction, "Wren: nobody joined")
		})
	}
}

// Two parties invite one player; the first accept wins, and the accept voids
// the other invite, so accepting it later does nothing and its inviter's
// place is freed. FS-R82NV R14, R17; Edge States "Concurrent".
func TestPartyAccept_VoidsTheAcceptersOtherInvites(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	_, _, oriInbox := rig.inHub(t, "Ori")
	fromWren := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)
	fromIdris := rig.invited(t, idrisConn, "Kaelen", kaelenInbox)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren")   // sent
	awaitParty(t, idrisInbox, partyNoticeAction, "Idris") // sent

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": fromWren})
	awaitParty(t, kaelenInbox, partyUpdateAction, "Kaelen")
	voided := awaitParty(t, idrisInbox, partyNoticeAction, "Idris")
	assert.Equal(t, "already_in_party", voided.Payload["code"], "Idris learns why the invite is gone (user story 7)")
	assert.Equal(t, "Kaelen", voided.Payload["name"])

	ended := awaitParty(t, idrisInbox, partyUpdateAction, "Idris")
	assert.Equal(t, "invite_ended", ended.Payload["reason"], "Idris's party hears the slot is free (FS-NCC9J R21)")
	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": fromIdris})
	assertNoParty(t, idrisInbox, partyUpdateAction, "Idris: Kaelen joined Wren instead")

	// Idris's party of one has room again: the voided invite no longer holds a place
	rig.invited(t, idrisConn, "Ori", oriInbox)
}

// A name is found whatever its case and surrounding spaces, and so is naming
// yourself. FS-R82NV R12; Edge States "Name with different case or trailing spaces".
func TestPartyInvite_NameIgnoresCaseAndSpaces(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, _, kaelenInbox := rig.inHub(t, "Kaelen")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "  wREN "})
	self := awaitParty(t, wrenInbox, partyNoticeAction, "Wren")
	assert.Equal(t, "self", self.Payload["code"])

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": " kAELEN  "})
	awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
}

// pointerWait bounds how long a test waits for Redis to show what a script wrote.
const pointerWait = 2 * time.Second

// awaitPointer waits until key holds want with the party's full TTL.
func awaitPointer(t *testing.T, mini *miniredis.Miniredis, key, want string) {
	t.Helper()
	require.Eventually(t, func() bool {
		got, err := mini.Get(key)
		return err == nil && got == want && mini.TTL(key) == partystore.TTL
	}, pointerWait, 10*time.Millisecond, "%s should point at %s with the full TTL", key, want)
}

func partyKey(partyID string) string { return "{party}:p:" + partyID }

func pointerKey(playerID uuid.UUID) string { return "{party}:pl:" + playerID.String() }

// A party lives in Redis as it forms: the party itself, and each member's
// pointer to it, on the party's TTL. No key names a pod. FS-NCC9J R1;
// I-NCC9J-1 D3, D5.
func TestPartyState_InRedisAsThePartyForms(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")

	inviteID := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)
	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	update := awaitUpdateAbout(t, wrenInbox, kaelen.ID, "Wren")
	partyID, _ := update.Payload["party_id"].(string)

	assert.Equal(t, wren.ID.String(), rig.mini.HGet(partyKey(partyID), "leader"))
	assert.Equal(t, partystore.TTL, rig.mini.TTL(partyKey(partyID)))
	awaitPointer(t, rig.mini, pointerKey(wren.ID), partyID)
	awaitPointer(t, rig.mini, pointerKey(kaelen.ID), partyID)
}

// Every ten seconds the pod re-reads the parties it keeps, which puts them back
// on their TTL: a party lives while some pod holds one of its members. FS-NCC9J
// R4; I-NCC9J-1 D5.
func TestPartyCache_RefreshedEveryTenSeconds(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	sendParty(rig.server, wrenConn, partyCreateAction, map[string]interface{}{})
	formed := awaitUpdate(t, wrenInbox, "joined", wren.ID, "Wren")
	partyID, _ := formed.Payload["party_id"].(string)
	rig.tick() // Wren is held now: the arrival read
	awaitUpdate(t, wrenInbox, "sync", wren.ID, "Wren")

	rig.mini.FastForward(4 * time.Minute)
	rig.partyClock.advance(9 * time.Second)
	rig.tick()
	assert.Never(t, func() bool { return rig.mini.TTL(pointerKey(wren.ID)) == partystore.TTL }, 200*time.Millisecond, 10*time.Millisecond,
		"nine seconds on, nothing is re-read yet")

	rig.partyClock.advance(time.Second)
	rig.tick()
	awaitPointer(t, rig.mini, pointerKey(wren.ID), partyID)
	assert.Equal(t, partystore.TTL, rig.mini.TTL(partyKey(partyID)))
}

// A pod shutting down dissolves nothing: a party outlives any pod. Its members
// get no final update from it, and the party stays in Redis. FS-NCC9J Summary;
// ADR-0037; I-NCC9J-1 D5.
func TestPartyShutdown_ThePartyLivesOn(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	partyID, err := rig.mini.Get(pointerKey(wren.ID))
	require.NoError(t, err)

	rig.shutdown()
	select {
	case <-rig.server.PartiesClosed():
	case <-time.After(pointerWait):
		t.Fatal("the pod never closed its party registry")
	}

	assertNoParty(t, wrenInbox, partyUpdateAction, "Wren: nothing is dissolved")
	assert.True(t, rig.mini.Exists(partyKey(partyID)), "the party stays in Redis")
	assert.True(t, rig.mini.Exists(pointerKey(wren.ID)))
}

// An invite answers only to its own target: anyone else sending its id, to
// accept or to decline, is ignored, and the invite stays open for its target.
// FS-R82NV Edge States "Unauthorized".
func TestPartyInvite_AnsweredOnlyByItsTarget(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	_, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	inviteID := rig.invited(t, wrenConn, "Kaelen", kaelenInbox)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent

	sendParty(rig.server, idrisConn, partyDeclineAction, map[string]interface{}{"invite_id": inviteID})
	sendParty(rig.server, idrisConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	assertNoParty(t, wrenInbox, partyNoticeAction, "Wren: Idris cannot decline for Kaelen")
	assertNoParty(t, idrisInbox, partyUpdateAction, "Idris: not their invite")

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	awaitParty(t, kaelenInbox, partyUpdateAction, "Kaelen, the target, still can")
}

// At a cap of 3, the production default, a leader takes two members, and the next invite is
// refused party_full; every update carries size 3. FS-R82NV §Change: Party cap 3, match size its
// own setting S1 and its fourth acceptance row.
func TestPartyInvite_CapOfThree_TakesTwoMembersThenRefusesFull(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	idris, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	_, _, brannInbox := rig.inHub(t, "Brann")

	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	inviteID := rig.invited(t, wrenConn, "Idris", idrisInbox)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent
	sendParty(rig.server, idrisConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})

	full := awaitUpdateAbout(t, wrenInbox, idris.ID, "Wren, on Idris joining")
	assert.EqualValues(t, 3, full.Payload["size"], "size is the cap")
	assert.Len(t, full.Payload["members"], 3, "the leader and two members")
	assert.Equal(t, wren.ID.String(), full.Payload["leader_id"])

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Brann"})
	refused := awaitParty(t, wrenInbox, partyNoticeAction, "Wren, inviting a fourth")
	assert.Equal(t, "party_full", refused.Payload["code"])
	assertNoParty(t, brannInbox, partyInviteAction, "Brann: a full party sends no prompt")
}

// The first invite makes the inviter the leader of a party of one, and they are
// told so at once, like any other change, so their client shows a party before
// anyone answers. Both the prompt and the update carry the party's cap as size,
// for the client's "(<n>/<size>)". FS-R82NV R4, R13, R21, R32; I-R82NV-1 notes.
func TestPartyInvite_FirstInviteTellsTheNewLeader(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, _, kaelenInbox := rig.inHub(t, "Kaelen")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})
	invite := awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
	assert.EqualValues(t, 1, invite.Payload["member_count"])
	assert.EqualValues(t, 3, invite.Payload["size"], "the prompt shows the cap: (1/3)")

	formed := awaitParty(t, wrenInbox, partyUpdateAction, "Wren")
	assert.EqualValues(t, 3, formed.Payload["size"], "size is the cap, not the count; the count is len(members)")
	assert.Equal(t, wren.ID.String(), formed.Payload["leader_id"])
	assert.Equal(t, "joined", formed.Payload["reason"])
	assert.Equal(t, wren.ID.String(), formed.Payload["subject_id"], "the update is about the leader joining their own party")
	members, _ := formed.Payload["members"].([]map[string]interface{})
	require.Len(t, members, 1)
	assert.Equal(t, wren.ID.String(), members[0]["player_id"])
}

// stalled seats a member in the hub whose writer queue is full and never
// drained: anything sent to them now is refused, as for a client that stopped
// reading.
func (r *partyRig) stalled(t *testing.T, name string) *types.Player {
	t.Helper()

	conn := &websocket.Conn{}
	player := &types.Player{ID: uuid.New(), Username: name + "-account"}
	player.Character = r.characters.give(player.ID, "warrior", name, 3, 900)
	writer := registerTestConn(r.server, conn, player)
	for len(writer) < cap(writer) {
		writer <- types.Message{Action: "filler"}
	}
	r.hub.AddPlayerAt(player.ID, player.Character, "", 600, 600)
	r.server.setCurrentWorld(player, r.hub.ID)

	return player
}

// An invite that cannot reach its target is not kept: the inviter is told it
// was not delivered, no party is formed for it, and it holds no place, so the
// next invite goes out at once. FS-R82NV R10 (its notice, on this pod).
func TestPartyInvite_UndeliveredIsNotKept(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	rig.stalled(t, "Kaelen")
	_, _, idrisInbox := rig.inHub(t, "Idris")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})

	failed := awaitParty(t, wrenInbox, partyNoticeAction, "Wren")
	assert.Equal(t, "delivery_failed", failed.Payload["code"])
	assert.Equal(t, "Kaelen", failed.Payload["name"])
	assertNoParty(t, wrenInbox, partyUpdateAction, "Wren: no party formed for an invite nobody saw")

	// at size 2 a kept invite would fill the party; this one goes out
	rig.invited(t, wrenConn, "Idris", idrisInbox)
}

// Closing the party registry at shutdown does not stop the hub: it keeps
// routing for the rest of the drain, so runs still in play keep moving and
// readers never block on it. Party actions from then on are ignored: the pod is
// going. Code review 2026-11-01.
func TestPartyShutdown_HubKeepsRoutingPartiesClosed(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, _, kaelenInbox := rig.inHub(t, "Kaelen")

	rig.shutdown()
	select {
	case <-rig.server.PartiesClosed():
	case <-time.After(pointerWait):
		t.Fatal("the pod never closed its party registry")
	}

	sendChat(rig.server, wrenConn, "area", "still here")
	awaitChat(t, kaelenInbox, "Kaelen")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})
	assertNoParty(t, kaelenInbox, partyInviteAction, "Kaelen, invited by a closing pod")
	assertNoParty(t, wrenInbox, partyNoticeAction, "Wren, on a closing pod")
}

const (
	partyLeaveAction    = "party_leave"
	partyKickAction     = "party_kick"
	partyTransferAction = "party_transfer"
)

// awaitUpdate waits for the party_update with reason about subject, dropping
// any other update on the way.
func awaitUpdate(t *testing.T, inbox *startSoloInbox, reason string, subject uuid.UUID, who string) types.Message {
	t.Helper()
	for {
		update := awaitParty(t, inbox, partyUpdateAction, who)
		if update.Payload["reason"] == reason && update.Payload["subject_id"] == subject.String() {
			return update
		}
	}
}

// memberIDsOf are the player ids an update lists, in order.
func memberIDsOf(t *testing.T, update types.Message) []string {
	t.Helper()
	var ids []string
	for _, m := range listOf(t, update, "members") {
		id, _ := m["player_id"].(string)
		ids = append(ids, id)
	}
	return ids
}

// listOf is a list field of an update as maps, whether built on this pod or decoded from a
// letter another pod sent (FS-NCC9J R5).
func listOf(t *testing.T, update types.Message, field string) []map[string]interface{} {
	t.Helper()
	switch list := update.Payload[field].(type) {
	case []map[string]interface{}:
		return list
	case []interface{}:
		out := make([]map[string]interface{}, len(list))
		for i, item := range list {
			m, ok := item.(map[string]interface{})
			require.True(t, ok, "%s holds objects", field)
			out[i] = m
		}
		return out
	}
	t.Fatalf("%s is not a list: %T", field, update.Payload[field])
	return nil
}

// When the leader leaves, the earliest-joined member who remains leads at once.
// The party hears two updates: who left, then who leads. The leaver's last
// update is the party without them, about them. FS-R82NV R20, R21, R22.
func TestPartyLeave_LeaderLeaves_EarliestJoinedLeads(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	idris, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	rig.partied(t, wrenConn, wrenInbox, "Idris", idrisConn, idrisInbox)

	sendParty(rig.server, wrenConn, partyLeaveAction, map[string]interface{}{})

	final := awaitUpdate(t, wrenInbox, "left", wren.ID, "Wren")
	assert.Equal(t, []string{kaelen.ID.String(), idris.ID.String()}, memberIDsOf(t, final), "Wren's last update: the party without her")

	for who, inbox := range map[string]*startSoloInbox{"Kaelen": kaelenInbox, "Idris": idrisInbox} {
		left := awaitUpdate(t, inbox, "left", wren.ID, who)
		assert.Equal(t, []string{kaelen.ID.String(), idris.ID.String()}, memberIDsOf(t, left), "%s", who)
		led := awaitUpdate(t, inbox, "leader", kaelen.ID, who)
		assert.Equal(t, kaelen.ID.String(), led.Payload["leader_id"], "%s: Kaelen joined first, so Kaelen leads", who)
	}
	assertNoParty(t, wrenInbox, partyUpdateAction, "Wren, gone from the party")
}

// The last member leaving ends the party: its keys go, and an invite it
// had out answers an accept with party_gone instead of silence. FS-R82NV R5,
// R16, R20; I-R82NV-2 decision 3.
func TestPartyLeave_LastMemberEndsTheParty(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	_, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})
	invite := awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
	partyID, _ := invite.Payload["party_id"].(string)
	inviteID, _ := invite.Payload["invite_id"].(string)
	awaitPointer(t, rig.mini, pointerKey(wren.ID), partyID)

	sendParty(rig.server, wrenConn, partyLeaveAction, map[string]interface{}{})

	final := awaitUpdate(t, wrenInbox, "left", wren.ID, "Wren")
	assert.Empty(t, memberIDsOf(t, final), "nobody is left")
	assert.False(t, rig.mini.Exists(partyKey(partyID)), "the party is gone")
	assert.False(t, rig.mini.Exists(pointerKey(wren.ID)), "so is Wren's pointer")

	sendParty(rig.server, kaelenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})
	gone := awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen")
	assert.Equal(t, "party_gone", gone.Payload["code"])
	assertNoParty(t, kaelenInbox, partyUpdateAction, "Kaelen: there is no party to join")
}

// A member who leaves a party that goes on loses only their own pointer; the
// party, and the rest's pointers, stay. FS-NCC9J R1, R16; FS-R82NV R20.
func TestPartyLeave_MemberLeaves_OnlyTheirPointerGoes(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	partyID, err := rig.mini.Get(pointerKey(kaelen.ID))
	require.NoError(t, err)

	sendParty(rig.server, kaelenConn, partyLeaveAction, map[string]interface{}{})

	left := awaitUpdate(t, wrenInbox, "left", kaelen.ID, "Wren")
	assert.Equal(t, []string{wren.ID.String()}, memberIDsOf(t, left))
	assert.Equal(t, wren.ID.String(), left.Payload["leader_id"], "a member leaving passes no lead")
	assert.False(t, rig.mini.Exists(pointerKey(kaelen.ID)), "Kaelen's pointer goes")
	assert.True(t, rig.mini.Exists(partyKey(partyID)), "the party stays")
	assert.True(t, rig.mini.Exists(pointerKey(wren.ID)), "Wren's stays")
}

// The leader kicks a member: they are out, told so in their last update, and
// stay where they stand; everyone left hears who was kicked. FS-R82NV R19, R21.
func TestPartyKick_LeaderKicksAMember(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	idris, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	rig.partied(t, wrenConn, wrenInbox, "Idris", idrisConn, idrisInbox)

	sendParty(rig.server, wrenConn, partyKickAction, map[string]interface{}{"target_id": kaelen.ID.String()})

	final := awaitUpdate(t, kaelenInbox, "kicked", kaelen.ID, "Kaelen")
	assert.Equal(t, []string{wren.ID.String(), idris.ID.String()}, memberIDsOf(t, final), "Kaelen's last update: the party without him")
	for who, inbox := range map[string]*startSoloInbox{"Wren": wrenInbox, "Idris": idrisInbox} {
		kicked := awaitUpdate(t, inbox, "kicked", kaelen.ID, who)
		assert.Equal(t, []string{wren.ID.String(), idris.ID.String()}, memberIDsOf(t, kicked), "%s", who)
		assert.Equal(t, wren.ID.String(), kicked.Payload["leader_id"], "%s", who)
	}
	hub, _ := rig.server.HubSession()
	assert.True(t, hub.HasPlayer(kaelen.ID), "a kicked member stays where they stand")
}

// The leader hands the lead to a member; everyone hears who leads now.
// FS-R82NV R19.
func TestPartyTransfer_LeaderHandsTheLead(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)

	sendParty(rig.server, wrenConn, partyTransferAction, map[string]interface{}{"target_id": kaelen.ID.String()})

	for who, inbox := range map[string]*startSoloInbox{"Wren": wrenInbox, "Kaelen": kaelenInbox} {
		led := awaitUpdate(t, inbox, "leader", kaelen.ID, who)
		assert.Equal(t, kaelen.ID.String(), led.Payload["leader_id"], "%s", who)
		assert.Equal(t, []string{wren.ID.String(), kaelen.ID.String()}, memberIDsOf(t, led), "%s: nobody leaves", who)
	}
}

// Every refusal of leave, kick and transfer, each a party_notice by code to the
// sender; a leader naming themselves is ignored. FS-R82NV R19, R20; Edge States
// "Empty", "Unauthorized"; I-R82NV-2 decision 4.
func TestPartyMembership_Refusals(t *testing.T) {
	tests := []struct {
		name string
		// arrange forms Wren (leader) + Kaelen and returns who sends what
		arrange func(r *partyRig, wren, kaelen, idris *types.Player) (sender *websocket.Conn, inbox *startSoloInbox, action string, payload map[string]interface{})
		// "" means nothing comes back at all
		wantCode string
	}{
		{
			name: "leave with no party",
			arrange: func(r *partyRig, _, _, idris *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[idris.ID], r.inboxes[idris.ID], partyLeaveAction, map[string]interface{}{}
			},
			wantCode: "not_member",
		},
		{
			name: "kick by a member who does not lead",
			arrange: func(r *partyRig, wren, kaelen, _ *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[kaelen.ID], r.inboxes[kaelen.ID], partyKickAction, map[string]interface{}{"target_id": wren.ID.String()}
			},
			wantCode: "not_leader",
		},
		{
			name: "transfer by a member who does not lead",
			arrange: func(r *partyRig, wren, kaelen, _ *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[kaelen.ID], r.inboxes[kaelen.ID], partyTransferAction, map[string]interface{}{"target_id": kaelen.ID.String()}
			},
			wantCode: "not_leader",
		},
		{
			name: "kick by a player with no party",
			arrange: func(r *partyRig, _, kaelen, idris *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[idris.ID], r.inboxes[idris.ID], partyKickAction, map[string]interface{}{"target_id": kaelen.ID.String()}
			},
			wantCode: "not_leader",
		},
		{
			name: "kick a player outside the party",
			arrange: func(r *partyRig, wren, _, idris *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[wren.ID], r.inboxes[wren.ID], partyKickAction, map[string]interface{}{"target_id": idris.ID.String()}
			},
			wantCode: "not_member",
		},
		{
			name: "transfer to a player outside the party",
			arrange: func(r *partyRig, wren, _, idris *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[wren.ID], r.inboxes[wren.ID], partyTransferAction, map[string]interface{}{"target_id": idris.ID.String()}
			},
			wantCode: "not_member",
		},
		{
			name: "kick a target that is no player id",
			arrange: func(r *partyRig, wren, _, _ *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[wren.ID], r.inboxes[wren.ID], partyKickAction, map[string]interface{}{"target_id": "nobody"}
			},
			wantCode: "not_member",
		},
		{
			name: "the leader kicking themselves is ignored",
			arrange: func(r *partyRig, wren, _, _ *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[wren.ID], r.inboxes[wren.ID], partyKickAction, map[string]interface{}{"target_id": wren.ID.String()}
			},
		},
		{
			name: "the leader handing the lead to themselves is ignored",
			arrange: func(r *partyRig, wren, _, _ *types.Player) (*websocket.Conn, *startSoloInbox, string, map[string]interface{}) {
				return r.conns[wren.ID], r.inboxes[wren.ID], partyTransferAction, map[string]interface{}{"target_id": wren.ID.String()}
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newPartyRig(t)
			wren, wrenConn, wrenInbox := rig.inHubTracked(t, "Wren")
			kaelen, kaelenConn, kaelenInbox := rig.inHubTracked(t, "Kaelen")
			idris, _, _ := rig.inHubTracked(t, "Idris")
			rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)

			conn, inbox, action, payload := tt.arrange(rig, wren, kaelen, idris)
			sendParty(rig.server, conn, action, payload)

			if tt.wantCode == "" {
				assertNoParty(t, inbox, partyNoticeAction, "the sender")
				assertNoParty(t, inbox, partyUpdateAction, "the sender: nothing changed")
				return
			}
			refused := awaitParty(t, inbox, partyNoticeAction, "the sender")
			assert.Equal(t, tt.wantCode, refused.Payload["code"])
			assertNoParty(t, wrenInbox, partyUpdateAction, "Wren: nothing changed")
		})
	}
}

// A kick and a leave of the same member arrive together: the first wins, the
// second finds no such member. FS-R82NV Edge States "Concurrent".
func TestPartyKickAndLeave_FirstWinsSecondNotMember(t *testing.T) {
	rig := newPartyRig(t)
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)

	sendParty(rig.server, wrenConn, partyKickAction, map[string]interface{}{"target_id": kaelen.ID.String()})
	sendParty(rig.server, kaelenConn, partyLeaveAction, map[string]interface{}{})

	awaitUpdate(t, kaelenInbox, "kicked", kaelen.ID, "Kaelen")
	late := awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen")
	assert.Equal(t, "not_member", late.Payload["code"], "the leave came second: Kaelen is no longer a member")
}

// An invite is the party's, not the inviter's: after the lead passes it still
// stands, and its answer goes to whoever leads now. I-R82NV-2 decision 2.
func TestPartyInvite_AnswerGoesToTheCurrentLeader(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	_, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, kaelenConn, kaelenInbox := rig.inHub(t, "Kaelen")
	_, idrisConn, idrisInbox := rig.inHub(t, "Idris")
	rig.partied(t, wrenConn, wrenInbox, "Kaelen", kaelenConn, kaelenInbox)
	inviteID := rig.invited(t, wrenConn, "Idris", idrisInbox)
	awaitParty(t, wrenInbox, partyNoticeAction, "Wren") // sent
	sendParty(rig.server, wrenConn, partyTransferAction, map[string]interface{}{"target_id": kaelen.ID.String()})
	awaitUpdate(t, kaelenInbox, "leader", kaelen.ID, "Kaelen")

	sendParty(rig.server, idrisConn, partyDeclineAction, map[string]interface{}{"invite_id": inviteID})

	declined := awaitParty(t, kaelenInbox, partyNoticeAction, "Kaelen, who leads now")
	assert.Equal(t, "declined", declined.Payload["code"])
	assert.Equal(t, "Idris", declined.Payload["name"])
	assertNoParty(t, wrenInbox, partyNoticeAction, "Wren, who no longer leads")
}

const partyCreateAction = "party_create"

// A player with no party creates one with no invite: a party of one they lead,
// told at once, kept in Redis like any other. FS-NCC9J R15; FS-R82NV R4a.
func TestPartyCreate_FormsAPartyOfOne(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")

	sendParty(rig.server, wrenConn, partyCreateAction, map[string]interface{}{})

	formed := awaitUpdate(t, wrenInbox, "joined", wren.ID, "Wren")
	assert.Equal(t, wren.ID.String(), formed.Payload["leader_id"])
	assert.Equal(t, []string{wren.ID.String()}, memberIDsOf(t, formed))
	partyID, _ := formed.Payload["party_id"].(string)
	assert.Equal(t, wren.ID.String(), rig.mini.HGet(partyKey(partyID), "leader"))
	awaitPointer(t, rig.mini, pointerKey(wren.ID), partyID)
	assertNoParty(t, wrenInbox, partyNoticeAction, "Wren: a create succeeds without a notice")
}

// Create is refused, by code, in FS-NCC9J R15's order: in a run, already in a
// party, queued for the Spire. Rows meeting more than one prove the earliest
// wins. Nothing is formed. FS-NCC9J R15.
func TestPartyCreate_Refusals_InOrder(t *testing.T) {
	tests := []struct {
		name     string
		arrange  func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox)
		wantCode string
	}{
		{
			// nobody forms a party inside the tower (FS-NCC9J R15 amended)
			name: "in a run, though in a party and queued too",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox) {
				wren, conn, inbox := r.inHub(t, "Wren")
				sendParty(r.server, conn, partyCreateAction, map[string]interface{}{})
				awaitUpdate(t, inbox, "joined", wren.ID, "Wren")
				r.queued(t, wren)
				r.intoRun(t, wren)
				return conn, inbox
			},
			wantCode: "locked",
		},
		{
			name: "in a run",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox) {
				_, conn, inbox := r.inRun(t, "Wren")
				return conn, inbox
			},
			wantCode: "locked",
		},
		{
			name: "already in a party, though queued too",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox) {
				wren, conn, inbox := r.inHub(t, "Wren")
				sendParty(r.server, conn, partyCreateAction, map[string]interface{}{})
				awaitUpdate(t, inbox, "joined", wren.ID, "Wren")
				r.queued(t, wren)
				return conn, inbox
			},
			wantCode: "already_in_party",
		},
		{
			name: "queued for the Spire",
			arrange: func(t *testing.T, r *partyRig) (*websocket.Conn, *startSoloInbox) {
				wren, conn, inbox := r.inHub(t, "Wren")
				r.queued(t, wren)
				return conn, inbox
			},
			wantCode: "queued",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newPartyRig(t)
			conn, inbox := tt.arrange(t, rig)

			sendParty(rig.server, conn, partyCreateAction, map[string]interface{}{})

			refused := awaitParty(t, inbox, partyNoticeAction, "Wren")
			assert.Equal(t, tt.wantCode, refused.Payload["code"])
			assertNoParty(t, inbox, partyUpdateAction, "Wren: nothing formed")
		})
	}
}

// A party made by create is a party like any other: its leader invites, and
// their leave ends it. FS-R82NV R4a; Edge States "Create while…".
func TestPartyCreate_ThePartyInvitesAndEnds(t *testing.T) {
	rig := newPartyRig(t)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	kaelen, _, kaelenInbox := rig.inHub(t, "Kaelen")
	sendParty(rig.server, wrenConn, partyCreateAction, map[string]interface{}{})
	formed := awaitUpdate(t, wrenInbox, "joined", wren.ID, "Wren")

	sendParty(rig.server, wrenConn, partyInviteAction, map[string]interface{}{"name": "Kaelen"})
	invite := awaitParty(t, kaelenInbox, partyInviteAction, "Kaelen")
	assert.Equal(t, formed.Payload["party_id"], invite.Payload["party_id"], "the invite is the created party's")
	invited := awaitUpdate(t, wrenInbox, "invited", kaelen.ID, "Wren")
	assert.Len(t, listOf(t, invited, "reserved"), 1, "the party already stood: no second joined, only Kaelen's reserved slot (FS-NCC9J R21)")

	sendParty(rig.server, wrenConn, partyLeaveAction, map[string]interface{}{})
	final := awaitUpdate(t, wrenInbox, "left", wren.ID, "Wren")
	assert.Empty(t, memberIDsOf(t, final), "the leader's leave ends a party of one")
}

// newPresentPartyRig is a party rig whose presence lands on its miniredis too.
func newPresentPartyRig(t *testing.T) (*partyRig, *miniredis.Miniredis) {
	t.Helper()
	rig := newPartyRigOn(t, func(client redis.UniversalClient) []Option {
		return []Option{WithPresence(partypresence.NewRedis(client))}
	})
	return rig, rig.mini
}

// awaitPresence waits until name's presence key names pod (or, with pod "", is gone).
func awaitPresence(t *testing.T, mini *miniredis.Miniredis, name, pod string) {
	t.Helper()
	key := "presence:name:" + strings.ToLower(name)
	require.Eventually(t, func() bool {
		if pod == "" {
			return !mini.Exists(key)
		}
		return mini.HGet(key, "pod_id") == pod && mini.TTL(key) == partypresence.TTL
	}, pointerWait, 10*time.Millisecond, "presence of %s should be %q", name, pod)
}

// A player is present in any world this pod holds them in: the key appears within a tick of being
// seated, follows them into a field with their world, is refreshed every ten seconds while they
// stay, stays while they are within the reconnect grace, and goes within a tick of the pod letting
// them go. FS-NCC9J R7; I-R82NV-3 decision 1.
func TestPresence_FollowsThePlayerAcrossWorlds(t *testing.T) {
	rig, mini := newPresentPartyRig(t)
	wren, wrenConn, _ := rig.inHub(t, "Wren")

	rig.tick()
	awaitPresence(t, mini, "Wren", testPodID)
	assert.Equal(t, wren.ID.String(), mini.HGet("presence:name:wren", "player_id"))
	assert.Equal(t, "hub", mini.HGet("presence:id:"+wren.ID.String(), "world"))

	mini.FastForward(20 * time.Second)
	rig.partyClock.advance(10 * time.Second)
	rig.tick()
	awaitPresence(t, mini, "Wren", testPodID) // full TTL again

	rig.hub.RemovePlayer(wren.ID.String())
	rig.meadows.AddPlayerAt(wren.ID, wren.Character, "", 200, 200)
	rig.server.setCurrentWorld(wren, rig.meadows.ID)
	rig.tick()
	require.Eventually(t, func() bool { return mini.HGet("presence:name:wren", "world") == "field" },
		pointerWait, 10*time.Millisecond, "Wren's presence follows into the field")

	_, _, held := rig.server.holdForReconnect(wrenConn)
	require.True(t, held)
	rig.tick()
	assert.Never(t, func() bool { return !mini.Exists("presence:name:wren") }, 200*time.Millisecond, 10*time.Millisecond,
		"within the reconnect grace Wren stays present")

	rig.server.mu.Lock()
	delete(rig.server.players, wren.ID)
	rig.server.mu.Unlock()
	rig.tick()
	awaitPresence(t, mini, "Wren", "")
	assert.False(t, mini.Exists("presence:id:"+wren.ID.String()))
}

// A player in a run is present too, with world run, so a teammate's invite or party update can
// find them there (FS-NCC9J R7; AC "Presence holds players in fields and runs").
func TestPresence_HoldsPlayersInARun(t *testing.T) {
	rig, mini := newPresentPartyRig(t)
	wren, _, _ := rig.inRun(t, "Wren")

	rig.tick()

	awaitPresence(t, mini, "Wren", testPodID)
	assert.Equal(t, "run", mini.HGet("presence:id:"+wren.ID.String(), "world"))
}

// A pod that stops refreshing leaves no one findable for long: its seats lapse within 30 s.
// One shutting down gracefully unseats everyone at once. FS-NCC9J R7.
func TestPresence_LapsesWithoutRefreshAndGoesAtShutdown(t *testing.T) {
	rig, mini := newPresentPartyRig(t)
	rig.inHub(t, "Wren")
	rig.inHub(t, "Kaelen")
	rig.tick()
	awaitPresence(t, mini, "Wren", testPodID)

	mini.FastForward(partypresence.TTL + time.Second)
	assert.False(t, mini.Exists("presence:name:wren"), "no refresh, no seat")

	rig.partyClock.advance(partyRefreshInterval)
	rig.tick()
	awaitPresence(t, mini, "Kaelen", testPodID)

	rig.shutdown()
	awaitPresence(t, mini, "Kaelen", "")
	awaitPresence(t, mini, "Wren", "")
}

// stopWorlds shuts down every world server runs, once its context is cancelled (cleanups run last
// registered first): a cancelled server leaves its hub's and fields' game loops ticking, and a
// package of party tests otherwise piles them up until later tests time out.
func stopWorlds(server *Server) {
	if server == nil {
		return
	}
	server.mu.RLock()
	worlds := make([]*game.Session, 0, len(server.sessions))
	for _, world := range server.sessions {
		worlds = append(worlds, world)
	}
	server.mu.RUnlock()
	for _, world := range worlds {
		world.Shutdown()
	}
}

// FS-KHVYR §E R23–R24, for FS-4X983 R32–R33: each member entry carries the race, gender and
// appearance of the character the member joined with, so party busts draw them with their own
// choices; none of the three without a race, and never the race bonus.

// orcFemale is an Orc female with picks 2/3/2 and a race bonus, which never reaches the party.
func orcFemale(c *types.CharacterInPlay) {
	c.Race, c.Gender = "orc", "female"
	c.Appearance = types.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2}
	c.RaceBonus = types.RaceBonus{Strength: 2, Vitality: 1}
}

// humanMale is a Human male with picks 0/0/0: real picks, sent as zeros.
func humanMale(c *types.CharacterInPlay) {
	c.Race, c.Gender = "human", "male"
	c.RaceBonus = types.RaceBonus{Intelligence: 1}
}

// choicesOnTheWire are the members' race, gender and appearance keys as the client reads them, by
// name: nil for a member who must send none of the three.
var choicesOnTheWire = map[string]map[string]interface{}{
	"Grusha": {"race": "orc", "gender": "female", "appearance": map[string]interface{}{"hairstyle": 2.0, "hair_colour": 3.0, "skin_shade": 2.0}},
	"Aldric": {"race": "human", "gender": "male", "appearance": map[string]interface{}{"hairstyle": 0.0, "hair_colour": 0.0, "skin_shade": 0.0}},
	"Wren":   nil,
}

// membersOnTheWire are an update's member entries as the client reads them, by name: the update
// encoded as JSON, whichever pod built it.
func membersOnTheWire(t *testing.T, update types.Message) map[string]map[string]interface{} {
	t.Helper()
	raw, err := json.Marshal(update.Payload["members"])
	require.NoError(t, err)
	var members []map[string]interface{}
	require.NoError(t, json.Unmarshal(raw, &members))
	out := make(map[string]map[string]interface{}, len(members))
	for _, m := range members {
		name, _ := m["name"].(string)
		out[name] = m
	}
	return out
}

// assertChoices checks every member entry of update against choicesOnTheWire: the three keys as
// wanted, or none of them at all (never null, empty or zero), and no race bonus on anyone.
func assertChoices(t *testing.T, update types.Message, who string) {
	t.Helper()
	members := membersOnTheWire(t, update)
	require.NotEmpty(t, members, who)
	for name, m := range members {
		want, known := choicesOnTheWire[name]
		require.True(t, known, "%s: %s has choices to check", who, name)
		for _, key := range []string{"race", "gender", "appearance"} {
			if want == nil {
				assert.NotContains(t, m, key, "%s: %s's character has no race: no %s", who, name, key)
				continue
			}
			assert.Equal(t, want[key], m[key], "%s: %s's %s", who, name, key)
		}
		assert.NotContains(t, m, "race_bonus", "%s: %s", who, name)
		for _, key := range []string{"player_id", "name", "class", "joined_at", "where", "pod_id", "online"} {
			assert.Contains(t, m, key, "%s: %s still lists %s", who, name, key)
		}
	}
}

// An Orc female (2/3/2) leads a Human male (0/0/0) and a member whose character has no race, all
// on one pod: every member's update lists each with the race, gender and appearance of the
// character they joined with, the Human's appearance as zeros, the raceless member with none of
// the three keys, and nobody's race bonus.
func TestPartyUpdate_SamePod_EachMemberWithTheirOwnChoices(t *testing.T) {
	rig := newPartyRig(t, WithPartySize(3))
	_, grushaConn, grushaInbox := rig.seatedAs(t, "Grusha", orcFemale, rig.hub, 600, 600)
	_, aldricConn, aldricInbox := rig.seatedAs(t, "Aldric", humanMale, rig.hub, 600, 600)
	wren, wrenConn, wrenInbox := rig.inHub(t, "Wren")
	rig.partied(t, grushaConn, grushaInbox, "Aldric", aldricConn, aldricInbox)

	inviteID := rig.invited(t, grushaConn, "Wren", wrenInbox)
	sendParty(rig.server, wrenConn, partyAcceptAction, map[string]interface{}{"invite_id": inviteID})

	for who, inbox := range map[string]*startSoloInbox{"Grusha": grushaInbox, "Aldric": aldricInbox, "Wren": wrenInbox} {
		update := awaitUpdate(t, inbox, "joined", wren.ID, who)
		require.Len(t, membersOnTheWire(t, update), 3, who)
		assertChoices(t, update, who)
	}
}
