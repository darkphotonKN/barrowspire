package query

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// The balance read carries the gem balances beside gold (FS-T60CR §D R23), and
// an account with no RESERVED hold still answers its row: the LEFT JOIN stands.
func TestGetAccountQuery_ReturnsGemBalances(t *testing.T) {
	db := holdsDB(t)
	q := NewGetAccountQuery(db)
	now := time.Now()

	for _, tt := range []struct {
		name     string
		withHold bool
	}{
		{"hold-less account", false},
		{"account with a reserved hold", true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			accountID, memberID := uuid.New(), uuid.New()
			_, err := db.Exec(`INSERT INTO accounts (id, member_id, gold, diamonds, fulgurite, version, created_at, updated_at)
				VALUES ($1, $2, 500, 3, 1, 0, $3, $3)`, accountID, memberID, now)
			require.NoError(t, err)
			if tt.withHold {
				_, err = db.Exec(`INSERT INTO wallet_holds (id, account_id, bid_id, status, amount, expired_at, created_at, updated_at)
					VALUES ($1, $2, $3, 'RESERVED', 200, $4, $5, $5)`, uuid.New(), accountID, uuid.New(), now.Add(time.Hour), now)
				require.NoError(t, err)
			}

			res, err := q.Execute(context.Background(), memberID)

			require.NoError(t, err)
			assert.Equal(t, 500, res.Gold)
			assert.Equal(t, 3, res.Diamonds)
			assert.Equal(t, 1, res.Fulgurite)
		})
	}
}
