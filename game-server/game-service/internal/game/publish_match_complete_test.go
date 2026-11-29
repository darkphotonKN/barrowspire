package game

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"sync"
	"testing"

	"github.com/DATA-DOG/go-sqlmock"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonoutbox "github.com/darkphotonKN/barrowspire-server/common/outbox"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

const insertOutboxStmt = `INSERT INTO outbox`

// mockTxDB is a database whose transactions are real *sqlx.Tx values driven by
// sqlmock, so a test can assert the exact statement sequence of a write.
func mockTxDB(t *testing.T) (*sqlx.DB, sqlmock.Sqlmock) {
	t.Helper()
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })
	return sqlx.NewDb(db, "postgres"), mock
}

// txBudget is how many begin/commit pairs committingTxDB scripts. sqlmock needs
// every transaction declared up front, and a test that ends a match opens one
// transaction per PublishMatchComplete; 16 covers every current test with room
// to spare. Raise it if a test legitimately ends more matches.
// A settlement whose write fails is retried (FS-GV8WN §C R8), each retry a new
// transaction: a test whose write fails after Begin burns this budget, so give
// it noRetry() or a database that fails before Begin (downDB).
const txBudget = 16

// budgetedTxDB fails the test by name once committingTxDB's scripted
// transactions run out, instead of leaving sqlmock's "all expectations were
// already fulfilled" error buried in a log line and an empty outbox.
type budgetedTxDB struct {
	t    *testing.T
	db   *sqlx.DB
	mu   sync.Mutex
	used int
}

func (b *budgetedTxDB) BeginTxx(ctx context.Context, opts *sql.TxOptions) (*sqlx.Tx, error) {
	b.mu.Lock()
	b.used++
	used := b.used
	b.mu.Unlock()
	if used > txBudget {
		b.t.Errorf("committingTxDB: transaction %d exceeds the scripted budget of %d; raise txBudget", used, txBudget)
	}
	return b.db.BeginTxx(ctx, opts)
}

// committingTxDB is a database that lets up to txBudget transactions begin and
// commit, for tests that only read what the outbox captured.
func committingTxDB(t *testing.T) TxBeginner {
	t.Helper()
	db, mock := mockTxDB(t)
	mock.MatchExpectationsInOrder(false)
	for range txBudget {
		mock.ExpectBegin()
		mock.ExpectCommit()
	}
	return &budgetedTxDB{t: t, db: db}
}

// countingOutbox counts CreateOutboxTx calls, so a test can prove a failed
// insert stops the write before the next one is attempted.
type countingOutbox struct {
	next  OutboxWriter
	calls int
}

func (c *countingOutbox) CreateOutboxTx(ctx context.Context, tx *sqlx.Tx, params commonoutbox.OutboxParams) error {
	c.calls++
	return c.next.CreateOutboxTx(ctx, tx, params)
}

// errorLog captures ERROR records so a test can see what a failure logged.
type errorLog struct {
	mu      sync.Mutex
	records []slog.Record
}

func (l *errorLog) Enabled(_ context.Context, level slog.Level) bool { return level >= slog.LevelError }
func (l *errorLog) Handle(_ context.Context, r slog.Record) error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.records = append(l.records, r)
	return nil
}
func (l *errorLog) WithAttrs(_ []slog.Attr) slog.Handler { return l }
func (l *errorLog) WithGroup(_ string) slog.Handler      { return l }

// loggedSessionID reports whether any ERROR record carries the session id.
func (l *errorLog) loggedSessionID(id uuid.UUID) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, r := range l.records {
		found := false
		r.Attrs(func(a slog.Attr) bool {
			if a.Key == "session_id" && a.Value.String() == id.String() {
				found = true
				return false
			}
			return true
		})
		if found {
			return true
		}
	}
	return false
}

func captureErrors(t *testing.T) *errorLog {
	t.Helper()
	log := &errorLog{}
	prev := slog.Default()
	slog.SetDefault(slog.New(log))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return log
}

// Both match-end rows are written in one transaction or not at all; any
// failure rolls back and is logged with the session id. FS-9TNJA
// §Requirements 13–17, I-9TNJA-4.
func TestPublishMatchComplete_OutboxRows_AllOrNothing(t *testing.T) {
	dbErr := errors.New("db down")
	itemsExtracted := func(mock sqlmock.Sqlmock) *sqlmock.ExpectedExec {
		return mock.ExpectExec(insertOutboxStmt).
			WithArgs(sqlmock.AnyArg(), commonconstants.ItemsExtracted, commonconstants.GameEventsExchange, sqlmock.AnyArg())
	}
	matchEnded := func(mock sqlmock.Sqlmock) *sqlmock.ExpectedExec {
		return mock.ExpectExec(insertOutboxStmt).
			WithArgs(sqlmock.AnyArg(), commonconstants.GameMatchEnded, commonconstants.GameEventsExchange, sqlmock.AnyArg())
	}

	tests := []struct {
		name        string
		expect      func(mock sqlmock.Sqlmock)
		wantInserts int
		wantError   bool
	}{
		{
			name: "both inserts succeed: commit",
			expect: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				itemsExtracted(mock).WillReturnResult(sqlmock.NewResult(0, 1))
				matchEnded(mock).WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit()
			},
			wantInserts: 2,
		},
		{
			name: "begin fails: no inserts, no commit",
			expect: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin().WillReturnError(dbErr)
			},
			wantInserts: 0,
			wantError:   true,
		},
		{
			name: "first insert fails: rollback, no commit",
			expect: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				itemsExtracted(mock).WillReturnError(dbErr)
				mock.ExpectRollback()
			},
			wantInserts: 1,
			wantError:   true,
		},
		{
			name: "second insert fails: rollback, no commit",
			expect: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				itemsExtracted(mock).WillReturnResult(sqlmock.NewResult(0, 1))
				matchEnded(mock).WillReturnError(dbErr)
				mock.ExpectRollback()
			},
			wantInserts: 2,
			wantError:   true,
		},
		{
			name: "commit fails: logged",
			expect: func(mock sqlmock.Sqlmock) {
				mock.ExpectBegin()
				itemsExtracted(mock).WillReturnResult(sqlmock.NewResult(0, 1))
				matchEnded(mock).WillReturnResult(sqlmock.NewResult(0, 1))
				mock.ExpectCommit().WillReturnError(dbErr)
			},
			wantInserts: 2,
			wantError:   true,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			db, mock := mockTxDB(t)
			tt.expect(mock)
			errs := captureErrors(t)
			outbox := &countingOutbox{next: commonoutbox.NewService(commonoutbox.NewRepo(db))}
			svc := NewService(db, outbox, noWake{}, noRetry(), nil)
			sessionID := uuid.New()

			svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
				SessionID: sessionID,
				Players:   []types.RawPlayerState{{MemberID: uuid.NewString(), Username: "wren"}},
			})
			svc.Drain()

			assert.NoError(t, mock.ExpectationsWereMet())
			assert.Equal(t, tt.wantInserts, outbox.calls,
				"a failed insert stops the write: no later insert is attempted")
			assert.Equal(t, tt.wantError, errs.loggedSessionID(sessionID),
				"a failed match-end write is logged with the session id")
		})
	}
}

// A run's match.ended says it was a run, so the consumers can tell it from a
// field visit. FS-X2F2H §F R43, ADR-0031, I-X2F2H-2.
func TestPublishMatchComplete_MatchEnded_SaysRun(t *testing.T) {
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{
		SessionID: uuid.New(),
		Players:   []types.RawPlayerState{{MemberID: uuid.NewString(), Username: "wren"}},
	})

	assert.Equal(t, commonconstants.WorldTypeRun, outbox.matchEnded(t).GetWorldType())
}

// settlementRowIDs publishes the run's end for members and returns the
// items.extracted and match.ended row ids it was written under.
func settlementRowIDs(t *testing.T, runID uuid.UUID, members ...string) (uuid.UUID, uuid.UUID) {
	t.Helper()
	outbox := &capturingOutbox{}
	svc := NewService(committingTxDB(t), outbox, noWake{}, testRetry(t), nil)
	players := make([]types.RawPlayerState, len(members))
	for i, member := range members {
		players[i] = types.RawPlayerState{MemberID: member, Username: "wren"}
	}

	svc.PublishMatchComplete(context.Background(), &types.RawMatchState{SessionID: runID, Players: players})

	return outbox.rowID(t, commonconstants.ItemsExtracted), outbox.rowID(t, commonconstants.GameMatchEnded)
}

// A run's settlement rows are written under ids derived from the run, its
// members and the event, so writing the same settlement again collapses onto
// the same rows. FS-GV8WN §B R7, ADR-0040 §2, I-GV8WN-1.
func TestPublishMatchComplete_RowIDs_DerivedFromRunMemberAndEvent(t *testing.T) {
	run, otherRun := uuid.New(), uuid.New()
	wren, ash := uuid.NewString(), uuid.NewString()

	extracted, ended := settlementRowIDs(t, run, wren)
	assert.NotEqual(t, uuid.Nil, extracted, "the row carries its own id")
	assert.NotEqual(t, uuid.Nil, ended, "the row carries its own id")
	assert.NotEqual(t, extracted, ended, "each event of the pair has its own id")

	t.Run("same run and member: same ids", func(t *testing.T) {
		againExtracted, againEnded := settlementRowIDs(t, run, wren)
		assert.Equal(t, extracted, againExtracted)
		assert.Equal(t, ended, againEnded)
	})

	t.Run("another member of the run: other ids", func(t *testing.T) {
		ashExtracted, ashEnded := settlementRowIDs(t, run, ash)
		assert.NotEqual(t, extracted, ashExtracted)
		assert.NotEqual(t, ended, ashEnded)
	})

	t.Run("the same member in another run: other ids", func(t *testing.T) {
		otherExtracted, otherEnded := settlementRowIDs(t, otherRun, wren)
		assert.NotEqual(t, extracted, otherExtracted)
		assert.NotEqual(t, ended, otherEnded)
	})

	t.Run("several members: the same ids whatever their order", func(t *testing.T) {
		bothExtracted, bothEnded := settlementRowIDs(t, run, wren, ash)
		reversedExtracted, reversedEnded := settlementRowIDs(t, run, ash, wren)
		assert.Equal(t, bothExtracted, reversedExtracted)
		assert.Equal(t, bothEnded, reversedEnded)
		assert.NotEqual(t, extracted, bothExtracted, "a pair for both is not the pair for one")
	})
}

// An escaped delver carrying run currency banks it as a third row in their
// settlement's own transaction, on the game events exchange, under the id
// derived from the run, the member and currency.banked. FS-T60CR §C R13–R14,
// R16, ADR-0106 Decisions 1–2, I-T60CR-6.
func TestPublishSettlement_EscapeWithRunCurrency_BankedInThePairsTransaction(t *testing.T) {
	db, mock := mockTxDB(t)
	run, wren := uuid.New(), uuid.NewString()
	mock.ExpectBegin()
	mock.ExpectExec(insertOutboxStmt).
		WithArgs(sqlmock.AnyArg(), commonconstants.ItemsExtracted, commonconstants.GameEventsExchange, sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(insertOutboxStmt).
		WithArgs(sqlmock.AnyArg(), commonconstants.GameMatchEnded, commonconstants.GameEventsExchange, sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectExec(insertOutboxStmt).
		WithArgs(settlementEventID(run, wren, commonconstants.CurrencyBanked), commonconstants.CurrencyBanked, commonconstants.GameEventsExchange, sqlmock.AnyArg()).
		WillReturnResult(sqlmock.NewResult(0, 1))
	mock.ExpectCommit()
	svc := NewService(db, commonoutbox.NewService(commonoutbox.NewRepo(db)), noWake{}, noRetry(), nil)

	svc.PublishSettlement(context.Background(), &types.RawSettlement{
		SessionID: run,
		Player: types.RawPlayerState{MemberID: wren, Username: "wren", Escape: true,
			RunCurrency: types.RunCurrency{Gold: 40, Diamonds: 1}},
		FinalPosition: 1,
	}, nil)
	svc.Drain()

	assert.NoError(t, mock.ExpectationsWereMet())
}
