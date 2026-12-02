package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// PotionComponent is a delver's drinking for this run: the shared drink
// cooldown and the record of the consumed items. It is added on the first
// drink and rides the body, so it survives whatever the body survives.
// FS-P9G8R §Requirements 9–12.
type PotionComponent struct {
	// CooldownRemaining is the seconds of simulation time left before the
	// delver may drink again, 0 when none. Shared by all three slots.
	CooldownRemaining float64
	// Consumed is every stored-loadout potion drunk this run, every stored
	// antidote used from the bag (FS-9JV5K §D R17), and every checked-out item
	// destroyed from the bag (FS-DQ0VV §E R32), in the order spent: its
	// item_instances id, for extraction to delete (FS-P9G8R), and a
	// copy of the item as it was, its entity being gone, for the settlement
	// record to name (FS-GV8WN §G R19). A potion looted in this run has no row
	// and is never listed.
	Consumed []ConsumedItem
}

// ConsumedItem is one stored-loadout item used up in the run, or destroyed
// from the bag (FS-DQ0VV §E R32): either way its row is deleted at settlement.
type ConsumedItem struct {
	InstanceID uuid.UUID
	Item       ItemComponent
	// Destroyed marks an item the delver destroyed rather than used up; the
	// settlement record names it so (FS-DQ0VV §E R35)
	Destroyed bool
}

func (p *PotionComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypePotion
}
