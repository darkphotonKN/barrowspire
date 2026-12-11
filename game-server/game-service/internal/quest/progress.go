package quest

import (
	"log/slog"
	"slices"
	"strings"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
)

/*
	Counting (FS-VHYYH §B R15–R17, §C R23, §D R29, §E R33, R37): the quest
	module as a subscriber of the fact outlet. A fact is counted in the
	credited character's tracker on the publishing world's own loop and sent
	to the member before ConsumeFact returns; it is saved later, off every
	loop, by the saver (saver.go).
*/

// advance is one objective a fact advanced: its quest, its index in the
// definition's order, its new progress and the quest's state after the fact.
type advance struct {
	questID   string
	objective int
	progress  int
	state     State
}

// payload is the advance as the quest_progress message carries it.
func (a advance) payload() map[string]interface{} {
	return map[string]interface{}{"quest_id": a.questID, "objective": a.objective, "progress": a.progress, "state": string(a.state)}
}

/**
* ConsumeFact counts a fact toward the quests its character holds in progress
* (R15, R16): each objective of the fact's kind whose filter every attribute
* of the fact matches, and which is not yet met, rises by the fact's count, to
* the objective's count at most; a collecting objective rises by its collect
* rolls' hits instead (FS-JSMBB §B R10, R11), the roll this character's own. A quest whose last objective is met becomes
* ready to turn in (R23) and the saver is woken to save it at once (R34). The
* member is sent each advance (R29).
*
* It runs on the publishing world's loop, maybe on several worlds' at once: it
* takes the seats' lock and the tracker's, each only for a lookup or a count
* and its sends, never waits on the database, and never takes a lock a world
* holds (R33). The advances are queued while the tracker's lock is held, as a
* quest list is (sendList), so the member gets every message of a tracker in
* the order its changes were made: a list never lands after a newer advance,
* and two worlds' advances never cross. A send never blocks (Messenger). A
* fact for a member with no tracker here, or for another character than the
* one their tracker is, counts nothing (R37).
**/
func (m *Module) ConsumeFact(fact facts.Fact) {
	if fact.Count <= 0 {
		return
	}
	t, seated := m.seats.trackerOf(fact.MemberID, fact.CharacterID)
	if !seated {
		return
	}
	t.mu.Lock()
	// the periods are read under the lock, as the count is: a rollover
	// push's save, which takes it, never falls between them (X8, X10)
	advances, met := t.countLocked(m.catalogue, fact, m.collectRoll, m.periodsNow())
	if m.messenger != nil {
		for _, a := range advances {
			if err := m.messenger.SendToMember(fact.MemberID, string(constants.ActionQuestProgress), a.payload()); err != nil {
				slog.Warn("Quest progress not delivered", "member_id", fact.MemberID, "quest_id", a.questID, "error", err)
			}
		}
	}
	t.mu.Unlock()
	if met {
		m.saving.signal()
	}
}

// countLocked applies a fact to every quest the tracker holds in progress,
// and answers what advanced, in quest id and objective order, and whether
// any objective was met by it. A board quest whose period has ended by now
// counts nothing, withdrawn or not (FS-S7HGK §Change X8). A collecting
// objective's rolls are drawn from roll (gain); one that gains nothing is not
// advanced. The caller holds the tracker's lock.
func (t *tracker) countLocked(catalogue *Catalogue, fact facts.Fact, roll func() float64, now boardPeriodsNow) (advances []advance, met bool) {

	ids := make([]string, 0, len(t.quests))
	for id, q := range t.quests {
		if q.state == StateInProgress {
			ids = append(ids, id)
		}
	}
	slices.SortFunc(ids, strings.Compare)

	for _, id := range ids {
		def, defined := catalogue.byID[id]
		if !defined {
			// void: counts nothing (R9)
			continue
		}
		q := t.quests[id]
		if periodEnded(def, q, now) {
			// its rollover has passed: it counts nothing (X8)
			continue
		}
		progress := slices.Clone(q.progress)
		if len(progress) < len(def.Objectives) {
			progress = append(progress, make([]int, len(def.Objectives)-len(progress))...)
		}
		var advanced []int
		for i, objective := range def.Objectives {
			if progress[i] >= objective.Count {
				continue
			}
			if objective.matches(fact) {
				if gained := objective.gain(fact.Count, objective.Count-progress[i], roll); gained > 0 {
					progress[i] += gained
					advanced = append(advanced, i)
					if progress[i] == objective.Count {
						met = true
					}
				}
			}
			if def.InOrder {
				// a step's quest counts its current step alone (R16)
				break
			}
		}
		if len(advanced) == 0 {
			continue
		}

		state := StateInProgress
		if allMet(def.Objectives, progress) {
			state = StateReady
		}
		q.state, q.progress = state, progress
		t.quests[id] = q
		t.unsaved[id] = struct{}{}
		for _, i := range advanced {
			advances = append(advances, advance{questID: id, objective: i, progress: progress[i], state: state})
		}
	}
	return advances, met
}

// matches reports whether the fact is of the objective's kind and carries
// every attribute of its filter with the value the filter names (R15).
func (o Objective) matches(fact facts.Fact) bool {
	if o.Kind != fact.Kind {
		return false
	}
	for name, value := range o.Filter {
		if got, carried := fact.Attributes[name]; !carried || got != value {
			return false
		}
	}
	return true
}

// gain is how far a matching fact of count raises the objective, left short
// of its count: by the count, to left at most (R15), unless the objective
// collects. A collecting objective rolls its collect chance once for each of
// count while it is not met, and rises by one for each roll below the chance:
// a miss gains nothing (FS-JSMBB §B R10). No loot modifier touches the chance
// (R12).
func (o Objective) gain(count, left int, roll func() float64) int {
	if o.Collects == "" {
		return min(count, left)
	}
	hits := 0
	for range count {
		if hits == left {
			break
		}
		if roll() < o.Chance {
			hits++
		}
	}
	return hits
}

// allMet reports whether every objective has reached its count (R23).
func allMet(objectives []Objective, progress []int) bool {
	for i, objective := range objectives {
		if progress[i] < objective.Count {
			return false
		}
	}
	return true
}
