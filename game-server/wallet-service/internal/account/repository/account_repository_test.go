package repository

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/domain/account"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FindByBidID is plain SQL, so a fake cannot say anything about it. These run
// against wallet's real database, defaulting to the local compose values the
// same way the usecase integration tests do, and skip when it is unreachable.
func walletDB(t *testing.T) *sqlx.DB {
	t.Helper()

	get := func(k, fallback string) string {
		if v := os.Getenv(k); v != "" {
			return v
		}
		return fallback
	}
	dsn := fmt.Sprintf("postgres://%s:%s@%s:%s/%s?sslmode=disable",
		get("DB_USER", "user"), get("DB_PASSWORD", "password"),
		get("DB_HOST", "localhost"), get("DB_PORT", "5225"),
		get("DB_NAME", "barrowspire_wallet_service_db"))

	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("wallet database unreachable, skipping integration test: %v", err)
	}
	t.Cleanup(func() { db.Close() })
	return db
}

// seedAccountWithHold writes an account and one reserved hold straight to the
// tables, bypassing PlaceHold, so this test depends only on the query under test.
func seedAccountWithHold(t *testing.T, db *sqlx.DB, bidID uuid.UUID) uuid.UUID {
	t.Helper()

	accountID := uuid.New()
	now := time.Now()

	_, err := db.Exec(`INSERT INTO accounts (id, member_id, gold, version, created_at, updated_at)
		VALUES ($1, $2, 1000, 0, $3, $3)`, accountID, uuid.New(), now)
	require.NoError(t, err)

	_, err = db.Exec(`INSERT INTO wallet_holds (id, account_id, bid_id, status, amount, expired_at, created_at, updated_at)
		VALUES ($1, $2, $3, 'RESERVED', 300, $4, $5, $5)`, uuid.New(), accountID, bidID, now.Add(time.Hour), now)
	require.NoError(t, err)

	// best effort: a failed cleanup leaves a stray row, never a wrong result
	t.Cleanup(func() {
		_, _ = db.Exec(`DELETE FROM wallet_holds WHERE account_id = $1`, accountID)
		_, _ = db.Exec(`DELETE FROM accounts WHERE id = $1`, accountID)
	})

	return accountID
}

func TestFindByBidID_LoadsTheAccountHoldingTheBid(t *testing.T) {
	db := walletDB(t)
	bidID := uuid.New()
	accountID := seedAccountWithHold(t, db, bidID)

	acc, err := NewAccountRepository(db).FindByBidID(context.Background(), bidID)

	require.NoError(t, err)
	snap := acc.Snapshot()
	assert.Equal(t, accountID, snap.ID)
	require.Len(t, snap.WalletHolds, 1)
	assert.Equal(t, bidID, snap.WalletHolds[0].BidID)
}

func TestFindByBidID_UnknownBid_IsNotFound(t *testing.T) {
	db := walletDB(t)

	_, err := NewAccountRepository(db).FindByBidID(context.Background(), uuid.New())

	assert.ErrorIs(t, err, commonconstants.ErrNotFound)
}

// --- opt-in database tests on a throwaway schema ---

// These build wallet's tables from the migration files in a scratch schema, so
// they can run the migrations themselves and never share rows with a dev
// database. The DSN is supplied by the caller; without it they skip.
const (
	scratchDSNEnv  = "WALLET_TEST_DB_DSN"
	scratchSchema  = "account_repository_test"
	migrationsGlob = "../../../migrations/*.sql"
)

// scratchDB answers a connection whose search_path is a fresh scratch schema,
// dropped when the test ends. No migration has been applied yet.
func scratchDB(t *testing.T) *sqlx.DB {
	t.Helper()

	if testing.Short() {
		t.Skip("needs a database; skipped under -short")
	}
	dsn := os.Getenv(scratchDSNEnv)
	if dsn == "" {
		t.Skipf("set %s to a postgres the test may create a throwaway schema in", scratchDSNEnv)
	}

	admin, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Skipf("no database reachable at %s: %v", scratchDSNEnv, err)
	}
	defer func() { _ = admin.Close() }()

	_, err = admin.Exec(`DROP SCHEMA IF EXISTS ` + scratchSchema + ` CASCADE`)
	require.NoError(t, err)
	_, err = admin.Exec(`CREATE SCHEMA ` + scratchSchema)
	require.NoError(t, err)

	separator := "?"
	if strings.Contains(dsn, "?") {
		separator = "&"
	}
	db, err := sqlx.Connect("postgres", dsn+separator+"search_path="+scratchSchema)
	require.NoError(t, err)

	t.Cleanup(func() {
		_ = db.Close()
		cleanup, err := sqlx.Connect("postgres", dsn)
		if err != nil {
			return
		}
		defer func() { _ = cleanup.Close() }()
		_, _ = cleanup.Exec(`DROP SCHEMA IF EXISTS ` + scratchSchema + ` CASCADE`)
	})

	return db
}

// migrate applies every migration file of the given direction whose version
// lies in [from, to], in version order (descending for down).
func migrate(t *testing.T, db *sqlx.DB, direction string, from, to int) {
	t.Helper()

	files, err := filepath.Glob(migrationsGlob)
	require.NoError(t, err)
	require.NotEmpty(t, files, "no migrations found at %s", migrationsGlob)
	sort.Strings(files)
	if direction == "down" {
		sort.Sort(sort.Reverse(sort.StringSlice(files)))
	}

	suffix := "." + direction + ".sql"
	for _, f := range files {
		name := filepath.Base(f)
		if !strings.HasSuffix(name, suffix) {
			continue
		}
		var version int
		_, err := fmt.Sscanf(name, "%06d_", &version)
		require.NoError(t, err, "migration %s has no version", name)
		if version < from || version > to {
			continue
		}
		ddl, err := os.ReadFile(f)
		require.NoError(t, err)
		_, err = db.Exec(string(ddl))
		require.NoError(t, err, "applying %s", name)
	}
}

// Migration 000010 (FS-T60CR §D R20): an account that existed before it reads
// diamonds 0 and fulgurite 0, the columns refuse a negative value, and the down
// file drops both.
func TestGemBalancesMigration_UpDefaultsToZeroAndRefusesNegative_DownDrops(t *testing.T) {
	db := scratchDB(t)
	migrate(t, db, "up", 1, 9)

	accountID := uuid.New()
	_, err := db.Exec(`INSERT INTO accounts (id, member_id, gold) VALUES ($1, $2, 40)`, accountID, uuid.New())
	require.NoError(t, err)

	migrate(t, db, "up", 10, 10)

	var gems struct {
		Diamonds  int `db:"diamonds"`
		Fulgurite int `db:"fulgurite"`
	}
	require.NoError(t, db.Get(&gems, `SELECT diamonds, fulgurite FROM accounts WHERE id = $1`, accountID))
	assert.Zero(t, gems.Diamonds)
	assert.Zero(t, gems.Fulgurite)

	for _, column := range []string{"diamonds", "fulgurite"} {
		_, err = db.Exec(`UPDATE accounts SET `+column+` = -1 WHERE id = $1`, accountID)
		assert.Error(t, err, "%s refuses a negative value", column)
	}

	migrate(t, db, "down", 10, 10)

	var columns int
	require.NoError(t, db.Get(&columns, `SELECT count(*) FROM information_schema.columns
		WHERE table_schema = current_schema() AND table_name = 'accounts'
		AND column_name IN ('diamonds', 'fulgurite')`))
	assert.Zero(t, columns)
}

// The escape credit's save (FS-T60CR §D R22): gold and gems land in one save
// under the version check, a gems-only credit included, and load back.
func TestSave_EscapeCredit_PersistsGoldAndGems(t *testing.T) {
	for _, tt := range []struct {
		name                      string
		gold, diamonds, fulgurite int
	}{
		{"gold and gems", 25, 1, 1},
		{"gems only", 0, 2, 0},
	} {
		t.Run(tt.name, func(t *testing.T) {
			db := scratchDB(t)
			migrate(t, db, "up", 1, 10)
			repo := NewAccountRepository(db)
			ctx := context.Background()

			memberID := uuid.New()
			born, err := account.NewAccount(memberID)
			require.NoError(t, err)
			require.NoError(t, repo.Insert(ctx, born))

			acc, err := repo.FindByMemberID(ctx, memberID)
			require.NoError(t, err)
			before := acc.Snapshot()
			assert.Zero(t, before.Diamonds)
			assert.Zero(t, before.Fulgurite)

			require.NoError(t, acc.CreditEscape(tt.gold, tt.diamonds, tt.fulgurite, time.Now()))
			require.NoError(t, repo.Save(ctx, acc, before))

			reloaded, err := repo.FindByMemberID(ctx, memberID)
			require.NoError(t, err)
			snap := reloaded.Snapshot()
			assert.Equal(t, tt.gold, snap.Gold)
			assert.Equal(t, tt.diamonds, snap.Diamonds)
			assert.Equal(t, tt.fulgurite, snap.Fulgurite)
			assert.Equal(t, before.Version+1, snap.Version)

			// the same credit replayed on the stale snapshot loses the race
			require.NoError(t, acc.CreditEscape(tt.gold, tt.diamonds, tt.fulgurite, time.Now()))
			assert.ErrorIs(t, repo.Save(ctx, acc, before), account.ErrConcurrentModification)
		})
	}
}
