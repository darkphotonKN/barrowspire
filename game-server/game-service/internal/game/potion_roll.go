package game

import (
	"cmp"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

/*
	The potion roll (FS-P9G8R §Change: Potion sizes S12–S13): a roll that yields
	a health potion draws its size, then gives it plain. A potion has a size,
	never a rarity, so nothing that lifts gear (item level, an elite or demon
	source, a better chest's steps, the Blessing, a Fabled hit with no unique)
	reaches it. Pure: no session state, randomness injected.

	rollPotion is the one entry point: today's consumable drop (rollDrop) calls
	it, and FS-KX24C's potion bucket calls it from the container, kill and field
	rolls rather than building its own pick.
*/

// isHealthPotionTemplate is whether a template is a health potion: a
// consumable with a heal percent. The antidote, the Restoring Draught and a
// mana potion have none. FS-P9G8R §Change: Potion sizes S10.
func isHealthPotionTemplate(c types.ItemConfig) bool {
	return c.ItemType == types.ItemTypeConsumable && c.HealPercent > 0
}

/**
* rollPotion rolls one health potion from templates: its size drawn by
* pickPotionSize, then given at Normal (the rarities' Normal row, none when the
* session holds no rarities), its template's name and base stats unscaled, item
* level 1, required level 1, no affixes. ok is false when templates hold no
* health potion. FS-P9G8R §Change: Potion sizes S12.
**/
func rollPotion(r lootRand, templates []lootTemplate, rarities []lootRarity) (types.ItemConfig, bool) {
	size, ok := pickPotionSize(r, templates, rarities)
	if !ok {
		return types.ItemConfig{}, false
	}

	item := size.Config
	if normal, ok := rarityByCode(rarities, rarityNormal); ok {
		item.RarityID = normal.ID
		item.RarityCode = normal.Code
	}
	item.ItemLevel = 1
	item.RequiredLevel = 1
	item.Affixes = nil
	return item, true
}

/**
* pickPotionSize draws one size from the health potion templates, ordered by
* heal percent ascending: the k-th smallest weighs the k-th ladder rarity's
* base drop_rate_multiplier (Normal, Uncommon, Rare, Runed), read from
* rarities so a rarity re-tune moves both. No item level, floor, source or
* Blessing factor. A size past the ladder, or whose rarity row the session
* lacks, weighs 0; when nothing weighs (no rarities loaded) the smallest size
* is given, as gear still drops unscaled then. ok is false when there is no
* health potion template. FS-P9G8R §Change: Potion sizes S13.
*
* Draws one Float64 from r, none when there is no potion or nothing weighs.
**/
func pickPotionSize(r lootRand, templates []lootTemplate, rarities []lootRarity) (lootTemplate, bool) {
	sizes := make([]lootTemplate, 0, len(templates))
	for _, t := range templates {
		if !t.Unique && isHealthPotionTemplate(t.Config) {
			sizes = append(sizes, t)
		}
	}
	if len(sizes) == 0 {
		return lootTemplate{}, false
	}
	slices.SortStableFunc(sizes, func(a, b lootTemplate) int {
		return cmp.Compare(a.Config.HealPercent, b.Config.HealPercent)
	})

	weights := make([]float64, len(sizes))
	for i := range min(len(sizes), len(rarityLadder)) {
		if rarity, ok := rarityByCode(rarities, rarityLadder[i]); ok {
			weights[i] = rarity.DropRate
		}
	}
	i, _ := pickWeighted(r, weights) // nothing weighs: index 0, the smallest
	return sizes[i], true
}
