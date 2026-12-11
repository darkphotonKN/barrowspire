package mailbox

import (
	"context"
	"database/sql"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Delete letters (FS-1GZGD §Change: Delete letters, L6-L12) against a real
// postgres: the deleted mark, the mailbox predicate and the NOWAIT row lock
// shared with the claim are SQL.

func deletedAtOf(t *testing.T, db *sqlx.DB, letterID, member uuid.UUID) sql.NullTime {
	t.Helper()
	var rows []sql.NullTime
	require.NoError(t, db.Select(&rows,
		`SELECT deleted_at FROM letter_states WHERE letter_id = $1 AND member_id = $2`, letterID, member))
	require.Len(t, rows, 1, "one state row per (letter, member)")
	return rows[0]
}

func setClaimState(t *testing.T, db *sqlx.DB, letterID, member uuid.UUID, state ClaimState) {
	t.Helper()
	require.NoError(t, NewRepository(db).EnsureState(context.Background(), letterID, member))
	_, err := db.Exec(`UPDATE letter_states SET claim_state = $3 WHERE letter_id = $1 AND member_id = $2`,
		letterID, member, string(state))
	require.NoError(t, err)
}

func listedIDs(t *testing.T, svc *service, member uuid.UUID) []uuid.UUID {
	t.Helper()
	letters, err := svc.ListLetters(context.Background(), member)
	require.NoError(t, err)
	ids := make([]uuid.UUID, 0, len(letters))
	for _, l := range letters {
		ids = append(ids, l.ID)
	}
	return ids
}

// L6, L10, L11: each deletable letter is deleted, read or unread, with or
// without a state row, expired or not; it is then gone for its member
// everywhere, and its letters row and state row stay.
func TestDeleteLetterDB_DeletableLetters_GoneForTheMemberEverywhere(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	ctx := context.Background()
	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})
	repo := NewRepository(db)

	cases := []struct {
		name  string
		setup func() Letter
	}{
		{"no enclosures, unread, no state row", func() Letter {
			l := letterTo(&member, sentAt)
			store(t, db, l)
			return l
		}},
		{"no enclosures, read", func() Letter {
			l := letterTo(&member, sentAt)
			store(t, db, l)
			require.NoError(t, svc.MarkLetterRead(ctx, l.ID, member))
			return l
		}},
		{"a broadcast without enclosures, no state row", func() Letter {
			l := letterTo(nil, sentAt)
			store(t, db, l)
			return l
		}},
		{"enclosures claimed", func() Letter {
			l := letterTo(&member, sentAt, goldOf(5))
			store(t, db, l)
			setClaimState(t, db, l.ID, member, ClaimClaimed)
			return l
		}},
		{"expired, unclaimed, unread, no state row", func() Letter {
			l := expiredLetter(&member, itemsOf(1, potion))
			store(t, db, l)
			return l
		}},
		{"expired, claiming", func() Letter {
			l := expiredLetter(&member, goldOf(5))
			store(t, db, l)
			setClaimState(t, db, l.ID, member, ClaimClaiming)
			return l
		}},
		{"expired, claimed", func() Letter {
			l := expiredLetter(&member, goldOf(5))
			store(t, db, l)
			setClaimState(t, db, l.ID, member, ClaimClaimed)
			return l
		}},
		{"an expired broadcast the member read before it expired", func() Letter {
			l := expiredLetter(nil, goldOf(5))
			store(t, db, l)
			require.NoError(t, repo.MarkRead(ctx, l.ID, member, l.ExpiresAt.Add(-time.Hour)))
			return l
		}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			letter := tc.setup()
			require.Contains(t, listedIDs(t, svc, member), letter.ID, "in the mailbox before")
			lettersBefore := countRows(t, db, "letters")

			require.NoError(t, svc.DeleteLetter(ctx, letter.ID, member))

			deleted := deletedAtOf(t, db, letter.ID, member)
			require.True(t, deleted.Valid, "the state row is marked deleted")
			assert.True(t, deleted.Time.Equal(sentAt.Add(time.Hour)), "at the delete's now")
			assert.Equal(t, lettersBefore, countRows(t, db, "letters"), "the letters row stays")

			assert.NotContains(t, listedIDs(t, svc, member), letter.ID, "gone from the mailbox")
			in, err := repo.InMailbox(ctx, letter.ID, member, sentAt.Add(time.Hour))
			require.NoError(t, err)
			assert.False(t, in)
			_, err = repo.FindAddressed(ctx, letter.ID, member)
			assert.ErrorIs(t, err, ErrLetterNotFound)

			assert.ErrorIs(t, svc.MarkLetterRead(ctx, letter.ID, member), ErrLetterNotFound)
			_, err = svc.ClaimLetter(ctx, letter.ID, member)
			assert.ErrorIs(t, err, ErrLetterNotFound)
			assert.ErrorIs(t, svc.DeleteLetter(ctx, letter.ID, member), ErrLetterNotFound, "a second delete is 404")
		})
	}

	summary, err := svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, Summary{}, summary, "every deleted letter left every count and newestLetterAt")
}

// L4, L11: an unread letter with enclosures counts until it is taken and
// deleted; the delete takes it out of every count and newestLetterAt.
func TestDeleteLetterDB_TheSummaryLeavesADeletedLetterOut(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	ctx := context.Background()
	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})

	older := letterTo(&member, sentAt.Add(-time.Minute))
	newest := letterTo(&member, sentAt)
	store(t, db, older, newest)

	summary, err := svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, 2, summary.Unread)
	require.NotNil(t, summary.NewestLetterAt)
	assert.True(t, summary.NewestLetterAt.Equal(sentAt))

	require.NoError(t, svc.DeleteLetter(ctx, newest.ID, member))

	summary, err = svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, 1, summary.Unread)
	assert.Equal(t, 1, summary.Waiting)
	require.NotNil(t, summary.NewestLetterAt)
	assert.True(t, summary.NewestLetterAt.Equal(sentAt.Add(-time.Minute)), "the deleted letter no longer sets it")
}

// L7, L8, L9: each refusal leaves the letter where it was, undeleted.
func TestDeleteLetterDB_Refusals_TheLetterStays(t *testing.T) {
	db := mailboxDB(t)
	member, other := uuid.New(), uuid.New()
	ctx := context.Background()
	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})

	unreadUntaken := letterTo(&member, sentAt, itemsOf(1, potion))
	readUntaken := letterTo(&member, sentAt, goldOf(5))
	claiming := letterTo(&member, sentAt, goldOf(5))
	untakenBroadcast := letterTo(nil, sentAt, goldOf(5))
	store(t, db, unreadUntaken, readUntaken, claiming, untakenBroadcast)
	require.NoError(t, svc.MarkLetterRead(ctx, readUntaken.ID, member))
	setClaimState(t, db, claiming.ID, member, ClaimClaiming)

	for _, tc := range []struct {
		name   string
		letter Letter
		want   errcode.Code
		claim  string
	}{
		{"untaken enclosures, no state row", unreadUntaken, errcode.LetterHasEnclosures, "unclaimed"},
		{"untaken enclosures, read", readUntaken, errcode.LetterHasEnclosures, "unclaimed"},
		{"a claim half done, not expired", claiming, errcode.LetterClaimInProgress, "claiming"},
		{"a broadcast with untaken enclosures, no state row", untakenBroadcast, errcode.LetterHasEnclosures, "unclaimed"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			assertRefused(t, svc.DeleteLetter(ctx, tc.letter.ID, member), tc.want)

			assert.False(t, deletedAtOf(t, db, tc.letter.ID, member).Valid, "not deleted")
			assert.Equal(t, tc.claim, claimStateOf(t, db, tc.letter.ID, member), "the claim state is unchanged")
			assert.Contains(t, listedIDs(t, svc, member), tc.letter.ID, "still in the mailbox")
		})
	}
	for _, id := range []uuid.UUID{unreadUntaken.ID, untakenBroadcast.ID} {
		for _, row := range stateRows(t, db, id, member) {
			assert.False(t, row.ReadAt.Valid, "the refused delete reads nothing")
		}
	}

	summary, err := svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, 4, summary.Unclaimed, "every refused letter still counts")

	// L2: whatever row the refusal left behind, it is no read and no claim, so
	// once the broadcast expires it is gone from this member's mailbox, as for
	// a member who never pressed Delete.
	t.Run("the refused broadcast, once expired, does not show", func(t *testing.T) {
		later := claimDBService(t, db, &fakeItems{}, &fakeWallet{})
		after := untakenBroadcast.ExpiresAt.Add(time.Minute)
		later.now = func() time.Time { return after }

		assert.NotContains(t, listedIDs(t, later, member), untakenBroadcast.ID)
		in, err := NewRepository(db).InMailbox(ctx, untakenBroadcast.ID, member, after)
		require.NoError(t, err)
		assert.False(t, in)
		assertRefused(t, later.MarkLetterRead(ctx, untakenBroadcast.ID, member), errcode.LetterExpired)
		assert.ErrorIs(t, later.DeleteLetter(ctx, untakenBroadcast.ID, member), ErrLetterNotFound)
	})

	t.Run("not found", func(t *testing.T) {
		othersLetter := letterTo(&other, sentAt)
		unseenBroadcast := expiredLetter(nil)
		deleted := letterTo(&member, sentAt)
		store(t, db, othersLetter, unseenBroadcast, deleted)
		require.NoError(t, svc.DeleteLetter(ctx, deleted.ID, member))

		for name, id := range map[string]uuid.UUID{
			"unknown id":                   uuid.New(),
			"another member's letter":      othersLetter.ID,
			"an expired broadcast, no row": unseenBroadcast.ID,
			"already deleted":              deleted.ID,
		} {
			assert.ErrorIs(t, svc.DeleteLetter(ctx, id, member), ErrLetterNotFound, name)
		}
		assert.Empty(t, stateRows(t, db, othersLetter.ID, member), "no row is created for a letter not in the mailbox")
		assert.Empty(t, stateRows(t, db, unseenBroadcast.ID, member), "no row is created for a letter not in the mailbox")
		assert.Empty(t, stateRows(t, db, othersLetter.ID, other), "the other member's state is untouched")
	})
}

// L10: a broadcast deleted by one member is unchanged for every other member.
func TestDeleteLetterDB_ABroadcastDeletedByOneMember_UnchangedForOthers(t *testing.T) {
	db := mailboxDB(t)
	deleter, reader, newcomer := uuid.New(), uuid.New(), uuid.New()
	ctx := context.Background()
	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})

	broadcast := letterTo(nil, sentAt)
	store(t, db, broadcast)
	require.NoError(t, svc.MarkLetterRead(ctx, broadcast.ID, reader))

	require.NoError(t, svc.DeleteLetter(ctx, broadcast.ID, deleter))

	assert.Empty(t, listedIDs(t, svc, deleter))
	assert.Equal(t, []uuid.UUID{broadcast.ID}, listedIDs(t, svc, reader))
	assert.Equal(t, []uuid.UUID{broadcast.ID}, listedIDs(t, svc, newcomer))
	assert.False(t, deletedAtOf(t, db, broadcast.ID, reader).Valid)
	assert.Empty(t, stateRows(t, db, broadcast.ID, newcomer), "no row appears for anyone else")

	summary, err := svc.MailboxSummary(ctx, newcomer)
	require.NoError(t, err)
	assert.Equal(t, 1, summary.Unread)
	summary, err = svc.MailboxSummary(ctx, deleter)
	require.NoError(t, err)
	assert.Equal(t, Summary{}, summary)
}

// L3: a deleted letter frees its place in the newest 50.
func TestDeleteLetterDB_ADeletedLetterFreesItsPlaceInTheFifty(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	ctx := context.Background()
	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})

	var letters []Letter
	for i := 0; i <= mailboxSize; i++ {
		letters = append(letters, letterTo(&member, sentAt.Add(-time.Duration(i)*time.Minute)))
	}
	store(t, db, letters...)
	oldest := letters[mailboxSize]
	require.NotContains(t, listedIDs(t, svc, member), oldest.ID, "51 letters: the oldest is off the bottom")

	require.NoError(t, svc.DeleteLetter(ctx, letters[0].ID, member))

	listed := listedIDs(t, svc, member)
	assert.Len(t, listed, mailboxSize)
	assert.Contains(t, listed, oldest.ID, "the deleted letter's place goes to the next older")
}

// L8, L12 (concurrent): while a claim holds the row lock inside its items
// call, a delete is refused LETTER_CLAIM_IN_PROGRESS at once, without waiting,
// and changes nothing; once the claim is done the letter can be deleted.
func TestDeleteLetterDB_AClaimHoldsTheLock_InProgressWithoutWaiting(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	letter := letterTo(&member, sentAt, itemsOf(1, potion), goldOf(500))
	store(t, db, letter)

	itemsSvc := &fakeItems{entered: make(chan struct{}, 1), release: make(chan struct{})}
	wallet := &fakeWallet{}
	svc := claimDBService(t, db, itemsSvc, wallet)
	ctx := context.Background()

	claimed := make(chan claimResult, 1)
	go func() {
		c, err := svc.ClaimLetter(ctx, letter.ID, member)
		claimed <- claimResult{c, err}
	}()
	<-itemsSvc.entered // the claim holds the row lock and is in step 1

	deleted := make(chan error, 1)
	go func() { deleted <- svc.DeleteLetter(ctx, letter.ID, member) }()
	select {
	case err := <-deleted:
		assertRefused(t, err, errcode.LetterClaimInProgress)
	case <-time.After(5 * time.Second):
		close(itemsSvc.release)
		t.Fatal("the delete waited for the claim's lock instead of being refused at once")
	}

	close(itemsSvc.release)
	r := <-claimed
	require.NoError(t, r.err, "the refused delete did not disturb the claim")
	assert.Equal(t, int64(500), wallet.total())
	assert.False(t, deletedAtOf(t, db, letter.ID, member).Valid, "the refused delete changed nothing")

	require.NoError(t, svc.DeleteLetter(ctx, letter.ID, member), "claimed: now deletable")
	assert.True(t, deletedAtOf(t, db, letter.ID, member).Valid)
}

// raceRepo runs beforeEnsure once, when the claim reaches EnsureState: after
// its first read and expiry check, before its row lock.
type raceRepo struct {
	Repository
	once         sync.Once
	beforeEnsure func()
}

func (r *raceRepo) EnsureState(ctx context.Context, letterID, member uuid.UUID) error {
	r.once.Do(r.beforeEnsure)
	return r.Repository.EnsureState(ctx, letterID, member)
}

// L11, Edge States "Delete and Take race": at the expiry instant a claim reads
// the letter not yet expired, a delete judging it expired commits before the
// claim's row lock, and the claim then finds the mark under the lock: it
// answers not found and calls neither items nor wallet.
func TestClaimLetterDB_ADeleteCommitsAfterTheFirstRead_NotFoundUnderTheLock(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	letter := letterTo(&member, sentAt, itemsOf(1, potion), goldOf(500))
	letter.ExpiresAt = sentAt.Add(time.Hour)
	store(t, db, letter)
	ctx := context.Background()

	deleter := claimDBService(t, db, &fakeItems{}, &fakeWallet{}) // its now is the expiry instant
	var deleteErr error
	repo := &raceRepo{Repository: NewRepository(db), beforeEnsure: func() {
		deleteErr = deleter.DeleteLetter(ctx, letter.ID, member)
	}}

	itemsSvc, wallet := &fakeItems{}, &fakeWallet{}
	claimer := claimDBService(t, db, itemsSvc, wallet)
	claimer.repo = repo
	claimer.now = func() time.Time { return letter.ExpiresAt.Add(-time.Second) }

	_, err := claimer.ClaimLetter(ctx, letter.ID, member)

	require.NoError(t, deleteErr, "the delete saw the letter expired")
	assert.ErrorIs(t, err, ErrLetterNotFound)
	assert.Empty(t, itemsSvc.grants())
	assert.Empty(t, wallet.creditCalls())
	assert.Equal(t, "unclaimed", claimStateOf(t, db, letter.ID, member))
	assert.True(t, deletedAtOf(t, db, letter.ID, member).Valid)
}

// L10: the new migration is 000008; its down drops the column and its up
// adds it back, every earlier row kept undeleted.
func TestMigration000008_UpDownUp(t *testing.T) {
	db := emptyMailboxSchema(t)
	migrateUp(t, db, 1, 7)
	member := uuid.New()
	letter := letterTo(&member, sentAt)
	store(t, db, letter)
	require.NoError(t, NewRepository(db).EnsureState(context.Background(), letter.ID, member))
	assert.Equal(t, 0, deletedAtColumns(t, db))

	migrateUp(t, db, 8, 8)
	assert.Equal(t, 1, deletedAtColumns(t, db))
	assert.False(t, deletedAtOf(t, db, letter.ID, member).Valid, "existing rows are not deleted")

	migrateDown(t, db, 8)
	assert.Equal(t, 0, deletedAtColumns(t, db), "down drops the column")
	assert.Len(t, stateRows(t, db, letter.ID, member), 1, "and keeps the rows")

	migrateUp(t, db, 8, 8)
	assert.Equal(t, 1, deletedAtColumns(t, db))
}

func deletedAtColumns(t *testing.T, db *sqlx.DB) int {
	t.Helper()
	var n int
	require.NoError(t, db.Get(&n, fmt.Sprintf(`
	SELECT COUNT(*) FROM information_schema.columns
	WHERE table_schema = '%s' AND table_name = 'letter_states' AND column_name = 'deleted_at'
	  AND data_type = 'timestamp with time zone' AND is_nullable = 'YES'`, testSchema)))
	return n
}
