package quest

import (
	"errors"
	"fmt"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §A R1–R6; stories 28, 29, 31. I-VHYYH-3.

// potion is an item template the tests' game knows.
const potion = "aa900000-0000-0000-0000-000000000003"

// testKnown is what the tests' game knows a definition may name.
var testKnown = Known{
	NPCs:          []string{"warden", "confessor", "smith", noticeBoard},
	Archetypes:    []string{"ghoul", "bone_archer"},
	Places:        []string{facts.PlaceSpire, "gentle_meadows"},
	ItemTemplates: map[string]string{potion: "Superior Heal Potion"},
	BagCapacity:   30,
}

// talk is a valid definition every fault case below breaks in one place.
const talk = `id: talk
name: A Word
description: Speak with the Confessor.
giver: warden
objectives:
  - kind: npc_talked
    filter:
      npc: confessor
    count: 1
    label: Speak with the Confessor
    line: Your name, then.
    note: He has your name.
rewards:
  gold: 10
  experience: 20
quest_lines:
  offer: Go and see him.
  turn_in: He told you, then.
`

// kill is a second valid definition, for prerequisites and duplicates.
const kill = `id: kill
name: Thin Them
description: Put down bone archers.
giver: warden
turn_in: smith
prerequisites:
  quests: [talk]
  min_level: 2
in_order: true
objectives:
  - kind: monster_killed
    filter:
      monster: bone_archer
      elite: "false"
    count: 10
    label: Bone archers put down
    note: Ten fewer on the stair.
  - kind: run_escaped
    count: 1
    label: Come back
    note: You walked back out.
rewards:
  items:
    - template: aa900000-0000-0000-0000-000000000003
      quantity: 2
quest_lines:
  offer: Ten of them.
  turn_in: Good.
  in_progress: Not yet.
`

// carry is a valid definition with quest items (FS-JSMBB §A R1–R3): a delivery
// item a talk step delivers and a collected item a kill step collects. Every
// quest-item fault case below breaks it in one place.
const carry = `id: carry
name: Letter and Hides
description: Carry the letter, then bring hides.
giver: warden
in_order: true
quest_items:
  - id: letter
    name: Sealed Letter
    description: The wax is unbroken.
    icon: scroll
  - id: hide
    name: Boar Hide
    description: Coarse and stinking.
    icon: hide
objectives:
  - kind: npc_talked
    filter:
      npc: confessor
    count: 1
    label: Bring the letter to the Confessor
    delivers: letter
    line: A letter? Give it here.
    note: The Confessor has the letter.
  - kind: monster_killed
    filter:
      place: gentle_meadows
    count: 5
    collects: hide
    chance: 0.6
    source: Dropped by boars in the Gentle Meadows.
    note: Five hides, rolled tight.
quest_lines:
  offer: Take this to him.
  turn_in: Good.
`

// board is a valid board quest (FS-S7HGK §B R4–R7): given and turned in at
// the notice board, pinned by a poster, held to a level range, with its
// rarity and summary (§Change W1, W2). Every board
// fault case below breaks it in one place.
const board = `id: board
name: Wolves at the Fold
rarity: uncommon
summary: Kill five wolves in the meadows.
description: Thin the wolves in the meadows.
giver: notice_board
poster: smith
prerequisites:
  min_level: 1
  max_level: 4
objectives:
  - kind: monster_killed
    filter:
      place: gentle_meadows
    count: 5
    label: Wolves put down
    note: Five fewer at the fold.
rewards:
  gold: 30
quest_lines:
  offer: The wolves are at the fold again.
  turn_in: The fold is quiet. Take this.
  in_progress: Still howling, the smith says.
`

// boardOfEveryKind is a board quest using every objective kind, a delivery
// item, a collected item and in_order steps (FS-S7HGK §B R5).
const boardOfEveryKind = `id: board_every_kind
name: Odd Jobs
rarity: common
summary: A little of everything for the town.
description: The town wants a little of everything.
giver: notice_board
in_order: true
quest_items:
  - id: letter
    name: Sealed Letter
    description: The wax is unbroken.
    icon: scroll
  - id: hide
    name: Boar Hide
    description: Coarse and stinking.
    icon: hide
objectives:
  - kind: npc_talked
    filter:
      npc: confessor
    count: 1
    label: Bring the letter to the Confessor
    delivers: letter
    line: A letter? Give it here.
    note: The Confessor has the letter.
  - kind: monster_killed
    filter:
      place: gentle_meadows
    count: 5
    collects: hide
    chance: 0.6
    source: Dropped by boars in the Gentle Meadows.
    note: Five hides, rolled tight.
  - kind: floor_passed
    filter:
      floor: "1"
    count: 1
    label: Pass the first floor
    note: The first floor is behind you.
  - kind: run_escaped
    count: 1
    label: Come back
    note: You walked back out.
quest_lines:
  offer: Odd jobs, pinned up.
  turn_in: Done, all of it.
  in_progress: Not all done yet.
`

func files(contents map[string]string) fstest.MapFS {
	fsys := fstest.MapFS{}
	for name, content := range contents {
		fsys[name] = &fstest.MapFile{Data: []byte(content)}
	}
	return fsys
}

func TestLoadFrom_ValidDefinitions_ReadEveryField(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": kill}), testKnown)
	require.NoError(t, err)

	assert.Equal(t, 2, catalogue.Len())
	got, ok := catalogue.Definition("kill")
	require.True(t, ok)
	assert.Equal(t, Definition{
		ID:            "kill",
		Name:          "Thin Them",
		Description:   "Put down bone archers.",
		Giver:         "warden",
		TurnIn:        "smith",
		Prerequisites: Prerequisites{Quests: []string{"talk"}, MinLevel: 2},
		InOrder:       true,
		Objectives: []Objective{
			{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrMonster: "bone_archer", facts.AttrElite: "false"}, Count: 10, Label: "Bone archers put down", Note: "Ten fewer on the stair."},
			{Kind: facts.KindRunEscaped, Filter: map[string]string{}, Count: 1, Label: "Come back", Note: "You walked back out."},
		},
		Rewards: Rewards{Items: []ItemReward{{TemplateID: potion, Name: "Superior Heal Potion", Quantity: 2}}},
		Lines:   QuestLines{Offer: []string{"Ten of them."}, TurnIn: []string{"Good."}, InProgress: []string{"Not yet."}},
	}, got)
}

// FS-JSMBB §A R1–R3: a definition's quest items, in the file's order, and
// which objective delivers or collects each; a collecting objective's label is
// its item's name, and it carries its collect chance and source line.
func TestLoadFrom_QuestItems_ReadIntoTheDefinition(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"carry.yaml": carry}), testKnown)
	require.NoError(t, err)

	got, ok := catalogue.Definition("carry")
	require.True(t, ok)
	assert.Equal(t, []QuestItem{
		{ID: "letter", Name: "Sealed Letter", Description: "The wax is unbroken.", Icon: "scroll"},
		{ID: "hide", Name: "Boar Hide", Description: "Coarse and stinking.", Icon: "hide"},
	}, got.QuestItems)
	assert.Equal(t, []Objective{
		{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "confessor"}, Count: 1, Label: "Bring the letter to the Confessor", Line: []string{"A letter? Give it here."}, Note: "The Confessor has the letter.", Delivers: "letter"},
		{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrPlace: "gentle_meadows"}, Count: 5, Label: "Boar Hide", Note: "Five hides, rolled tight.", Collects: "hide", Chance: 0.6, Source: "Dropped by boars in the Gentle Meadows."},
	}, got.Objectives)
}

// FS-JSMBB §A R1: a quest with no quest items lists none.
func TestLoadFrom_NoQuestItems_ListsNone(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("talk")
	assert.Empty(t, got.QuestItems)
	assert.Empty(t, got.Objectives[0].Delivers)
	assert.Empty(t, got.Objectives[0].Collects)
	assert.Zero(t, got.Objectives[0].Chance)
}

// FS-JSMBB §A R29: every key of the quest-item icon set is a quest item's icon.
func TestLoadFrom_EveryQuestItemIcon_Accepted(t *testing.T) {
	for _, icon := range questItemIcons {
		t.Run(icon, func(t *testing.T) {
			_, err := loadFrom(files(map[string]string{"carry.yaml": strings.Replace(carry, "icon: hide", "icon: "+icon, 1)}), testKnown)
			assert.NoError(t, err)
		})
	}
	assert.Equal(t, []string{"scroll", "gem", "skull", "generic", "hide", "pouch", "key"}, questItemIcons[:])
}

// FS-JSMBB §A R2: a collect chance of exactly 1 always hits, and is allowed.
func TestLoadFrom_ChanceOfOne_Accepted(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"carry.yaml": strings.Replace(carry, "chance: 0.6", "chance: 1", 1)}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("carry")
	assert.Equal(t, 1.0, got.Objectives[1].Chance)
}

// R55: a talk objective carries what its NPC says about the quest.
func TestLoadFrom_TalkObjective_ReadsItsLine(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("talk")
	assert.Equal(t, []Objective{
		{Kind: facts.KindNPCTalked, Filter: map[string]string{facts.AttrNPC: "confessor"}, Count: 1, Label: "Speak with the Confessor", Line: []string{"Your name, then."}, Note: "He has your name."},
	}, got.Objectives)
}

// R2, R4: a quest line, and a talk objective's line, may run over several
// pages, written as a list; one passage written alone is one page (owner,
// 2026-12-11, at the browser check).
func TestLoadFrom_LinesWrittenAsLists_ReadPageByPage(t *testing.T) {
	paged := strings.Replace(talk, "    line: Your name, then.\n", "    line:\n      - Your name, then.\n      - |-\n        There.\n        It's written.\n      - Go back.\n", 1)
	paged = strings.Replace(paged, "  offer: Go and see him.\n", "  offer:\n    - Go and see him.\n    - He keeps the names.\n", 1)
	paged = strings.Replace(paged, "  turn_in: He told you, then.\n", "  turn_in: [\"He told you, then.\"]\n  in_progress:\n    - Not yet.\n", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": paged}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("talk")
	assert.Equal(t, []string{"Your name, then.", "There.\nIt's written.", "Go back."}, got.Objectives[0].Line)
	assert.Equal(t, QuestLines{
		Offer:      []string{"Go and see him.", "He keeps the names."},
		TurnIn:     []string{"He told you, then."},
		InProgress: []string{"Not yet."},
	}, got.Lines)
}

// An in-progress line left empty in the file is none, as one not written.
func TestLoadFrom_NullInProgressLine_IsNone(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk + "  in_progress:\n"}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("talk")
	assert.Empty(t, got.Lines.InProgress)
}

// R2: the turn-in NPC is the giver when the definition names none.
func TestLoadFrom_NoTurnInNPC_DefaultsToTheGiver(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	got, ok := catalogue.Definition("talk")
	require.True(t, ok)
	assert.Equal(t, "warden", got.TurnIn)
	assert.Empty(t, got.Lines.InProgress, "the in-progress line is optional")
	assert.Equal(t, Prerequisites{}, got.Prerequisites, "no prerequisites: open to every character (R3)")
}

// FS-S7HGK §B R4, R6, R7: a board quest is one the notice board gives; it
// reads its poster and its level range, and its turn-in NPC defaults to the
// board.
func TestLoadFrom_BoardQuest_ReadsPosterAndLevelRange(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": board}), testKnown)
	require.NoError(t, err)

	got, ok := catalogue.Definition("board")
	require.True(t, ok)
	assert.True(t, got.IsBoardQuest())
	assert.Equal(t, noticeBoard, got.Giver)
	assert.Equal(t, noticeBoard, got.TurnIn, "the turn-in NPC defaults to the giver, the board")
	assert.Equal(t, "smith", got.Poster)
	assert.Equal(t, Prerequisites{MinLevel: 1, MaxLevel: 4}, got.Prerequisites)
}

// FS-S7HGK §B R6: a board quest with no poster is a plain notice; a quest the
// board does not give is no board quest.
func TestLoadFrom_NoPoster_PlainNoticeAndOtherQuestsNotBoardQuests(t *testing.T) {
	plain := strings.Replace(board, "poster: smith\n", "", 1)
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": plain, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("board")
	assert.True(t, got.IsBoardQuest())
	assert.Empty(t, got.Poster)
	other, _ := catalogue.Definition("talk")
	assert.False(t, other.IsBoardQuest())
	assert.Zero(t, other.Prerequisites.MaxLevel, "no max_level: no upper bound")
}

// FS-S7HGK §B R5: a board quest may use every objective kind, quest items and
// in_order steps.
func TestLoadFrom_BoardQuestOfEveryKind_Loads(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"every.yaml": boardOfEveryKind}), testKnown)
	require.NoError(t, err)

	got, ok := catalogue.Definition("board_every_kind")
	require.True(t, ok)
	assert.True(t, got.IsBoardQuest())
	assert.True(t, got.InOrder)
	var kinds []facts.Kind
	for _, o := range got.Objectives {
		kinds = append(kinds, o.Kind)
	}
	assert.Equal(t, []facts.Kind{facts.KindNPCTalked, facts.KindMonsterKilled, facts.KindFloorPassed, facts.KindRunEscaped}, kinds)
	assert.Equal(t, "letter", got.Objectives[0].Delivers)
	assert.Equal(t, "hide", got.Objectives[1].Collects)
}

// FS-S7HGK §Change X1: a board quest reads its cadence, daily when it names
// none; a quest that is no board quest has none.
func TestLoadFrom_Cadence_WeeklyReadAbsentDaily(t *testing.T) {
	weekly := strings.Replace(strings.Replace(board, "id: board\n", "id: weekly\n", 1), "giver: notice_board\n", "giver: notice_board\ncadence: weekly\n", 1)
	daily := strings.Replace(strings.Replace(board, "id: board\n", "id: daily\n", 1), "giver: notice_board\n", "giver: notice_board\ncadence: daily\n", 1)
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": board, "weekly.yaml": weekly, "daily.yaml": daily, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	for id, want := range map[string]Cadence{"board": CadenceDaily, "daily": CadenceDaily, "weekly": CadenceWeekly, "talk": ""} {
		got, ok := catalogue.Definition(id)
		require.True(t, ok)
		assert.Equal(t, want, got.Cadence, id)
	}
}

// FS-S7HGK §Change W1, W2: a board quest reads its rarity and summary; a
// quest that is no board quest has neither, and loads.
func TestLoadFrom_RarityAndSummary_ReadOnBoardQuestsNoneElsewhere(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": board, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("board")
	assert.Equal(t, RarityUncommon, got.Rarity)
	assert.Equal(t, "Kill five wolves in the meadows.", got.Summary)
	other, _ := catalogue.Definition("talk")
	assert.Empty(t, other.Rarity)
	assert.Empty(t, other.Summary)
}

// FS-S7HGK §Change W1: every one of the five rarities loads, legendary too,
// though no shipped quest is legendary.
func TestLoadFrom_EveryRarity_Accepted(t *testing.T) {
	for _, rarity := range []Rarity{RarityCommon, RarityUncommon, RarityRare, RarityEpic, RarityLegendary} {
		catalogue, err := loadFrom(files(map[string]string{"board.yaml": strings.Replace(board, "rarity: uncommon\n", "rarity: "+string(rarity)+"\n", 1)}), testKnown)
		require.NoError(t, err, rarity)
		got, _ := catalogue.Definition("board")
		assert.Equal(t, rarity, got.Rarity)
	}
}

// FS-S7HGK §Change W2, W3: a summary is at most 60 characters, counted as
// characters, not bytes.
func TestLoadFrom_SummaryLength_SixtyCharactersLoadSixtyOneRefused(t *testing.T) {
	tests := []struct {
		name    string
		summary string
		loads   bool
	}{
		{name: "60 characters", summary: strings.Repeat("a", 60), loads: true},
		{name: "61 characters", summary: strings.Repeat("a", 61), loads: false},
		{name: "60 multi-byte characters", summary: strings.Repeat("é", 60), loads: true},
		{name: "61 multi-byte characters", summary: strings.Repeat("é", 61), loads: false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			written := strings.Replace(board, "summary: Kill five wolves in the meadows.\n", "summary: "+tt.summary+"\n", 1)

			catalogue, err := loadFrom(files(map[string]string{"board.yaml": written}), testKnown)

			if tt.loads {
				require.NoError(t, err)
				got, _ := catalogue.Definition("board")
				assert.Equal(t, tt.summary, got.Summary)
				return
			}
			var refused *definitionError
			require.True(t, errors.As(err, &refused), "%v", err)
			assert.Equal(t, faultSummaryTooLong, refused.Fault)
			assert.Equal(t, "61 characters, at most 60", refused.Detail)
		})
	}
}

// FS-S7HGK §Change X5: a board quest with 9 reward items, all a letter holds
// beside its gold, loads.
func TestLoadFrom_BoardQuestWithNineRewardItems_Loads(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": strings.Replace(board, "  gold: 30\n", "  gold: 30\n"+rewardItems(9), 1)}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("board")
	assert.Len(t, got.Rewards.Items, 9)
}

// rewardItems is a rewards block's items list of n entries, one potion each.
func rewardItems(n int) string {
	items := "  items:\n"
	for range n {
		items += "    - template: " + potion + "\n      quantity: 1\n"
	}
	return items
}

// FS-S7HGK §B R7 (amending FS-VHYYH R3): any quest's max_level bounds its
// availability, both ends inclusive; a max_level of 0 is no bound.
func TestAvailableTo_LevelRange_InclusiveAndZeroUnbounded(t *testing.T) {
	ranged := strings.Replace(talk, "giver: warden\n", "giver: warden\nprerequisites:\n  min_level: 2\n  max_level: 4\n", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": ranged, "board.yaml": board}), testKnown)
	require.NoError(t, err)
	def, _ := catalogue.Definition("talk")
	open := Definition{ID: "open", Prerequisites: Prerequisites{MinLevel: 2}}

	for _, tt := range []struct {
		level     int
		available bool
	}{{1, false}, {2, true}, {4, true}, {5, false}} {
		assert.Equal(t, tt.available, availableTo(def, nil, tt.level, boardPosting{}), "level %d", tt.level)
	}
	assert.True(t, availableTo(open, nil, 99, boardPosting{}), "max_level 0: no upper bound")
	assert.False(t, availableTo(open, nil, 1, boardPosting{}), "min_level still holds")
}

func TestLoadFrom_UnknownID_NotFound(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	_, ok := catalogue.Definition("nope")
	assert.False(t, ok)
}

// A YAML flag written bare is the string the fact carries.
func TestLoadFrom_BareBooleanFilter_ReadAsTheFactsString(t *testing.T) {
	bare := strings.Replace(kill, `elite: "false"`, "elite: false", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": bare}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("kill")
	assert.Equal(t, "false", got.Objectives[0].Filter[facts.AttrElite])
}

// R4, R11: a kill objective may name where the monster dies, the Spire or a
// field, and need not name the monster: any kill there counts (owner,
// 2026-12-11, at the browser check).
func TestLoadFrom_PlaceFilter_NoMonsterNeeded(t *testing.T) {
	for _, place := range []string{facts.PlaceSpire, "gentle_meadows"} {
		t.Run(place, func(t *testing.T) {
			anywhere := strings.Replace(kill, "      monster: bone_archer\n      elite: \"false\"\n", "      place: "+place+"\n", 1)
			catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": anywhere}), testKnown)
			require.NoError(t, err)

			got, _ := catalogue.Definition("kill")
			assert.Equal(t, map[string]string{facts.AttrPlace: place}, got.Objectives[0].Filter)
		})
	}
}

// R4, R11: a kill objective may name the Spire floor it is made on, and a
// floor_passed objective the floor passed; a floor is a whole number from 1,
// matched exactly (owner, 2026-12-11, at the browser check).
func TestLoadFrom_FloorFilters_ReadAsTheFactsString(t *testing.T) {
	floorBoss := strings.Replace(kill, "      monster: bone_archer\n      elite: \"false\"\n", "      boss: true\n      floor: 3\n", 1)
	floorBoss = strings.Replace(floorBoss, "  - kind: run_escaped\n", "  - kind: floor_passed\n    filter:\n      floor: \"1\"\n", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": floorBoss}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("kill")
	assert.Equal(t, []Objective{
		{Kind: facts.KindMonsterKilled, Filter: map[string]string{facts.AttrBoss: "true", facts.AttrFloor: "3"}, Count: 10, Label: "Bone archers put down", Note: "Ten fewer on the stair."},
		{Kind: facts.KindFloorPassed, Filter: map[string]string{facts.AttrFloor: "1"}, Count: 1, Label: "Come back", Note: "You walked back out."},
	}, got.Objectives)
}

func TestCatalogue_All_InIDOrder(t *testing.T) {
	another := strings.Replace(talk, "id: talk", "id: another", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": kill, "another.yaml": another}), testKnown)
	require.NoError(t, err)

	assert.Equal(t, []string{"another", "kill", "talk"}, ids(catalogue.All()))
}

// The catalogue is immutable: what a lookup hands out is a copy.
func TestCatalogue_ChangingALookedUpDefinition_LeavesTheCatalogue(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": kill, "carry.yaml": carry}), testKnown)
	require.NoError(t, err)

	got, _ := catalogue.Definition("kill")
	got.Objectives[0].Filter[facts.AttrMonster] = "ghoul"
	got.Objectives[0].Count = 1
	got.Prerequisites.Quests[0] = "other"
	got.Rewards.Items[0].Quantity = 9
	got.Lines.Offer[0] = "Nothing."
	carried, _ := catalogue.Definition("carry")
	carried.QuestItems[0].Name = "Torn Letter"
	listed := catalogue.All()
	listed[0].Objectives = nil

	again, _ := catalogue.Definition("kill")
	assert.Equal(t, "bone_archer", again.Objectives[0].Filter[facts.AttrMonster])
	assert.Equal(t, 10, again.Objectives[0].Count)
	assert.Equal(t, []string{"talk"}, again.Prerequisites.Quests)
	assert.Equal(t, 2, again.Rewards.Items[0].Quantity)
	assert.Equal(t, []string{"Ten of them."}, again.Lines.Offer)
	assert.Len(t, catalogue.All()[0].Objectives, 2)
	carriedAgain, _ := catalogue.Definition("carry")
	assert.Equal(t, "Sealed Letter", carriedAgain.QuestItems[0].Name)
}

func ids(definitions []Definition) []string {
	out := []string{}
	for _, d := range definitions {
		out = append(out, d.ID)
	}
	return out
}

// R6: each fault refuses the whole catalogue, naming the file and the fault.
func TestLoadFrom_BrokenDefinition_RefusedNamingFileAndFault(t *testing.T) {
	replace := func(base, old, new string) string {
		out := strings.Replace(base, old, new, 1)
		if out == base {
			panic("case does not change its definition: " + old)
		}
		return out
	}
	tooMany := Known{NPCs: testKnown.NPCs, Archetypes: testKnown.Archetypes, Places: testKnown.Places, ItemTemplates: testKnown.ItemTemplates, BagCapacity: 1}

	tests := []struct {
		name   string
		files  map[string]string
		known  *Known
		file   string
		fault  fault
		detail string
	}{
		{
			name:  "duplicate id",
			files: map[string]string{"talk.yaml": talk, "talk_again.yaml": talk},
			file:  "talk_again.yaml", fault: faultDuplicateID, detail: `"talk", also in talk.yaml`,
		},
		{
			name:  "unknown giver",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden", "giver: wardn")},
			file:  "talk.yaml", fault: faultUnknownNPC, detail: `giver "wardn"`,
		},
		{
			name:  "unknown turn-in NPC",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "turn_in: smith", "turn_in: smyth")},
			file:  "kill.yaml", fault: faultUnknownNPC, detail: `turn_in "smyth"`,
		},
		{
			name:  "unknown NPC in a filter",
			files: map[string]string{"talk.yaml": replace(talk, "npc: confessor", "npc: confesor")},
			file:  "talk.yaml", fault: faultUnknownNPC, detail: `objective 1 filter npc "confesor"`,
		},
		{
			name:  "unknown fact kind",
			files: map[string]string{"talk.yaml": replace(talk, "kind: npc_talked", "kind: npc_spoken")},
			file:  "talk.yaml", fault: faultUnknownFactKind, detail: `objective 1 kind "npc_spoken"`,
		},
		{
			name:  "attribute outside the kind",
			files: map[string]string{"talk.yaml": replace(talk, "npc: confessor", "monster: ghoul")},
			file:  "talk.yaml", fault: faultUnknownAttribute, detail: `objective 1 filter "monster" on npc_talked`,
		},
		{
			name:  "attribute on a kind with none",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "  - kind: run_escaped\n", "  - kind: run_escaped\n    filter:\n      floor: \"1\"\n")},
			file:  "kill.yaml", fault: faultUnknownAttribute, detail: `objective 2 filter "floor" on run_escaped`,
		},
		{
			name:  "unknown archetype in a filter",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "monster: bone_archer", "monster: bone_archers")},
			file:  "kill.yaml", fault: faultUnknownArchetype, detail: `objective 1 filter monster "bone_archers"`,
		},
		{
			name:  "unknown place in a filter",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "monster: bone_archer", "place: spyre")},
			file:  "kill.yaml", fault: faultUnknownPlace, detail: `objective 1 filter place "spyre"`,
		},
		{
			name:  "a floor below 1",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "monster: bone_archer", `floor: "0"`)},
			file:  "kill.yaml", fault: faultBadFloor, detail: `objective 1 filter floor "0"`,
		},
		{
			name:  "a floor not a whole number",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "  - kind: run_escaped\n", "  - kind: floor_passed\n    filter:\n      floor: first\n")},
			file:  "kill.yaml", fault: faultBadFloor, detail: `objective 2 filter floor "first"`,
		},
		{
			name:  "a floor written with a sign",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "monster: bone_archer", `floor: "+3"`)},
			file:  "kill.yaml", fault: faultBadFloor, detail: `objective 1 filter floor "+3"`,
		},
		{
			name:  "a monster on floor_passed",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "  - kind: run_escaped\n", "  - kind: floor_passed\n    filter:\n      monster: ghoul\n")},
			file:  "kill.yaml", fault: faultUnknownAttribute, detail: `objective 2 filter "monster" on floor_passed`,
		},
		{
			name:  "a place on a kind without one",
			files: map[string]string{"talk.yaml": replace(talk, "npc: confessor", "place: spire")},
			file:  "talk.yaml", fault: faultUnknownAttribute, detail: `objective 1 filter "place" on npc_talked`,
		},
		{
			name:  "a flag neither true nor false",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, `elite: "false"`, "elite: no")},
			file:  "kill.yaml", fault: faultBadFlag, detail: `objective 1 filter elite "no"`,
		},
		{
			name:  "unknown item template",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "template: aa900000-0000-0000-0000-000000000003", "template: aa900000-0000-0000-0000-000000000099")},
			file:  "kill.yaml", fault: faultUnknownItemTemplate, detail: `"aa900000-0000-0000-0000-000000000099"`,
		},
		{
			name:  "prerequisite naming no quest",
			files: map[string]string{"kill.yaml": kill},
			file:  "kill.yaml", fault: faultUnknownPrerequisite, detail: `"talk"`,
		},
		{
			name: "prerequisite cycle",
			files: map[string]string{
				"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nprerequisites:\n  quests: [kill]\n"),
				"kill.yaml": kill,
			},
			file: "kill.yaml", fault: faultPrerequisiteCycle, detail: "kill → talk → kill",
		},
		{
			name:  "a quest its own prerequisite",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nprerequisites:\n  quests: [talk]\n")},
			file:  "talk.yaml", fault: faultPrerequisiteCycle, detail: "talk → talk",
		},
		{
			name:  "no objective",
			files: map[string]string{"talk.yaml": replace(talk, "objectives:\n  - kind: npc_talked\n    filter:\n      npc: confessor\n    count: 1\n    label: Speak with the Confessor\n    line: Your name, then.\n    note: He has your name.\n", "objectives: []\n")},
			file:  "talk.yaml", fault: faultNoObjective,
		},
		{
			name:  "a count of 0",
			files: map[string]string{"talk.yaml": replace(talk, "count: 1", "count: 0")},
			file:  "talk.yaml", fault: faultCountBelowOne, detail: "objective 1 count 0",
		},
		{
			name:  "no count",
			files: map[string]string{"talk.yaml": replace(talk, "    count: 1\n", "")},
			file:  "talk.yaml", fault: faultCountBelowOne, detail: "objective 1 count 0",
		},
		{
			name:  "more item slots than a bag holds",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": kill},
			known: &tooMany,
			file:  "kill.yaml", fault: faultTooManyItemSlots, detail: "2 item slots, a bag holds 1",
		},
		{
			name:  "no offer line",
			files: map[string]string{"talk.yaml": replace(talk, "  offer: Go and see him.\n", "")},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "offer",
		},
		{
			name:  "a blank turn-in line",
			files: map[string]string{"talk.yaml": replace(talk, "turn_in: He told you, then.", `turn_in: "  "`)},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "turn_in",
		},
		{
			name:  "no quest lines at all",
			files: map[string]string{"talk.yaml": replace(talk, "quest_lines:\n  offer: Go and see him.\n  turn_in: He told you, then.\n", "")},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "offer",
		},
		{
			name:  "an offer line of no pages",
			files: map[string]string{"talk.yaml": replace(talk, "offer: Go and see him.", "offer: []")},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "offer",
		},
		{
			name:  "a blank page in an offer line",
			files: map[string]string{"talk.yaml": replace(talk, "offer: Go and see him.", `offer: [Go and see him., "  "]`)},
			file:  "talk.yaml", fault: faultBlankPage, detail: "offer page 2",
		},
		{
			name:  "a blank page in a turn-in line",
			files: map[string]string{"talk.yaml": replace(talk, "turn_in: He told you, then.", `turn_in: ["", "He told you, then."]`)},
			file:  "talk.yaml", fault: faultBlankPage, detail: "turn_in page 1",
		},
		{
			name:  "an in-progress line of no pages",
			files: map[string]string{"talk.yaml": talk + "  in_progress: []\n"},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "in_progress",
		},
		{
			name:  "a blank in-progress line",
			files: map[string]string{"talk.yaml": talk + "  in_progress: \"  \"\n"},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "in_progress",
		},
		{
			name:  "a blank page in an in-progress line",
			files: map[string]string{"talk.yaml": talk + "  in_progress: [Not yet., \" \"]\n"},
			file:  "talk.yaml", fault: faultBlankPage, detail: "in_progress page 2",
		},
		{
			name:  "a quest line's page that is not words",
			files: map[string]string{"talk.yaml": replace(talk, "offer: Go and see him.", "offer:\n    - say: Go and see him.")},
			file:  "talk.yaml", fault: faultUnreadable,
		},
		{
			name:  "a quest line that is neither words nor a list",
			files: map[string]string{"talk.yaml": replace(talk, "offer: Go and see him.", "offer:\n    say: Go and see him.")},
			file:  "talk.yaml", fault: faultUnreadable, detail: "a quest line is one passage or a list of pages",
		},
		{
			name:  "a talk objective's line of no pages",
			files: map[string]string{"talk.yaml": replace(talk, "line: Your name, then.", "line: []")},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "objective 1 line",
		},
		{
			name:  "a blank page in a talk objective's line",
			files: map[string]string{"talk.yaml": replace(talk, "line: Your name, then.", `line: ["Your name, then.", "", Go.]`)},
			file:  "talk.yaml", fault: faultBlankPage, detail: "objective 1 line page 2",
		},
		{
			name:  "a line of pages on an objective no NPC is talked to",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "    label: Come back\n", "    label: Come back\n    line: [Welcome back.]\n")},
			file:  "kill.yaml", fault: faultLineOffTalk, detail: "objective 2 line on run_escaped",
		},
		{
			name:  "a talk objective naming no NPC",
			files: map[string]string{"talk.yaml": replace(talk, "    filter:\n      npc: confessor\n", "")},
			file:  "talk.yaml", fault: faultTalkNamesNoNPC, detail: "objective 1",
		},
		{
			name:  "a talk objective with no line",
			files: map[string]string{"talk.yaml": replace(talk, "    line: Your name, then.\n", "")},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "objective 1 line",
		},
		{
			name:  "a talk objective with a blank line",
			files: map[string]string{"talk.yaml": replace(talk, "line: Your name, then.", `line: "  "`)},
			file:  "talk.yaml", fault: faultMissingQuestLine, detail: "objective 1 line",
		},
		{
			name:  "a line on an objective no NPC is talked to",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "    label: Come back\n", "    label: Come back\n    line: Welcome back.\n")},
			file:  "kill.yaml", fault: faultLineOffTalk, detail: "objective 2 line on run_escaped",
		},
		{
			name:  "no id",
			files: map[string]string{"talk.yaml": replace(talk, "id: talk\n", "")},
			file:  "talk.yaml", fault: faultMissing, detail: "id",
		},
		{
			name:  "an id too long for its reward keys",
			files: map[string]string{"talk.yaml": replace(talk, "id: talk\n", "id: "+strings.Repeat("t", maxQuestIDLength+1)+"\n")},
			file:  "talk.yaml", fault: faultIDTooLong, detail: fmt.Sprintf("%d characters, at most %d", maxQuestIDLength+1, maxQuestIDLength),
		},
		{
			name:  "no name",
			files: map[string]string{"talk.yaml": replace(talk, "name: A Word\n", "")},
			file:  "talk.yaml", fault: faultMissing, detail: "name",
		},
		{
			// every objective has its objective note (owner, 2026-12-11, at the browser check)
			name:  "no note",
			files: map[string]string{"talk.yaml": replace(talk, "    note: He has your name.\n", "")},
			file:  "talk.yaml", fault: faultMissing, detail: "objective 1 note",
		},
		{
			name:  "a blank note",
			files: map[string]string{"talk.yaml": replace(talk, "    note: He has your name.\n", "    note: \"  \"\n")},
			file:  "talk.yaml", fault: faultMissing, detail: "objective 1 note",
		},
		{
			name:  "no label",
			files: map[string]string{"talk.yaml": replace(talk, "    label: Speak with the Confessor\n", "")},
			file:  "talk.yaml", fault: faultMissing, detail: "objective 1 label",
		},
		{
			name:  "negative gold",
			files: map[string]string{"talk.yaml": replace(talk, "gold: 10", "gold: -10")},
			file:  "talk.yaml", fault: faultBadAmount, detail: "gold -10",
		},
		{
			name:  "an item quantity of 0",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "quantity: 2", "quantity: 0")},
			file:  "kill.yaml", fault: faultBadAmount, detail: "item 1 quantity 0",
		},
		{
			name:  "unknown field",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden", "giver: warden\nreward_gold: 5")},
			file:  "talk.yaml", fault: faultUnreadable, detail: "reward_gold",
		},
		{
			name:  "not YAML",
			files: map[string]string{"talk.yaml": "id: [talk\n"},
			file:  "talk.yaml", fault: faultUnreadable,
		},
		{
			name:  "empty file",
			files: map[string]string{"talk.yaml": ""},
			file:  "talk.yaml", fault: faultUnreadable, detail: "empty",
		},
		{
			name:  "two documents in one file",
			files: map[string]string{"talk.yaml": talk + "---\n" + talk},
			file:  "talk.yaml", fault: faultUnreadable, detail: "one definition a file",
		},
		{
			name:  "a directory",
			files: map[string]string{"talk.yaml": talk, "more/kill.yaml": kill},
			file:  "more", fault: faultNotYAMLFile, detail: "a directory",
		},
		{
			name:  "a file that is not .yaml",
			files: map[string]string{"talk.yaml": talk, "kill.yml": kill},
			file:  "kill.yml", fault: faultNotYAMLFile,
		},

		// FS-JSMBB §A R4: quest items.
		{
			name:  "a quest item with no id",
			files: map[string]string{"carry.yaml": replace(carry, "  - id: letter\n", "  - id: \"\"\n")},
			file:  "carry.yaml", fault: faultMissing, detail: "quest item 1 id",
		},
		{
			name:  "a quest item with no name",
			files: map[string]string{"carry.yaml": replace(carry, "    name: Sealed Letter\n", "")},
			file:  "carry.yaml", fault: faultMissing, detail: "quest item 1 name",
		},
		{
			name:  "a quest item with a blank name",
			files: map[string]string{"carry.yaml": replace(carry, "name: Boar Hide", `name: "  "`)},
			file:  "carry.yaml", fault: faultMissing, detail: "quest item 2 name",
		},
		{
			name:  "a quest item with a blank description",
			files: map[string]string{"carry.yaml": replace(carry, "description: The wax is unbroken.", `description: " "`)},
			file:  "carry.yaml", fault: faultMissing, detail: "quest item 1 description",
		},
		{
			name:  "a quest item with an icon outside the set",
			files: map[string]string{"carry.yaml": replace(carry, "icon: hide", "icon: feather")},
			file:  "carry.yaml", fault: faultUnknownQuestItemIcon, detail: `quest item 2 icon "feather"`,
		},
		{
			name:  "a quest item with no icon",
			files: map[string]string{"carry.yaml": replace(carry, "    icon: scroll\n", "")},
			file:  "carry.yaml", fault: faultUnknownQuestItemIcon, detail: `quest item 1 icon ""`,
		},
		{
			name:  "an icon that is a plain item icon but no quest item's",
			files: map[string]string{"carry.yaml": replace(carry, "icon: hide", "icon: coins")},
			file:  "carry.yaml", fault: faultUnknownQuestItemIcon, detail: `quest item 2 icon "coins"`,
		},
		{
			name:  "two quest items with one id",
			files: map[string]string{"carry.yaml": replace(carry, "  - id: hide\n", "  - id: letter\n")},
			file:  "carry.yaml", fault: faultDuplicateID, detail: `quest item "letter" twice`,
		},
		{
			name:  "delivers naming no quest item",
			files: map[string]string{"carry.yaml": replace(carry, "delivers: letter", "delivers: lettr")},
			file:  "carry.yaml", fault: faultUnknownQuestItem, detail: `objective 1 delivers "lettr"`,
		},
		{
			name:  "collects naming no quest item",
			files: map[string]string{"carry.yaml": replace(carry, "collects: hide", "collects: hyde")},
			file:  "carry.yaml", fault: faultUnknownQuestItem, detail: `objective 2 collects "hyde"`,
		},
		{
			name: "delivers naming another quest's item",
			files: map[string]string{
				"carry.yaml": carry,
				"talk.yaml":  replace(talk, "    line: Your name, then.\n", "    delivers: letter\n    line: Your name, then.\n"),
			},
			file: "talk.yaml", fault: faultUnknownQuestItem, detail: `objective 1 delivers "letter"`,
		},
		{
			name: "delivers on an objective that is not npc_talked",
			files: map[string]string{"carry.yaml": replace(replace(carry,
				"    label: Bring the letter to the Confessor\n    delivers: letter\n", "    label: Bring the letter to the Confessor\n"),
				"    note: Five hides, rolled tight.\n", "    note: Five hides, rolled tight.\n  - kind: run_escaped\n    count: 1\n    label: Come back\n    delivers: letter\n    note: Back.\n")},
			file: "carry.yaml", fault: faultQuestItemOnWrongKind, detail: "objective 3 delivers on run_escaped",
		},
		{
			name:  "collects on an objective that is not monster_killed",
			files: map[string]string{"carry.yaml": replace(carry, "    delivers: letter\n", "    delivers: letter\n    collects: hide\n    chance: 0.5\n    source: From the Confessor.\n")},
			file:  "carry.yaml", fault: faultQuestItemOnWrongKind, detail: "objective 1 collects on npc_talked",
		},
		{
			name:  "chance without collects",
			files: map[string]string{"carry.yaml": replace(carry, "    delivers: letter\n", "    delivers: letter\n    chance: 0.5\n")},
			file:  "carry.yaml", fault: faultChanceOffCollect, detail: "objective 1",
		},
		{
			name:  "collects without chance",
			files: map[string]string{"carry.yaml": replace(carry, "    chance: 0.6\n", "")},
			file:  "carry.yaml", fault: faultMissing, detail: "objective 2 chance",
		},
		{
			name:  "a chance of 0",
			files: map[string]string{"carry.yaml": replace(carry, "chance: 0.6", "chance: 0")},
			file:  "carry.yaml", fault: faultBadAmount, detail: "objective 2 chance 0",
		},
		{
			name:  "a chance below 0",
			files: map[string]string{"carry.yaml": replace(carry, "chance: 0.6", "chance: -0.2")},
			file:  "carry.yaml", fault: faultBadAmount, detail: "objective 2 chance -0.2",
		},
		{
			name:  "a chance above 1",
			files: map[string]string{"carry.yaml": replace(carry, "chance: 0.6", "chance: 1.5")},
			file:  "carry.yaml", fault: faultBadAmount, detail: "objective 2 chance 1.5",
		},
		{
			name:  "a chance that is no number",
			files: map[string]string{"carry.yaml": replace(carry, "chance: 0.6", "chance: .nan")},
			file:  "carry.yaml", fault: faultBadAmount, detail: "objective 2 chance NaN",
		},
		{
			name:  "a label on a collecting objective",
			files: map[string]string{"carry.yaml": replace(carry, "    collects: hide\n", "    collects: hide\n    label: Hides\n")},
			file:  "carry.yaml", fault: faultLabelOnCollect, detail: "objective 2",
		},
		{
			name:  "a collecting objective with no source line",
			files: map[string]string{"carry.yaml": replace(carry, "    source: Dropped by boars in the Gentle Meadows.\n", "")},
			file:  "carry.yaml", fault: faultMissing, detail: "objective 2 source",
		},
		{
			name:  "a collecting objective with a blank source line",
			files: map[string]string{"carry.yaml": replace(carry, "source: Dropped by boars in the Gentle Meadows.", `source: "  "`)},
			file:  "carry.yaml", fault: faultMissing, detail: "objective 2 source",
		},
		{
			name:  "a source line on an objective that collects nothing",
			files: map[string]string{"carry.yaml": replace(carry, "    delivers: letter\n", "    delivers: letter\n    source: From the Herbwife.\n")},
			file:  "carry.yaml", fault: faultSourceOffCollect, detail: "objective 1",
		},
		{
			name:  "a quest item named by no objective",
			files: map[string]string{"carry.yaml": replace(carry, "    delivers: letter\n", "")},
			file:  "carry.yaml", fault: faultQuestItemUnnamed, detail: `"letter"`,
		},
		{
			name: "a quest item named by two objectives",
			files: map[string]string{"carry.yaml": replace(carry,
				"    note: Five hides, rolled tight.\n", "    note: Five hides, rolled tight.\n  - kind: npc_talked\n    filter:\n      npc: smith\n    count: 1\n    label: Show the smith\n    delivers: letter\n    line: Not for me.\n    note: The smith saw it.\n")},
			file: "carry.yaml", fault: faultQuestItemNamedTwice, detail: `"letter" by objectives 1 and 3`,
		},
		{
			name:  "a quest item field the file does not know",
			files: map[string]string{"carry.yaml": replace(carry, "    icon: scroll\n", "    icon: scroll\n    weight: 1\n")},
			file:  "carry.yaml", fault: faultUnreadable, detail: "weight",
		},

		// FS-S7HGK §B R8: the level range and board quests.
		{
			name:  "max_level below min_level on a board quest",
			files: map[string]string{"board.yaml": replace(board, "min_level: 1", "min_level: 5")},
			file:  "board.yaml", fault: faultMaxBelowMin, detail: "max_level 4, min_level 5",
		},
		{
			name:  "max_level below min_level on any quest",
			files: map[string]string{"talk.yaml": talk, "kill.yaml": replace(kill, "  min_level: 2\n", "  min_level: 2\n  max_level: 1\n")},
			file:  "kill.yaml", fault: faultMaxBelowMin, detail: "max_level 1, min_level 2",
		},
		{
			name:  "max_level below 0",
			files: map[string]string{"board.yaml": replace(board, "max_level: 4", "max_level: -1")},
			file:  "board.yaml", fault: faultBadAmount, detail: "max_level -1",
		},
		{
			name:  "quest prerequisites on a board quest",
			files: map[string]string{"talk.yaml": talk, "board.yaml": replace(board, "prerequisites:\n", "prerequisites:\n  quests: [talk]\n")},
			file:  "board.yaml", fault: faultBoardPrerequisite, detail: `"talk"`,
		},
		{
			name:  "a board quest as another quest's prerequisite",
			files: map[string]string{"board.yaml": board, "talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nprerequisites:\n  quests: [board]\n")},
			file:  "talk.yaml", fault: faultBoardAsPrerequisite, detail: `"board"`,
		},
		{
			name:  "a board quest turned in to another NPC",
			files: map[string]string{"board.yaml": replace(board, "giver: notice_board\n", "giver: notice_board\nturn_in: smith\n")},
			file:  "board.yaml", fault: faultBoardTurnIn, detail: `turn_in "smith"`,
		},
		{
			name:  "the board as turn-in NPC under another giver",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nturn_in: notice_board\n")},
			file:  "talk.yaml", fault: faultBoardTurnInOffBoard, detail: `giver "warden"`,
		},
		{
			name:  "a board quest with no in-progress line",
			files: map[string]string{"board.yaml": replace(board, "  in_progress: Still howling, the smith says.\n", "")},
			file:  "board.yaml", fault: faultMissingQuestLine, detail: "in_progress",
		},
		{
			name:  "a talk objective naming the board on a board quest",
			files: map[string]string{"every.yaml": replace(boardOfEveryKind, "npc: confessor", "npc: notice_board")},
			file:  "every.yaml", fault: faultTalkToBoard, detail: "objective 1",
		},
		{
			name:  "a talk objective naming the board on another quest",
			files: map[string]string{"talk.yaml": replace(talk, "npc: confessor", "npc: notice_board")},
			file:  "talk.yaml", fault: faultTalkToBoard, detail: "objective 1",
		},
		{
			name:  "a poster naming no known NPC",
			files: map[string]string{"board.yaml": replace(board, "poster: smith", "poster: smyth")},
			file:  "board.yaml", fault: faultUnknownNPC, detail: `poster "smyth"`,
		},
		{
			name:  "the board as poster",
			files: map[string]string{"board.yaml": replace(board, "poster: smith", "poster: notice_board")},
			file:  "board.yaml", fault: faultPosterIsBoard,
		},
		{
			name:  "a poster on a quest that is not a board quest",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nposter: smith\n")},
			file:  "talk.yaml", fault: faultPosterOffBoard, detail: `poster "smith"`,
		},
		// FS-S7HGK §Change X5: the cadence, and what a letter can carry.
		{
			name:  "a cadence neither daily nor weekly",
			files: map[string]string{"board.yaml": replace(board, "giver: notice_board\n", "giver: notice_board\ncadence: monthly\n")},
			file:  "board.yaml", fault: faultBadCadence, detail: `cadence "monthly"`,
		},
		{
			name:  "a cadence on a quest that is not a board quest",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\ncadence: daily\n")},
			file:  "talk.yaml", fault: faultCadenceOffBoard, detail: `cadence "daily"`,
		},
		// FS-S7HGK §Change W3: a board quest's rarity and summary.
		{
			name:  "a board quest with no rarity",
			files: map[string]string{"board.yaml": replace(board, "rarity: uncommon\n", "")},
			file:  "board.yaml", fault: faultMissing, detail: "rarity",
		},
		{
			name:  "a board quest with no summary",
			files: map[string]string{"board.yaml": replace(board, "summary: Kill five wolves in the meadows.\n", "")},
			file:  "board.yaml", fault: faultMissing, detail: "summary",
		},
		{
			name:  "a board quest with a blank summary",
			files: map[string]string{"board.yaml": replace(board, "summary: Kill five wolves in the meadows.\n", "summary: \"   \"\n")},
			file:  "board.yaml", fault: faultMissing, detail: "summary",
		},
		{
			name:  "a rarity outside the five",
			files: map[string]string{"board.yaml": replace(board, "rarity: uncommon\n", "rarity: mythic\n")},
			file:  "board.yaml", fault: faultBadRarity, detail: `rarity "mythic"`,
		},
		{
			name:  "a rarity on a quest that is not a board quest",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nrarity: rare\n")},
			file:  "talk.yaml", fault: faultRarityOffBoard, detail: `rarity "rare"`,
		},
		{
			name:  "a summary on a quest that is not a board quest",
			files: map[string]string{"talk.yaml": replace(talk, "giver: warden\n", "giver: warden\nsummary: Speak with him.\n")},
			file:  "talk.yaml", fault: faultSummaryOffBoard, detail: `summary "Speak with him."`,
		},
		{
			name:  "a summary longer than 60 characters",
			files: map[string]string{"board.yaml": replace(board, "summary: Kill five wolves in the meadows.\n", "summary: "+strings.Repeat("w", 61)+"\n")},
			file:  "board.yaml", fault: faultSummaryTooLong, detail: "61 characters, at most 60",
		},
		{
			name:  "a summary holding a line break",
			files: map[string]string{"board.yaml": replace(board, "summary: Kill five wolves in the meadows.\n", "summary: \"Kill five wolves\\nin the meadows.\"\n")},
			file:  "board.yaml", fault: faultSummaryLineBreak,
		},
		{
			name:  "a summary ending in a line break",
			files: map[string]string{"board.yaml": replace(board, "summary: Kill five wolves in the meadows.\n", "summary: |\n  Kill five wolves in the meadows.\n")},
			file:  "board.yaml", fault: faultSummaryLineBreak,
		},
		{
			name:  "a board quest rewarding experience",
			files: map[string]string{"board.yaml": replace(board, "  gold: 30\n", "  gold: 30\n  experience: 20\n")},
			file:  "board.yaml", fault: faultBoardExperience, detail: "experience 20",
		},
		{
			name:  "a board quest with more than 9 reward items",
			files: map[string]string{"board.yaml": replace(board, "  gold: 30\n", "  gold: 30\n"+rewardItems(10))},
			file:  "board.yaml", fault: faultBoardTooManyRewardItems, detail: "10 reward items, a letter holds 9 beside its gold",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			known := testKnown
			if tt.known != nil {
				known = *tt.known
			}

			catalogue, err := loadFrom(files(tt.files), known)

			require.Error(t, err)
			assert.Nil(t, catalogue, "a broken catalogue is not handed out")
			var refused *definitionError
			require.True(t, errors.As(err, &refused), "%v", err)
			assert.Equal(t, tt.file, refused.File)
			assert.Equal(t, tt.fault, refused.Fault)
			assert.Contains(t, refused.Detail, tt.detail)
			assert.Contains(t, err.Error(), tt.file, "the message names the file")
			assert.Contains(t, err.Error(), string(tt.fault), "the message names the fault")
		})
	}
}

// Every fault is reported at once, file by file, so one start names them all.
func TestLoadFrom_SeveralFaults_AllReportedInFileOrder(t *testing.T) {
	brokenTalk := strings.Replace(talk, "count: 1", "count: 0", 1)
	brokenTalk = strings.Replace(brokenTalk, "giver: warden", "giver: nobody", 1)
	brokenKill := strings.Replace(kill, "monster: bone_archer", "monster: wyrm", 1)

	_, err := loadFrom(files(map[string]string{"talk.yaml": brokenTalk, "kill.yaml": brokenKill}), testKnown)

	require.Error(t, err)
	lines := strings.Split(err.Error(), "\n")
	require.Len(t, lines, 3, err.Error())
	assert.Contains(t, lines[0], "kill.yaml")
	assert.Contains(t, lines[0], string(faultUnknownArchetype))
	assert.Contains(t, lines[1], "talk.yaml")
	assert.Contains(t, lines[1], string(faultUnknownNPC))
	assert.Contains(t, lines[2], "talk.yaml")
	assert.Contains(t, lines[2], string(faultCountBelowOne))
}

// The definitions read from a directory: no files is an empty catalogue.
func TestLoadFrom_NoFiles_EmptyCatalogue(t *testing.T) {
	catalogue, err := loadFrom(fstest.MapFS{}, testKnown)
	require.NoError(t, err)
	assert.Equal(t, 0, catalogue.Len())
	assert.Empty(t, catalogue.All())
}

func TestLoadFrom_CollectsOnTheWrongKind_RefusedOnceNotForItsChanceSourceOrLabel(t *testing.T) {
	file := strings.Replace(carry, "    delivers: letter\n", "    delivers: letter\n    collects: hide\n", 1)

	_, err := loadFrom(files(map[string]string{"carry.yaml": file}), testKnown)

	require.Error(t, err)
	assert.Contains(t, err.Error(), string(faultQuestItemOnWrongKind))
	for _, noise := range []fault{faultLabelOnCollect, faultSourceOffCollect, faultChanceOffCollect} {
		assert.NotContains(t, err.Error(), string(noise), "only the wrong kind is said")
	}
	assert.NotContains(t, err.Error(), "chance", "no missing chance on a talk objective")
}
