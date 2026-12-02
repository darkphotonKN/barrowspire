package character

import (
	"context"
	"errors"
	"maps"
	"testing"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/google/uuid"
)

func TestResetPassiveRanks_MissingID_InvalidInputNothingCalled(t *testing.T) {
	member, character, reset := uuid.New(), uuid.New(), uuid.New()
	tests := []struct {
		name string
		in   PassiveReset
	}{
		{"no member", PassiveReset{CharacterID: character, ResetID: reset}},
		{"no character", PassiveReset{MemberID: member, ResetID: reset}},
		{"no reset id", PassiveReset{MemberID: member, CharacterID: character}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &fakeRepo{}

			_, err := NewService(repo, nil).ResetPassiveRanks(context.Background(), tt.in)

			if !errors.Is(err, commonconstants.ErrInvalidInput) || len(repo.resets) != 0 {
				t.Fatalf("err = %v resets %v, want ErrInvalidInput and no call", err, repo.resets)
			}
		})
	}
}

func TestResetPassiveRanks_AnswersWhatTheRepositoryDecided(t *testing.T) {
	held := passivetree.Ranks{"warrior.r1": 1}
	repo := &fakeRepo{reset: &PassiveResetResult{Applied: false, Ranks: held}}
	in := PassiveReset{MemberID: uuid.New(), CharacterID: uuid.New(), ResetID: uuid.New()}

	got, err := NewService(repo, nil).ResetPassiveRanks(context.Background(), in)

	if err != nil || got.Applied || !maps.Equal(got.Ranks, held) {
		t.Fatalf("got %+v, %v; want the repository's answer", got, err)
	}
	if len(repo.resets) != 1 || repo.resets[0] != in {
		t.Fatalf("resets %v, want one of %+v", repo.resets, in)
	}
}

func TestResetPassiveRanks_RepositoryError_Wrapped(t *testing.T) {
	for _, sentinel := range []error{commonconstants.ErrNotFound, commonconstants.ErrTransient} {
		repo := &fakeRepo{resetErr: sentinel}

		_, err := NewService(repo, nil).ResetPassiveRanks(context.Background(), PassiveReset{MemberID: uuid.New(), CharacterID: uuid.New(), ResetID: uuid.New()})

		if !errors.Is(err, sentinel) {
			t.Fatalf("err = %v, want %v", err, sentinel)
		}
	}
}
