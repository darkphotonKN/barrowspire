package game

import (
	"bytes"
	"log/slog"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-KX24C §A R1, R3, R10; §E R19–R20. I-KX24C-1.

// debugLog sends the default logger to a buffer at debug level for the test.
func debugLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: slog.LevelDebug})))
	t.Cleanup(func() { slog.SetDefault(prev) })
	return &buf
}

// A kill's draws come in R10's order: the item chance, the count, then each
// item's type, then the potion chance and size; a boss's 2–3 draws its count,
// an elite's single item none, and a boss draws no potion chance.
func TestRollKillDrop_DrawOrder_ChanceCountEachTypeThenPotion(t *testing.T) {
	t.Run("elite: chance, then one type, then the potion", func(t *testing.T) {
		s := dropSession()
		// 0.1 → under 25%; type 30 → armor (30 / 40 / 10); potion 0.0499 →
		// under 5%, its size 0
		r := &drawQueue{floats: []float64{0.1, 0.0499, 0}, ints: []int{30}}

		p := s.rollKillDrop(r, EliteMonsterDrop, 1, 0, 1)

		items := itemsByID(s, p.Items)
		require.Len(t, items, 2)
		assert.Equal(t, types.ItemTypeArmor, items[0].ItemType)
		assert.Equal(t, types.ItemTypeConsumable, items[1].ItemType, "the items, then the potion")
		assert.Empty(t, r.floats)
		assert.Empty(t, r.ints)
	})
	t.Run("boss: count, then each type, no chance draw", func(t *testing.T) {
		s := dropSession()
		// count 1 → three items; types 0 → weapon, 35 → armor, 80 → ring (35 / 45 / 20)
		r := &drawQueue{ints: []int{1, 0, 35, 80}}
		draws := &floatCounter{lootRand: r}

		p := s.rollKillDrop(draws, BossMonsterDrop, 1, 0, 1)

		items := itemsByID(s, p.Items)
		require.Len(t, items, 3)
		assert.Equal(t, []types.ItemType{types.ItemTypeWeapon, types.ItemTypeArmor, types.ItemTypeRing},
			[]types.ItemType{items[0].ItemType, items[1].ItemType, items[2].ItemType})
		assert.Empty(t, r.ints)
		assert.Zero(t, draws.floats)
	})
}

// No non-boss kill row ever yields more than one item, so none more than 2;
// a boss 2–3 and Vorsk 3–4, and none of them a consumable. FS-KX24C §A R3, R4.
func TestRollKillDrop_CountsByRow(t *testing.T) {
	tests := []struct {
		name   string
		record systems.KillRecord
		counts []int // on a hit
	}{
		{"fodder", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul}, []int{1}},
		{"brute", systems.KillRecord{Archetype: components.MonsterArchetypeTroll}, []int{1}},
		{"elite", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Elite: true}, []int{1}},
		{"boss", bloodDemonRecord(1), []int{2, 3}},
		{"Vorsk", demonRecord(1), []int{3, 4}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			row, ok := monsterDropFor(tt.record)
			require.True(t, ok)
			// the item chance at certainty, so every roll is a hit, and the
			// potion bucket left out (TestRollKillDrop_PotionChanceByRow)
			row.ItemChance, row.PotionChance = 1, 0
			s := dropSession()
			r := seeded()
			for range 2000 {
				p := s.rollKillDrop(r, row, 1, 0, 1)
				require.Contains(t, tt.counts, len(p.Items))
				for _, item := range itemsByID(s, p.Items) {
					require.NotEqual(t, types.ItemTypeConsumable, item.ItemType)
				}
				for _, id := range p.Items {
					s.EntityManager.RemoveEntity(id)
				}
			}
		})
	}
}

// Each kill row rolls its potion bucket once at the row's chance (fodder 1%,
// brute 2%, elite 5%), at most one potion a kill, a Normal health potion at
// item and required level 1; a boss and Vorsk never roll one. FS-KX24C §A R5,
// §B R11. I-KX24C-2.
func TestRollKillDrop_PotionChanceByRow(t *testing.T) {
	tests := []struct {
		name   string
		record systems.KillRecord
		want   float64
	}{
		{"fodder: 1%", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul}, 0.01},
		{"brute: 2%", systems.KillRecord{Archetype: components.MonsterArchetypeTroll}, 0.02},
		{"elite: 5%", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Elite: true}, 0.05},
		{"boss: never", bloodDemonRecord(1), 0},
		{"top boss: never", systems.KillRecord{Archetype: components.MonsterArchetypeDaagon, Boss: true}, 0},
		{"Vorsk: never", demonRecord(1), 0},
	}
	const rolls = 20000
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			row, ok := monsterDropFor(tt.record)
			require.True(t, ok)
			s := dropSession()
			r := seeded()
			hits := 0
			for range rolls {
				p := s.rollKillDrop(r, row, 1, 0, 1)
				potions := 0
				for _, item := range itemsByID(s, p.Items) {
					if item.ItemType != types.ItemTypeConsumable {
						continue
					}
					potions++
					require.Equal(t, lesserHeal.Config.Name, item.Name)
					require.Equal(t, rarityNormal, item.RarityCode)
					require.Equal(t, 1, item.ItemLevel)
					require.Equal(t, 1, item.RequiredLevel)
				}
				require.LessOrEqual(t, potions, 1, "one potion bucket per kill")
				hits += potions
				for _, id := range p.Items {
					s.EntityManager.RemoveEntity(id)
				}
			}
			assert.InDelta(t, tt.want, float64(hits)/rolls, 0.004)
		})
	}
}

// A kill's potion chance is capped at certainty: a factor that lifts it past 1
// rolls a potion with no chance draw, only the size's. FS-KX24C §A R8, R10.
func TestRollKillDrop_PotionChanceCappedAtOne(t *testing.T) {
	row := EliteMonsterDrop
	row.ItemChance = 1 // certain, so the items draw no Float64
	row.PotionChance = 0.9
	s := dropSession()
	draws := &floatCounter{lootRand: fixedRand{0.99}}

	p := s.rollKillDrop(draws, row, 1.25, 0, 1)

	items := itemsByID(s, p.Items)
	require.Len(t, items, 2, "0.9 × 1.25 caps at 1: a potion even on a 0.99 draw")
	assert.NotEqual(t, types.ItemTypeConsumable, items[0].ItemType, "the items, then the potion")
	assert.Equal(t, types.ItemTypeConsumable, items[1].ItemType)
	assert.Equal(t, 1, draws.floats, "the size's draw only")
}

// A pool with no health potion makes no potion on a hit, logs it, and the
// kill's items still roll. FS-KX24C Edge States "No potion in the pool".
func TestRollKillDrop_NoPotionInThePool_MakesNoneAndLogs(t *testing.T) {
	logs := debugLog(t)
	s := dropSession()
	s.itemPool.Consumables = nil
	row := EliteMonsterDrop
	row.ItemChance, row.PotionChance = 1, 0.5

	p := s.rollKillDrop(fixedRand{0}, row, 1, 0, 1)

	items := itemsByID(s, p.Items)
	require.Len(t, items, 1, "the item still rolls")
	assert.NotEqual(t, types.ItemTypeConsumable, items[0].ItemType)
	assert.Contains(t, logs.String(), "no health potion")
}
