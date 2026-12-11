package quest

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The quest repository's withdrawals against a real postgres (FS-S7HGK
// §Change X9, X11, X14; ADR-0128 Decisions 1, 3). I-S7HGK-12. Opt-in, as
// repository_test.go.

// withdrawPeriod is the board period the tests' quests were accepted in.
const withdrawPeriod = 20433

// boardRowIn stores a board quest accepted in withdrawPeriod, moved to state,
// and answers its completion.
func boardRowIn(t *testing.T, db *sqlx.DB, questID string, state State) Completion {
	t.Helper()
	row := acceptedRow(uuid.New(), uuid.New(), questID, 1)
	row.Completion = withdrawPeriod
	_, err := NewRepository(db).Accept(context.Background(), row)
	require.NoError(t, err)
	setState(t, db, row.CharacterID, questID, state)
	return Completion{CharacterID: row.CharacterID, QuestID: questID, Number: withdrawPeriod}
}

// hasRow reports whether the character has a row of the quest.
func hasRow(t *testing.T, db *sqlx.DB, c Completion) bool {
	t.Helper()
	var n int
	require.NoError(t, db.Get(&n, `SELECT count(*) FROM quest_states WHERE character_id = $1 AND quest_id = $2`, c.CharacterID, c.QuestID))
	return n == 1
}

var withdrawalTestLetter = MailboxLetterRequest{ID: uuid.MustParse("0d1e7c55-2b8a-5f3e-9c41-7a6b2d9e0f18"), Payload: []byte("withdrawn")}

// An in-progress row under the completion read is deleted (X9).
func TestRepository_WithdrawInProgress_InProgressUnderTheCompletion_Deleted(t *testing.T) {
	db := questTestDB(t)
	c := boardRowIn(t, db, "wolves", StateInProgress)

	withdrawn, err := NewRepository(db).WithdrawInProgress(context.Background(), c)

	require.NoError(t, err)
	assert.True(t, withdrawn)
	assert.False(t, hasRow(t, db, c))
	assert.Empty(t, outboxRows(t, db), "no letter for an unfinished quest")
}

// A row ready, paying out, done, under another completion, or none is not
// deleted (X11): each writes nothing over a row another pod or command
// changed first.
func TestRepository_WithdrawInProgress_RowMoved_NothingChanged(t *testing.T) {
	for _, tc := range []struct {
		name   string
		state  State
		number int
	}{
		{name: "ready", state: StateReady, number: withdrawPeriod},
		{name: "paying out", state: StatePayingOut, number: withdrawPeriod},
		{name: "done", state: StateDone, number: withdrawPeriod},
		{name: "another completion", state: StateInProgress, number: withdrawPeriod + 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := questTestDB(t)
			repo := NewRepository(db)
			c := boardRowIn(t, db, "wolves", tc.state)
			before := storedRow(t, repo, c.CharacterID)
			c.Number = tc.number

			withdrawn, err := repo.WithdrawInProgress(context.Background(), c)

			require.NoError(t, err)
			assert.False(t, withdrawn)
			assert.Equal(t, before, storedRow(t, repo, c.CharacterID))
		})
	}
	withdrawn, err := NewRepository(questTestDB(t)).WithdrawInProgress(context.Background(), Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: withdrawPeriod})
	require.NoError(t, err)
	assert.False(t, withdrawn, "no row")
}

// A ready row under the completion read is deleted and its letter written to
// the outbox on mailbox.events, in one transaction (X11).
func TestRepository_WithdrawReady_ReadyUnderTheCompletion_DeletedWithItsLetter(t *testing.T) {
	db := questTestDB(t)
	c := boardRowIn(t, db, "wolves", StateReady)

	withdrawn, err := NewRepository(db).WithdrawReady(context.Background(), c, &withdrawalTestLetter)

	require.NoError(t, err)
	assert.True(t, withdrawn)
	assert.False(t, hasRow(t, db, c))
	assert.Equal(t, []outboxRow{{ID: withdrawalTestLetter.ID, RoutingKey: "mail.letter.requested", Exchange: "mailbox.events", Payload: []byte("withdrawn")}}, outboxRows(t, db))
}

// A ready quest with nothing to enclose is deleted with no letter (X12).
func TestRepository_WithdrawReady_NoLetter_DeletedAlone(t *testing.T) {
	db := questTestDB(t)
	c := boardRowIn(t, db, "wolves", StateReady)

	withdrawn, err := NewRepository(db).WithdrawReady(context.Background(), c, nil)

	require.NoError(t, err)
	assert.True(t, withdrawn)
	assert.False(t, hasRow(t, db, c))
	assert.Empty(t, outboxRows(t, db))
}

// A row in progress, paying out, done, under another completion, or none
// writes no letter and is not deleted (X11).
func TestRepository_WithdrawReady_RowMoved_NoLetterNothingChanged(t *testing.T) {
	for _, tc := range []struct {
		name   string
		state  State
		number int
	}{
		{name: "in progress", state: StateInProgress, number: withdrawPeriod},
		{name: "paying out", state: StatePayingOut, number: withdrawPeriod},
		{name: "done", state: StateDone, number: withdrawPeriod},
		{name: "another completion", state: StateReady, number: withdrawPeriod + 1},
	} {
		t.Run(tc.name, func(t *testing.T) {
			db := questTestDB(t)
			repo := NewRepository(db)
			c := boardRowIn(t, db, "wolves", tc.state)
			before := storedRow(t, repo, c.CharacterID)
			c.Number = tc.number

			withdrawn, err := repo.WithdrawReady(context.Background(), c, &withdrawalTestLetter)

			require.NoError(t, err)
			assert.False(t, withdrawn)
			assert.Equal(t, before, storedRow(t, repo, c.CharacterID))
			assert.Empty(t, outboxRows(t, db))
		})
	}
	withdrawn, err := NewRepository(questTestDB(t)).WithdrawReady(context.Background(), Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: withdrawPeriod}, &withdrawalTestLetter)
	require.NoError(t, err)
	assert.False(t, withdrawn, "no row")
}

// Written twice, a retried load, the letter is one outbox row: the second
// finds nothing ready; and a request written again under the same id (the
// row somehow ready again under that completion) still leaves one (X11).
func TestRepository_WithdrawReady_Twice_OneLetter(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	c := boardRowIn(t, db, "wolves", StateReady)
	_, err := repo.WithdrawReady(ctx, c, &withdrawalTestLetter)
	require.NoError(t, err)

	withdrawn, err := repo.WithdrawReady(ctx, c, &withdrawalTestLetter)
	require.NoError(t, err)
	assert.False(t, withdrawn)
	assert.Len(t, outboxRows(t, db), 1)

	again := acceptedRow(c.CharacterID, uuid.New(), c.QuestID, 1)
	again.Completion = c.Number
	_, err = repo.Accept(ctx, again)
	require.NoError(t, err)
	setState(t, db, c.CharacterID, c.QuestID, StateReady)
	withdrawn, err = repo.WithdrawReady(ctx, c, &withdrawalTestLetter)
	require.NoError(t, err)
	assert.True(t, withdrawn)
	assert.Len(t, outboxRows(t, db), 1, "one letter under the derived id")
}

// The withdrawal takes the row with its earlier completions' owed-reward
// rows, as an abandon does (ADR-0128 Consequences: ON DELETE CASCADE).
func TestRepository_WithdrawReady_EarlierOwedRows_GoWithTheRow(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	old := doneBoardRow(t, db, "wolves", withdrawPeriod-1)
	fresh := acceptedRow(old.CharacterID, old.MemberID, "wolves", 1)
	fresh.Completion = withdrawPeriod
	_, err := repo.AcceptAgain(ctx, fresh, withdrawPeriod-1)
	require.NoError(t, err)
	setState(t, db, old.CharacterID, "wolves", StateReady)
	c := Completion{CharacterID: old.CharacterID, QuestID: "wolves", Number: withdrawPeriod}

	withdrawn, err := repo.WithdrawReady(ctx, c, &withdrawalTestLetter)

	require.NoError(t, err)
	assert.True(t, withdrawn)
	assert.Empty(t, owedRows(t, db, Completion{CharacterID: old.CharacterID, QuestID: "wolves", Number: withdrawPeriod - 1}))
}

// A withdrawal and a turn-in's BeginPayout racing for one ready row, from two
// stores (two pods): exactly one applies. The withdrawal's win is a deleted
// row with one letter; the turn-in's is the row paying out with no letter
// (X14; Edge States "A ready quest turned in at the rollover's second").
func TestRepository_WithdrawReady_RacingATurnIn_ExactlyOneApplies(t *testing.T) {
	db := questTestDB(t)
	ctx := context.Background()
	wins := map[string]int{}
	for range 20 {
		_, err := db.Exec(`DELETE FROM outbox`)
		require.NoError(t, err)
		c := boardRowIn(t, db, "wolves", StateReady)
		withdrawer, turnIn := NewRepository(db), NewRepository(db)
		type outcome struct {
			who     string
			applied bool
			err     error
		}
		outcomes := make(chan outcome, 2)
		start := make(chan struct{})
		go func() {
			<-start
			applied, err := withdrawer.WithdrawReady(ctx, c, &withdrawalTestLetter)
			outcomes <- outcome{who: "withdrawal", applied: applied, err: err}
		}()
		go func() {
			<-start
			applied, err := turnIn.BeginPayout(ctx, c, []OwedReward{{Kind: RewardGold, Amount: 100}})
			outcomes <- outcome{who: "turn-in", applied: applied, err: err}
		}()
		close(start)

		var winners []string
		for range 2 {
			o := <-outcomes
			require.NoError(t, o.err)
			if o.applied {
				winners = append(winners, o.who)
			}
		}
		require.Len(t, winners, 1, "exactly one applies")
		wins[winners[0]]++
		switch winners[0] {
		case "withdrawal":
			assert.False(t, hasRow(t, db, c))
			assert.Len(t, outboxRows(t, db), 1, "paid by its letter")
			assert.Empty(t, owedRows(t, db, c))
		case "turn-in":
			assert.Equal(t, StatePayingOut, storedRow(t, withdrawer, c.CharacterID).State)
			assert.Empty(t, outboxRows(t, db), "no letter: the turn-in pays")
			assert.Equal(t, []owedRow{{"gold", 100, "owed"}}, owedRows(t, db, c))
		}
	}
	t.Logf("wins: %v", wins)
}

// A row moved to paying out first: no letter, no delete; a withdrawal first:
// BeginPayout finds nothing ready (X14).
func TestRepository_WithdrawReadyAndBeginPayout_InTurn_TheFirstWins(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()

	paying := boardRowIn(t, db, "wolves", StateReady)
	began, err := repo.BeginPayout(ctx, paying, []OwedReward{{Kind: RewardGold, Amount: 100}})
	require.NoError(t, err)
	require.True(t, began)
	withdrawn, err := repo.WithdrawReady(ctx, paying, &withdrawalTestLetter)
	require.NoError(t, err)
	assert.False(t, withdrawn)
	assert.Equal(t, StatePayingOut, storedRow(t, repo, paying.CharacterID).State)
	assert.Empty(t, outboxRows(t, db))

	gone := boardRowIn(t, db, "wolves", StateReady)
	withdrawn, err = repo.WithdrawReady(ctx, gone, &withdrawalTestLetter)
	require.NoError(t, err)
	require.True(t, withdrawn)
	began, err = repo.BeginPayout(ctx, gone, []OwedReward{{Kind: RewardGold, Amount: 100}})
	require.NoError(t, err)
	assert.False(t, began)
	assert.Empty(t, owedRows(t, db, gone))
}
