package quest

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/metadata"
)

// FS-VHYYH §C R19–R22, R25–R27; §D R28, R31; §E R37. I-VHYYH-4.

// fakeStore keeps quest state in memory, as the repository keeps it in the
// database, and fails or holds on request.
type fakeStore struct {
	mu   sync.Mutex
	rows map[uuid.UUID]map[string]StoredQuest
	// every call fails with this
	err error
	// Load fails with this alone
	loadErr error
	// every Accept and Abandon waits for it to close
	hold chan struct{}
	// how many writes were asked for
	writes int
	// Save fails with this alone
	saveErr error
	// every Save waits for it to close
	saveHold chan struct{}
	// how many saves were asked for
	saves int
	// every Load runs it first, outside the lock
	onLoad func()
	// how many loads were asked for
	loads int
	// the owed rewards of each completion, by kind, with their outcome: ""
	// while owed (turn_in_test.go)
	owed map[Completion]map[RewardKind]RewardOutcome
	// the amount of each owed reward (owed_test.go)
	owedAmounts map[Completion]map[RewardKind]int64
	// BeginPayout and SettleReward fail with these alone
	payoutErr, settleErr error
	// the next BeginPayout commits and then answers this, as an answer lost
	payoutLosesAnswer error
	// the next BeginPayout begins nothing, as if the quest were not stored
	// ready
	payoutNotBegun bool
	// OwedRewards fails with this alone; owedReads counts its calls
	owedErr   error
	owedReads int
	// MailGold fails with this alone; letters are the letter requests it
	// wrote, in order (owed_test.go)
	mailErr error
	letters []MailboxLetterRequest
	// WithdrawInProgress and WithdrawReady fail with this alone;
	// withdrawals are the letter requests WithdrawReady wrote, in order
	// (withdraw_test.go)
	withdrawErr error
	withdrawals []MailboxLetterRequest
	// MarkRewardAttempted fails with this alone (withdraw_test.go)
	markErr error
}

func newFakeStore() *fakeStore {
	return &fakeStore{rows: map[uuid.UUID]map[string]StoredQuest{}, owed: map[Completion]map[RewardKind]RewardOutcome{}, owedAmounts: map[Completion]map[RewardKind]int64{}}
}

func (f *fakeStore) Load(_ context.Context, characterID uuid.UUID) ([]StoredQuest, error) {
	f.mu.Lock()
	onLoad := f.onLoad
	f.mu.Unlock()
	if onLoad != nil {
		onLoad()
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.loads++
	if f.err != nil {
		return nil, f.err
	}
	if f.loadErr != nil {
		return nil, f.loadErr
	}
	var out []StoredQuest
	for _, row := range f.rows[characterID] {
		row.Progress = slices.Clone(row.Progress)
		out = append(out, row)
	}
	return out, nil
}

func (f *fakeStore) Accept(ctx context.Context, quest StoredQuest) (bool, error) {
	if err := f.wait(ctx); err != nil {
		return false, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	if _, exists := f.rows[quest.CharacterID][quest.QuestID]; exists {
		return false, nil
	}
	if f.rows[quest.CharacterID] == nil {
		f.rows[quest.CharacterID] = map[string]StoredQuest{}
	}
	quest.Progress = slices.Clone(quest.Progress)
	f.rows[quest.CharacterID][quest.QuestID] = quest
	return true, nil
}

// AcceptAgain replaces the row only while it is done under doneUnder, as the
// repository does (FS-S7HGK §C R11).
func (f *fakeStore) AcceptAgain(ctx context.Context, quest StoredQuest, doneUnder int) (bool, error) {
	if err := f.wait(ctx); err != nil {
		return false, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	row, exists := f.rows[quest.CharacterID][quest.QuestID]
	if !exists || row.State != StateDone || row.Completion != doneUnder {
		return false, nil
	}
	quest.Progress = slices.Clone(quest.Progress)
	f.rows[quest.CharacterID][quest.QuestID] = quest
	return true, nil
}

func (f *fakeStore) Abandon(ctx context.Context, characterID uuid.UUID, questID string) (bool, error) {
	if err := f.wait(ctx); err != nil {
		return false, err
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.writes++
	if f.err != nil {
		return false, f.err
	}
	row, exists := f.rows[characterID][questID]
	if !exists || (row.State != StateInProgress && row.State != StateReady) {
		return false, nil
	}
	delete(f.rows[characterID], questID)
	return true, nil
}

// Save keeps the higher progress per objective and moves a state forward,
// only for rows that exist under the saved acceptance, as the repository
// does (R35).
func (f *fakeStore) Save(ctx context.Context, characterID uuid.UUID, quests []SavedProgress) error {
	f.mu.Lock()
	hold := f.saveHold
	f.mu.Unlock()
	if hold != nil {
		select {
		case <-hold:
		case <-ctx.Done():
			return ctx.Err()
		}
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.saves++
	if f.err != nil {
		return f.err
	}
	if f.saveErr != nil {
		return f.saveErr
	}
	for _, quest := range quests {
		row, exists := f.rows[characterID][quest.QuestID]
		if !exists || row.AcceptanceID != quest.AcceptanceID {
			continue
		}
		row.Progress = highest(row.Progress, quest.Progress)
		if row.State == StateInProgress && quest.State == StateReady {
			row.State = StateReady
		}
		f.rows[characterID][quest.QuestID] = row
	}
	return nil
}

func (f *fakeStore) wait(ctx context.Context) error {
	f.mu.Lock()
	hold := f.hold
	f.mu.Unlock()
	if hold == nil {
		return nil
	}
	select {
	case <-hold:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	}
}

func (f *fakeStore) put(row StoredQuest) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.rows[row.CharacterID] == nil {
		f.rows[row.CharacterID] = map[string]StoredQuest{}
	}
	f.rows[row.CharacterID][row.QuestID] = row
}

func (f *fakeStore) row(characterID uuid.UUID, questID string) (StoredQuest, bool) {
	f.mu.Lock()
	defer f.mu.Unlock()
	row, ok := f.rows[characterID][questID]
	return row, ok
}

func (f *fakeStore) setErr(err error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.err = err
}

// fakeGame is the game as the quest module asks it: one member's level and
// the NPCs within their reach; it records the experience it is told landed.
type fakeGame struct {
	mu      sync.Mutex
	level   map[uuid.UUID]int
	inReach map[string]bool
	landed  []experienceLanded
}

// experienceLanded is one ExperienceGranted the game was told.
type experienceLanded struct {
	memberID, characterID uuid.UUID
	added                 int64
	after                 types.ExperienceGrant
}

func (g *fakeGame) ExperienceGranted(memberID, characterID uuid.UUID, added int64, after types.ExperienceGrant) {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.landed = append(g.landed, experienceLanded{memberID, characterID, added, after})
}

func (g *fakeGame) CharacterLevel(_, characterID uuid.UUID) (int, bool) {
	g.mu.Lock()
	defer g.mu.Unlock()
	level, ok := g.level[characterID]
	return level, ok
}

func (g *fakeGame) NPCInReach(_ uuid.UUID, npcID string) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.inReach[npcID]
}

// sent is one message the quest module sent a member.
type sent struct {
	memberID uuid.UUID
	action   string
	payload  map[string]interface{}
}

// fakeMessenger collects what the module sends.
type fakeMessenger struct {
	messages chan sent
}

func (m *fakeMessenger) SendToMember(memberID uuid.UUID, action string, payload map[string]interface{}) error {
	m.messages <- sent{memberID, action, payload}
	return nil
}

// await is the next message sent, or false within a second.
func (m *fakeMessenger) await() (sent, bool) {
	select {
	case message := <-m.messages:
		return message, true
	case <-time.After(time.Second):
		return sent{}, false
	}
}

// quiet reports that nothing is sent for a while.
func (m *fakeMessenger) quiet() bool {
	select {
	case <-m.messages:
		return false
	case <-time.After(100 * time.Millisecond):
		return true
	}
}

// testQuests are the quests the rules are tried on: an open quest from the
// warden, one following it, one from the warden at level 5, and one from the
// confessor.
func testQuests() *Catalogue {
	objective := func(count int) []Objective {
		return []Objective{{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: count, Label: "Escape"}}
	}
	return newCatalogue([]Definition{
		{ID: "first", Name: "First", Giver: "warden", TurnIn: "warden", Objectives: append(objective(3), objective(1)...)},
		{ID: "second", Name: "Second", Giver: "warden", TurnIn: "warden", Objectives: objective(1), Prerequisites: Prerequisites{Quests: []string{"first"}}},
		{ID: "veteran", Name: "Veteran", Giver: "warden", TurnIn: "warden", Objectives: objective(1), Prerequisites: Prerequisites{MinLevel: 5}},
		{ID: "chapel", Name: "Chapel", Giver: "confessor", TurnIn: "confessor", Objectives: objective(1)},
	})
}

// questRig is a quest module over the fakes, with one member seated as one
// character at level 1, standing by the warden.
type questRig struct {
	module    *Module
	store     *fakeStore
	game      *fakeGame
	messenger *fakeMessenger
	payers    *fakePayers
	member    uuid.UUID
	character uuid.UUID
}

func newQuestRig(t *testing.T) *questRig {
	t.Helper()
	rig := &questRig{
		store:     newFakeStore(),
		messenger: &fakeMessenger{messages: make(chan sent, 64)},
		member:    uuid.New(),
		character: uuid.New(),
	}
	rig.game = &fakeGame{level: map[uuid.UUID]int{rig.character: 1}, inReach: map[string]bool{"warden": true}}
	rig.payers = newFakePayers()
	rig.module = NewModule(testQuests(), rig.store, rig.payers.payers())
	// the fakes answer at once; a turn-in's tries wait a moment between them
	rig.module.payRetry.wait = time.Millisecond
	rig.module.Bind(rig.game, rig.messenger)
	return rig
}

// seatCtx is a seat's context as the game hands it: the connection's
// credential outgoing (ADR-0079).
func seatCtx() context.Context {
	return metadata.AppendToOutgoingContext(context.Background(), "authorization", "Bearer member-token")
}

// seat seats the member and waits for the quest list it sends.
func (r *questRig) seat(t *testing.T) QuestList {
	t.Helper()
	r.module.Seated(seatCtx(), r.member, r.character)
	list := r.awaitList(t)
	r.awaitIdle(t)
	return list
}

// awaitIdle waits until no quest work of the member holds their guard: a
// seat's load sends its list before it lets the guard go.
func (r *questRig) awaitIdle(t *testing.T) {
	t.Helper()
	require.Eventually(t, func() bool { return !r.module.guards.busy(r.member) }, time.Second, time.Millisecond)
}

// awaitList is the next quest list sent the member.
func (r *questRig) awaitList(t *testing.T) QuestList {
	t.Helper()
	message, ok := r.messenger.await()
	require.True(t, ok, "a quest list is sent")
	require.Equal(t, r.member, message.memberID)
	require.Equal(t, string(constants.ActionQuestList), message.action)
	return listOf(t, message.payload)
}

// listOf reads a quest_list payload back.
func listOf(t *testing.T, payload map[string]interface{}) QuestList {
	t.Helper()
	held, _ := payload["held"].([]HeldQuest)
	available, _ := payload["available"].([]string)
	boardDone, _ := payload["board_done"].([]string)
	limit, _ := payload["cap"].(int)
	rollovers, _ := payload["board_rollovers"].(BoardRollovers)
	return QuestList{Held: held, Available: available, BoardDone: boardDone, BoardRollovers: rollovers, Cap: limit}
}

func (r *questRig) accept(questID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	return r.module.Accept(ctx, r.member, r.character, questID)
}

func (r *questRig) abandon(questID string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	return r.module.Abandon(ctx, r.member, r.character, questID)
}

func (r *questRig) stored(state State, questID string, progress ...int) {
	r.store.put(StoredQuest{CharacterID: r.character, MemberID: r.member, QuestID: questID, State: state, Progress: progress, Completion: 1})
}

// reasonOf is the reason a refusal carries; "" for none.
func reasonOf(err error) string {
	var refused *Refusal
	if errors.As(err, &refused) {
		return refused.Reason
	}
	return ""
}

// The RED of the issue: accept away from the giver is refused not_here and
// stores nothing.
func TestAccept_GiverOutOfReach_NotHereAndStoresNothing(t *testing.T) {
	rig := newQuestRig(t)
	rig.game.inReach = map[string]bool{}
	rig.seat(t)

	err := rig.accept("first")

	assert.Equal(t, ReasonNotHere, reasonOf(err))
	_, stored := rig.store.row(rig.character, "first")
	assert.False(t, stored)
	assert.True(t, rig.messenger.quiet(), "a refusal sends no quest list")
}

// Accept at the giver, in reach, prerequisites met: in progress, every
// objective at 0, stored with the member and completion 1, and the list sent.
func TestAccept_AtTheGiver_StoredInProgressAtZeroAndListSent(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)

	require.NoError(t, rig.accept("first"))

	row, stored := rig.store.row(rig.character, "first")
	require.True(t, stored)
	assert.NotEqual(t, uuid.Nil, row.AcceptanceID, "every accept draws its acceptance")
	row.AcceptanceID = uuid.Nil
	assert.Equal(t, StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: "first", State: StateInProgress, Progress: []int{0, 0}, Completion: 1}, row)

	list := rig.awaitList(t)
	assert.Equal(t, []HeldQuest{{QuestID: "first", State: StateInProgress, Progress: []int{0, 0}}}, list.Held)
	assert.Equal(t, []string{"chapel"}, list.Available, "held and prerequisite-unmet quests are not available")
}

// Every refusal of accept, each with its reason, storing nothing (R21, R25).
func TestAccept_Refused_ReasonAndNothingStored(t *testing.T) {
	cases := []struct {
		name    string
		quest   string
		arrange func(r *questRig)
		reason  string
	}{
		{name: "no such quest", quest: "nowhere", reason: ReasonUnknownQuest},
		{name: "already held", quest: "first", arrange: func(r *questRig) { r.stored(StateInProgress, "first", 1, 0) }, reason: ReasonNotAvailable},
		{name: "ready to turn in", quest: "first", arrange: func(r *questRig) { r.stored(StateReady, "first", 3, 1) }, reason: ReasonNotAvailable},
		{name: "already done", quest: "first", arrange: func(r *questRig) { r.stored(StateDone, "first", 3, 1) }, reason: ReasonNotAvailable},
		{name: "prerequisite quest not done", quest: "second", arrange: func(r *questRig) { r.stored(StateReady, "first", 3, 1) }, reason: ReasonNotAvailable},
		{name: "below the minimum level", quest: "veteran", reason: ReasonNotAvailable},
		{name: "giver in another world or out of reach", quest: "chapel", reason: ReasonNotHere},
		{name: "log full", quest: "first", arrange: func(r *questRig) { r.fill(QuestCap) }, reason: ReasonLogFull},
		{name: "not loaded", quest: "first", arrange: func(r *questRig) { r.store.loadErr = errors.New("database down") }, reason: ReasonTryAgain},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newQuestRig(t)
			if tc.arrange != nil {
				tc.arrange(rig)
			}
			if rig.store.loadErr == nil {
				rig.seat(t)
			} else {
				rig.seatSettled(t)
			}
			before := rig.store.snapshot(rig.character)

			err := rig.accept(tc.quest)

			assert.Equal(t, tc.reason, reasonOf(err))
			assert.Equal(t, before, rig.store.snapshot(rig.character), "nothing is stored")
		})
	}
}

// The cap counts quests in progress, ready and paying out, never done nor
// void ones (R21, R9).
func TestAccept_DoneAndVoidQuestsTakeNoSlot_Accepted(t *testing.T) {
	rig := newQuestRig(t)
	rig.fill(QuestCap - 1)
	rig.stored(StateDone, "second", 1)
	rig.stored(StateInProgress, "removed_from_the_game", 0)
	rig.seat(t)

	assert.NoError(t, rig.accept("first"))
}

// A store failure answers try_again and leaves the quest available (R25).
func TestAccept_StoreFails_TryAgainAndStillAvailable(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)
	rig.store.setErr(errors.New("database down"))

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.accept("first")))
	assert.True(t, rig.messenger.quiet())

	rig.store.setErr(nil)
	assert.NoError(t, rig.accept("first"))
}

// A quest held elsewhere, unknown to this tracker (another pod), is refused
// not_available, and the list sent shows it held (R20).
func TestAccept_HeldInTheDatabaseOnly_NotAvailableAndListResent(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)
	rig.stored(StateInProgress, "first", 2, 0)

	assert.Equal(t, ReasonNotAvailable, reasonOf(rig.accept("first")))
	list := rig.awaitList(t)
	assert.Equal(t, []HeldQuest{{QuestID: "first", State: StateInProgress, Progress: []int{2, 0}}}, list.Held)
}

// Abandon removes a quest in progress or ready, from wherever the member
// stands; it is available again and the list says so (R22, story 20).
func TestAbandon_InProgressOrReady_RemovedAndAvailableAgain(t *testing.T) {
	for _, state := range []State{StateInProgress, StateReady} {
		t.Run(string(state), func(t *testing.T) {
			rig := newQuestRig(t)
			rig.game.inReach = map[string]bool{}
			rig.stored(state, "first", 3, 0)
			rig.seat(t)

			require.NoError(t, rig.abandon("first"))

			_, stored := rig.store.row(rig.character, "first")
			assert.False(t, stored)
			list := rig.awaitList(t)
			assert.Empty(t, list.Held)
			assert.Equal(t, []string{"chapel", "first"}, list.Available)

			rig.game.inReach = map[string]bool{"warden": true}
			assert.NoError(t, rig.accept("first"), "an abandoned quest is accepted again")
		})
	}
}

// Abandon of a quest not held, paying out or done answers not_held and
// changes nothing (R22, R25).
func TestAbandon_NotHeld_NotHeldAndNothingChanged(t *testing.T) {
	cases := []struct {
		name    string
		quest   string
		arrange func(r *questRig)
		reason  string
	}{
		{name: "never accepted", quest: "first", reason: ReasonNotHeld},
		{name: "paying out", quest: "first", arrange: func(r *questRig) { r.stored(StatePayingOut, "first", 3, 1) }, reason: ReasonNotHeld},
		{name: "done", quest: "first", arrange: func(r *questRig) { r.stored(StateDone, "first", 3, 1) }, reason: ReasonNotHeld},
		{name: "no such quest", quest: "nowhere", reason: ReasonUnknownQuest},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newQuestRig(t)
			if tc.arrange != nil {
				tc.arrange(rig)
			}
			rig.seat(t)
			before := rig.store.snapshot(rig.character)

			assert.Equal(t, tc.reason, reasonOf(rig.abandon(tc.quest)))
			assert.Equal(t, before, rig.store.snapshot(rig.character))
		})
	}
}

// A store failure on abandon answers try_again and keeps the quest.
func TestAbandon_StoreFails_TryAgainAndKept(t *testing.T) {
	rig := newQuestRig(t)
	rig.stored(StateInProgress, "first", 1, 0)
	rig.seat(t)
	rig.store.setErr(errors.New("database down"))

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.abandon("first")))
	_, stored := rig.store.row(rig.character, "first")
	assert.True(t, stored)
}

// A second command of the member while one runs answers busy, and stores
// nothing (R26).
func TestCommands_SecondWhileOneRuns_Busy(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)
	rig.store.hold = make(chan struct{})

	first := make(chan error, 1)
	go func() { first <- rig.accept("first") }()
	require.Eventually(t, func() bool { return rig.module.guards.busy(rig.member) }, time.Second, time.Millisecond)

	assert.Equal(t, ReasonBusy, reasonOf(rig.accept("chapel")))
	assert.Equal(t, ReasonBusy, reasonOf(rig.abandon("first")))

	close(rig.store.hold)
	assert.NoError(t, <-first)
	_, stored := rig.store.row(rig.character, "chapel")
	assert.False(t, stored)
}

// A command for another character than the one seated answers try_again: the
// tracker is the seated character's (R19).
func TestAccept_AnotherCharacterThanSeated_TryAgain(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)
	rig.character = uuid.New()

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.accept("first")))
}

// The list sent at a seat: held quests with state and progress in definition
// order, never done ones; available ones exclude held, done and
// prerequisite-unmet; a void quest is absent (R28, R31, R9).
func TestSeated_QuestList_HeldAndAvailableOnly(t *testing.T) {
	rig := newQuestRig(t)
	rig.game.level[rig.character] = 5
	rig.stored(StateDone, "first", 3, 1)
	rig.stored(StatePayingOut, "chapel", 1)
	rig.stored(StateInProgress, "removed_from_the_game", 4)

	list := rig.seat(t)

	assert.Equal(t, []HeldQuest{{QuestID: "chapel", State: StatePayingOut, Progress: []int{1}}}, list.Held)
	assert.Equal(t, []string{"second", "veteran"}, list.Available)
	assert.Equal(t, QuestCap, list.Cap)
}

// A load that fails seats the member with no tracker: commands answer
// try_again until a later seat loads it (R37).
func TestSeated_LoadFails_TryAgainUntilTheNextSeatLoads(t *testing.T) {
	rig := newQuestRig(t)
	rig.store.loadErr = errors.New("database down")
	rig.seatSettled(t)
	assert.True(t, rig.messenger.quiet(), "no list without state")

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.accept("first")))
	assert.Equal(t, ReasonTryAgain, reasonOf(rig.abandon("first")))

	rig.store.loadErr = nil
	rig.seat(t)
	assert.NoError(t, rig.accept("first"))
}

// A released member's tracker is dropped: their commands answer try_again.
func TestReleased_DropsTheTracker(t *testing.T) {
	rig := newQuestRig(t)
	rig.seat(t)

	rig.module.Released(rig.member)

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.accept("first")))
}

// A seat as another character replaces the first's tracker, and a slow load
// of an earlier seat never replaces a later one.
func TestSeated_LaterSeatWins(t *testing.T) {
	rig := newQuestRig(t)
	first := rig.character
	rig.stored(StateInProgress, "first", 1, 0)
	rig.seat(t)

	second := uuid.New()
	rig.game.level[second] = 1
	rig.character = second
	list := rig.seat(t)
	assert.Empty(t, list.Held, "the second character holds nothing")

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.module.Abandon(context.Background(), rig.member, first, "first")),
		"the first character's tracker is gone")
	assert.NoError(t, rig.accept("first"))
}

// fill stores n quests in progress under ids no definition has but the
// test's own, each with a definition of its own so it takes a slot.
func (r *questRig) fill(n int) {
	definitions := testQuests().All()
	for i := range n {
		id := "filler_" + string(rune('a'+i/26)) + string(rune('a'+i%26))
		definitions = append(definitions, Definition{ID: id, Name: id, Giver: "warden", TurnIn: "warden",
			Objectives: []Objective{{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: "x"}}})
		r.stored(StateInProgress, id, 0)
	}
	r.module.catalogue = newCatalogue(definitions)
}

// seatSettled seats the member and waits until the seat's load has run,
// loaded or failed, and let the member's guard go: for a seat that sends no
// list.
func (r *questRig) seatSettled(t *testing.T) {
	t.Helper()
	loads := func() int {
		r.store.mu.Lock()
		defer r.store.mu.Unlock()
		return r.store.loads
	}
	before := loads()
	r.module.Seated(seatCtx(), r.member, r.character)
	require.Eventually(t, func() bool { return loads() > before }, time.Second, time.Millisecond)
	r.awaitIdle(t)
}

// busy reports whether the member's guard is held.
func (g *memberGuards) busy(memberID uuid.UUID) bool {
	g.mu.Lock()
	defer g.mu.Unlock()
	guard, exists := g.held[memberID]
	return exists && len(guard.token) == 1
}

// snapshot is every row the character has.
func (f *fakeStore) snapshot(characterID uuid.UUID) map[string]StoredQuest {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := map[string]StoredQuest{}
	for id, row := range f.rows[characterID] {
		out[id] = row
	}
	return out
}

// The quest list on the wire, as the client reads it (R28; FS-S7HGK §D R16,
// §Change X16): held quests with state and progress, available ids, the board
// quests done this period, the next rollover moments, and the cap; empty
// lists, never null.
func TestQuestList_Payload_WireShape(t *testing.T) {
	list := QuestList{Held: []HeldQuest{{QuestID: "thin_the_dead", State: StateReady, Progress: []int{10}}}, Available: []string{"a_word_with_the_confessor"}, BoardDone: []string{"wolves"}, BoardRollovers: BoardRollovers{Daily: 1765468800000, Weekly: 1765641600000}, Cap: QuestCap}
	encoded, err := json.Marshal(list.payload())
	require.NoError(t, err)
	assert.JSONEq(t, `{"held":[{"quest_id":"thin_the_dead","state":"ready_to_turn_in","progress":[10]}],"available":["a_word_with_the_confessor"],"board_done":["wolves"],"board_rollovers":{"daily":1765468800000,"weekly":1765641600000},"cap":20}`, string(encoded))

	empty, err := json.Marshal(testQuests().listOfLocked(newTracker(uuid.New(), nil), 0, boardPostings{}).payload())
	require.NoError(t, err)
	assert.JSONEq(t, `{"held":[],"available":["chapel","first"],"board_done":[],"board_rollovers":{"daily":0,"weekly":0},"cap":20}`, string(empty))
}

// byMemberTracker is the member's seated tracker, nil for none.
func (s *seats) byMemberTracker(memberID uuid.UUID) *tracker {
	s.mu.Lock()
	defer s.mu.Unlock()
	if current, ok := s.byMember[memberID]; ok {
		return current.tracker
	}
	return nil
}

// ---- the notice board: FS-S7HGK §C R9–R14, §D R16; ADR-0127. I-S7HGK-3 ----

// fakeClock is a clock a test sets and moves.
type fakeClock struct {
	mu sync.Mutex
	at time.Time
}

func (c *fakeClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.at
}

func (c *fakeClock) advance(by time.Duration) {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.at = c.at.Add(by)
}

// boardRig is a quest rig over the warden's quests and a tier of four board
// quests of four kinds, the member at level 1 standing by the warden and the
// notice board, the clock at noon UTC+8 on 2026-12-11. period is its board
// period, posted the character's posting in it, unposted the tier's one
// board quest left out.
type boardRig struct {
	*questRig
	clock    *fakeClock
	period   int
	posted   []string
	unposted string
}

func newBoardRig(t *testing.T) *boardRig {
	t.Helper()
	rig := newQuestRig(t)
	definitions := append(testQuests().All(),
		boardQuest("wolves", facts.KindMonsterKilled, 1, 4),
		boardQuest("errand", facts.KindNPCTalked, 1, 4),
		boardQuest("first_floor", facts.KindFloorPassed, 1, 4),
		boardQuest("wager", facts.KindRunEscaped, 1, 4),
	)
	for i := range definitions {
		if definitions[i].IsBoardQuest() {
			definitions[i].Rewards = Rewards{Gold: 100}
		}
	}
	rig.module.catalogue = newCatalogue(definitions)
	clock := &fakeClock{at: time.Date(2026, 12, 11, 12, 0, 0, 0, taipei)}
	rig.module.now = clock.now
	rig.game.inReach[noticeBoard] = true

	board := &boardRig{questRig: rig, clock: clock, period: defaultBoardPeriods.number(clock.now())}
	board.posted = rig.module.catalogue.posting(CadenceDaily, board.period, rig.character, 1).quests
	for _, id := range []string{"errand", "first_floor", "wager", "wolves"} {
		if !slices.Contains(board.posted, id) {
			board.unposted = id
		}
	}
	require.Len(t, board.posted, 3)
	require.NotEmpty(t, board.unposted)
	return board
}

// boardStored stores a board quest's row under completion.
func (r *boardRig) boardStored(state State, questID string, completion int) {
	r.store.put(StoredQuest{CharacterID: r.character, MemberID: r.member, QuestID: questID, State: state, Progress: []int{0}, Completion: completion, AcceptanceID: uuid.New()})
}

// The quest list offers the character's posting of the board and no other
// board quest; every other quest as ever (R9).
func TestQuestList_BoardQuests_OnlyThePostingAvailable(t *testing.T) {
	rig := newBoardRig(t)

	list := rig.seat(t)

	want := append([]string{"chapel", "first"}, rig.posted...)
	assert.ElementsMatch(t, want, list.Available)
	assert.NotContains(t, list.Available, rig.unposted)
	assert.Empty(t, list.BoardDone)
}

// The RED of the issue: accepting a posted board quest stores it in progress
// at 0 with completion number n, the board period now (R11).
func TestAccept_PostedBoardQuest_StoredWithThePeriodAsCompletion(t *testing.T) {
	rig := newBoardRig(t)
	rig.seat(t)

	require.NoError(t, rig.accept(rig.posted[0]))

	row, stored := rig.store.row(rig.character, rig.posted[0])
	require.True(t, stored)
	assert.Equal(t, StateInProgress, row.State)
	assert.Equal(t, []int{0}, row.Progress)
	assert.Equal(t, rig.period, row.Completion)
	assert.Greater(t, row.Completion, 20000, "a period number, never 1")
	list := rig.awaitList(t)
	assert.Equal(t, []HeldQuest{{QuestID: rig.posted[0], State: StateInProgress, Progress: []int{0}}}, list.Held)
	assert.NotContains(t, list.Available, rig.posted[0], "held: not available")
}

// A board quest not posted, held, or done this period is refused
// not_available, nothing stored (R9).
func TestAccept_BoardQuestNotAvailable_RefusedNotAvailable(t *testing.T) {
	cases := []struct {
		name    string
		quest   func(r *boardRig) string
		arrange func(r *boardRig)
	}{
		{name: "not posted", quest: func(r *boardRig) string { return r.unposted }},
		{name: "held", quest: func(r *boardRig) string { return r.posted[0] }, arrange: func(r *boardRig) { r.boardStored(StateInProgress, r.posted[0], r.period) }},
		{name: "done this period", quest: func(r *boardRig) string { return r.posted[0] }, arrange: func(r *boardRig) { r.boardStored(StateDone, r.posted[0], r.period) }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rig := newBoardRig(t)
			if tc.arrange != nil {
				tc.arrange(rig)
			}
			list := rig.seat(t)
			assert.NotContains(t, list.Available, tc.quest(rig))
			before := rig.store.snapshot(rig.character)

			err := rig.accept(tc.quest(rig))

			assert.Equal(t, ReasonNotAvailable, reasonOf(err))
			assert.Equal(t, before, rig.store.snapshot(rig.character))
		})
	}
}

// Abandon deletes a board quest's row as any abandon does; taking it again
// the same period stores completion n again: the same instance and key
// (R14).
func TestAbandon_BoardQuest_DeletedAndAcceptedAgainUnderTheSamePeriod(t *testing.T) {
	rig := newBoardRig(t)
	rig.seat(t)
	require.NoError(t, rig.accept(rig.posted[1]))
	rig.awaitList(t)

	require.NoError(t, rig.abandon(rig.posted[1]))
	_, stored := rig.store.row(rig.character, rig.posted[1])
	assert.False(t, stored, "abandon deletes the row")
	assert.Contains(t, rig.awaitList(t).Available, rig.posted[1], "posted again with no state")

	rig.clock.advance(time.Hour)
	require.NoError(t, rig.accept(rig.posted[1]))
	row, _ := rig.store.row(rig.character, rig.posted[1])
	assert.Equal(t, rig.period, row.Completion)
}

// A board quest held in the current period that is no longer posted (the
// character levelled past its range) stays held: in the list, counting, and
// ready to turn in at the board until its rollover (R13 as FS-S7HGK §Change
// X9 amends it: one held from an earlier period is withdrawn, withdraw_test.go;
// Edge States "A level-up mid-week").
func TestQuestList_HeldBoardQuestOutOfThePosting_StaysHeldAndCounts(t *testing.T) {
	rig := newBoardRig(t)
	rig.boardStored(StateInProgress, rig.posted[0], rig.period)
	rig.game.level[rig.character] = 5
	def, _ := rig.module.catalogue.Definition(rig.posted[0])

	list := rig.seat(t)

	held := []string{}
	for _, q := range list.Held {
		held = append(held, q.QuestID)
	}
	assert.Contains(t, held, rig.posted[0])
	assert.NotContains(t, list.Available, rig.posted[0])

	rig.module.ConsumeFact(facts.Fact{Kind: def.Objectives[0].Kind, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	assert.Equal(t, rig.posted[0], progress.payload["quest_id"])
	assert.Equal(t, string(StateReady), progress.payload["state"])
}

// board_done is the board quests done under the current period, posted or
// not, and none done in an earlier one (R16).
func TestQuestList_BoardDone_OnlyThoseDoneThisPeriod(t *testing.T) {
	rig := newBoardRig(t)
	rig.boardStored(StateDone, rig.posted[0], rig.period)
	rig.boardStored(StateDone, rig.unposted, rig.period)
	rig.boardStored(StateDone, rig.posted[1], rig.period-1)
	rig.stored(StateDone, "first", 3, 1)

	list := rig.seat(t)

	want := []string{rig.posted[0], rig.unposted}
	slices.Sort(want)
	assert.Equal(t, want, list.BoardDone)
	assert.NotContains(t, list.Available, rig.posted[0])
}

// Board quests count toward the cap: at QuestCap held, a posted board quest
// is refused log_full (R14).
func TestAccept_BoardQuestAtTheCap_LogFull(t *testing.T) {
	rig := newBoardRig(t)
	board := slices.DeleteFunc(rig.module.catalogue.All(), func(d Definition) bool { return !d.IsBoardQuest() })
	rig.fill(QuestCap - 1)
	rig.module.catalogue = newCatalogue(append(rig.module.catalogue.All(), board...))
	rig.boardStored(StateInProgress, rig.posted[0], rig.period)
	rig.seat(t)

	err := rig.accept(rig.posted[1])

	assert.Equal(t, ReasonLogFull, reasonOf(err))
	_, stored := rig.store.row(rig.character, rig.posted[1])
	assert.False(t, stored)
}

// ---- a board quest taken again in a later period: FS-S7HGK §C R9, R11;
// ADR-0127 Decision 3. I-S7HGK-4 ----

// The RED of the issue: a board quest done under period n−1 and posted in n
// is available, and accepting it turns its row into a fresh instance: in
// progress, every objective at 0, completion n, a new acceptance id (R11).
func TestAccept_BoardQuestDoneInAnEarlierPeriod_FreshInstanceAtThePeriod(t *testing.T) {
	rig := newBoardRig(t)
	quest := rig.posted[0]
	rig.store.put(StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: quest, State: StateDone, Progress: []int{1}, Completion: rig.period - 1, AcceptanceID: uuid.New()})
	before, _ := rig.store.row(rig.character, quest)

	list := rig.seat(t)
	assert.Contains(t, list.Available, quest, "done under n−1: available again")
	assert.NotContains(t, list.BoardDone, quest)

	require.NoError(t, rig.accept(quest))

	row, stored := rig.store.row(rig.character, quest)
	require.True(t, stored)
	assert.Equal(t, StateInProgress, row.State)
	assert.Equal(t, []int{0}, row.Progress)
	assert.Equal(t, rig.period, row.Completion)
	assert.NotEqual(t, before.AcceptanceID, row.AcceptanceID, "a new acceptance")
	assert.NotEqual(t, uuid.Nil, row.AcceptanceID)
	list = rig.awaitList(t)
	assert.Equal(t, []HeldQuest{{QuestID: quest, State: StateInProgress, Progress: []int{0}}}, list.Held)
	assert.NotContains(t, list.Available, quest)
	tracked, _ := rig.module.seats.byMemberTracker(rig.member).stateOf(quest)
	assert.Equal(t, questState{state: StateInProgress, progress: []int{0}, completion: rig.period, acceptance: row.AcceptanceID}, tracked, "the tracker takes the new instance")
}

// A done row the tracker read that is no longer stored done under that
// period (taken again from another pod) is refused not_available, nothing
// written over, and the tracker resyncs to the instance stored (R11).
func TestAccept_BoardQuestDoneRowChangedElsewhere_NotAvailableAndResynced(t *testing.T) {
	rig := newBoardRig(t)
	quest := rig.posted[0]
	rig.boardStored(StateDone, quest, rig.period-1)
	rig.seat(t)
	elsewhere := StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: quest, State: StateInProgress, Progress: []int{0}, Completion: rig.period, AcceptanceID: uuid.New()}
	rig.store.put(elsewhere)

	err := rig.accept(quest)

	assert.Equal(t, ReasonNotAvailable, reasonOf(err))
	row, _ := rig.store.row(rig.character, quest)
	assert.Equal(t, elsewhere, row, "the other pod's instance stands")
	list := rig.awaitList(t)
	assert.Equal(t, []HeldQuest{{QuestID: quest, State: StateInProgress, Progress: []int{0}}}, list.Held)
}

// A done quest that is no board quest stays done and unavailable, whatever
// its completion number (FS-VHYYH R27).
func TestAccept_DoneQuestNotOnTheBoard_NeverAgain(t *testing.T) {
	rig := newBoardRig(t)
	rig.stored(StateDone, "chapel", 1)
	rig.game.inReach["confessor"] = true
	list := rig.seat(t)
	assert.NotContains(t, list.Available, "chapel")
	before := rig.store.snapshot(rig.character)

	assert.Equal(t, ReasonNotAvailable, reasonOf(rig.accept("chapel")))
	assert.Equal(t, before, rig.store.snapshot(rig.character))
}

// A save from a tracker still holding the old instance (a departed one, or
// another pod's) changes nothing of the new one: saves match by acceptance
// id (R11, Edge States "A stale tracker of the old instance").
func TestAccept_BoardQuestTakenAgain_StaleSaveOfTheOldInstanceChangesNothing(t *testing.T) {
	rig := newBoardRig(t)
	quest := rig.posted[0]
	old := StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: quest, State: StateDone, Progress: []int{1}, Completion: rig.period - 1, AcceptanceID: uuid.New()}
	rig.store.put(old)
	rig.seat(t)
	require.NoError(t, rig.accept(quest))
	fresh, _ := rig.store.row(rig.character, quest)

	require.NoError(t, rig.store.Save(context.Background(), rig.character, []SavedProgress{{QuestID: quest, State: StateReady, Progress: []int{1}, AcceptanceID: old.AcceptanceID}}))

	row, _ := rig.store.row(rig.character, quest)
	assert.Equal(t, fresh, row)
}

// ---- weekly board quests: FS-S7HGK §Change X3, X4, X17; ADR-0128
// Decision 6. I-S7HGK-11 ----

// weeklyQuest is the weekly rig's one weekly board quest of the member's
// tier, so their weekly posting always holds it.
const weeklyQuest = "weekly_wolves"

// newWeeklyRig is a board rig with weeklyQuest beside the daily tier and a
// weekly quest of the second tier, the clock on Friday 2026-12-11, in weekly
// period week (2970).
func newWeeklyRig(t *testing.T) (rig *boardRig, week int) {
	t.Helper()
	rig = newBoardRig(t)
	weekly := []Definition{
		weeklyBoardQuest(weeklyQuest, facts.KindMonsterKilled, 1, 4),
		weeklyBoardQuest("weekly_marked", facts.KindMonsterKilled, 5, 0),
	}
	for i := range weekly {
		weekly[i].Rewards = Rewards{Gold: 600}
	}
	rig.module.catalogue = newCatalogue(append(rig.module.catalogue.All(), weekly...))
	week = defaultWeeklyPeriods.number(rig.clock.now())
	require.Equal(t, 2970, week)
	return rig, week
}

// listNow sends the member their quest list by the clock now and waits for
// it, as the rollover push would.
func (r *boardRig) listNow(t *testing.T) QuestList {
	t.Helper()
	r.module.sendList(r.member, r.module.seats.byMemberTracker(r.member))
	return r.awaitList(t)
}

// The weekly posting is offered beside the daily one; the weekly quest of
// another tier is not (X3).
func TestQuestList_WeeklyBoardQuest_OfferedBesideTheDailyPosting(t *testing.T) {
	rig, _ := newWeeklyRig(t)

	list := rig.seat(t)

	assert.ElementsMatch(t, append([]string{"chapel", "first", weeklyQuest}, rig.posted...), list.Available)
}

// A weekly board quest accepted in weekly period w is stored with completion
// number w, not the daily period, and paid under w's key (X4).
func TestAccept_WeeklyBoardQuest_StoredAndPaidUnderTheWeeklyPeriod(t *testing.T) {
	rig, week := newWeeklyRig(t)
	rig.seat(t)

	require.NoError(t, rig.accept(weeklyQuest))

	row, stored := rig.store.row(rig.character, weeklyQuest)
	require.True(t, stored)
	assert.Equal(t, StateInProgress, row.State)
	assert.Equal(t, week, row.Completion)
	assert.NotEqual(t, rig.period, row.Completion, "the weekly period, not the daily one")
	assert.NotContains(t, rig.awaitList(t).Available, weeklyQuest, "held: not available")

	rig.module.ConsumeFact(facts.Fact{Kind: facts.KindMonsterKilled, MemberID: rig.member, CharacterID: rig.character, Attributes: map[string]string{}, Count: 1})
	progress, ok := rig.messenger.await()
	require.True(t, ok)
	require.Equal(t, string(StateReady), progress.payload["state"])
	require.NoError(t, rig.turnIn(weeklyQuest))
	rig.awaitRewarded(t)

	_, credits, _ := rig.payers.calls()
	assert.Equal(t, []string{fmt.Sprintf("quest:%s:%s:%d:gold", rig.character, weeklyQuest, week)}, credits)
}

// A weekly board quest done in weekly period w is in board_done and not
// available through every daily rollover of the week; from w+1 it is
// available again, out of board_done, and taken again under w+1 (X4, X17).
func TestQuestList_WeeklyBoardQuestDone_BoardDoneUntilTheWeeklyRollover(t *testing.T) {
	rig, week := newWeeklyRig(t)
	rig.boardStored(StateDone, weeklyQuest, week)

	list := rig.seat(t)
	assert.Contains(t, list.BoardDone, weeklyQuest)
	assert.NotContains(t, list.Available, weeklyQuest)

	rig.clock.advance(24 * time.Hour) // Saturday: a new daily period, the same week
	require.Equal(t, rig.period+1, defaultBoardPeriods.number(rig.clock.now()))
	list = rig.listNow(t)
	assert.Contains(t, list.BoardDone, weeklyQuest, "a daily rollover frees no weekly quest")
	assert.NotContains(t, list.Available, weeklyQuest)
	assert.Equal(t, ReasonNotAvailable, reasonOf(rig.accept(weeklyQuest)))

	rig.clock.advance(36 * time.Hour) // Monday 00:00 UTC+8: the weekly rollover
	require.Equal(t, week+1, defaultWeeklyPeriods.number(rig.clock.now()))
	list = rig.listNow(t)
	assert.NotContains(t, list.BoardDone, weeklyQuest)
	assert.Contains(t, list.Available, weeklyQuest)

	require.NoError(t, rig.accept(weeklyQuest))
	row, _ := rig.store.row(rig.character, weeklyQuest)
	assert.Equal(t, week+1, row.Completion)
}

// The list carries the next daily and weekly rollover moments in unix ms by
// the module's clock (X16): from Friday noon UTC+8, Saturday 00:00 and Monday
// 00:00; from the daily rollover's own second, the one after it.
func TestQuestList_BoardRollovers_TheNextDailyAndWeeklyRollover(t *testing.T) {
	rig, _ := newWeeklyRig(t)

	list := rig.seat(t)
	assert.Equal(t, BoardRollovers{
		Daily:  time.Date(2026, 12, 12, 0, 0, 0, 0, taipei).UnixMilli(),
		Weekly: time.Date(2026, 12, 14, 0, 0, 0, 0, taipei).UnixMilli(),
	}, list.BoardRollovers)

	rig.clock.advance(12 * time.Hour) // Saturday 00:00 UTC+8, the daily rollover
	assert.Equal(t, BoardRollovers{
		Daily:  time.Date(2026, 12, 13, 0, 0, 0, 0, taipei).UnixMilli(),
		Weekly: time.Date(2026, 12, 14, 0, 0, 0, 0, taipei).UnixMilli(),
	}, rig.listNow(t).BoardRollovers)

	rig.clock.advance(48 * time.Hour) // Monday 00:00 UTC+8, both
	assert.Equal(t, BoardRollovers{
		Daily:  time.Date(2026, 12, 15, 0, 0, 0, 0, taipei).UnixMilli(),
		Weekly: time.Date(2026, 12, 21, 0, 0, 0, 0, taipei).UnixMilli(),
	}, rig.listNow(t).BoardRollovers)
}

// A daily board quest done today leaves board_done at the daily rollover,
// whatever the week (X17).
func TestQuestList_DailyBoardQuestDone_BoardDoneUntilTheDailyRollover(t *testing.T) {
	rig, _ := newWeeklyRig(t)
	rig.boardStored(StateDone, rig.posted[0], rig.period)

	assert.Equal(t, []string{rig.posted[0]}, rig.seat(t).BoardDone)

	rig.clock.advance(24 * time.Hour)
	assert.Empty(t, rig.listNow(t).BoardDone)
}

// A held weekly board quest counts toward the cap as a daily one does (X4).
func TestAccept_WeeklyBoardQuestHeld_CountsTowardTheCap(t *testing.T) {
	rig, _ := newWeeklyRig(t)
	board := slices.DeleteFunc(rig.module.catalogue.All(), func(d Definition) bool { return !d.IsBoardQuest() })
	rig.fill(QuestCap - 1)
	rig.module.catalogue = newCatalogue(append(rig.module.catalogue.All(), board...))
	rig.seat(t)

	require.NoError(t, rig.accept(weeklyQuest))
	rig.awaitList(t)

	assert.Equal(t, ReasonLogFull, reasonOf(rig.accept(rig.posted[0])))
	_, stored := rig.store.row(rig.character, rig.posted[0])
	assert.False(t, stored)
}
