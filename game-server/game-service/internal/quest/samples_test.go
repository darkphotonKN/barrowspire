package quest

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §H R61: the three sample quests, all the Warden's. I-VHYYH-3.

func TestLoad_ShippedDefinitions_AreTheThreeWardenSamples(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	assert.Equal(t, []string{"a_word_with_the_confessor", "come_back_alive", "thin_the_dead"}, ids(catalogue.All()))
	for _, d := range catalogue.All() {
		assert.Equal(t, "warden", d.Giver, "the Warden gives every sample: %s", d.ID)
		assert.Equal(t, "warden", d.TurnIn, "and takes every one back: %s", d.ID)
	}

	talk, _ := catalogue.Definition("a_word_with_the_confessor")
	assert.Equal(t, []Objective{{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "confessor"}, Count: 1, Label: talk.Objectives[0].Label, Line: talk.Objectives[0].Line}}, talk.Objectives)
	assert.NotEmpty(t, talk.Objectives[0].Line, "the Confessor has something to say about the talk sample")
	assert.NotEmpty(t, talk.Lines.InProgress, "the talk sample has an in-progress line at the Elder")
	assert.Equal(t, Rewards{Gold: 50, Experience: 100}, talk.Rewards)
	assert.Empty(t, talk.Prerequisites.Quests)

	kill, _ := catalogue.Definition("thin_the_dead")
	require.Len(t, kill.Objectives, 1)
	assert.Equal(t, facts.KindMonsterKilled, kill.Objectives[0].Kind)
	assert.Equal(t, map[string]string{facts.AttrMonster: "bone_archer"}, kill.Objectives[0].Filter)
	assert.Equal(t, 10, kill.Objectives[0].Count)
	assert.Equal(t, 150, kill.Rewards.Gold)
	assert.Equal(t, 300, kill.Rewards.Experience)
	assert.Equal(t, []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000003", Name: "Superior Heal Potion", Quantity: 1}}, kill.Rewards.Items)
	assert.NotEmpty(t, kill.Lines.InProgress, "the kill sample has an in-progress line")

	escape, _ := catalogue.Definition("come_back_alive")
	assert.Equal(t, []string{"thin_the_dead"}, escape.Prerequisites.Quests, "the escape sample requires the kill sample")
	assert.Equal(t, []Objective{{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: escape.Objectives[0].Label}}, escape.Objectives)
	assert.Equal(t, Rewards{Gold: 200, Experience: 400}, escape.Rewards)

	for _, d := range catalogue.All() {
		assert.NotEmpty(t, d.Lines.Offer, d.ID)
		assert.NotEmpty(t, d.Lines.TurnIn, d.ID)
	}
}
