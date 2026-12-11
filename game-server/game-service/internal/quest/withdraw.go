package quest

import (
	"context"
	"log/slog"
	"slices"
	"strings"

	"github.com/google/uuid"
)

/*
	Withdrawal at the rollover (FS-S7HGK §Change X7–X14; ADR-0128 Decisions
	1–4). A held board quest whose board period has ended counts nothing from
	its rollover on (countLocked) and is withdrawn at the next of two moments,
	each under the member's guard, after the tracker's unsaved progress has
	been saved:

	- a seat's load (load, module.go): the character not seated at the
	  rollover has theirs withdrawn before their list is sent;
	- the rollover push (board_rollover.go, pushSeat): each seated
	  character's, before their list is sent.

	In progress, the row is deleted, its progress and quest items with it.
	Ready to turn in, it is deleted with a letter of its whole reward written
	to the outbox in the same transaction (mailbox_letter.go), unless a
	turn-in has called another service for its reward: that one is never
	withdrawn, and stays ready until turned in, since what the call gave is
	unknown and only the same keys can tell (ADR-0129, amending ADR-0128).
	Paying out and done rows are not touched, nor is a void quest. Every write is conditional
	on the row the tracker read, so a turn-in or another pod that moved the row
	first wins, and nothing is paid twice.
*/

// endedQuest is one held board quest of a tracker whose period has ended.
type endedQuest struct {
	def   Definition
	state questState
}

/**
* withdrawEnded withdraws each board quest t holds in progress or ready to
* turn in whose board period had ended by now (X7, X9), in quest id order,
* and forgets each withdrawn in the tracker; the list is the caller's to
* send. The caller holds the member's guard and has saved t's unsaved
* progress, reading now before the save (the push) or after it (a load): a
* quest ended by now counts nothing after (X8; ConsumeFact reads the clock
* under the tracker's lock), and one that counted since the save is unsaved,
* so what is withdrawn is all saved. A quest still unsaved is left, as is a
* quest of a failed write: held and counting nothing until the next seat or
* push (X10). A row moved meanwhile (a turn-in, another pod) is not
* written over; the tracker re-reads what is stored.
*
* The one entry point of the withdrawal: a seat's load calls it (the save,
* then the periods read, then this, then the list), and so does the rollover
* push (pushSeat: the periods read, then the save, then this, then the list).
**/
func (m *Module) withdrawEnded(ctx context.Context, memberID uuid.UUID, t *tracker, now boardPeriodsNow) {
	release, err := t.holdWrites(ctx)
	if err != nil {
		slog.WarnContext(ctx, "Ended board quests not withdrawn", "member_id", memberID, "character_id", t.characterID, "error", err)
		return
	}
	defer release()

	moved := false
	for _, ended := range m.endedOf(t, now) {
		c := Completion{CharacterID: t.characterID, QuestID: ended.def.ID, Number: ended.state.completion}
		withdrawn, letter, err := m.withdraw(ctx, memberID, c, ended)
		attrs := []any{"member_id", memberID, "character_id", t.characterID, "quest_id", c.QuestID, "completion", c.Number, "state", ended.state.state}
		switch {
		case err != nil:
			slog.WarnContext(ctx, "Ended board quest not withdrawn, tried again at the next seat or push", append(attrs, "error", err)...)
		case !withdrawn:
			moved = true
			slog.InfoContext(ctx, "Ended board quest not withdrawn, the row has moved", attrs...)
		default:
			t.forget(c.QuestID)
			slog.InfoContext(ctx, "Ended board quest withdrawn", append(attrs, "letter", letter)...)
		}
	}
	if moved {
		rows, err := m.store.Load(ctx, t.characterID)
		if err != nil {
			slog.WarnContext(ctx, "Quest state not re-read", "member_id", memberID, "character_id", t.characterID, "error", err)
			return
		}
		t.merge(rows)
	}
}

// endedOf is each quest t holds in progress or ready to turn in, with a
// definition, whose board period has ended by now and whose progress is all
// saved, in quest id order; a ready one whose reward a turn-in attempted is
// never among them (ADR-0129).
func (m *Module) endedOf(t *tracker, now boardPeriodsNow) []endedQuest {
	t.mu.Lock()
	defer t.mu.Unlock()
	var out []endedQuest
	for id, q := range t.quests {
		def, defined := m.catalogue.byID[id]
		withdrawable := q.state == StateInProgress || q.state == StateReady
		if !defined || !withdrawable || !periodEnded(def, q, now) {
			// void (no cadence), paying out, done, or of a current period
			continue
		}
		if q.state == StateReady && q.attempted {
			// a reward call of unknown outcome may have landed: held, ready,
			// until the player turns it in under the same keys
			continue
		}
		if _, unsaved := t.unsaved[id]; unsaved {
			continue
		}
		out = append(out, endedQuest{def: def, state: q})
	}
	slices.SortFunc(out, func(a, b endedQuest) int { return strings.Compare(a.def.ID, b.def.ID) })
	return out
}

// withdraw is one ended quest's conditional write: in progress, its row
// deleted; ready, deleted with its letter, when it encloses anything (X9,
// X11, X12). letter reports whether one was written.
func (m *Module) withdraw(ctx context.Context, memberID uuid.UUID, c Completion, ended endedQuest) (withdrawn, letter bool, err error) {
	if ended.state.state == StateInProgress {
		withdrawn, err = m.store.WithdrawInProgress(ctx, c)
		return withdrawn, false, err
	}
	request, encloses, err := withdrawalLetter(memberID, c, ended.def)
	if err != nil {
		return false, false, err
	}
	var written *MailboxLetterRequest
	if encloses {
		written = &request
	}
	withdrawn, err = m.store.WithdrawReady(ctx, c, written)
	return withdrawn, withdrawn && encloses, err
}
