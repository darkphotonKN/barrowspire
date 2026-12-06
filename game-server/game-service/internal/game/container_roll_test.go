package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-1D6BX §Requirements 4–6, D1. I-1D6BX-1. FS-KX24C §A R2–R4, R10, §B. I-KX24C-1.

// Each container row's item count lands on its weights over many seeded rolls,
// and never outside them: no container ever yields more than 2 items.
func TestRollContainer_ItemCountByRow(t *testing.T) {
	tests := []struct {
		name string
		kind components.ContainerKind
		want map[int]float64
	}{
		{"a sack: 1 at 5%, else 0", components.ContainerKindSack, map[int]float64{0: 0.95, 1: 0.05}},
		{"a chest: 0 / 1 / 2 at 50 / 45 / 5%", components.ContainerKindChest, map[int]float64{0: 0.50, 1: 0.45, 2: 0.05}},
		{"a guarded treasure chest rolls the chest row", containerKindGuardedTreasure, map[int]float64{0: 0.50, 1: 0.45, 2: 0.05}},
		{"a reward chest: 1 / 2 at 85 / 15%", containerKindBetterChest, map[int]float64{1: 0.85, 2: 0.15}},
		{"a hidden cache: never an item", components.ContainerKindHiddenCache, map[int]float64{0: 1}},
		{"an unknown kind rolls the chest row", components.ContainerKind("crate"), map[int]float64{0: 0.50, 1: 0.45, 2: 0.05}},
	}
	const rolls = 6000
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			r := seeded()
			got := map[int]int{}
			for range rolls {
				p, err := s.rollContainer(r, tt.kind, chestDropAt(1))
				require.NoError(t, err)
				assert.NotNil(t, p.Items, "an empty roll is an empty list")
				requirePotionBucketOnly(t, s, p.Items)
				got[len(gearByID(s, p.Items))]++ // the potion rolls in its own bucket
			}
			for count := range got {
				assert.Contains(t, tt.want, count, "a count outside the row's weights")
			}
			for count, share := range tt.want {
				assert.InDelta(t, share, float64(got[count])/rolls, 0.02, "%d items", count)
			}
		})
	}
}

// A container's draws come in R10's order: the item count first, then each
// item's type, then the potion chance and size, then the gold chance and
// amount, then the gem slot, and every made item is in the world. A chest's
// count weights walk ascending: a draw at 0.95 of the way gives 2. FS-KX24C §A
// R5–R7, R10.
func TestRollContainer_DrawOrder_CountTypesPotionGoldThenGem(t *testing.T) {
	s := dropSession()
	// 0.96 → 2 items; type draws 0 → weapon, 20 → armor (20 / 30); potion
	// 0.2499 → a hit at 25%, its size 0; gold 0.89 → a hit at 90%, amount 5 →
	// 20; diamond 0.0299 → a hit at 3%
	r := &drawQueue{floats: []float64{0.96, 0.2499, 0, 0.89, 0.0299}, ints: []int{0, 20, 5}}
	draws := &drawCounter{lootRand: r}

	p, err := s.rollContainer(draws, components.ContainerKindChest, chestDropAt(1))

	require.NoError(t, err)
	items := itemsByID(s, p.Items)
	require.Len(t, items, 3)
	assert.Equal(t, types.ItemTypeWeapon, items[0].ItemType)
	assert.Equal(t, types.ItemTypeArmor, items[1].ItemType)
	assert.Equal(t, types.ItemTypeConsumable, items[2].ItemType, "the items, then the potion")
	assert.Equal(t, len(p.Items), itemCount(s), "every rolled item is in the world")
	assert.Equal(t, 20, p.Gold, "15 + 5 on floor 1")
	assert.Equal(t, GemDiamond, p.Gem)
	assert.Equal(t, [2]int{5, 3}, draws.draws(), "count, potion chance, size, gold chance, diamond; two types, the amount")
}

// A hidden cache's first open rolls its row in R10's order: no item draw, the
// potion chance and its size on a hit, no gold-chance draw (always gold), the
// amount, no fulgurite draw, the diamond chance. FS-0CQS4 §C R12.
// I-0CQS4-1.
func TestRollContainer_HiddenCache_DrawOrder(t *testing.T) {
	tests := []struct {
		name      string
		floats    []float64
		gold      int
		potion    bool
		gem       Gem
		wantDraws [2]int
	}{
		// potion 0.1499 hits at 15%, its size 0; amount 5 → 15; diamond 0.0199 hits at 2%
		{"a potion, 15 gold and a diamond", []float64{0.1499, 0, 0.0199}, 15, true, GemDiamond, [2]int{3, 1}},
		// potion 0.15 misses; amount 5 → 15; diamond 0.02 misses
		{"15 gold alone", []float64{0.15, 0.02}, 15, false, GemNone, [2]int{2, 1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			draws := &drawCounter{lootRand: &drawQueue{floats: tt.floats, ints: []int{5}}}

			p, err := s.rollContainer(draws, components.ContainerKindHiddenCache, chestDropAt(1))

			require.NoError(t, err)
			assert.Empty(t, gearByID(s, p.Items), "never an item")
			assert.Equal(t, tt.potion, len(p.Items) == 1)
			assert.Equal(t, tt.gold, p.Gold, "10 + 5 on floor 1")
			assert.Equal(t, tt.gem, p.Gem)
			assert.Equal(t, tt.wantDraws, draws.draws(), "potion chance, [size], diamond; the amount")
		})
	}
}

// A hidden cache always rolls 10-25 gold on floor 1 and never a fulgurite.
// FS-0CQS4 §C R12.
func TestRollContainer_HiddenCache_AlwaysGoldNeverFulgurite(t *testing.T) {
	s := dropSession()
	r := seeded()
	for range 2000 {
		p, err := s.rollContainer(r, components.ContainerKindHiddenCache, chestDropAt(1))
		require.NoError(t, err)
		require.GreaterOrEqual(t, p.Gold, 10)
		require.LessOrEqual(t, p.Gold, 25)
		require.NotEqual(t, GemFulgurite, p.Gem)
	}
}

// A reward chest always rolls gold: no chance draw, only its amount.
// FS-KX24C §A R6, §B R11.
func TestRollContainer_RewardChestAlwaysRollsGold(t *testing.T) {
	s := dropSession()
	r := seeded()
	for range 500 {
		p, err := s.rollContainer(r, containerKindBetterChest, chestDropAt(1))
		require.NoError(t, err)
		require.GreaterOrEqual(t, p.Gold, 25)
		require.LessOrEqual(t, p.Gold, 50)
	}
}

// Every container splits its items weapon / armor 20 / 30: never a ring, never
// a consumable. With the potion bucket off, every item a roll makes is the
// items bucket's, so a consumable would show here. FS-KX24C §A R4.
func TestRollContainer_SplitsWeaponArmorTwentyThirty(t *testing.T) {
	for _, kind := range []components.ContainerKind{components.ContainerKindSack, components.ContainerKindChest, containerKindBetterChest} {
		t.Run(string(kind), func(t *testing.T) {
			withoutPotionChance(t, kind)
			s := dropSession()
			r := seeded()
			byType := map[types.ItemType]int{}
			total := 0
			for total < 3000 {
				p, err := s.rollContainer(r, kind, chestDropAt(1))
				require.NoError(t, err)
				for _, item := range itemsByID(s, p.Items) {
					byType[item.ItemType]++
					total++
				}
				for _, id := range p.Items {
					s.EntityManager.RemoveEntity(id)
				}
			}
			assert.Len(t, byType, 2, "weapons and armor only: %v", byType)
			assert.InDelta(t, 0.4, float64(byType[types.ItemTypeWeapon])/float64(total), 0.03)
			assert.InDelta(t, 0.6, float64(byType[types.ItemTypeArmor])/float64(total), 0.03)
		})
	}
}

// A reward chest's items are one rarity step up from a chest's: with only
// Normal and Uncommon to roll, and Normal always rolled, a chest's items are
// Normal and a reward chest's Uncommon. FS-KX24C §B; FS-5FZ4J §F R39.
func TestRollContainer_RewardChestRollsOneRarityStepUp(t *testing.T) {
	s := dropSession()
	s.lootRarities = []lootRarity{
		{ID: "r-normal", Code: rarityNormal, DropRate: 1},
		{ID: "r-uncommon", Code: rarityUncommon, DropRate: 1e-12},
	}
	r := seeded()
	for range 200 {
		chest, err := s.rollContainer(r, components.ContainerKindChest, chestDropAt(1))
		require.NoError(t, err)
		for _, item := range itemsByID(s, chest.Items) {
			require.Equal(t, rarityNormal, item.RarityCode, "a chest's roll")
		}
		reward, err := s.rollContainer(r, containerKindBetterChest, chestDropAt(1))
		require.NoError(t, err)
		gear := gearByID(s, reward.Items)
		require.NotEmpty(t, gear, "a reward chest always holds an item")
		for _, item := range gear {
			require.Equal(t, rarityUncommon, item.RarityCode, "a reward chest's roll")
		}
	}
}

// A container whose count comes up 0 needs no pool; one that rolls an item
// from an empty pool is an error.
func TestRollContainer_EmptyPool(t *testing.T) {
	s := dropSession()
	s.itemPool = lootPool{}

	p, err := s.rollContainer(fixedRand{f: 0}, components.ContainerKindChest, chestDropAt(1))
	require.NoError(t, err)
	assert.Empty(t, p.Items)

	_, err = s.rollContainer(fixedRand{f: 0.99}, components.ContainerKindChest, chestDropAt(1))
	assert.Error(t, err)
}

// Whatever the numbers, a sack is expected to hold fewer items than a chest. R6.
func TestContainerRolls_SackExpectsFewerItemsThanAChest(t *testing.T) {
	expected := func(roll ContainerRoll) float64 {
		total, sum := 0.0, 0.0
		for _, c := range roll.ItemCounts {
			total += c.Weight
			sum += c.Weight * float64(c.Count)
		}
		return sum / total
	}
	sack := containerRollFor(components.ContainerKindSack)
	chest := containerRollFor(components.ContainerKindChest)
	assert.Less(t, expected(sack), expected(chest))
}

// sackRollsOne is a count draw that gives a sack its one item: the top 5%
// of its weights.
const sackRollsOne = 0.99

// chestRollsTwo is a count draw that gives a chest its most, 2 items: the top
// 5% of its weights.
const chestRollsTwo = 0.99

// chestsOnly never hits the sack share: every chest point holds a chest.
var chestsOnly = fixedRand{f: 1}

// kindOf is the container's kind.
func kindOf(t *testing.T, container *ecs.Entity) components.ContainerKind {
	t.Helper()
	cc, ok := container.GetComponent(ecs.ComponentTypeContainer)
	require.True(t, ok)
	return cc.(*components.ContainerComponent).Kind
}

// A chest spawn point holds a sack on a draw under SackShare, else a chest,
// and over many draws a sack about SackShare of the time. R3.
func TestSpawnedContainerKind_SackAtTheShare(t *testing.T) {
	assert.Equal(t, components.ContainerKindSack, spawnedContainerKind(fixedRand{f: SackShare - 1e-9}))
	assert.Equal(t, components.ContainerKindChest, spawnedContainerKind(fixedRand{f: SackShare}))

	r := seeded()
	const draws = 10000
	sacks := 0
	for range draws {
		if spawnedContainerKind(r) == components.ContainerKindSack {
			sacks++
		}
	}
	assert.InDelta(t, SackShare, float64(sacks)/draws, 0.02)
}

// runWithKindRand is a run built as the server builds one, its chest point's
// sack-share draw taken from r, climbed to floor 2 with its generation failed: a
// floor of buildings, whose one chest point this rule is about (every other
// floor is a dungeon, FS-M8CSE §C).
func runWithKindRand(t *testing.T, r lootRand) *Session {
	t.Helper()
	em := ecs.NewEntityManager()
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, em, &mockEventEmitter{}, &countingItemsClient{}, RunBounds())
	s.containerKindRand = r
	s.InitialSystems()
	s.InitialMapObjects(nil)
	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))
	return s
}

// A floor of buildings' one container is a sack on a share hit, else a chest,
// closed and unopened either way. R3, D6.
func TestBuildFloor_ChestPointHoldsASackAtTheShare(t *testing.T) {
	tests := []struct {
		name string
		f    float64
		want components.ContainerKind
	}{
		{"a share hit places a sack", SackShare - 1e-9, components.ContainerKindSack},
		{"a share miss places a chest", SackShare, components.ContainerKindChest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := runWithKindRand(t, fixedRand{f: tt.f})
			found := containers(s)
			require.Len(t, found, 1)
			assert.Equal(t, tt.want, kindOf(t, found[0]))
			assert.False(t, openable(t, found[0]).HasBeenOpened)
			assert.False(t, openable(t, found[0]).IsOpen)
		})
	}
}

// Every Forest clearing chest point, the guaranteed one included, holds a sack
// on a share hit and a chest otherwise, at the chest's spot. R3, D6.
func TestForlornForest_EachChestPointHoldsASackAtTheShare(t *testing.T) {
	tests := []struct {
		name string
		f    float64
		want components.ContainerKind
	}{
		{"share hits place sacks", SackShare - 1e-9, components.ContainerKindSack},
		{"share misses place chests", SackShare, components.ContainerKindChest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for _, seed := range []uint64{forestSeed, 1, 7} {
				forest, _, generated := builtForestWith(t, seed, fixedRand{f: tt.f})
				var want, got []FieldPoint
				for _, deadEnd := range assignForestClearings(generated).Chests {
					want = append(want, FieldPoint{X: deadEnd.Center.X, Y: deadEnd.Center.Y})
				}
				for _, container := range containers(forest) {
					assert.Equal(t, tt.want, kindOf(t, container))
					at := transformOf(t, container)
					got = append(got, FieldPoint{X: at.X, Y: at.Y})
				}
				assert.ElementsMatch(t, want, got, "seed %d: one container per chest clearing", seed)
			}
		})
	}
}

// sackForest is a built Forest whose every chest point holds a sack, with a
// tier I pool to drop from and its container rolls drawn from r.
func sackForest(t *testing.T, r lootRand) *Session {
	t.Helper()
	forest, _, _ := builtForestWith(t, forestSeed, fixedRand{f: 0})
	pool := dropSession()
	forest.itemPool, forest.lootRarities = pool.itemPool, pool.lootRarities
	forest.chestRand = r
	return forest
}

// A field sack's one item is kept at the place's drop factor: a keep roll
// under it keeps the item, one at it leaves the world. R7.
func TestForestSack_KeepsItsItemAtTheDropFactor(t *testing.T) {
	tests := []struct {
		name string
		keep float64
		want int
	}{
		{"a keep roll under the factor keeps it", ForestDropFactor - 1e-9, 1},
		{"a keep roll at the factor drops it", ForestDropFactor, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// draws: the level, the count (one item), the potion chance (a
			// miss), the keep roll
			forest := sackForest(t, &drawQueue{floats: []float64{sackRollsOne, 0.99, tt.keep}})
			sack, player := firstChest(t, forest)
			require.Equal(t, components.ContainerKindSack, kindOf(t, sack))

			require.NoError(t, forest.handleInteract(player, sack.ID))

			assert.Len(t, chestHolds(t, sack), tt.want)
			assert.Equal(t, tt.want, itemCount(forest), "what is not kept leaves the world")
		})
	}
}

// An empty roll still opens: the sack is open, opened, and holds nothing, in a
// run and in a field. R9, D9.
func TestOpenSack_EmptyRollLeavesItOpenedAndEmpty(t *testing.T) {
	t.Run("run", func(t *testing.T) {
		s, player := containerSession(t, 500, 500)
		s.chestRand = &drawQueue{floats: []float64{0, 0.99}} // no item, no potion
		sackID := s.AddContainer(505, 500, components.ContainerKindSack)
		sack, _ := s.EntityManager.GetEntity(sackID)

		require.NoError(t, openThrough(t, s, player, sackID))

		assert.True(t, openable(t, sack).IsOpen)
		assert.True(t, openable(t, sack).HasBeenOpened)
		assert.Empty(t, chestHolds(t, sack))
		assert.Zero(t, itemCount(s))
	})
	t.Run("field", func(t *testing.T) {
		forest := sackForest(t, &drawQueue{floats: []float64{0, 0.99}}) // no item, no potion
		sack, player := firstChest(t, forest)

		require.NoError(t, forest.handleInteract(player, sack.ID))

		assert.True(t, openable(t, sack).IsOpen)
		assert.True(t, openable(t, sack).HasBeenOpened)
		assert.Empty(t, chestHolds(t, sack))
	})
}

// A run's sack that rolls gold and no item opens empty of items, its gold
// held in it through the currency seam until its taker's take puts it in
// their pouch. FS-KX24C §A R6, §E R20; FS-T60CR §B R8.
func TestOpenSack_GoldReachesTheSeamWithTheSack(t *testing.T) {
	s, player := containerSession(t, 500, 500)
	// 0: no item (0 at 95%), 0.99: no potion, 0: the 60% gold hits, amount 0 → 3
	s.chestRand = &drawQueue{floats: []float64{0, 0.99, 0}}
	sackID := s.AddContainer(505, 500, components.ContainerKindSack)
	sack, _ := s.EntityManager.GetEntity(sackID)

	require.NoError(t, openThrough(t, s, player, sackID))

	assert.Empty(t, chestHolds(t, sack))
	assert.Equal(t, components.RunCurrency{Gold: 3}, containerOf(t, sack).Held)
	require.NoError(t, s.takeCurrency(player, sackID, types.CurrencyPartGold))
	assert.Equal(t, components.RunCurrency{Gold: 3}, pouchOf(t, delverEntity(t, s, player)))
}

// A run's sack that rolls its one item holds it, rolled once. R4, R9.
func TestOpenSack_RunRollsOneItemOnce(t *testing.T) {
	s, player := containerSession(t, 500, 500)
	s.chestRand = fixedRand{f: sackRollsOne}
	sackID := s.AddContainer(505, 500, components.ContainerKindSack)
	sack, _ := s.EntityManager.GetEntity(sackID)

	require.NoError(t, openThrough(t, s, player, sackID))
	held := chestHolds(t, sack)
	require.Len(t, held, 1)

	releaseInteraction(s, sackID, player)
	require.NoError(t, s.handleInteract(player, sackID))
	assert.Equal(t, held, chestHolds(t, sack), "rolled once")
}

// A field sack restocks on the field chest's delay, as a chest does. R10, D5.
func TestForestSack_RestocksAfterTheDelay(t *testing.T) {
	forest := sackForest(t, fixedRand{f: sackRollsOne})
	sack, player := firstChest(t, forest)
	require.NoError(t, forest.handleInteract(player, sack.ID))

	ageChests(forest, ForestChestRestockDelay-0.1)
	assert.True(t, openable(t, sack).IsOpen, "still open just before the mark")

	ageChests(forest, 0.1)
	assert.False(t, openable(t, sack).IsOpen, "closed at the mark")
	assert.False(t, openable(t, sack).HasBeenOpened, "the next open rolls again")
	assert.Empty(t, chestHolds(t, sack))
}

// A run's sack never restocks. R10.
func TestRunSack_NeverRestocks(t *testing.T) {
	run := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, RunBounds())
	sack := CreateContainerEntity(run.EntityManager, ContainerConfig{X: 100, Y: 100, Kind: components.ContainerKindSack}, []uuid.UUID{uuid.New()})
	open := openable(t, sack)
	open.IsOpen, open.HasBeenOpened = true, true

	ageChests(run, 10*ForestChestRestockDelay)
	assert.True(t, open.IsOpen)
	assert.True(t, open.HasBeenOpened)
	assert.Len(t, chestHolds(t, sack), 1)
}

// Each container row rolls its potion bucket once: at most one potion, a hit
// at the row's chance (sack 10%, chest 25%, reward chest 25%), each potion a
// health potion made Normal, item level 1, required level 1, no affixes, the
// reward chest's included (never stepped up). FS-KX24C §A R5, §B R11. I-KX24C-2.
func TestRollContainer_PotionChanceByRow(t *testing.T) {
	tests := []struct {
		name string
		kind components.ContainerKind
		want float64
	}{
		{"a sack: 10%", components.ContainerKindSack, 0.10},
		{"a chest: 25%", components.ContainerKindChest, 0.25},
		{"a guarded treasure chest rolls the chest row", containerKindGuardedTreasure, 0.25},
		{"a reward chest: 25%, not stepped up", containerKindBetterChest, 0.25},
		{"a hidden cache: 15%", components.ContainerKindHiddenCache, 0.15},
	}
	const rolls = 6000
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			r := seeded()
			hits := 0
			for range rolls {
				p, err := s.rollContainer(r, tt.kind, chestDropAt(1))
				require.NoError(t, err)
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
					require.Empty(t, item.Affixes)
				}
				require.LessOrEqual(t, potions, 1, "one potion bucket per roll")
				hits += potions
			}
			assert.InDelta(t, tt.want, float64(hits)/rolls, 0.015)
		})
	}
}

// A container's gold amount takes the party bonus, and nothing else of its
// roll does: from the same draws a chest rolls the same item count, potion
// and gem for three delvers in play as for one, and 20 gold becomes 28. Its
// potion draw at 0.25 and its diamond draw at 0.03 miss both times, as they
// would not at 0.35 or 0.042. FS-KX24C §A R10, §C R14. I-KX24C-4.
func TestRollContainer_PartyBonus_ReachesOnlyTheGold(t *testing.T) {
	roll := func(inPlay int) (Plunder, [2]int) {
		s := dropSession()
		addPartyDelvers(s, inPlay)
		// 0.5 → 1 item, type 0; potion 0.25 misses; gold 0.89 hits at 90%,
		// amount 5 → 20; diamond 0.03 misses
		draws := &drawCounter{lootRand: &drawQueue{floats: []float64{0.5, 0.25, 0.89, 0.03}, ints: []int{0, 5}}}
		p, err := s.rollContainer(draws, components.ContainerKindChest, chestDropAt(1))
		require.NoError(t, err)
		return p, draws.draws()
	}
	solo, soloDraws := roll(1)
	party, partyDraws := roll(3)

	assert.Len(t, solo.Items, 1)
	assert.Len(t, party.Items, len(solo.Items), "no bonus on the item count or the potion")
	assert.Equal(t, GemNone, party.Gem, "no bonus on the gem chance")
	assert.Equal(t, 20, solo.Gold)
	assert.Equal(t, 28, party.Gold, "20 × 1.4")
	assert.Equal(t, soloDraws, partyDraws, "the bonus adds no draw")
}
