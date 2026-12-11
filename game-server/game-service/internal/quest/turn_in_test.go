package quest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
)

// FS-VHYYH §C R24, R27; §F R38–R44, R46, R47; ADR-0123. I-VHYYH-10.

// errUnknownOutcome is a call that ran out of time: it may have landed.
var errUnknownOutcome = errors.New("context deadline exceeded")

// fakePayers are items-, wallet- and character-service as a turn-in reaches
// them, each deduplicating by the caller's key as the real ones do.
type fakePayers struct {
	mu sync.Mutex

	// grant ids granted, with what they minted; minted counts every item
	grants map[string][]types.TemplateGrant
	minted int
	// every grant id asked, in order
	grantCalls []string
	// the next grant answers this and mints nothing; with bagFailures above
	// 0, that many more grants do
	bagErr      error
	bagFailures int
	// the next bagLosesAnswers grants each mint, when not granted before,
	// and then answer errUnknownOutcome
	bagLosesAnswers int

	// keys credited, with the gold
	credits     map[string]int64
	creditCalls []string
	// every credit answers this and credits nothing; with purseFailures
	// above 0, only that many more credits do, and the rest go through
	purseErr      error
	purseFailures int
	// the next credit credits and then answers errUnknownOutcome
	creditLosesAnswer bool
	// the next creditHangs credits each wait for their context to end, which
	// answers the context's error and credits nothing
	creditHangs int
	// called at each credit, before anything else
	onCredit func()
	// the next credit waits for it to close, or for its context to end,
	// which answers the context's error and credits nothing
	creditHold chan struct{}
	// the authorization each credit's context carries outgoing
	creditAuths []string

	// keys granted, with the experience; the character's total
	experience  map[string]int64
	total       int64
	grantXPCall []string
	// every experience grant answers this and adds nothing; with
	// progressionFailures above 0, only that many more grants do
	progressionErr      error
	progressionFailures int
	// the next experience grant waits for it to close, or for its context to
	// end, which answers the context's error and adds nothing
	experienceHold chan struct{}
	// the authorization each experience grant's context carries outgoing
	experienceAuths []string
}

func newFakePayers() *fakePayers {
	return &fakePayers{grants: map[string][]types.TemplateGrant{}, credits: map[string]int64{}, experience: map[string]int64{}}
}

func (p *fakePayers) payers() Payers {
	return Payers{Bag: p, Purse: p, Progression: p}
}

func (p *fakePayers) GrantTemplatesToBag(_ context.Context, grantID string, _ uuid.UUID, items []types.TemplateGrant) (bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.grantCalls = append(p.grantCalls, grantID)
	if p.bagErr != nil {
		err := p.bagErr
		if p.bagFailures--; p.bagFailures <= 0 {
			p.bagErr = nil
		}
		return false, err
	}
	_, granted := p.grants[grantID]
	if !granted {
		p.grants[grantID] = items
		for _, item := range items {
			p.minted += item.Quantity
		}
	}
	if p.bagLosesAnswers > 0 {
		p.bagLosesAnswers--
		return false, errUnknownOutcome
	}
	return granted, nil
}

func (p *fakePayers) Credit(ctx context.Context, amount int64, key string) (bool, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.creditCalls = append(p.creditCalls, key)
	md, _ := metadata.FromOutgoingContext(ctx)
	p.creditAuths = append(p.creditAuths, strings.Join(md.Get("authorization"), ","))
	if spy := p.onCredit; spy != nil {
		p.mu.Unlock()
		spy()
		p.mu.Lock()
	}
	if p.creditHangs > 0 {
		p.creditHangs--
		p.mu.Unlock()
		<-ctx.Done()
		p.mu.Lock()
		return false, ctx.Err()
	}
	if hold := p.creditHold; hold != nil {
		p.creditHold = nil
		p.mu.Unlock()
		select {
		case <-hold:
			p.mu.Lock()
		case <-ctx.Done():
			p.mu.Lock()
			return false, ctx.Err()
		}
	}
	if p.purseErr != nil {
		err := p.purseErr
		if p.purseFailures > 0 {
			if p.purseFailures--; p.purseFailures == 0 {
				p.purseErr = nil
			}
		}
		return false, err
	}
	if _, credited := p.credits[key]; credited {
		return false, nil
	}
	p.credits[key] = amount
	if p.creditLosesAnswer {
		p.creditLosesAnswer = false
		return false, errUnknownOutcome
	}
	return true, nil
}

func (p *fakePayers) GrantKeyedExperience(ctx context.Context, _, _ uuid.UUID, key string, amount int64) (types.ExperienceGrant, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.grantXPCall = append(p.grantXPCall, key)
	md, _ := metadata.FromOutgoingContext(ctx)
	p.experienceAuths = append(p.experienceAuths, strings.Join(md.Get("authorization"), ","))
	if hold := p.experienceHold; hold != nil {
		p.experienceHold = nil
		p.mu.Unlock()
		select {
		case <-hold:
			p.mu.Lock()
		case <-ctx.Done():
			p.mu.Lock()
			return types.ExperienceGrant{}, ctx.Err()
		}
	}
	if p.progressionErr != nil {
		err := p.progressionErr
		if p.progressionFailures > 0 {
			if p.progressionFailures--; p.progressionFailures == 0 {
				p.progressionErr = nil
			}
		}
		return types.ExperienceGrant{}, err
	}
	if _, granted := p.experience[key]; granted {
		return types.ExperienceGrant{Level: 3, Experience: p.total}, nil
	}
	p.experience[key] = amount
	p.total += amount
	return types.ExperienceGrant{Applied: true, Level: 3, Experience: p.total}, nil
}

// gold is every gold credited, experience every experience granted.
func (p *fakePayers) gold() int64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	var sum int64
	for _, amount := range p.credits {
		sum += amount
	}
	return sum
}

func (p *fakePayers) granted() int64 {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.total
}

func (p *fakePayers) items() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.minted
}

func (p *fakePayers) calls() (grants, credits, experience []string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]string(nil), p.grantCalls...), append([]string(nil), p.creditCalls...), append([]string(nil), p.grantXPCall...)
}

// BeginPayout and SettleReward keep the owed rewards as the repository does.
func (f *fakeStore) BeginPayout(_ context.Context, c Completion, owed []OwedReward) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	if f.payoutErr != nil {
		return false, f.payoutErr
	}
	row, exists := f.rows[c.CharacterID][c.QuestID]
	if f.payoutNotBegun {
		f.payoutNotBegun = false
		return false, nil
	}
	if !exists || row.State != StateReady || row.Completion != c.Number {
		return false, nil
	}
	row.State = StatePayingOut
	if len(owed) == 0 {
		row.State = StateDone
	}
	f.rows[c.CharacterID][c.QuestID] = row
	f.owed[c] = map[RewardKind]RewardOutcome{}
	f.owedAmounts[c] = map[RewardKind]int64{}
	for _, reward := range owed {
		f.owed[c][reward.Kind] = ""
		f.owedAmounts[c][reward.Kind] = reward.Amount
	}
	if lost := f.payoutLosesAnswer; lost != nil {
		f.payoutLosesAnswer = nil
		return false, lost
	}
	return true, nil
}

func (f *fakeStore) SettleReward(_ context.Context, c Completion, kind RewardKind, outcome RewardOutcome) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	if f.settleErr != nil {
		return false, f.settleErr
	}
	if current, owed := f.owed[c][kind]; owed && current == "" {
		f.owed[c][kind] = outcome
	}
	row := f.rows[c.CharacterID][c.QuestID]
	left := false
	for _, outcome := range f.owed[c] {
		left = left || outcome == ""
	}
	if row.State == StatePayingOut && !left {
		row.State = StateDone
		f.rows[c.CharacterID][c.QuestID] = row
	}
	return row.State == StateDone, nil
}

// owedOutcomes is the completion's owed rewards with their outcomes.
func (f *fakeStore) owedOutcomes(c Completion) map[RewardKind]RewardOutcome {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := map[RewardKind]RewardOutcome{}
	for kind, outcome := range f.owed[c] {
		out[kind] = outcome
	}
	return out
}

const superiorHealPotion = "aa900000-0000-0000-0000-000000000003"

// turnInQuests are the quests turn-ins are tried on, every one from the
// warden: one with every kind of reward, one with gold and experience but no
// item, one giving only an item, and one following the first.
func turnInQuests() *Catalogue {
	objective := []Objective{{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: "Escape"}}
	quest := func(id string, rewards Rewards) Definition {
		return Definition{ID: id, Name: id, Giver: "warden", TurnIn: "warden", Objectives: objective, Rewards: rewards}
	}
	after := quest("after", Rewards{Gold: 5})
	after.Prerequisites.Quests = []string{"bones"}
	return newCatalogue([]Definition{
		quest("bones", Rewards{Gold: 150, Experience: 300, Items: []ItemReward{{TemplateID: superiorHealPotion, Name: "Superior Heal Potion", Quantity: 2}}}),
		quest("talk", Rewards{Gold: 50, Experience: 100}),
		quest("potion", Rewards{Items: []ItemReward{{TemplateID: superiorHealPotion, Name: "Superior Heal Potion", Quantity: 1}}}),
		after,
	})
}

// newTurnInRig is a quest rig over turnInQuests with the member seated by the
// warden and questID stored ready to turn in.
func newTurnInRig(t *testing.T, questID string) *questRig {
	t.Helper()
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	rig.stored(StateReady, questID, 1)
	rig.seat(t)
	return rig
}

func (r *questRig) turnIn(questID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	return r.module.TurnIn(ctx, r.member, r.character, questID)
}

func (r *questRig) completion(questID string) Completion {
	return Completion{CharacterID: r.character, QuestID: questID, Number: 1}
}

func (r *questRig) storedState(questID string) State {
	row, _ := r.store.row(r.character, questID)
	return row.State
}

// awaitRewarded is the quest list and then the quest_rewarded the member is
// sent, in that order (R47).
func (r *questRig) awaitRewarded(t *testing.T) (QuestList, map[string]interface{}) {
	t.Helper()
	list := r.awaitList(t)
	message, ok := r.messenger.await()
	require.True(t, ok, "what was given is sent")
	require.Equal(t, string(constants.ActionQuestRewarded), message.action)
	return list, message.payload
}

// The RED of the issue: a full bag refuses the turn-in bag_full, nothing is
// given, no gold is credited, and the quest stays ready to turn in (R39).
func TestTurnIn_BagFull_RefusedAndNothingChanged(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagErr = fmt.Errorf("grant: %w", types.ErrBagFull)

	err := rig.turnIn("bones")

	assert.Equal(t, ReasonBagFull, reasonOf(err))
	assert.Equal(t, StateReady, rig.storedState("bones"))
	state, _ := rig.module.seats.byMemberTracker(rig.member).stateOf("bones")
	assert.Equal(t, StateReady, state.state)
	assert.Zero(t, rig.payers.items())
	assert.Zero(t, rig.payers.gold())
	assert.Zero(t, rig.payers.granted())
	_, credits, experience := rig.payers.calls()
	assert.Empty(t, credits, "no gold is asked for")
	assert.Empty(t, experience)
	assert.Empty(t, rig.store.owedOutcomes(rig.completion("bones")))
	assert.True(t, rig.messenger.quiet(), "a refusal sends no list")
}

// A turn-in at the NPC gives every item, the gold and the experience, each
// exactly once, and the quest is done; the list is sent, then what was given
// (R24, R39–R43, R47).
func TestTurnIn_Ready_EveryRewardOnceAndDone(t *testing.T) {
	rig := newTurnInRig(t, "bones")

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, 2, rig.payers.items())
	assert.Equal(t, int64(150), rig.payers.gold())
	assert.Equal(t, int64(300), rig.payers.granted())
	grants, credits, experience := rig.payers.calls()
	assert.Len(t, grants, 1, "the items in one call")
	assert.Len(t, credits, 1)
	assert.Len(t, experience, 1)
	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardLanded, RewardExperience: RewardLanded}, rig.store.owedOutcomes(rig.completion("bones")))

	list, rewarded := rig.awaitRewarded(t)
	assert.Empty(t, list.Held, "a done quest is not held")
	encoded, err := json.Marshal(rewarded)
	require.NoError(t, err)
	assert.JSONEq(t, `{"quest_id":"bones","state":"done","given":{"gold":150,"experience":300,"items":[{"template_id":"`+superiorHealPotion+`","quantity":2}]},"mailed":{"gold":0},"at_turn_in":true}`, string(encoded))
	assert.Empty(t, rig.store.mailedLetters(t), "gold that landed is never mailed")

	// a second turn-in gives nothing more
	assert.Equal(t, ReasonNotHeld, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, 2, rig.payers.items())
	assert.Equal(t, int64(150), rig.payers.gold())
}

// The experience that lands is told to the game, so the member's records and
// live body take it without a reseat (R46): what this grant added, and what
// character-service holds after.
func TestTurnIn_ExperienceLands_GameTold(t *testing.T) {
	rig := newTurnInRig(t, "bones")

	require.NoError(t, rig.turnIn("bones"))

	rig.game.mu.Lock()
	defer rig.game.mu.Unlock()
	require.Len(t, rig.game.landed, 1)
	assert.Equal(t, experienceLanded{rig.member, rig.character, 300, types.ExperienceGrant{Applied: true, Level: 3, Experience: 300}}, rig.game.landed[0])
}

// An experience grant answered as already granted added nothing: the game is
// told 0 added, with what character-service holds.
func TestTurnIn_ExperienceAlreadyGranted_GameToldNothingAdded(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	key := rewardKeyOf(rig.completion("bones")).of(RewardExperience)
	rig.payers.experience[key] = 300
	rig.payers.total = 300

	require.NoError(t, rig.turnIn("bones"))

	rig.game.mu.Lock()
	defer rig.game.mu.Unlock()
	require.Len(t, rig.game.landed, 1)
	assert.Equal(t, int64(0), rig.game.landed[0].added)
	assert.Equal(t, int64(300), rig.game.landed[0].after.Experience)
}

// An item grant whose answer is lost on all three tries answers try_again
// and leaves the quest ready; the repeated turn-in's grant, under the same
// key, is answered as already granted, and no second item is minted (R44,
// Edge States, ADR-0125).
func TestTurnIn_ItemGrantUnknown_TryAgainThenNoSecondItem(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagLosesAnswers = 3

	err := rig.turnIn("bones")

	assert.Equal(t, ReasonTryAgain, reasonOf(err))
	assert.Equal(t, StateReady, rig.storedState("bones"))
	_, credits, experience := rig.payers.calls()
	assert.Empty(t, credits, "nothing else is given before the items are known landed")
	assert.Empty(t, experience)
	assert.True(t, rig.messenger.quiet())

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, 2, rig.payers.items(), "no second item")
	grants, _, _ := rig.payers.calls()
	require.Len(t, grants, 4, "three tries, then one at the second turn-in")
	for _, grant := range grants {
		assert.Equal(t, grants[0], grant, "the same key on every attempt")
	}
	assert.Equal(t, StateDone, rig.storedState("bones"))
	_, rewarded := rig.awaitRewarded(t)
	assert.Len(t, rewarded["given"].(map[string]interface{})["items"], 1, "the items are told as given")
}

// A missing item template is logged loudly and answered try_again; nothing
// changes.
func TestTurnIn_ItemTemplateMissing_TryAgain(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagErr = fmt.Errorf("resolve: %w", types.ErrItemTemplateUnknown)

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, StateReady, rig.storedState("bones"))
}

// The character not the member's at items-service is no grant: try_again.
func TestTurnIn_ItemCharacterNotFound_TryAgain(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.bagErr = fmt.Errorf("grant: %w", types.ErrCharacterNotFound)

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, StateReady, rig.storedState("bones"))
}

// A paying out that cannot be stored answers try_again with the quest ready;
// the turn-in again replays the items and goes on.
func TestTurnIn_PayoutNotStored_TryAgainThenGoesOn(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.store.payoutErr = errors.New("connection refused")

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, StateReady, rig.storedState("bones"))
	assert.Zero(t, rig.payers.gold())

	rig.store.payoutErr = nil
	require.NoError(t, rig.turnIn("bones"))
	assert.Equal(t, 2, rig.payers.items())
	assert.Equal(t, int64(150), rig.payers.gold())
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// A gold credit of unknown outcome is tried three times, the same call under
// the same key, and is never left for a later seat: after the third the gold
// is mailed, in a letter whose gold carries the credit's own key, so a credit
// that did land is replayed by the claim, not paid twice (R44, R45,
// ADR-0124, ADR-0125). The experience landed, so the quest is done and the
// member told what was given and what was mailed.
func TestTurnIn_GoldUnknownThrice_MailedUnderTheSameKeyAndDone(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.purseErr = errUnknownOutcome

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardMailed, RewardExperience: RewardLanded}, rig.store.owedOutcomes(rig.completion("bones")))
	letters := rig.store.mailedLetters(t)
	require.Len(t, letters, 1)
	_, credits, _ := rig.payers.calls()
	require.Len(t, credits, 3, "three tries, then the mailbox")
	assert.Equal(t, []string{credits[0], credits[0], credits[0]}, credits, "the same key on every try")
	assert.Equal(t, credits[0], letters[0].GetEnclosures()[0].GetCreditKey(), "the letter's gold carries the credit's key")
	assert.Equal(t, int64(150), letters[0].GetEnclosures()[0].GetGold())

	list, rewarded := rig.awaitRewarded(t)
	assert.Empty(t, list.Held)
	assert.Equal(t, "done", rewarded["state"])
	assert.Equal(t, map[string]interface{}{"gold": int64(0), "experience": int64(300), "items": []map[string]interface{}{{"template_id": superiorHealPotion, "quantity": 2}}}, rewarded["given"])
	assert.Equal(t, map[string]interface{}{"gold": int64(150)}, rewarded["mailed"])

	// a later seat finds nothing owed
	rig.seat(t)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	_, credits, _ = rig.payers.calls()
	assert.Len(t, credits, 3, "never credited again")
}

// With the experience unknown too, after three tries each the gold is mailed
// and the experience stays owed, the quest paying out, for the next seat,
// which grants it once more under the same key (R45, ADR-0125).
func TestTurnIn_GoldAndExperienceUnknown_GoldMailedExperienceOwed(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.purseErr = errUnknownOutcome
	rig.payers.progressionErr = errUnknownOutcome

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, StatePayingOut, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardMailed, RewardExperience: ""}, rig.store.owedOutcomes(rig.completion("bones")))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "paying_out", rewarded["state"])
	assert.Equal(t, map[string]interface{}{"gold": int64(150)}, rewarded["mailed"])

	// a turn-in while paying out is refused: its rewards are on their way
	assert.Equal(t, ReasonNotReady, reasonOf(rig.turnIn("bones")))

	rig.payers.progressionErr = nil
	rig.seat(t)
	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Len(t, rig.store.mailedLetters(t), 1, "the gold is mailed once")
	_, credits, experience := rig.payers.calls()
	assert.Len(t, credits, 3)
	require.Len(t, experience, 4, "three at the turn-in, one at the seat")
	for _, key := range experience {
		assert.Equal(t, experience[0], key, "the same call, the same key")
	}
}

// A gold credit refused outright (the token rejected) is not tried again, as
// a second try would be refused the same; it is mailed at once: the member is
// told where the gold is either way (ADR-0125).
func TestTurnIn_GoldRefused_MailedWithoutAnotherTry(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.purseErr = fmt.Errorf("credit 50 gold: %w: %w", types.ErrWalletRefused, status.Error(codes.Unauthenticated, "token expired"))

	require.NoError(t, rig.turnIn("talk"))

	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
	_, credits, _ := rig.payers.calls()
	assert.Len(t, credits, 1, "a refusal is not tried again")
}

// Gold whose letter cannot be written stays owed, the quest paying out; the
// next seat mails it.
func TestTurnIn_GoldUnknownMailNotWritten_MailedAtTheNextSeat(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.payers.purseErr = errUnknownOutcome
	rig.store.setMailErr(errors.New("connection refused"))

	require.NoError(t, rig.turnIn("talk"))

	assert.Equal(t, StatePayingOut, rig.storedState("talk"))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "paying_out", rewarded["state"])
	assert.Equal(t, map[string]interface{}{"gold": int64(0)}, rewarded["mailed"])

	rig.store.setMailErr(nil)
	rig.seat(t)
	assert.Len(t, rig.store.mailedLetters(t), 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
	_, credits, _ := rig.payers.calls()
	assert.Len(t, credits, 3, "the turn-in's three tries, never credited again")
}

// The character gone at character-service gives the experience up for good:
// it is never tried again, and the quest is done with the rest landed.
func TestTurnIn_CharacterGone_ExperienceGivenUp(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.payers.progressionErr = fmt.Errorf("grant: %w", types.ErrCharacterNotFound)

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardLanded, RewardExperience: RewardGivenUp}, rig.store.owedOutcomes(rig.completion("bones")))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, int64(0), rewarded["given"].(map[string]interface{})["experience"], "given up is not given")
}

// A reward that landed but could not be recorded stays owed in the store; the
// quest stays paying out, and its next attempt is answered already applied.
func TestTurnIn_LandedNotRecorded_StaysPayingOut(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.store.settleErr = errors.New("connection refused")

	require.NoError(t, rig.turnIn("talk"))

	assert.Equal(t, StatePayingOut, rig.storedState("talk"))
	assert.Equal(t, int64(50), rig.payers.gold())
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "paying_out", rewarded["state"])
}

// A quest with no item reward goes straight to paying out: no item call.
func TestTurnIn_NoItemReward_StraightToPayingOut(t *testing.T) {
	rig := newTurnInRig(t, "talk")

	require.NoError(t, rig.turnIn("talk"))

	grants, credits, experience := rig.payers.calls()
	assert.Empty(t, grants)
	assert.Len(t, credits, 1)
	assert.Len(t, experience, 1)
	assert.Equal(t, StateDone, rig.storedState("talk"))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, []map[string]interface{}{}, rewarded["given"].(map[string]interface{})["items"], "items never null")
}

// A quest giving only items is done once they land: nothing is owed.
func TestTurnIn_OnlyItems_DoneAtOnce(t *testing.T) {
	rig := newTurnInRig(t, "potion")

	require.NoError(t, rig.turnIn("potion"))

	assert.Equal(t, 1, rig.payers.items())
	_, credits, experience := rig.payers.calls()
	assert.Empty(t, credits)
	assert.Empty(t, experience)
	assert.Equal(t, StateDone, rig.storedState("potion"))
	_, rewarded := rig.awaitRewarded(t)
	assert.Equal(t, "done", rewarded["state"])
}

// A done quest is never available again (R27); the one following it is.
func TestTurnIn_Done_NeverAvailableAgain(t *testing.T) {
	rig := newTurnInRig(t, "bones")

	require.NoError(t, rig.turnIn("bones"))
	list, _ := rig.awaitRewarded(t)

	assert.NotContains(t, list.Available, "bones")
	assert.Contains(t, list.Available, "after", "its follower opens")
	assert.Equal(t, ReasonNotAvailable, reasonOf(rig.accept("bones")))
}

// Refused with the right reason, nothing given: not ready, not held, paying
// out, done, unknown, and away from the turn-in NPC (R24, R25).
func TestTurnIn_Refusals(t *testing.T) {
	cases := []struct {
		name   string
		state  State
		reach  bool
		quest  string
		reason string
	}{
		{"in progress", StateInProgress, true, "bones", ReasonNotReady},
		{"paying out", StatePayingOut, true, "bones", ReasonNotReady},
		{"done", StateDone, true, "bones", ReasonNotHeld},
		{"not held", "", true, "bones", ReasonNotHeld},
		{"unknown", StateReady, true, "nothing", ReasonUnknownQuest},
		{"out of reach", StateReady, false, "bones", ReasonNotHere},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newQuestRig(t)
			rig.module.catalogue = turnInQuests()
			if tc.state != "" {
				rig.stored(tc.state, "bones", 1)
			}
			if !tc.reach {
				rig.game.inReach = map[string]bool{}
			}
			rig.seat(t)

			assert.Equal(t, tc.reason, reasonOf(rig.turnIn(tc.quest)))
			grants, credits, experience := rig.payers.calls()
			assert.Empty(t, grants)
			assert.Empty(t, credits)
			assert.Empty(t, experience)
		})
	}
}

// A quest moved on by another pod since this tracker loaded it is not paid
// twice: the payout is not begun, the tracker takes what is stored and the
// list is sent.
func TestTurnIn_NotStoredReady_ResyncedAndRefused(t *testing.T) {
	rig := newTurnInRig(t, "talk")
	rig.stored(StatePayingOut, "talk", 1)

	assert.Equal(t, ReasonNotReady, reasonOf(rig.turnIn("talk")))

	list := rig.awaitList(t)
	require.Len(t, list.Held, 1)
	assert.Equal(t, StatePayingOut, list.Held[0].State)
	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits, "the other pod pays what it stored")
}

// A command in flight makes the turn-in busy (R26).
func TestTurnIn_WhileAnotherCommand_Busy(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	release, ok := rig.module.guards.try(rig.member)
	require.True(t, ok)
	defer release()

	assert.Equal(t, ReasonBusy, reasonOf(rig.turnIn("bones")))
}

// A pod built without the reward services answers try_again.
func TestTurnIn_NoPayers_TryAgain(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.module.payers = Payers{}

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	assert.Equal(t, StateReady, rig.storedState("bones"))
}

// Every reward call of one completion carries a key derived from the
// character, the quest and the completion number, the same on every attempt
// (R38), suffixed by its kind.
func TestTurnIn_Keys_DerivedFromCharacterQuestAndCompletion(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "bones", State: StateReady, Progress: []int{1}, Completion: 2})
	rig.seat(t)

	require.NoError(t, rig.turnIn("bones"))

	base := fmt.Sprintf("quest:%s:bones:2", rig.character)
	grants, credits, experience := rig.payers.calls()
	assert.Equal(t, []string{base + ":items"}, grants)
	assert.Equal(t, []string{base + ":gold"}, credits)
	assert.Equal(t, []string{base + ":experience"}, experience)
}

// The keys of every shipped quest fit every service's key: an items grant id
// at most 200 characters, a character-service key at most 255. So does every
// key of the longest id the loader takes, at the largest completion number.
func TestRewardKeys_ShippedQuests_FitEveryService(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)
	for _, def := range catalogue.All() {
		key := rewardKeyOf(Completion{CharacterID: uuid.New(), QuestID: def.ID, Number: 1})
		assert.LessOrEqual(t, len(key.items()), 200, def.ID)
		assert.LessOrEqual(t, len(key.of(RewardExperience)), 255, def.ID)
		assert.True(t, strings.HasPrefix(string(key), "quest:"))
	}

	longest := rewardKeyOf(Completion{CharacterID: uuid.New(), QuestID: strings.Repeat("q", maxQuestIDLength), Number: math.MaxInt32})
	assert.LessOrEqual(t, len(longest.items()), 200)
	assert.LessOrEqual(t, len(longest.of(RewardExperience)), 255)
	assert.Positive(t, maxQuestIDLength)
}

// A quest made ready by counting on the tick keeps its stored completion
// number: the turn-in's keys carry it.
func TestTurnIn_AfterCounting_KeyKeepsTheStoredCompletion(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "talk", State: StateInProgress, Progress: []int{0}, Completion: 2})
	rig.seat(t)

	rig.module.ConsumeFact(facts.Fact{Kind: facts.KindRunEscaped, MemberID: rig.member, CharacterID: rig.character, Count: 1})
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, string(constants.ActionQuestProgress), progress.action)

	require.NoError(t, rig.turnIn("talk"))

	_, credits, _ := rig.payers.calls()
	assert.Equal(t, []string{fmt.Sprintf("quest:%s:talk:2:gold", rig.character)}, credits)
}

// A turn-in right after the last objective is met, before any saver pass
// has stored it ready, saves it first and goes through: never items in the
// bag with not_ready (R23, R24, R34).
func TestTurnIn_RightAfterTheLastObjective_SavedFirstAndDone(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.module.ConsumeFact(facts.Fact{Kind: facts.KindRunEscaped, MemberID: rig.member, CharacterID: rig.character, Count: 1})
	_, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, StateInProgress, rig.storedState("bones"), "the saver has not run")

	require.NoError(t, rig.turnIn("bones"))

	assert.Equal(t, StateDone, rig.storedState("bones"))
	assert.Equal(t, 2, rig.payers.items())
	assert.Equal(t, int64(150), rig.payers.gold())
}

// A quest made ready here that cannot be saved is not turned in: try_again,
// and nothing is granted.
func TestTurnIn_ReadyNotSaved_TryAgainNothingGranted(t *testing.T) {
	rig := newQuestRig(t)
	rig.module.catalogue = turnInQuests()
	rig.stored(StateInProgress, "bones", 0)
	rig.seat(t)
	rig.module.ConsumeFact(facts.Fact{Kind: facts.KindRunEscaped, MemberID: rig.member, CharacterID: rig.character, Count: 1})
	_, ok := rig.messenger.await()
	require.True(t, ok)
	rig.store.saveErr = errors.New("connection refused")

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))

	grants, credits, _ := rig.payers.calls()
	assert.Empty(t, grants)
	assert.Empty(t, credits)
}

// A payout not begun while the quest is still ready here and stored ready
// answers try_again, never not_ready: the items may have landed, and the
// turn-in again replays them under the same key, minting none.
func TestTurnIn_PayoutNotBegunStillReady_TryAgainThenNoSecondItem(t *testing.T) {
	rig := newTurnInRig(t, "bones")
	rig.store.payoutNotBegun = true

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn("bones")))
	rig.awaitList(t) // the resync's
	assert.Equal(t, 2, rig.payers.items())

	require.NoError(t, rig.turnIn("bones"))
	assert.Equal(t, 2, rig.payers.items(), "no second item")
	assert.Equal(t, StateDone, rig.storedState("bones"))
}

// FS-S7HGK §C R11, R12; ADR-0127 Decisions 2, 4. I-S7HGK-3: a board quest
// accepted in period n and turned in at the board in period n+2 pays under
// n's key.
func TestTurnIn_BoardQuestAcceptedInN_TurnedInInNPlusTwo_KeyCarriesN(t *testing.T) {
	rig := newBoardRig(t)
	rig.seat(t)
	quest := rig.posted[0]
	def, _ := rig.module.catalogue.Definition(quest)
	require.NoError(t, rig.accept(quest))
	rig.awaitList(t)
	rig.module.ConsumeFact(facts.Fact{Kind: def.Objectives[0].Kind, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, string(StateReady), progress.payload["state"])

	rig.clock.advance(48 * time.Hour)
	require.Equal(t, rig.period+2, defaultBoardPeriods.number(rig.clock.now()))
	require.NoError(t, rig.turnIn(quest))

	_, credits, _ := rig.payers.calls()
	assert.Equal(t, []string{fmt.Sprintf("quest:%s:%s:%d:gold", rig.character, quest, rig.period)}, credits)
}

// FS-S7HGK §C R11, R12; ADR-0127 Decisions 2, 3. I-S7HGK-4: one board quest
// done in two periods is paid in full both times, each under its own
// period's keys: the second item grant and gold credit are not answered as
// already applied, and the first period's are never asked again.
func TestTurnIn_BoardQuestDoneInTwoPeriods_PaidInFullBothTimes(t *testing.T) {
	rig := newBoardRig(t)
	definitions := rig.module.catalogue.All()
	for i := range definitions {
		if definitions[i].IsBoardQuest() {
			definitions[i].Rewards = Rewards{Gold: 100, Items: []ItemReward{{TemplateID: superiorHealPotion, Name: "Superior Heal Potion", Quantity: 1}}}
		}
	}
	rig.module.catalogue = newCatalogue(definitions)
	next := rig.module.catalogue.posting(CadenceDaily, rig.period+1, rig.character, 1)
	quest := ""
	for _, id := range rig.posted {
		if next.holds(id) {
			quest = id
			break
		}
	}
	require.NotEmpty(t, quest, "two postings of three from four share a quest")
	def, _ := rig.module.catalogue.Definition(quest)
	rig.seat(t)

	complete := func() {
		t.Helper()
		require.NoError(t, rig.accept(quest))
		rig.awaitList(t)
		rig.module.ConsumeFact(facts.Fact{Kind: def.Objectives[0].Kind, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})
		progress, ok := rig.messenger.await()
		require.True(t, ok)
		require.Equal(t, string(StateReady), progress.payload["state"])
		require.NoError(t, rig.turnIn(quest))
		rig.awaitRewarded(t)
		require.Equal(t, StateDone, rig.storedState(quest))
	}

	complete()
	rig.clock.advance(24 * time.Hour)
	require.Equal(t, rig.period+1, defaultBoardPeriods.number(rig.clock.now()))
	complete()

	first := fmt.Sprintf("quest:%s:%s:%d", rig.character, quest, rig.period)
	second := fmt.Sprintf("quest:%s:%s:%d", rig.character, quest, rig.period+1)
	grants, credits, _ := rig.payers.calls()
	assert.Equal(t, []string{first + ":items", second + ":items"}, grants, "each period's grant, once")
	assert.Equal(t, []string{first + ":gold", second + ":gold"}, credits, "each period's credit, once")
	assert.Equal(t, 2, rig.payers.items(), "the second grant minted: not already applied")
	assert.Equal(t, int64(200), rig.payers.gold(), "the second credit landed: not already applied")
	assert.Equal(t, map[RewardKind]RewardOutcome{RewardGold: RewardLanded}, rig.store.owedOutcomes(Completion{CharacterID: rig.character, QuestID: quest, Number: rig.period}), "the first period's owed row untouched")
	row, _ := rig.store.row(rig.character, quest)
	assert.Equal(t, rig.period+1, row.Completion)
}
