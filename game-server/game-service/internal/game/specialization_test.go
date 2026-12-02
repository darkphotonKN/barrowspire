package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-8RZ51 §Change: A reset at the Confessor U26: a reset that takes the body
// from a specialization to none undoes the pick's one-off changes, FS-E1ZDG
// §B R8 run backwards. I-8RZ51-26.

// Acceptance "A Sellsword's parry max returns to 3, charges capped".
func TestReplacePassiveRanks_TheSellswordGoesBackToThree(t *testing.T) {
	tests := []struct {
		name        string
		charges     int
		wantCharges int
	}{
		{"at 5 charges, capped at 3", 5, 3},
		{"at 2 charges, kept", 2, 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newHubWorld()
			memberID := uuid.New()
			character := mercCharacter(passivetree.Ranks{"mercenary.t6b": 1})
			s.AddPlayer(memberID, character, "")
			body := delverEntity(t, s, memberID)
			require.Equal(t, 5, parryPoolOf(t, body).Max)
			parryPoolOf(t, body).Current = tt.charges

			require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}))

			pool := parryPoolOf(t, body)
			assert.Equal(t, Classes["mercenary"].Resource.Max, pool.Max)
			assert.Equal(t, tt.wantCharges, pool.Current)
			assert.Empty(t, systems.Specialization(body))
		})
	}
}

// Acceptance "A Berserker's max HP rises by its price, with current
// unchanged" (FS-E1ZDG §D R15–R17 run backwards).
func TestReplacePassiveRanks_TheBerserkersPriceIsGivenBack(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := berserkerAt(20)
	s.AddPlayer(memberID, character, "")
	gearTick(s)
	body := bodyHealth(t, delverEntity(t, s, memberID))
	maxBefore, currentBefore := body.MaxHealth, body.CurrentHealth

	require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}))
	gearTick(s)

	after := bodyHealth(t, delverEntity(t, s, memberID))
	assert.Equal(t, maxBefore+(378-253), after.MaxHealth, "the class body is whole again")
	assert.Equal(t, currentBefore, after.CurrentHealth, "current is not raised")
}

// A replace that keeps the specialization (a re-sent reset answering what is
// held now) is no loss: the Sellsword keeps 5.
func TestReplacePassiveRanks_KeepingTheSpecializationIsNoLoss(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := mercCharacter(passivetree.Ranks{"mercenary.t6b": 1, "mercenary.r1": 1})
	s.AddPlayer(memberID, character, "")
	body := delverEntity(t, s, memberID)
	parryPoolOf(t, body).Current = 4

	require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{"mercenary.t6b": 1}))

	assert.Equal(t, 5, parryPoolOf(t, body).Max)
	assert.Equal(t, 4, parryPoolOf(t, body).Current)
}
