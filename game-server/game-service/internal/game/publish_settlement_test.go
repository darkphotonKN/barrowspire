package game

import (
	"context"
	"encoding/json"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// One player's settlement is one pair carrying only them: a partial
// items.extracted and a match.ended with their result and experience, under
// ids derived from the run and that member. FS-GV8WN §B R5–R6, I-GV8WN-5.
func TestPublishSettlement_OnePlayer_PartialPairUnderTheirIDs(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	run, wren, character := uuid.New(), uuid.New(), uuid.New()

	svc.PublishSettlement(context.Background(), &types.RawSettlement{
		SessionID:     run,
		Player:        types.RawPlayerState{MemberID: wren.String(), CharacterID: character, Username: "wren", Kills: 3, Escape: true},
		Progress:      types.RunProgress{MemberID: wren, CharacterID: character, Gained: 120},
		FinalPosition: 1,
	}, nil)
	svc.Drain()

	extracted := outbox.itemsExtracted(t)
	assert.True(t, extracted.GetPartial(), "a player's own settlement releases only them")
	require.Len(t, extracted.GetPlayerItems(), 1)
	assert.Equal(t, wren.String(), extracted.GetPlayerItems()[0].GetMemberId())
	assert.Equal(t, character.String(), extracted.GetPlayerItems()[0].GetCharacterId(), "the character in play (FS-50MTX R30)")

	ended := outbox.matchEnded(t)
	require.Len(t, ended.GetPlayers(), 1)
	result := ended.GetPlayers()[0]
	assert.Equal(t, wren.String(), result.GetMemberId())
	assert.True(t, result.GetEscape())
	assert.True(t, result.GetWin(), "an escape is the win")
	assert.EqualValues(t, 1, result.GetFinalPosition())
	assert.EqualValues(t, 120, result.GetExperienceGained())
	assert.Equal(t, character.String(), result.GetCharacterId())

	want := newSettlementIDs(run, wren.String())
	assert.Equal(t, want.ItemsExtracted, outbox.rowID(t, commonconstants.ItemsExtracted))
	assert.Equal(t, want.MatchEnded, outbox.rowID(t, commonconstants.GameMatchEnded))
}

// A dead player's settlement is no win, at the position their fall gave them.
func TestPublishSettlement_Dead_NoWinAtTheirPosition(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)

	svc.PublishSettlement(context.Background(), &types.RawSettlement{
		SessionID:     uuid.New(),
		Player:        types.RawPlayerState{MemberID: uuid.NewString(), Username: "ash"},
		FinalPosition: 3,
	}, nil)
	svc.Drain()

	result := outbox.matchEnded(t).GetPlayers()[0]
	assert.False(t, result.GetWin())
	assert.EqualValues(t, 3, result.GetFinalPosition())
}

// The run's end names the members already settled, so its release skips them.
// FS-GV8WN R14 (D3).
func TestPublishMatchComplete_SomeSettled_NamesThemOnTheWholeRunEvent(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	settled := uuid.New()

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
		SessionID:        uuid.New(),
		Players:          []types.RawPlayerState{{MemberID: uuid.NewString(), Username: "wren"}},
		SettledMemberIDs: []uuid.UUID{settled},
	})

	extracted := outbox.itemsExtracted(t)
	assert.False(t, extracted.GetPartial(), "the run's end releases the whole run")
	assert.Equal(t, []string{settled.String()}, extracted.GetSettledMemberIds())
}

// The run's end names each player's character on their items, through
// rankPlayers. FS-50MTX R30.
func TestPublishMatchComplete_CarriesEachPlayersCharacter(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	wren, character := uuid.New(), uuid.New()

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
		SessionID: uuid.New(),
		Players:   []types.RawPlayerState{{MemberID: wren.String(), CharacterID: character, Username: "wren"}},
	})

	items := outbox.itemsExtracted(t).GetPlayerItems()
	require.Len(t, items, 1)
	assert.Equal(t, character.String(), items[0].GetCharacterId())
}

// A settlement with no character on the body names none: empty, never the zero
// UUID, so items-service reads it as an event with no character. FS-50MTX R30,
// R32.
func TestPublishSettlement_NoCharacter_SentEmpty(t *testing.T) {
	tests := []struct {
		name    string
		publish func(svc *service)
	}{
		{"partial settlement", func(svc *service) {
			svc.PublishSettlement(context.Background(), &types.RawSettlement{
				SessionID: uuid.New(),
				Player:    types.RawPlayerState{MemberID: uuid.NewString(), Username: "wren"},
			}, nil)
			svc.Drain()
		}},
		{"whole run", func(svc *service) {
			svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
				SessionID: uuid.New(),
				Players:   []types.RawPlayerState{{MemberID: uuid.NewString(), Username: "wren"}},
			})
			svc.Drain()
		}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			outbox := &capturingOutbox{}
			tt.publish(NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil))

			items := outbox.itemsExtracted(t).GetPlayerItems()
			require.Len(t, items, 1)
			assert.Empty(t, items[0].GetCharacterId())
		})
	}
}

// With everyone already settled, the run's end is only a sweep: one
// items.extracted with no players, naming the settled, and no match.ended.
// FS-GV8WN R14 (D2, D3).
func TestPublishMatchComplete_NobodyLeft_SweepOnly(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	run, settled := uuid.New(), uuid.New()

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
		SessionID:        run,
		SettledMemberIDs: []uuid.UUID{settled},
	})

	extracted := outbox.itemsExtracted(t)
	assert.Empty(t, extracted.GetPlayerItems())
	assert.False(t, extracted.GetPartial())
	assert.Equal(t, []string{settled.String()}, extracted.GetSettledMemberIds())
	assert.Equal(t, newSettlementIDs(run, sweepMemberKey).ItemsExtracted, outbox.rowID(t, commonconstants.ItemsExtracted))
	assert.False(t, outbox.wrote(commonconstants.GameMatchEnded), "a sweep is no match result")
}

// A player's settlement is applied in items-service under its items.extracted
// row id once recorded, then confirmed. FS-GV8WN §D R13, I-GV8WN-8.
func TestPublishSettlement_Recorded_AppliedThenConfirmed(t *testing.T) {
	applier := &recordingApplier{}
	svc := NewService(committingTxDB(t), &capturingOutbox{}, noWake{}, testRetry(t), applier)
	run, wren := uuid.New(), uuid.New()
	confirmed := make(chan struct{}, 1)

	svc.PublishSettlement(context.Background(), &types.RawSettlement{
		SessionID: run,
		Player:    types.RawPlayerState{MemberID: wren.String(), Username: "wren", Escape: true},
	}, func() { confirmed <- struct{}{} })
	svc.Drain()

	require.Len(t, applier.requests(), 1)
	assert.Equal(t, newSettlementIDs(run, wren.String()).ItemsExtracted.String(), applier.requests()[0].GetEventId())
	assert.True(t, applier.requests()[0].GetEvent().GetPartial())
	select {
	case <-confirmed:
	default:
		t.Fatal("never confirmed")
	}
}

// The run's end is applied at once too, under its own row id. FS-GV8WN R13.
func TestPublishMatchComplete_Recorded_Applied(t *testing.T) {
	applier := &recordingApplier{}
	svc := NewService(committingTxDB(t), &capturingOutbox{}, noWake{}, testRetry(t), applier)
	run, wren := uuid.New(), uuid.NewString()

	svc.PublishMatchComplete(context.Background(), soloRunEnd(run, wren))
	svc.Drain()

	require.Len(t, applier.requests(), 1)
	assert.Equal(t, newSettlementIDs(run, wren).ItemsExtracted.String(), applier.requests()[0].GetEventId())
}

// The record's items carry the WS item shape with found and reason beside its
// fields, as the client reads them. FS-GV8WN §G R19.
func TestSettlementItems_JSON_FoundAndReasonInline(t *testing.T) {
	carried, err := json.Marshal(types.SettlementCarriedItem{ItemState: types.ItemState{Name: "Iron Band"}, Found: true})
	require.NoError(t, err)
	lost, err := json.Marshal(types.SettlementLostItem{ItemState: types.ItemState{Name: "Heal Potion"}, Reason: types.SettlementLostConsumed})
	require.NoError(t, err)

	var c, l map[string]any
	require.NoError(t, json.Unmarshal(carried, &c))
	require.NoError(t, json.Unmarshal(lost, &l))
	assert.Equal(t, "Iron Band", c["name"])
	assert.Equal(t, true, c["found"])
	assert.Equal(t, "Heal Potion", l["name"])
	assert.Equal(t, "consumed", l["reason"])
	assert.NotContains(t, c, "sent_home", "omitted unless sent home (FS-544VP §D R24)")

	sent, err := json.Marshal(types.SettlementCarriedItem{ItemState: types.ItemState{Name: "Barrow Blade"}, Found: true, SentHome: true})
	require.NoError(t, err)
	var h map[string]any
	require.NoError(t, json.Unmarshal(sent, &h))
	assert.Equal(t, true, h["sent_home"])
}

// bankedRow is one currency.banked row as written: its id and its event.
type bankedRow struct {
	id    uuid.UUID
	event *pb.CurrencyBankedEvent
}

// everyCurrencyBanked is every currency.banked row written, in write order.
func (c *capturingOutbox) everyCurrencyBanked(t *testing.T) []bankedRow {
	t.Helper()
	c.mu.Lock()
	defer c.mu.Unlock()
	rows := make([]bankedRow, 0, len(c.all[commonconstants.CurrencyBanked]))
	for i, payload := range c.all[commonconstants.CurrencyBanked] {
		event := &pb.CurrencyBankedEvent{}
		require.NoError(t, proto.Unmarshal(payload, event))
		rows = append(rows, bankedRow{id: c.allIDs[commonconstants.CurrencyBanked][i], event: event})
	}
	return rows
}

// An escaped delver's settlement banks their run currency as it stood, in one
// row under their own deterministic id, the event naming the run, the member
// and the character; a death or an empty pouch banks nothing. FS-T60CR §C
// R13–R15, I-T60CR-6.
func TestPublishSettlement_RunCurrency_BankedOnlyForAnEscapeHoldingAny(t *testing.T) {
	tests := []struct {
		name       string
		escape     bool
		currency   types.RunCurrency
		wantBanked bool
	}{
		{"escape with 40 gold and a diamond", true, types.RunCurrency{Gold: 40, Diamonds: 1}, true},
		{"escape with only fulgurite", true, types.RunCurrency{Fulgurite: 1}, true},
		{"escape with nothing", true, types.RunCurrency{}, false},
		{"death carrying currency", false, types.RunCurrency{Gold: 40, Diamonds: 1}, false},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			outbox := &capturingOutbox{}
			svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
			run, wren, character := uuid.New(), uuid.New(), uuid.New()

			svc.PublishSettlement(context.Background(), &types.RawSettlement{
				SessionID: run,
				Player: types.RawPlayerState{MemberID: wren.String(), CharacterID: character, Username: "wren",
					Escape: tt.escape, RunCurrency: tt.currency},
			}, nil)
			svc.Drain()

			rows := outbox.everyCurrencyBanked(t)
			if !tt.wantBanked {
				assert.Empty(t, rows)
				return
			}
			require.Len(t, rows, 1)
			want := settlementEventID(run, wren.String(), commonconstants.CurrencyBanked)
			assert.Equal(t, want, rows[0].id)
			event := rows[0].event
			assert.Equal(t, want.String(), event.GetEventId(), "the event's id is its row's")
			assert.Equal(t, run.String(), event.GetSessionId())
			assert.Equal(t, wren.String(), event.GetMemberId())
			assert.Equal(t, character.String(), event.GetCharacterId())
			assert.EqualValues(t, tt.currency.Gold, event.GetGold())
			assert.EqualValues(t, tt.currency.Diamonds, event.GetDiamonds())
			assert.EqualValues(t, tt.currency.Fulgurite, event.GetFulgurite())
		})
	}
}

// The same settlement written twice banks under the same id both times, so
// the outbox keeps one row (FS-T60CR §C R14).
func TestPublishSettlement_WrittenTwice_BanksUnderOneID(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	settlement := &types.RawSettlement{
		SessionID: uuid.New(),
		Player: types.RawPlayerState{MemberID: uuid.NewString(), Username: "wren", Escape: true,
			RunCurrency: types.RunCurrency{Gold: 40}},
	}

	svc.PublishSettlement(context.Background(), settlement, nil)
	svc.PublishSettlement(context.Background(), settlement, nil)
	svc.Drain()

	rows := outbox.everyCurrencyBanked(t)
	require.Len(t, rows, 2)
	assert.Equal(t, rows[0].id, rows[1].id)
}

// The run's end banks each escaped delver it settles under their own id, as
// their own settlement would, and nothing for the dead. FS-T60CR §A R5, §C
// R13–R14.
func TestPublishMatchComplete_EachEscapedDelverBanksUnderTheirOwnID(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	run, wren, ash, fallen := uuid.New(), uuid.NewString(), uuid.NewString(), uuid.New()

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
		SessionID: run,
		Players: []types.RawPlayerState{
			{MemberID: wren, Username: "wren", Escape: true, RunCurrency: types.RunCurrency{Gold: 12}},
			{MemberID: ash, Username: "ash", Escape: true, RunCurrency: types.RunCurrency{Diamonds: 2}},
			{MemberID: fallen.String(), Username: "rook", RunCurrency: types.RunCurrency{Gold: 9}},
		},
		EliminationOrder: map[uuid.UUID]int{fallen: 0},
	})
	svc.Drain()

	byID := map[uuid.UUID]*pb.CurrencyBankedEvent{}
	for _, row := range outbox.everyCurrencyBanked(t) {
		byID[row.id] = row.event
	}
	require.Len(t, byID, 2)
	assert.EqualValues(t, 12, byID[settlementEventID(run, wren, commonconstants.CurrencyBanked)].GetGold())
	assert.EqualValues(t, 2, byID[settlementEventID(run, ash, commonconstants.CurrencyBanked)].GetDiamonds())
}

// A field visit (the dev test room's included, were it ever to settle) banks
// nothing: a field holds no run currency. FS-T60CR §C R19.
func TestPublishFieldVisit_BanksNothing(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)

	require.NoError(t, svc.PublishFieldVisit(context.Background(), FieldJourney{FieldVisit: FieldVisit{
		ID: uuid.New(), Field: FieldDevTestRoom, MemberID: uuid.New(), Username: "wren",
	}}))

	assert.True(t, outbox.wrote(commonconstants.ItemsExtracted))
	assert.False(t, outbox.wrote(commonconstants.CurrencyBanked))
}
