package quest

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §H R61: the sample quests, cut to four at the browser check (owner,
// 2026-12-11): the Warden's floor and kill samples, and two town talks, the
// Gravedigger's story and the Herbwife's; then the story's second part, Who
// Held the Rope; the story and the kill sample's offer told over pages (R2,
// owner, 2026-12-11, at the browser check). Every objective has its objective
// note (R4). Then the two quest-item samples, the Herbwife's sealed letter and
// the Ploughman's boar hides (FS-JSMBB §F R31–R33). Then the notice board's
// tier one, six board quests (FS-S7HGK §F R25, R26, R28), and its tier two,
// six more (R27, R28); then its weekly pool, three per tier (§Change X24–X27).
// I-VHYYH-3, I-JSMBB-6, I-S7HGK-6, I-S7HGK-7, I-S7HGK-16.

func TestLoad_ShippedDefinitions_AreTheSamples(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	assert.Equal(t, []string{
		"board_a_marked_one", "board_boar_tusks_for_the_smith", "board_bone_shards_for_the_pilgrim",
		"board_past_the_first_floor", "board_past_the_second_floor", "board_the_bellringers_debt",
		"board_the_chandlers_parcel", "board_the_cottars_wolves", "board_the_drovers_wager",
		"board_the_penitents_confession", "board_the_third_floor", "board_the_widowers_question",
		"board_weekly_ash_for_the_confessor", "board_weekly_bristle_for_the_goodwife", "board_weekly_fifty_on_the_third_floor",
		"board_weekly_the_alewifes_feast", "board_weekly_three_times_past_the_third", "board_weekly_wolves_at_the_fold",
		"hides_for_the_ploughman", "the_bell_at_night", "the_fever_broke", "the_first_stair", "the_sealed_letter", "thin_the_dead", "who_held_the_rope",
	}, ids(catalogue.All()))
	for _, d := range catalogue.All() {
		switch d.ID {
		case "the_bell_at_night", "the_fever_broke", "who_held_the_rope", "the_sealed_letter", "hides_for_the_ploughman":
			continue
		}
		if d.IsBoardQuest() {
			continue
		}
		assert.Equal(t, "warden", d.Giver, "the Warden gives every sample but the town folk's: %s", d.ID)
		assert.Equal(t, "warden", d.TurnIn, "and takes every one back: %s", d.ID)
	}

	story, _ := catalogue.Definition("the_bell_at_night")
	assert.Equal(t, "gravedigger", story.Giver)
	assert.Equal(t, "gravedigger", story.TurnIn, "the Gravedigger takes it back")
	assert.Equal(t, []Objective{{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "bellringer"}, Count: 1, Label: story.Objectives[0].Label, Line: story.Objectives[0].Line, Note: story.Objectives[0].Note}}, story.Objectives)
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
		for _, o := range d.Objectives {
			assert.NotEmpty(t, o.Note, "every objective has its objective note: %s", d.ID)
		}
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
	assert.Equal(t, []Objective{{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "1"}, Count: 1, Label: stair.Objectives[0].Label, Note: stair.Objectives[0].Note}}, stair.Objectives)
	assert.Equal(t, Rewards{Gold: 75}, stair.Rewards)
	assert.Empty(t, stair.Prerequisites.Quests)
	assert.Len(t, stair.Lines.Offer, 2, "the Warden's offer runs over two pages")
	assert.NotEmpty(t, stair.Lines.InProgress)
	assert.Contains(t, stair.Description, "\n\nWhere: ", "the description ends with where")
}

// The story's second part (owner, 2026-12-11, at the browser check): it
// follows The Bell at Night and is done in order, a step at a time: the
// Pilgrim, then the Confessor, then the Spire's first floor; each step with its
// objective note; turned in to the Bellringer, not its giver.
func TestLoad_ShippedDefinitions_WhoHeldTheRope_FollowsTheBellInOrder(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	rope, ok := catalogue.Definition("who_held_the_rope")
	require.True(t, ok)
	assert.Equal(t, "gravedigger", rope.Giver)
	assert.Equal(t, "bellringer", rope.TurnIn)
	assert.Equal(t, Prerequisites{Quests: []string{"the_bell_at_night"}, MinLevel: 5}, rope.Prerequisites)
	assert.True(t, rope.InOrder, "done a step at a time")
	require.Len(t, rope.Objectives, 3)
	for i, npc := range []string{"pilgrim", "confessor"} {
		assert.Equal(t, facts.KindNPCTalked, rope.Objectives[i].Kind)
		assert.Equal(t, map[string]string{facts.AttrNPC: npc}, rope.Objectives[i].Filter)
		assert.Len(t, rope.Objectives[i].Line, 3, npc)
	}
	assert.Equal(t, facts.KindMonsterKilled, rope.Objectives[2].Kind)
	assert.Equal(t, map[string]string{facts.AttrPlace: facts.PlaceSpire, facts.AttrFloor: "1"}, rope.Objectives[2].Filter)
	assert.Contains(t, rope.Objectives[1].Note, "\n\nWhere: ", "the step before the kills says where")
	for _, o := range rope.Objectives {
		assert.NotEmpty(t, o.Note)
	}
	assert.Equal(t, 100, rope.Rewards.Gold)
	assert.Equal(t, []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000002", Name: "Restoring Draught", Quantity: 1}}, rope.Rewards.Items)
	assert.NotEmpty(t, rope.Lines.InProgress, "the Bellringer has words while it is in progress")
}

// The delivery sample (FS-JSMBB §F R31): the Herbwife gives a Sealed Letter
// for the Confessor; its one step, the talk with the Confessor, is the step
// that delivers it, and the return to the Herbwife is the turn-in, as the
// story's return to the Gravedigger is. Gold, an in-progress line, and the
// step's objective note saying where next.
func TestLoad_ShippedDefinitions_TheSealedLetter_DeliveredToTheConfessor(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	letter, ok := catalogue.Definition("the_sealed_letter")
	require.True(t, ok)
	assert.Equal(t, "herbwife", letter.Giver)
	assert.Equal(t, "herbwife", letter.TurnIn, "the Herbwife takes it back")
	assert.False(t, letter.InOrder, "one step: no order to keep")
	require.Len(t, letter.QuestItems, 1)
	assert.Equal(t, "letter", letter.QuestItems[0].ID)
	assert.Equal(t, "Sealed Letter", letter.QuestItems[0].Name)
	assert.Equal(t, "scroll", letter.QuestItems[0].Icon)
	assert.NotEmpty(t, letter.QuestItems[0].Description)
	require.Len(t, letter.Objectives, 1)
	step := letter.Objectives[0]
	assert.Equal(t, facts.KindNPCTalked, step.Kind)
	assert.Equal(t, map[string]string{facts.AttrNPC: "confessor"}, step.Filter)
	assert.Equal(t, 1, step.Count)
	assert.Equal(t, "letter", step.Delivers, "the Confessor's step delivers the letter")
	assert.Empty(t, step.Collects)
	assert.NotEmpty(t, step.Line, "the Confessor has his line for it")
	assert.Contains(t, step.Note, "Herbwife", "the step's note sends the player back to her")
	assert.Equal(t, Rewards{Gold: 60}, letter.Rewards)
	assert.NotEmpty(t, letter.Lines.InProgress, "the Herbwife has words while it is in progress")
	assert.Empty(t, letter.Prerequisites.Quests)
	assert.Zero(t, letter.Prerequisites.MinLevel)
}

// The collection sample (FS-JSMBB §F R32): the Ploughman wants five Boar
// Hides, each boar killed in the Gentle Meadows a 0.6 chance of one, boars
// elsewhere none; its source line says so, and its description ends with
// where.
func TestLoad_ShippedDefinitions_HidesForThePloughman_CollectedFromMeadowsBoars(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	hides, ok := catalogue.Definition("hides_for_the_ploughman")
	require.True(t, ok)
	assert.Equal(t, "ploughman", hides.Giver)
	assert.Equal(t, "ploughman", hides.TurnIn, "the Ploughman takes it back")
	assert.False(t, hides.InOrder)
	require.Len(t, hides.QuestItems, 1)
	assert.Equal(t, "hide", hides.QuestItems[0].ID)
	assert.Equal(t, "Boar Hide", hides.QuestItems[0].Name)
	assert.Equal(t, "hide", hides.QuestItems[0].Icon)
	assert.NotEmpty(t, hides.QuestItems[0].Description)
	require.Len(t, hides.Objectives, 1)
	collect := hides.Objectives[0]
	assert.Equal(t, facts.KindMonsterKilled, collect.Kind)
	assert.Equal(t, map[string]string{facts.AttrMonster: "boar", facts.AttrPlace: "gentle_meadows"}, collect.Filter,
		"boars, and only those killed in the Gentle Meadows")
	assert.Equal(t, 5, collect.Count)
	assert.Equal(t, "hide", collect.Collects)
	assert.InDelta(t, 0.6, collect.Chance, 1e-9)
	assert.Equal(t, "Boar Hide", collect.Label, "a collecting objective's label is its item's name")
	assert.Equal(t, "Dropped by boars in the Gentle Meadows.", collect.Source)
	assert.Empty(t, collect.Delivers)
	assert.NotEmpty(t, collect.Note)
	assert.Equal(t, Rewards{Gold: 90}, hides.Rewards)
	assert.NotEmpty(t, hides.Lines.InProgress, "the Ploughman has words while it is in progress")
	assert.Contains(t, hides.Description, "\n\nWhere: ", "the description ends with where")
	assert.Empty(t, hides.Prerequisites.Quests)
	assert.Zero(t, hides.Prerequisites.MinLevel)
}

// FS-S7HGK §F R25, R26, R28: the notice board's tier one, levels 1 to 4. Six
// board quests, one of each commission kind, each pinned by one of the town
// folk, given and taken back at the board, gold and on half of them Restoring
// Draughts, never experience. Each has its offer, turn-in and in-progress
// lines and an objective note per objective. I-S7HGK-6.
func TestLoad_ShippedDefinitions_BoardTierOne_OneOfEachKind(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	draught := func(quantity int) []ItemReward {
		return []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000002", Name: "Restoring Draught", Quantity: quantity}}
	}
	cases := []struct {
		id        string
		poster    string
		kind      commission
		objective Objective
		gold      int
		items     []ItemReward
	}{
		{
			id: "board_the_cottars_wolves", poster: "cottar", kind: commissionKill,
			objective: Objective{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: "wolf", facts.AttrPlace: "gentle_meadows"}, Count: 5},
			gold:      130, items: draught(1),
		},
		{
			id: "board_boar_tusks_for_the_smith", poster: "smith", kind: commissionCollect,
			objective: Objective{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: "boar", facts.AttrPlace: "gentle_meadows"}, Count: 4, Collects: "tusk", Chance: 0.5, Source: "Pried from boars in the Gentle Meadows."},
			gold:      150, items: draught(2),
		},
		{
			id: "board_the_chandlers_parcel", poster: "chandler", kind: commissionDelivery,
			objective: Objective{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "alewife"}, Count: 1, Delivers: "parcel"},
			gold:      100,
		},
		{
			id: "board_the_widowers_question", poster: "widower", kind: commissionErrand,
			objective: Objective{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "gravedigger"}, Count: 1},
			gold:      80,
		},
		{
			id: "board_past_the_first_floor", poster: "veteran", kind: commissionClimb,
			objective: Objective{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "1"}, Count: 1},
			gold:      120, items: draught(1),
		},
		{
			id: "board_the_drovers_wager", poster: "drover", kind: commissionWager,
			objective: Objective{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1},
			gold:      140,
		},
	}
	kinds := map[commission]string{}
	for _, tc := range cases {
		t.Run(tc.id, func(t *testing.T) {
			d, ok := catalogue.Definition(tc.id)
			require.True(t, ok)
			assert.True(t, d.IsBoardQuest())
			assert.Equal(t, noticeBoard, d.Giver)
			assert.Equal(t, noticeBoard, d.TurnIn, "taken back at the board")
			assert.Equal(t, tc.poster, d.Poster)
			assert.Zero(t, d.Prerequisites.MinLevel)
			assert.Equal(t, 4, d.Prerequisites.MaxLevel, "tier one, levels 1 to 4")
			assert.Empty(t, d.Prerequisites.Quests, "a board quest has no quest prerequisites")
			assert.Equal(t, tc.kind, commissionKind(d))
			require.Len(t, d.Objectives, 1)
			got := d.Objectives[0]
			assert.NotEmpty(t, got.Note, "its objective note")
			assert.NotEmpty(t, got.Label)
			if tc.objective.Kind == facts.KindNPCTalked {
				assert.NotEmpty(t, got.Line, "the NPC talked to has a line for it")
			}
			got.Label, got.Note, got.Line = "", "", nil
			assert.Equal(t, tc.objective, got)
			assert.Equal(t, Rewards{Gold: tc.gold, Items: tc.items}, d.Rewards, "gold and items, never experience")
			assert.NotEmpty(t, d.Lines.Offer)
			assert.NotEmpty(t, d.Lines.TurnIn)
			assert.NotEmpty(t, d.Lines.InProgress, "a board quest has its in-progress line")
			assert.Contains(t, d.Description, "\n\nWhere: ", "the description ends with where to go")
		})
		kinds[tc.kind] = tc.id
	}
	assert.Len(t, kinds, 6, "six distinct commission kinds")

	tusks, _ := catalogue.Definition("board_boar_tusks_for_the_smith")
	require.Len(t, tusks.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "tusk", Name: "Boar Tusk", Description: tusks.QuestItems[0].Description, Icon: "generic"}}, tusks.QuestItems,
		"the icon set has no tusk; FS-JSMBB keeps out per-item art")
	assert.Equal(t, "Boar Tusk", tusks.Objectives[0].Label, "a collecting objective's label is its item's name")
	parcel, _ := catalogue.Definition("board_the_chandlers_parcel")
	require.Len(t, parcel.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "parcel", Name: "Wrapped Parcel", Description: parcel.QuestItems[0].Description, Icon: "pouch"}}, parcel.QuestItems)
	for _, d := range []Definition{tusks, parcel} {
		assert.NotEmpty(t, d.QuestItems[0].Description, d.ID)
	}

	var tierOne []string
	for _, d := range catalogue.All() {
		if d.IsBoardQuest() && d.Cadence == CadenceDaily && d.Prerequisites.MaxLevel == 4 {
			tierOne = append(tierOne, d.ID)
		}
	}
	assert.Len(t, tierOne, 6, "the daily tier one holds the six")
}

// FS-S7HGK §F R25, R27, R28: the notice board's tier two, level 5 and up. Six
// board quests, two hunts and one each of a collection, a delivery, a climb
// and an errand done in order, all in the Spire's floors or the town, given
// and taken back at the board, gold and on half of them Superior Heal
// Potions, never experience. Each has its offer, turn-in and in-progress
// lines and an objective note per objective. I-S7HGK-7.
func TestLoad_ShippedDefinitions_BoardTierTwo_TheirKindsAndRewards(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	potion := func(quantity int) []ItemReward {
		return []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000003", Name: "Superior Heal Potion", Quantity: quantity}}
	}
	spire := func(attributes ...string) map[string]string {
		filter := map[string]string{facts.AttrPlace: facts.PlaceSpire}
		for i := 0; i < len(attributes); i += 2 {
			filter[attributes[i]] = attributes[i+1]
		}
		return filter
	}
	cases := []struct {
		id         string
		poster     string
		kind       commission
		inOrder    bool
		objectives []Objective
		gold       int
		items      []ItemReward
	}{
		{
			id: "board_a_marked_one", poster: "", kind: commissionKill,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: spire(facts.AttrFloor, "2", facts.AttrElite, "true"), Count: 1}},
			gold:       300, items: potion(1),
		},
		{
			id: "board_the_third_floor", poster: "gravedigger", kind: commissionKill,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: spire(facts.AttrFloor, "3"), Count: 15}},
			gold:       320,
		},
		{
			id: "board_bone_shards_for_the_pilgrim", poster: "pilgrim", kind: commissionCollect,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: spire(), Count: 6, Collects: "shard", Chance: 0.4, Source: "Taken from the Spire's dead, on any floor."}},
			gold:       300, items: potion(1),
		},
		{
			id: "board_the_penitents_confession", poster: "penitent", kind: commissionDelivery,
			objectives: []Objective{{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "confessor"}, Count: 1, Delivers: "confession"}},
			gold:       200,
		},
		{
			id: "board_past_the_second_floor", poster: "veteran", kind: commissionClimb,
			objectives: []Objective{{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "2"}, Count: 1}},
			gold:       250,
		},
		{
			id: "board_the_bellringers_debt", poster: "bellringer", kind: commissionErrand, inOrder: true,
			objectives: []Objective{
				{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "bellringer"}, Count: 1},
				{Kind: facts.KindMonsterKilled, Filter: spire(facts.AttrFloor, "2"), Count: 10},
			},
			gold: 400, items: potion(2),
		},
	}
	kinds := map[commission][]string{}
	for _, tc := range cases {
		t.Run(tc.id, func(t *testing.T) {
			d, ok := catalogue.Definition(tc.id)
			require.True(t, ok)
			assert.True(t, d.IsBoardQuest())
			assert.Equal(t, noticeBoard, d.Giver)
			assert.Equal(t, noticeBoard, d.TurnIn, "taken back at the board")
			assert.Equal(t, tc.poster, d.Poster, "a plain notice has no poster")
			assert.Equal(t, 5, d.Prerequisites.MinLevel, "tier two, level 5 and up")
			assert.Zero(t, d.Prerequisites.MaxLevel, "no top to tier two")
			assert.Empty(t, d.Prerequisites.Quests, "a board quest has no quest prerequisites")
			assert.Equal(t, tc.kind, commissionKind(d))
			assert.Equal(t, tc.inOrder, d.InOrder)
			require.Len(t, d.Objectives, len(tc.objectives))
			got := make([]Objective, len(d.Objectives))
			for i, o := range d.Objectives {
				assert.NotEmpty(t, o.Note, "objective %d's note", i+1)
				assert.NotEmpty(t, o.Label, "objective %d's label", i+1)
				if o.Kind == facts.KindNPCTalked {
					assert.NotEmpty(t, o.Line, "the NPC talked to has a line for it")
				}
				o.Label, o.Note, o.Line = "", "", nil
				got[i] = o
			}
			assert.Equal(t, tc.objectives, got)
			assert.Equal(t, Rewards{Gold: tc.gold, Items: tc.items}, d.Rewards, "gold and items, never experience")
			assert.NotEmpty(t, d.Lines.Offer)
			assert.NotEmpty(t, d.Lines.TurnIn)
			assert.NotEmpty(t, d.Lines.InProgress, "a board quest has its in-progress line")
			assert.Contains(t, d.Description, "\n\nWhere: ", "the description ends with where to go")
		})
		kinds[tc.kind] = append(kinds[tc.kind], tc.id)
	}
	assert.Equal(t, map[commission][]string{
		commissionKill:     {"board_a_marked_one", "board_the_third_floor"},
		commissionCollect:  {"board_bone_shards_for_the_pilgrim"},
		commissionDelivery: {"board_the_penitents_confession"},
		commissionClimb:    {"board_past_the_second_floor"},
		commissionErrand:   {"board_the_bellringers_debt"},
	}, kinds, "two kills, a collection, a delivery, a climb and an errand")

	shards, _ := catalogue.Definition("board_bone_shards_for_the_pilgrim")
	require.Len(t, shards.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "shard", Name: "Bone Shard", Description: shards.QuestItems[0].Description, Icon: "skull"}}, shards.QuestItems)
	assert.Equal(t, "Bone Shard", shards.Objectives[0].Label, "a collecting objective's label is its item's name")
	confession, _ := catalogue.Definition("board_the_penitents_confession")
	require.Len(t, confession.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "confession", Name: "Sealed Confession", Description: confession.QuestItems[0].Description, Icon: "scroll"}}, confession.QuestItems)
	for _, d := range []Definition{shards, confession} {
		assert.NotEmpty(t, d.QuestItems[0].Description, d.ID)
	}

	var tierTwo []string
	for _, d := range catalogue.All() {
		if d.IsBoardQuest() && d.Cadence == CadenceDaily && d.Prerequisites.MinLevel == 5 {
			tierTwo = append(tierTwo, d.ID)
		}
	}
	assert.Len(t, tierTwo, 6, "the daily tier two holds the six")
}

// FS-S7HGK §C R9, R10 over the shipped pool: a level-1 character is posted
// tier one alone, a level-5 one tier two alone, and tier two's five kinds
// mean a day's three never hold both of its hunts. The daily posting draws
// only daily quests, never a weekly one (§Change X3). I-S7HGK-7, I-S7HGK-16.
func TestPosting_ShippedPool_ATierPerLevelAndNeverBothKills(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	tierOf := func(level int) map[string]bool {
		in := map[string]bool{}
		for _, d := range catalogue.All() {
			if d.IsBoardQuest() && d.Cadence == CadenceDaily && d.Prerequisites.holdsLevel(level) {
				in[d.ID] = true
			}
		}
		return in
	}
	tierOne, tierTwo := tierOf(1), tierOf(5)
	require.Len(t, tierOne, 6)
	require.Len(t, tierTwo, 6)
	for n := 20000; n < 20200; n++ {
		character := uuid.New()
		for level, tier := range map[int]map[string]bool{1: tierOne, 4: tierOne, 5: tierTwo, 30: tierTwo} {
			posted := catalogue.posting(CadenceDaily, n, character, level).quests
			require.Len(t, posted, postedCount)
			kinds := map[commission]bool{}
			for _, id := range posted {
				assert.True(t, tier[id], "level %d is posted %s", level, id)
				d, _ := catalogue.Definition(id)
				kinds[commissionKind(d)] = true
			}
			assert.Len(t, kinds, postedCount, "level %d: three kinds of work, never both hunts: %v", level, posted)
		}
	}
}

// FS-S7HGK §Change X24–X27: the notice board's weekly pool. Six weekly board
// quests, three per tier: tier one (levels 1 to 4) a hunt, a collection and an
// errand to several townsfolk in order; tier two (level 5 and up) a hunt, a
// repeated climb and a collection. Larger asks than a day's (X25), gold four
// to five times a day's and Restoring Draughts or Grand Heal Potions (X26),
// never experience. Each has its offer, turn-in and in-progress lines, an
// objective note per objective, a line on every talk step and a description
// ending with where to go (X27). I-S7HGK-16.
func TestLoad_ShippedDefinitions_BoardWeekly_TheirTiersKindsAndRewards(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	draught := func(quantity int) []ItemReward {
		return []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000002", Name: "Restoring Draught", Quantity: quantity}}
	}
	grand := func(quantity int) []ItemReward {
		return []ItemReward{{TemplateID: "aa900000-0000-0000-0000-000000000004", Name: "Grand Heal Potion", Quantity: quantity}}
	}
	meadows := func(monster string) map[string]string {
		return map[string]string{facts.AttrMonster: monster, facts.AttrPlace: "gentle_meadows"}
	}
	floor := func(n string) map[string]string {
		return map[string]string{facts.AttrPlace: facts.PlaceSpire, facts.AttrFloor: n}
	}
	talk := func(npc string) Objective {
		return Objective{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: npc}, Count: 1}
	}
	cases := []struct {
		id         string
		tier       int
		poster     string
		kind       commission
		inOrder    bool
		objectives []Objective
		gold       int
		items      []ItemReward
	}{
		{
			id: "board_weekly_wolves_at_the_fold", tier: 1, poster: "drover", kind: commissionKill,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: meadows("wolf"), Count: 50}},
			gold:       600, items: draught(2),
		},
		{
			id: "board_weekly_bristle_for_the_goodwife", tier: 1, poster: "goodwife", kind: commissionCollect,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: meadows("boar"), Count: 15, Collects: "bristle", Chance: 0.5, Source: "Pulled from boars in the Gentle Meadows."}},
			gold:       650, items: draught(2),
		},
		{
			id: "board_weekly_the_alewifes_feast", tier: 1, poster: "alewife", kind: commissionErrand, inOrder: true,
			objectives: []Objective{talk("alewife"), talk("chandler"), {Kind: facts.KindMonsterKilled, Filter: meadows("boar"), Count: 20}, talk("smith")},
			gold:       700, items: draught(3),
		},
		{
			id: "board_weekly_fifty_on_the_third_floor", tier: 2, poster: "gravedigger", kind: commissionKill,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: floor("3"), Count: 50}},
			gold:       1400, items: grand(2),
		},
		{
			id: "board_weekly_three_times_past_the_third", tier: 2, poster: "veteran", kind: commissionClimb,
			objectives: []Objective{{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "3"}, Count: 3}},
			gold:       1300, items: grand(1),
		},
		{
			id: "board_weekly_ash_for_the_confessor", tier: 2, poster: "confessor", kind: commissionCollect,
			objectives: []Objective{{Kind: facts.KindMonsterKilled, Filter: floor("2"), Count: 20, Collects: "ash", Chance: 0.4, Source: "Scraped from the dead on the Spire's second floor."}},
			gold:       1500, items: grand(2),
		},
	}
	kinds := map[int][]commission{}
	for _, tc := range cases {
		t.Run(tc.id, func(t *testing.T) {
			d, ok := catalogue.Definition(tc.id)
			require.True(t, ok)
			assert.True(t, d.IsBoardQuest())
			assert.Equal(t, CadenceWeekly, d.Cadence, "posted once a week")
			assert.Equal(t, noticeBoard, d.Giver)
			assert.Equal(t, noticeBoard, d.TurnIn, "taken back at the board")
			assert.Equal(t, tc.poster, d.Poster)
			if tc.tier == 1 {
				assert.Zero(t, d.Prerequisites.MinLevel)
				assert.Equal(t, 4, d.Prerequisites.MaxLevel, "tier one, levels 1 to 4")
			} else {
				assert.Equal(t, 5, d.Prerequisites.MinLevel, "tier two, level 5 and up")
				assert.Zero(t, d.Prerequisites.MaxLevel, "no top to tier two")
			}
			assert.Empty(t, d.Prerequisites.Quests, "a board quest has no quest prerequisites")
			assert.Equal(t, tc.kind, commissionKind(d))
			assert.Equal(t, tc.inOrder, d.InOrder)
			require.Len(t, d.Objectives, len(tc.objectives))
			got := make([]Objective, len(d.Objectives))
			for i, o := range d.Objectives {
				assert.NotEmpty(t, o.Note, "objective %d's note", i+1)
				assert.NotEmpty(t, o.Label, "objective %d's label", i+1)
				if o.Kind == facts.KindNPCTalked {
					assert.NotEmpty(t, o.Line, "the NPC talked to has a line for it")
				}
				o.Label, o.Note, o.Line = "", "", nil
				got[i] = o
			}
			assert.Equal(t, tc.objectives, got)
			assert.Equal(t, Rewards{Gold: tc.gold, Items: tc.items}, d.Rewards, "gold and items, never experience")
			assert.NotEmpty(t, d.Lines.Offer)
			assert.NotEmpty(t, d.Lines.TurnIn)
			assert.NotEmpty(t, d.Lines.InProgress, "a board quest has its in-progress line")
			assert.Contains(t, d.Description, "\n\nWhere: ", "the description ends with where to go")
		})
		kinds[tc.tier] = append(kinds[tc.tier], tc.kind)
	}
	assert.Equal(t, map[int][]commission{
		1: {commissionKill, commissionCollect, commissionErrand},
		2: {commissionKill, commissionClimb, commissionCollect},
	}, kinds, "tier one a hunt, a collection and an errand; tier two a hunt, a climb and a collection")

	bristle, _ := catalogue.Definition("board_weekly_bristle_for_the_goodwife")
	require.Len(t, bristle.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "bristle", Name: "Boar Bristle", Description: bristle.QuestItems[0].Description, Icon: "generic"}}, bristle.QuestItems)
	assert.Equal(t, "Boar Bristle", bristle.Objectives[0].Label, "a collecting objective's label is its item's name")
	ash, _ := catalogue.Definition("board_weekly_ash_for_the_confessor")
	require.Len(t, ash.QuestItems, 1)
	assert.Equal(t, []QuestItem{{ID: "ash", Name: "Barrow Ash", Description: ash.QuestItems[0].Description, Icon: "pouch"}}, ash.QuestItems)
	assert.Equal(t, "Barrow Ash", ash.Objectives[0].Label)
	for _, d := range []Definition{bristle, ash} {
		assert.NotEmpty(t, d.QuestItems[0].Description, d.ID)
	}
	climb, _ := catalogue.Definition("board_weekly_three_times_past_the_third")
	assert.Contains(t, climb.Description, "three climbs", "a run passes a floor once, so three passes are three climbs (X25)")

	var weekly []string
	for _, d := range catalogue.All() {
		if d.Cadence == CadenceWeekly {
			weekly = append(weekly, d.ID)
		}
	}
	assert.Len(t, weekly, 6, "the weekly pool holds the six")
}

// FS-S7HGK §Change X3, X24 over the shipped pool: a character's weekly
// posting is one weekly quest of their own tier: one of tier one's three at
// levels 1 to 4, one of tier two's three from level 5; over many weeks and
// characters every one of a tier is drawn. The daily posting never draws a
// weekly quest (TestPosting_ShippedPool_ATierPerLevelAndNeverBothKills).
// I-S7HGK-16.
func TestPosting_ShippedWeeklyPool_OneOfTheTierPerLevel(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	tierOf := func(level int) map[string]bool {
		in := map[string]bool{}
		for _, d := range catalogue.All() {
			if d.IsBoardQuest() && d.Cadence == CadenceWeekly && d.Prerequisites.holdsLevel(level) {
				in[d.ID] = true
			}
		}
		return in
	}
	tierOne, tierTwo := tierOf(1), tierOf(5)
	require.Len(t, tierOne, 3)
	require.Len(t, tierTwo, 3)
	drawn := map[string]bool{}
	for w := 2900; w < 3100; w++ {
		character := uuid.New()
		for level, tier := range map[int]map[string]bool{1: tierOne, 4: tierOne, 5: tierTwo, 30: tierTwo} {
			posted := catalogue.posting(CadenceWeekly, w, character, level).quests
			require.Len(t, posted, weeklyPostedCount, "level %d: one weekly quest", level)
			assert.True(t, tier[posted[0]], "level %d is posted %s", level, posted[0])
			drawn[posted[0]] = true
		}
	}
	assert.Len(t, drawn, 6, "every weekly quest of each tier is drawn over the weeks: %v", drawn)
}

// FS-S7HGK §Change W20: each shipped board quest's rarity and summary, as the
// owner approved them; five common, six uncommon and one rare daily, three
// rare and three epic weekly, none legendary, every summary 60 characters or
// fewer. A board quest added to the pool goes red here until it is in the
// table. I-S7HGK-18.
func TestLoad_ShippedDefinitions_BoardRarityAndSummary(t *testing.T) {
	want := map[string]struct {
		rarity  Rarity
		summary string
	}{
		"board_the_widowers_question":             {RarityCommon, "Ask the Gravedigger who tends the Widower's wife's grave."},
		"board_the_chandlers_parcel":              {RarityCommon, "Carry the Chandler's parcel to the Alewife at the inn."},
		"board_past_the_first_floor":              {RarityCommon, "Climb past the Spire's first floor and come back."},
		"board_the_cottars_wolves":                {RarityCommon, "Kill five wolves in the Gentle Meadows."},
		"board_the_drovers_wager":                 {RarityCommon, "Go into the Spire and come back out alive."},
		"board_boar_tusks_for_the_smith":          {RarityUncommon, "Bring the Smith four boar tusks from the Meadows."},
		"board_the_penitents_confession":          {RarityUncommon, "Carry the Penitent's confession to the Confessor."},
		"board_past_the_second_floor":             {RarityUncommon, "Climb past the Spire's second floor and come back."},
		"board_a_marked_one":                      {RarityUncommon, "Kill a marked one on the Spire's second floor."},
		"board_bone_shards_for_the_pilgrim":       {RarityUncommon, "Bring the Pilgrim six bone shards from the Spire."},
		"board_the_third_floor":                   {RarityUncommon, "Put down fifteen on the Spire's third floor."},
		"board_the_bellringers_debt":              {RarityRare, "Hear the Bellringer out, then put down ten on floor two."},
		"board_weekly_wolves_at_the_fold":         {RarityRare, "Kill fifty wolves in the Gentle Meadows."},
		"board_weekly_bristle_for_the_goodwife":   {RarityRare, "Bring the Goodwife fifteen hanks of boar bristle."},
		"board_weekly_the_alewifes_feast":         {RarityRare, "Run about the town for the Alewife's feast."},
		"board_weekly_three_times_past_the_third": {RarityEpic, "Climb past the Spire's third floor three times."},
		"board_weekly_fifty_on_the_third_floor":   {RarityEpic, "Put down fifty on the Spire's third floor."},
		"board_weekly_ash_for_the_confessor":      {RarityEpic, "Bring the Confessor twenty measures of barrow ash."},
	}
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)

	seen := 0
	for _, d := range catalogue.All() {
		if !d.IsBoardQuest() {
			assert.Empty(t, d.Rarity, "no rarity off the board: %s", d.ID)
			assert.Empty(t, d.Summary, "no summary off the board: %s", d.ID)
			continue
		}
		seen++
		w, ok := want[d.ID]
		if !assert.True(t, ok, "a board quest outside W20's table: %s", d.ID) {
			continue
		}
		assert.Equal(t, w.rarity, d.Rarity, d.ID)
		assert.Equal(t, w.summary, d.Summary, d.ID)
	}
	assert.Equal(t, len(want), seen, "every quest of W20's table is a shipped board quest")
}
