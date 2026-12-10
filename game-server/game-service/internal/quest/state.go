package quest

import (
	"slices"
	"sync"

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
	// Completion is which time the character completes the quest: 1 in v1,
	// part of every reward key (R38, ADR-0123).
	Completion int
}

// tracker is the quest module's in-memory copy of one seated character's
// quest state (CONTEXT "Tracker", R32): every row the character has, done
// and void ones included, loaded when they are seated.
//
// Its lock is its own and guards quests alone: a command takes it to read
// and to write after its database call, never across one, and a fact counted
// on a world's loop (slice 5) takes it briefly the same way, so nothing on a
// loop ever waits on the database or on a command (R33).
type tracker struct {
	characterID uuid.UUID

	mu     sync.Mutex
	quests map[string]questState
}

// questState is one quest's state and progress in a tracker. Progress is
// replaced whole, never written in place, so a copy taken under the lock
// stays the copy.
type questState struct {
	state    State
	progress []int
}

func newTracker(characterID uuid.UUID, rows []StoredQuest) *tracker {
	t := &tracker{characterID: characterID, quests: make(map[string]questState, len(rows))}
	for _, row := range rows {
		t.quests[row.QuestID] = questState{state: row.State, progress: slices.Clone(row.Progress)}
	}
	return t
}

// set records a quest's state, or forgets it with forget.
func (t *tracker) set(questID string, state questState) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.quests[questID] = state
}

func (t *tracker) forget(questID string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.quests, questID)
}

// replace takes every row as loaded, replacing what it held.
func (t *tracker) replace(rows []StoredQuest) {
	fresh := newTracker(t.characterID, rows)
	t.mu.Lock()
	defer t.mu.Unlock()
	t.quests = fresh.quests
}

// stateOf is the quest's state here; false for none.
func (t *tracker) stateOf(questID string) (questState, bool) {
	t.mu.Lock()
	defer t.mu.Unlock()
	state, ok := t.quests[questID]
	return state, ok
}

// view is what the rules read of a tracker at one moment: a copy, so a rule
// runs without the lock.
func (t *tracker) view() map[string]State {
	t.mu.Lock()
	defer t.mu.Unlock()
	states := make(map[string]State, len(t.quests))
	for id, q := range t.quests {
		states[id] = q.state
	}
	return states
}

// availableTo reports whether def is available to a character with states at
// level: it has no state for it and every prerequisite holds (R20, R27). A
// done quest has a state, so it is never available again.
func availableTo(def Definition, states map[string]State, level int) bool {
	if _, has := states[def.ID]; has {
		return false
	}
	for _, required := range def.Prerequisites.Quests {
		if states[required] != StateDone {
			return false
		}
	}
	return level >= def.Prerequisites.MinLevel
}

// heldCount is how many quests with a definition the states hold against the
// cap; a void quest takes no slot (R21, R9).
func heldCount(catalogue *Catalogue, states map[string]State) int {
	count := 0
	for id, state := range states {
		if _, defined := catalogue.byID[id]; defined && state.held() {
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
// in progress, ready or paying out, and the ids of those available to them,
// both in id order. A done quest is neither; a void one, and one not
// available, is not sent.
type QuestList struct {
	Held      []HeldQuest
	Available []string
	// Cap is QuestCap, so the client shows held / cap without its own copy.
	Cap int
}

// listOf is the quest list of a tracker at level.
func (c *Catalogue) listOf(t *tracker, level int) QuestList {
	t.mu.Lock()
	states := make(map[string]State, len(t.quests))
	progress := make(map[string][]int, len(t.quests))
	for id, q := range t.quests {
		states[id] = q.state
		progress[id] = q.progress
	}
	t.mu.Unlock()

	list := QuestList{Held: []HeldQuest{}, Available: []string{}, Cap: QuestCap}
	for _, def := range c.ordered {
		state, has := states[def.ID]
		switch {
		case has && state.held():
			list.Held = append(list.Held, HeldQuest{QuestID: def.ID, State: state, Progress: slices.Clone(progress[def.ID])})
		case availableTo(def, states, level):
			list.Available = append(list.Available, def.ID)
		}
	}
	return list
}

// payload is the list as the quest_list message carries it.
func (l QuestList) payload() map[string]interface{} {
	return map[string]interface{}{"held": l.Held, "available": l.Available, "cap": l.Cap}
}
