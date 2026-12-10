package quest

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §F R45, R47; §Edge States "Crash while paying out", "A service is
// down", "The token is rejected"; story 24; ADR-0123 Decision 5. I-VHYYH-11.

// payingOut stores questID paying out with owed still owed, as a turn-in
// that stopped short left it.
func (r *questRig) payingOut(questID string, owed ...OwedReward) Completion {
	c := r.completion(questID)
	r.stored(StatePayingOut, questID, 1)
	r.store.mu.Lock()
	defer r.store.mu.Unlock()
	r.store.owed[c] = map[RewardKind]RewardOutcome{}
	r.store.owedAmounts[c] = map[RewardKind]int64{}
	for _, reward := range owed {
		r.store.owed[c][reward.Kind] = ""
		r.store.owedAmounts[c][reward.Kind] = reward.Amount
	}
	return c
}

// newOwedRig is a quest rig over turnInQuests, not yet seated.
func newOwedRig(t *testing.T) *questRig {
	t.Helper()
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	return rig
}

var (
	goldOwed       = OwedReward{Kind: RewardGold, Amount: 150}
	experienceOwed = OwedReward{Kind: RewardExperience, Amount: 300}
)

// The RED of the issue: a stored quest paying out with experience owed, a
// seat, and the experience grant is called once, with the stored key; the
// quest is done (R45).
func TestSeated_ExperienceOwed_GrantedOnceUnderTheStoredKey(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("bones", experienceOwed)

	rig.seat(t)

	_, credits, experience := rig.payers.calls()
	assert.Equal(t, []string{rewardKeyOf(c).of(RewardExperience)}, experience)
	assert.Empty(t, credits, "nothing else is owed")
	assert.Equal(t, int64(300), rig.payers.granted())
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// Gold owed is credited once at the seat and the quest is done; the client
// gets the quest list, then what was given, state done (R45, R47).
func TestSeated_GoldOwed_CreditedOnceAndDoneAndTold(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})

	list := rig.seat(t)
	require.Len(t, list.Held, 1, "the seat's own list shows it paying out")
	assert.Equal(t, StatePayingOut, list.Held[0].State)

	assert.Equal(t, int64(50), rig.payers.gold())
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardLanded}, rig.store.owedOutcomes(c))
	assert.Equal(t, StateDone, rig.storedState("talk"))
	after, rewarded := rig.awaitRewarded(t)
	assert.Empty(t, after.Held, "done is not held")
	assert.Equal(t, map[string]interface{}{
		"quest_id": "talk", "state": "done",
		"given": map[string]interface{}{"gold": int64(50), "experience": int64(0), "items": []map[string]interface{}{}},
	}, rewarded)

	// a later seat pays nothing more
	rig.seat(t)
	_, credits, _ := rig.payers.calls()
	assert.Len(t, credits, 1)
	assert.True(t, rig.messenger.quiet())
}

// A reward that landed before and was never recorded is answered already
// applied under its key: it is recorded now, and not given twice.
func TestSeated_LandedNotRecorded_NotGivenTwice(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("bones", goldOwed)
	rig.payers.credits[rewardKeyOf(c).of(RewardGold)] = 150

	rig.seat(t)

	assert.Equal(t, int64(150), rig.payers.gold(), "credited once in all")
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// A reward service down, or the token rejected, at the seat leaves that
// reward owed, the quest paying out; what did land is told, and the
// following seat pays the rest (Edge States).
func TestSeated_ServiceDown_StaysOwedForTheFollowingSeat(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("bones", goldOwed, experienceOwed)
	rig.payers.purseErr = errors.New("rpc error: code = Unauthenticated desc = token expired")

	rig.seat(t)

	assert.Equal(t, StatePayingOut, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: "", RewardExperience: RewardLanded}, rig.store.owedOutcomes(c))
	list, rewarded := rig.awaitRewarded(t)
	require.Len(t, list.Held, 1)
	assert.Equal(t, StatePayingOut, list.Held[0].State)
	assert.Equal(t, "paying_out", rewarded["state"])
	assert.Equal(t, int64(300), rewarded["given"].(map[string]interface{})["experience"])

	rig.payers.purseErr = nil
	rig.seat(t)

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, int64(150), rig.payers.gold())
	assert.Equal(t, int64(300), rig.payers.granted(), "the experience is not granted again")
	_, credits, experience := rig.payers.calls()
	require.Len(t, credits, 2)
	assert.Equal(t, credits[0], credits[1], "the same call, the same key")
	assert.Len(t, experience, 1, "a landed reward is never asked again")
	_, rewarded = rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
}

// Nothing landed and nothing changed: no second list, nothing told.
func TestSeated_NothingLands_NothingMoreSent(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.payers.purseErr = errors.New("connection refused")

	rig.seat(t)

	assert.True(t, rig.messenger.quiet())
	assert.Equal(t, StatePayingOut, rig.storedState("talk"))
}

// The reward calls at a seat are made with the seat's credential: the
// connection's (ADR-0079).
func TestSeated_Owed_PaidWithTheSeatsCredential(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})

	rig.seat(t)

	rig.payers.mu.Lock()
	defer rig.payers.mu.Unlock()
	assert.Equal(t, []string{"Bearer member-token"}, rig.payers.creditAuths)
}

// The seat is never delayed by the payment: its quest list is sent while a
// reward call still waits, and Seated has long returned (R45, R28).
func TestSeated_PaymentWaits_SeatNotDelayed(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	hold := make(chan struct{})
	rig.payers.creditHold = hold

	returned := make(chan struct{})
	go func() {
		rig.module.Seated(seatCtx(), rig.member, rig.character)
		close(returned)
	}()
	select {
	case <-returned:
	case <-time.After(100 * time.Millisecond):
		t.Fatal("Seated waited")
	}
	list := rig.awaitList(t)
	require.Len(t, list.Held, 1)
	assert.Equal(t, StatePayingOut, list.Held[0].State, "the list came while the credit waited")

	// a command meanwhile answers busy: one quest thing at a time (R26)
	assert.Equal(t, ReasonBusy, reasonOf(rig.accept("potion")))

	close(hold)
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
}

// A newer seat stops a payment still waiting, rather than waiting it out:
// its own load gets the member's guard at once, its list is sent, and it pays
// what is still owed, under the same key.
func TestSeated_NewerSeat_StopsTheWaitingPaymentAndPaysItself(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.payers.creditHold = make(chan struct{}) // never closed
	rig.module.Seated(seatCtx(), rig.member, rig.character)
	rig.awaitList(t)
	require.Eventually(t, func() bool {
		_, credits, _ := rig.payers.calls()
		return len(credits) == 1
	}, time.Second, time.Millisecond, "the first credit is waiting")

	rig.module.Seated(seatCtx(), rig.member, rig.character)

	// awaitList waits a second, well within seatPayoutTimeout: the first
	// payment was stopped, not waited out
	require.Less(t, time.Second, seatPayoutTimeout)
	rig.awaitList(t)
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
	_, credits, _ := rig.payers.calls()
	require.Len(t, credits, 2)
	assert.Equal(t, credits[0], credits[1])
	assert.Equal(t, int64(50), rig.payers.gold())
}

// The known gap of a turn-in: paying out was stored but its answer lost, so
// the turn-in answered try_again and the next one not_ready. The next seat
// reads what is owed and pays it, once (R45).
func TestSeated_PayoutStoredAnswerLost_PaidAtTheNextSeat(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.store.payoutLosesAnswer = errors.New("connection reset by peer")

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, StatePayingOut, rig.storedState("bones"))
	assert.Equal(t, ReasonNotReady, reasonOf(rig.turnIn("bones")))
	rig.awaitList(t) // the resync's

	rig.seat(t)

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, 2, rig.payers.items(), "the items once")
	assert.Equal(t, int64(150), rig.payers.gold())
	assert.Equal(t, int64(300), rig.payers.granted())
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
}

// A seat with nothing paying out never reads owed rewards: no extra query
// per seat.
func TestSeated_NothingPayingOut_OwedNotRead(t *testing.T) {
	rig := newOwedRig(t)
	rig.stored(StateReady, "bones", 1)
	rig.stored(StateDone, "talk", 1)

	rig.seat(t)

	rig.store.mu.Lock()
	defer rig.store.mu.Unlock()
	assert.Zero(t, rig.store.owedReads)
}

// Owed rewards that cannot be read stay owed, for the following seat.
func TestSeated_OwedNotRead_TriedAtTheFollowingSeat(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.store.owedErr = errors.New("database down")

	rig.seat(t)
	assert.Zero(t, rig.payers.gold())
	assert.True(t, rig.messenger.quiet())

	rig.store.mu.Lock()
	rig.store.owedErr = nil
	rig.store.mu.Unlock()
	rig.seat(t)
	assert.Equal(t, int64(50), rig.payers.gold())
	assert.Equal(t, StateDone, rig.storedState("talk"))
}

// A seat whose load fails pays nothing: there is no tracker (R37).
func TestSeated_LoadFails_NothingPaid(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.store.loadErr = errors.New("database down")

	rig.module.Seated(seatCtx(), rig.member, rig.character)
	rig.awaitSettled(t)

	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits)
}

// OwedRewards is what the repository reads: each quest stored paying out,
// with the rewards of its completion still owed, in quest id order and kind
// order.
func (f *fakeStore) OwedRewards(_ context.Context, characterID uuid.UUID) ([]OwedQuest, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.owedReads++
	if f.err != nil {
		return nil, f.err
	}
	if f.owedErr != nil {
		return nil, f.owedErr
	}
	var out []OwedQuest
	for _, row := range f.rows[characterID] {
		if row.State != StatePayingOut {
			continue
		}
		c := Completion{CharacterID: characterID, QuestID: row.QuestID, Number: row.Completion}
		quest := OwedQuest{Completion: c}
		for kind, outcome := range f.owed[c] {
			if outcome == "" {
				quest.Rewards = append(quest.Rewards, OwedReward{Kind: kind, Amount: f.owedAmounts[c][kind]})
			}
		}
		if len(quest.Rewards) == 0 {
			continue
		}
		slices.SortFunc(quest.Rewards, func(a, b OwedReward) int { return strings.Compare(string(a.Kind), string(b.Kind)) })
		out = append(out, quest)
	}
	slices.SortFunc(out, func(a, b OwedQuest) int { return strings.Compare(a.Completion.QuestID, b.Completion.QuestID) })
	return out, nil
}
