package mailbox

import (
	"context"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Expired letters stay (FS-1GZGD §Change: Delete letters, L1-L5) against a
// real postgres: which expired letter is in a member's mailbox is SQL.

// FS-1GZGD L1: an expired letter shows in its member's mailbox, and nothing
// on it can be taken.
func TestClaimLetterDB_ExpiredLetterInTheMailbox_RefusedLetterExpiredAndNothingGranted(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	expired := expiredLetter(&member, itemsOf(1, potion), goldOf(500))
	store(t, db, expired)

	itemsSvc, wallet := &fakeItems{}, &fakeWallet{}
	svc := claimDBService(t, db, itemsSvc, wallet)
	ctx := context.Background()

	listed, err := svc.ListLetters(ctx, member)
	require.NoError(t, err)
	require.Len(t, listed, 1)
	assert.Equal(t, expired.ID, listed[0].ID)

	_, err = svc.ClaimLetter(ctx, expired.ID, member)
	assertRefused(t, err, errcode.LetterExpired)
	assert.Empty(t, itemsSvc.grants())
	assert.Empty(t, wallet.creditCalls())
	assert.Empty(t, stateRows(t, db, expired.ID, member), "the refusal writes nothing")
}

// FS-1GZGD L5: opening an expired letter in the mailbox reads it; an expired
// broadcast the member has no row for is still refused and gains no row.
func TestMarkLetterReadDB_ExpiredLetters_ReadInTheMailboxRefusedOutsideIt(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	ownExpired := expiredLetter(&member, goldOf(5))
	rowBroadcast := expiredLetter(nil, goldOf(5))
	untouchedBroadcast := expiredLetter(nil)
	store(t, db, ownExpired, rowBroadcast, untouchedBroadcast)

	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})
	ctx := context.Background()
	// a row left unread: the claim ensured it before it expired, then crashed
	require.NoError(t, svc.repo.EnsureState(ctx, rowBroadcast.ID, member))

	for _, id := range []uuid.UUID{ownExpired.ID, rowBroadcast.ID} {
		require.NoError(t, svc.MarkLetterRead(ctx, id, member))
		rows := stateRows(t, db, id, member)
		require.Len(t, rows, 1)
		require.True(t, rows[0].ReadAt.Valid, "read_at is set")
		assert.True(t, rows[0].ReadAt.Time.Equal(sentAt.Add(time.Hour)), "at the service's now")
		assert.Equal(t, "unclaimed", rows[0].ClaimState, "the read moves no claim state")
	}

	err := svc.MarkLetterRead(ctx, untouchedBroadcast.ID, member)
	assertRefused(t, err, errcode.LetterExpired)
	assert.Empty(t, stateRows(t, db, untouchedBroadcast.ID, member), "no row is created")

	summary, err := svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, Summary{}, summary, "no count moves (L4)")
}
