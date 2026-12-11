package config

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/game"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §A R1, R6; §H R61. I-VHYYH-3.

// game-service starts with the five samples in memory, validated against the
// game's own NPCs, archetypes, item templates and bag.
func TestLoadQuestCatalogue_ShippedDefinitions_LoadAgainstTheGame(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	assert.Equal(t, 5, catalogue.Len())
	for _, id := range []string{"a_word_with_the_confessor", "thin_the_dead", "come_back_alive", "the_bell_at_night", "the_fever_broke"} {
		_, ok := catalogue.Definition(id)
		assert.True(t, ok, id)
	}
}

// The kill sample names an archetype a new character meets on the Spire's
// first floor; the escape sample requires it.
func TestLoadQuestCatalogue_KillSample_OnTheSpiresFirstFloor(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	kill, ok := catalogue.Definition("thin_the_dead")
	require.True(t, ok)
	require.Len(t, kill.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, kill.Objectives[0].Kind)
	monster := components.MonsterArchetype(kill.Objectives[0].Filter[facts.AttrMonster])
	assert.Contains(t, game.SpireFirstFloorArchetypes(), monster)

	escape, ok := catalogue.Definition("come_back_alive")
	require.True(t, ok)
	assert.Equal(t, []string{"thin_the_dead"}, escape.Prerequisites.Quests)
}

// Every item template a quest may grant is a template id, named as the game
// names it where the game finds it by name.
func TestQuestItemTemplates_FixedIDsNamedAsTheGameNamesThem(t *testing.T) {
	for id := range questItemTemplates {
		_, err := uuid.Parse(id)
		assert.NoError(t, err, id)
	}
	assert.Equal(t, types.AntidoteName, questItemTemplates["aa900000-0000-0000-0000-000000000001"])
	assert.Equal(t, types.RestoringDraughtName, questItemTemplates["aa900000-0000-0000-0000-000000000002"])
}
