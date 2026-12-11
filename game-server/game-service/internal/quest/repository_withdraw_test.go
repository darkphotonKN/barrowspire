package quest

import (
	"context"
	"testing"
	"time"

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

// ---- review, 2026-12-12: a ready quest whose turn-in was attempted is never
// withdrawn (ADR-0129). I-S7HGK-12 ----

// A ready row under the completion is marked, and Load reads the mark; a
// mark again keeps it (ADR-0129).
func TestRepository_MarkRewardAttempted_ReadyUnderTheCompletion_MarkedAndLoaded(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	c := boardRowIn(t, db, "wolves", StateReady)
	require.False(t, storedRow(t, repo, c.CharacterID).RewardAttempted, "a fresh row is unmarked")

	marked, err := repo.MarkRewardAttempted(context.Background(), c)
	require.NoError(t, err)
	assert.True(t, marked)
	assert.True(t, storedRow(t, repo, c.CharacterID).RewardAttempted)
	var first string
	require.NoError(t, db.Get(&first, `SELECT reward_attempted_at::TEXT FROM quest_states WHERE character_id = $1`, c.CharacterID))

	marked, err = repo.MarkRewardAttempted(context.Background(), c)
	require.NoError(t, err)
	assert.True(t, marked, "still ready: a turn-in again marks too")
	var again string
	require.NoError(t, db.Get(&again, `SELECT reward_attempted_at::TEXT FROM quest_states WHERE character_id = $1`, c.CharacterID))
	assert.Equal(t, first, again, "the first attempt's moment kept")
}

// A row in progress, paying out, done, under another completion, or none is
// not marked.
func TestRepository_MarkRewardAttempted_RowMoved_NothingWritten(t *testing.T) {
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

			marked, err := repo.MarkRewardAttempted(context.Background(), c)

			require.NoError(t, err)
			assert.False(t, marked)
			assert.Equal(t, before, storedRow(t, repo, c.CharacterID))
		})
	}
	marked, err := NewRepository(questTestDB(t)).MarkRewardAttempted(context.Background(), Completion{CharacterID: uuid.New(), QuestID: "wolves", Number: withdrawPeriod})
	require.NoError(t, err)
	assert.False(t, marked, "no row")
}

// A marked ready row is never withdrawn: no delete, no letter (ADR-0129).
func TestRepository_WithdrawReady_Marked_NotWithdrawnNoLetter(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	c := boardRowIn(t, db, "wolves", StateReady)
	_, err := repo.MarkRewardAttempted(context.Background(), c)
	require.NoError(t, err)
	before := storedRow(t, repo, c.CharacterID)

	withdrawn, err := repo.WithdrawReady(context.Background(), c, &withdrawalTestLetter)

	require.NoError(t, err)
	assert.False(t, withdrawn)
	assert.Equal(t, before, storedRow(t, repo, c.CharacterID))
	assert.Empty(t, outboxRows(t, db))
}

// A mark and a withdrawal racing for one ready row, from two stores (two
// pods): exactly one applies. The mark's win is the row kept, ready and
// marked, with no letter; the withdrawal's is the row gone with one letter,
// and the turn-in, its mark refused, calls nothing.
func TestRepository_MarkRewardAttempted_RacingAWithdrawal_ExactlyOneApplies(t *testing.T) {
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
			applied, err := turnIn.MarkRewardAttempted(ctx, c)
			outcomes <- outcome{who: "mark", applied: applied, err: err}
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
		case "mark":
			row := storedRow(t, withdrawer, c.CharacterID)
			assert.Equal(t, StateReady, row.State)
			assert.True(t, row.RewardAttempted)
			assert.Empty(t, outboxRows(t, db), "no letter: the turn-in pays")
		}
	}
	t.Logf("wins: %v", wins)
}

// Taking a board quest again makes a fresh instance: the mark of the done
// instance's turn-in is cleared, so the new one is withdrawn at its own
// rollover as any other (ADR-0129).
func TestRepository_AcceptAgain_ClearsTheMark(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	old := doneBoardRow(t, db, "wolves", withdrawPeriod-1)
	_, err := db.Exec(`UPDATE quest_states SET reward_attempted_at = CURRENT_TIMESTAMP WHERE character_id = $1`, old.CharacterID)
	require.NoError(t, err)
	require.True(t, storedRow(t, repo, old.CharacterID).RewardAttempted)
	fresh := acceptedRow(old.CharacterID, old.MemberID, "wolves", 1)
	fresh.Completion = withdrawPeriod

	stored, err := repo.AcceptAgain(ctx, fresh, withdrawPeriod-1)

	require.NoError(t, err)
	require.True(t, stored)
	assert.Equal(t, fresh, storedRow(t, repo, old.CharacterID), "unmarked")
}

// The review's finding end to end over the repository: a turn-in whose item
// grant's answer is lost on every try leaves the quest ready and marked;
// past its rollover a load and the push withdraw nothing and write no
// letter; the next turn-in replays the same keys and pays once.
func TestModule_OverTheRepository_GrantUnknownThenTheRollover_NoLetterPaidOnce(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	rig := newPaidBoardRig(t)
	rig.module.store = repo
	questID := rig.posted[1]
	row := StoredQuest{CharacterID: rig.character, MemberID: rig.member, QuestID: questID, State: StateInProgress, Progress: []int{0}, Completion: rig.period, AcceptanceID: uuid.New()}
	_, err := repo.Accept(ctx, row)
	require.NoError(t, err)
	setState(t, db, rig.character, questID, StateReady)
	rig.seat(t)
	rig.payers.bagLosesAnswers = 3

	assert.Equal(t, ReasonTryAgain, reasonOf(rig.turnIn(questID)))
	require.Equal(t, 3, rig.payers.items(), "the items landed")
	require.True(t, storedRow(t, repo, rig.character).RewardAttempted)

	rig.clock.advance(12 * time.Hour) // midnight UTC+8: the rollover
	rig.seat(t)
	rig.module.pushLists(ctx)
	rig.awaitList(t)

	assert.Empty(t, outboxRows(t, db), "no withdrawal letter")
	stored := storedRow(t, repo, rig.character)
	assert.Equal(t, StateReady, stored.State, "held, ready, past its rollover")

	require.NoError(t, rig.turnIn(questID))
	rig.awaitRewarded(t)
	assert.Equal(t, 3, rig.payers.items(), "the items paid once")
	assert.Equal(t, int64(120), rig.payers.gold(), "the gold paid once")
	assert.Equal(t, StateDone, storedRow(t, repo, rig.character).State)
	assert.Empty(t, outboxRows(t, db), "nothing mailed")
}

// The race in each order, made certain: the row's lock is held while a mark
// and a withdrawal queue for it one after the other, then let go. Whichever
// queued first applies, and the other, re-reading the row the first
// committed, writes nothing: a mark first keeps the row with no letter; a
// withdrawal first leaves nothing to mark.
func TestRepository_MarkAndWithdrawal_QueuedOnTheRowsLock_TheFirstWins(t *testing.T) {
	for _, first := range []string{"mark", "withdrawal"} {
		t.Run(first+" first", func(t *testing.T) {
			db := questTestDB(t)
			ctx := context.Background()
			c := boardRowIn(t, db, "wolves", StateReady)
			holder, err := db.Beginx()
			require.NoError(t, err)
			_, err = holder.Exec(`SELECT 1 FROM quest_states WHERE character_id = $1 FOR UPDATE`, c.CharacterID)
			require.NoError(t, err)

			waiters := func() int {
				var n int
				require.NoError(t, db.Get(&n, `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`))
				return n
			}
			marked, withdrawn := make(chan bool, 1), make(chan bool, 1)
			mark := func() {
				applied, err := NewRepository(db).MarkRewardAttempted(ctx, c)
				assert.NoError(t, err)
				marked <- applied
			}
			withdraw := func() {
				applied, err := NewRepository(db).WithdrawReady(ctx, c, &withdrawalTestLetter)
				assert.NoError(t, err)
				withdrawn <- applied
			}
			order := []func(){mark, withdraw}
			if first == "withdrawal" {
				order = []func(){withdraw, mark}
			}
			for i, run := range order {
				go run()
				require.Eventually(t, func() bool { return waiters() == i+1 }, 2*time.Second, 5*time.Millisecond, "queued on the row's lock")
			}
			require.NoError(t, holder.Commit())

			gotMark, gotWithdraw := <-marked, <-withdrawn
			if first == "mark" {
				assert.True(t, gotMark)
				assert.False(t, gotWithdraw)
				assert.True(t, hasRow(t, db, c))
				assert.Empty(t, outboxRows(t, db))
				return
			}
			assert.True(t, gotWithdraw)
			assert.False(t, gotMark)
			assert.False(t, hasRow(t, db, c))
			assert.Len(t, outboxRows(t, db), 1)
		})
	}
}
