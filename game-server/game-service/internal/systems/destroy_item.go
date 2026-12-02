package systems

import (
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* DestroyItem has the delver destroy the item in their bag, the whole stack,
* as UseItem spends one without the use: a checked-out item's instance id is
* recorded as consumed, marked destroyed, so its row is deleted when the
* delver settles; a find from the run has no row and simply goes. Its entity
* is removed and its id leaves the bag in the same step. Refused, nothing
* changed, when the delver is out of play or the item is not in their bag
* (unknown, worn, already gone): ErrUseOutOfPlay and ErrUseNotInBag, the
* reasons a use is refused for the same. FS-DQ0VV §E R32–R34.
**/
func (p *PotionSystem) DestroyItem(delver *ecs.Entity, itemID uuid.UUID) error {
	if !InPlay(delver) {
		return ErrUseOutOfPlay
	}

	lc, ok := delver.GetComponent(ecs.ComponentTypeItemIDList)
	if !ok {
		return ErrUseNotInBag
	}
	bag := lc.(*components.ItemIDListComponent)
	if !slices.Contains(bag.ItemIDs, itemID) {
		return ErrUseNotInBag
	}
	item, ok := p.itemOf(itemID)
	if !ok {
		return ErrUseNotInBag
	}

	p.spendBagItem(delver, bag, itemID, item, true)
	return nil
}
