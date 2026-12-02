package member_test

import (
	"context"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/auth-service/internal/member"
	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/auth"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-PG5A4 §D R25-R28, ADR-0111: a member's seen tutorial cards, through the
// handler and the member service down to a fake store.

// tutorialStore is the repository's card set in memory: a mark adds to it,
// a list reads it back.
type tutorialStore struct {
	member.Repository
	seen  map[uuid.UUID][]string
	marks int
}

func newTutorialStore() *tutorialStore {
	return &tutorialStore{seen: map[uuid.UUID][]string{}}
}

func (s *tutorialStore) SeenTutorialCards(ctx context.Context, memberID uuid.UUID) ([]string, error) {
	return s.seen[memberID], nil
}

func (s *tutorialStore) MarkTutorialCardSeen(ctx context.Context, memberID uuid.UUID, cardID string) error {
	s.marks++
	for _, id := range s.seen[memberID] {
		if id == cardID {
			return nil
		}
	}
	s.seen[memberID] = append(s.seen[memberID], cardID)
	return nil
}

func tutorialHandler(store member.Repository) *member.Handler {
	return member.NewHandler(serviceWith(store))
}

func TestTutorialCards_MarkTwiceThenList_AnswersTheCardOnce(t *testing.T) {
	store := newTutorialStore()
	h := tutorialHandler(store)
	memberID := uuid.NewString()
	ctx := context.Background()

	for range 2 {
		_, err := h.MarkTutorialCardSeen(ctx, &pb.MarkTutorialCardSeenRequest{MemberId: memberID, CardId: "welcome"})
		require.NoError(t, err)
	}

	got, err := h.ListSeenTutorialCards(ctx, &pb.ListSeenTutorialCardsRequest{MemberId: memberID})
	require.NoError(t, err)
	assert.Equal(t, []string{"welcome"}, got.CardIds)
}

func TestTutorialCards_NoneSeen_AnswersAnEmptyList(t *testing.T) {
	h := tutorialHandler(newTutorialStore())

	got, err := h.ListSeenTutorialCards(context.Background(), &pb.ListSeenTutorialCardsRequest{MemberId: uuid.NewString()})

	require.NoError(t, err)
	assert.Empty(t, got.CardIds)
}

// R25: the shape is the only check. Any id in it is marked, known to a
// catalogue or not (ADR-0111 2); one outside it never reaches storage.
func TestTutorialCards_Mark_CardIDShape(t *testing.T) {
	tests := []struct {
		name    string
		cardID  string
		refused bool
	}{
		{"a v1 card", "left_alt", false},
		{"a card no catalogue has", "z9_not_in_any_list", false},
		{"one letter", "w", false},
		{"64 characters", "a" + strings.Repeat("b", 63), false},
		{"65 characters", "a" + strings.Repeat("b", 64), true},
		{"empty", "", true},
		{"capitals and punctuation", "Welcome!", true},
		{"starts with a digit", "1welcome", true},
		{"starts with an underscore", "_welcome", true},
		{"a hyphen", "left-alt", true},
		{"a space", "left alt", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			store := newTutorialStore()
			h := tutorialHandler(store)

			_, err := h.MarkTutorialCardSeen(context.Background(),
				&pb.MarkTutorialCardSeenRequest{MemberId: uuid.NewString(), CardId: tt.cardID})

			if tt.refused {
				assert.ErrorIs(t, err, commonconstants.ErrInvalidInput)
				assert.Zero(t, store.marks, "a refused card id must not reach storage")
			} else {
				assert.NoError(t, err)
				assert.Equal(t, 1, store.marks)
			}
		})
	}
}

func TestTutorialCards_MemberIDNotAUUID_IsRefusedOnBothRPCs(t *testing.T) {
	store := newTutorialStore()
	h := tutorialHandler(store)
	ctx := context.Background()

	_, listErr := h.ListSeenTutorialCards(ctx, &pb.ListSeenTutorialCardsRequest{MemberId: "not-a-uuid"})
	_, markErr := h.MarkTutorialCardSeen(ctx, &pb.MarkTutorialCardSeenRequest{MemberId: "not-a-uuid", CardId: "welcome"})

	assert.ErrorIs(t, listErr, commonconstants.ErrUUIDCouldNotBeParsed)
	assert.ErrorIs(t, markErr, commonconstants.ErrUUIDCouldNotBeParsed)
	assert.Zero(t, store.marks)
}
