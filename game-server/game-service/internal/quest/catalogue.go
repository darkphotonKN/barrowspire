package quest

import (
	"cmp"
	"embed"
	"fmt"
	"io/fs"
	"slices"
)

// definitionFiles are the shipped quest definitions, one file per quest,
// carried in the binary so every image has them (FS-VHYYH §A R1). The whole
// directory is embedded so a file of the wrong extension is refused, not
// skipped.
//
//go:embed definitions
var definitionFiles embed.FS

// definitionsDir is where the definitions live, relative to this package, as
// a refusal names it.
const definitionsDir = "internal/quest/definitions"

// Known is what the game knows that a definition may name, handed in by the
// startup wiring so this package reads no game internals (FS-VHYYH §A R6).
type Known struct {
	// NPCs are the NPC ids the hub and the fields place.
	NPCs []string
	// Archetypes are the monster archetypes the game has.
	Archetypes []string
	// ItemTemplates are the item templates a quest may grant: id to display
	// name.
	ItemTemplates map[string]string
	// BagCapacity is how many items a bag holds.
	BagCapacity int
}

// Catalogue is every quest definition, read and validated once, and never
// changed after: every lookup hands out a copy.
type Catalogue struct {
	// byID holds each definition once; ordered is the same in id order.
	byID    map[string]Definition
	ordered []Definition
}

// Load reads and validates the shipped definitions against what the game
// knows. Any fault refuses the whole catalogue, each named with its file; the
// caller refuses to start (FS-VHYYH §A R6).
func Load(known Known) (*Catalogue, error) {
	dir, err := fs.Sub(definitionFiles, "definitions")
	if err != nil {
		return nil, err
	}
	catalogue, err := loadFrom(dir, known)
	if err != nil {
		return nil, fmt.Errorf("quest definitions in %s:\n%w", definitionsDir, err)
	}
	return catalogue, nil
}

func newCatalogue(definitions []Definition) *Catalogue {
	c := &Catalogue{byID: make(map[string]Definition, len(definitions))}
	for _, d := range definitions {
		c.byID[d.ID] = d
		c.ordered = append(c.ordered, d)
	}
	slices.SortFunc(c.ordered, func(a, b Definition) int { return cmp.Compare(a.ID, b.ID) })
	return c
}

// Len is how many definitions there are.
func (c *Catalogue) Len() int {
	return len(c.ordered)
}

// Definition is the definition of id; false when there is none.
func (c *Catalogue) Definition(id string) (Definition, bool) {
	d, ok := c.byID[id]
	if !ok {
		return Definition{}, false
	}
	return d.clone(), true
}

// All is every definition, in id order.
func (c *Catalogue) All() []Definition {
	return c.where(func(Definition) bool { return true })
}

// GivenBy is every definition whose quest giver is the NPC npcID, in id order.
func (c *Catalogue) GivenBy(npcID string) []Definition {
	return c.where(func(d Definition) bool { return d.Giver == npcID })
}

// TurnedInTo is every definition whose turn-in NPC is npcID, in id order.
func (c *Catalogue) TurnedInTo(npcID string) []Definition {
	return c.where(func(d Definition) bool { return d.TurnIn == npcID })
}

func (c *Catalogue) where(keep func(Definition) bool) []Definition {
	out := []Definition{}
	for _, d := range c.ordered {
		if keep(d) {
			out = append(out, d.clone())
		}
	}
	return out
}
