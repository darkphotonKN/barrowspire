package quest

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"sync"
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

// FS-S7HGK §Change X9–X14 (X10's load); ADR-0128 Decisions 1–4. I-S7HGK-12.

// withdrawnDraught and withdrawnPotion are two reward item templates a
// withdrawn quest's letter encloses.
const (
	withdrawnDraught = "aa900000-0000-0000-0000-000000000002"
	withdrawnPotion  = "aa900000-0000-0000-0000-000000000004"
)

// paidBoardQuest is a daily board quest rewarding 120 gold, 2 draughts and a
// potion.
func paidBoardQuest(id, name string) Definition {
	def := boardQuest(id, facts.KindMonsterKilled, 1, 4)
	def.Name = name
	def.Rewards = Rewards{Gold: 120, Items: []ItemReward{
		{TemplateID: withdrawnDraught, Name: "Restoring Draught", Quantity: 2},
		{TemplateID: withdrawnPotion, Name: "Grand Heal Potion", Quantity: 1},
	}}
	return def
}

// The RED of the issue's letter: a withdrawn ready quest's whole reward in
// one letter to the member, the gold with no credit key and each reward item
// a template enclosure, titled and worded as X12 says, never expiring, sent
// by game.quest, its outbox id and event id the UUIDv5 of the reward key in
// a namespace of its own (X11, X12; ADR-0128 Decisions 3, 4).
func TestWithdrawalLetter_ReadyQuest_WholeRewardUnderTheRewardKeysID(t *testing.T) {
	member := uuid.New()
	c := Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: 20434}

	letter, encloses, err := withdrawalLetter(member, c, paidBoardQuest("wolves", "Wolves at the Fold"))

	require.NoError(t, err)
	require.True(t, encloses)
	request := decodeLetter(t, letter)
	want := uuid.NewSHA1(withdrawalLetterNamespace, []byte(string(rewardKeyOf(c))))
	assert.Equal(t, want, letter.ID)
	assert.Equal(t, want.String(), request.GetEventId(), "the outbox row id is the event id")
	assert.NotEqual(t, owedGoldLetterNamespace, withdrawalLetterNamespace, "a namespace of its own")
	assert.Equal(t, member.String(), request.GetMemberId())
	assert.Equal(t, "Withdrawn: Wolves at the Fold", request.GetTitle())
	assert.Equal(t, "The notice for Wolves at the Fold came down at the rollover before you handed it in. Its pay is enclosed here.", request.GetBody())
	enclosures := request.GetEnclosures()
	require.Len(t, enclosures, 3)
	assert.Equal(t, int64(120), enclosures[0].GetGold())
	assert.Nil(t, enclosures[0].CreditKey, "claimed under the mailbox's own key")
	assert.Equal(t, withdrawnDraught, enclosures[1].GetTemplate().GetTemplateId())
	assert.Equal(t, int32(2), enclosures[1].GetTemplate().GetQuantity())
	assert.Equal(t, withdrawnPotion, enclosures[2].GetTemplate().GetTemplateId())
	assert.Equal(t, int32(1), enclosures[2].GetTemplate().GetQuantity())
	for _, e := range enclosures[1:] {
		assert.Nil(t, e.CreditKey)
		assert.Nil(t, e.GetTemplate().ItemLevel, "the template's own level, as a turn-in grants it")
	}
	assert.Equal(t, "game.quest", request.GetSource())
	assert.Equal(t, time.Date(9999, 12, 31, 23, 59, 59, 0, time.UTC), request.GetExpiresAt().AsTime(), "never expires")
}

// Each completion is its own letter: another period's completion of the same
// quest gets another id (Edge States "Offline across several rollovers").
func TestWithdrawalLetter_AnotherCompletion_AnotherID(t *testing.T) {
	member, character := uuid.New(), uuid.New()
	def := paidBoardQuest("wolves", "Wolves")

	first, _, err := withdrawalLetter(member, Completion{CharacterID: character, QuestID: "wolves", Number: 20433}, def)
	require.NoError(t, err)
	again, _, err := withdrawalLetter(member, Completion{CharacterID: character, QuestID: "wolves", Number: 20433}, def)
	require.NoError(t, err)
	next, _, err := withdrawalLetter(member, Completion{CharacterID: character, QuestID: "wolves", Number: 20434}, def)
	require.NoError(t, err)

	assert.Equal(t, first.ID, again.ID, "written again, the same event")
	assert.NotEqual(t, first.ID, next.ID)
}

// Gold alone, items alone, and neither: a quest's gold is enclosed only when
// above 0, and a ready quest with nothing to enclose has no letter (X12).
func TestWithdrawalLetter_PartReward_OnlyWhatItGives(t *testing.T) {
	c := Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: 20434}

	goldOnly := paidBoardQuest("wolves", "Wolves")
	goldOnly.Rewards.Items = nil
	letter, encloses, err := withdrawalLetter(uuid.New(), c, goldOnly)
	require.NoError(t, err)
	require.True(t, encloses)
	require.Len(t, decodeLetter(t, letter).GetEnclosures(), 1)
	assert.Equal(t, int64(120), decodeLetter(t, letter).GetEnclosures()[0].GetGold())

	itemsOnly := paidBoardQuest("wolves", "Wolves")
	itemsOnly.Rewards.Gold = 0
	letter, encloses, err = withdrawalLetter(uuid.New(), c, itemsOnly)
	require.NoError(t, err)
	require.True(t, encloses)
	enclosures := decodeLetter(t, letter).GetEnclosures()
	require.Len(t, enclosures, 2)
	assert.Equal(t, withdrawnDraught, enclosures[0].GetTemplate().GetTemplateId())

	nothing := paidBoardQuest("wolves", "Wolves")
	nothing.Rewards = Rewards{}
	_, encloses, err = withdrawalLetter(uuid.New(), c, nothing)
	require.NoError(t, err)
	assert.False(t, encloses, "nothing to enclose: no letter")
}

// A quest name too long for a title or a body is cut to the mailbox's
// lengths, as owedGoldLetter's are (X12; FS-1GZGD R3).
func TestWithdrawalLetter_LongQuestName_CutToTheMailboxsLengths(t *testing.T) {
	def := paidBoardQuest("wolves", strings.Repeat("Ä", 2100))

	letter, _, err := withdrawalLetter(uuid.New(), Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: 1}, def)

	require.NoError(t, err)
	request := decodeLetter(t, letter)
	assert.Equal(t, maxLetterTitleRunes, utf8.RuneCountInString(request.GetTitle()))
	assert.Equal(t, maxLetterBodyRunes, utf8.RuneCountInString(request.GetBody()))
	assert.True(t, strings.HasSuffix(request.GetBody(), "…"))
}

// The mailbox's rules a letter request must pass, or it is refused and never
// stored (notification-service internal/mailbox: model.go's bounds,
// checkText, checkEnclosures, checkCreditKeys, ParseSentBySource,
// enclosureFromRequest). notification-service is its own module, its mailbox
// package internal, so they are restated here rather than imported.
const (
	mailboxMaxEnclosures     = 10
	mailboxMaxGoldEnclosures = 1
	mailboxMaxItemQuantity   = 60
	mailboxMaxSlotCount      = 60
	mailboxMaxSourceRunes    = 64
)

// passesTheMailboxRules fails t when the mailbox would refuse request.
func passesTheMailboxRules(t *testing.T, request *eventspb.LetterRequested) {
	t.Helper()
	_, err := uuid.Parse(request.GetEventId())
	assert.NoError(t, err, "a usable event id")
	_, err = uuid.Parse(request.GetMemberId())
	assert.NoError(t, err, "one member")
	title, body := strings.TrimSpace(request.GetTitle()), strings.TrimSpace(request.GetBody())
	assert.True(t, utf8.RuneCountInString(title) >= 1 && utf8.RuneCountInString(title) <= maxLetterTitleRunes, "title %q", title)
	assert.True(t, utf8.RuneCountInString(body) >= 1 && utf8.RuneCountInString(body) <= maxLetterBodyRunes, "body length")
	source := strings.TrimSpace(request.GetSource())
	assert.True(t, utf8.RuneCountInString(source) >= 1 && utf8.RuneCountInString(source) <= mailboxMaxSourceRunes, "source %q", source)
	assert.True(t, request.GetExpiresAt().AsTime().After(time.Now()), "an expiry in the future")

	enclosures := request.GetEnclosures()
	assert.LessOrEqual(t, len(enclosures), mailboxMaxEnclosures)
	golds, slots := 0, int32(0)
	for i, e := range enclosures {
		assert.Nil(t, e.CreditKey, "enclosure %d: no credit key", i)
		switch kind := e.GetKind().(type) {
		case *eventspb.LetterRequestedEnclosure_Gold:
			golds++
			assert.GreaterOrEqual(t, kind.Gold, int64(1), "enclosure %d: gold", i)
		case *eventspb.LetterRequestedEnclosure_Template:
			_, err := uuid.Parse(kind.Template.GetTemplateId())
			assert.NoError(t, err, "enclosure %d: template id", i)
			q := kind.Template.GetQuantity()
			assert.True(t, q >= 1 && q <= mailboxMaxItemQuantity, "enclosure %d: quantity %d", i, q)
			slots += q
		default:
			t.Errorf("enclosure %d: kind %T, not gold or a template", i, kind)
		}
	}
	assert.LessOrEqual(t, golds, mailboxMaxGoldEnclosures)
	assert.LessOrEqual(t, slots, int32(mailboxMaxSlotCount))
}

// Every shipped board quest's withdrawal letter passes the mailbox's rules,
// so a withdrawn ready quest is always paid (X5, X12).
func TestWithdrawalLetter_ShippedBoardQuests_PassTheMailboxRules(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)
	board := 0
	for _, def := range catalogue.All() {
		if !def.IsBoardQuest() {
			continue
		}
		board++
		t.Run(def.ID, func(t *testing.T) {
			letter, encloses, err := withdrawalLetter(uuid.New(), Completion{CharacterID: uuid.Max, QuestID: def.ID, Number: 20434}, def)
			require.NoError(t, err)
			require.True(t, encloses, "every shipped board quest pays something")
			passesTheMailboxRules(t, decodeLetter(t, letter))
		})
	}
	require.NotZero(t, board)

	// the most a board quest may give: its gold and maxBoardRewardItems
	// items, a bag's worth of them
	most := paidBoardQuest("most", strings.Repeat("W", 200))
	most.Rewards.Items = nil
	for i := range maxBoardRewardItems {
		most.Rewards.Items = append(most.Rewards.Items, ItemReward{TemplateID: uuid.NewSHA1(uuid.Nil, []byte{byte(i)}).String(), Quantity: 30 / maxBoardRewardItems})
	}
	letter, _, err := withdrawalLetter(uuid.New(), Completion{CharacterID: uuid.Max, QuestID: "most", Number: 20434}, most)
	require.NoError(t, err)
	passesTheMailboxRules(t, decodeLetter(t, letter))
}

// WithdrawInProgress deletes the row only while it is in progress under the
// completion, as the repository does (X11).
func (f *fakeStore) WithdrawInProgress(_ context.Context, c Completion) (bool, error) {
	return f.withdraw(c, StateInProgress, nil)
}

// WithdrawReady deletes the row only while it is ready under the
// completion, keeping its letter, as the repository does (X11).
func (f *fakeStore) WithdrawReady(_ context.Context, c Completion, letter *MailboxLetterRequest) (bool, error) {
	return f.withdraw(c, StateReady, letter)
}

func (f *fakeStore) withdraw(c Completion, from State, letter *MailboxLetterRequest) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	if f.withdrawErr != nil {
		return false, f.withdrawErr
	}
	row, exists := f.rows[c.CharacterID][c.QuestID]
	if !exists || row.State != from || row.Completion != c.Number {
		return false, nil
	}
	if from == StateReady && row.RewardAttempted {
		// a turn-in's reward call may have landed (ADR-0129)
		return false, nil
	}
	delete(f.rows[c.CharacterID], c.QuestID)
	if letter != nil {
		f.withdrawals = append(f.withdrawals, *letter)
	}
	return true, nil
}

func (f *fakeStore) setWithdrawErr(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.withdrawErr = err
}

func (f *fakeStore) setSaveErr(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.saveErr = err
}

// withdrawalLetters is every withdrawal letter request written, decoded.
func (f *fakeStore) withdrawalLetters(t *testing.T) []*eventspb.LetterRequested {
	t.Helper()
	f.mu.Lock()
	letters := append([]MailboxLetterRequest(nil), f.withdrawals...)
	f.mu.Unlock()
	out := make([]*eventspb.LetterRequested, 0, len(letters))
	for _, letter := range letters {
		out = append(out, decodeLetter(t, letter))
	}
	return out
}

// heldIDs are the ids of the list's held quests.
func heldIDs(list QuestList) []string {
	ids := []string{}
	for _, q := range list.Held {
		ids = append(ids, q.QuestID)
	}
	return ids
}

// storedIn stores a board quest's row in state under completion, its one
// objective at progress.
func (r *boardRig) storedIn(state State, questID string, completion, progress int) StoredQuest {
	row := StoredQuest{CharacterID: r.character, MemberID: r.member, QuestID: questID, State: state, Progress: []int{progress}, Completion: completion, AcceptanceID: uuid.New()}
	r.store.put(row)
	return row
}

// factFor is a fact meeting the board quest's one objective.
func (r *boardRig) factFor(questID string) facts.Fact {
	def, _ := r.module.catalogue.Definition(questID)
	return facts.Fact{Kind: def.Objectives[0].Kind, MemberID: r.member, CharacterID: r.character, Attributes: map[string]string{}, Count: 1}
}

// The RED of the issue at load: a character seated after the rollover with
// one ended board quest of each state has the in-progress one deleted, the
// ready one deleted with one letter of its whole reward, and the paying-out
// and done ones untouched, as is a quest that is no board quest; the list
// sent after holds none of the withdrawn (X9, X10).
func TestSeated_EndedBoardQuests_WithdrawnBeforeTheList(t *testing.T) {
	rig := newBoardRig(t)
	ended := rig.period - 1
	rig.storedIn(StateInProgress, rig.posted[0], ended, 0)
	rig.storedIn(StateReady, rig.posted[1], ended, 1)
	payingOut := rig.storedIn(StatePayingOut, rig.posted[2], ended, 1)
	done := rig.storedIn(StateDone, rig.unposted, ended, 1)
	rig.stored(StateInProgress, "first", 0, 0)
	warden, _ := rig.store.row(rig.character, "first")

	list := rig.seat(t)

	_, kept := rig.store.row(rig.character, rig.posted[0])
	assert.False(t, kept, "in progress: deleted")
	_, kept = rig.store.row(rig.character, rig.posted[1])
	assert.False(t, kept, "ready: deleted")
	assert.Equal(t, map[string]StoredQuest{rig.posted[2]: payingOut, rig.unposted: done, "first": warden}, rig.store.snapshot(rig.character))

	letters := rig.store.withdrawalLetters(t)
	require.Len(t, letters, 1, "one letter, the ready quest's")
	c := Completion{CharacterID: rig.character, QuestID: rig.posted[1], Number: ended}
	def, _ := rig.module.catalogue.Definition(rig.posted[1])
	want, encloses, err := withdrawalLetter(rig.member, c, def)
	require.NoError(t, err)
	require.True(t, encloses)
	assert.True(t, proto.Equal(decodeLetter(t, want), letters[0]), "X12's letter to the seat's member")
	assert.Equal(t, uuid.NewSHA1(withdrawalLetterNamespace, []byte(rewardKeyOf(c))).String(), letters[0].GetEventId())
	assert.Empty(t, rig.store.mailedLetters(t), "no owed-gold letter")

	assert.ElementsMatch(t, []string{"first", rig.posted[2]}, heldIDs(list))
	assert.Subset(t, list.Available, []string{rig.posted[0], rig.posted[1]}, "posted again today, with no state")
	tracker := rig.module.seats.byMemberTracker(rig.member)
	for _, id := range rig.posted[:2] {
		_, held := tracker.stateOf(id)
		assert.False(t, held, "%s forgotten by the tracker", id)
	}
}

// A board quest withdrawn at load is posted afresh: taken again in the new
// period it is stored under the new period and counts (X8).
func TestSeated_WithdrawnBoardQuestTakenAgain_CountsInTheNewPeriod(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateInProgress, rig.posted[0], rig.period-1, 0)
	rig.seat(t)

	require.NoError(t, rig.accept(rig.posted[0]))
	rig.awaitList(t)
	rig.module.ConsumeFact(rig.factFor(rig.posted[0]))

	progress, ok := rig.messenger.await()
	require.True(t, ok, "a quest of the new period counts")
	assert.Equal(t, rig.posted[0], progress.payload["quest_id"])
	row, _ := rig.store.row(rig.character, rig.posted[0])
	assert.Equal(t, rig.period, row.Completion)
}

// Each cadence ends by its own rollover: a daily rollover withdraws the
// day's quests and leaves the week's; a quest held across several rollovers
// is withdrawn at the next load, each ready one its own letter (X7, X9; Edge
// States "Offline across several rollovers").
func TestSeated_DailyAndWeekly_EachWithdrawnByItsOwnRollover(t *testing.T) {
	rig, week := newWeeklyRig(t)
	rig.storedIn(StateInProgress, rig.posted[0], rig.period, 0)
	rig.storedIn(StateReady, rig.posted[1], rig.period-2, 1)
	thisWeek := rig.storedIn(StateInProgress, weeklyQuest, week, 0)
	rig.storedIn(StateReady, "weekly_marked", week-1, 1)
	rig.clock.advance(24 * time.Hour) // Saturday: a daily rollover, the same week
	require.Equal(t, week, defaultWeeklyPeriods.number(rig.clock.now()))

	list := rig.seat(t)

	assert.Equal(t, map[string]StoredQuest{weeklyQuest: thisWeek}, rig.store.snapshot(rig.character))
	assert.Equal(t, []string{weeklyQuest}, heldIDs(list))
	letters := rig.store.withdrawalLetters(t)
	require.Len(t, letters, 2)
	ids := []string{letters[0].GetEventId(), letters[1].GetEventId()}
	assert.ElementsMatch(t, []string{
		uuid.NewSHA1(withdrawalLetterNamespace, []byte(rewardKeyOf(Completion{CharacterID: rig.character, QuestID: rig.posted[1], Number: rig.period - 2}))).String(),
		uuid.NewSHA1(withdrawalLetterNamespace, []byte(rewardKeyOf(Completion{CharacterID: rig.character, QuestID: "weekly_marked", Number: week - 1}))).String(),
	}, ids)
}

// A void quest, its definition gone, has no cadence and is never withdrawn
// (X9; Edge States "The pool's deploy removes a held board quest").
func TestSeated_VoidQuestOfAnEarlierPeriod_NeverWithdrawn(t *testing.T) {
	rig := newBoardRig(t)
	void := rig.storedIn(StateInProgress, "board_gone", rig.period-5, 0)
	readyVoid := rig.storedIn(StateReady, "board_gone_ready", rig.period-5, 1)

	rig.seat(t)

	assert.Equal(t, map[string]StoredQuest{"board_gone": void, "board_gone_ready": readyVoid}, rig.store.snapshot(rig.character))
	assert.Empty(t, rig.store.withdrawalLetters(t))
}

// A ready quest with nothing to enclose is withdrawn with no letter (X12).
func TestSeated_EndedReadyQuestWithNoReward_DeletedWithNoLetter(t *testing.T) {
	rig := newBoardRig(t)
	defs := rig.module.catalogue.All()
	for i := range defs {
		if defs[i].ID == rig.posted[0] {
			defs[i].Rewards = Rewards{}
		}
	}
	rig.module.catalogue = newCatalogue(defs)
	rig.storedIn(StateReady, rig.posted[0], rig.period-1, 1)

	rig.seat(t)

	_, kept := rig.store.row(rig.character, rig.posted[0])
	assert.False(t, kept)
	assert.Empty(t, rig.store.withdrawalLetters(t))
}

// A kept tracker whose unsaved progress cannot be saved is not withdrawn at
// that seat: nothing is deleted over a count not yet saved. The next seat
// saves it and withdraws, so a quest made ready just before the rollover is
// paid by letter (X10; Acceptance Criteria "A tracker whose unsaved progress
// cannot be saved").
func TestSeated_KeptTrackerSaveFails_NotWithdrawnUntilASeatSavesIt(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateInProgress, rig.posted[1], rig.period, 0)
	rig.seat(t)
	require.NoError(t, rig.accept(rig.posted[0]))
	rig.awaitList(t)
	rig.module.ConsumeFact(rig.factFor(rig.posted[0]))
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, string(StateReady), progress.payload["state"], "made ready before the rollover, not yet saved")
	rig.clock.advance(12 * time.Hour) // midnight UTC+8
	rig.store.setSaveErr(errors.New("database down"))

	list := rig.seat(t)

	stored := rig.store.snapshot(rig.character)
	assert.Contains(t, stored, rig.posted[0])
	assert.Contains(t, stored, rig.posted[1], "the saved quest of the same tracker is not withdrawn either")
	assert.Empty(t, rig.store.withdrawalLetters(t))
	assert.ElementsMatch(t, []string{rig.posted[0], rig.posted[1]}, heldIDs(list))

	rig.store.setSaveErr(nil)
	list = rig.seat(t)

	assert.Empty(t, rig.store.snapshot(rig.character))
	assert.Empty(t, heldIDs(list))
	letters := rig.store.withdrawalLetters(t)
	require.Len(t, letters, 1, "the quest made ready before the rollover is paid")
	assert.Equal(t, uuid.NewSHA1(withdrawalLetterNamespace, []byte(rewardKeyOf(Completion{CharacterID: rig.character, QuestID: rig.posted[0], Number: rig.period}))).String(), letters[0].GetEventId())
}

// A withdrawal that fails leaves the quest held, counting nothing; the next
// seat withdraws it (Edge States "The withdrawal's transaction fails").
func TestSeated_WithdrawalFails_HeldCountingNothingUntilTheNextSeat(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateInProgress, rig.posted[0], rig.period-1, 0)
	rig.store.setWithdrawErr(errors.New("database down"))

	list := rig.seat(t)

	assert.Equal(t, []string{rig.posted[0]}, heldIDs(list))
	rig.module.ConsumeFact(rig.factFor(rig.posted[0]))
	assert.True(t, rig.messenger.quiet(), "an ended quest counts nothing")

	rig.store.setWithdrawErr(nil)
	list = rig.seat(t)
	assert.Empty(t, heldIDs(list))
	assert.Empty(t, rig.store.snapshot(rig.character))
}

// A withdrawal first: the turn-in finds nothing ready and pays nothing; a
// load again writes no second letter (X11, X14).
func TestTurnIn_AfterTheWithdrawal_NothingReadyNothingPaid(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateReady, rig.posted[1], rig.period-1, 1)
	rig.seat(t)
	require.Len(t, rig.store.withdrawalLetters(t), 1)

	err := rig.turnIn(rig.posted[1])

	assert.Equal(t, ReasonNotHeld, reasonOf(err))
	_, credits, _ := rig.payers.calls()
	assert.Empty(t, credits)
	rig.seat(t)
	assert.Len(t, rig.store.withdrawalLetters(t), 1, "a load again: still one letter")
}

// A turn-in first: a ready quest whose period ended but not yet withdrawn is
// turned in and paid, and the next load leaves it as the turn-in left it, no
// letter written (X9, X14; Edge States "A ready quest turned in at the
// rollover's second").
func TestSeated_TurnedInBeforeTheWithdrawal_UntouchedNoLetter(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateReady, rig.posted[1], rig.period, 1)
	rig.seat(t)
	rig.clock.advance(12 * time.Hour) // midnight UTC+8, no seat or push since

	require.NoError(t, rig.turnIn(rig.posted[1]))
	rig.awaitRewarded(t)
	after, _ := rig.store.row(rig.character, rig.posted[1])
	rig.seat(t)

	row, kept := rig.store.row(rig.character, rig.posted[1])
	require.True(t, kept)
	assert.Equal(t, after, row)
	assert.Empty(t, rig.store.withdrawalLetters(t))
	_, credits, _ := rig.payers.calls()
	assert.Equal(t, []string{fmt.Sprintf("quest:%s:%s:%d:gold", rig.character, rig.posted[1], rig.period)}, credits, "paid once, by the turn-in")
}

// ---- review, 2026-12-12: a ready quest whose turn-in was attempted is never
// withdrawn; it stays ready until turned in (ADR-0129, amending ADR-0128).
// I-S7HGK-12 ----

// MarkRewardAttempted marks the row's reward attempted only while it is ready
// under the completion, as the repository does (ADR-0129).
func (f *fakeStore) MarkRewardAttempted(_ context.Context, c Completion) (bool, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	if f.markErr != nil {
		return false, f.markErr
	}
	row, exists := f.rows[c.CharacterID][c.QuestID]
	if !exists || row.State != StateReady || row.Completion != c.Number {
		return false, nil
	}
	row.RewardAttempted = true
	f.rows[c.CharacterID][c.QuestID] = row
	return true, nil
}

// newPaidBoardRig is a board rig whose posted[1] rewards gold and items, as
// paidBoardQuest does: 120 gold, 2 draughts and a potion.
func newPaidBoardRig(t *testing.T) *boardRig {
	t.Helper()
	rig := newBoardRig(t)
	defs := rig.module.catalogue.All()
	for i := range defs {
		if defs[i].ID == rig.posted[1] {
			defs[i].Rewards = paidBoardQuest(rig.posted[1], "Wolves").Rewards
		}
	}
	rig.module.catalogue = newCatalogue(defs)
	return rig
}

// The RED of the review's finding: a turn-in whose item grant may have landed
// (its answer lost on every try) or whose items landed and whose payout did
// not begin leaves the quest ready; past its rollover, neither a load nor the
// push withdraws it, so no letter encloses the items a second time. The
// player's next turn-in replays the same reward keys: the items are minted
// once, the gold credited once, and the quest is done.
func TestTurnIn_RewardAttemptedThenTheRollover_NotWithdrawnPaidOnce(t *testing.T) {
	for name, fail := range map[string]func(rig *boardRig){
		"grant of unknown outcome": func(rig *boardRig) { rig.payers.bagLosesAnswers = 3 },
		"payout not begun":         func(rig *boardRig) { rig.store.payoutErr = errors.New("commit timed out") },
	} {
		t.Run(name, func(t *testing.T) {
			rig := newPaidBoardRig(t)
			questID := rig.posted[1]
			rig.storedIn(StateReady, questID, rig.period, 1)
			rig.seat(t)
			fail(rig)

			assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn(questID)))
			require.Equal(t, 3, rig.payers.items(), "the items landed")
			row, _ := rig.store.row(rig.character, questID)
			require.True(t, row.RewardAttempted, "marked before the grant")
			rig.store.payoutErr = nil

			rig.clock.advance(12 * time.Hour) // midnight UTC+8: the rollover
			loaded := rig.seat(t)
			rig.module.pushLists(context.Background())
			pushed := rig.awaitList(t)

			assert.Empty(t, rig.store.withdrawalLetters(t), "no letter: the items may have landed")
			row, kept := rig.store.row(rig.character, questID)
			require.True(t, kept, "held past its rollover")
			assert.Equal(t, StateReady, row.State)
			assert.Contains(t, heldIDs(loaded), questID)
			assert.Contains(t, heldIDs(pushed), questID)

			require.NoError(t, rig.turnIn(questID))
			rig.awaitRewarded(t)
			assert.Equal(t, 3, rig.payers.items(), "the items paid once")
			grants, credits, _ := rig.payers.calls()
			for _, grant := range grants {
				assert.Equal(t, rewardKeyOf(Completion{CharacterID: rig.character, QuestID: questID, Number: rig.period}).items(), grant, "the same key on every attempt")
			}
			assert.Len(t, credits, 1)
			assert.Equal(t, int64(120), rig.payers.gold(), "the gold paid once")
			assert.Equal(t, StateDone, rig.storedState(questID))
		})
	}
}

// A ready row another pod's turn-in marked is never withdrawn by this pod: at
// a load, which reads the mark, and at the push, whose tracker read the row
// before the mark (the withdrawal's conditional write refuses it, and the
// tracker re-reads the row).
func TestWithdrawEnded_ReadyRowMarkedElsewhere_NotWithdrawn(t *testing.T) {
	t.Run("at a load", func(t *testing.T) {
		rig := newPaidBoardRig(t)
		row := rig.storedIn(StateReady, rig.posted[1], rig.period-1, 1)
		row.RewardAttempted = true
		rig.store.put(row)

		list := rig.seat(t)

		assert.Equal(t, map[string]StoredQuest{rig.posted[1]: row}, rig.store.snapshot(rig.character))
		assert.Empty(t, rig.store.withdrawalLetters(t))
		assert.Equal(t, []string{rig.posted[1]}, heldIDs(list))
	})
	t.Run("at the push", func(t *testing.T) {
		rig := newPaidBoardRig(t)
		row := rig.storedIn(StateReady, rig.posted[1], rig.period, 1)
		rig.seat(t)
		row.RewardAttempted = true
		rig.store.put(row) // another pod's turn-in, after this pod loaded
		rig.clock.advance(12 * time.Hour)

		rig.module.pushLists(context.Background())
		list := rig.awaitList(t)

		assert.Equal(t, map[string]StoredQuest{rig.posted[1]: row}, rig.store.snapshot(rig.character))
		assert.Empty(t, rig.store.withdrawalLetters(t))
		assert.Equal(t, []string{rig.posted[1]}, heldIDs(list))
		state, _ := rig.module.seats.byMemberTracker(rig.member).stateOf(rig.posted[1])
		assert.True(t, state.attempted, "the tracker re-read the mark")
	})
}

// A mark that cannot be written refuses the turn-in try_again and calls no
// service; a row no longer stored ready (withdrawn by another pod) is not
// marked, and the turn-in, calling nothing, answers what is stored.
func TestTurnIn_MarkNotWritten_NothingCalled(t *testing.T) {
	t.Run("write fails", func(t *testing.T) {
		rig := newPaidBoardRig(t)
		rig.storedIn(StateReady, rig.posted[1], rig.period, 1)
		rig.seat(t)
		rig.store.markErr = errors.New("database down")

		assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn(rig.posted[1])))

		grants, credits, experience := rig.payers.calls()
		assert.Empty(t, grants)
		assert.Empty(t, credits)
		assert.Empty(t, experience)
		row, _ := rig.store.row(rig.character, rig.posted[1])
		assert.Equal(t, StateReady, row.State)
		assert.False(t, row.RewardAttempted)
	})
	t.Run("not stored ready", func(t *testing.T) {
		rig := newPaidBoardRig(t)
		rig.storedIn(StateReady, rig.posted[1], rig.period, 1)
		rig.seat(t)
		rig.store.mu.Lock()
		delete(rig.store.rows[rig.character], rig.posted[1]) // withdrawn by another pod
		rig.store.mu.Unlock()

		assert.Equal(t, ReasonNotHeld, reasonOf(rig.turnIn(rig.posted[1])))

		grants, credits, _ := rig.payers.calls()
		assert.Empty(t, grants)
		assert.Empty(t, credits)
		list := rig.awaitList(t)
		assert.NotContains(t, heldIDs(list), rig.posted[1], "the tracker took what is stored")
	})
}

// An unmarked ready row is withdrawn with its letter as before (X11): only a
// turn-in's attempt holds a quest past its rollover.
func TestWithdrawEnded_ReadyRowUnmarked_WithdrawnAsBefore(t *testing.T) {
	rig := newPaidBoardRig(t)
	rig.storedIn(StateReady, rig.posted[1], rig.period-1, 1)

	rig.seat(t)

	assert.Empty(t, rig.store.snapshot(rig.character))
	assert.Len(t, rig.store.withdrawalLetters(t), 1)
}

// A load in flight at the rollover withdraws by the periods after its read,
// not those before its save (review, 2026-12-12): the rollover push skips a
// seat still loading, so a load that judged by the periods read before the
// rollover would leave the ended quest held, counting nothing, until the
// next seat or the next day's push (X10).
func TestSeated_RolloverDuringTheLoad_EndedQuestWithdrawn(t *testing.T) {
	rig := newBoardRig(t)
	rig.storedIn(StateInProgress, rig.posted[0], rig.period, 0)
	var once sync.Once
	rig.store.onLoad = func() { once.Do(func() { rig.clock.advance(12 * time.Hour) }) } // midnight UTC+8, mid-load

	list := rig.seat(t)

	assert.Empty(t, rig.store.snapshot(rig.character), "withdrawn by this load")
	assert.Empty(t, heldIDs(list))
}
