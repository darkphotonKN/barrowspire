package mailbox

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Delete letters (FS-1GZGD §Change: Delete letters, L6-L12) against fakes. The
// row lock and the mailbox predicate run against a real database in
// delete_db_test.go.

func (f *fakeRepo) MarkDeleted(_ context.Context, _ sqlx.ExtContext, letterID, member uuid.UUID, at time.Time) error {
	st := f.states[stateKey{letterID, member}]
	if st == nil || st.deletedAt != nil {
		return errors.New("mark deleted of a row absent or already deleted")
	}
	st.deletedAt = &at
	return nil
}

func (f *fakeRepo) deletedAt(letterID, member uuid.UUID) *time.Time {
	st := f.states[stateKey{letterID, member}]
	if st == nil {
		return nil
	}
	return st.deletedAt
}

// expiredWith is a letter to member that expired at the service's now: expiry
// is judged at the delete's own now, and a letter expiring at it is expired.
func expiredWith(member uuid.UUID, enclosures ...Enclosure) *Letter {
	l := letterWith(member, enclosures...)
	l.ExpiresAt = now
	return l
}

func withState(l *Letter, member uuid.UUID, claim ClaimState) *fakeRepo {
	return &fakeRepo{found: l, inMailbox: true, states: map[stateKey]*fakeState{{l.ID, member}: {claim: claim}}}
}

// L6, L10: a letter with nothing left to take is deleted: its state row is
// created if absent (R6) and marked deleted at the delete's now.
func TestDeleteLetter_NothingLeftToTake_MarksTheRowDeleted(t *testing.T) {
	member := uuid.New()
	cases := []struct {
		name string
		repo func() (*fakeRepo, *Letter)
	}{
		{"no enclosures, no state row", func() (*fakeRepo, *Letter) {
			l := letterWith(member)
			return &fakeRepo{found: l}, l
		}},
		{"enclosures claimed", func() (*fakeRepo, *Letter) {
			l := letterWith(member, goldOf(5))
			return withState(l, member, ClaimClaimed), l
		}},
		{"expired, unclaimed, no state row", func() (*fakeRepo, *Letter) {
			l := expiredWith(member, itemsOf(1, potion))
			return &fakeRepo{found: l, inMailbox: true}, l
		}},
		{"expired, claiming", func() (*fakeRepo, *Letter) {
			l := expiredWith(member, goldOf(5))
			return withState(l, member, ClaimClaiming), l
		}},
		{"expired, claimed", func() (*fakeRepo, *Letter) {
			l := expiredWith(member, goldOf(5))
			return withState(l, member, ClaimClaimed), l
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, letter := tc.repo()
			itemsSvc, wallet := &fakeItems{}, &fakeWallet{}

			err := newClaimService(repo, itemsSvc, wallet).DeleteLetter(context.Background(), letter.ID, member)

			require.NoError(t, err)
			deleted := repo.deletedAt(letter.ID, member)
			require.NotNil(t, deleted, "the member's state row is marked deleted")
			assert.True(t, deleted.Equal(now), "at the delete's now")
			assert.Empty(t, itemsSvc.grants())
			assert.Empty(t, wallet.creditCalls())
		})
	}
}

// L7, L8, L9, L12: every refusal changes nothing, and a not-found is decided
// before any row is created or locked.
func TestDeleteLetter_Refusals_ChangeNothing(t *testing.T) {
	member := uuid.New()
	cases := []struct {
		name    string
		repo    func() (*fakeRepo, *Letter)
		wantErr error
		want    errcode.Code
		noRow   bool
	}{
		{
			name: "not addressed to the member, unknown or already deleted before the first read",
			repo: func() (*fakeRepo, *Letter) {
				return &fakeRepo{findErr: ErrLetterNotFound}, &Letter{ID: uuid.New()}
			},
			wantErr: ErrLetterNotFound,
			noRow:   true,
		},
		{
			name: "an expired broadcast the member has no row for",
			repo: func() (*fakeRepo, *Letter) {
				l := expiredWith(member)
				l.MemberID = nil
				return &fakeRepo{found: l, inMailbox: false}, l
			},
			wantErr: ErrLetterNotFound,
			noRow:   true,
		},
		{
			name: "deleted between the first read and the lock",
			repo: func() (*fakeRepo, *Letter) {
				l := letterWith(member)
				at := now.Add(-time.Minute)
				return &fakeRepo{found: l, states: map[stateKey]*fakeState{{l.ID, member}: {claim: ClaimUnclaimed, deletedAt: &at}}}, l
			},
			wantErr: ErrLetterNotFound,
		},
		{
			name: "enclosures unclaimed, no state row",
			repo: func() (*fakeRepo, *Letter) {
				l := letterWith(member, itemsOf(1, potion))
				return &fakeRepo{found: l}, l
			},
			want: errcode.LetterHasEnclosures,
		},
		{
			name: "enclosures unclaimed, read",
			repo: func() (*fakeRepo, *Letter) {
				l := letterWith(member, goldOf(5))
				return withState(l, member, ClaimUnclaimed), l
			},
			want: errcode.LetterHasEnclosures,
		},
		{
			name: "a claim half done on a letter not expired",
			repo: func() (*fakeRepo, *Letter) {
				l := letterWith(member, goldOf(5))
				return withState(l, member, ClaimClaiming), l
			},
			want: errcode.LetterClaimInProgress,
		},
		{
			name: "a claim holds the row lock",
			repo: func() (*fakeRepo, *Letter) {
				l := letterWith(member)
				return &fakeRepo{found: l, locked: true}, l
			},
			want: errcode.LetterClaimInProgress,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo, letter := tc.repo()
			before := map[stateKey]fakeState{}
			for k, st := range repo.states {
				before[k] = *st
			}

			err := newClaimService(repo, &fakeItems{}, &fakeWallet{}).DeleteLetter(context.Background(), letter.ID, member)

			if tc.wantErr != nil {
				assert.ErrorIs(t, err, tc.wantErr)
			} else {
				assertRefused(t, err, tc.want)
			}
			if tc.noRow {
				assert.Empty(t, repo.states, "no state row is created")
			}
			for k, st := range before {
				assert.Equal(t, st, *repo.states[k], "the state row is unchanged")
			}
			if _, had := before[stateKey{letter.ID, member}]; !had && repo.states[stateKey{letter.ID, member}] != nil {
				assert.Nil(t, repo.deletedAt(letter.ID, member), "an ensured row stays undeleted")
			}
		})
	}
}

// L11: a claim that read the letter before a delete committed finds the mark
// under its row lock and answers not found, calling neither items nor wallet.
func TestClaimLetter_DeletedUnderTheLock_NotFoundAndCallsNothing(t *testing.T) {
	member := uuid.New()
	letter := letterWith(member, itemsOf(1, potion), goldOf(5))
	at := now.Add(-time.Second)
	repo := &fakeRepo{found: letter, states: map[stateKey]*fakeState{{letter.ID, member}: {claim: ClaimUnclaimed, deletedAt: &at}}}
	itemsSvc, wallet := &fakeItems{}, &fakeWallet{}

	_, err := newClaimService(repo, itemsSvc, wallet).ClaimLetter(context.Background(), letter.ID, member)

	assert.ErrorIs(t, err, ErrLetterNotFound)
	assert.Empty(t, itemsSvc.grants())
	assert.Empty(t, wallet.creditCalls())
	assert.Equal(t, ClaimUnclaimed, repo.state(letter.ID, member), "the row is not moved")
}
