package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/*
	Field chests: the Forest's clearing chests (FS-3QHQZ §Requirements 19). A
	field chest rolls when first opened through the Spire's chest roll, at an
	item level drawn from its place's band and kept at its place's drop factor
	(FS-X2F2H's container rule, R32). Anyone may take from it: a chest is never
	reserved. Its place's ChestRestockDelay after that first open it restocks.
	A clearing's sack is a field chest that rolls a sack's odds (FS-1D6BX
	§Requirements 7, 10).
*/

/**
* rollChest is the plunder a placed container of the kind holds on its first
* open: a field's chest roll in a field, the Spire's roll of the kind's row at
* the floor's area level anywhere else (FS-1D6BX §Requirements 4; FS-KX24C §A
* R2). The guarded treasure-room chest shares the chest row and alone in the
* Spire rolls with a Fabled chance; a reward chest's step up is its row's; a
* field never rolls Fabled (FS-M8CSE §G R32, R33, R35; FS-KX24C §A R9).
**/
func (s *Session) rollChest(kind components.ContainerKind) (Plunder, error) {
	if place, ok := s.FieldPlace(); ok {
		return s.fieldChestRoll(s.chestRand, kind, place)
	}
	if kind == containerKindGuardedTreasure {
		return s.rollContainer(s.chestRand, kind, s.guardedTreasureDrop())
	}
	return s.generateItems(kind)
}

/**
* fieldChestRoll is a field chest's roll (R19): the item level uniform in the
* place's band, then the container rule for the kind at the place's drop factor.
*
* Draws, in order: the level, the kind's row's draws (rollContainer), then one
* keep roll per item rolled.
**/
func (s *Session) fieldChestRoll(r lootRand, kind components.ContainerKind, place FieldPlace) (Plunder, error) {
	itemLevel := place.MinLevel + r.IntN(max(place.MaxLevel-place.MinLevel+1, 1))
	return s.fieldContainerRoll(r, kind, itemLevel, place.DropFactor)
}

/**
* restockFieldChests is a field's chests on its tick (R19): each chest opened
* at least once ages by deltaTime from that first open, and once it has stood
* open its place's ChestRestockDelay it restocks: whatever it still holds
* leaves the world, it closes, and its next opening rolls afresh. What was
* taken from it before then is the taker's. A run's chests, and a place that
* names no delay, never restock. A sack restocks as a chest does (FS-1D6BX
* §Requirements 10). It runs on the tick, unlocked, as the piles do; the delay
* is the one cached as the channel was built.
**/
func (s *Session) restockFieldChests(deltaTime float64, entities []*ecs.Entity) {
	s.mu.RLock()
	restockDelay := s.chestRestockDelay
	s.mu.RUnlock()

	if restockDelay <= 0 {
		return
	}

	for _, entity := range entities {
		cc, ok := entity.GetComponent(ecs.ComponentTypeContainer)
		if !ok {
			continue
		}
		chest, ok := cc.(*components.ContainerComponent)
		if !ok || !restocks(chest.Kind) {
			continue
		}
		oc, ok := entity.GetComponent(ecs.ComponentTypeOpenable)
		if !ok {
			continue
		}
		openable := oc.(*components.OpenableComponent)
		if !openable.HasBeenOpened {
			continue
		}

		chest.OpenedFor += deltaTime
		if chest.OpenedFor < restockDelay {
			continue
		}

		if lc, ok := entity.GetComponent(ecs.ComponentTypeItemIDList); ok {
			held := lc.(*components.ItemIDListComponent)
			for _, itemID := range held.ItemIDs {
				s.EntityManager.RemoveEntity(itemID)
			}
			held.ItemIDs = nil
		}
		openable.IsOpen, openable.HasBeenOpened = false, false
		chest.OpenedFor = 0
	}
}

// restocks is whether a field container of the kind restocks: a chest or a
// sack, never a drop pile.
func restocks(kind components.ContainerKind) bool {
	return kind == components.ContainerKindChest || kind == components.ContainerKindSack
}
