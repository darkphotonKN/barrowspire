package quest

import (
	"fmt"
	"time"
	"unicode/utf8"

	eventspb "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	"github.com/google/uuid"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

/*
	The mailbox letter owed quest gold is sent in (FS-VHYYH §F R45, ADR-0124).

	Gold a turn-in could not credit is never credited again by the quest
	module: it is sent to the member's mailbox as a mail.letter.requested,
	written to game-service's outbox with the gold row's move to mailed. The
	mailbox letter names the quest it makes up for, and its gold carries the
	gold's own credit key, so the mailbox's claim credits it under that key: a
	credit that did land after all answers already applied, and the gold is
	never paid twice.
*/

// MailboxLetterRequest is the mail.letter.requested for one completion's owed
// gold, ready for the outbox: ID is both the outbox row's id and the event's,
// so a request written or relayed again is deduplicated by the mailbox's
// inbox. (A bare "letter" in game-service is a pod-inbox letter: CONTEXT.)
type MailboxLetterRequest struct {
	ID      uuid.UUID
	Payload []byte
}

// owedGoldLetterNamespace is the fixed UUIDv5 namespace an owed-gold letter
// request's id is derived under, from the gold's credit key. Never change it:
// a letter requested again across a deploy would get a new id and be stored
// twice.
var owedGoldLetterNamespace = uuid.MustParse("5e1d8c3a-0f4b-4a8e-9b7c-2d6f1a9e3c47")

const (
	// owedGoldLetterSource is the letter's sent-by source (FS-1GZGD R55).
	owedGoldLetterSource = "game.quest"
	// maxLetterTitleRunes and maxLetterBodyRunes are the mailbox's longest
	// title and body (FS-1GZGD R3): a longer one refuses the letter.
	maxLetterTitleRunes = 60
	maxLetterBodyRunes  = 2000
	// unnamedQuest stands for a quest whose definition is gone (R9).
	unnamedQuest = "a quest"
)

// owedGoldLetterExpiry is the latest expiry a letter request can carry (the end
// of protobuf's Timestamp range; the mailbox sets no cap): owed gold must
// never quietly expire with its letter.
var owedGoldLetterExpiry = time.Date(9999, 12, 31, 23, 59, 59, 0, time.UTC)

/**
* owedGoldLetter is the mailbox letter request for amount owed gold of
* completion c, to the member, naming questName (unnamedQuest when empty):
* titled "Owed for <quest>", cut to the mailbox's lengths, with the gold
* enclosed under the gold's credit key.
**/
func owedGoldLetter(memberID uuid.UUID, c Completion, questName string, amount int64) (MailboxLetterRequest, error) {
	if questName == "" {
		questName = unnamedQuest
	}
	key := rewardKeyOf(c).of(RewardGold)
	id := uuid.NewSHA1(owedGoldLetterNamespace, []byte(key))
	request := &eventspb.LetterRequested{
		EventId:   id.String(),
		Recipient: &eventspb.LetterRequested_MemberId{MemberId: memberID.String()},
		Title:     clipRunes("Owed for "+questName, maxLetterTitleRunes),
		Body:      clipRunes(fmt.Sprintf("The reward for %s could not be paid when you turned it in. It is enclosed here.", questName), maxLetterBodyRunes),
		Enclosures: []*eventspb.LetterRequestedEnclosure{{
			Kind:      &eventspb.LetterRequestedEnclosure_Gold{Gold: amount},
			CreditKey: proto.String(key),
		}},
		ExpiresAt: timestamppb.New(owedGoldLetterExpiry),
		Source:    owedGoldLetterSource,
	}
	payload, err := proto.Marshal(request)
	if err != nil {
		return MailboxLetterRequest{}, fmt.Errorf("marshal the gold letter of %s: %w", key, err)
	}
	return MailboxLetterRequest{ID: id, Payload: payload}, nil
}

// clipRunes is s cut to at most n runes, ending in an ellipsis when cut.
func clipRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n-1]) + "…"
}
