package quest

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
)

/*
	Owed rewards finished at a seat (FS-VHYYH §F R45, R47; ADR-0123 Decision
	5, amended for gold by ADR-0124; ADR-0125).

	A turn-in that stopped short of done leaves its quest paying out with some
	rewards owed: a call still of unknown outcome after the turn-in's three
	tries (ADR-0125), a service down, the token rejected, the pod gone
	mid-payout, or a paying out stored whose answer was lost. The retry after
	those tries is at the character's next seat, in any world, with that
	connection's credential, one try per seat (payOnce: the turn-in already
	made its tries), as the seat's last step: after the load and after the
	seat's quest list, so the seat is never delayed or refused by it. There is
	no worker and no other retry: a member who never comes back stays owed.

	Experience is granted again there. Gold is never credited again: it is
	mailed (payOwed's mailAtOnce), in a letter whose gold carries its credit
	key, so a credit that did land is replayed by the claim and not repeated.
	Gold owed at a seat is a turn-in's whose letter was not written, a pod
	that died mid-payout, or a row from before ADR-0124.

	The payment runs under the member's guard, which the seat's load already
	holds, as payOwed asks: never beside a quest command or another seat's
	payment of the same rewards. Holding it is bounded twice, so a command
	waits at most a moment (it answers busy meanwhile, as during any load) and
	a later seat's load is never starved of it:

	- seatPayoutTimeout ends the payment, whatever is still unanswered staying
	  owed for the following seat (a letter being written finishes under
	  mailTimeout);
	- a later seat of the member stops it at once (seats.begin), so that
	  seat's load gets the guard and pays what is left itself.

	A call cut short by either is a call of unknown outcome: the reward stays
	owed, and the next attempt is the same call under the same key, which the
	owning service answers as already applied if it landed (R44).
*/

// seatPayoutTimeout bounds the payment of what a seat finds owed, the read
// included. Shorter than loadTimeout, so a later seat's load, waiting for the
// guard, outlasts it even when nothing stops it early.
const seatPayoutTimeout = 3 * time.Second

// OwedQuest is one completion of a quest paying out and the rewards it still
// owes.
type OwedQuest struct {
	Completion Completion
	Rewards    []OwedReward
}

// rewardedStep is what a seat's payment gave one quest and what it mailed,
// to be told (R47).
type rewardedStep struct {
	questID string
	state   State
	given   Given
	mailed  Mailed
}

/**
* finishOwed pays, at seat gen, what the character of t is still owed of each
* quest paying out (R45), through payOwed, as the member whose credential
* member carries, mailing its gold. When anything landed or was mailed, or a
* quest is done, the member is sent the quest list and then, per quest, what
* was given, what was mailed and its state (R47).
* The caller holds the member's guard. Nothing is read unless the tracker
* holds a quest paying out: a seat that owes nothing costs no query.
**/
func (m *Module) finishOwed(member context.Context, memberID uuid.UUID, gen uint64, t *tracker) {
	if !t.anyPayingOut() || !m.payers.complete() {
		return
	}
	ctx, stop := context.WithTimeout(member, seatPayoutTimeout)
	defer stop()
	if !m.seats.paying(memberID, gen, stop) {
		// a later seat came: it pays
		return
	}

	owed, err := m.store.OwedRewards(ctx, t.characterID)
	if err != nil {
		slog.WarnContext(ctx, "Quest rewards owed not read, tried at the next seat",
			"member_id", memberID, "character_id", t.characterID, "error", err)
		return
	}

	var steps []rewardedStep
	for _, quest := range owed {
		if ctx.Err() != nil {
			// stopped by a later seat, or out of time: the rest stays owed
			break
		}
		paid := m.payOwed(ctx, memberID, t, quest.Completion, quest.Rewards, mailAtOnce, payOnce)
		if paid.state == StateDone || paid.given.any() || paid.mailed.Gold > 0 {
			steps = append(steps, rewardedStep{questID: quest.Completion.QuestID, state: paid.state, given: paid.given, mailed: paid.mailed})
		}
	}
	if len(steps) == 0 {
		return
	}
	if _, inPlay := m.game.CharacterLevel(memberID, t.characterID); !inPlay {
		// seated as another character since: that seat's list is theirs
		return
	}
	m.sendList(memberID, t)
	for _, step := range steps {
		m.sendRewarded(memberID, step.questID, step.state, step.given, step.mailed, false)
	}
}

// any reports whether anything landed.
func (g Given) any() bool {
	return g.Gold > 0 || g.Experience > 0 || len(g.Items) > 0
}
