package quest

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	The turn-in (FS-VHYYH §C R24, §F R38–R47; ADR-0123, ADR-0124, ADR-0125).

	A ready quest handed to its turn-in NPC is paid in a fixed order:

	0. Before any service is called, the quest is marked as one whose reward
	   was attempted, while it is stored ready (ADR-0129): a ready quest so
	   marked is never withdrawn at its rollover, since a call of unknown
	   outcome may have landed and only the same keys can tell. A mark not
	   written refuses the turn-in, nothing called.
	1. Items first, into the bag, all of them in one call or none. A bag too
	   full refuses the turn-in bag_full, nothing given. Any other failure is
	   tried again, up to three tries (reward_tries.go, ADR-0125); still
	   failing, it answers try_again and the quest stays ready to turn in: the
	   grant may have landed, and the next turn-in's grant, under the same
	   key, answers that it already had. Items are never mailed.
	2. Then, in one transaction, the quest becomes paying out and its gold and
	   experience are stored as owed rewards (done at once when it owes none).
	3. Then each owed reward is given through its own service, under the same
	   key on every attempt, up to three tries each (ADR-0125); each that lands
	   is recorded, and the quest is done with the last. Experience still of
	   unknown outcome after its tries stays owed, for payOwed to try again,
	   as the same call, at the character's next seat (R45). Gold whose credit
	   does not land in its tries is mailed instead (mailbox_letter.go,
	   ADR-0124): its letter's gold carries the credit's own key, so the claim
	   replays that credit and the gold is never given twice.

	Every reward key is derived from one quest key, rewardKeyOf: the
	character, the quest and the completion number. Each service gets its own
	suffix of it (items, gold, experience), since items-service's grant ids
	and wallet-service's credit keys are each one key space shared with other
	callers: a grant and a credit of one turn-in never share a key, and every
	key still says which turn-in it belongs to.

	Every call to another service carries the member's credential as the
	command's context carries it outgoing (ADR-0079): the connection's.
*/

// Bag is items-service as a turn-in grants its item rewards, as the member
// whose credential ctx carries.
type Bag interface {
	// GrantTemplatesToBag grants the items into characterID's bag, all or
	// nothing, under grantID. alreadyGranted is a grant id granted before.
	// types.ErrBagFull, types.ErrItemTemplateUnknown and
	// types.ErrCharacterNotFound are a grant that certainly did not land;
	// anything else may have landed.
	GrantTemplatesToBag(ctx context.Context, grantID string, characterID uuid.UUID, items []types.TemplateGrant) (alreadyGranted bool, err error)
}

// Purse is wallet-service as a turn-in credits its gold, to the member whose
// credential ctx carries.
type Purse interface {
	// Credit adds amount once per key; applied false is a key credited
	// before, a success. Any failure leaves the gold owed.
	Credit(ctx context.Context, amount int64, key string) (applied bool, err error)
}

// Progression is character-service as a turn-in grants its experience.
type Progression interface {
	// GrantKeyedExperience adds amount to the character once per key and
	// answers the level and experience after. types.ErrCharacterNotFound is
	// the character gone for good; anything else may have landed.
	GrantKeyedExperience(ctx context.Context, memberID, characterID uuid.UUID, key string, amount int64) (types.ExperienceGrant, error)
}

// Payers are the services a turn-in's quest rewards are given through.
type Payers struct {
	Bag         Bag
	Purse       Purse
	Progression Progression
}

func (p Payers) complete() bool {
	return p.Bag != nil && p.Purse != nil && p.Progression != nil
}

// payoutTimeout bounds the payment of the owed rewards of one turn-in, on a
// context of its own: once the quest is paying out, a command that spent its
// budget on the items still pays what it owes. It holds the gold's and the
// experience's tries, each at their longest (rewardCallsBound), and 2.5 s
// more to record them: 10 s.
const payoutTimeout = 2*rewardCallsBound + 2500*time.Millisecond

// mailTimeout bounds the mailing of owed gold, on a context of its own: a
// credit that ran out the payout's time is still mailed.
const mailTimeout = 2 * time.Second

// Completion is one completion of one quest by one character: what its
// reward keys are derived from (R38).
type Completion struct {
	CharacterID uuid.UUID
	QuestID     string
	// Number is which time the character completes the quest: 1 in v1.
	Number int
}

// RewardKind is a quest reward that can be owed: items land before a quest
// pays out and are never owed (R41).
type RewardKind string

const (
	RewardGold       RewardKind = "gold"
	RewardExperience RewardKind = "experience"
)

// OwedReward is one quest reward stored as owed while its quest pays out.
type OwedReward struct {
	Kind   RewardKind
	Amount int64
}

// RewardOutcome is how an owed reward was settled (R43).
type RewardOutcome string

const (
	// RewardLanded is a reward whose call answered applied or already applied.
	RewardLanded RewardOutcome = "landed"
	// RewardGivenUp is a reward that can never land: its character is gone.
	RewardGivenUp RewardOutcome = "given_up"
	// RewardMailed is gold sent to the member's mailbox in a letter, under its
	// own credit key (ADR-0124): never credited by the quest module again.
	RewardMailed RewardOutcome = "mailed"
)

// owedOf is what a quest still owes once its items have landed: its gold and
// its experience, each when it gives any.
func owedOf(rewards Rewards) []OwedReward {
	var owed []OwedReward
	if rewards.Gold > 0 {
		owed = append(owed, OwedReward{Kind: RewardGold, Amount: int64(rewards.Gold)})
	}
	if rewards.Experience > 0 {
		owed = append(owed, OwedReward{Kind: RewardExperience, Amount: int64(rewards.Experience)})
	}
	return owed
}

// rewardKey is the key of one completion (R38, ADR-0123), the same on every
// attempt; each reward call carries a suffix of it naming its kind.
type rewardKey string

func rewardKeyOf(c Completion) rewardKey {
	return rewardKey(fmt.Sprintf("quest:%s:%s:%d", c.CharacterID, c.QuestID, c.Number))
}

// The longest key each service keeps: items-service's grant id and
// character-service's experience key. wallet-service keeps any length.
const (
	itemGrantIDLimit   = 200
	experienceKeyLimit = 255
)

// maxQuestIDLength is the longest quest id whose every reward key fits every
// service's limit, for any character and any completion number the
// completion column can hold (an INTEGER): the loader refuses a longer one.
var maxQuestIDLength = func() int {
	longest := rewardKeyOf(Completion{CharacterID: uuid.Max, QuestID: "", Number: math.MaxInt32})
	return min(itemGrantIDLimit-len(longest.items()), experienceKeyLimit-len(longest.of(RewardExperience)))
}()

// items is the item grant's grant id.
func (k rewardKey) items() string { return string(k) + ":items" }

// of is the key of an owed reward's call.
func (k rewardKey) of(kind RewardKind) string { return string(k) + ":" + string(kind) }

// Given is what landed in one step of a turn-in (R47).
type Given struct {
	Gold       int64
	Experience int64
	Items      []ItemReward
}

func (g *Given) add(reward OwedReward) {
	switch reward.Kind {
	case RewardGold:
		g.Gold += reward.Amount
	case RewardExperience:
		g.Experience += reward.Amount
	}
}

// payload is what the quest_rewarded message carries of it; items never nil.
func (g Given) payload() map[string]interface{} {
	items := make([]map[string]interface{}, 0, len(g.Items))
	for _, item := range g.Items {
		items = append(items, map[string]interface{}{"template_id": item.TemplateID, "quantity": item.Quantity})
	}
	return map[string]interface{}{"gold": g.Gold, "experience": g.Experience, "items": items}
}

// Mailed is what one step of a turn-in sent to the member's mailbox instead
// of paying it (R47, ADR-0124): only ever gold.
type Mailed struct {
	Gold int64
}

// payload is what the quest_rewarded message carries of it.
func (m Mailed) payload() map[string]interface{} {
	return map[string]interface{}{"gold": m.Gold}
}

// payout is what payOwed did: what landed, what was mailed, and the quest's
// state after.
type payout struct {
	given  Given
	mailed Mailed
	state  State
}

// goldPath is how payOwed pays owed gold.
type goldPath int

const (
	// creditThenMail credits it, and mails it when the credit does not land:
	// a turn-in's payout.
	creditThenMail goldPath = iota
	// mailAtOnce mails it without a credit: gold found owed at a seat, whose
	// earlier credit's outcome is unknown.
	mailAtOnce
)

/**
* TurnIn hands the member's character's quest to its turn-in NPC, as the
* connection's player asked (R24, ADR-0079): when the quest is ready to turn
* in and the NPC stands within talk range of their body in their world. Its
* rewards are paid in the order the file's head describes; the quest list is
* sent, then what was given (R47). Anything else is a *Refusal naming why.
* Every call to another service carries the credential ctx carries outgoing.
* Runs off every loop, under the member's guard (R26).
**/
func (m *Module) TurnIn(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	err := m.guarded(memberID, characterID, func(t *tracker) error { return m.turnIn(ctx, memberID, t, questID) })
	logCommand(ctx, "turn_in", memberID, characterID, questID, err)
	return err
}

func (m *Module) turnIn(ctx context.Context, memberID uuid.UUID, t *tracker, questID string) error {
	def, defined := m.catalogue.Definition(questID)
	if !defined {
		return refuse(wordsUnknownQuest, ReasonUnknownQuest, "no definition of %q", questID)
	}
	current, has := t.stateOf(questID)
	if !has || current.state != StateReady {
		return notReadyRefusal(current.state, has)
	}
	if !m.game.NPCInReach(memberID, def.TurnIn) {
		return refuse(wordsNotHere, ReasonNotHere, "turn-in NPC %s not in reach", def.TurnIn)
	}
	if !m.payers.complete() {
		return refuse(wordsTryAgain, ReasonTryAgain, "no reward services on this pod")
	}
	// made ready on the tick, the quest may not be stored ready yet (the
	// saver is woken, not waited for): it is saved first, so the mark finds
	// it stored ready. A save that matches no row (another acceptance stored)
	// changes nothing, and the mark then refuses the turn-in
	if err := m.save(ctx, t); err != nil {
		return refuse(wordsTryAgain, ReasonTryAgain, "save before the turn-in: %w", err)
	}

	c := Completion{CharacterID: t.characterID, QuestID: questID, Number: current.completion}
	key := rewardKeyOf(c)
	if err := m.markAttempted(ctx, memberID, t, c, key); err != nil {
		return err
	}
	given := Given{Items: []ItemReward{}}
	if len(def.Rewards.Items) > 0 {
		if err := m.grantItems(ctx, memberID, c, key, def.Rewards.Items); err != nil {
			return err
		}
		given.Items = def.Rewards.Items
	}

	owed := owedOf(def.Rewards)
	state, err := m.beginPayout(ctx, memberID, t, c, key, owed)
	if err != nil {
		return err
	}
	var mailed Mailed
	if state == StatePayingOut {
		payCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), payoutTimeout)
		defer cancel()
		paid := m.payOwed(payCtx, memberID, t, c, owed, creditThenMail, m.payRetry)
		given.Gold, given.Experience = paid.given.Gold, paid.given.Experience
		mailed, state = paid.mailed, paid.state
	}

	m.sendList(memberID, t)
	m.sendRewarded(memberID, questID, state, given, mailed, true)
	return nil
}

// notReadyRefusal is why a quest in state, or not held, cannot be turned in.
func notReadyRefusal(state State, has bool) *Refusal {
	switch {
	case !has:
		return refuse(wordsNotHeld, ReasonNotHeld, "no state")
	case state == StatePayingOut:
		return refuse(wordsPayingOut, ReasonNotReady, "paying out")
	case state == StateDone:
		return refuse(wordsDone, ReasonNotHeld, "done")
	default:
		return refuse(wordsNotReady, ReasonNotReady, "state %s", state)
	}
}

// grantItems grants the quest's item rewards into the character's bag in one
// call (R39), tried up to three times under the same grant id within the
// command's own time (ADR-0125): a full bag refuses bag_full at once, anything
// else short of landing answers try_again, and the quest stays ready either
// way (R44).
func (m *Module) grantItems(ctx context.Context, memberID uuid.UUID, c Completion, key rewardKey, rewards []ItemReward) error {
	grants := make([]types.TemplateGrant, len(rewards))
	for i, item := range rewards {
		grants[i] = types.TemplateGrant{TemplateID: item.TemplateID, Quantity: item.Quantity}
	}
	stage := turnInStage{memberID: memberID, c: c, key: key}

	var already bool
	tries, err := m.payRetry.try(ctx, func(attempt int, err error) {
		stage.warn(ctx, "Quest reward try failed", "reward", "items", "reward_key", key.items(), "attempt", attempt, "attempts", m.payRetry.attempts, "error", err)
	}, func(ctx context.Context) (err error) {
		already, err = m.payers.Bag.GrantTemplatesToBag(ctx, key.items(), c.CharacterID, grants)
		return err
	})
	switch {
	case err == nil:
		stage.info(ctx, "Quest items granted", "items", key.items(), "already_granted", already, "tries", tries)
		return nil
	case errors.Is(err, types.ErrBagFull):
		stage.info(ctx, "Quest items refused, the bag is full", "items", key.items(), "error", err)
		return refuse(wordsBagFull, ReasonBagFull, "items: %w", err)
	case errors.Is(err, types.ErrItemTemplateUnknown):
		// a fixed template every items database should hold is missing: no
		// turn-in of this quest can land until it is back
		stage.error(ctx, "Quest item template missing from items-service", "items", key.items(), "error", err)
		return refuse(wordsTryAgain, ReasonTryAgain, "items: %w", err)
	default:
		stage.warn(ctx, "Quest items not known granted", "items", key.items(), "tries", tries, "error", err)
		return refuse(wordsTryAgain, ReasonTryAgain, "items: %w", err)
	}
}

// markAttempted marks the quest, stored ready, as one whose reward this
// turn-in is about to call for, and the tracker with it (ADR-0129). A write
// that fails answers try_again; a row no longer stored ready is answered as
// beginPayout answers one: the tracker takes what is stored. Either way no
// service has been called.
func (m *Module) markAttempted(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, key rewardKey) error {
	stage := turnInStage{memberID: memberID, c: c, key: key}
	release, err := t.holdWrites(ctx)
	if err != nil {
		stage.warn(ctx, "Quest turn-in not marked attempted", "error", err)
		return refuse(wordsTryAgain, ReasonTryAgain, "wait for a save: %w", err)
	}
	defer release()

	marked, err := m.store.MarkRewardAttempted(ctx, c)
	if err != nil {
		stage.warn(ctx, "Quest turn-in not marked attempted", "error", err)
		return refuse(wordsTryAgain, ReasonTryAgain, "mark: %w", err)
	}
	if !marked {
		return m.notStoredReady(ctx, memberID, t, c, stage, "Quest turn-in not marked attempted, not stored ready")
	}
	t.markAttempted(c.QuestID)
	return nil
}

// notStoredReady is a turn-in's refusal when the quest is not stored ready
// under its completion: moved by a seat this tracker never saw (another pod).
// The tracker takes what is stored, and the refusal names its state then.
func (m *Module) notStoredReady(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, stage turnInStage, msg string) error {
	m.resync(ctx, memberID, t)
	now, has := t.stateOf(c.QuestID)
	stage.info(ctx, msg, "state", now.state)
	if has && now.state == StateReady {
		// still ready here, not stored so: the items may have landed, and
		// a turn-in again replays them under the same key
		return refuse(wordsTryAgain, ReasonTryAgain, "not stored ready to turn in")
	}
	return notReadyRefusal(now.state, has)
}

// beginPayout stores the quest paying out with owed, or done when nothing is
// owed, and moves the tracker with it (R41). A write that fails answers
// try_again: the quest is still ready as far as this tracker knows, and a
// turn-in again finds what was stored. Not stored ready, the tracker takes
// what is.
func (m *Module) beginPayout(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, key rewardKey, owed []OwedReward) (State, error) {
	stage := turnInStage{memberID: memberID, c: c, key: key}
	release, err := t.holdWrites(ctx)
	if err != nil {
		stage.warn(ctx, "Quest payout not begun", "error", err)
		return "", refuse(wordsTryAgain, ReasonTryAgain, "wait for a save: %w", err)
	}
	defer release()

	began, err := m.store.BeginPayout(ctx, c, owed)
	if err != nil {
		stage.warn(ctx, "Quest payout not begun", "error", err)
		return "", refuse(wordsTryAgain, ReasonTryAgain, "store: %w", err)
	}
	if !began {
		return "", m.notStoredReady(ctx, memberID, t, c, stage, "Quest payout not begun, not stored ready")
	}

	state := StatePayingOut
	if len(owed) == 0 {
		state = StateDone
	}
	t.moveTo(c.QuestID, state)
	stage.info(ctx, "Quest paying out", "state", state, "owed", len(owed))
	return state, nil
}

/**
* payOwed gives each owed reward of the completion through its own service,
* under its key (R42), each call tried as tries says (a turn-in's three, a
* seat's one; ADR-0125), records each that lands, and moves the quest to done
* once none is left owed (R43). Experience whose tries answer nothing certain
* stays owed, to be tried again as the same call (R44, R45); experience whose
* character is gone for good is given up. Gold goes by gold: credited first
* and mailed when the credit does not land, or mailed at once (ADR-0124);
* gold whose letter cannot be written stays owed, mailed at a later seat. It
* answers what landed and what was mailed in this call, and the quest's state
* after. It is the one way owed rewards are paid: at a turn-in and, with what
* is stored as owed, at a later seat. The caller holds the member's guard;
* ctx carries the member's credential.
**/
func (m *Module) payOwed(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, owed []OwedReward, gold goldPath, tries payRetry) payout {
	paid := payout{given: Given{Items: []ItemReward{}}, state: StatePayingOut}
	var unpaid []OwedReward
	for _, reward := range owed {
		if reward.Kind == RewardGold && gold == mailAtOnce {
			unpaid = append(unpaid, reward)
			continue
		}
		outcome, settled := m.pay(ctx, memberID, c, reward, tries)
		if !settled {
			if reward.Kind == RewardGold {
				unpaid = append(unpaid, reward)
			}
			continue
		}
		if outcome == RewardLanded {
			paid.given.add(reward)
		}
		if m.settle(ctx, memberID, t, c, reward, outcome) {
			paid.state = StateDone
		}
	}
	for _, reward := range unpaid {
		mailed, done := m.mailGold(ctx, memberID, t, c, reward)
		if mailed {
			paid.mailed.Gold += reward.Amount
		}
		if done {
			paid.state = StateDone
		}
	}
	return paid
}

/**
* mailGold sends the completion's owed gold to the member's mailbox
* (ADR-0124): the gold is marked mailed and its letter request written to the
* outbox together, and the quest is done when nothing else is owed. It runs on
* a context of its own, bounded by mailTimeout, so gold whose credit ran out
* the payout's time is still mailed. A letter not written leaves the gold
* owed, mailed at a later seat. It reports whether the gold was mailed and
* whether the quest is done.
**/
func (m *Module) mailGold(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, reward OwedReward) (mailed, done bool) {
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), mailTimeout)
	defer cancel()
	stage := turnInStage{memberID: memberID, c: c, key: rewardKeyOf(c)}

	var questName string
	if def, defined := m.catalogue.Definition(c.QuestID); defined {
		questName = def.Name
	}
	letter, err := owedGoldLetter(memberID, c, questName, reward.Amount)
	if err != nil {
		stage.error(ctx, "Quest gold not mailed, stays owed", "amount", reward.Amount, "error", err)
		return false, false
	}

	release, err := t.holdWrites(ctx)
	if err != nil {
		stage.warn(ctx, "Quest gold not mailed, stays owed", "amount", reward.Amount, "error", err)
		return false, false
	}
	defer release()

	mailed, done, err = m.store.MailGold(ctx, c, letter)
	switch {
	case err != nil:
		stage.warn(ctx, "Quest gold not mailed, stays owed", "amount", reward.Amount, "error", err)
		return false, false
	case !mailed:
		// settled meanwhile, by another pod
		stage.info(ctx, "Quest gold not mailed, no longer owed", "amount", reward.Amount)
		return false, false
	}
	if done {
		t.moveTo(c.QuestID, StateDone)
	}
	stage.info(ctx, "Quest gold mailed", "amount", reward.Amount, "letter_event_id", letter.ID,
		"reward_key", rewardKeyOf(c).of(RewardGold), "done", done)
	return true, done
}

// pay makes one owed reward's call, tried as tries says: settled with its
// outcome when it landed or never can, not settled when it stays owed.
func (m *Module) pay(ctx context.Context, memberID uuid.UUID, c Completion, reward OwedReward, tries payRetry) (RewardOutcome, bool) {
	questKey := rewardKeyOf(c)
	key := questKey.of(reward.Kind)
	stage := turnInStage{memberID: memberID, c: c, key: questKey}
	failed := func(attempt int, err error) {
		stage.warn(ctx, "Quest reward try failed", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount,
			"attempt", attempt, "attempts", tries.attempts, "error", err)
	}
	switch reward.Kind {
	case RewardGold:
		var applied bool
		made, err := tries.try(ctx, failed, func(ctx context.Context) (err error) {
			applied, err = m.payers.Purse.Credit(ctx, reward.Amount, key)
			return err
		})
		if err != nil {
			stage.warn(ctx, "Quest reward stays owed", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount, "tries", made, "error", err)
			return "", false
		}
		stage.info(ctx, "Quest reward landed", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount, "applied", applied, "tries", made)
		return RewardLanded, true

	case RewardExperience:
		var grant types.ExperienceGrant
		made, err := tries.try(ctx, failed, func(ctx context.Context) (err error) {
			grant, err = m.payers.Progression.GrantKeyedExperience(ctx, memberID, c.CharacterID, key, reward.Amount)
			return err
		})
		switch {
		case errors.Is(err, types.ErrCharacterNotFound):
			// deleted, or not the member's: nothing can ever land, and a
			// deleted character's rows are never loaded again
			stage.error(ctx, "Quest reward given up, the character is gone", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount, "error", err)
			return RewardGivenUp, true
		case err != nil:
			stage.warn(ctx, "Quest reward stays owed", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount, "tries", made, "error", err)
			return "", false
		}
		var added int64
		if grant.Applied {
			added = reward.Amount
		}
		m.game.ExperienceGranted(memberID, c.CharacterID, added, grant)
		stage.info(ctx, "Quest reward landed", "reward", reward.Kind, "reward_key", key, "amount", reward.Amount,
			"applied", grant.Applied, "level", grant.Level, "experience", grant.Experience, "tries", made)
		return RewardLanded, true

	default:
		stage.error(ctx, "Quest reward of no known kind stays owed", "reward", reward.Kind, "reward_key", key)
		return "", false
	}
}

// settle records an owed reward's outcome and moves the tracker to done with
// the last (R43), reporting whether the quest is done. A record that fails
// leaves the reward owed in the database: its next attempt is the same call,
// answered as already applied, and records it then.
func (m *Module) settle(ctx context.Context, memberID uuid.UUID, t *tracker, c Completion, reward OwedReward, outcome RewardOutcome) bool {
	stage := turnInStage{memberID: memberID, c: c, key: rewardKeyOf(c)}
	release, err := t.holdWrites(ctx)
	if err != nil {
		stage.warn(ctx, "Quest reward not recorded", "reward", reward.Kind, "outcome", outcome, "error", err)
		return false
	}
	defer release()

	done, err := m.store.SettleReward(ctx, c, reward.Kind, outcome)
	if err != nil {
		stage.warn(ctx, "Quest reward not recorded", "reward", reward.Kind, "outcome", outcome, "error", err)
		return false
	}
	if done {
		t.moveTo(c.QuestID, StateDone)
		stage.info(ctx, "Quest done", "reward", reward.Kind, "outcome", outcome)
	}
	return done
}

// sendRewarded sends the member what one step of a turn-in gave and what it
// mailed (R47). atTurnIn is whether the step is the turn-in itself, not owed
// rewards paid at a later seat: the client shows the quest complete banner
// for the turn-in alone (R57; owner, 2026-12-11, at the browser check).
func (m *Module) sendRewarded(memberID uuid.UUID, questID string, state State, given Given, mailed Mailed, atTurnIn bool) {
	payload := map[string]interface{}{"quest_id": questID, "state": string(state), "given": given.payload(), "mailed": mailed.payload(), "at_turn_in": atTurnIn}
	if err := m.messenger.SendToMember(memberID, string(constants.ActionQuestRewarded), payload); err != nil {
		slog.Warn("Quest rewards not told", "member_id", memberID, "quest_id", questID, "error", err)
	}
}

// turnInStage logs one stage of a turn-in by its quest key (story 35).
type turnInStage struct {
	memberID uuid.UUID
	c        Completion
	key      rewardKey
}

func (s turnInStage) attrs(extra []any) []any {
	return append([]any{"quest_key", string(s.key), "member_id", s.memberID, "character_id", s.c.CharacterID,
		"quest_id", s.c.QuestID, "completion", s.c.Number}, extra...)
}

func (s turnInStage) info(ctx context.Context, msg string, extra ...any) {
	slog.InfoContext(ctx, msg, s.attrs(extra)...)
}

func (s turnInStage) warn(ctx context.Context, msg string, extra ...any) {
	slog.WarnContext(ctx, msg, s.attrs(extra)...)
}

func (s turnInStage) error(ctx context.Context, msg string, extra ...any) {
	slog.ErrorContext(ctx, msg, s.attrs(extra)...)
}
