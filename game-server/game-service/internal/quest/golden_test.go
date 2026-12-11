package quest

import (
	"encoding/json"
	"flag"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §A R8; story 38. I-VHYYH-3.

var updateQuestsGolden = flag.Bool("update", false, "rewrite the quests golden the client is held to")

/*
questsGoldenPath is the client's copy of the definitions (R8): what it shows
of each quest, written here from the shipped definitions and never
hand-edited, on either side. A deliberate change to a definition is
`go test ./internal/quest -run TestDefinitions_MatchTheGolden -update` in
game-service, committed with the definition.
*/
var questsGoldenPath = filepath.Join("..", "..", "..", "..", "game-client", "src", "data", "quests.golden.json")

// goldenKnown is what the shipped definitions name: the NPCs, archetypes,
// places and item templates the game holds (the wiring's own test holds them
// to the game's real lists, config/quests_test.go).
var goldenKnown = Known{
	NPCs:          []string{"warden", "confessor", "gravedigger", "bellringer", "herbwife", "cottar", "pilgrim", "ploughman", noticeBoard, "smith", "chandler", "alewife", "widower", "veteran", "drover", "penitent", "goodwife"},
	Archetypes:    []string{"boar", "wolf"},
	Places:        []string{facts.PlaceSpire, "gentle_meadows"},
	ItemTemplates: map[string]string{"aa900000-0000-0000-0000-000000000002": "Restoring Draught", "aa900000-0000-0000-0000-000000000003": "Superior Heal Potion", "aa900000-0000-0000-0000-000000000004": "Grand Heal Potion"},
	BagCapacity:   30,
}

type questsGolden struct {
	Quests []goldenQuest `json:"quests"`
}

type goldenQuest struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Giver       string `json:"giver"`
	TurnIn      string `json:"turn_in"`
	Poster      string `json:"poster"`
	// Cadence is a board quest's, daily or weekly; empty on every other quest
	// (FS-S7HGK §Change X6).
	Cadence string `json:"cadence"`
	// Rarity and Summary are a board quest's, for its notice; empty strings
	// on every other quest (FS-S7HGK §Change W4).
	Rarity        string             `json:"rarity"`
	Summary       string             `json:"summary"`
	Prerequisites goldenPrerequisite `json:"prerequisites"`
	InOrder       bool               `json:"in_order"`
	Objectives    []goldenObjective  `json:"objectives"`
	Rewards       goldenRewards      `json:"rewards"`
	QuestLines    goldenQuestLines   `json:"quest_lines"`
	QuestItems    []goldenQuestItem  `json:"quest_items"`
}

// goldenQuestItem is a quest item as the client draws it (FS-JSMBB §A R5).
type goldenQuestItem struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
	Icon        string `json:"icon"`
}

type goldenPrerequisite struct {
	Quests   []string `json:"quests"`
	MinLevel int      `json:"min_level"`
	MaxLevel int      `json:"max_level"`
}

type goldenObjective struct {
	Label  string            `json:"label"`
	Count  int               `json:"count"`
	Kind   string            `json:"kind"`
	Filter map[string]string `json:"filter"`
	Line   []string          `json:"line,omitempty"`
	Note   string            `json:"note"`
	// FS-JSMBB §A R5: the quest item delivered or collected, and a collecting
	// objective's source line; never its collect chance.
	Delivers string `json:"delivers,omitempty"`
	Collects string `json:"collects,omitempty"`
	Source   string `json:"source,omitempty"`
}

type goldenRewards struct {
	Gold       int               `json:"gold"`
	Experience int               `json:"experience"`
	Items      []goldenItemsLine `json:"items"`
}

type goldenItemsLine struct {
	TemplateID string `json:"template_id"`
	Name       string `json:"name"`
	Quantity   int    `json:"quantity"`
}

// goldenQuestLines carries each quest line as its pages, a list however the
// file wrote it (R2): the client reads one shape.
type goldenQuestLines struct {
	Offer      []string `json:"offer"`
	TurnIn     []string `json:"turn_in"`
	InProgress []string `json:"in_progress,omitempty"`
}

// goldenOf is the golden's shape filled from the catalogue, in id order.
func goldenOf(catalogue *Catalogue) questsGolden {
	golden := questsGolden{Quests: []goldenQuest{}}
	for _, d := range catalogue.All() {
		q := goldenQuest{
			ID: d.ID, Name: d.Name, Description: d.Description, Giver: d.Giver, TurnIn: d.TurnIn, Poster: d.Poster, Cadence: string(d.Cadence),
			Rarity: string(d.Rarity), Summary: d.Summary,
			Prerequisites: goldenPrerequisite{Quests: append([]string{}, d.Prerequisites.Quests...), MinLevel: d.Prerequisites.MinLevel, MaxLevel: d.Prerequisites.MaxLevel},
			InOrder:       d.InOrder,
			Objectives:    []goldenObjective{},
			Rewards:       goldenRewards{Gold: d.Rewards.Gold, Experience: d.Rewards.Experience, Items: []goldenItemsLine{}},
			QuestLines:    goldenQuestLines{Offer: d.Lines.Offer, TurnIn: d.Lines.TurnIn, InProgress: d.Lines.InProgress},
			QuestItems:    []goldenQuestItem{},
		}
		for _, o := range d.Objectives {
			q.Objectives = append(q.Objectives, goldenObjective{Label: o.Label, Count: o.Count, Kind: string(o.Kind), Filter: o.Filter, Line: o.Line, Note: o.Note, Delivers: o.Delivers, Collects: o.Collects, Source: o.Source})
		}
		for _, item := range d.QuestItems {
			q.QuestItems = append(q.QuestItems, goldenQuestItem(item))
		}
		for _, item := range d.Rewards.Items {
			q.Rewards.Items = append(q.Rewards.Items, goldenItemsLine{TemplateID: item.TemplateID, Name: item.Name, Quantity: item.Quantity})
		}
		golden.Quests = append(golden.Quests, q)
	}
	return golden
}

// A definition changed without -update goes red here; one rewritten with
// -update goes red in the client until its reader follows.
func TestDefinitions_MatchTheGolden(t *testing.T) {
	catalogue, err := Load(goldenKnown)
	require.NoError(t, err)
	got, err := json.MarshalIndent(goldenOf(catalogue), "", "  ")
	require.NoError(t, err)
	got = append(got, '\n')

	if *updateQuestsGolden {
		require.NoError(t, os.WriteFile(questsGoldenPath, got, 0o644))
	}

	want, err := os.ReadFile(questsGoldenPath)
	require.NoError(t, err, "read the quests golden (run with -update to write it)")
	assert.JSONEq(t, string(want), string(got), "the quest definitions differ from %s: run with -update if intended", questsGoldenPath)
}

// The golden holds what R8 names of each quest.
func TestGoldenOf_HoldsWhatTheClientShows(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk, "kill.yaml": kill}), testKnown)
	require.NoError(t, err)

	golden := goldenOf(catalogue)

	require.Len(t, golden.Quests, 2)
	k := golden.Quests[0]
	assert.Equal(t, "kill", k.ID)
	assert.Equal(t, "Thin Them", k.Name)
	assert.Equal(t, "Put down bone archers.", k.Description)
	assert.Equal(t, "warden", k.Giver)
	assert.Equal(t, "smith", k.TurnIn)
	assert.Equal(t, goldenPrerequisite{Quests: []string{"talk"}, MinLevel: 2}, k.Prerequisites)
	assert.Equal(t, "Bone archers put down", k.Objectives[0].Label)
	assert.Equal(t, 10, k.Objectives[0].Count)
	assert.Empty(t, k.Objectives[0].Line, "only a talk objective has a line")
	assert.Equal(t, []goldenItemsLine{{TemplateID: potion, Name: "Superior Heal Potion", Quantity: 2}}, k.Rewards.Items)
	assert.Equal(t, goldenQuestLines{Offer: []string{"Ten of them."}, TurnIn: []string{"Good."}, InProgress: []string{"Not yet."}}, k.QuestLines)
	assert.Equal(t, "warden", golden.Quests[1].TurnIn, "the turn-in NPC defaults to the giver in the golden too")
	assert.Equal(t, []string{"Your name, then."}, golden.Quests[1].Objectives[0].Line, "a talk objective's line is in the golden (R55)")
}

// R2: the golden carries every quest line as a list of its pages, one passage
// written alone a list of one, and leaves out an in-progress line there is
// none of and the line of an objective that is no talk.
func TestGoldenOf_QuestLines_AlwaysListsOfPages(t *testing.T) {
	paged := strings.Replace(talk, "  offer: Go and see him.\n", "  offer:\n    - Go and see him.\n    - He keeps the names.\n", 1)
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": paged, "kill.yaml": kill}), testKnown)
	require.NoError(t, err)

	encoded, err := json.Marshal(goldenOf(catalogue))
	require.NoError(t, err)

	assert.Contains(t, string(encoded), `"quest_lines":{"offer":["Go and see him.","He keeps the names."],"turn_in":["He told you, then."]}`)
	assert.Contains(t, string(encoded), `"line":["Your name, then."]`)
	assert.Contains(t, string(encoded), `"quest_lines":{"offer":["Ten of them."],"turn_in":["Good."],"in_progress":["Not yet."]}`)
	assert.Equal(t, 1, strings.Count(string(encoded), `"line"`), "only the talk objective has a line")
}

// FS-JSMBB §A R5: the golden carries each quest's items (id, name,
// description, icon), each objective's delivers or collects, a collecting
// objective's label as its item's name and its source line, and never the
// collect chance: the client never rolls.
func TestGoldenOf_QuestItems_CarriedWithoutTheChance(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"carry.yaml": carry, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	golden := goldenOf(catalogue)

	c := golden.Quests[0]
	require.Equal(t, "carry", c.ID)
	assert.Equal(t, []goldenQuestItem{
		{ID: "letter", Name: "Sealed Letter", Description: "The wax is unbroken.", Icon: "scroll"},
		{ID: "hide", Name: "Boar Hide", Description: "Coarse and stinking.", Icon: "hide"},
	}, c.QuestItems)
	assert.Equal(t, "letter", c.Objectives[0].Delivers)
	assert.Empty(t, c.Objectives[0].Collects)
	assert.Equal(t, "hide", c.Objectives[1].Collects)
	assert.Equal(t, "Boar Hide", c.Objectives[1].Label, "a collecting objective's label is its item's name (R3)")
	assert.Equal(t, "Dropped by boars in the Gentle Meadows.", c.Objectives[1].Source)

	encoded, err := json.Marshal(golden)
	require.NoError(t, err)
	assert.NotContains(t, string(encoded), "chance")
	assert.NotContains(t, string(encoded), "0.6")
	assert.Contains(t, string(encoded), `"quest_items":[{"id":"letter","name":"Sealed Letter","description":"The wax is unbroken.","icon":"scroll"},`)
	assert.Contains(t, string(encoded), `"label":"Boar Hide","count":5,"kind":"monster_killed","filter":{"place":"gentle_meadows"},"note":"Five hides, rolled tight.","collects":"hide","source":"Dropped by boars in the Gentle Meadows."}`)
	assert.Equal(t, 1, strings.Count(string(encoded), `"delivers"`), "only the delivering objective names delivers")
	assert.Equal(t, 1, strings.Count(string(encoded), `"source"`), "only the collecting objective has a source line")
}

// FS-JSMBB §A R1, R5: a quest with no quest items carries an empty list, as
// it carries no item rewards.
func TestGoldenOf_NoQuestItems_AnEmptyList(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	encoded, err := json.Marshal(goldenOf(catalogue))
	require.NoError(t, err)

	assert.Contains(t, string(encoded), `"quest_items":[]`)
}

// FS-S7HGK §B R6, R7: the golden carries every quest's max_level in its
// prerequisites and its poster, empty when it has none.
func TestGoldenOf_MaxLevelAndPoster_Carried(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": board, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	golden := goldenOf(catalogue)

	b := golden.Quests[0]
	require.Equal(t, "board", b.ID)
	assert.Equal(t, goldenPrerequisite{Quests: []string{}, MinLevel: 1, MaxLevel: 4}, b.Prerequisites)
	assert.Equal(t, "smith", b.Poster)
	assert.Equal(t, "notice_board", b.TurnIn)

	encoded, err := json.Marshal(golden)
	require.NoError(t, err)
	assert.Contains(t, string(encoded), `"poster":"smith"`)
	assert.Contains(t, string(encoded), `"prerequisites":{"quests":[],"min_level":1,"max_level":4}`)
	assert.Contains(t, string(encoded), `"poster":""`, "a quest with no poster carries an empty one")
	assert.Contains(t, string(encoded), `"prerequisites":{"quests":[],"min_level":0,"max_level":0}`)
}

// FS-S7HGK §Change W4: the golden carries every quest's rarity and summary, a
// board quest's own and empty strings on every other quest.
func TestGoldenOf_RarityAndSummary_CarriedEmptyOffTheBoard(t *testing.T) {
	catalogue, err := loadFrom(files(map[string]string{"board.yaml": board, "talk.yaml": talk}), testKnown)
	require.NoError(t, err)

	golden := goldenOf(catalogue)

	b := golden.Quests[0]
	require.Equal(t, "board", b.ID)
	assert.Equal(t, "uncommon", b.Rarity)
	assert.Equal(t, "Kill five wolves in the meadows.", b.Summary)

	encoded, err := json.Marshal(golden)
	require.NoError(t, err)
	assert.Contains(t, string(encoded), `"rarity":"uncommon","summary":"Kill five wolves in the meadows."`)
	assert.Contains(t, string(encoded), `"rarity":"","summary":""`, "a quest that is no board quest carries both empty")
}
