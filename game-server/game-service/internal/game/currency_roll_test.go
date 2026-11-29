package game

import (
	"fmt"
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-KX24C §A R6, R7, R10. I-KX24C-3.

// A gold hit draws an integer uniform in the range, times the gold floor scale
// 1 + 0.15 × (floor − 1) and the party bonus, rounded half up, at least 1.
func TestRollGold_RangeTimesTheFloorScale_RoundedHalfUp(t *testing.T) {
	tests := []struct {
		name  string
		roll  GoldRoll
		floor int
		draw  int // the amount draw, from the range's low end
		bonus float64
		want  int
	}{
		{"floor 1 is unscaled, low end", GoldRoll{Chance: 1, Min: 3, Max: 8}, 1, 0, 1, 3},
		{"floor 1 is unscaled, high end", GoldRoll{Chance: 1, Min: 3, Max: 8}, 1, 5, 1, 8},
		{"floor 5 × 1.6", GoldRoll{Chance: 1, Min: 3, Max: 8}, 5, 2, 1, 8},                           // 5 × 1.6 = 8
		{"floor 5 rounds half up", GoldRoll{Chance: 1, Min: 15, Max: 30}, 5, 0, 1, 24},               // 15 × 1.6 = 24
		{"a half rounds up", GoldRoll{Chance: 1, Min: 5, Max: 5}, 3, 0, 1, 7},                        // 5 × 1.3 = 6.5
		{"under a half rounds down", GoldRoll{Chance: 1, Min: 1, Max: 4}, 2, 0, 1, 1},                // 1 × 1.15
		{"floor 6 × 1.75", GoldRoll{Chance: 1, Min: 150, Max: 300}, 6, 1, 1, 264},                    // 151 × 1.75 = 264.25
		{"the party bonus multiplies the amount", GoldRoll{Chance: 1, Min: 1, Max: 4}, 2, 0, 1.2, 1}, // 1.38
		{"no floor is floor 1", GoldRoll{Chance: 1, Min: 4, Max: 4}, 0, 0, 1, 4},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := &drawQueue{ints: []int{tt.draw}}
			assert.Equal(t, tt.want, rollGold(r, tt.roll, tt.floor, tt.bonus))
		})
	}
}

// The gold chance is one draw, none when it is 1 or 0; a miss draws no amount.
func TestRollGold_ChanceDraws(t *testing.T) {
	sack := GoldRoll{Chance: 0.6, Min: 3, Max: 8}

	hit := &drawCounter{lootRand: fixedRand{0.5999}}
	assert.Equal(t, 3, rollGold(hit, sack, 1, 1))
	assert.Equal(t, [2]int{1, 1}, hit.draws(), "the chance, then the amount")

	miss := &drawCounter{lootRand: fixedRand{0.6}}
	assert.Zero(t, rollGold(miss, sack, 1, 1))
	assert.Equal(t, [2]int{1, 0}, miss.draws(), "a miss draws no amount")

	certain := &drawCounter{lootRand: fixedRand{0.9999}}
	assert.Equal(t, 150, rollGold(certain, GoldRoll{Chance: 1, Min: 150, Max: 300}, 1, 1))
	assert.Equal(t, [2]int{0, 1}, certain.draws(), "a chance of 1 draws only the amount")

	none := &drawCounter{lootRand: fixedRand{0}}
	assert.Zero(t, rollGold(none, GoldRoll{}, 1, 1))
	assert.Equal(t, [2]int{0, 0}, none.draws(), "a row without gold draws nothing")
}

// The gem slot tests fulgurite first, then diamond on a miss; at most one gem;
// a 0 chance draws nothing; a fulgurite below its floor is a 0 chance. No
// multiplier reaches either chance.
func TestRollGem_FulguriteFirstThenDiamond(t *testing.T) {
	reward := GemRoll{Diamond: 0.05, Fulgurite: 0.0002, FulguriteMinFloor: 6}
	tests := []struct {
		name   string
		roll   GemRoll
		floor  int
		floats []float64
		want   Gem
		draws  int
	}{
		{"fulgurite hit takes the slot", reward, 6, []float64{0.0001}, GemFulgurite, 1},
		{"fulgurite miss, diamond hit", reward, 6, []float64{0.0002, 0.0499}, GemDiamond, 2},
		{"both miss", reward, 6, []float64{0.5, 0.05}, GemNone, 2},
		{"below floor 6 no fulgurite draw", reward, 5, []float64{0.0001}, GemDiamond, 1},
		{"no fulgurite row draws only the diamond", GemRoll{Diamond: 0.03}, 10, []float64{0.0299}, GemDiamond, 1},
		{"a row without gems draws nothing", GemRoll{}, 10, nil, GemNone, 0},
		{"a deep floor lifts no diamond chance", GemRoll{Diamond: 0.005}, 10, []float64{0.005}, GemNone, 1},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := &drawCounter{lootRand: &drawQueue{floats: tt.floats}}
			assert.Equal(t, tt.want, rollGem(r, tt.roll, tt.floor))
			assert.Equal(t, [2]int{tt.draws, 0}, r.draws())
		})
	}
}

// drawCounter counts the Float64 and IntN draws made on the rand it wraps.
type drawCounter struct {
	lootRand
	floats, ints int
}

func (r *drawCounter) Float64() float64 { r.floats++; return r.lootRand.Float64() }
func (r *drawCounter) IntN(n int) int   { r.ints++; return r.lootRand.IntN(n) }

// draws is the Float64 and IntN draw counts.
func (r *drawCounter) draws() [2]int { return [2]int{r.floats, r.ints} }

// currencySource is one Spire source and the currency row it rolls.
type currencySource struct {
	name string
	roll CurrencyRoll
}

// currencySources is every Spire source's currency row, found the way the
// roll finds it: a container by its kind, a kill by its record.
func currencySources(t *testing.T) []currencySource {
	t.Helper()
	kill := func(record systems.KillRecord) CurrencyRoll {
		row, ok := monsterDropFor(record)
		require.True(t, ok)
		return row.Currency
	}
	champion := systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Boss: true, Champion: true}
	return []currencySource{
		{"sack", containerRollFor(components.ContainerKindSack).Currency},
		{"chest", containerRollFor(components.ContainerKindChest).Currency},
		{"guarded chest", containerRollFor(containerKindGuardedTreasure).Currency},
		{"reward chest", containerRollFor(containerKindBetterChest).Currency},
		{"fodder", kill(systems.KillRecord{Archetype: components.MonsterArchetypeGhoul})},
		{"brute", kill(systems.KillRecord{Archetype: components.MonsterArchetypeTroll})},
		{"elite", kill(systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Elite: true})},
		{"blood demon", kill(bloodDemonRecord(1))},
		{"champion", kill(champion)},
		{"daagon", kill(systems.KillRecord{Archetype: components.MonsterArchetypeDaagon, Boss: true})},
		{"vorsk", kill(demonRecord(1))},
	}
}

// Each Spire source rolls its row's gold chance and range and its diamond
// chance, over many seeded rolls on floor 1. FS-KX24C §B R11.
func TestCurrencyRows_SeededGoldAndDiamond(t *testing.T) {
	want := map[string]struct {
		gold     float64
		min, max int
		diamond  float64
	}{
		"sack":          {0.60, 3, 8, 0},
		"chest":         {0.90, 15, 30, 0.03},
		"guarded chest": {0.90, 15, 30, 0.03},
		"reward chest":  {1, 25, 50, 0.05},
		"fodder":        {0.25, 1, 4, 0},
		"brute":         {0.40, 3, 8, 0},
		"elite":         {0.80, 8, 16, 0.005},
		"blood demon":   {1, 150, 300, 0.25},
		"champion":      {1, 150, 300, 0.25},
		"daagon":        {1, 150, 300, 0.25},
		"vorsk":         {1, 150, 300, 0.35},
	}
	const rolls = 20000
	for _, src := range currencySources(t) {
		t.Run(src.name, func(t *testing.T) {
			w, ok := want[src.name]
			require.True(t, ok)
			r := seeded()
			hits, diamonds := 0, 0
			lo, hi := math.MaxInt, 0
			for range rolls {
				gold, gem := rollCurrency(r, src.roll, 1, 1) // solo, on floor 1
				if gold > 0 {
					hits++
					lo, hi = min(lo, gold), max(hi, gold)
				}
				if gem == GemDiamond {
					diamonds++
				}
			}
			assert.InDelta(t, w.gold, float64(hits)/rolls, 0.015, "gold chance")
			assert.Equal(t, w.min, lo, "the range's low end")
			assert.Equal(t, w.max, hi, "the range's high end")
			assert.InDelta(t, w.diamond, float64(diamonds)/rolls, max(w.diamond*0.25, 0.0015), "diamond chance")
		})
	}
}

// Fulgurite is tested first, at 0.1% for a top boss and Vorsk and 0.02% for a
// reward chest on floor 6 and up; a Blood Demon, a reward chest below floor 6
// and every other source never roll it. FS-KX24C §A R7, §B R11.
func TestCurrencyRows_FulguriteOnlyWhereTheTableSays(t *testing.T) {
	chance := map[string]float64{"champion": 0.001, "daagon": 0.001, "vorsk": 0.001, "reward chest": 0.0002}
	for _, src := range currencySources(t) {
		for _, floor := range []int{5, 6, 10} {
			t.Run(fmt.Sprintf("%s on floor %d", src.name, floor), func(t *testing.T) {
				want := chance[src.name]
				if src.name == "reward chest" && floor < 6 {
					want = 0
				}
				if want == 0 {
					assert.NotEqual(t, GemFulgurite, rollGem(fixedRand{0}, src.roll.Gem, floor), "even the lowest draw")
					return
				}
				assert.Equal(t, GemFulgurite, rollGem(fixedRand{want - 1e-9}, src.roll.Gem, floor), "just under")
				assert.NotEqual(t, GemFulgurite, rollGem(fixedRand{want}, src.roll.Gem, floor), "at the chance")
			})
		}
	}
}
