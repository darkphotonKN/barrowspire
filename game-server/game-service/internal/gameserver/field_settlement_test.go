package gameserver

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/DATA-DOG/go-sqlmock"
	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	itemspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonoutbox "github.com/darkphotonKN/barrowspire-server/common/outbox"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// FS-X2F2H §F R38–R42, R49; §B R16; Acceptance Criteria 9–11; Edge States
// "Leave races", "Disconnect while fallen". I-X2F2H-6.
//
// The rig settles through the real game service, writing to an outbox that
// keeps every row, so a test reads exactly what the relay would carry.

// outboxRows keeps every row the match-end write records, in order, with the
// transaction it was written in.
type outboxRows struct {
	mu   sync.Mutex
	rows []outboxRow
}

type outboxRow struct {
	tx     *sqlx.Tx
	params commonoutbox.OutboxParams
}

func (o *outboxRows) CreateOutboxTx(_ context.Context, tx *sqlx.Tx, params commonoutbox.OutboxParams) error {
	o.mu.Lock()
	defer o.mu.Unlock()

	o.rows = append(o.rows, outboxRow{tx: tx, params: params})
	return nil
}

func (o *outboxRows) all() []outboxRow {
	o.mu.Lock()
	defer o.mu.Unlock()

	return append([]outboxRow(nil), o.rows...)
}

// settledPair is one visit's two rows, decoded, after checking they are
// exactly one items.extracted then one match.ended in one transaction.
func settledPair(t *testing.T, rows []outboxRow) (*pb.ItemsExtractedEvent, *pb.MatchEndedEvent) {
	t.Helper()

	require.Len(t, rows, 2, "one visit settles as exactly two rows")
	assert.Equal(t, commonconstants.ItemsExtracted, rows[0].params.RoutingKey)
	assert.Equal(t, commonconstants.GameMatchEnded, rows[1].params.RoutingKey)
	assert.Same(t, rows[0].tx, rows[1].tx, "both rows in one transaction")

	extracted := &pb.ItemsExtractedEvent{}
	require.NoError(t, proto.Unmarshal(rows[0].params.Payload, extracted))
	ended := &pb.MatchEndedEvent{}
	require.NoError(t, proto.Unmarshal(rows[1].params.Payload, ended))
	return extracted, ended
}

// committingDB lets enough transactions begin and commit for one test's visits.
func committingDB(t *testing.T) game.TxBeginner {
	t.Helper()

	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	mock.MatchExpectationsInOrder(false)
	for range 8 {
		mock.ExpectBegin()
		mock.ExpectCommit()
	}
	return sqlx.NewDb(db, "postgres")
}

// meadowsSword is the stored instance of the sword meadowsLoadout equips.
var meadowsSword = uuid.New()

// meadowsLoadout is what items-service says Wren has equipped: a sword she
// can wear.
func meadowsLoadout() *loadoutItems {
	return &loadoutItems{loadout: &itemspb.GetLoadoutWithItemsResponse{
		Weapon: &itemspb.ItemInstance{Id: meadowsSword.String(), TemplateId: uuid.NewString(), ItemType: "weapon", Name: "Seax", RequiredLevel: 1},
	}}
}

// newSettlingRig is a field rig whose visits settle to an outbox.
func newSettlingRig(t *testing.T) (*fieldRig, *outboxRows) {
	t.Helper()

	rig := newFieldRig(t, meadowsLoadout())
	outbox := &outboxRows{}
	rig.server.visitSettler = game.NewService(committingDB(t), outbox, noWake{}, game.SettlementRetry{Lifetime: t.Context(), First: time.Millisecond, Max: time.Millisecond, AttemptTimeout: time.Second}, nil)
	return rig, outbox
}

// A server is built settling visits through the publisher it is handed, and
// through the log alone without one. R39.
func TestNewServer_SettlesVisitsThroughTheGivenPublisher(t *testing.T) {
	publisher := game.NewService(committingDB(t), &outboxRows{}, noWake{}, game.SettlementRetry{Lifetime: t.Context(), First: time.Millisecond, Max: time.Millisecond, AttemptTimeout: time.Second}, nil)

	assert.Same(t, publisher, bootedServer(t, WithVisitSettler(publisher)).visitSettler)
	assert.Equal(t, logVisitSettler{}, bootedServer(t).visitSettler)
}

// leave_field writes one items.extracted and one match.ended, in one
// transaction, under the visit's own id: the returned result, in a field.
// R39–R41, R43; AC 9.
func TestLeaveField_SettlesThroughTheOutbox(t *testing.T) {
	rig, outbox := newSettlingRig(t)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)
	rig.walkToEntrance(t, wren, conn)

	sendAction(rig.server, conn, constants.ActionLeaveField)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered)
	require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))

	extracted, ended := settledPair(t, outbox.all())

	assert.Equal(t, commonconstants.WorldTypeField, ended.GetWorldType())
	visitID := ended.GetSessionId()
	assert.NotEqual(t, rig.meadows.ID.String(), visitID, "the visit's own id, never the channel's")
	assert.Equal(t, visitID, extracted.GetSessionId())
	require.Len(t, ended.GetPlayers(), 1)
	result := ended.GetPlayers()[0]
	assert.Equal(t, wren.ID.String(), result.GetMemberId())
	assert.Equal(t, wren.Character.ID.String(), result.GetCharacterId())
	assert.NotEmpty(t, result.GetUsername())
	assert.False(t, result.GetWin())
	assert.False(t, result.GetEscape())
	assert.Equal(t, int32(1), result.GetFinalPosition())
	assert.Zero(t, result.GetExperienceGained(), "no kills, no experience")
	assert.False(t, ended.GetMatchEndedAt().AsTime().Before(ended.GetMatchStartedAt().AsTime()))

	require.Len(t, extracted.GetPlayerItems(), 1)
	items := extracted.GetPlayerItems()[0]
	assert.Equal(t, wren.ID.String(), items.GetMemberId())
	assert.Equal(t, wren.Character.ID.String(), items.GetCharacterId(), "the visit's character in play (FS-50MTX R30)")
	require.NotNil(t, items.GetEquipment(), "equipment is never nil")
	assert.Equal(t, meadowsSword.String(), items.GetEquipment().GetWeapon().GetInstanceId(), "the worn sword, as stored")
}

// Every other way out of a field writes the same pair, once. R17–R19, R49;
// AC 10.
func TestLeavingAFieldAnyWay_SettlesOnePair(t *testing.T) {
	tests := []struct {
		name  string
		leave func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox)
	}{
		{
			name: "disconnect",
			leave: func(t *testing.T, rig *fieldRig, _ *types.Player, conn *websocket.Conn, _ *startSoloInbox) {
				rig.server.handleReadError(conn, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
			},
		},
		{
			name: "leave_hub",
			leave: func(t *testing.T, rig *fieldRig, _ *types.Player, conn *websocket.Conn, inbox *startSoloInbox) {
				sendAction(rig.server, conn, constants.ActionLeaveHub)
				_, answered := inbox.await(string(constants.ActionWorldLeft), string(constants.ActionLeaveHub))
				require.True(t, answered)
			},
		},
		{
			name: "enter_hub",
			leave: func(t *testing.T, rig *fieldRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox) {
				sendEnterHub(rig.server, conn, map[string]interface{}{"characterId": wren.Character.ID.String()})
				_, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterHub))
				require.True(t, answered)
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig, outbox := newSettlingRig(t)
			serverSide, _ := wsPair(t)
			wren, conn, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
			rig.enterMeadows(t, wren, conn, inbox)

			tt.leave(t, rig, wren, conn, inbox)

			_, ended := settledPair(t, outbox.all())
			assert.Equal(t, commonconstants.WorldTypeField, ended.GetWorldType())
			assert.Equal(t, wren.ID.String(), ended.GetPlayers()[0].GetMemberId())
		})
	}
}

// A leave racing a disconnect writes one pair, never two. R49; AC 10 (-race).
func TestLeaveField_RacingADisconnect_WritesOnePair(t *testing.T) {
	for range 5 {
		rig, outbox := newSettlingRig(t)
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
			return !rig.meadows.HasPlayer(wren.ID) && len(outbox.all()) >= 2
		}, startSoloSettle, 10*time.Millisecond, "the visit never settled")
		// the message hub may still be finishing the leave
		time.Sleep(50 * time.Millisecond)

		settledPair(t, outbox.all())
	}
}

// Two visits by one character settle under two ids, so character-service
// grants both. R42; AC 11.
func TestTwoVisits_SettleUnderTwoIDs(t *testing.T) {
	rig, outbox := newSettlingRig(t)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")

	for range 2 {
		rig.enterMeadows(t, wren, conn, inbox)
		rig.walkToEntrance(t, wren, conn)
		sendAction(rig.server, conn, constants.ActionLeaveField)
		_, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
		require.True(t, answered)

		// home at the gate's arrival point: set back down on the gate
		rig.hub.RemovePlayer(wren.ID.String())
		rig.hub.AddPlayerAt(wren.ID, recordOf(t, rig.server, wren.ID).Character, "", 1960, 360)
	}

	rows := outbox.all()
	require.Len(t, rows, 4, "two visits, two pairs")
	_, first := settledPair(t, rows[:2])
	_, second := settledPair(t, rows[2:])
	assert.NotEqual(t, first.GetSessionId(), second.GetSessionId())
}

// The hub seats a returning player at the level the visit left them, before
// character-service has heard of it. R16; AC 11.
func TestComingHome_TheHubShowsTheNewLevel(t *testing.T) {
	rig, _ := newSettlingRig(t)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)

	visit, ended := rig.meadows.EndVisit(wren.ID)
	require.True(t, ended)
	visit.Level, visit.Experience = 6, 2600

	_, err := rig.server.comeHome(context.Background(), rig.meadows.ID, rig.meadows, visit)
	require.NoError(t, err)

	body := bodyIn(rig.hub, wren.ID)
	require.NotNil(t, body)
	sc, ok := body.GetComponent(ecs.ComponentTypeStats)
	require.True(t, ok)
	assert.Equal(t, 6, sc.(*components.StatsComponent).Level, "the hub body is at the new level")
	assert.Equal(t, 6, recordOf(t, rig.server, wren.ID).Character.Level)
	assert.Equal(t, int64(2600), recordOf(t, rig.server, wren.ID).Character.Experience)
}

// A loadout read that comes back with nothing is refused as unreadable: a bare
// body would settle as an empty loadout and clear every stored slot. R10, D27.
func TestEnterField_NoLoadout_RefusedAsUnreadable(t *testing.T) {
	rig := newFieldRig(t, &loadoutItems{loadout: nil})
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.awaitAtMeadowsGate(t, wren)

	sendEnterField(rig.server, conn, meadowsField)

	assertRefused(t, inbox, constants.ActionEnterField, "loadout_unavailable")
	assert.False(t, rig.meadows.HasPlayer(wren.ID))
	assert.True(t, rig.hub.HasPlayer(wren.ID), "still in the hub")
}

// A leave_field that cannot bring its member home is refused not_in_field, the
// reason that is true of them, never not_in_hub. R14, R60.
func TestComingHome_NoHomeToComeTo_RefusedNotInField(t *testing.T) {
	tests := []struct {
		name   string
		noHome func(rig *fieldRig, wren *types.Player)
	}{
		{"off record", func(rig *fieldRig, wren *types.Player) {
			rig.server.mu.Lock()
			delete(rig.server.players, wren.ID)
			rig.server.mu.Unlock()
		}},
		{"no hub", func(rig *fieldRig, _ *types.Player) {
			rig.server.mu.Lock()
			delete(rig.server.sessions, rig.server.hubSessionID)
			rig.server.mu.Unlock()
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newFieldRig(t, &MockItemsClient{})
			wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
			rig.enterMeadows(t, wren, conn, inbox)
			visit, ended := rig.meadows.EndVisit(wren.ID)
			require.True(t, ended)
			tt.noHome(rig, wren)

			_, err := rig.server.comeHome(context.Background(), rig.meadows.ID, rig.meadows, visit)

			require.Error(t, err)
			reason, _ := fieldRefusal(err)
			assert.Equal(t, "not_in_field", reason)
		})
	}
}

// failingSettler is a settlement whose outbox write always fails.
type failingSettler struct{}

func (failingSettler) PublishFieldVisit(context.Context, game.FieldJourney) error {
	return errors.New("outbox unreachable")
}

// A visit whose write failed earned nothing that survives the next load, so the
// hub keeps the level and experience from before it. R16, R50.
func TestComingHome_ASettlementThatFailed_KeepsThePreVisitLevel(t *testing.T) {
	rig := newFieldRig(t, meadowsLoadout())
	rig.server.visitSettler = failingSettler{}
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterMeadows(t, wren, conn, inbox)

	visit, ended := rig.meadows.EndVisit(wren.ID)
	require.True(t, ended)
	visit.Level, visit.Experience = 6, 2600

	_, err := rig.server.comeHome(context.Background(), rig.meadows.ID, rig.meadows, visit)
	require.NoError(t, err, "a failed write still brings them home")

	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, 3, record.Character.Level, "the record keeps the pre-visit level")
	assert.Equal(t, int64(900), record.Character.Experience, "and experience")
	body := bodyIn(rig.hub, wren.ID)
	require.NotNil(t, body)
	sc, _ := body.GetComponent(ecs.ComponentTypeStats)
	assert.Equal(t, 3, sc.(*components.StatsComponent).Level, "the hub body is at the pre-visit level")
}

// noWake is an outbox waker for tests that do not look at wakes.
type noWake struct{}

func (noWake) Wake() {}

// FS-JMQ16 §B R10; §C R14–R17; D9, D10, D20, D21; Acceptance Criteria
// "Journey", "Crossing" (races); Edge States "Disconnect mid-crossing",
// "`leave_hub` mid-crossing". I-JMQ16-2.

// A journey hub → A → B → A → hub settles once, on the road home, under the id
// the gear was checked out under at enter_field, naming the field it ended in;
// no crossing reads items-service or settles. R15; D10.
func TestJourney_ThroughTwoFieldsAndHome_SettlesOnce(t *testing.T) {
	rig := newLinkedRig(t)
	wren, conn, inbox := rig.atMeadowsGate(t, "Wren")
	rig.enterA(t, wren, conn, inbox)
	callsAtEntry := rig.items.count()

	crossTo(t, rig.server, conn, inbox, testFieldB)
	rig.stepUpToGateBack(t, wren, conn)
	crossTo(t, rig.server, conn, inbox, testFieldA)
	require.Empty(t, rig.settle.settled(), "no crossing settles")
	assert.Equal(t, callsAtEntry, rig.items.count(), "no crossing reads items-service")

	awaitAtGate(t, rig.a, wren.ID, components.GateDestinationHub)
	sendAction(rig.server, conn, constants.ActionLeaveField)
	reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionLeaveField))
	require.True(t, answered)
	require.Equal(t, string(types.WorldTypeHub), reply.Payload["world_type"], "got error %q", startSoloErrorOf(reply))

	settled := rig.settle.settled()
	require.Len(t, settled, 1, "the journey settles once")
	assert.Equal(t, rig.items.lastCheckout(t), settled[0].ID.String(), "under the id minted at enter_field")
	assert.Equal(t, game.FieldID(testFieldA), settled[0].Field, "naming the field it ended in")
	x, y := positionOf(t, rig.hub.EntityManager.GetAllEntities(), wren.ID)
	assert.Equal(t, 1820.0, x, "home at the Meadows gate A hangs off")
	assert.Equal(t, 360.0, y)
}

// A disconnect in a field with no road home settles once and seats the player
// at the arrival point of the hub gate the journey left the hub by. R17; D20.
func TestJourney_DisconnectWhereThereIsNoRoadHome_ComesHomeByTheGateItLeftBy(t *testing.T) {
	rig := newLinkedRig(t)
	serverSide, _ := wsPair(t)
	wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
	rig.enterA(t, wren, serverSide, inbox)
	crossTo(t, rig.server, serverSide, inbox, testFieldB)

	rig.server.handleReadError(serverSide, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})

	settled := rig.settle.settled()
	require.Len(t, settled, 1, "settled once")
	assert.Equal(t, game.FieldID(testFieldB), settled[0].Field)
	assert.Nil(t, bodyIn(rig.b, wren.ID))
	require.True(t, rig.hub.HasPlayer(wren.ID))
	x, y := positionOf(t, rig.hub.EntityManager.GetAllEntities(), wren.ID)
	assert.Equal(t, 1820.0, x, "at the Meadows gate's arrival point")
	assert.Equal(t, 360.0, y)
	assert.Equal(t, rig.hub.ID, recordOf(t, rig.server, wren.ID).CurrentGameSessionId)
}

/**
* Every way out of the linked fields racing a crossing, while the body is
* between worlds (taken from A, not yet set down in B, the record still naming
* A), settles the journey exactly once and leaves no body seated for nobody:
* the way out finds no body in A and does nothing, and the crossing, finding
* the record cannot move, ends the journey in B and settles it. R10.
**/
func TestCrossing_AWayOutMidCrossing_SettlesOnce(t *testing.T) {
	tests := []struct {
		name string
		// the way out, taken while the body is between worlds
		wayOut func(t *testing.T, rig *linkedRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox)
		// where the record ends, and whether the member has a hub body
		home bool
		gone bool
	}{
		{
			name: "a disconnect",
			wayOut: func(t *testing.T, rig *linkedRig, _ *types.Player, conn *websocket.Conn, _ *startSoloInbox) {
				rig.server.handleReadError(conn, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
			},
			home: true,
		},
		{
			name: "leave_hub",
			wayOut: func(t *testing.T, rig *linkedRig, wren *types.Player, _ *websocket.Conn, _ *startSoloInbox) {
				require.NoError(t, rig.server.LeaveHub(context.Background(), wren))
			},
			gone: true,
		},
		{
			name: "enter_hub",
			wayOut: func(t *testing.T, rig *linkedRig, wren *types.Player, conn *websocket.Conn, inbox *startSoloInbox) {
				sendEnterHub(rig.server, conn, map[string]interface{}{"characterId": wren.Character.ID.String()})
				reply, answered := inbox.await(string(constants.ActionWorldEntered), string(constants.ActionEnterHub))
				require.True(t, answered)
				require.Equal(t, string(constants.ActionWorldEntered), reply.Action, "got error %q", startSoloErrorOf(reply))
			},
			home: true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rig := newLinkedRig(t)
			serverSide, _ := wsPair(t)
			wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
			rig.enterA(t, wren, serverSide, inbox)

			c, err := rig.server.takeAcross(wren, testFieldB)
			require.NoError(t, err)
			tt.wayOut(t, rig, wren, serverSide, inbox)
			_, err = rig.server.setDownAcross(context.Background(), serverSide, c)

			require.ErrorIs(t, err, errLeaveFieldNotInField, "the crossing did not land")
			settled := rig.settle.settled()
			require.Len(t, settled, 1, "settled exactly once")
			assert.Equal(t, game.FieldID(testFieldB), settled[0].Field, "ended in B, where the body was")
			assert.Nil(t, bodyIn(rig.a, wren.ID), "no body left in A")
			assert.Nil(t, bodyIn(rig.b, wren.ID), "no body left in B")

			record := recordOf(t, rig.server, wren.ID)
			if tt.home {
				assert.Equal(t, rig.hub.ID, record.CurrentGameSessionId)
				assert.Equal(t, 1, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "one hub body")
			}
			if tt.gone {
				assert.Equal(t, uuid.Nil, record.CurrentGameSessionId)
				assert.Zero(t, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "nobody seated in the hub")
			}
		})
	}
}

/**
* enter_hub whose record write lands after a crossing's record move: it read the
* record as A and found no body there (the crossing had taken it), and while it
* seated the hub body the crossing set the body down in B and moved the record
* to B. enter_hub then ends the journey in B, where the record names, and
* settles it once: no body or open journey is left in B for nobody. R10, R15.
**/
func TestCrossing_EnterHubWritingAfterTheCrossingMoved_SettlesOnceInB(t *testing.T) {
	rig := newLinkedRig(t)
	serverSide, _ := wsPair(t)
	wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
	rig.enterA(t, wren, serverSide, inbox)
	character := recordOf(t, rig.server, wren.ID).Character

	c, err := rig.server.takeAcross(wren, testFieldB)
	require.NoError(t, err)
	var crossed *game.Session
	var crossErr error
	rig.items.duringLoadout(func() {
		crossed, crossErr = rig.server.setDownAcross(context.Background(), serverSide, c)
	})
	_, err = rig.server.JoinHub(serverSide, character)
	require.NoError(t, err)
	require.NoError(t, crossErr, "the crossing landed while enter_hub seated the hub body")
	require.Same(t, rig.b, crossed)

	settled := rig.settle.settled()
	require.Len(t, settled, 1, "settled exactly once")
	assert.Equal(t, game.FieldID(testFieldB), settled[0].Field, "ended in B, where the record named")
	assert.Nil(t, bodyIn(rig.a, wren.ID), "no body left in A")
	assert.Nil(t, bodyIn(rig.b, wren.ID), "no body left in B")
	assert.Equal(t, rig.hub.ID, recordOf(t, rig.server, wren.ID).CurrentGameSessionId)
	assert.Equal(t, 1, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "one hub body")
}

/**
* enter_hub from the hub whose record write lands after an enter_field moved the
* record into a field: it read the record as the hub, and while it re-seated
* the hub body as another character, the entry seated a body and opened a
* journey in A and moved the record from the hub to A (the entry's own steps,
* through the seams it takes them by; its removal of the hub body cannot run
* while the hub seats one). enter_hub then ends that journey and settles it
* once: no body or open journey is left in A for nobody. R15.
**/
func TestEnterHub_WritingAfterAnEntryMovedTheRecord_SettlesTheEntryOnce(t *testing.T) {
	rig := newLinkedRig(t)
	wren, conn, _ := rig.atMeadowsGate(t, "Wren")
	other := recordOf(t, rig.server, wren.ID).Character
	other.ID, other.Name = uuid.New(), "Other"

	var seatErr error
	var moved bool
	rig.items.duringLoadout(func() {
		gear, err := rig.items.CheckOutRunGear(context.Background(), &itemspb.CheckOutRunGearRequest{MemberId: wren.ID.String()})
		if err != nil {
			seatErr = err
			return
		}
		_, seatErr = rig.a.SeatVisitor(wren.ID, wren.Character, uuid.New(), gear)
		moved, _ = rig.server.moveRecord(wren.ID, rig.hub.ID, rig.a.ID)
	})
	_, err := rig.server.JoinHub(conn, other)
	require.NoError(t, err)
	require.NoError(t, seatErr)
	require.True(t, moved, "the entry moved the record while enter_hub seated the hub body")

	settled := rig.settle.settled()
	require.Len(t, settled, 1, "settled exactly once")
	assert.Equal(t, game.FieldID(testFieldA), settled[0].Field)
	assert.Nil(t, bodyIn(rig.a, wren.ID), "no body left in A")
	record := recordOf(t, rig.server, wren.ID)
	assert.Equal(t, rig.hub.ID, record.CurrentGameSessionId)
	assert.Equal(t, other.ID, record.Character.ID, "as the character asked for")
	assert.Equal(t, 1, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "one hub body")
}

// A crossing racing a disconnect, either way round, settles exactly once and
// leaves one hub body (run under -race). R10.
func TestCrossing_RacingADisconnect_SettlesOnce(t *testing.T) {
	for range 5 {
		rig := newLinkedRig(t)
		serverSide, _ := wsPair(t)
		wren, _, inbox := rig.inHubAt(t, "Wren", serverSide, 1960, 360)
		rig.enterA(t, wren, serverSide, inbox)

		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			sendLeaveFieldTo(rig.server, serverSide, testFieldB)
		}()
		go func() {
			defer wg.Done()
			rig.server.handleReadError(serverSide, &websocket.CloseError{Code: websocket.CloseAbnormalClosure})
		}()
		wg.Wait()

		require.Eventually(t, func() bool {
			return len(rig.settle.settled()) == 1 && rig.hub.HasPlayer(wren.ID)
		}, startSoloSettle, 10*time.Millisecond, "the journey never settled home")
		// the message hub may still be finishing the crossing
		time.Sleep(50 * time.Millisecond)

		assert.Len(t, rig.settle.settled(), 1, "settled exactly once")
		assert.Nil(t, bodyIn(rig.a, wren.ID))
		assert.Nil(t, bodyIn(rig.b, wren.ID))
		assert.Equal(t, 1, entityCountFor(rig.hub.EntityManager.GetAllEntities(), wren.ID), "one hub body")
		assert.Equal(t, rig.hub.ID, recordOf(t, rig.server, wren.ID).CurrentGameSessionId)
	}
}

// A journey begun in the dev test room settles nothing wherever it ends: no
// outbox write, and the record keeps its level. R16; D21.
func TestSettleVisit_AJourneyBegunInTheDevRoom_SettlesNothingWhereverItEnds(t *testing.T) {
	rig := newLinkedRig(t)
	wren, _, _ := rig.atMeadowsGate(t, "Wren")

	rig.server.settleVisit(context.Background(), game.FieldJourney{
		FieldVisit:     game.FieldVisit{ID: uuid.New(), Field: testFieldB, MemberID: wren.ID, CharacterID: wren.Character.ID, Level: 20},
		BeganInDevRoom: true,
	})

	assert.Empty(t, rig.settle.settled())
	assert.Equal(t, 3, recordOf(t, rig.server, wren.ID).Character.Level, "the record keeps its level")
}
