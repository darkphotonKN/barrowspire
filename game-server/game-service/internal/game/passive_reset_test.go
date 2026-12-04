package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-8RZ51 §Change: A reset at the Confessor U26: a reset in town replaces the
// HUB world body's ranks, never merges them, and every bonus the tree added
// comes off at once. I-8RZ51-26.

// vitalityThrice is a warrior holding three Vitality nodes, +15 max HP (V16).
var vitalityThrice = passivetree.Ranks{"warrior.r1": 1, "warrior.ua2": 1, "warrior.m1": 1}

// Acceptance "The record's ranks are replaced, not merged", on the body.
func TestReplacePassiveRanks_ReplacesNeverMerges(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := rankedWarrior(passivetree.Ranks{"warrior.r1": 1, "warrior.r2": 1, "warrior.ua1": 1})
	s.AddPlayer(memberID, character, "")

	require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}))

	assert.Empty(t, systems.PassiveRanks(delverEntity(t, s, memberID)))
}

// Only the body of the character reset, in the HUB world (R24).
func TestReplacePassiveRanks_OnlyThatCharactersBodyInTown(t *testing.T) {
	held := passivetree.Ranks{"warrior.r1": 1}

	s := newHubWorld()
	memberID := uuid.New()
	character := rankedWarrior(held)
	s.AddPlayer(memberID, character, "")
	assert.False(t, s.ReplacePassiveRanks(memberID, uuid.New(), passivetree.Ranks{}), "another character")
	assert.False(t, s.ReplacePassiveRanks(uuid.New(), character.ID, passivetree.Ranks{}), "no body here")
	assert.Equal(t, held, systems.PassiveRanks(delverEntity(t, s, memberID)))

	run := newPassiveWorld()
	run.AddPlayer(memberID, character, "")
	assert.False(t, run.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}), "a run")
	assert.Equal(t, held, systems.PassiveRanks(delverEntity(t, run, memberID)))
}

// Acceptance "with Vitality ×3 (+15 max HP) at full HP, max and current both
// fall by 15; wounded, it stays where it is; HP never ends below 1".
func TestReplacePassiveRanks_TheMaxFallsAndCapsCurrent(t *testing.T) {
	reset := func(t *testing.T, wound func(maxHP int) int) (maxBefore, currentBefore, maxAfter, currentAfter int) {
		s := newHubWorld()
		memberID := uuid.New()
		character := rankedWarrior(vitalityThrice)
		s.AddPlayer(memberID, character, "")
		gearTick(s)
		body := bodyHealth(t, delverEntity(t, s, memberID))
		body.CurrentHealth = wound(body.MaxHealth)
		maxBefore, currentBefore = body.MaxHealth, body.CurrentHealth

		require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}))
		gearTick(s)
		after := bodyHealth(t, delverEntity(t, s, memberID))
		return maxBefore, currentBefore, after.MaxHealth, after.CurrentHealth
	}

	t.Run("at full, both fall by 15", func(t *testing.T) {
		maxBefore, _, maxAfter, currentAfter := reset(t, func(maxHP int) int { return maxHP })
		assert.Equal(t, maxBefore-15, maxAfter)
		assert.Equal(t, maxAfter, currentAfter, "a full bar stays full")
	})

	t.Run("wounded below the new max, kept", func(t *testing.T) {
		_, _, maxAfter, currentAfter := reset(t, func(int) int { return 10 })
		assert.Equal(t, 10, currentAfter, "nobody is wounded by a reset")
		assert.Greater(t, maxAfter, currentAfter)
	})

	t.Run("between the new max and the old, capped at the new", func(t *testing.T) {
		_, _, maxAfter, currentAfter := reset(t, func(maxHP int) int { return maxHP - 5 })
		assert.Equal(t, maxAfter, currentAfter)
	})

	t.Run("at 1, stays at 1", func(t *testing.T) {
		_, _, _, currentAfter := reset(t, func(int) int { return 1 })
		assert.Equal(t, 1, currentAfter)
	})
}

// Every bonus the tree added comes off: a resource max the tree raised falls
// with the rest, its current capped and never lowered further.
func TestReplacePassiveRanks_TheManaMaxFallsToo(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := rankedCharacter("mage", passivetree.Ranks{"mage.t2b": 3})
	s.AddPlayer(memberID, character, "")
	pool := bodyPool(t, delverEntity(t, s, memberID))
	raised := pool.Max
	bare := newHubWorld()
	bare.AddPlayer(memberID, rankedCharacter("mage", nil), "")
	own := bodyPool(t, delverEntity(t, bare, memberID)).Max
	require.Greater(t, raised, own, "Deep Well raised the max")
	pool.Current = 5

	require.True(t, s.ReplacePassiveRanks(memberID, character.ID, passivetree.Ranks{}))

	pool = bodyPool(t, delverEntity(t, s, memberID))
	assert.Equal(t, own, pool.Max)
	assert.Equal(t, 5, pool.Current)
}

// §Change: Reset price by points spent P4: the ranks a reset is priced on are
// the HUB world body's, the ranks its frame sends, read the one way the
// serializer reads them (systems.PassiveRanks); the level beside them is the
// body's (systems.Level), for the log line.
func TestSeatedTree_IsTheTownBodysRanksAndLevel(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	held := passivetree.Ranks{"warrior.r1": 1, "warrior.r2": 1}
	character := rankedWarrior(held)
	character.Level = 7
	s.AddPlayer(memberID, character, "")

	ranks, level, seated := s.SeatedTree(memberID, character.ID)

	assert.True(t, seated)
	assert.Equal(t, held, ranks)
	assert.Equal(t, systems.PassiveRanks(delverEntity(t, s, memberID)), ranks)
	assert.Equal(t, 7, level)
	assert.Equal(t, systems.Level(delverEntity(t, s, memberID)), level)
	_, _, seated = s.SeatedTree(memberID, uuid.New())
	assert.False(t, seated, "another character")
	_, _, seated = s.SeatedTree(uuid.New(), character.ID)
	assert.False(t, seated, "no body here")
}
