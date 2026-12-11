package quest

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §H R61: the sample quests, cut to four at the browser check (owner,
// 2026-12-11): the Warden's floor and kill samples, and two town talks, the
// Gravedigger's story and the Herbwife's; the story and the kill sample's offer
// told over pages (R2, owner, 2026-12-11, at the browser check).
// I-VHYYH-3.

func TestLoad_ShippedDefinitions_AreTheSamples(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	assert.Equal(t, []string{"the_bell_at_night", "the_fever_broke", "the_first_stair", "thin_the_dead"}, ids(catalogue.All()))
	for _, d := range catalogue.All() {
		if d.ID == "the_bell_at_night" || d.ID == "the_fever_broke" {
			continue
		}
		assert.Equal(t, "warden", d.Giver, "the Warden gives every sample but the town folk's: %s", d.ID)
		assert.Equal(t, "warden", d.TurnIn, "and takes every one back: %s", d.ID)
	}

	story, _ := catalogue.Definition("the_bell_at_night")
	assert.Equal(t, "gravedigger", story.Giver)
	assert.Equal(t, "gravedigger", story.TurnIn, "the Gravedigger takes it back")
	assert.Equal(t, []Objective{{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "bellringer"}, Count: 1, Label: story.Objectives[0].Label, Line: story.Objectives[0].Line}}, story.Objectives)
	assert.Len(t, story.Objectives[0].Line, 3, "the Bellringer says his over three pages")
	assert.Len(t, story.Lines.Offer, 2, "the Gravedigger's offer runs over two pages")
	assert.Len(t, story.Lines.TurnIn, 2, "and his turn-in line over two")
	assert.NotEmpty(t, story.Lines.InProgress, "the story has an in-progress line at the Gravedigger")
	assert.Equal(t, Rewards{Gold: 75}, story.Rewards)
	assert.Empty(t, story.Prerequisites.Quests)

	kill, _ := catalogue.Definition("thin_the_dead")
	require.Len(t, kill.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, kill.Objectives[0].Kind)
	assert.Equal(t, map[string]string{facts.AttrPlace: facts.PlaceSpire}, kill.Objectives[0].Filter,
		"any monster in the Spire (owner, 2026-12-11, at the browser check)")
	assert.Equal(t, 15, kill.Objectives[0].Count)
	assert.Equal(t, 150, kill.Rewards.Gold)
	assert.Zero(t, kill.Rewards.Experience, "the samples give no experience")
	assert.Equal(t, []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000003", Name: "Superior Heal Potion", Quantity: 1}}, kill.Rewards.Items)
	assert.NotEmpty(t, kill.Lines.InProgress, "the kill sample has an in-progress line")
	assert.Len(t, kill.Lines.Offer, 2, "the Warden's offer of the kill sample runs over two pages")
	assert.Empty(t, kill.Prerequisites.Quests)

	for _, d := range catalogue.All() {
		assert.NotEmpty(t, d.Lines.Offer, d.ID)
		assert.NotEmpty(t, d.Lines.TurnIn, d.ID)
	}
}

// The one-conversation sample (owner, 2026-12-11): the Herbwife gives it, and
// the Cottar is both the talk and the turn-in, his line over three pages.
func TestLoad_ShippedDefinitions_TheFeverBroke_IsTheCottarsOwn(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	fever, ok := catalogue.Definition("the_fever_broke")
	require.True(t, ok)
	assert.Equal(t, "herbwife", fever.Giver)
	assert.Equal(t, "cottar", fever.TurnIn)
	require.Len(t, fever.Objectives, 1)
	assert.Equal(t, facts.KindNPCTalked, fever.Objectives[0].Kind)
	assert.Equal(t, map[string]string{facts.AttrNPC: "cottar"}, fever.Objectives[0].Filter)
	assert.Len(t, fever.Objectives[0].Line, 3, "the Cottar's line runs over three pages")
	assert.Equal(t, Rewards{Gold: 40}, fever.Rewards)
	assert.Empty(t, fever.Prerequisites.Quests)
}

// The floor sample (owner, 2026-12-11, at the browser check): the Warden's,
// passing the Spire's first floor once, gold only, open to every character.
func TestLoad_ShippedDefinitions_TheFirstStair_PassesTheFirstFloor(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	stair, ok := catalogue.Definition("the_first_stair")
	require.True(t, ok)
	assert.Equal(t, "warden", stair.Giver)
	assert.Equal(t, []Objective{{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "1"}, Count: 1, Label: stair.Objectives[0].Label}}, stair.Objectives)
	assert.Equal(t, Rewards{Gold: 75}, stair.Rewards)
	assert.Empty(t, stair.Prerequisites.Quests)
	assert.Len(t, stair.Lines.Offer, 2, "the Warden's offer runs over two pages")
	assert.NotEmpty(t, stair.Lines.InProgress)
	assert.Contains(t, stair.Description, "\n\nWhere: ", "the description ends with where")
}
