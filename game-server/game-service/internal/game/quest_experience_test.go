package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §F R46: a quest's experience shows on the live body without a
// reseat. I-VHYYH-10.

func bodyStats(t *testing.T, s *Session, memberID uuid.UUID) *components.StatsComponent {
	t.Helper()
	sc, ok := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeStats)
	require.True(t, ok)
	return sc.(*components.StatsComponent)
}

func freshWarrior() types.CharacterInPlay {
	return types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 1}
}

// What a grant added levels the body as a kill's experience does: the
// experience, the level and the growth of each level crossed.
func TestGainExperience_Added_LevelsTheBody(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := freshWarrior()
	s.AddPlayer(memberID, character, "")
	health, _ := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeHealth)
	maxBefore := health.(*components.HealthComponent).MaxHealth
	const added = 1000
	require.Greater(t, progression.LevelFor(added), int32(1), "the test's grant crosses a level")

	require.True(t, s.GainExperience(memberID, character.ID, added, added))

	stats := bodyStats(t, s, memberID)
	assert.Equal(t, added, stats.Experience)
	assert.Equal(t, int(progression.LevelFor(added)), stats.Level)
	assert.Greater(t, health.(*components.HealthComponent).MaxHealth, maxBefore, "each level crossed grows the body")
}

// A grant answered as already applied added nothing; the body is raised to
// what character-service holds when it is below it, and never lowered.
func TestGainExperience_NothingAdded_RaisedToWhatIsHeldNeverLowered(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := freshWarrior()
	s.AddPlayer(memberID, character, "")

	require.True(t, s.GainExperience(memberID, character.ID, 0, 300))
	assert.Equal(t, 300, bodyStats(t, s, memberID).Experience)

	require.True(t, s.GainExperience(memberID, character.ID, 0, 100))
	assert.Equal(t, 300, bodyStats(t, s, memberID).Experience, "never lowered")
}

// Only the body of that character, seated here, takes it.
func TestGainExperience_OnlyThatCharactersBody(t *testing.T) {
	s := newHubWorld()
	memberID := uuid.New()
	character := freshWarrior()
	s.AddPlayer(memberID, character, "")

	assert.False(t, s.GainExperience(memberID, uuid.New(), 300, 300), "another character")
	assert.False(t, s.GainExperience(uuid.New(), character.ID, 300, 300), "no body here")
	assert.Zero(t, bodyStats(t, s, memberID).Experience)
}
