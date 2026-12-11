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

// FS-1GZGD L2, L5: opening an expired letter in the mailbox reads it; an
// expired broadcast the member never read or claimed is still refused, and
// gains no row (or no read on the row it has).
func TestMarkLetterReadDB_ExpiredLetters_ReadInTheMailboxRefusedOutsideIt(t *testing.T) {
	db := mailboxDB(t)
	member := uuid.New()
	ownExpired := expiredLetter(&member, goldOf(5))
	claimingBroadcast := expiredLetter(nil, goldOf(5))
	rowBroadcast := expiredLetter(nil, goldOf(5))
	untouchedBroadcast := expiredLetter(nil)
	store(t, db, ownExpired, claimingBroadcast, rowBroadcast, untouchedBroadcast)

	svc := claimDBService(t, db, &fakeItems{}, &fakeWallet{})
	ctx := context.Background()
	// a claim half done before it expired, never read: the claim keeps it theirs
	setClaimState(t, db, claimingBroadcast.ID, member, ClaimClaiming)
	// a row with no read and no claim on it: a claim ensured it before it
	// expired and was refused, or a delete was (L2: not theirs)
	require.NoError(t, svc.repo.EnsureState(ctx, rowBroadcast.ID, member))

	for _, id := range []uuid.UUID{ownExpired.ID, claimingBroadcast.ID} {
		require.NoError(t, svc.MarkLetterRead(ctx, id, member))
		rows := stateRows(t, db, id, member)
		require.Len(t, rows, 1)
		require.True(t, rows[0].ReadAt.Valid, "read_at is set")
		assert.True(t, rows[0].ReadAt.Time.Equal(sentAt.Add(time.Hour)), "at the service's now")
	}
	assert.Equal(t, "unclaimed", claimStateOf(t, db, ownExpired.ID, member), "the read moves no claim state")
	assert.Equal(t, "claiming", claimStateOf(t, db, claimingBroadcast.ID, member), "the read moves no claim state")

	err := svc.MarkLetterRead(ctx, untouchedBroadcast.ID, member)
	assertRefused(t, err, errcode.LetterExpired)
	assert.Empty(t, stateRows(t, db, untouchedBroadcast.ID, member), "no row is created")

	err = svc.MarkLetterRead(ctx, rowBroadcast.ID, member)
	assertRefused(t, err, errcode.LetterExpired)
	rows := stateRows(t, db, rowBroadcast.ID, member)
	require.Len(t, rows, 1)
	assert.False(t, rows[0].ReadAt.Valid, "the refusal reads nothing")

	summary, err := svc.MailboxSummary(ctx, member)
	require.NoError(t, err)
	assert.Equal(t, Summary{}, summary, "no count moves (L4)")
}
