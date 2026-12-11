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

// FS-VHYYH §A R1, R6; §H R61; FS-JSMBB §F R31–R33; FS-S7HGK §F R25–R27.
// I-VHYYH-3, I-JSMBB-6, I-S7HGK-6, I-S7HGK-7.

// game-service starts with the seven samples in memory (cut from seven to four
// at the browser check, then the story's second part; owner 2026-12-11; then
// the two quest-item samples, FS-JSMBB §F), and the notice board's six
// tier-one and six tier-two quests (FS-S7HGK §F R26, R27), validated against
// the game's own NPCs, archetypes, item templates and bag.
func TestLoadQuestCatalogue_ShippedDefinitions_LoadAgainstTheGame(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	assert.Equal(t, 19, catalogue.Len())
	for _, id := range []string{
		"thin_the_dead", "the_bell_at_night", "the_fever_broke", "the_first_stair", "who_held_the_rope", "the_sealed_letter", "hides_for_the_ploughman",
		"board_the_cottars_wolves", "board_boar_tusks_for_the_smith", "board_the_chandlers_parcel", "board_the_widowers_question", "board_past_the_first_floor", "board_the_drovers_wager",
		"board_a_marked_one", "board_the_third_floor", "board_bone_shards_for_the_pilgrim", "board_the_penitents_confession", "board_past_the_second_floor", "board_the_bellringers_debt",
	} {
		_, ok := catalogue.Definition(id)
		assert.True(t, ok, id)
	}
}

// The kill sample takes any monster killed in the Spire, on any floor, and
// none killed in a field: a higher level's floor draws a few kinds of many,
// so no one archetype is always there (owner, 2026-12-11, at the browser
// check).
func TestLoadQuestCatalogue_KillSample_AnyMonsterInTheSpire(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	kill, ok := catalogue.Definition("thin_the_dead")
	require.True(t, ok)
	require.Len(t, kill.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, kill.Objectives[0].Kind)
	assert.Equal(t, map[string]string{facts.AttrPlace: facts.PlaceSpire}, kill.Objectives[0].Filter,
		"the Spire is its place, and it names no monster")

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

// The collection sample's hides come only from boars killed in the Gentle
// Meadows, the field the town's gate opens on, whose creatures include the
// boar; boars elsewhere give none (FS-JSMBB §F R32).
func TestLoadQuestCatalogue_HidesSample_BoarsOfTheGentleMeadowsOnly(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	hides, ok := catalogue.Definition("hides_for_the_ploughman")
	require.True(t, ok)
	require.Len(t, hides.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, hides.Objectives[0].Kind)
	assert.Equal(t, map[string]string{
		facts.AttrMonster: string(components.MonsterArchetypeBoar),
		facts.AttrPlace:   string(game.FieldGentleMeadows),
	}, hides.Objectives[0].Filter)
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

// The board's tier-one hunt and collection take the Gentle Meadows' own
// creatures: wolves from its dens and boars from its herds, killed there and
// nowhere else (FS-S7HGK §F R25, R26).
func TestLoadQuestCatalogue_BoardTierOne_MeadowsWolvesAndBoars(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)

	meadows := game.GentleMeadows()
	herds := map[string]bool{}
	for _, creature := range meadows.Creatures {
		herds[string(creature.Archetype)] = true
	}
	layout, err := meadows.Layout.Layout()
	require.NoError(t, err)
	dens := map[string]bool{}
	for _, camp := range layout.Camps {
		for _, creature := range camp.Creatures {
			dens[string(creature.Archetype)] = true
		}
	}

	for id, want := range map[string]struct {
		monster components.MonsterArchetype
		among   map[string]bool
	}{
		"board_the_cottars_wolves":       {monster: components.MonsterArchetypeWolf, among: dens},
		"board_boar_tusks_for_the_smith": {monster: components.MonsterArchetypeBoar, among: herds},
	} {
		d, ok := catalogue.Definition(id)
		require.True(t, ok, id)
		require.Len(t, d.Objectives, 1, id)
		assert.Equal(t, map[string]string{
			facts.AttrMonster: string(want.monster),
			facts.AttrPlace:   string(game.FieldGentleMeadows),
		}, d.Objectives[0].Filter, id)
		assert.True(t, want.among[string(want.monster)], "%s: the Meadows hold its %s", id, want.monster)
	}
}

// The board's tier two works the Spire's floors and the town: its hunts, its
// collection and the Bellringer's debt kill in the Spire, on floors 2 and 3
// where they name one, which every run holds (spireHeightOdds, held to 3 and
// up by game's own tests), an elite on floor 2 rolled as on every floor
// (eliteChance); the climb passes floor 2; the confession goes to the
// Confessor and the debt starts with the Bellringer, both of the town
// (FS-S7HGK §F R25, R27).
func TestLoadQuestCatalogue_BoardTierTwo_SpireFloorsAndTownFolk(t *testing.T) {
	catalogue, err := loadQuestCatalogue()
	require.NoError(t, err)
	known, err := questKnown()
	require.NoError(t, err)

	spire := map[string]map[string]string{
		"board_a_marked_one":                {facts.AttrPlace: facts.PlaceSpire, facts.AttrFloor: "2", facts.AttrElite: "true"},
		"board_the_third_floor":             {facts.AttrPlace: facts.PlaceSpire, facts.AttrFloor: "3"},
		"board_bone_shards_for_the_pilgrim": {facts.AttrPlace: facts.PlaceSpire},
		"board_the_bellringers_debt":        {facts.AttrPlace: facts.PlaceSpire, facts.AttrFloor: "2"},
	}
	for id, want := range spire {
		d, ok := catalogue.Definition(id)
		require.True(t, ok, id)
		kill := d.Objectives[len(d.Objectives)-1]
		assert.Equal(t, facts.KindMonsterKilled, kill.Kind, id)
		assert.Equal(t, want, kill.Filter, id)
	}
	assert.Contains(t, known.Places, facts.PlaceSpire)
	assert.Positive(t, game.EliteChanceBase, "an elite rolls on every floor, the second included")
	assert.GreaterOrEqual(t, game.EliteChancePerFloor, 0.0)

	climb, ok := catalogue.Definition("board_past_the_second_floor")
	require.True(t, ok)
	assert.Equal(t, map[string]string{facts.AttrFloor: "2"}, climb.Objectives[0].Filter)

	residents := map[string]bool{}
	for _, id := range known.NPCs {
		residents[id] = true
	}
	for id, npcs := range map[string][]string{
		"board_a_marked_one":                {},
		"board_the_third_floor":             {"gravedigger"},
		"board_bone_shards_for_the_pilgrim": {"pilgrim"},
		"board_the_penitents_confession":    {"penitent", "confessor"},
		"board_past_the_second_floor":       {"veteran"},
		"board_the_bellringers_debt":        {"bellringer"},
	} {
		for _, npc := range npcs {
			assert.True(t, residents[npc], "%s names %s, a townsperson", id, npc)
		}
	}
}
