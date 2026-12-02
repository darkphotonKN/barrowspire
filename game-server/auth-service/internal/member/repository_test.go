package member_test

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/auth-service/internal/member"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The repository against real Postgres: the primary key's idempotency, the
// members foreign key and its cascade are properties no fake has. Opt-in: the
// DSN comes from authTestDSNEnv and the tests skip without it, so a plain
// `go test` never reaches for the database auth-service runs on. Each test
// gets a scratch schema built from the real up files, dropped afterwards
// (docs/db-tests-guide.md).
const authTestDSNEnv = "AUTH_TEST_DB_DSN"

// authScratchDB connects to a fresh schema holding every auth migration. The
// schema comes first on the search_path, so every table the files create is
// its own; public stays on the path for the uuid extension.
func authScratchDB(t *testing.T) *sqlx.DB {
	t.Helper()
	if testing.Short() {
		t.Skip("needs a database; skipped under -short")
	}
	dsn := os.Getenv(authTestDSNEnv)
	if dsn == "" {
		t.Skipf("set %s to a throwaway postgres the test may create a scratch schema in", authTestDSNEnv)
	}
	admin, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("no database reachable at %s: %v", authTestDSNEnv, err)
	}
	t.Cleanup(func() { _ = admin.Close() })

	// 000001 would install this in the scratch schema and it would go with it.
	_, err = admin.Exec(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public`)
	require.NoError(t, err)

	schema := "auth_test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	_, err = admin.Exec(`CREATE SCHEMA ` + schema)
	require.NoError(t, err)
	t.Cleanup(func() { _, _ = admin.Exec(`DROP SCHEMA ` + schema + ` CASCADE`) })

	separator := "?"
	if strings.Contains(dsn, "?") {
		separator = "&"
	}
	db, err := sqlx.Connect("postgres", dsn+separator+"search_path="+schema+",public")
	require.NoError(t, err)
	t.Cleanup(func() { _ = db.Close() })

	files, err := filepath.Glob("../../migrations/*.up.sql")
	require.NoError(t, err)
	require.NotEmpty(t, files)
	for _, file := range files { // Glob sorts, and the names are zero-padded
		sql, err := os.ReadFile(file)
		require.NoError(t, err)
		_, err = db.Exec(string(sql))
		require.NoError(t, err, file)
	}
	return db
}

func scratchMember(t *testing.T, db *sqlx.DB) uuid.UUID {
	t.Helper()
	id := uuid.New()
	_, err := db.Exec(`INSERT INTO members (id, name, email, password) VALUES ($1, $2, $3, $4)`,
		id, "Delver", fmt.Sprintf("%s@barrowspire.test", id), "hash")
	require.NoError(t, err)
	return id
}

func tutorialCardRows(t *testing.T, db *sqlx.DB, memberID uuid.UUID) int {
	t.Helper()
	var n int
	require.NoError(t, db.Get(&n, `SELECT count(*) FROM member_tutorial_cards WHERE member_id = $1`, memberID))
	return n
}

// R26: a second mark succeeds and keeps the first seen_at; the list answers
// each card once, and a member with none answers an empty list.
func TestRepository_MarkTutorialCardSeen_Again_KeepsFirstSeenAt(t *testing.T) {
	db := authScratchDB(t)
	repo := member.NewRepository(db)
	ctx := context.Background()
	memberID := scratchMember(t, db)

	none, err := repo.SeenTutorialCards(ctx, memberID)
	require.NoError(t, err)
	assert.NotNil(t, none)
	assert.Empty(t, none)

	require.NoError(t, repo.MarkTutorialCardSeen(ctx, memberID, "welcome"))
	var first time.Time
	require.NoError(t, db.Get(&first,
		`SELECT seen_at FROM member_tutorial_cards WHERE member_id = $1 AND card_id = 'welcome'`, memberID))

	require.NoError(t, repo.MarkTutorialCardSeen(ctx, memberID, "welcome"))
	require.NoError(t, repo.MarkTutorialCardSeen(ctx, memberID, "left_alt"))

	var again time.Time
	require.NoError(t, db.Get(&again,
		`SELECT seen_at FROM member_tutorial_cards WHERE member_id = $1 AND card_id = 'welcome'`, memberID))
	assert.True(t, first.Equal(again), "seen_at moved from %v to %v", first, again)

	seen, err := repo.SeenTutorialCards(ctx, memberID)
	require.NoError(t, err)
	assert.ElementsMatch(t, []string{"welcome", "left_alt"}, seen)
}

// R26: two marks racing for one card leave one row, and neither fails.
func TestRepository_MarkTutorialCardSeen_Racing_LeavesOneRow(t *testing.T) {
	db := authScratchDB(t)
	repo := member.NewRepository(db)
	memberID := scratchMember(t, db)

	const racers = 8
	errs := make(chan error, racers)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for range racers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			errs <- repo.MarkTutorialCardSeen(context.Background(), memberID, "welcome")
		}()
	}
	close(start)
	wg.Wait()
	close(errs)

	for err := range errs {
		assert.NoError(t, err)
	}
	assert.Equal(t, 1, tutorialCardRows(t, db, memberID))
}

// R28: a mark for a member no row has is NotFound, not a constraint violation
// (which the status interceptor would answer as InvalidArgument).
func TestRepository_MarkTutorialCardSeen_NoSuchMember_IsNotFound(t *testing.T) {
	db := authScratchDB(t)
	repo := member.NewRepository(db)

	err := repo.MarkTutorialCardSeen(context.Background(), uuid.New(), "welcome")

	assert.ErrorIs(t, err, commonconstants.ErrNotFound)
	assert.NotErrorIs(t, err, commonconstants.ErrConstraintViolation)
}

// ADR-0111 Consequences: a member deleted takes its rows with it.
func TestRepository_TutorialCards_MemberDeleted_RowsGo(t *testing.T) {
	db := authScratchDB(t)
	repo := member.NewRepository(db)
	ctx := context.Background()
	memberID := scratchMember(t, db)
	require.NoError(t, repo.MarkTutorialCardSeen(ctx, memberID, "welcome"))
	require.Equal(t, 1, tutorialCardRows(t, db, memberID))

	_, err := db.Exec(`DELETE FROM members WHERE id = $1`, memberID)
	require.NoError(t, err)

	assert.Zero(t, tutorialCardRows(t, db, memberID))
}
