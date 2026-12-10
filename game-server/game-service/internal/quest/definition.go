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
	TurnIn        string
	Prerequisites Prerequisites
	// Objectives all count at once, in no order (R16); at least one.
	Objectives []Objective
	Rewards    Rewards
	Lines      QuestLines
}

// Prerequisites are what a character must have before the quest is available
// to them; the zero value is none, and the quest is open to everyone (R3).
type Prerequisites struct {
	// Quests are the ids of the quests that must be done.
	Quests []string
	// MinLevel is the lowest character level that may accept it; 0 is none.
	MinLevel int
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

// QuestLines are what the NPCs say about the quest, each one passage (R2).
type QuestLines struct {
	// Offer is the giver's, offering it.
	Offer string
	// TurnIn is the turn-in NPC's, when it is ready to turn in.
	TurnIn string
	// InProgress is the turn-in NPC's while it is in progress; may be empty.
	InProgress string
}

// clone is a deep copy, so what the catalogue hands out never reaches back
// into it.
func (d Definition) clone() Definition {
	d.Prerequisites.Quests = slices.Clone(d.Prerequisites.Quests)
	d.Objectives = slices.Clone(d.Objectives)
	for i := range d.Objectives {
		d.Objectives[i].Filter = maps.Clone(d.Objectives[i].Filter)
	}
	d.Rewards.Items = slices.Clone(d.Rewards.Items)
	return d
}

// itemSlots is how many bag slots the item rewards take, one per item.
func (r Rewards) itemSlots() int {
	slots := 0
	for _, item := range r.Items {
		slots += item.Quantity
	}
	return slots
}
