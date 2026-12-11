package quest

import (
	"context"
	"maps"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

// State is a character's standing on one quest (FS-VHYYH §C R19). A quest
// the character never accepted, or abandoned, has none. The values are the
// database's and the wire's.
type State string

const (
	StateInProgress State = "in_progress"
	StateReady      State = "ready_to_turn_in"
	StatePayingOut  State = "paying_out"
	StateDone       State = "done"
)

// QuestCap is how many quests a character may hold at once: in progress,
// ready to turn in or paying out (R21). A tunable.
const QuestCap = 20

// held reports whether a quest in state takes a slot of the cap.
func (s State) held() bool {
	return s == StateInProgress || s == StateReady || s == StatePayingOut
}

// abandonable reports whether a quest in state may be abandoned (R22).
func (s State) abandonable() bool {
	return s == StateInProgress || s == StateReady
}

// StoredQuest is one character's quest state as it is stored: one row per
// character and quest (R36).
type StoredQuest struct {
	CharacterID uuid.UUID
	// MemberID is the account the character belongs to, kept for the
	// operator; the state is the character's, never the account's (R19).
	MemberID uuid.UUID
	QuestID  string
	State    State
	// Progress is each objective's progress, in the definition's order.
	Progress []int
	// Completion is which time the character completes the quest, part of
	// every reward key (R38, ADR-0123): 1 for a once-only quest, the board
	// period it was accepted in for a board quest (FS-S7HGK §C R11, ADR-0127).
	// Never assume it is 1, or small.
	Completion int
	// AcceptanceID is which acceptance of the quest this is, drawn anew at
	// every accept: a save raises the row only under it (R35).
	AcceptanceID uuid.UUID
	// RewardAttempted is whether a turn-in has called another service for
	// this instance's reward: a ready quest so marked is never withdrawn at a
	// rollover (ADR-0129). Written only by MarkRewardAttempted, cleared only
	// by AcceptAgain.
	RewardAttempted bool
}

// later is whichever of two states is further on: states only move forward
// (R35).
func later(a, b State) State {
	if stateOrder[b] > stateOrder[a] {
		return b
	}
	return a
}

var stateOrder = map[State]int{StateInProgress: 0, StateReady: 1, StatePayingOut: 2, StateDone: 3}

// SavedProgress is what a save writes of one held quest: its progress and
// its state, either only ever raised (R35).
type SavedProgress struct {
	QuestID  string
	State    State
	Progress []int
	// AcceptanceID is the acceptance the progress was counted under: a row
	// accepted again since is not raised by it (R35).
	AcceptanceID uuid.UUID
}

// tracker is the quest module's in-memory copy of one seated character's
// quest state (CONTEXT "Tracker", R32): every row the character has, done
// and void ones included, loaded when they are seated, and which quests
// have progress not yet saved.
//
// Its lock is its own and guards quests and unsaved alone: a command takes
// it to read and to write after its database call, never across one, and a
// fact counted on a world's loop takes it briefly the same way, so nothing
// on a loop ever waits on the database or on a command (R33).
//
// writes is a second, separate token, held across every database write of
// the tracker's quests: a command's accept or abandon and a save. A save
// therefore never lands between an abandon and an accept that follows it,
// and never writes a quest's old progress over its new acceptance. Nothing
// on a loop takes it.
type tracker struct {
	characterID uuid.UUID
	writes      chan struct{}

	mu      sync.Mutex
	quests  map[string]questState
	unsaved map[string]struct{}
}

// questState is one quest's state and progress in a tracker, and which
// completion of it the character is on. Progress is replaced whole, never
// written in place, so a copy taken under the lock stays the copy.
type questState struct {
	state    State
	progress []int
	// completion is the stored completion number, part of every reward key
	// of a turn-in (R38)
	completion int
	// acceptance is the acceptance the tracker counts under (R35)
	acceptance uuid.UUID
	// attempted is whether a turn-in has called another service for its
	// reward: never withdrawn ready then (ADR-0129)
	attempted bool
}

// trackedOf is a stored row as a tracker holds it.
func trackedOf(row StoredQuest) questState {
	return questState{state: row.State, progress: slices.Clone(row.Progress), completion: row.Completion, acceptance: row.AcceptanceID, attempted: row.RewardAttempted}
}

func newTracker(characterID uuid.UUID, rows []StoredQuest) *tracker {
	t := &tracker{
		characterID: characterID,
		writes:      make(chan struct{}, 1),
		quests:      make(map[string]questState, len(rows)),
		unsaved:     map[string]struct{}{},
	}
	for _, row := range rows {
		t.quests[row.QuestID] = trackedOf(row)
	}
	return t
}

// set records a quest's state, or forgets it with forget.
func (t *tracker) set(questID string, state questState) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.quests[questID] = state
}

// moveTo moves a held quest to state, keeping its progress; a quest no longer
// held is left unheld.
func (t *tracker) moveTo(questID string, state State) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if q, held := t.quests[questID]; held {
		q.state = state
		t.quests[questID] = q
	}
}

// markAttempted records that a turn-in has called another service for a held
// quest's reward (ADR-0129); a quest no longer held is left unheld.
func (t *tracker) markAttempted(questID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	if q, held := t.quests[questID]; held {
		q.attempted = true
		t.quests[questID] = q
	}
}

func (t *tracker) forget(questID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.quests, questID)
	delete(t.unsaved, questID)
}

/**
* merge takes what is stored into the tracker without losing what it counted
* and has not saved (R34, R35): a stored quest it lacks is added; one it holds
* under the same acceptance keeps, per objective, the higher progress of the
* two and the later state; one no longer stored (abandoned from another seat)
* is dropped, and one stored under another acceptance (abandoned and accepted
* again from another seat) is taken as stored, what was counted for the old
* acceptance dropped. A quest left ahead of what is stored stays unsaved; one
* equal to it is saved. A reward attempted on either side stays attempted
* (ADR-0129).
**/
func (t *tracker) merge(rows []StoredQuest) {
	t.mu.Lock()
	defer t.mu.Unlock()

	stored := make(map[string]StoredQuest, len(rows))
	for _, row := range rows {
		stored[row.QuestID] = row
	}
	for id := range t.quests {
		if _, kept := stored[id]; !kept {
			delete(t.quests, id)
			delete(t.unsaved, id)
		}
	}
	for id, row := range stored {
		mine, held := t.quests[id]
		if !held || mine.acceptance != row.AcceptanceID {
			t.quests[id] = trackedOf(row)
			delete(t.unsaved, id)
			continue
		}
		merged := questState{state: later(mine.state, row.State), progress: highest(mine.progress, row.Progress), completion: row.Completion, acceptance: row.AcceptanceID,
			attempted: mine.attempted || row.RewardAttempted}
		t.quests[id] = merged
		if merged.state == row.State && slices.Equal(merged.progress, row.Progress) {
			delete(t.unsaved, id)
		} else {
			t.unsaved[id] = struct{}{}
		}
	}
}

// highest is each objective's higher progress of a and b; the longer of the
// two decides how many objectives there are.
func highest(a, b []int) []int {
	out := make([]int, max(len(a), len(b)))
	for i := range out {
		if i < len(a) {
			out[i] = a[i]
		}
		if i < len(b) && b[i] > out[i] {
			out[i] = b[i]
		}
	}
	return out
}

// takeUnsaved is every quest with progress not yet saved, in id order, which
// are then counted saved; restoreUnsaved puts them back when the save fails.
func (t *tracker) takeUnsaved() []SavedProgress {
	t.mu.Lock()
	defer t.mu.Unlock()
	out := make([]SavedProgress, 0, len(t.unsaved))
	for id := range t.unsaved {
		q := t.quests[id]
		out = append(out, SavedProgress{QuestID: id, State: q.state, Progress: slices.Clone(q.progress), AcceptanceID: q.acceptance})
	}
	clear(t.unsaved)
	slices.SortFunc(out, func(a, b SavedProgress) int { return strings.Compare(a.QuestID, b.QuestID) })
	return out
}

// restoreUnsaved marks again as unsaved each quest of a save that failed,
// unless it is no longer held.
func (t *tracker) restoreUnsaved(saves []SavedProgress) {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, save := range saves {
		if _, held := t.quests[save.QuestID]; held {
			t.unsaved[save.QuestID] = struct{}{}
		}
	}
}

// anyPayingOut reports whether any quest is paying out.
func (t *tracker) anyPayingOut() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	for _, q := range t.quests {
		if q.state == StatePayingOut {
			return true
		}
	}
	return false
}

// hasUnsaved reports whether any quest has progress not yet saved.
func (t *tracker) hasUnsaved() bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return len(t.unsaved) > 0
}

// holdWrites takes the tracker's write token within ctx; a wait cut short
// answers ctx's error and holds nothing.
func (t *tracker) holdWrites(ctx context.Context) (release func(), err error) {
	select {
	case t.writes <- struct{}{}:
		return func() { <-t.writes }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// stateOf is the quest's state here; false for none.
func (t *tracker) stateOf(questID string) (questState, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	state, ok := t.quests[questID]
	return state, ok
}

// view is what the rules read of a tracker at one moment: a copy, so a rule
// runs without the lock. Progress is replaced whole, never written in place,
// so the copy's progress stays as it was read.
func (t *tracker) view() map[string]questState {
	t.mu.Lock()
	defer t.mu.Unlock()
	return maps.Clone(t.quests)
}

// boardPeriodsNow is the current board period number of each cadence at one
// moment (FS-S7HGK §Change X2, X7).
type boardPeriodsNow struct {
	daily, weekly int
}

// of is the cadence's current period number.
func (p boardPeriodsNow) of(cadence Cadence) int {
	if cadence == CadenceWeekly {
		return p.weekly
	}
	return p.daily
}

// periodsNow is each cadence's board period now, by the module's clock.
func (m *Module) periodsNow() boardPeriodsNow {
	now := m.now()
	return boardPeriodsNow{daily: m.periods.number(now), weekly: m.weeklyPeriods.number(now)}
}

/**
* periodEnded reports whether q, a state of def, is a board quest whose board
* period has ended by now: its completion number is below the current period
* of its own cadence (FS-S7HGK §Change X7, ADR-0128 Decision 1). A quest that
* is no board quest never ends; a void one has no definition, so is never
* asked.
**/
func periodEnded(def Definition, q questState, now boardPeriodsNow) bool {
	return def.IsBoardQuest() && q.completion < now.of(def.boardCadence())
}

// doneBefore reports whether q is done under a board period earlier than
// period: a board quest so done may be taken again (FS-S7HGK §C R9, ADR-0127
// Decision 3).
func (q questState) doneBefore(period int) bool {
	return q.state == StateDone && q.completion < period
}

/**
* availableTo reports whether def is available to a character with quests at
* level, with posting their posting now of def's own cadence (R20, R27;
* FS-S7HGK §B R7, §Change X4): it has no state for it and every prerequisite
* holds, the level within its level range. A board quest must be in the
* posting too, and is also available over a done state from an earlier board
* period of its cadence, as a new instance (FS-S7HGK §C R9, ADR-0127
* Decision 3). Any other done quest has a state, so it is never
* available again.
**/
func availableTo(def Definition, quests map[string]questState, level int, posting boardPosting) bool {
	if def.IsBoardQuest() && !posting.holds(def.ID) {
		return false
	}
	if q, has := quests[def.ID]; has && !(def.IsBoardQuest() && q.doneBefore(posting.period)) {
		return false
	}
	for _, required := range def.Prerequisites.Quests {
		if quests[required].state != StateDone {
			return false
		}
	}
	return def.Prerequisites.holdsLevel(level)
}

// holdsLevel reports whether level is within the level range, both ends
// inclusive, 0 at either end no bound (FS-S7HGK §B R7).
func (p Prerequisites) holdsLevel(level int) bool {
	return level >= p.MinLevel && (p.MaxLevel == 0 || level <= p.MaxLevel)
}

// heldCount is how many quests with a definition the quests hold against the
// cap; a void quest takes no slot (R21, R9).
func heldCount(catalogue *Catalogue, quests map[string]questState) int {
	count := 0
	for id, q := range quests {
		if _, defined := catalogue.byID[id]; defined && q.state.held() {
			count++
		}
	}
	return count
}

// HeldQuest is one held quest as the quest list carries it: its state and
// each objective's progress in the definition's order (R28).
type HeldQuest struct {
	QuestID  string `json:"quest_id"`
	State    State  `json:"state"`
	Progress []int  `json:"progress"`
}

// QuestList is the character's quest list (R28, R31): the quests they hold,
// in progress, ready or paying out, the ids of those available to them, and
// the ids of the board quests done in the current board period, each in id
// order. Any other done quest is none of them; a void one, and one not
// available, is not sent (FS-S7HGK §D R16).
type QuestList struct {
	Held      []HeldQuest
	Available []string
	// BoardDone are the board quests done under the current period's number
	// of their own cadence, posted or not (FS-S7HGK §D R16, §Change X17).
	BoardDone []string
	// BoardRollovers are the next rollover moment of each cadence when the
	// list is built (FS-S7HGK §Change X16); sendList sets them.
	BoardRollovers BoardRollovers
	// Cap is QuestCap, so the client shows held / cap without its own copy.
	Cap int
}

// BoardRollovers are the start of the next daily and the next weekly board
// period, in unix milliseconds, as the quest list carries them for the
// client's time left (FS-S7HGK §Change X16, X19). For display only: the
// client judges no period by them.
type BoardRollovers struct {
	Daily  int64 `json:"daily"`
	Weekly int64 `json:"weekly"`
}

// rolloversAfter is each cadence's next rollover after the moment at, by the
// module's period tunables: the start of the period after at's.
func (m *Module) rolloversAfter(at time.Time) BoardRollovers {
	return BoardRollovers{Daily: m.periods.next(at).UnixMilli(), Weekly: m.weeklyPeriods.next(at).UnixMilli()}
}

// listOfLocked is the quest list of a tracker at level, with postings the
// character's postings now; a board quest is judged by the posting of its own
// cadence (FS-S7HGK §Change X3, X17). The caller holds the tracker's lock.
func (c *Catalogue) listOfLocked(t *tracker, level int, postings boardPostings) QuestList {
	list := QuestList{Held: []HeldQuest{}, Available: []string{}, BoardDone: []string{}, Cap: QuestCap}
	for _, def := range c.ordered {
		q, has := t.quests[def.ID]
		posting := postings.of(def.boardCadence())
		switch {
		case has && q.state.held():
			list.Held = append(list.Held, HeldQuest{QuestID: def.ID, State: q.state, Progress: slices.Clone(q.progress)})
		case has && q.state == StateDone && def.IsBoardQuest() && q.completion == posting.period:
			list.BoardDone = append(list.BoardDone, def.ID)
		case availableTo(def, t.quests, level, posting):
			list.Available = append(list.Available, def.ID)
		}
	}
	return list
}

// payload is the list as the quest_list message carries it.
func (l QuestList) payload() map[string]interface{} {
	return map[string]interface{}{"held": l.Held, "available": l.Available, "board_done": l.BoardDone, "board_rollovers": l.BoardRollovers, "cap": l.Cap}
}
