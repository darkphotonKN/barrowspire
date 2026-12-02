package member

import (
	"context"
	"fmt"
	"regexp"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
)

// tutorialCardIDShape is the one rule auth-service holds about a tutorial card
// id: 1 to 64 lowercase letters, digits and underscores, starting with a
// letter (FS-PG5A4 §D R25). The id is never checked against a list: which
// cards exist is the client's catalogue (ADR-0111 2).
var tutorialCardIDShape = regexp.MustCompile(`^[a-z][a-z0-9_]{0,63}$`)

// SeenTutorialCards answers the tutorial card ids the member has seen, in any
// order. A member with none, or no such member, answers none: the read holds
// no rule (FS-PG5A4 §D R28).
func (s *service) SeenTutorialCards(ctx context.Context, memberID uuid.UUID) ([]string, error) {
	return s.Repo.SeenTutorialCards(ctx, memberID)
}

// MarkTutorialCardSeen marks the card seen for the member. Marking a card
// already seen succeeds and keeps its first seen_at (FS-PG5A4 §D R26): the
// repository's insert is idempotent. A card id outside the shape answers
// ErrInvalidInput before any storage; a member that does not exist answers
// ErrNotFound from the repository.
func (s *service) MarkTutorialCardSeen(ctx context.Context, memberID uuid.UUID, cardID string) error {
	if !tutorialCardIDShape.MatchString(cardID) {
		return fmt.Errorf("tutorial card id %q is not 1-64 lowercase letters, digits or underscores starting with a letter: %w",
			cardID, commonconstants.ErrInvalidInput)
	}
	return s.Repo.MarkTutorialCardSeen(ctx, memberID, cardID)
}
