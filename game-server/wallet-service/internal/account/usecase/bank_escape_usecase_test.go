package usecase_test

import (
	"context"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/domain/account"
	accountrepo "github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/repository"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/usecase"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// Banking an escape (FS-T60CR §C R17, ADR-0106 Decision 3) is the inbox mark and
// the credit committing TOGETHER. That is a property of a transaction, so these
// run against wallet's real database, as the signup and credit-seller tests do.

func newBankEscapeUC(db *sqlx.DB) *usecase.BankEscapeUC {
	return usecase.NewBankEscapeUC(db, accountrepo.NewAccountRepository(db), newInbox())
}

// seedDelver births an account for a fresh member and removes it, and the
// event's inbox mark, when the test ends.
func seedDelver(t *testing.T, db *sqlx.DB, eventID uuid.UUID) account.AccountSnapshot {
	t.Helper()

	acc, err := account.NewAccount(uuid.New())
	require.NoError(t, err)
	require.NoError(t, accountrepo.NewAccountRepository(db).Insert(context.Background(), acc))

	snap := acc.Snapshot()
	t.Cleanup(func() {
		cleanupExec(t, db, `DELETE FROM accounts WHERE member_id = $1`, snap.MemberID)
	})
	cleanupBankedMark(t, db, eventID)

	return snap
}

func cleanupBankedMark(t *testing.T, db *sqlx.DB, eventID uuid.UUID) {
	t.Helper()
	t.Cleanup(func() {
		cleanupExec(t, db, `DELETE FROM processed_events WHERE event_id = $1`, eventID)
	})
}

type balances struct {
	Gold      int `db:"gold"`
	Diamonds  int `db:"diamonds"`
	Fulgurite int `db:"fulgurite"`
}

func balancesOf(t *testing.T, db *sqlx.DB, memberID uuid.UUID) balances {
	t.Helper()
	var b balances
	require.NoError(t, db.Get(&b, `SELECT gold, diamonds, fulgurite FROM accounts WHERE member_id = $1`, memberID))
	return b
}

func bankedMarked(t *testing.T, db *sqlx.DB, eventID uuid.UUID) bool {
	t.Helper()
	var n int
	require.NoError(t, db.Get(&n,
		`SELECT count(*) FROM processed_events WHERE event_id = $1 AND event_type = $2`,
		eventID, commonconstants.CurrencyBanked))
	return n == 1
}

func bankCmd(eventID, memberID uuid.UUID, gold, diamonds, fulgurite int) usecase.BankEscapeCommand {
	return usecase.BankEscapeCommand{
		EventID:   eventID,
		MemberID:  memberID,
		Gold:      gold,
		Diamonds:  diamonds,
		Fulgurite: fulgurite,
		Now:       time.Now(),
	}
}

func TestBankEscapeUC_FreshEvent_CreditsAllThreeAndMarksTheInbox(t *testing.T) {
	db := walletDB(t)
	eventID := uuid.New()
	delver := seedDelver(t, db, eventID)

	err := newBankEscapeUC(db).Handle(context.Background(), bankCmd(eventID, delver.MemberID, 40, 1, 2))

	require.NoError(t, err)
	assert.Equal(t, balances{Gold: 40, Diamonds: 1, Fulgurite: 2}, balancesOf(t, db, delver.MemberID))
	assert.True(t, bankedMarked(t, db, eventID), "the inbox is marked under currency.banked")
}

// R17: a redelivery finds its mark, credits nothing, and answers
// ErrAlreadyProcessed so the consumer acks it.
func TestBankEscapeUC_SameEventTwice_CreditsOnceAndAnswersAlreadyProcessed(t *testing.T) {
	db := walletDB(t)
	eventID := uuid.New()
	delver := seedDelver(t, db, eventID)
	uc := newBankEscapeUC(db)
	cmd := bankCmd(eventID, delver.MemberID, 40, 1, 0)

	require.NoError(t, uc.Handle(context.Background(), cmd))
	err := uc.Handle(context.Background(), cmd)

	assert.ErrorIs(t, err, commonconstants.ErrAlreadyProcessed)
	assert.Equal(t, balances{Gold: 40, Diamonds: 1}, balancesOf(t, db, delver.MemberID), "credited exactly once")
}

// R17: an event that can never bank is refused as unbankable, so the consumer
// parks it at once rather than walking the retry queues. Nothing is credited and
// the inbox stays unmarked, so a replay from the parking queue can still bank.
func TestBankEscapeUC_Unbankable_RefusedWithNothingCreditedOrMarked(t *testing.T) {
	db := walletDB(t)

	t.Run("no account for the member", func(t *testing.T) {
		eventID := uuid.New()
		cleanupBankedMark(t, db, eventID)

		err := newBankEscapeUC(db).Handle(context.Background(), bankCmd(eventID, uuid.New(), 40, 0, 0))

		assert.ErrorIs(t, err, usecase.ErrUnbankable)
		assert.False(t, bankedMarked(t, db, eventID))
	})

	t.Run("a negative amount", func(t *testing.T) {
		eventID := uuid.New()
		delver := seedDelver(t, db, eventID)

		err := newBankEscapeUC(db).Handle(context.Background(), bankCmd(eventID, delver.MemberID, 40, -1, 0))

		assert.ErrorIs(t, err, usecase.ErrUnbankable)
		assert.Equal(t, balances{}, balancesOf(t, db, delver.MemberID))
		assert.False(t, bankedMarked(t, db, eventID))
	})
}

// R17: a failure after the mark rolls the mark back with the credit, so the
// event is not stranded as "already processed" with nothing banked. It is not
// unbankable, so the consumer retries it, and the retry banks it once the
// database answers. failingSave (credit_seller_usecase_test.go) finds the
// account for real and fails the save, after the mark was written.
func TestBankEscapeUC_FailureAfterTheMark_RollsBackAndTheRetryBanks(t *testing.T) {
	db := walletDB(t)
	eventID := uuid.New()
	delver := seedDelver(t, db, eventID)
	cmd := bankCmd(eventID, delver.MemberID, 40, 1, 0)

	broken := usecase.NewBankEscapeUC(db, failingSave{accountrepo.NewAccountRepository(db)}, newInbox())
	err := broken.Handle(context.Background(), cmd)

	require.Error(t, err)
	assert.NotErrorIs(t, err, usecase.ErrUnbankable, "a transient failure is retried, not parked")
	assert.False(t, bankedMarked(t, db, eventID), "the mark rolled back with the credit")
	assert.Equal(t, balances{}, balancesOf(t, db, delver.MemberID))

	require.NoError(t, newBankEscapeUC(db).Handle(context.Background(), cmd))
	assert.Equal(t, balances{Gold: 40, Diamonds: 1}, balancesOf(t, db, delver.MemberID))
}
