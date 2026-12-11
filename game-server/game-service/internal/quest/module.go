package quest

import (
	"context"
	"errors"
	"log/slog"
	"math/rand/v2"
	"sync"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	The quest module's stateful half (FS-VHYYH §C, §D R28, §E R32, R34, R36,
	R37): each seated character's tracker, the accept and abandon commands,
	and the quest list; counting is progress.go, saving saver.go. The game
	reaches it through the methods of Module alone, and it reaches the game
	through Game and Messenger, interfaces it owns: neither side imports the
	other (ADR-0121, ADR-0122).
*/

// Store is where quest state is kept: the quest repository in production.
type Store interface {
	// Load is every quest state the character has, done ones included.
	Load(ctx context.Context, characterID uuid.UUID) ([]StoredQuest, error)
	// Accept stores quest; stored false, and nothing written, when the
	// character already has a state for it.
	Accept(ctx context.Context, quest StoredQuest) (stored bool, err error)
	// AcceptAgain turns the character's done row of a board quest into quest,
	// a fresh instance, in one conditional write (FS-S7HGK §C R11): only
	// while the row is still done under completion number doneUnder. stored
	// false, and nothing written, otherwise.
	AcceptAgain(ctx context.Context, quest StoredQuest, doneUnder int) (stored bool, err error)
	// Abandon removes the character's quest when it is in progress or ready
	// to turn in; removed false, and nothing changed, otherwise.
	Abandon(ctx context.Context, characterID uuid.UUID, questID string) (removed bool, err error)
	// Save writes the character's progress of each quest, only ever raising
	// an objective's stored progress and moving a stored state forward, and
	// only for quests it has a state for: never lowering, never undoing,
	// never bringing back an abandoned quest (R35).
	Save(ctx context.Context, characterID uuid.UUID, quests []SavedProgress) error
	// BeginPayout moves the completion's quest from ready to turn in to
	// paying out with owed stored as its owed rewards, in one transaction;
	// to done when nothing is owed (R41). began false, nothing written, when
	// it is not stored ready to turn in.
	BeginPayout(ctx context.Context, c Completion, owed []OwedReward) (began bool, err error)
	// SettleReward records an owed reward as landed or given up and, with
	// none of the completion's left owed, moves the quest to done, in one
	// transaction (R43); done reports the quest done after.
	SettleReward(ctx context.Context, c Completion, kind RewardKind, outcome RewardOutcome) (done bool, err error)
	// OwedRewards is every reward still owed of each of the character's
	// quests paying out, by completion, in quest id order (R45).
	OwedRewards(ctx context.Context, characterID uuid.UUID) ([]OwedQuest, error)
	// MailGold marks the completion's owed gold mailed and writes letter to
	// the outbox, and with none of the completion's left owed moves the quest
	// to done, in one transaction (ADR-0124). mailed false, nothing written,
	// when the gold is not owed; done reports the quest done after.
	MailGold(ctx context.Context, c Completion, letter MailboxLetterRequest) (mailed, done bool, err error)
	// WithdrawInProgress deletes the completion's quest while it is in
	// progress under that completion number (FS-S7HGK §Change X9, X11).
	// withdrawn false, nothing changed, otherwise.
	WithdrawInProgress(ctx context.Context, c Completion) (withdrawn bool, err error)
	// WithdrawReady deletes the completion's quest while it is ready to turn
	// in under that completion number, its reward never attempted, and
	// writes letter to the outbox, in one transaction (X11, ADR-0129); a nil
	// letter deletes alone. withdrawn false, nothing written, otherwise.
	WithdrawReady(ctx context.Context, c Completion, letter *MailboxLetterRequest) (withdrawn bool, err error)
	// MarkRewardAttempted marks the completion's quest, while it is ready to
	// turn in under that completion number, as one whose reward a turn-in
	// is about to call for (ADR-0129): from then on it is never withdrawn.
	// marked false, nothing written, otherwise.
	MarkRewardAttempted(ctx context.Context, c Completion) (marked bool, err error)
}

// Game is what the quest module asks of the game about a member in play.
// Every answer is read without waiting on a world's loop.
type Game interface {
	// CharacterLevel is the level of the member's character in play, when
	// that is characterID; false otherwise.
	CharacterLevel(memberID, characterID uuid.UUID) (level int, ok bool)
	// NPCInReach reports whether the NPC npcID stands within talk range of
	// the member's body in the world the member is in.
	NPCInReach(memberID uuid.UUID, npcID string) bool
	// ExperienceGranted is told a quest's experience landed for the member's
	// character: added is what this grant added (0 for a key granted
	// before), after the level and experience character-service holds now.
	// Their records and live body show it without a reseat (R46). Never
	// waits on a world's loop.
	ExperienceGranted(memberID, characterID uuid.UUID, added int64, after types.ExperienceGrant)
}

// Messenger sends a message to a member's connection. A send never blocks:
// the quest module sends while holding a tracker's lock.
type Messenger interface {
	SendToMember(memberID uuid.UUID, action string, payload map[string]interface{}) error
}

// commandTimeout is the caller's bound on one quest command
// (gameserver's questCommandTimeout): a turn-in's save, its items' tries and
// the start of its payout all run within it.
const commandTimeout = 5 * time.Second

// loadTimeout bounds a seat's load, the wait for the member's guard included.
// A turn-in holds the guard for up to commandTimeout (the items' three tries,
// rewardCallsBound, among it), then payoutTimeout (the gold's and the
// experience's three tries each, and their records), then mailTimeout: 17 s
// at most. The load outlasts all three, by 2 s: a seat while a slow turn-in
// pays out still loads its tracker rather than seating none.
const loadTimeout = commandTimeout + payoutTimeout + mailTimeout + 2*time.Second

// Module is the quest module: definitions, trackers and commands.
type Module struct {
	catalogue *Catalogue
	store     Store
	// the services a turn-in's rewards are given through
	payers Payers

	// bound once, before the game serves any connection
	game      Game
	messenger Messenger

	guards memberGuards
	seats  seats
	saving saver
	// saveEvery is the saver's period, SaveInterval
	saveEvery time.Duration
	// payRetry is how a turn-in tries each reward call, defaultPayRetry
	payRetry payRetry
	// collectRoll is the collect roll's random source (FS-JSMBB §B R10): a
	// number in [0, 1), a hit when below the objective's collect chance.
	// Called from several world loops at once (ConsumeFact), so it must be
	// safe for concurrent use: rand.Float64 in production.
	collectRoll func() float64
	// now is the clock every board period rule is judged by (FS-S7HGK §D
	// R15): time.Now in production.
	now func() time.Time
	// periods are the daily board periods' tunables, defaultBoardPeriods;
	// weeklyPeriods the weekly ones', defaultWeeklyPeriods (FS-S7HGK §Change
	// X2)
	periods       boardPeriods
	weeklyPeriods boardPeriods
	// rolloverAfter is Run's timer to the next rollover (FS-S7HGK §D R15):
	// time.After in production
	rolloverAfter func(time.Duration) <-chan time.Time
	// pushTimeout bounds the rollover push's work on one seat, the wait
	// for the member's guard included (FS-S7HGK §Change X15):
	// rolloverPushTimeout in production
	pushTimeout time.Duration
}

// NewModule is the quest module over the catalogue, keeping state in store
// and paying turn-ins through payers. Bind gives it the game before the game
// serves anyone; Run saves what it counts.
func NewModule(catalogue *Catalogue, store Store, payers Payers) *Module {
	return &Module{catalogue: catalogue, store: store, payers: payers, saving: newSaver(), saveEvery: SaveInterval, payRetry: defaultPayRetry(), collectRoll: rand.Float64, now: time.Now, periods: defaultBoardPeriods, weeklyPeriods: defaultWeeklyPeriods, rolloverAfter: time.After, pushTimeout: rolloverPushTimeout}
}

// Bind gives the module the game it asks and sends through. Called once at
// startup, after the game is built and before it serves a connection: the
// game is built with the module, so it cannot be handed in at NewModule.
func (m *Module) Bind(game Game, messenger Messenger) {
	m.game = game
	m.messenger = messenger
}

/**
* Seated is told a member was seated in a world as characterID (R28, R32). It
* returns at once: the character's quest state is loaded off the caller's
* goroutine, under the member's guard, and their quest list sent. A load that
* fails leaves them with no tracker, so their commands answer try_again and
* their facts count nothing until a later seat loads it (R37). A later seat's
* load always wins over an earlier one's.
*
* ctx carries the connection's credential outgoing (ADR-0079): with it, after
* the list, the rewards the character is still owed are paid (R45,
* finishOwed). Only its values are used; it is never waited on.
*
* A seat as the same character keeps its tracker, counting, until the load:
* the load saves it first and then merges what it reads into it, so a seat
* change never loses a count (R34). A seat as another character departs the
* other's tracker to the saver.
**/
func (m *Module) Seated(ctx context.Context, memberID, characterID uuid.UUID) {
	if characterID == uuid.Nil {
		return
	}
	gen, kept, departed := m.seats.begin(memberID, characterID)
	if departed != nil {
		m.saving.depart(departed)
	}
	go m.load(context.WithoutCancel(ctx), memberID, characterID, gen, kept)
}

// Released is told the member has gone from this pod: their tracker leaves
// the seats (CONTEXT "Tracker") and the saver saves what it has not (R34).
// Never waits.
func (m *Module) Released(memberID uuid.UUID) {
	if t := m.seats.release(memberID); t != nil {
		m.saving.depart(t)
	}
}

// HandingOff is told the member is being handed to another pod: their
// unsaved progress is saved now, off the caller's goroutine, so the pod they
// arrive at loads it (R34). Their tracker counts on until Released.
func (m *Module) HandingOff(memberID uuid.UUID) {
	m.saving.signal()
}

// load is a seat's work, under the member's guard: the load, the quest list,
// then what is still owed. member carries the seat's credential.
func (m *Module) load(member context.Context, memberID, characterID uuid.UUID, gen uint64, kept *tracker) {
	ctx, cancel := context.WithTimeout(member, loadTimeout)
	defer cancel()

	release, err := m.guards.hold(ctx, memberID)
	if err != nil {
		m.unseated(memberID, gen, kept)
		slog.Warn("Quest state not loaded", "member_id", memberID, "character_id", characterID, "error", err)
		return
	}
	defer release()

	// what this pod counted and has not saved goes first, so what is read
	// holds it (R34); a failed save loses nothing, the merge below keeps it,
	// but withdraws nothing this seat (X10)
	saved := true
	if kept != nil {
		saved = m.save(ctx, kept) == nil
	}
	if failed := m.saveDeparted(ctx, characterID); len(failed) > 0 {
		saved = false
	}

	rows, err := m.store.Load(ctx, characterID)
	if err != nil {
		m.unseated(memberID, gen, kept)
		slog.Warn("Quest state not loaded", "member_id", memberID, "character_id", characterID, "error", err)
		return
	}
	loaded := kept
	if loaded == nil {
		loaded = newTracker(characterID, rows)
	} else {
		loaded.merge(rows)
	}
	if !m.seats.settle(memberID, gen, loaded) {
		// a later seat is loading: its list is the one to send
		return
	}
	if saved {
		// a character not seated at the rollover has their ended board
		// quests withdrawn before the list (FS-S7HGK §Change X10). The
		// periods are read now, not before the save: the rollover push skips
		// a seat still loading, so a rollover during the load is this load's
		// to withdraw. A quest that counted since the save is unsaved, and
		// left (endedOf)
		m.withdrawEnded(ctx, memberID, loaded, m.periodsNow())
	}
	m.sendList(memberID, loaded)
	m.finishOwed(member, memberID, gen, loaded)
}

// unseated settles a seat whose load failed with no tracker (R37); the
// tracker it kept is departed, so what it counted is still saved.
func (m *Module) unseated(memberID uuid.UUID, gen uint64, kept *tracker) {
	m.seats.settle(memberID, gen, nil)
	if kept != nil {
		m.saving.depart(kept)
	}
}

/**
* Accept takes the quest on for the member's character, as the connection's
* player asked (R21, ADR-0079): when it is available to them, its quest giver
* stands within talk range of their body in their world, and they hold fewer
* than QuestCap. It is stored in progress with every objective at 0 under a
* new acceptance id, and the quest list is sent. A board quest's completion
* number is the board period of its own cadence it is accepted in (FS-S7HGK
* §Change X4), every other quest's 1; one done in an earlier period is taken
* again by turning its done row into the fresh instance (FS-S7HGK §C R11,
* ADR-0127).
* Anything else is a *Refusal naming why, with nothing stored. Runs off every
* loop, under the member's guard (R26).
**/
func (m *Module) Accept(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	err := m.command(ctx, memberID, characterID, func(t *tracker) error { return m.accept(ctx, memberID, t, questID) })
	logCommand(ctx, "accept", memberID, characterID, questID, err)
	return err
}

func (m *Module) accept(ctx context.Context, memberID uuid.UUID, t *tracker, questID string) error {
	def, defined := m.catalogue.Definition(questID)
	if !defined {
		return refuse(wordsUnknownQuest, ReasonUnknownQuest, "no definition of %q", questID)
	}
	level, inPlay := m.game.CharacterLevel(memberID, t.characterID)
	if !inPlay {
		return refuse(wordsTryAgain, ReasonTryAgain, "character %s no longer in play", t.characterID)
	}
	states := t.view()
	posting := m.postingsOf(t.characterID, level).of(def.boardCadence())
	if !availableTo(def, states, level, posting) {
		return refuse(wordsNotAvailable, ReasonNotAvailable, "not available at level %d", level)
	}
	if !m.game.NPCInReach(memberID, def.Giver) {
		return refuse(wordsNotHere, ReasonNotHere, "quest giver %s not in reach", def.Giver)
	}
	if held := heldCount(m.catalogue, states); held >= QuestCap {
		return refuse(wordsLogFull, ReasonLogFull, "%d quests held", held)
	}

	completion := 1
	if def.IsBoardQuest() {
		completion = posting.period
	}
	accepted := StoredQuest{
		CharacterID: t.characterID, MemberID: memberID, QuestID: questID,
		State: StateInProgress, Progress: make([]int, len(def.Objectives)), Completion: completion,
		AcceptanceID: uuid.New(),
	}
	var stored bool
	var err error
	if done, again := states[questID]; again {
		// availableTo let a state through: a board quest done in an earlier
		// period, replaced only while it is still done under that period
		stored, err = m.store.AcceptAgain(ctx, accepted, done.completion)
	} else {
		stored, err = m.store.Accept(ctx, accepted)
	}
	if err != nil {
		return refuse(wordsTryAgain, ReasonTryAgain, "store: %w", err)
	}
	if !stored {
		// held already, or taken again, by a seat this tracker never saw
		// (another pod): the tracker takes what is stored, and the list
		// shows it
		m.resync(ctx, memberID, t)
		return refuse(wordsNotAvailable, ReasonNotAvailable, "already stored")
	}
	t.set(questID, trackedOf(accepted))
	m.sendList(memberID, t)
	return nil
}

/**
* Abandon removes the member's character's state for a quest in progress or
* ready to turn in, from any world (R22), and sends the quest list: the quest
* is available again. A quest not held, paying out or done is refused
* not_held. Runs off every loop, under the member's guard (R26).
**/
func (m *Module) Abandon(ctx context.Context, memberID, characterID uuid.UUID, questID string) error {
	err := m.command(ctx, memberID, characterID, func(t *tracker) error { return m.abandon(ctx, memberID, t, questID) })
	logCommand(ctx, "abandon", memberID, characterID, questID, err)
	return err
}

func (m *Module) abandon(ctx context.Context, memberID uuid.UUID, t *tracker, questID string) error {
	if _, defined := m.catalogue.Definition(questID); !defined {
		return refuse(wordsUnknownQuest, ReasonUnknownQuest, "no definition of %q", questID)
	}
	current, has := t.stateOf(questID)
	switch {
	case !has:
		return refuse(wordsNotHeld, ReasonNotHeld, "no state")
	case current.state == StatePayingOut:
		return refuse(wordsPayingOut, ReasonNotHeld, "paying out")
	case !current.state.abandonable():
		return refuse(wordsDone, ReasonNotHeld, "state %s", current.state)
	}

	removed, err := m.store.Abandon(ctx, t.characterID, questID)
	if err != nil {
		return refuse(wordsTryAgain, ReasonTryAgain, "store: %w", err)
	}
	if !removed {
		// changed by a seat this tracker never saw (another pod)
		m.resync(ctx, memberID, t)
		return refuse(wordsNotHeld, ReasonNotHeld, "not stored in progress or ready")
	}
	t.forget(questID)
	m.sendList(memberID, t)
	return nil
}

// command runs do on the member's tracker of characterID as guarded does,
// holding the tracker's write token too, waiting for a save in flight, so a
// save never lands between its write and its change to the tracker.
func (m *Module) command(ctx context.Context, memberID, characterID uuid.UUID, do func(t *tracker) error) error {
	return m.guarded(memberID, characterID, func(t *tracker) error {
		releaseWrites, err := t.holdWrites(ctx)
		if err != nil {
			return refuse(wordsTryAgain, ReasonTryAgain, "wait for a save: %w", err)
		}
		defer releaseWrites()
		return do(t)
	})
}

// guarded runs do on the member's tracker of characterID, under the member's
// guard: busy when the guard is held, try_again when there is no tracker of
// that character (not seated, not loaded, or another character seated). do
// takes the tracker's write token itself around each write: a turn-in waits
// on other services between its writes, and a save need not wait on them.
func (m *Module) guarded(memberID, characterID uuid.UUID, do func(t *tracker) error) error {
	release, free := m.guards.try(memberID)
	if !free {
		return refuse(wordsBusy, ReasonBusy, "another quest command in flight")
	}
	defer release()

	t, loaded := m.seats.trackerOf(memberID, characterID)
	if !loaded {
		return refuse(wordsTryAgain, ReasonTryAgain, "no quest state loaded for character %s", characterID)
	}
	return do(t)
}

// resync has the tracker take what is stored, keeping what it counted and
// has not saved (merge), best-effort, and sends the list; a failed read
// leaves the tracker as it was.
func (m *Module) resync(ctx context.Context, memberID uuid.UUID, t *tracker) {
	rows, err := m.store.Load(ctx, t.characterID)
	if err != nil {
		slog.Warn("Quest state not re-read", "member_id", memberID, "character_id", t.characterID, "error", err)
		return
	}
	t.merge(rows)
	m.sendList(memberID, t)
}

// sendList sends the member the quest list of their tracker, at their
// character's level and board period now. Never on a tick: the snapshot
// carries no quest state (R30). The list is built and queued under the
// tracker's lock, as an advance is (ConsumeFact), so it never lands after a
// newer advance; the level is read before, outside it. The posting is read
// under it, so of a command's list and the rollover push (R15) the one queued
// later carries the later board period.
func (m *Module) sendList(memberID uuid.UUID, t *tracker) {
	level, inPlay := m.game.CharacterLevel(memberID, t.characterID)
	if !inPlay {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	postings := m.postingsOf(t.characterID, level)
	list := m.catalogue.listOfLocked(t, level, postings)
	list.BoardRollovers = m.rolloversAfter(m.now())
	if err := m.messenger.SendToMember(memberID, string(constants.ActionQuestList), list.payload()); err != nil {
		slog.Warn("Quest list not delivered", "member_id", memberID, "character_id", t.characterID, "error", err)
	}
}

// postingsOf is the character's posting at level of each cadence, in that
// cadence's board period now, by this pod's clock (FS-S7HGK §C R9, §D R15,
// §Change X3).
func (m *Module) postingsOf(characterID uuid.UUID, level int) boardPostings {
	now := m.now()
	return boardPostings{
		daily:  m.catalogue.posting(CadenceDaily, m.periods.number(now), characterID, level),
		weekly: m.catalogue.posting(CadenceWeekly, m.weeklyPeriods.number(now), characterID, level),
	}
}

// logCommand writes one line per quest command: who, which quest, and how it
// ended.
func logCommand(ctx context.Context, command string, memberID, characterID uuid.UUID, questID string, err error) {
	attrs := []any{"command", command, "member_id", memberID, "character_id", characterID, "quest_id", questID}
	var refused *Refusal
	switch {
	case err == nil:
		slog.InfoContext(ctx, "Quest command applied", append(attrs, "outcome", "applied")...)
	case errors.As(err, &refused) && refused.Reason == ReasonTryAgain:
		slog.WarnContext(ctx, "Quest command refused", append(attrs, "outcome", refused.Reason, "error", err)...)
	case errors.As(err, &refused):
		slog.InfoContext(ctx, "Quest command refused", append(attrs, "outcome", refused.Reason, "error", err)...)
	default:
		slog.WarnContext(ctx, "Quest command failed", append(attrs, "error", err)...)
	}
}

// seats is the quest module's holder of trackers, one per member seated on
// this pod, the tracker of the character they were last seated as. Its lock
// guards the map and is held only to read or swap an entry.
type seats struct {
	mu       sync.Mutex
	byMember map[uuid.UUID]*seat
	gen      uint64
}

// seat is one member's latest seat: the character, which seat it was, and its
// tracker, nil until loaded and after a load that failed.
type seat struct {
	characterID uuid.UUID
	gen         uint64
	tracker     *tracker
	// stopPaying ends the seat's payment of owed rewards; a later seat
	// calls it (finishOwed)
	stopPaying context.CancelFunc
}

// begin records a seat as characterID and answers which it is. A tracker of
// the same character is kept, counting, until the seat's load settles, and
// answered as kept; one of another character leaves, answered as departed.
func (s *seats) begin(memberID, characterID uuid.UUID) (gen uint64, kept, departed *tracker) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.byMember == nil {
		s.byMember = make(map[uuid.UUID]*seat)
	}
	s.gen++
	next := &seat{characterID: characterID, gen: s.gen}
	if current, exists := s.byMember[memberID]; exists && current.stopPaying != nil {
		// the payment still running holds the guard this seat's load waits
		// for: what it has not paid, this seat pays
		current.stopPaying()
	}
	if current, exists := s.byMember[memberID]; exists && current.tracker != nil {
		if current.tracker.characterID == characterID {
			next.tracker = current.tracker
			kept = current.tracker
		} else {
			departed = current.tracker
		}
	}
	s.byMember[memberID] = next
	return s.gen, kept, departed
}

// settle ends the load of seat gen with loaded, nil for a load that failed.
// False, changing nothing, when a later seat or a release came since.
func (s *seats) settle(memberID uuid.UUID, gen uint64, loaded *tracker) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	current, exists := s.byMember[memberID]
	if !exists || current.gen != gen {
		return false
	}
	current.tracker = loaded
	return true
}

// paying records stop as the way to end seat gen's payment of owed rewards;
// false, recording nothing, when a later seat or a release came since.
func (s *seats) paying(memberID uuid.UUID, gen uint64, stop context.CancelFunc) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	current, exists := s.byMember[memberID]
	if !exists || current.gen != gen {
		return false
	}
	current.stopPaying = stop
	return true
}

// trackerOf is the member's tracker when it is characterID's.
func (s *seats) trackerOf(memberID, characterID uuid.UUID) (*tracker, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	current, exists := s.byMember[memberID]
	if !exists || current.characterID != characterID || current.tracker == nil {
		return nil, false
	}
	return current.tracker, true
}

// release forgets the member's seat and answers its tracker, nil for none.
func (s *seats) release(memberID uuid.UUID) *tracker {
	s.mu.Lock()
	defer s.mu.Unlock()
	current, exists := s.byMember[memberID]
	if !exists {
		return nil
	}
	delete(s.byMember, memberID)
	return current.tracker
}

// seatedTracker is a member seated here and their loaded tracker.
type seatedTracker struct {
	memberID uuid.UUID
	tracker  *tracker
}

// loaded is every member seated here with a loaded tracker, and that
// tracker; a seat with none (loading, or its load failed) is left out.
func (s *seats) loaded() []seatedTracker {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]seatedTracker, 0, len(s.byMember))
	for memberID, current := range s.byMember {
		if current.tracker != nil {
			out = append(out, seatedTracker{memberID: memberID, tracker: current.tracker})
		}
	}
	return out
}

// trackers is every tracker seated here.
func (s *seats) trackers() []*tracker {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]*tracker, 0, len(s.byMember))
	for _, current := range s.byMember {
		if current.tracker != nil {
			out = append(out, current.tracker)
		}
	}
	return out
}
