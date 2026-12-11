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

// game-service starts with the seven samples in memory, validated against the
// game's own NPCs, archetypes, item templates and bag.
func TestLoadQuestCatalogue_ShippedDefinitions_LoadAgainstTheGame(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	assert.Equal(t, 7, catalogue.Len())
	for _, id := range []string{"a_word_with_the_confessor", "thin_the_dead", "come_back_alive", "the_bell_at_night", "the_fever_broke", "the_boars_in_the_barley", "the_first_stair"} {
		_, ok := catalogue.Definition(id)
		assert.True(t, ok, id)
	}
}

// The kill sample takes any monster killed in the Spire, on any floor, and
// none killed in a field: a higher level's floor draws a few kinds of many,
// so no one archetype is always there (owner, 2026-12-11, at the browser
// check). The escape sample requires it.
func TestLoadQuestCatalogue_KillSample_AnyMonsterInTheSpire(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	kill, ok := catalogue.Definition("thin_the_dead")
	require.True(t, ok)
	require.Len(t, kill.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, kill.Objectives[0].Kind)
	assert.Equal(t, map[string]string{facts.AttrPlace: facts.PlaceSpire}, kill.Objectives[0].Filter,
		"the Spire is its place, and it names no monster")

	escape, ok := catalogue.Definition("come_back_alive")
	require.True(t, ok)
	assert.Equal(t, []string{"thin_the_dead"}, escape.Prerequisites.Quests)
}

// A definition may name a kill's place as the Spire or any field the pod
// builds, and as nothing else (FS-VHYYH §A R6, §B R11).
func TestQuestKnown_Places_TheSpireAndEveryField(t *testing.T) {
	known, err := questKnown()
	require.NoError(t, err)

	want := []string{facts.PlaceSpire}
	for _, place := range game.FieldPlaces() {
		want = append(want, string(place.ID))
	}
	assert.ElementsMatch(t, want, known.Places)
	assert.Contains(t, known.Places, string(game.FieldGentleMeadows))
}

// The field sample counts only boars killed in the Gentle Meadows, the field
// the town's gate opens on, whose creatures include the boar; boars elsewhere
// do not count (owner, 2026-12-11, at the browser check).
func TestLoadQuestCatalogue_FieldSample_BoarsOfTheGentleMeadowsOnly(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	boars, ok := catalogue.Definition("the_boars_in_the_barley")
	require.True(t, ok)
	require.Len(t, boars.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, boars.Objectives[0].Kind)
	assert.Equal(t, map[string]string{
		facts.AttrMonster: string(components.MonsterArchetypeBoar),
		facts.AttrPlace:   string(game.FieldGentleMeadows),
	}, boars.Objectives[0].Filter)
	var meadows []components.MonsterArchetype
	for _, creature := range game.GentleMeadows().Creatures {
		meadows = append(meadows, creature.Archetype)
	}
	assert.Contains(t, meadows, components.MonsterArchetypeBoar)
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
