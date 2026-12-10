package quest

import "fmt"

// Why a quest command was refused, beside its words (FS-VHYYH §C R25). The
// client switches on these.
const (
	ReasonUnknownQuest = "unknown_quest"
	ReasonNotAvailable = "not_available"
	ReasonNotHere      = "not_here"
	ReasonLogFull      = "log_full"
	ReasonNotHeld      = "not_held"
	ReasonTryAgain     = "try_again"
	ReasonBusy         = "busy"
	ReasonNotReady     = "not_ready"
	ReasonBagFull      = "bag_full"
)

// The words a refusal is answered in. Drafts, as the quest texts are.
const (
	wordsUnknownQuest = "There is no such quest."
	wordsNotAvailable = "That quest is not open to you."
	wordsNotHere      = "Speak to them face to face."
	wordsLogFull      = "Your quest log is full."
	wordsNotHeld      = "You do not hold that quest."
	wordsPayingOut    = "Its rewards are already on their way."
	wordsDone         = "That quest is done."
	wordsNotReady     = "That quest is not finished yet."
	wordsBagFull      = "Your bag is too full to take the reward."
	// never says nothing happened: a write of unknown outcome may have landed
	wordsTryAgain = "Quests could not be reached. Try again."
	wordsBusy     = "One thing at a time."
)

// Refusal is a quest command refused: the words and reason the player is
// answered in, and what went wrong, for the log.
type Refusal struct {
	Words, Reason string
	Err           error
}

func (r *Refusal) Error() string {
	if r.Err == nil {
		return r.Reason
	}
	return r.Reason + ": " + r.Err.Error()
}

func (r *Refusal) Unwrap() error { return r.Err }

// QuestRefusal is the words and reason, read through an interface the game
// owns, so it learns them without importing this package.
func (r *Refusal) QuestRefusal() (words, reason string) { return r.Words, r.Reason }

func refuse(words, reason string, format string, args ...any) *Refusal {
	return &Refusal{Words: words, Reason: reason, Err: fmt.Errorf(format, args...)}
}
