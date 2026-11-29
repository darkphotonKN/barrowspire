package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// the four potion sizes as the catalogue holds them (FS-P9G8R §Change: Potion
// sizes S2); lesserHeal is the 10% size
var (
	greaterHeal  = lootTemplate{Config: types.ItemConfig{ItemType: types.ItemTypeConsumable, Name: "Greater Heal Potion", HealingAmount: 30, HealPercent: 30, RequiredLevel: 1}, MinItemLevel: 1}
	superiorHeal = lootTemplate{Config: types.ItemConfig{ItemType: types.ItemTypeConsumable, Name: "Superior Heal Potion", HealingAmount: 50, HealPercent: 50, RequiredLevel: 1}, MinItemLevel: 1}
	grandHeal    = lootTemplate{Config: types.ItemConfig{ItemType: types.ItemTypeConsumable, Name: "Grand Heal Potion", HealingAmount: 70, HealPercent: 70, RequiredLevel: 1}, MinItemLevel: 1}

	// potionSizes is the four sizes out of heal order, as a catalogue may list them
	potionSizes = []lootTemplate{grandHeal, lesserHeal, superiorHeal, greaterHeal}

	// manaTonic is a consumable that heals no share: never a size
	manaTonic = lootTemplate{Config: types.ItemConfig{ItemType: types.ItemTypeConsumable, Name: "Mana Tonic", HealingAmount: 5, ManaAmount: 20}, MinItemLevel: 1}
)

// The smallest size weighs Normal, the next Uncommon, then Rare and Runed: k
// sizes take the first k weights, whatever order the catalogue lists them in
// and whatever else the pool holds. FS-P9G8R §Change: Potion sizes S13.
func TestPickPotionSize_DrawsInTheLadderWeights(t *testing.T) {
	tests := []struct {
		name string
		pool []lootTemplate
		want map[string]float64
	}{
		{"four sizes", potionSizes, map[string]float64{
			"Lesser Heal Potion": 1.00, "Greater Heal Potion": 0.40, "Superior Heal Potion": 0.15, "Grand Heal Potion": 0.05}},
		{"two sizes and a tonic", []lootTemplate{grandHeal, manaTonic, greaterHeal}, map[string]float64{
			"Greater Heal Potion": 1.00, "Grand Heal Potion": 0.40}},
		{"one size", []lootTemplate{superiorHeal}, map[string]float64{"Superior Heal Potion": 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := seeded()
			const n = 100_000
			counts := map[string]int{}
			for range n {
				size, ok := pickPotionSize(r, tt.pool, testRarities)
				require.True(t, ok)
				counts[size.Config.Name]++
			}
			var sum float64
			for _, w := range tt.want {
				sum += w
			}
			assert.Len(t, counts, len(tt.want))
			for name, w := range tt.want {
				assert.InDelta(t, w/sum, float64(counts[name])/n, 0.01, name)
			}
		})
	}
}

// With no health potion template there is no potion; the antidote, the
// draught and a tonic carry no heal percent. FS-P9G8R §Change: Potion sizes S13.
func TestPickPotionSize_NoHealthPotion_YieldsNone(t *testing.T) {
	antidote := lootTemplate{Config: types.ItemConfig{ItemType: types.ItemTypeConsumable, Name: types.AntidoteName}}
	for name, pool := range map[string][]lootTemplate{
		"empty":           nil,
		"no heal percent": {manaTonic, antidote},
	} {
		t.Run(name, func(t *testing.T) {
			_, ok := pickPotionSize(seeded(), pool, testRarities)
			assert.False(t, ok)
			_, ok = rollPotion(seeded(), pool, testRarities)
			assert.False(t, ok)
		})
	}
}

// A session whose rarities failed to load weighs nothing, so it gives the
// smallest size, unrarified, as its gear drops unscaled: still item level 1,
// required level 1 whatever its template asks, no affixes.
func TestRollPotion_NoRarities_GivesTheSmallestSize(t *testing.T) {
	lesser := lesserHeal
	lesser.Config.RequiredLevel = 9
	pool := []lootTemplate{grandHeal, lesser, superiorHeal, greaterHeal}

	want := lesserHeal.Config
	want.ItemLevel, want.RequiredLevel = 1, 1

	r := seeded()
	for range 100 {
		item, ok := rollPotion(r, pool, nil)
		require.True(t, ok)
		require.Equal(t, want, item)
	}
}
