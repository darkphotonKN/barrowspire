package gameserver

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-8RZ51 §Change: A reset at the Confessor U2, U12, U21–U29, §Edge States,
// §API surface; ADR-0079. I-8RZ51-26: the reset at price 0, with no wallet.

// resetCall is one ResetPassiveRanks character-service was asked for.
type resetCall struct {
	memberID, characterID, resetID uuid.UUID
}

// resetAnswers is how the fake character-service answers a reset: by default
// as character-service does, keeping its own record of the reset ids it took
// (U6–U8).
type resetAnswers struct {
	// fails every reset with this error
	resetErr error
	// holds every reset until closed, or until the caller gives up
	resetHold chan struct{}
	// answered instead of the default
	resetScripted *types.PassiveReset
	// the next fresh reset lands and its answer is lost: this error instead,
	// once (I-8RZ51-27's convergence)
	resetLost error
	// the reset ids recorded, by character, each with the cleared it was
	// recorded with
	resetIDs map[uuid.UUID]map[uuid.UUID]bool
	// how many resets landed fresh, wiping ranks or not
	resetsApplied int
}

func (f *fakeCharacters) ResetPassiveRanks(ctx context.Context, memberID, characterID, resetID uuid.UUID) (types.PassiveReset, error) {
	f.mu.Lock()
	f.resets = append(f.resets, resetCall{memberID, characterID, resetID})
	hold := f.resetHold
	f.mu.Unlock()

	if hold != nil {
		select {
		case <-hold:
		case <-ctx.Done():
			return types.PassiveReset{}, ctx.Err()
		}
	}

	f.mu.Lock()
	defer f.mu.Unlock()
	if f.resetErr != nil {
		return types.PassiveReset{}, f.resetErr
	}
	if f.resetScripted != nil {
		return *f.resetScripted, nil
	}
	character, ok := f.owned[memberID][characterID]
	if !ok {
		return types.PassiveReset{}, fmt.Errorf("character %s: %w", characterID, types.ErrResetRefused)
	}
	if cleared, known := f.resetIDs[characterID][resetID]; known {
		return types.PassiveReset{Cleared: cleared, Ranks: maps.Clone(character.PassiveRanks)}, nil
	}
	if f.resetIDs == nil {
		f.resetIDs = map[uuid.UUID]map[uuid.UUID]bool{}
	}
	if f.resetIDs[characterID] == nil {
		f.resetIDs[characterID] = map[uuid.UUID]bool{}
	}
	f.resetsApplied++
	cleared := len(character.PassiveRanks) > 0
	f.resetIDs[characterID][resetID] = cleared
	character.PassiveRanks = passivetree.Ranks{}
	f.owned[memberID][characterID] = character
	if lost := f.resetLost; lost != nil {
		f.resetLost = nil
		return types.PassiveReset{}, lost
	}
	return types.PassiveReset{Applied: true, Cleared: cleared, Ranks: passivetree.Ranks{}}, nil
}

func (f *fakeCharacters) resetCalls() []resetCall {
	f.mu.Lock()
	defer f.mu.Unlock()
	return append([]resetCall(nil), f.resets...)
}

// heldRanks is what the fake character-service holds for the character.
func (f *fakeCharacters) heldRanks(memberID, characterID uuid.UUID) passivetree.Ranks {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.owned[memberID][characterID].PassiveRanks
}

const resetAction = string(constants.ActionResetPassiveTree)

// sendReset sends reset_passive_tree as the client does.
func (r *spendRig) sendReset(resetID uuid.UUID, price int) {
	r.sendResetPayload(map[string]interface{}{"reset_id": resetID.String(), "price": float64(price)})
}

func (r *spendRig) sendResetPayload(payload map[string]interface{}) {
	r.server.serverChan <- types.ClientPackage{Conn: r.conn, Message: types.Message{Action: resetAction, Payload: payload}}
}

// reset resets straight on the server, as the hub does off its loop.
func (r *spendRig) reset(resetID uuid.UUID, price int64) error {
	ctx, cancel := context.WithTimeout(context.Background(), passiveResetTimeout)
	defer cancel()
	return r.server.ResetPassiveTree(ctx, r.conn, resetID, price)
}

// awaitResetRefusal is the refusal answering a reset, in the shape every
// refusal of it takes: { action, error, payload: { reset_id, message, reason } }
// (U25).
func (r *spendRig) awaitResetRefusal(t *testing.T) (message, reason string) {
	t.Helper()
	message, reason, _ = r.awaitResetRefusalOf(t)
	return message, reason
}

// awaitResetRefusalOf is awaitResetRefusal with the reset id it answers.
func (r *spendRig) awaitResetRefusalOf(t *testing.T) (message, reason, resetID string) {
	t.Helper()
	reply, answered := r.inbox.await(resetAction)
	require.True(t, answered, "the reset was never answered")
	require.NotNil(t, reply.Error)
	message, _ = reply.Payload["message"].(string)
	reason, _ = reply.Payload["reason"].(string)
	resetID, carried := reply.Payload["reset_id"].(string)
	require.True(t, carried, "every refusal carries the reset id it answers: %v", reply.Payload)
	assert.Equal(t, *reply.Error, message, "the same words on the error and in the payload")
	return message, reason, resetID
}

// The wire contract (amended 2026-12-02, review): every refusal of
// reset_passive_tree carries reset_id, the id it answers, beside message and
// reason, so the client matches it to its card. A payload whose id cannot be
// read carries an empty one.
func TestResetPassiveTree_EveryRefusalCarriesItsResetID(t *testing.T) {
	resetID := uuid.New()
	tests := []struct {
		name    string
		ranks   map[string]int
		payload map[string]interface{}
		want    string
	}{
		{name: "nothing held", payload: map[string]interface{}{"reset_id": resetID.String(), "price": float64(0)},
			want: resetID.String()},
		{name: "the price changed", ranks: map[string]int{"r1": 1},
			payload: map[string]interface{}{"reset_id": resetID.String(), "price": float64(9)}, want: resetID.String()},
		{name: "a malformed price, the id readable", ranks: map[string]int{"r1": 1},
			payload: map[string]interface{}{"reset_id": resetID.String(), "price": "0"}, want: resetID.String()},
		{name: "an id that cannot be read", ranks: map[string]int{"r1": 1},
			payload: map[string]interface{}{"reset_id": "not-a-uuid", "price": float64(0)}, want: ""},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 3, warriorRanks(tc.ranks)).free()

			rig.sendResetPayload(tc.payload)

			_, _, answered := rig.awaitResetRefusalOf(t)
			assert.Equal(t, tc.want, answered)
		})
	}
}

// resetHeld is a warrior holding four ranks, by slot.
var resetHeld = map[string]int{"r1": 1, "r2": 1, "ua1": 1, "m1": 1}

// Acceptance: in the HUB world with ranks held and price 0, the reset calls
// character-service once, and the next current_player carries no ranks and
// every point unspent. Nothing is sent on success.
func TestResetPassiveTree_InTown_TheNextStateHoldsNoRanks(t *testing.T) {
	rig := newSpendRig(t, "warrior", 10, warriorRanks(resetHeld)).free()
	require.Eventually(t, func() bool {
		ranks, points, ok := rig.hubFrameTree()
		return ok && len(ranks) == 4 && points == 5
	}, forfeitSettle, 10*time.Millisecond, "level 10 earns 9, 4 held")
	resetID := uuid.New()

	rig.sendReset(resetID, 0)

	require.Eventually(t, func() bool {
		ranks, points, ok := rig.hubFrameTree()
		return ok && len(ranks) == 0 && points == 9
	}, forfeitSettle, 10*time.Millisecond, "the next state holds no ranks, every point unspent")
	assert.Equal(t, []resetCall{{rig.player.ID, rig.character.ID, resetID}}, rig.characters.resetCalls())
	assert.Empty(t, rig.recordRanks(t), "the character in play takes it")
	assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))

	_, refused := rig.inbox.awaitWithin(spendQuiet, resetAction)
	assert.False(t, refused, "nothing is sent on success")
}

// Acceptance: the next other_players entry for them carries no
// specialization: another member watching sees the title go.
func TestResetPassiveTree_OthersSeeTheSpecializationGo(t *testing.T) {
	rig := newSpendRig(t, "warrior", 20, warriorRanks(map[string]int{"t6b": 1})).free()
	watcher := &types.Player{ID: uuid.New(), Username: "Kaelen"}
	watcherConn := &websocket.Conn{}
	registerTestConn(rig.server, watcherConn, watcher)
	watching := rig.characters.give(watcher.ID, "mage", "Kaelen", 3, 0)
	_, err := rig.server.EnterHub(context.Background(), watcherConn, watching.ID.String())
	require.NoError(t, err)
	watcherInbox := startSoloListen(t, rig.server, watcherConn)
	specializationSeen := func() (string, bool) {
		frame := watcherInbox.latestFrame(rig.hub.ID)
		if frame == nil {
			return "", false
		}
		for _, other := range frame.OtherPlayers {
			if other.ID == rig.player.ID {
				return other.Specialization, true
			}
		}
		return "", false
	}
	require.Eventually(t, func() bool { spec, ok := specializationSeen(); return ok && spec == "berserker" },
		forfeitSettle, 10*time.Millisecond)

	rig.sendReset(uuid.New(), 0)

	require.Eventually(t, func() bool { spec, ok := specializationSeen(); return ok && spec == "" },
		forfeitSettle, 10*time.Millisecond, "the specialization goes from the next state")
}

// Acceptance: the HUB body sheds what the tree gave at once: r1's Vitality
// 5 off the max, and off a full bar.
func TestResetPassiveTree_InTown_TheHubBodyShedsIt(t *testing.T) {
	rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()
	var maxBefore, currentBefore int
	require.Eventually(t, func() bool {
		var ok bool
		maxBefore, currentBefore, ok = rig.hubFrameHealth()
		return ok && maxBefore > 0
	}, forfeitSettle, 10*time.Millisecond)
	require.Equal(t, maxBefore, currentBefore, "seated full")

	rig.sendReset(uuid.New(), 0)

	require.Eventually(t, func() bool {
		maxHP, currentHP, ok := rig.hubFrameHealth()
		return ok && maxHP == maxBefore-5 && currentHP == maxHP
	}, forfeitSettle, 10*time.Millisecond, "max falls by 5, a full bar stays full")
}

// Acceptance: in a field, a run or no world, refused "Paths are unlearned in
// town." (not_in_town); nothing called.
func TestResetPassiveTree_OutOfTown_IsRefusedWithoutACall(t *testing.T) {
	places := map[string]func(rig *spendRig) uuid.UUID{
		"a run": func(rig *spendRig) uuid.UUID {
			return rig.server.CreateGameSession(&types.ResolvedMatchedPlayers{LocalPlayers: []*types.Player{rig.player}}).ID
		},
		"a field": func(rig *spendRig) uuid.UUID {
			for _, fieldID := range rig.server.fields {
				return fieldID
			}
			t.Fatal("the pod has no field")
			return uuid.Nil
		},
		"no world": func(*spendRig) uuid.UUID { return uuid.Nil },
	}
	for where, place := range places {
		t.Run(where, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()
			rig.server.setCurrentWorld(rig.player, place(rig))

			rig.sendReset(uuid.New(), 0)

			message, reason := rig.awaitResetRefusal(t)
			assert.Equal(t, "Paths are unlearned in town.", message)
			assert.Equal(t, "not_in_town", reason)
			assert.Empty(t, rig.characters.resetCalls())
		})
	}
}

// Acceptance: queued, refused "Leave the queue to reset." (queued); nothing
// called, and the queue left as it was. The queue unreadable: "Could not
// reset. Try again." (failed).
func TestResetPassiveTree_WhileQueued_IsRefusedWithoutACall(t *testing.T) {
	t.Run("queued", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()
		queued := *rig.player
		queued.Character = rig.character
		rig.queue.mu.Lock()
		rig.queue.players = append(rig.queue.players, &queued)
		rig.queue.mu.Unlock()

		rig.sendReset(uuid.New(), 0)

		message, reason := rig.awaitResetRefusal(t)
		assert.Equal(t, "Leave the queue to reset.", message)
		assert.Equal(t, "queued", reason)
		assert.Empty(t, rig.characters.resetCalls())
		assert.Empty(t, rig.queue.removedPlayers(), "the queue is read, never changed")
	})

	t.Run("the queue unreadable", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()
		rig.queue.mu.Lock()
		rig.queue.queuedErr = errors.New("redis: connection refused")
		rig.queue.mu.Unlock()

		rig.sendReset(uuid.New(), 0)

		message, reason := rig.awaitResetRefusal(t)
		assert.Equal(t, "Could not reset. Try again.", message)
		assert.Equal(t, "failed", reason)
		assert.Empty(t, rig.characters.resetCalls())
	})
}

// Acceptance: in a party and not queued, the reset is allowed (T5).
func TestResetPassiveTree_InAPartyNotQueued_IsAllowed(t *testing.T) {
	rig := newPartyRig(t)
	rig.server.resetPrice.set(func(passivetree.Ranks) int64 { return 0 })
	held := func(c *types.CharacterInPlay) { c.PassiveRanks = passivetree.Ranks{"warrior.r1": 1} }
	leader, leaderConn, leaderInbox := rig.seatedAs(t, "Wren", held, rig.hub, 600, 600)
	_, memberConn, memberInbox := rig.inHub(t, "Kaelen")
	rig.partied(t, leaderConn, leaderInbox, "Kaelen", memberConn, memberInbox)
	rig.characters.mu.Lock()
	rig.characters.owned[leader.ID][leader.Character.ID] = leader.Character
	rig.characters.mu.Unlock()
	resetID := uuid.New()

	rig.server.serverChan <- types.ClientPackage{Conn: leaderConn, Message: types.Message{
		Action:  resetAction,
		Payload: map[string]interface{}{"reset_id": resetID.String(), "price": float64(0)},
	}}

	require.Eventually(t, func() bool { return len(rig.characters.resetCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)
	assert.Equal(t, resetCall{leader.ID, leader.Character.ID, resetID}, rig.characters.resetCalls()[0])
	_, refused := leaderInbox.awaitWithin(spendQuiet, resetAction)
	assert.False(t, refused)
}

// Acceptance: nothing held, refused "Nothing to unlearn." (nothing_held);
// nothing called.
func TestResetPassiveTree_NothingHeld_IsRefusedWithoutACall(t *testing.T) {
	rig := newSpendRig(t, "warrior", 3, nil)

	rig.sendReset(uuid.New(), 0)

	message, reason := rig.awaitResetRefusal(t)
	assert.Equal(t, "Nothing to unlearn.", message)
	assert.Equal(t, "nothing_held", reason)
	assert.Empty(t, rig.characters.resetCalls())
}

// Acceptance: a malformed reset_id or price, refused "Could not reset. Try
// again." (failed); nothing called (U22).
func TestResetPassiveTree_MalformedPayload(t *testing.T) {
	resetID := uuid.NewString()
	tests := map[string]map[string]interface{}{
		"no reset id":          {"price": float64(0)},
		"a reset id not text":  {"reset_id": 7, "price": float64(0)},
		"a reset id not uuid":  {"reset_id": "not-a-uuid", "price": float64(0)},
		"the nil reset id":     {"reset_id": uuid.Nil.String(), "price": float64(0)},
		"no price":             {"reset_id": resetID},
		"a price not a number": {"reset_id": resetID, "price": "0"},
		"a part price":         {"reset_id": resetID, "price": 0.5},
		"a price below 0":      {"reset_id": resetID, "price": float64(-1)},
	}
	for name, payload := range tests {
		t.Run(name, func(t *testing.T) {
			rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()

			rig.sendResetPayload(payload)

			message, reason := rig.awaitResetRefusal(t)
			assert.Equal(t, "Could not reset. Try again.", message)
			assert.Equal(t, "failed", reason)
			assert.Empty(t, rig.characters.resetCalls())
		})
	}
}

// Acceptance: a shown price differing from the price of the ranks held,
// refused "The price has changed." (price_changed); nothing called (U12, P4).
func TestResetPassiveTree_PriceChanged_IsRefusedWithoutACall(t *testing.T) {
	t.Run("the live price, the points held", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1}))

		rig.sendReset(uuid.New(), 5)

		message, reason := rig.awaitResetRefusal(t)
		assert.Equal(t, "The price has changed.", message)
		assert.Equal(t, "price_changed", reason)
		assert.Empty(t, rig.characters.resetCalls())
	})

	t.Run("a test price, from the ranks held", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1}))
		rig.server.resetPrice.set(func(held passivetree.Ranks) int64 { return int64(len(held)) * 7 })

		err := rig.reset(uuid.New(), 1)

		message, reason := resetRefusalOf(err)
		assert.Equal(t, "The price has changed.", message)
		assert.Equal(t, "price_changed", reason)
		assert.Empty(t, rig.characters.resetCalls())
	})
}

// At a price above 0, with no purse to take it from, nothing is reset: a
// definite non-debit (U13, "no wallet configured"). The charge's own outcomes
// are passive_reset_charge_test.go's.
func TestResetPassiveTree_APriceWithNoPurse_ResetsNothing(t *testing.T) {
	rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1}))

	err := rig.reset(uuid.New(), 1)

	message, reason := resetRefusalOf(err)
	assert.Equal(t, "Could not reset. Try again.", message)
	assert.Equal(t, "failed", reason)
	assert.Empty(t, rig.characters.resetCalls())
	assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t))
}

// Acceptance: the record's ranks are replaced, not merged: a record holding
// r1, r2 and ua1 holds none after.
func TestResetPassiveTree_ReplacesTheRecordNeverMerges(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1, "r2": 1, "ua1": 1})).free()

	require.NoError(t, rig.reset(uuid.New(), 0))

	assert.Empty(t, rig.recordRanks(t))
	assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
}

// U7, U26: a known reset id answers the ranks held now, which the record and
// the body take as they are: a spend made after the reset is kept.
func TestResetPassiveTree_AKnownIDTakesTheRanksHeldNow(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1, "r2": 1})).free()
	resetID := uuid.New()
	require.NoError(t, rig.reset(resetID, 0))
	require.NoError(t, rig.spend("warrior.r1", 1))

	require.NoError(t, rig.reset(resetID, 0), "a re-sent reset is a success")

	assert.Len(t, rig.characters.resetCalls(), 2)
	assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t), "the spend after it is kept")
	assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
}

// Edge "Nothing spent", a stale record: character-service held nothing
// (cleared = false), so the record empties and the reset is refused
// "Nothing to unlearn." (nothing_held).
func TestResetPassiveTree_AStaleRecord_EmptiesAndSaysNothingToUnlearn(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1})).free()
	rig.characters.mu.Lock()
	rig.characters.resetScripted = &types.PassiveReset{Applied: true, Cleared: false, Ranks: passivetree.Ranks{}}
	rig.characters.mu.Unlock()

	rig.sendReset(uuid.New(), 0)

	message, reason := rig.awaitResetRefusal(t)
	assert.Equal(t, "Nothing to unlearn.", message)
	assert.Equal(t, "nothing_held", reason)
	assert.Empty(t, rig.recordRanks(t), "the record empties")
	assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
}

// Edge "character-service down or slow", "Character deleted mid-session":
// refused "Could not reset. Try again." (failed), called once, never
// retried, and the record as it was.
func TestResetPassiveTree_CharacterServiceFails(t *testing.T) {
	failures := map[string]func(f *fakeCharacters){
		"unreachable": func(f *fakeCharacters) { f.resetErr = errors.New("connection refused") },
		"not found":   func(f *fakeCharacters) { f.resetErr = fmt.Errorf("reset: %w", types.ErrResetRefused) },
		"timing out":  func(f *fakeCharacters) { f.resetHold = make(chan struct{}) },
	}
	for name, fail := range failures {
		t.Run(name, func(t *testing.T) {
			held := warriorRanks(map[string]int{"r1": 1})
			rig := newSpendRig(t, "warrior", 3, held).free()
			rig.characters.mu.Lock()
			fail(rig.characters)
			rig.characters.mu.Unlock()

			ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
			defer cancel()
			err := rig.server.ResetPassiveTree(ctx, rig.conn, uuid.New(), 0)

			message, reason := resetRefusalOf(err)
			assert.Equal(t, "Could not reset. Try again.", message)
			assert.Equal(t, "failed", reason)
			assert.Len(t, rig.characters.resetCalls(), 1, "never retried")
			assert.Equal(t, held, rig.recordRanks(t))
			assert.Equal(t, held, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
		})
	}
}

// Acceptance: the reset runs off the message hub's loop: a character-service
// that does not answer does not delay another connection's messages.
func TestResetPassiveTree_RunsOffTheLoop(t *testing.T) {
	rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()
	hold := make(chan struct{})
	rig.characters.mu.Lock()
	rig.characters.resetHold = hold
	rig.characters.mu.Unlock()
	defer close(hold)

	rig.sendReset(uuid.New(), 0)
	require.Eventually(t, func() bool { return len(rig.characters.resetCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)

	other := &websocket.Conn{}
	registerTestConn(rig.server, other, &types.Player{ID: uuid.New(), Username: "Kaelen"})
	otherInbox := startSoloListen(t, rig.server, other)
	rig.server.serverChan <- types.ClientPackage{Conn: other, Message: types.Message{Action: string(constants.ActionLeaveRun)}}

	reply, answered := otherInbox.awaitWithin(time.Second, string(constants.ActionLeaveRun))
	require.True(t, answered, "the loop is held by the reset")
	assert.Equal(t, "You are not in a delve.", reply.Payload["message"])
}

// The acting player is the connection's (ADR-0079): a player or character id
// in the payload resets nobody else's tree.
func TestResetPassiveTree_ActsForTheConnectionsPlayer(t *testing.T) {
	rig := newSpendRig(t, "warrior", 3, warriorRanks(map[string]int{"r1": 1})).free()

	rig.sendResetPayload(map[string]interface{}{
		"reset_id": uuid.NewString(), "price": float64(0),
		"player_id": uuid.NewString(), "character_id": uuid.NewString(),
	})

	require.Eventually(t, func() bool { return len(rig.characters.resetCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)
	call := rig.characters.resetCalls()[0]
	assert.Equal(t, rig.player.ID, call.memberID)
	assert.Equal(t, rig.character.ID, call.characterID)
}

// Acceptance (U28): a spend whose call is in flight when a reset arrives: the
// reset waits for it, and the record ends equal to what character-service
// holds; the spend's answer never lands back after the reset.
func TestResetPassiveTree_WaitsForASpendInFlight(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1})).free()
	spendGate := make(chan struct{})
	rig.characters.mu.Lock()
	rig.characters.spendHold = spendGate
	rig.characters.mu.Unlock()

	spent := make(chan error, 1)
	go func() { spent <- rig.spend("warrior.r2", 1) }()
	require.Eventually(t, func() bool { return len(rig.characters.spendCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)

	reset := make(chan error, 1)
	go func() { reset <- rig.reset(uuid.New(), 0) }()
	time.Sleep(50 * time.Millisecond)
	assert.Empty(t, rig.characters.resetCalls(), "the reset waits for the spend")

	close(spendGate)
	require.NoError(t, <-spent)
	require.NoError(t, <-reset)

	assert.Empty(t, rig.characters.heldRanks(rig.player.ID, rig.character.ID))
	assert.Equal(t, rig.characters.heldRanks(rig.player.ID, rig.character.ID), rig.recordRanks(t))
	assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
}

// U28: waiting for the guard counts against the waiter's own budget: a reset
// whose budget runs out behind a spend calls nothing and fails.
func TestResetPassiveTree_WaitingOutItsBudgetBehindASpend(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1})).free()
	spendGate := make(chan struct{})
	rig.characters.mu.Lock()
	rig.characters.spendHold = spendGate
	rig.characters.mu.Unlock()
	defer close(spendGate)
	go func() { _ = rig.spend("warrior.r2", 1) }()
	require.Eventually(t, func() bool { return len(rig.characters.spendCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)

	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	err := rig.server.ResetPassiveTree(ctx, rig.conn, uuid.New(), 0)

	message, reason := resetRefusalOf(err)
	assert.Equal(t, "Could not reset. Try again.", message)
	assert.Equal(t, "failed", reason)
	assert.Empty(t, rig.characters.resetCalls())
}

// U28: a spend behind a reset waits for it, and is decided on what the reset
// left; one whose budget runs out first is not saved.
func TestSpendPassivePoint_WaitsForAResetInFlight(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1, "r2": 1})).free()
	resetGate := make(chan struct{})
	rig.characters.mu.Lock()
	rig.characters.resetHold = resetGate
	rig.characters.mu.Unlock()

	reset := make(chan error, 1)
	go func() { reset <- rig.reset(uuid.New(), 0) }()
	require.Eventually(t, func() bool { return len(rig.characters.resetCalls()) == 1 }, forfeitSettle, 5*time.Millisecond)

	ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
	defer cancel()
	err := rig.server.SpendPassivePoint(ctx, rig.conn, "warrior.ua1", 1)
	assert.Equal(t, passiveNotSaved, spendRefusalWords(err), "out of budget behind the reset")
	assert.Empty(t, rig.characters.spendCalls())

	spent := make(chan error, 1)
	go func() { spent <- rig.spend("warrior.r1", 1) }()
	time.Sleep(50 * time.Millisecond)
	assert.Empty(t, rig.characters.spendCalls(), "the spend waits for the reset")

	close(resetGate)
	require.NoError(t, <-reset)
	require.NoError(t, <-spent, "r1 is reachable on what the reset left")

	assert.Equal(t, warriorRanks(map[string]int{"r1": 1}), rig.recordRanks(t))
	assert.Equal(t, rig.characters.heldRanks(rig.player.ID, rig.character.ID), rig.recordRanks(t))
}

// hubFramePrice is passive_reset_price on the latest hub frame sent here.
func (r *spendRig) hubFramePrice() (int64, bool) {
	frame := r.inbox.latestFrame(r.hub.ID)
	if frame == nil || frame.CurrentPlayer == nil || frame.CurrentPlayer.PassiveState == nil ||
		frame.CurrentPlayer.ResetPrice == nil {
		return 0, false
	}
	return *frame.CurrentPlayer.ResetPrice, true
}

// N2 (amended 2026-12-02, review; §Change: Reset price by points spent P4):
// the price on the wire and the price the reset is checked with are one: the
// same injectable price function, on the same ranks, the HUB body's. A test
// price shows on the wire, and the price shown is the one accepted. The level
// is no part of it: the record's level moving on moves neither.
func TestResetPassiveTree_ThePriceOnTheWireIsThePriceChecked(t *testing.T) {
	rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1}))
	rig.priced(t, 100)
	rig.server.resetPrice.set(func(held passivetree.Ranks) int64 { return int64(passivetree.Spent(held)) * 5 })

	var shown int64
	require.Eventually(t, func() bool {
		var ok bool
		shown, ok = rig.hubFramePrice()
		return ok && shown == 10
	}, forfeitSettle, 5*time.Millisecond, "the test price on the wire")

	rig.server.ApplyRunProgress([]types.RunProgress{{MemberID: rig.player.ID, CharacterID: rig.character.ID, Seated: true, Level: 9}})
	record, ok := rig.server.PlayerByID(rig.player.ID)
	require.True(t, ok)
	require.Equal(t, 9, rig.server.characterOf(record).Level, "the record moved on")

	require.NoError(t, rig.reset(uuid.New(), shown), "the price shown is the price checked")
}

// Acceptance (§Change: Reset price by points spent P5): the price on the wire
// follows the points held, live, at the production rate: the first state
// after a spend lands in town is one rate higher, the first after a reset 0,
// and each is the price of the passive_ranks in the same frame.
func TestResetPassiveTree_ThePriceOnTheWireFollowsThePointsHeld(t *testing.T) {
	rig := newSpendRig(t, "warrior", 5, warriorRanks(map[string]int{"r1": 1}))
	rig.priced(t, 100)
	framePriced := func(points int, price int64) func() bool {
		return func() bool {
			ranks, _, ok := rig.hubFrameTree()
			shown, priced := rig.hubFramePrice()
			return ok && priced && len(ranks) == points && shown == price && shown == passivetree.ResetPrice(ranks)
		}
	}
	require.Eventually(t, framePriced(1, 1), forfeitSettle, 5*time.Millisecond, "one point held, 1 gold")

	require.NoError(t, rig.spend("warrior.r2", 1))
	require.Eventually(t, framePriced(2, 2), forfeitSettle, 5*time.Millisecond, "a spend raises it by the rate")

	require.NoError(t, rig.reset(uuid.New(), 2))
	require.Eventually(t, framePriced(0, 0), forfeitSettle, 5*time.Millisecond, "nothing held after a reset, 0")
}

// S2 (amended 2026-12-02, review): a reset whose outcome is unknown re-syncs
// the record and the HUB world body from character-service, once and
// best-effort, on a context of its own, so a reset that did land never leaves
// ranks showing that are gone. §Change: Reset price by points spent P11: a
// re-read answering no rank is the reset landed, a success; ranks, or no
// answer, is refused as before. Reachable at price 0.
func TestResetPassiveTree_AnUnknownOutcomeReSyncsTheRanks(t *testing.T) {
	t.Run("the reset landed, its answer lost", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1, "r2": 1})).free()
		rig.characters.set(func(f *fakeCharacters) { f.resetLost = errors.New("rpc error: code = DeadlineExceeded") })
		sink := captureLogs(t)
		resetID := uuid.New()

		require.NoError(t, rig.reset(resetID, 0), "answered as a reset that landed")

		assert.Empty(t, rig.recordRanks(t), "the record takes what character-service holds")
		assert.Empty(t, systems.PassiveRanks(hubBodyOf(t, rig.hub, rig.player.ID)))
		lines := resetLines(sink, resetID)
		require.NotEmpty(t, lines)
		assert.Contains(t, lines[len(lines)-1], `msg="Reset applied"`)
		assert.Contains(t, lines[len(lines)-1], "resynced=true")
	})

	t.Run("the budget spent by the reset", func(t *testing.T) {
		rig := newSpendRig(t, "warrior", 4, warriorRanks(map[string]int{"r1": 1})).free()
		rig.characters.set(func(f *fakeCharacters) { f.resetHold = make(chan struct{}) })
		// what character-service holds, unseen by the record
		rig.characters.set(func(f *fakeCharacters) {
			character := f.owned[rig.player.ID][rig.character.ID]
			character.PassiveRanks = passivetree.Ranks{}
			f.owned[rig.player.ID][rig.character.ID] = character
		})

		ctx, cancel := context.WithTimeout(context.Background(), 50*time.Millisecond)
		defer cancel()
		err := rig.server.ResetPassiveTree(ctx, rig.conn, uuid.New(), 0)

		require.NoError(t, err, "re-read on a context of its own, and found landed")
		assert.Empty(t, rig.recordRanks(t))
	})

	t.Run("the re-read answering ranks", func(t *testing.T) {
		held := warriorRanks(map[string]int{"r1": 1})
		rig := newSpendRig(t, "warrior", 4, held).free()
		rig.characters.set(func(f *fakeCharacters) { f.resetErr = errors.New("rpc error: code = Unavailable") })

		_, reason := resetRefusalOf(rig.reset(uuid.New(), 0))

		assert.Equal(t, "failed", reason)
		assert.Equal(t, held, rig.recordRanks(t))
	})

	t.Run("character-service not answering the re-read", func(t *testing.T) {
		held := warriorRanks(map[string]int{"r1": 1})
		rig := newSpendRig(t, "warrior", 4, held).free()
		rig.characters.set(func(f *fakeCharacters) {
			f.resetErr = errors.New("rpc error: code = Unavailable")
			f.down = true
		})
		sink := captureLogs(t)
		resetID := uuid.New()

		_, reason := resetRefusalOf(rig.reset(resetID, 0))

		assert.Equal(t, "failed", reason)
		assert.Equal(t, held, rig.recordRanks(t), "the record as it was")
		warns := warnLinesWith(sink, "reset_id="+resetID.String())
		require.Len(t, warns, 1)
		assert.Contains(t, warns[0], `msg="Reset re-sync failed"`)
		assert.Contains(t, warns[0], "stage=resync_failed")
	})
}
