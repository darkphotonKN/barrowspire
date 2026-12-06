package lootlockout_test

import (
	"context"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/lootlockout"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/testutil"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// ADR-0119; FS-RSRDG §Change: Tomb loot 2026-12-06 TL5, TL6. One key per (character, field,
// container), loot:lock:<character>:<field>:<container>, claimed with SET NX PX.

// A first claim takes the lockout for its whole duration; a second, while it runs, is refused with
// the time left.
func TestClaim_SecondWhileHeld_RefusedWithTimeLeft(t *testing.T) {
	client, mini := testutil.NewRedis(t)
	locks := lootlockout.NewRedis(client)
	character := uuid.New()
	ctx := context.Background()

	claimed, _, err := locks.Claim(ctx, character, "tomb_veiled_queen", "west_chamber_urn", 15*time.Minute)
	require.NoError(t, err)
	assert.True(t, claimed)
	assert.Equal(t, 15*time.Minute, mini.TTL("loot:lock:"+character.String()+":tomb_veiled_queen:west_chamber_urn"))

	mini.FastForward(5 * time.Minute)
	claimed, left, err := locks.Claim(ctx, character, "tomb_veiled_queen", "west_chamber_urn", 15*time.Minute)
	require.NoError(t, err)
	assert.False(t, claimed)
	assert.Equal(t, 10*time.Minute, left)
}

// The key is the character's, the field's and the container's: another of any of them claims its
// own; once the lockout lapses the same one claims again.
func TestClaim_KeyedByCharacterFieldAndContainer(t *testing.T) {
	client, mini := testutil.NewRedis(t)
	locks := lootlockout.NewRedis(client)
	character := uuid.New()
	ctx := context.Background()
	claim := func(c uuid.UUID, field, container string) bool {
		t.Helper()
		claimed, _, err := locks.Claim(ctx, c, field, container, time.Minute)
		require.NoError(t, err)
		return claimed
	}

	require.True(t, claim(character, "tomb_veiled_queen", "west_chamber_urn"))
	assert.True(t, claim(uuid.New(), "tomb_veiled_queen", "west_chamber_urn"), "another character")
	assert.True(t, claim(character, "tomb_nine_kings_1", "west_chamber_urn"), "another field")
	assert.True(t, claim(character, "tomb_veiled_queen", "west_chamber_sarcophagus"), "another container")

	mini.FastForward(time.Minute)
	assert.True(t, claim(character, "tomb_veiled_queen", "west_chamber_urn"), "after the lockout")
}

// Left reads each container's lockout for the character in the order asked: the time left where
// one runs, zero where none does.
func TestLeft_ReadsEachContainersTimeLeft(t *testing.T) {
	client, _ := testutil.NewRedis(t)
	locks := lootlockout.NewRedis(client)
	character := uuid.New()
	ctx := context.Background()
	_, _, err := locks.Claim(ctx, character, "tomb_veiled_queen", "b", 30*time.Minute)
	require.NoError(t, err)

	left, err := locks.Left(ctx, character, "tomb_veiled_queen", []string{"a", "b"})
	require.NoError(t, err)
	assert.Equal(t, []time.Duration{0, 30 * time.Minute}, left)

	none, err := locks.Left(ctx, character, "tomb_veiled_queen", nil)
	require.NoError(t, err)
	assert.Empty(t, none)
}

// A store that cannot answer is an error, never a claim (fail closed).
func TestClaim_StoreAway_IsAnError(t *testing.T) {
	client, mini := testutil.NewRedis(t)
	locks := lootlockout.NewRedis(client)
	mini.Close()

	claimed, _, err := locks.Claim(context.Background(), uuid.New(), "tomb_veiled_queen", "a", time.Minute)
	assert.Error(t, err)
	assert.False(t, claimed)
}
