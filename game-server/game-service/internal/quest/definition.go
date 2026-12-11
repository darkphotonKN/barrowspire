package quest

import (
	"maps"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
)

// Definition is what a quest is, the same for every character: read from its
// file at startup, never from the database (FS-VHYYH §A R1–R5, ADR-0121).
type Definition struct {
	ID          string
	Name        string
	Description string
	// Giver is the quest giver's NPC id.
	Giver string
	// TurnIn is the turn-in NPC's id: the giver when the file names none.
	TurnIn string
	// Poster is the NPC id of who pinned a board quest's notice; empty for a
	// plain notice, the town's own, and on every quest that is no board quest
	// (FS-S7HGK §B R6).
	Poster string
	// Cadence is a board quest's cadence, daily or weekly, daily when the
	// file names none; empty on every quest that is no board quest
	// (FS-S7HGK §Change X1).
	Cadence Cadence
	// Rarity is a board quest's authored grade, for the player to read at a
	// glance; empty on every quest that is no board quest. Display data only:
	// checked at startup and written to the golden, never read by the draw
	// (FS-S7HGK §Change W1).
	Rarity Rarity
	// Summary is a board quest's one line of at most 60 characters saying
	// what the commission asks, written on its notice in the client; empty on
	// every quest that is no board quest (FS-S7HGK §Change W2).
	Summary       string
	Prerequisites Prerequisites
	// Objectives all count at once, in no order (R16), unless InOrder; at
	// least one.
	Objectives []Objective
	// InOrder makes the objectives steps: only the first not yet met counts,
	// and a fact that meets it spills nothing into the next (R16; owner,
	// 2026-12-11, at the browser check).
	InOrder bool
	Rewards Rewards
	Lines   QuestLines
	// QuestItems are what the quest has the character carry, in the file's
	// order, each named by exactly one objective; none for most quests
	// (FS-JSMBB §A R1, R4; ADR-0126: derived from progress, never items).
	QuestItems []QuestItem
}

// noticeBoard is the notice board's NPC id: the giver, and the turn-in NPC,
// of every board quest (FS-S7HGK §A R3, §B R4).
const noticeBoard = "notice_board"

// IsBoardQuest is whether the notice board gives the quest (FS-S7HGK §B R4).
func (d Definition) IsBoardQuest() bool {
	return d.Giver == noticeBoard
}

// boardCadence is the cadence a board quest is posted, numbered and keyed by
// (FS-S7HGK §Change X1–X4): weekly when it says so, daily otherwise.
func (d Definition) boardCadence() Cadence {
	if d.Cadence == CadenceWeekly {
		return CadenceWeekly
	}
	return CadenceDaily
}

// Rarity is a board quest's rarity (FS-S7HGK §Change W1): one of the five,
// lowest first. Not an item's rarity tier, whose names differ.
type Rarity string

const (
	RarityCommon    Rarity = "common"
	RarityUncommon  Rarity = "uncommon"
	RarityRare      Rarity = "rare"
	RarityEpic      Rarity = "epic"
	RarityLegendary Rarity = "legendary"
)

// rarities are the five rarities, lowest first.
var rarities = [...]Rarity{RarityCommon, RarityUncommon, RarityRare, RarityEpic, RarityLegendary}

// maxSummaryLength is the most characters a board quest's summary holds
// (FS-S7HGK §Change W2), counted as characters, not bytes.
const maxSummaryLength = 60

// QuestItem is one quest item of a definition (FS-JSMBB §A R1): a delivery
// item when a talk objective delivers it, a collected item when a kill
// objective collects it (R2).
type QuestItem struct {
	// ID is unique within its quest.
	ID          string
	Name        string
	Description string
	// Icon is a key of questItemIcons.
	Icon string
}

// questItemIcons is the quest-item icon set (FS-JSMBB §E R29): the plain item
// icons a quest item may be drawn with, validated at startup. The client holds
// its baked icons to the same set.
var questItemIcons = [...]string{"scroll", "gem", "skull", "generic", "hide", "pouch", "key"}

// Prerequisites are what a character must have before the quest is available
// to them; the zero value is none, and the quest is open to everyone (R3).
type Prerequisites struct {
	// Quests are the ids of the quests that must be done.
	Quests []string
	// MinLevel is the lowest character level that may accept it; 0 is none.
	MinLevel int
	// MaxLevel is the highest; 0 is none. With MinLevel it is the quest's
	// level range, both ends inclusive (FS-S7HGK §B R7).
	MaxLevel int
}

// Objective is one thing a quest asks for: a fact of Kind whose attributes
// equal every entry of Filter, Count times (R4, R15).
type Objective struct {
	Kind facts.Kind
	// Filter is attribute name to the value it must equal; empty for none.
	Filter map[string]string
	Count  int
	// Label is shown to the player beside its progress.
	Label string
	// Line is what the NPC an npc_talked objective names says about the quest
	// when the player raises it, page by page; a talk objective always has
	// one, no other kind does (R4, R55).
	Line []string
	// Note is the objective note: the quest log's words for this objective
	// once met (what happened, and for a quest step what comes next): shown under the description once the objective is met, every
	// objective having one (R4, R49; owner, 2026-12-11, at the browser check).
	Note string
	// Delivers is the id of the quest item an npc_talked objective delivers:
	// carried from the accept until this objective is met; empty for none
	// (FS-JSMBB §A R2, §B R8).
	Delivers string
	// Collects is the id of the quest item a monster_killed objective
	// collects: carried as many times as this objective's progress; empty for
	// none. Such an objective's Label is its item's name (FS-JSMBB §A R2, R3).
	Collects string
	// Chance is a collecting objective's collect chance, in (0, 1]: the chance
	// a matching kill raises it by one. Zero when it collects nothing; never
	// sent to the client (FS-JSMBB §A R2, R5, §B R10).
	Chance float64
	// Source is a collecting objective's source line: where its item comes
	// from, for the quest log and the item's tip; empty on every other
	// objective (FS-JSMBB §A R3).
	Source string
}

// Rewards are the quest rewards a turn-in gives; the zero value gives none
// (R5). A zero Gold or Experience is none of it.
type Rewards struct {
	Gold       int
	Experience int
	Items      []ItemReward
}

// ItemReward is one item template a turn-in grants into the bag, Quantity of
// it, each a bag slot.
type ItemReward struct {
	TemplateID string
	// Name is the template's display name, as the game knew it at startup.
	Name     string
	Quantity int
}

// QuestLines are what the NPCs say about the quest (R2), each line its pages
// in order: one or more passages, none blank, shown one at a time.
type QuestLines struct {
	// Offer is the giver's, offering it.
	Offer []string
	// TurnIn is the turn-in NPC's, when it is ready to turn in.
	TurnIn []string
	// InProgress is the turn-in NPC's while it is in progress; none when the
	// definition has no in-progress line.
	InProgress []string
}

// clone is a deep copy, so what the catalogue hands out never reaches back
// into it.
func (d Definition) clone() Definition {
	d.Prerequisites.Quests = slices.Clone(d.Prerequisites.Quests)
	d.Objectives = slices.Clone(d.Objectives)
	for i := range d.Objectives {
		d.Objectives[i].Filter = maps.Clone(d.Objectives[i].Filter)
		d.Objectives[i].Line = slices.Clone(d.Objectives[i].Line)
	}
	d.Rewards.Items = slices.Clone(d.Rewards.Items)
	d.QuestItems = slices.Clone(d.QuestItems)
	d.Lines.Offer = slices.Clone(d.Lines.Offer)
	d.Lines.TurnIn = slices.Clone(d.Lines.TurnIn)
	d.Lines.InProgress = slices.Clone(d.Lines.InProgress)
	return d
}
