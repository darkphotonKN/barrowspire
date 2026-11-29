package game

import (
	"log/slog"

	"github.com/google/uuid"
)

/*
	The plunder roll (FS-KX24C §A): every loot source in the Spire, a container
	on its first open or a kill, rolls its row's buckets in a fixed order:
	items, potion, gold, gem slot. What comes out is one plunder. Its item
	entities go where loot has always gone (a container's item list, a kill's
	drop pile); its gold and gem go through one seam, holdRunCurrency
	(run_currency.go), which holds them on the source for a delver's take
	(FS-KX24C §E R19–R20, FS-T60CR §B R8).
*/

// Gem is the gem slot's result: none, a diamond or a fulgurite. At most one
// per source. FS-KX24C §A R7.
type Gem string

const (
	GemNone      Gem = ""
	GemDiamond   Gem = "diamond"
	GemFulgurite Gem = "fulgurite"
)

// Plunder is what one loot source rolled: the item entities made (the items,
// then the potion), a gold amount and at most one gem. FS-KX24C §A R1.
type Plunder struct {
	Items []uuid.UUID
	Gold  int
	Gem   Gem
}

// hasCurrency is whether the plunder holds gold or a gem.
func (p Plunder) hasCurrency() bool {
	return p.Gold > 0 || p.Gem != GemNone
}

// plunderSource is where a plunder was rolled: the container opened, or a
// kill's position and killer. FS-KX24C §E R20.
type plunderSource struct {
	// ContainerID is the container's entity; for a kill, the drop pile it
	// laid for its items, uuid.Nil when it laid none.
	ContainerID uuid.UUID
	// X, Y is where it was rolled: the container's place, or where the monster fell.
	X, Y float64
	// KillerMemberID is the kill's killer, uuid.Nil for a container or when unknown.
	KillerMemberID uuid.UUID
}

/**
* rollItemsBucket makes a plunder's n items: each one's type drawn from split,
* then rolled for drop from the pool of that type (dropLoot). An item whose
* type has nothing eligible at the item level is skipped, logged, and the rest
* still roll. FS-KX24C §A R3.
*
* Draws, in order: one type draw from r per item, then that item's own draws.
**/
func (s *Session) rollItemsBucket(r lootRand, n int, split []ItemTypeWeight, drop lootDrop) []uuid.UUID {
	ids := make([]uuid.UUID, 0, n)
	for range n {
		itemType := pickItemType(r, split)
		ids = append(ids, s.dropLoot(itemType, s.itemPool.of(itemType), 1, drop)...)
	}
	return ids
}

// pickItemCount draws a row's item count from its weights, walked in order;
// a row with one outcome draws nothing. FS-KX24C §A R3, R10.
func pickItemCount(r lootRand, counts []ItemCountWeight) int {
	switch len(counts) {
	case 0:
		return 0
	case 1:
		return counts[0].Count
	}
	total := 0.0
	for _, c := range counts {
		total += c.Weight
	}
	x := r.Float64() * total
	for _, c := range counts {
		if x < c.Weight {
			return c.Count
		}
		x -= c.Weight
	}
	return counts[len(counts)-1].Count
}

/**
* rollPotionBucket is a plunder's potion bucket: one draw against chance, and
* on a hit one health potion from the session's consumable pool, its size and
* make rollPotion's (Normal, item and required level 1, no affixes, never
* Fabled or stepped up). The antidote and the Restoring Draught sit apart from
* the pool and never roll. A pool with no health potion makes none, logged.
* FS-KX24C §A R5, R10.
*
* Draws, in order: the chance, when between 0 and 1; rollPotion's, on a hit.
**/
func (s *Session) rollPotionBucket(r lootRand, chance float64) []uuid.UUID {
	if chance <= 0 {
		return nil
	}
	if chance < 1 && r.Float64() >= chance {
		return nil
	}
	potion, ok := rollPotion(r, s.itemPool.Consumables, s.lootRarities)
	if !ok {
		slog.Warn("Potion bucket hit with no health potion in the pool, making none.", "chance", chance)
		return nil
	}
	return []uuid.UUID{CreateItemEntity(s.EntityManager, potion).ID}
}
