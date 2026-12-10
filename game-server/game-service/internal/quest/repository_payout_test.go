package quest

import (
	"context"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The quest repository's payout against a real postgres (FS-VHYYH §F R41,
// R43, §E R36). I-VHYYH-10. Opt-in, as repository_test.go.

// owedRow is one quest_owed_rewards row as a test reads it.
type owedRow struct {
	Kind   string `db:"kind"`
	Amount int64  `db:"amount"`
	Status string `db:"status"`
}

func owedRows(t *testing.T, db *sqlx.DB, c Completion) []owedRow {
	t.Helper()
	var rows []owedRow
	require.NoError(t, db.Select(&rows, `
		SELECT kind, amount, status FROM quest_owed_rewards
		WHERE character_id = $1 AND quest_id = $2 AND completion = $3
		ORDER BY kind`, c.CharacterID, c.QuestID, c.Number))
	return rows
}

// readyQuest stores a quest ready to turn in and answers its completion.
func readyQuest(t *testing.T, db *sqlx.DB, questID string) Completion {
	t.Helper()
	character := uuid.New()
	_, err := NewRepository(db).Accept(context.Background(), acceptedRow(character, uuid.New(), questID, 1))
	require.NoError(t, err)
	setState(t, db, character, questID, StateReady)
	return Completion{CharacterID: character, QuestID: questID, Number: 1}
}

var goldAndExperience = []OwedReward{{Kind: RewardGold, Amount: 150}, {Kind: RewardExperience, Amount: 300}}

// A ready quest becomes paying out with its owed rewards stored, together
// (R41).
func TestRepository_BeginPayout_Ready_PayingOutWithRewardsOwed(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	c := readyQuest(t, db, "thin_the_dead")

	began, err := repo.BeginPayout(context.Background(), c, goldAndExperience)

	require.NoError(t, err)
	assert.True(t, began)
	assert.Equal(t, StatePayingOut, storedRow(t, repo, c.CharacterID).State)
	assert.Equal(t, []owedRow{{"experience", 300, "owed"}, {"gold", 150, "owed"}}, owedRows(t, db, c))
}

// With nothing owed, the quest is done at once.
func TestRepository_BeginPayout_NothingOwed_Done(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	c := readyQuest(t, db, "thin_the_dead")

	began, err := repo.BeginPayout(context.Background(), c, nil)

	require.NoError(t, err)
	assert.True(t, began)
	assert.Equal(t, StateDone, storedRow(t, repo, c.CharacterID).State)
	assert.Empty(t, owedRows(t, db, c))
}

// A quest not stored ready to turn in, and one never stored, begins nothing
// and writes nothing: a second turn-in, or one racing another pod's, cannot
// store the rewards twice.
func TestRepository_BeginPayout_NotReady_NothingWritten(t *testing.T) {
	for _, state := range []State{StateInProgress, StatePayingOut, StateDone} {
		t.Run(string(state), func(t *testing.T) {
			db := questTestDB(t)
			repo := NewRepository(db)
			c := readyQuest(t, db, "thin_the_dead")
			setState(t, db, c.CharacterID, c.QuestID, state)

			began, err := repo.BeginPayout(context.Background(), c, goldAndExperience)

			require.NoError(t, err)
			assert.False(t, began)
			assert.Equal(t, state, storedRow(t, repo, c.CharacterID).State)
			assert.Empty(t, owedRows(t, db, c))
		})
	}
	t.Run("no state", func(t *testing.T) {
		repo := NewRepository(questTestDB(t))
		began, err := repo.BeginPayout(context.Background(), Completion{CharacterID: uuid.New(), QuestID: "q", Number: 1}, goldAndExperience)
		require.NoError(t, err)
		assert.False(t, began)
	})
}

// A completion number that is not the stored one begins nothing.
func TestRepository_BeginPayout_OtherCompletion_NothingWritten(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	c := readyQuest(t, db, "thin_the_dead")
	c.Number = 2

	began, err := repo.BeginPayout(context.Background(), c, goldAndExperience)

	require.NoError(t, err)
	assert.False(t, began)
	assert.Equal(t, StateReady, storedRow(t, repo, c.CharacterID).State)
}

// Each owed reward is settled on its own; the quest is done with the last,
// in the same transaction (R43). A reward given up counts as settled.
func TestRepository_SettleReward_LastSettled_Done(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	c := readyQuest(t, db, "thin_the_dead")
	_, err := repo.BeginPayout(ctx, c, goldAndExperience)
	require.NoError(t, err)

	done, err := repo.SettleReward(ctx, c, RewardGold, RewardLanded)
	require.NoError(t, err)
	assert.False(t, done, "experience is still owed")
	assert.Equal(t, StatePayingOut, storedRow(t, repo, c.CharacterID).State)

	done, err = repo.SettleReward(ctx, c, RewardExperience, RewardGivenUp)
	require.NoError(t, err)
	assert.True(t, done)
	assert.Equal(t, StateDone, storedRow(t, repo, c.CharacterID).State)
	assert.Equal(t, []owedRow{{"experience", 300, "given_up"}, {"gold", 150, "landed"}}, owedRows(t, db, c))
}

// Settling a reward again changes nothing: landed stays landed, and a quest
// done stays done.
func TestRepository_SettleReward_Again_Unchanged(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	c := readyQuest(t, db, "thin_the_dead")
	_, err := repo.BeginPayout(ctx, c, []OwedReward{{Kind: RewardGold, Amount: 150}})
	require.NoError(t, err)
	done, err := repo.SettleReward(ctx, c, RewardGold, RewardLanded)
	require.NoError(t, err)
	require.True(t, done)

	done, err = repo.SettleReward(ctx, c, RewardGold, RewardGivenUp)

	require.NoError(t, err)
	assert.True(t, done)
	assert.Equal(t, []owedRow{{"gold", 150, "landed"}}, owedRows(t, db, c))
}

// The table refuses a kind, an amount or a status outside its own.
func TestQuestOwedRewardsMigration_RefusesWhatIsNotAReward(t *testing.T) {
	db := questTestDB(t)
	c := readyQuest(t, db, "q")
	insert := func(kind string, amount int64, status string) error {
		_, err := db.Exec(`INSERT INTO quest_owed_rewards (character_id, quest_id, completion, kind, amount, status) VALUES ($1, $2, 1, $3, $4, $5)`,
			c.CharacterID, c.QuestID, kind, amount, status)
		return err
	}

	assert.Error(t, insert("items", 1, "owed"))
	assert.Error(t, insert("gold", 0, "owed"))
	assert.Error(t, insert("gold", 1, "lost"))
	assert.NoError(t, insert("gold", 1, "owed"))
}

// Two settles of one completion at once, as two pods might make them, leave
// the quest done: the last one settled always sees nothing left owed.
func TestRepository_SettleReward_Concurrent_Done(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	for range 10 {
		c := readyQuest(t, db, "thin_the_dead")
		_, err := repo.BeginPayout(ctx, c, goldAndExperience)
		require.NoError(t, err)

		errs := make(chan error, 2)
		for _, kind := range []RewardKind{RewardGold, RewardExperience} {
			go func() {
				_, err := repo.SettleReward(ctx, c, kind, RewardLanded)
				errs <- err
			}()
		}
		require.NoError(t, <-errs)
		require.NoError(t, <-errs)

		assert.Equal(t, StateDone, storedRow(t, repo, c.CharacterID).State)
	}
}

// What a seat reads as owed (R45): each quest paying out with the rewards of
// its stored completion still owed, in quest id and kind order. A reward
// landed, a quest done, another completion's row and another character's
// quest are not owed to this character.
func TestRepository_OwedRewards_OnlyWhatIsStillOwedOfQuestsPayingOut(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	character := uuid.New()
	ready := func(questID string) Completion {
		_, err := repo.Accept(ctx, acceptedRow(character, uuid.New(), questID, 1))
		require.NoError(t, err)
		setState(t, db, character, questID, StateReady)
		return Completion{CharacterID: character, QuestID: questID, Number: 1}
	}

	// paying out, gold landed, experience owed
	bones := ready("bones")
	_, err := repo.BeginPayout(ctx, bones, goldAndExperience)
	require.NoError(t, err)
	_, err = repo.SettleReward(ctx, bones, RewardGold, RewardLanded)
	require.NoError(t, err)
	// paying out, both owed
	alpha := ready("alpha")
	_, err = repo.BeginPayout(ctx, alpha, goldAndExperience)
	require.NoError(t, err)
	// done
	done := ready("done")
	_, err = repo.BeginPayout(ctx, done, []OwedReward{{Kind: RewardGold, Amount: 5}})
	require.NoError(t, err)
	_, err = repo.SettleReward(ctx, done, RewardGold, RewardLanded)
	require.NoError(t, err)
	// a row of another completion than the stored one
	_, err = db.Exec(`INSERT INTO quest_owed_rewards (character_id, quest_id, completion, kind, amount) VALUES ($1, 'bones', 2, 'gold', 9)`, character)
	require.NoError(t, err)
	// another character's quest paying out
	other := readyQuest(t, db, "bones")
	_, err = repo.BeginPayout(ctx, other, goldAndExperience)
	require.NoError(t, err)

	owed, err := repo.OwedRewards(ctx, character)

	require.NoError(t, err)
	assert.Equal(t, []OwedQuest{
		{Completion: alpha, Rewards: []OwedReward{{Kind: RewardExperience, Amount: 300}, {Kind: RewardGold, Amount: 150}}},
		{Completion: bones, Rewards: []OwedReward{{Kind: RewardExperience, Amount: 300}}},
	}, owed)
}

// A character owed nothing reads nothing.
func TestRepository_OwedRewards_NothingOwed_Empty(t *testing.T) {
	owed, err := NewRepository(questTestDB(t)).OwedRewards(context.Background(), uuid.New())

	require.NoError(t, err)
	assert.Empty(t, owed)
}
