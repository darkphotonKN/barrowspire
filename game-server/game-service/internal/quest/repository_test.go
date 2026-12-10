package quest

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The quest repository against a real postgres (FS-VHYYH §C R21, R22, §E
// R36). I-VHYYH-4. Opt-in: skips without GAME_TEST_DB_DSN, which must name a
// throwaway database (docs/db-tests-guide.md). Each test builds a scratch
// schema from game-service's migrations and drops it after.

// questTestDB is a fresh schema holding game-service's tables.
func questTestDB(t *testing.T) *sqlx.DB {
	t.Helper()
	if testing.Short() {
		t.Skip("the quest repository needs a database; skipped under -short")
	}
	dsn := os.Getenv("GAME_TEST_DB_DSN")
	if dsn == "" {
		t.Skip("set GAME_TEST_DB_DSN to a throwaway postgres the test may create a scratch schema in")
	}
	admin, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("no database reachable at GAME_TEST_DB_DSN: %v", err)
	}
	defer func() { _ = admin.Close() }()

	suffix := make([]byte, 6)
	_, err = rand.Read(suffix)
	require.NoError(t, err)
	schema := "quest_test_" + hex.EncodeToString(suffix)
	_, err = admin.Exec(`CREATE SCHEMA ` + schema)
	require.NoError(t, err)

	separator := "?"
	if strings.Contains(dsn, "?") {
		separator = "&"
	}
	db, err := sqlx.Connect("postgres", dsn+separator+"search_path="+schema)
	require.NoError(t, err)
	t.Cleanup(func() {
		_ = db.Close()
		cleanup, err := sqlx.Connect("postgres", dsn)
		if err != nil {
			return
		}
		defer func() { _ = cleanup.Close() }()
		_, _ = cleanup.Exec(`DROP SCHEMA IF EXISTS ` + schema + ` CASCADE`)
	})

	for _, file := range migrationFiles(t, "up") {
		applyMigration(t, db, file)
	}
	return db
}

// migrationFiles are game-service's migrations of one direction, in the order
// they run: up ascending, down descending.
func migrationFiles(t *testing.T, direction string) []string {
	t.Helper()
	files, err := filepath.Glob("../../migrations/*." + direction + ".sql")
	require.NoError(t, err)
	require.NotEmpty(t, files)
	sort.Strings(files)
	if direction == "down" {
		sort.Sort(sort.Reverse(sort.StringSlice(files)))
	}
	return files
}

func applyMigration(t *testing.T, db *sqlx.DB, file string) {
	t.Helper()
	ddl, err := os.ReadFile(file)
	require.NoError(t, err)
	_, err = db.Exec(string(ddl))
	require.NoError(t, err, "applying %s", filepath.Base(file))
}

func acceptedRow(characterID, memberID uuid.UUID, questID string, objectives int) StoredQuest {
	return StoredQuest{CharacterID: characterID, MemberID: memberID, QuestID: questID, State: StateInProgress, Progress: make([]int, objectives), Completion: 1, AcceptanceID: uuid.New()}
}

// setState puts a stored quest in state, as a later slice's save would.
func setState(t *testing.T, db *sqlx.DB, characterID uuid.UUID, questID string, state State) {
	t.Helper()
	_, err := db.Exec(`UPDATE quest_states SET state = $3 WHERE character_id = $1 AND quest_id = $2`, characterID, questID, state)
	require.NoError(t, err)
}

func TestRepository_Accept_StoredAndLoadedBack(t *testing.T) {
	repo := NewRepository(questTestDB(t))
	ctx := context.Background()
	character, member := uuid.New(), uuid.New()

	accepted := acceptedRow(character, member, "thin_the_dead", 2)
	stored, err := repo.Accept(ctx, accepted)
	require.NoError(t, err)
	assert.True(t, stored)

	rows, err := repo.Load(ctx, character)
	require.NoError(t, err)
	assert.Equal(t, []StoredQuest{accepted}, rows, "its acceptance id with it")
}

// A second accept of a quest the character has a state for writes nothing,
// whatever that state (R20).
func TestRepository_Accept_AlreadyStored_NotStoredAndUnchanged(t *testing.T) {
	db := questTestDB(t)
	repo := NewRepository(db)
	ctx := context.Background()
	character, member := uuid.New(), uuid.New()
	_, err := repo.Accept(ctx, acceptedRow(character, member, "thin_the_dead", 1))
	require.NoError(t, err)
	setState(t, db, character, "thin_the_dead", StateDone)

	stored, err := repo.Accept(ctx, acceptedRow(character, member, "thin_the_dead", 1))
	require.NoError(t, err)
	assert.False(t, stored)

	rows, err := repo.Load(ctx, character)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, StateDone, rows[0].State)
}

// Quest state is the character's: another character's rows are not loaded
// (R19).
func TestRepository_Load_OnlyTheCharactersOwnRows(t *testing.T) {
	repo := NewRepository(questTestDB(t))
	ctx := context.Background()
	member := uuid.New()
	mine, theirs := uuid.New(), uuid.New()
	_, err := repo.Accept(ctx, acceptedRow(mine, member, "a_word_with_the_confessor", 1))
	require.NoError(t, err)
	_, err = repo.Accept(ctx, acceptedRow(theirs, member, "thin_the_dead", 1))
	require.NoError(t, err)

	rows, err := repo.Load(ctx, mine)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	assert.Equal(t, "a_word_with_the_confessor", rows[0].QuestID)

	none, err := repo.Load(ctx, uuid.New())
	require.NoError(t, err)
	assert.Empty(t, none)
}

// Abandon removes a quest in progress or ready to turn in, and nothing else
// (R22).
func TestRepository_Abandon_OnlyInProgressOrReady(t *testing.T) {
	cases := []struct {
		state   State
		removed bool
	}{
		{StateInProgress, true},
		{StateReady, true},
		{StatePayingOut, false},
		{StateDone, false},
	}
	for _, tc := range cases {
		t.Run(string(tc.state), func(t *testing.T) {
			db := questTestDB(t)
			repo := NewRepository(db)
			ctx := context.Background()
			character := uuid.New()
			_, err := repo.Accept(ctx, acceptedRow(character, uuid.New(), "thin_the_dead", 1))
			require.NoError(t, err)
			setState(t, db, character, "thin_the_dead", tc.state)

			removed, err := repo.Abandon(ctx, character, "thin_the_dead")
			require.NoError(t, err)
			assert.Equal(t, tc.removed, removed)

			rows, err := repo.Load(ctx, character)
			require.NoError(t, err)
			assert.Equal(t, !tc.removed, len(rows) == 1)
		})
	}
}

func TestRepository_Abandon_NoState_NotRemoved(t *testing.T) {
	repo := NewRepository(questTestDB(t))

	removed, err := repo.Abandon(context.Background(), uuid.New(), "thin_the_dead")

	require.NoError(t, err)
	assert.False(t, removed)
}

// The table refuses a state outside the four (R19).
func TestQuestStatesMigration_UnknownState_Refused(t *testing.T) {
	db := questTestDB(t)

	_, err := db.Exec(`INSERT INTO quest_states (character_id, quest_id, member_id, state, progress) VALUES ($1, 'q', $2, 'abandoned', '{0}')`, uuid.New(), uuid.New())

	assert.Error(t, err)
}

// Every migration goes down and back up.
func TestMigrations_DownThenUp_Clean(t *testing.T) {
	db := questTestDB(t)

	for _, file := range migrationFiles(t, "down") {
		applyMigration(t, db, file)
	}
	for _, file := range migrationFiles(t, "up") {
		applyMigration(t, db, file)
	}

	_, err := NewRepository(db).Load(context.Background(), uuid.New())
	assert.NoError(t, err)
}

// storedRow is the character's one stored quest.
func storedRow(t *testing.T, repo *Repository, characterID uuid.UUID) StoredQuest {
	t.Helper()
	rows, err := repo.Load(context.Background(), characterID)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	return rows[0]
}

// A save raises each objective to the higher of stored and saved, never
// lowers one, and moves in progress to ready, never back (R35): a stale
// tracker's save changes nothing a newer one wrote.
func TestRepository_Save_OnlyRaisesProgressAndMovesStateForward(t *testing.T) {
	repo := NewRepository(questTestDB(t))
	ctx := context.Background()
	character := uuid.New()
	accepted := acceptedRow(character, uuid.New(), "pair", 2)
	_, err := repo.Accept(ctx, accepted)
	require.NoError(t, err)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "pair", State: StateInProgress, Progress: []int{1, 3}, AcceptanceID: accepted.AcceptanceID}}))
	assert.Equal(t, []int{1, 3}, storedRow(t, repo, character).Progress)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "pair", State: StateInProgress, Progress: []int{2, 0}, AcceptanceID: accepted.AcceptanceID}}))
	row := storedRow(t, repo, character)
	assert.Equal(t, []int{2, 3}, row.Progress, "the lower objective is not lowered")
	assert.Equal(t, StateInProgress, row.State)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "pair", State: StateReady, Progress: []int{2, 5}, AcceptanceID: accepted.AcceptanceID}}))
	row = storedRow(t, repo, character)
	assert.Equal(t, []int{2, 5}, row.Progress)
	assert.Equal(t, StateReady, row.State)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "pair", State: StateInProgress, Progress: []int{0, 4}, AcceptanceID: accepted.AcceptanceID}}))
	row = storedRow(t, repo, character)
	assert.Equal(t, []int{2, 5}, row.Progress, "a stale save lowers nothing")
	assert.Equal(t, StateReady, row.State, "nor moves the state back")
}

// A save never moves a quest paying out or done (R35).
func TestRepository_Save_PayingOutOrDone_StateUnchanged(t *testing.T) {
	for _, state := range []State{StatePayingOut, StateDone} {
		t.Run(string(state), func(t *testing.T) {
			db := questTestDB(t)
			repo := NewRepository(db)
			ctx := context.Background()
			character := uuid.New()
			accepted := acceptedRow(character, uuid.New(), "bones", 1)
			_, err := repo.Accept(ctx, accepted)
			require.NoError(t, err)
			setState(t, db, character, "bones", state)

			require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "bones", State: StateReady, Progress: []int{10}, AcceptanceID: accepted.AcceptanceID}}))

			assert.Equal(t, state, storedRow(t, repo, character).State)
		})
	}
}

// A save of a quest with no row, abandoned meanwhile, writes nothing (R22).
func TestRepository_Save_Abandoned_NotBroughtBack(t *testing.T) {
	repo := NewRepository(questTestDB(t))
	ctx := context.Background()
	character := uuid.New()
	accepted := acceptedRow(character, uuid.New(), "bones", 1)
	_, err := repo.Accept(ctx, accepted)
	require.NoError(t, err)
	_, err = repo.Abandon(ctx, character, "bones")
	require.NoError(t, err)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "bones", State: StateReady, Progress: []int{10}, AcceptanceID: accepted.AcceptanceID}}))

	rows, err := repo.Load(ctx, character)
	require.NoError(t, err)
	assert.Empty(t, rows)
}

// A save counted under an acceptance since abandoned, from a stale tracker,
// does not raise the quest accepted again: the new acceptance stays at 0
// (R35).
func TestRepository_Save_StaleAcceptance_NewAcceptanceUnraised(t *testing.T) {
	repo := NewRepository(questTestDB(t))
	ctx := context.Background()
	character, member := uuid.New(), uuid.New()
	first := acceptedRow(character, member, "thin_the_dead", 1)
	_, err := repo.Accept(ctx, first)
	require.NoError(t, err)
	_, err = repo.Abandon(ctx, character, "thin_the_dead")
	require.NoError(t, err)
	again := acceptedRow(character, member, "thin_the_dead", 1)
	_, err = repo.Accept(ctx, again)
	require.NoError(t, err)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "thin_the_dead", State: StateReady, Progress: []int{10}, AcceptanceID: first.AcceptanceID}}))

	row := storedRow(t, repo, character)
	assert.Equal(t, again.AcceptanceID, row.AcceptanceID)
	assert.Equal(t, []int{0}, row.Progress)
	assert.Equal(t, StateInProgress, row.State)

	require.NoError(t, repo.Save(ctx, character, []SavedProgress{{QuestID: "thin_the_dead", State: StateReady, Progress: []int{10}, AcceptanceID: again.AcceptanceID}}))
	assert.Equal(t, []int{10}, storedRow(t, repo, character).Progress, "its own acceptance's save lands")
}
