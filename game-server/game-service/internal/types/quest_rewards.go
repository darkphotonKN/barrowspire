package types

import "errors"

// What a quest turn-in's reward calls answer, shared by the clients that make
// them and the quest module that reads them (FS-VHYYH §F R39–R44, ADR-0123).

var (
	// ErrBagFull is an item grant into a bag refused because the items do not
	// all fit (BAG_FULL): nothing was granted, and its grant id stays free.
	ErrBagFull = errors.New("bag full, nothing granted")
	// ErrItemTemplateUnknown is an item grant naming a template items-service
	// does not know or cannot mint: refused before the grant, nothing granted.
	ErrItemTemplateUnknown = errors.New("item template unknown to items-service, nothing granted")
)

// TemplateGrant is one item reward as it is granted: a fresh item of the
// template, Quantity of it, each a bag slot.
type TemplateGrant struct {
	TemplateID string
	Quantity   int
}

// ExperienceGrant is character-service's answer to a keyed experience grant:
// whether this call added it (false for a key already recorded, a success
// that added nothing) and the character's level and total experience after.
type ExperienceGrant struct {
	Applied    bool
	Level      int
	Experience int64
}
