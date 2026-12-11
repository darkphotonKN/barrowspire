package quest

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	eventspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/protobuf/proto"
)

// FS-VHYYH §F R45, R47; §Edge States "Crash while paying out", "A service is
// down", "The token is rejected"; story 24; ADR-0123 Decision 5, amended for
// gold by ADR-0124: gold owed at a seat is mailed, never credited. I-VHYYH-11.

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

// Gold owed at a seat is mailed, never credited: one letter, the gold row
// mailed, the quest done; the client gets the quest list, then what was given
// and what was mailed, state done (R45, R47, ADR-0124).
func TestSeated_GoldOwed_MailedAndDoneAndTold(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})

	list := rig.seat(t)
	require.Len(t, list.Held, 1, "the seat's own list shows it paying out")
	assert.Equal(t, StatePayingOut, list.Held[0].State)

	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits, "owed gold is never credited at a seat")
	require.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardMailed}, rig.store.owedOutcomes(c))
	assert.Equal(t, StateDone, rig.storedState("talk"))
	after, rewarded := rig.awaitRewarded(t)
	assert.Empty(t, after.Held, "done is not held")
	assert.Equal(t, map[string]interface{}{
		"quest_id": "talk", "state": "done",
		"given":  map[string]interface{}{"gold": int64(0), "experience": int64(0), "items": []map[string]interface{}{}},
		"mailed": map[string]interface{}{"gold": int64(50)},
		// paid at a seat, not at the turn-in: the client shows no quest complete banner for it (owner, 2026-12-11)
		"at_turn_in": false,
	}, rewarded)

	// a later seat mails nothing more
	rig.seat(t)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.True(t, rig.messenger.quiet())
}

// The letter names its quest, is the member's, encloses the gold under the
// gold's own credit key, so a credit that landed before is replayed by the
// claim and never paid twice, and does not expire (ADR-0124). Its event id is
// derived from that key: a letter for the same gold is always the same event.
func TestSeated_GoldOwed_LetterNamesTheQuestAndCarriesTheGoldsKey(t *testing.T) {
	rig := newOwedRig(t)
	rig.module.catalogue = newCatalogue([]Definition{{ID: "talk", Name: "A Word with the Confessor", Giver: "warden", TurnIn: "warden",
		Objectives: []Objective{{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: "Escape"}}, Rewards: Rewards{Gold: 50}}})
	c := rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	key := rewardKeyOf(c).of(RewardGold)

	rig.seat(t)

	letters := rig.store.mailedLetters(t)
	require.Len(t, letters, 1)
	letter := letters[0]
	assert.Equal(t, uuid.NewSHA1(owedGoldLetterNamespace, []byte(key)).String(), letter.GetEventId())
	assert.Equal(t, rig.member.String(), letter.GetMemberId())
	assert.Equal(t, "Owed for A Word with the Confessor", letter.GetTitle())
	assert.Equal(t, "The reward for A Word with the Confessor could not be paid when you turned it in. It is enclosed here.", letter.GetBody())
	require.Len(t, letter.GetEnclosures(), 1)
	assert.Equal(t, int64(50), letter.GetEnclosures()[0].GetGold())
	assert.Equal(t, key, letter.GetEnclosures()[0].GetCreditKey())
	assert.Equal(t, "game.quest", letter.GetSource())
	assert.Equal(t, time.Date(9999, 12, 31, 23, 59, 59, 0, time.UTC), letter.GetExpiresAt().AsTime(), "the latest expiry a letter request can carry")
}

// A quest name too long for a letter's title is cut to fit, so the mailbox
// never refuses the letter (FS-1GZGD R3: 60 characters).
func TestOwedGoldLetter_LongQuestName_TitleFits(t *testing.T) {
	letter, err := owedGoldLetter(uuid.New(), Completion{CharacterID: uuid.New(), QuestID: "q", Number: 1}, strings.Repeat("Ä", 80), 5)
	require.NoError(t, err)

	request := decodeLetter(t, letter)
	assert.Equal(t, 60, utf8.RuneCountInString(request.GetTitle()))
	assert.True(t, strings.HasSuffix(request.GetTitle(), "…"))
	assert.Equal(t, letter.ID, uuid.MustParse(request.GetEventId()), "the outbox row id is the event id")
}

// A quest whose definition is gone (void, R9) still gets its letter, naming
// no quest.
func TestSeated_GoldOwedOfAVoidQuest_StillMailed(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("gone", OwedReward{Kind: RewardGold, Amount: 7})

	rig.seat(t)

	letters := rig.store.mailedLetters(t)
	require.Len(t, letters, 1)
	assert.Equal(t, "Owed for a quest", letters[0].GetTitle())
}

// Gold that landed before and was never recorded is mailed too, under its own
// key: the claim's credit answers already applied, and nothing is paid twice
// (ADR-0124).
func TestSeated_LandedNotRecorded_MailedUnderTheSameKey(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("bones", goldOwed)
	rig.payers.credits[rewardKeyOf(c).of(RewardGold)] = 150

	rig.seat(t)

	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits)
	letters := rig.store.mailedLetters(t)
	require.Len(t, letters, 1)
	assert.Equal(t, rewardKeyOf(c).of(RewardGold), letters[0].GetEnclosures()[0].GetCreditKey(), "the claim replays the credit that landed")
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// Experience that cannot be granted at the seat stays owed, the quest paying
// out, while the gold is mailed; what was mailed is told, and the following
// seat grants the experience and mails nothing more (Edge States).
func TestSeated_ServiceDown_ExperienceStaysOwedGoldMailed(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("bones", goldOwed, experienceOwed)
	rig.payers.progressionErr = errors.New("rpc error: code = Unauthenticated desc = token expired")

	rig.seat(t)

	assert.Equal(t, StatePayingOut, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardMailed, RewardExperience: ""}, rig.store.owedOutcomes(c))
	list, rewarded := rig.awaitRewarded(t)
	require.Len(t, list.Held, 1)
	assert.Equal(t, StatePayingOut, list.Held[0].State)
	assert.Equal(t, "paying_out", rewarded["state"])
	assert.Equal(t, int64(150), rewarded["mailed"].(map[string]interface{})["gold"])

	rig.payers.progressionErr = nil
	rig.seat(t)

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, int64(300), rig.payers.granted())
	assert.Len(t, rig.store.mailedLetters(t), 1, "the gold is mailed once")
	_, credits, experience := rig.payers.calls()
	assert.Empty(t, credits)
	require.Len(t, experience, 2)
	assert.Equal(t, experience[0], experience[1], "the same call, the same key")
	_, rewarded = rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
	assert.Equal(t, int64(0), rewarded["mailed"].(map[string]interface{})["gold"])
}

// Gold whose letter cannot be written stays owed, and the following seat
// mails it.
func TestSeated_MailNotWritten_MailedAtTheFollowingSeat(t *testing.T) {
	rig := newOwedRig(t)
	c := rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.store.setMailErr(errors.New("connection refused"))

	rig.seat(t)

	assert.True(t, rig.messenger.quiet(), "nothing mailed, nothing told")
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: ""}, rig.store.owedOutcomes(c))
	assert.Equal(t, StatePayingOut, rig.storedState("talk"))

	rig.store.setMailErr(nil)
	rig.seat(t)

	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
}

// Nothing landed and nothing changed: no second list, nothing told. A seat
// grants owed experience once, not three times: the turn-in already made its
// tries (ADR-0125).
func TestSeated_NothingLands_NothingMoreSent(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("bones", experienceOwed)
	rig.payers.progressionErr = errors.New("connection refused")

	rig.seat(t)

	assert.True(t, rig.messenger.quiet())
	assert.Equal(t, StatePayingOut, rig.storedState("bones"))
	_, _, experience := rig.payers.calls()
	assert.Len(t, experience, 1, "one try at a seat")
}

// The reward calls at a seat are made with the seat's credential: the
// connection's (ADR-0079).
func TestSeated_Owed_PaidWithTheSeatsCredential(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("bones", experienceOwed)

	rig.seat(t)

	rig.payers.mu.Lock()
	defer rig.payers.mu.Unlock()
	assert.Equal(t, []string{"Bearer member-token"}, rig.payers.experienceAuths)
}

// The seat is never delayed by the payment: its quest list is sent while a
// reward call still waits, and Seated has long returned (R45, R28).
func TestSeated_PaymentWaits_SeatNotDelayed(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("bones", experienceOwed)
	hold := make(chan struct{})
	rig.payers.experienceHold = hold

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
	assert.Equal(t, StatePayingOut, list.Held[0].State, "the list came while the grant waited")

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
	rig.payingOut("bones", experienceOwed)
	rig.payers.experienceHold = make(chan struct{}) // never closed
	rig.module.Seated(seatCtx(), rig.member, rig.character)
	rig.awaitList(t)
	require.Eventually(t, func() bool {
		_, _, experience := rig.payers.calls()
		return len(experience) == 1
	}, time.Second, time.Millisecond, "the first grant is waiting")

	rig.module.Seated(seatCtx(), rig.member, rig.character)

	// awaitList waits a second, well within seatPayoutTimeout: the first
	// payment was stopped, not waited out
	require.Less(t, time.Second, seatPayoutTimeout)
	rig.awaitList(t)
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
	_, _, experience := rig.payers.calls()
	require.Len(t, experience, 2)
	assert.Equal(t, experience[0], experience[1])
	assert.Equal(t, int64(300), rig.payers.granted())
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
	assert.Zero(t, rig.payers.gold(), "the gold is mailed")
	assert.Len(t, rig.store.mailedLetters(t), 1)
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
	assert.Empty(t, rig.store.mailedLetters(t))
	assert.True(t, rig.messenger.quiet())

	rig.store.mu.Lock()
	rig.store.owedErr = nil
	rig.store.mu.Unlock()
	rig.seat(t)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
}

// A seat whose load fails pays nothing: there is no tracker (R37).
func TestSeated_LoadFails_NothingPaid(t *testing.T) {
	rig := newOwedRig(t)
	rig.payingOut("talk", OwedReward{Kind: RewardGold, Amount: 50})
	rig.store.loadErr = errors.New("database down")

	rig.seatSettled(t)

	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits)
	assert.Empty(t, rig.store.mailedLetters(t))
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

// MailGold is what the repository writes: owed gold marked mailed with its
// letter kept, the quest done with nothing left owed; gold not owed is not
// mailed.
func (f *fakeStore) MailGold(_ context.Context, c Completion, letter MailboxLetterRequest) (bool, bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, false, f.err
	}
	if f.mailErr != nil {
		return false, false, f.mailErr
	}
	if current, owed := f.owed[c][RewardGold]; !owed || current != "" {
		return false, false, nil
	}
	f.owed[c][RewardGold] = RewardMailed
	f.letters = append(f.letters, letter)
	row := f.rows[c.CharacterID][c.QuestID]
	left := false
	for _, outcome := range f.owed[c] {
		left = left || outcome == ""
	}
	if row.State == StatePayingOut && !left {
		row.State = StateDone
		f.rows[c.CharacterID][c.QuestID] = row
	}
	return true, row.State == StateDone, nil
}

func (f *fakeStore) setMailErr(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.mailErr = err
}

// mailedLetters is every letter request written, decoded.
func (f *fakeStore) mailedLetters(t *testing.T) []*eventspb.LetterRequested {
	t.Helper()
	f.mu.Lock()
	letters := append([]MailboxLetterRequest(nil), f.letters...)
	f.mu.Unlock()
	out := make([]*eventspb.LetterRequested, 0, len(letters))
	for _, letter := range letters {
		out = append(out, decodeLetter(t, letter))
	}
	return out
}

func decodeLetter(t *testing.T, letter MailboxLetterRequest) *eventspb.LetterRequested {
	t.Helper()
	var request eventspb.LetterRequested
	require.NoError(t, proto.Unmarshal(letter.Payload, &request))
	return &request
}
