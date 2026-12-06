package game

import (
	"fmt"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// dropSession is a world with a tier I pool of every type and all five
// rarities, enough for any monster drop to roll.
func dropSession() *Session {
	return &Session{
		EntityManager: ecs.NewEntityManager(),
		worldType:     types.WorldTypeRun, // a kill's currency is held on its pile only in a run
		chestRand:     sharedLootRand{},   // a sack's empty roll draws on it
		itemPool: lootPool{
			Weapons:     []lootTemplate{longsword},
			Armor:       []lootTemplate{plateHelm},
			Rings:       []lootTemplate{ironBand},
			Consumables: []lootTemplate{lesserHeal},
		},
		lootRarities: testRarities,
	}
}

func demonRecord(level int) systems.KillRecord {
	return systems.KillRecord{
		MonsterEntityID: uuid.New(), Archetype: components.MonsterArchetypeDemon,
		Level: level, Boss: true, KillerMemberID: uuid.New(), X: 640, Y: 360, Floor: 3,
	}
}

// bloodDemonRecord is a boss on the generic boss row: any boss but Vorsk.
func bloodDemonRecord(level int) systems.KillRecord {
	record := demonRecord(level)
	record.Archetype = components.MonsterArchetypeBloodDemon
	return record
}

// dropPiles is every drop pile in the world that holds an item: a kill's item
// drop. A pile a kill laid for its currency alone (FS-T60CR §B R8) is not one;
// allDropPiles counts it too.
func dropPiles(s *Session) []*ecs.Entity {
	var piles []*ecs.Entity
	for _, pile := range allDropPiles(s) {
		if lc, ok := pile.GetComponent(ecs.ComponentTypeItemIDList); ok && len(lc.(*components.ItemIDListComponent).ItemIDs) > 0 {
			piles = append(piles, pile)
		}
	}
	return piles
}

// allDropPiles is every drop pile in the world, an itemless one too.
func allDropPiles(s *Session) []*ecs.Entity {
	var piles []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
		if ok && cc.(*components.ContainerComponent).Kind == components.ContainerKindDropPile {
			piles = append(piles, e)
		}
	}
	return piles
}

func pileItemIDs(t *testing.T, pile *ecs.Entity) []uuid.UUID {
	t.Helper()
	lc, ok := pile.GetComponent(ecs.ComponentTypeItemIDList)
	require.True(t, ok)
	return lc.(*components.ItemIDListComponent).ItemIDs
}

// Vorsk always drops 3 or 4 items, none of them Normal and none a consumable,
// each at its level, in one pile where it fell: its own row, on the boss row's
// rarity source and type split. FS-4R9M9 §Requirements 10, 21, 44, 46;
// FS-3103M §G R21.
func TestMonsterDrops_Vorsk_DropsThreeOrFourNonNormalItemsInAPile(t *testing.T) {
	row, ok := monsterDropFor(demonRecord(9))
	require.True(t, ok)
	assert.Equal(t, VorskMonsterDrop, row)
	assert.Equal(t, 1.0, row.ItemChance, "Vorsk always drops")
	assert.Equal(t, BossMonsterDrop.Source, row.Source)
	assert.Equal(t, BossMonsterDrop.TypeSplit, row.TypeSplit)

	r := seeded()
	counts := map[int]bool{}
	for range 200 {
		s := dropSession()
		newMonsterDrops(s, r).ConsumeKill(demonRecord(9))

		piles := dropPiles(s)
		require.Len(t, piles, 1)
		ids := pileItemIDs(t, piles[0])
		counts[len(ids)] = true
		require.Contains(t, []int{3, 4}, len(ids))

		for _, item := range itemsByID(s, ids) {
			assert.NotEqual(t, rarityNormal, item.RarityCode, item.Name)
			assert.NotEmpty(t, item.RarityCode, item.Name)
			assert.NotEqual(t, types.ItemTypeConsumable, item.ItemType, "Vorsk drops no consumables")
			assert.Equal(t, 9, item.ItemLevel)
		}
	}
	assert.Equal(t, map[int]bool{3: true, 4: true}, counts, "both counts occur")
}

// fixedRand rolls the same Float64 every time and 0 for every IntN.
type fixedRand struct{ f float64 }

func (r fixedRand) Float64() float64 { return r.f }
func (r fixedRand) IntN(int) int     { return 0 }

// Each kill rolls its row's item chance once: fodder 2%, brute 5%, any elite
// 25%, the demon always. FS-4R9M9 §Requirements 44; FS-KX24C §B R11.
func TestMonsterDrops_DropChance_PerArchetypeEliteAndDemon(t *testing.T) {
	ghoul, troll := components.MonsterArchetypeGhoul, components.MonsterArchetypeTroll
	tests := []struct {
		name   string
		record systems.KillRecord
		roll   float64
		drops  bool
	}{
		{"ghoul under 2%", systems.KillRecord{Archetype: ghoul}, 0.0199, true},
		{"ghoul at 2%", systems.KillRecord{Archetype: ghoul}, 0.02, false},
		{"troll under 5%", systems.KillRecord{Archetype: troll}, 0.0499, true},
		{"troll at 5%", systems.KillRecord{Archetype: troll}, 0.05, false},
		{"elite ghoul under 25%", systems.KillRecord{Archetype: ghoul, Elite: true}, 0.2499, true},
		{"elite troll at 25%", systems.KillRecord{Archetype: troll, Elite: true}, 0.25, false},
		{"demon on the highest roll", systems.KillRecord{Archetype: components.MonsterArchetypeDemon, Boss: true}, 0.9999, true},
		{"an archetype without a row drops nothing", systems.KillRecord{Archetype: "wisp"}, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			tt.record.Level = 1

			newMonsterDrops(s, fixedRand{tt.roll}).ConsumeKill(tt.record)

			if tt.drops {
				assert.Len(t, dropPiles(s), 1)
			} else {
				assert.Empty(t, dropPiles(s), "no drop, no pile")
			}
		})
	}
}

// Both tower monsters drop on the ghoul row's values: its chance, its count,
// its source and its type split. FS-M8CSE §D R20.
func TestMonsterDrops_TowerMonstersDropOnTheGhoulRow(t *testing.T) {
	ghoulRow := MonsterDrops[components.MonsterArchetypeGhoul]
	for _, archetype := range []components.MonsterArchetype{components.MonsterArchetypeBarrowThrall, components.MonsterArchetypeSpireWraith} {
		t.Run(string(archetype), func(t *testing.T) {
			row, ok := MonsterDrops[archetype]
			require.True(t, ok, "without a row it drops nothing")
			assert.Equal(t, ghoulRow, row)

			for _, tt := range []struct {
				roll  float64
				drops bool
			}{{0.0199, true}, {0.02, false}} {
				s := dropSession()
				newMonsterDrops(s, fixedRand{tt.roll}).ConsumeKill(systems.KillRecord{Archetype: archetype, Level: 1})
				if tt.drops {
					assert.Len(t, dropPiles(s), 1)
				} else {
					assert.Empty(t, dropPiles(s))
				}
			}
		})
	}
}

// A Bone Archer drops on a row of its own, the ghoul's: its chance, its count,
// its source and its type split; an elite one on the elite row. FS-B4SG9 §A R3.
func TestMonsterDrops_BoneArcherDropsOnTheGhoulRow(t *testing.T) {
	archer := components.MonsterArchetypeBoneArcher
	row, ok := MonsterDrops[archer]
	require.True(t, ok, "without a row it drops nothing")
	assert.Equal(t, GhoulMonsterDrop, row)

	tests := []struct {
		name   string
		record systems.KillRecord
		roll   float64
		drops  bool
	}{
		{"under 2%", systems.KillRecord{Archetype: archer}, 0.0199, true},
		{"at 2%", systems.KillRecord{Archetype: archer}, 0.02, false},
		{"elite under 25%", systems.KillRecord{Archetype: archer, Elite: true}, 0.2499, true},
		{"elite at 25%", systems.KillRecord{Archetype: archer, Elite: true}, 0.25, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			tt.record.Level = 1

			newMonsterDrops(s, fixedRand{tt.roll}).ConsumeKill(tt.record)

			if tt.drops {
				assert.Len(t, dropPiles(s), 1)
			} else {
				assert.Empty(t, dropPiles(s), "no drop, no pile")
			}
		})
	}
}

// Over many seeded kills the item drop rates land on the table, and only the
// demon drops more than one item; a pile without one holds the potion
// bucket's potion alone. FS-4R9M9 §Requirements 44; FS-KX24C §B R11.
func TestMonsterDrops_SeededRates_MatchTheTable(t *testing.T) {
	tests := []struct {
		name   string
		record systems.KillRecord
		rate   float64
	}{
		{"fodder", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Level: 1}, 0.02},
		{"brute", systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Level: 1}, 0.05},
		{"elite", systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Level: 1, Elite: true}, 0.25},
	}
	const kills = 4000
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			drops := newMonsterDrops(s, seeded())
			for range kills {
				drops.ConsumeKill(tt.record)
			}

			withGear := 0
			for _, pile := range dropPiles(s) {
				ids := pileItemIDs(t, pile)
				gear := gearByID(s, ids)
				if len(gear) == 0 {
					assert.Len(t, ids, 1, "a potion alone")
					continue
				}
				withGear++
				assert.Len(t, gear, 1)
			}
			assert.InDelta(t, tt.rate, float64(withGear)/kills, 0.02)
		})
	}
}

// Monster drops split by type 30 / 40 / 10, so rings drop from monsters and
// never a consumable, a potion rolling in its own bucket; the demon's
// 35 / 45 / 20 is unchanged. FS-4R9M9 §Requirements 44; FS-KX24C §A R4.
func TestMonsterDrops_TypeSplit(t *testing.T) {
	tests := []struct {
		name   string
		record systems.KillRecord
		want   map[types.ItemType]float64
	}{
		{"standard", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Level: 1, Elite: true},
			map[types.ItemType]float64{types.ItemTypeWeapon: 0.375, types.ItemTypeArmor: 0.50, types.ItemTypeRing: 0.125}},
		{"demon", demonRecord(1),
			map[types.ItemType]float64{types.ItemTypeWeapon: 0.35, types.ItemTypeArmor: 0.45, types.ItemTypeRing: 0.20}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := dropSession()
			drops := newMonsterDrops(s, seeded())
			for range 4000 {
				drops.ConsumeKill(tt.record)
			}

			got := map[types.ItemType]float64{}
			total := 0.0
			for _, pile := range dropPiles(s) {
				for _, item := range gearByID(s, pileItemIDs(t, pile)) {
					got[item.ItemType]++
					total++
				}
			}
			require.Positive(t, total)
			assert.Len(t, got, len(tt.want))
			for itemType, share := range tt.want {
				assert.InDelta(t, share, got[itemType]/total, 0.03, string(itemType))
			}
		})
	}
}

// A kill that drops lays one pile at the kill position: already open, never
// to roll items of its own, holding items at the monster's level.
// FS-4R9M9 §Requirements 10, 46.
func TestMonsterDrops_Drop_PlacesAnOpenPileAtTheKillPosition(t *testing.T) {
	s := dropSession()
	record := systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Level: 4, X: 321, Y: 654}
	// the item chance hits, the potion chance misses
	r := &drawQueue{floats: []float64{0, 0.99}}

	newMonsterDrops(s, r).ConsumeKill(record)

	piles := dropPiles(s)
	require.Len(t, piles, 1)
	tc, _ := piles[0].GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, 321.0, tc.(*components.TransformComponent).X)
	assert.Equal(t, 654.0, tc.(*components.TransformComponent).Y)
	oc, ok := piles[0].GetComponent(ecs.ComponentTypeOpenable)
	require.True(t, ok)
	assert.True(t, oc.(*components.OpenableComponent).IsOpen)
	assert.True(t, oc.(*components.OpenableComponent).HasBeenOpened, "a pile never rolls items of its own")

	items := itemsByID(s, pileItemIDs(t, piles[0]))
	require.Len(t, items, 1)
	assert.Equal(t, 4, items[0].ItemLevel)
}

// A drop whose rolled types have nothing eligible leaves no pile.
func TestMonsterDrops_NothingEligible_LeavesNoPile(t *testing.T) {
	s := dropSession()
	s.itemPool = lootPool{}

	newMonsterDrops(s, fixedRand{0}).ConsumeKill(demonRecord(5))

	assert.Empty(t, dropPiles(s))
}

// scriptedRand rolls the same Float64 every time and hands out its IntN
// rolls in order.
type scriptedRand struct {
	f    float64
	ints []int
}

func (r *scriptedRand) Float64() float64 { return r.f }
func (r *scriptedRand) IntN(int) int {
	n := r.ints[0]
	r.ints = r.ints[1:]
	return n
}

// A drop with no ring template still lays its pile with the items that did
// roll: the ring is skipped, the weapon and armor drop.
// FS-4R9M9 §Requirements 46; §Edge States (no template of a type at the ilvl).
func TestMonsterDrops_Boss_RingWithoutATemplate_SkipsOnlyTheRing(t *testing.T) {
	s := dropSession()
	s.itemPool.Rings = nil
	// 1 → three items; type rolls 0 → weapon, 99 → ring, 40 → armor (35 / 45 / 20);
	// then the boss's gold amount
	r := &scriptedRand{f: 0, ints: []int{1, 0, 99, 40, 0}}

	newMonsterDrops(s, r).ConsumeKill(bloodDemonRecord(5))

	piles := dropPiles(s)
	require.Len(t, piles, 1)
	items := itemsByID(s, pileItemIDs(t, piles[0]))
	require.Len(t, items, 2)
	assert.Equal(t, types.ItemTypeWeapon, items[0].ItemType)
	assert.Equal(t, types.ItemTypeArmor, items[1].ItemType)
	assert.Empty(t, r.ints, "every scripted roll was used")
}

// lootedRun is an unstarted run with a tier I pool of every type to drop from.
func lootedRun(t *testing.T) *Session {
	t.Helper()
	s := coopRun(t)
	pool := dropSession()
	s.itemPool, s.lootRarities = pool.itemPool, pool.lootRarities
	return s
}

// frailDemon is the boss one hit from death, rooted at (x, y).
func frailDemon(s *Session, x, y float64, level int) *ecs.Entity {
	d := CreateMonsterEntity(s.EntityManager, MonsterConfig{Archetype: components.MonsterArchetypeDemon, Boss: true, Level: level, X: x, Y: y})
	hc, _ := d.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 1
	d.RemoveComponent(ecs.ComponentTypeVelocity)
	return d
}

// Every run subscribes the drop consumer exactly once.
// FS-4R9M9 §Requirements 45.
func TestNewSession_SubscribesMonsterDropsOnce(t *testing.T) {
	s := unstartedRun(t)

	subscribed := 0
	for _, consumer := range s.killConsumers {
		if _, ok := consumer.(*monsterDrops); ok {
			subscribed++
		}
	}
	assert.Equal(t, 1, subscribed)
}

// The demon slain on a run's tick drops its pile under its corpse on that same
// tick, at its level; a delver then takes an item out of the pile like out of
// an opened chest, with other containers about. FS-4R9M9 §Requirements 45–46;
// §Acceptance Criteria "Drops" row 2.
func TestRun_SlainDemon_DropsAPileADelverTakesFrom(t *testing.T) {
	s := lootedRun(t)
	playerID, delver := placeDelver(t, s, "warrior", 500, 500)
	demon := frailDemon(s, 545, 500, 7)
	for range 3 {
		s.AddContainer(900, 900, components.ContainerKindChest) // chests about, so the pickup must find the pile
	}

	require.NoError(t, s.handleAttack(playerID, demon.ID))
	tick(s)

	piles := dropPiles(s)
	require.Len(t, piles, 1)
	tc, _ := piles[0].GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, 545.0, tc.(*components.TransformComponent).X)
	assert.Equal(t, 500.0, tc.(*components.TransformComponent).Y)
	ids := pileItemIDs(t, piles[0])
	require.GreaterOrEqual(t, len(ids), 2)
	for _, item := range itemsByID(s, ids) {
		assert.Equal(t, 7, item.ItemLevel)
	}

	taken := ids[0]
	require.NoError(t, s.handleInteract(playerID, taken))

	ic, _ := delver.GetComponent(ecs.ComponentTypeItemIDList)
	assert.Contains(t, ic.(*components.ItemIDListComponent).ItemIDs, taken)
	assert.NotContains(t, pileItemIDs(t, piles[0]), taken, "the item left the pile")
	assert.Len(t, pileItemIDs(t, piles[0]), len(ids)-1)
}

// A floor change clears a drop pile and everything still in it, by the floor
// entity exclusion rule; what a delver took from it climbs with them.
// FS-4R9M9 §Requirements 46; FS-F6F88.
func TestRegenerateFloor_ClearsDropPilesAndTheirItems(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	s.itemPool.Rings = []lootTemplate{ironBand} // as the real catalogue has, so the demon's every roll drops
	playerID := uuid.New()
	delver, _ := s.EntityManager.GetEntity(s.AddPlayer(playerID, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, ""))
	tc, _ := delver.GetComponent(ecs.ComponentTypeTransform)
	tc.(*components.TransformComponent).X, tc.(*components.TransformComponent).Y = 640, 360 // beside the pile

	s.publishKills([]systems.KillRecord{demonRecord(3)})
	piles := dropPiles(s)
	require.Len(t, piles, 1)
	ids := pileItemIDs(t, piles[0])
	require.Contains(t, []int{3, 4}, len(ids), "Vorsk's row")
	carried := ids[0]
	require.NoError(t, s.handleInteract(playerID, carried))

	require.NoError(t, s.stepFloor(components.StairsUp))

	assert.Empty(t, dropPiles(s))
	_, stands := s.EntityManager.GetEntity(piles[0].ID)
	assert.False(t, stands)
	for _, id := range ids[1:] {
		_, stands := s.EntityManager.GetEntity(id)
		assert.False(t, stands, "an item left in the pile is cleared with it")
	}
	_, kept := s.EntityManager.GetEntity(carried)
	assert.True(t, kept, "an item a delver carries climbs with them")
}

// The red bosses drop as the demon does: their MonsterDrops row is the boss
// row, and a kill lays one pile of 2 or 3 items, never a consumable, at its
// level. FS-VHGE7 §A R12; FS-M8CSE §E R26.
func TestMonsterDrops_RedBosses_DropTheBossRow(t *testing.T) {
	for _, archetype := range []components.MonsterArchetype{
		components.MonsterArchetypeBloodDemon,
		components.MonsterArchetypeDaagon,
	} {
		t.Run(string(archetype), func(t *testing.T) {
			assert.Equal(t, BossMonsterDrop, MonsterDrops[archetype])

			r := seeded()
			counts := map[int]bool{}
			for range 200 {
				s := dropSession()
				newMonsterDrops(s, r).ConsumeKill(systems.KillRecord{
					MonsterEntityID: uuid.New(), Archetype: archetype,
					Level: 11, Boss: true, KillerMemberID: uuid.New(), X: 640, Y: 360, Floor: 3,
				})

				piles := dropPiles(s)
				require.Len(t, piles, 1)
				ids := pileItemIDs(t, piles[0])
				counts[len(ids)] = true
				require.Contains(t, []int{2, 3}, len(ids))
				for _, item := range itemsByID(s, ids) {
					assert.NotEqual(t, types.ItemTypeConsumable, item.ItemType)
					assert.Equal(t, 11, item.ItemLevel)
				}
			}
			assert.Equal(t, map[int]bool{2: true, 3: true}, counts, "both counts occur")
		})
	}
}

// The floor factor is 1 up to floor 5, then 5% more for each floor above it:
// 1.05 on floor 6, 1.25 on floor 10. A record with no floor is below the rule.
// FS-M8CSE §F R28.
func TestFloorFactor_RisesAboveFloorFive(t *testing.T) {
	tests := []struct {
		floor int
		want  float64
	}{
		{0, 1}, {1, 1}, {3, 1}, {5, 1},
		{6, 1.05}, {7, 1.10}, {8, 1.15}, {9, 1.20}, {10, 1.25},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("floor %d", tt.floor), func(t *testing.T) {
			assert.InDelta(t, tt.want, floorFactor(tt.floor), 1e-9)
		})
	}
}

// A Spire kill rolls its row's chance times the factor at the floor it died on:
// floor 10 lifts fodder to 2.5%, a brute to 6.25% and an elite to 31.25%;
// floors 1-5 leave the rows as they are. FS-M8CSE §F R29; FS-KX24C §A R8.
func TestMonsterDrops_FloorFactor_LiftsTheChanceAboveFloorFive(t *testing.T) {
	ghoul, troll := components.MonsterArchetypeGhoul, components.MonsterArchetypeTroll
	const margin = 1e-9
	tests := []struct {
		name   string
		record systems.KillRecord
		chance float64
	}{
		{"ghoul on floor 10", systems.KillRecord{Archetype: ghoul, Floor: 10}, 0.025},
		{"troll on floor 10", systems.KillRecord{Archetype: troll, Floor: 10}, 0.0625},
		{"elite on floor 10", systems.KillRecord{Archetype: troll, Elite: true, Floor: 10}, 0.3125},
		{"ghoul on floor 6", systems.KillRecord{Archetype: ghoul, Floor: 6}, 0.021},
		{"ghoul on floor 5", systems.KillRecord{Archetype: ghoul, Floor: 5}, 0.02},
		{"tower monster on floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeSpireWraith, Floor: 10}, 0.025},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			tt.record.Level = 1

			under := dropSession()
			newMonsterDrops(under, fixedRand{tt.chance - margin}).ConsumeKill(tt.record)
			assert.Len(t, dropPiles(under), 1, "a roll just under the chance drops")

			over := dropSession()
			newMonsterDrops(over, fixedRand{tt.chance + margin}).ConsumeKill(tt.record)
			assert.Empty(t, dropPiles(over), "a roll just over the chance does not")
		})
	}
}

// floatCounter counts the Float64 draws made on the rand it wraps.
type floatCounter struct {
	lootRand
	floats int
}

func (r *floatCounter) Float64() float64 { r.floats++; return r.lootRand.Float64() }

// The factor cannot lift a boss past certainty: on floor 10 the boss row stays
// exactly 100% with 2 or 3 items, none a consumable. A certain item chance has
// one outcome, so it draws nothing (FS-KX24C §A R10): the kill's only Float64
// draw is a Blood Demon's diamond chance (no fulgurite chance to draw).
// FS-M8CSE §F R29.
func TestMonsterDrops_FloorFactor_CapsTheBossAtCertainty(t *testing.T) {
	floorTen := bloodDemonRecord(9)
	floorTen.Floor = 10

	certain := dropSession()
	draws := &floatCounter{lootRand: fixedRand{1}}
	newMonsterDrops(certain, draws).ConsumeKill(floorTen)
	assert.Len(t, dropPiles(certain), 1, "a draw of 1, which no real draw gives, still drops")
	assert.Equal(t, 1, draws.floats, "a certain item or gold chance draws nothing: the one draw is the diamond's")

	r := seeded()
	counts := map[int]bool{}
	for range 200 {
		s := dropSession()
		newMonsterDrops(s, r).ConsumeKill(floorTen)

		piles := dropPiles(s)
		require.Len(t, piles, 1, "a boss always drops")
		ids := pileItemIDs(t, piles[0])
		counts[len(ids)] = true
		for _, item := range itemsByID(s, ids) {
			assert.NotEqual(t, types.ItemTypeConsumable, item.ItemType)
		}
	}
	assert.Equal(t, map[int]bool{2: true, 3: true}, counts, "the count stays 2 or 3")
}

// The Fabled chance per item is by the kill's source, each times the floor
// factor: Vorsk's own base on any floor, Daa'gon's own base, any other boss
// (the blood demon, a champion) and elites only from floor 6, everything else
// nothing. FS-M8CSE §G R32 as FS-3103M §G R22 replaces its table.
func TestFabledChanceFor_MatchesTheRatesAtEachFloor(t *testing.T) {
	vorsk := func(floor int) systems.KillRecord {
		return systems.KillRecord{Archetype: components.MonsterArchetypeDemon, Boss: true, Floor: floor}
	}
	bloodDemon := func(floor int) systems.KillRecord {
		return systems.KillRecord{Archetype: components.MonsterArchetypeBloodDemon, Boss: true, Floor: floor}
	}
	champion := func(floor int) systems.KillRecord {
		return systems.KillRecord{Archetype: components.MonsterArchetypeOgreTyrant, Boss: true, Champion: true, Floor: floor}
	}
	daagon := func(floor int) systems.KillRecord {
		return systems.KillRecord{Archetype: components.MonsterArchetypeDaagon, Boss: true, Floor: floor}
	}
	elite := func(floor int) systems.KillRecord {
		return systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Elite: true, Floor: floor}
	}
	tests := []struct {
		name   string
		record systems.KillRecord
		want   float64
	}{
		{"vorsk floor 1", vorsk(1), 0.003},
		{"vorsk floor 5", vorsk(5), 0.003},
		{"vorsk floor 6", vorsk(6), 0.00315},
		{"vorsk floor 9", vorsk(9), 0.0036},
		{"vorsk floor 10", vorsk(10), 0.00375},
		{"blood demon floor 1", bloodDemon(1), 0},
		{"blood demon floor 3", bloodDemon(3), 0},
		{"blood demon floor 5", bloodDemon(5), 0},
		{"blood demon floor 6", bloodDemon(6), 0.0021},
		{"blood demon floor 9", bloodDemon(9), 0.0024},
		{"blood demon floor 10", bloodDemon(10), 0.0025},
		{"champion floor 3", champion(3), 0},
		{"champion floor 9", champion(9), 0.0024},
		{"daagon floor 1", daagon(1), 0.004},
		{"daagon floor 5", daagon(5), 0.004},
		{"daagon floor 6", daagon(6), 0.0042},
		{"daagon floor 9", daagon(9), 0.0048},
		{"daagon floor 10", daagon(10), 0.005},
		{"elite floor 1", elite(1), 0},
		{"elite floor 5", elite(5), 0},
		{"elite floor 6", elite(6), 0.00105},
		{"elite floor 9", elite(9), 0.0012},
		{"elite floor 10", elite(10), 0.00125},
		{"ghoul floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Floor: 10}, 0},
		{"troll floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Floor: 10}, 0},
		{"barrow thrall floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeBarrowThrall, Floor: 10}, 0},
		{"spire wraith floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeSpireWraith, Floor: 10}, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.InDelta(t, tt.want, fabledChanceFor(tt.record), 1e-12)
		})
	}
}

// fabledRate kills the record over and over in one world with every unique
// eligible and every kill dropping, and returns the share of items that came
// out Fabled, with how many items there were.
func fabledRate(t *testing.T, record systems.KillRecord, kills int) (float64, int) {
	t.Helper()
	s := dropSession()
	s.itemPool.Uniques = sixUniques
	drops := newMonsterDrops(s, fixedRand{0})
	record.Level = 20
	for range kills {
		drops.ConsumeKill(record)
	}

	items, fabled := 0, 0
	for _, pile := range dropPiles(s) {
		for _, item := range itemsByID(s, pileItemIDs(t, pile)) {
			items++
			if item.RarityCode == rarityFabled {
				fabled++
			}
		}
	}
	require.Positive(t, items)
	return float64(fabled) / float64(items), items
}

// The kill consumer hands each item its kill's chance. FS-M8CSE §G R32.
//
// This pins the wiring, not the rate: TestFabledChanceFor_MatchesTheRatesAtEachFloor
// pins the numbers and TestRollDrop_FabledChance_RateHoldsOnEveryTypeAndSource the
// roll. Each item's draw comes from the unseedable sharedLootRand in dropLoot, so
// the bands are set wide enough that a correct roll falls outside one less than
// about once in 10^9 runs. They catch a kill handed no chance at all; the rows
// are not sharp enough to tell near rates apart, which is the table's job.
func TestMonsterDrops_FabledRate_PerItemFromTheKill(t *testing.T) {
	const kills = 20_000
	tests := []struct {
		name      string
		record    systems.KillRecord
		low, high float64
	}{
		{"vorsk on floor 1", systems.KillRecord{Archetype: components.MonsterArchetypeDemon, Boss: true, Floor: 1}, 0.0012, 0.0054},
		{"blood demon on floor 3", systems.KillRecord{Archetype: components.MonsterArchetypeBloodDemon, Boss: true, Floor: 3}, 0, 0},
		{"blood demon on floor 9", systems.KillRecord{Archetype: components.MonsterArchetypeBloodDemon, Boss: true, Floor: 9}, 0.0008, 0.0044},
		{"daagon on floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeDaagon, Boss: true, Floor: 10}, 0.0030, 0.0075},
		{"elite on floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Elite: true, Floor: 10}, 0.00005, 0.0035},
		{"elite on floor 5", systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Elite: true, Floor: 5}, 0, 0},
		{"ghoul on floor 10", systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Floor: 10}, 0, 0},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rate, _ := fabledRate(t, tt.record, kills)
			assert.GreaterOrEqual(t, rate, tt.low)
			assert.LessOrEqual(t, rate, tt.high)
		})
	}
}

// A hit on a kill's item with no unique the kill's level allows is Runed, and
// a hit on a would-be consumable is still a unique. FS-M8CSE §G R34.
func TestRollKillDrop_FabledChance_ResolvesEachItem(t *testing.T) {
	row := GhoulMonsterDrop // one item, the standard split
	row.PotionChance = 0    // the potion tests no Fabled

	s := dropSession()
	s.itemPool.Uniques = sixUniques
	for range 200 {
		ids := s.rollKillDrop(fixedRand{0}, row, 1, 1, 20).Items
		require.Len(t, ids, 1)
		assert.Equal(t, rarityFabled, itemsByID(s, ids)[0].RarityCode)
	}

	low := dropSession()
	low.itemPool.Uniques = sixUniques
	for range 200 {
		ids := low.rollKillDrop(fixedRand{0}, row, 1, 1, 1).Items
		require.Len(t, ids, 1)
		assert.Equal(t, rarityRuned, itemsByID(low, ids)[0].RarityCode)
	}
}

// heldOnPiles is the run currency every drop pile in the world holds.
func heldOnPiles(t *testing.T, s *Session) components.RunCurrency {
	t.Helper()
	var held components.RunCurrency
	for _, pile := range allDropPiles(s) {
		h := pileHeld(t, pile)
		held.Gold += h.Gold
		held.Diamonds += h.Diamonds
		held.Fulgurite += h.Fulgurite
	}
	return held
}

// A kill rolls its row's gold and gem after its items, on the floor it died
// on, and its currency is held on its drop pile where it fell: the pile of its
// items, or one of its own when it dropped currency alone. A kill with nothing
// lays no pile. FS-KX24C §A R6–R7, R10, §E R19–R20; FS-T60CR §B R8.
func TestMonsterDrops_Currency_IsHeldOnTheKillsPile(t *testing.T) {
	t.Run("fodder gold alone lays a pile holding it", func(t *testing.T) {
		s := dropSession()
		// 0.1: the 2% item chance misses, the 25% gold chance hits; amount 0 → 1
		newMonsterDrops(s, fixedRand{0.1}).ConsumeKill(systems.KillRecord{
			Archetype: components.MonsterArchetypeGhoul, Level: 1, KillerMemberID: uuid.New(), X: 40, Y: 50, Floor: 1,
		})

		piles := allDropPiles(s)
		require.Len(t, piles, 1, "currency alone lays a pile")
		tc, _ := piles[0].GetComponent(ecs.ComponentTypeTransform)
		assert.Equal(t, [2]float64{40, 50}, [2]float64{tc.(*components.TransformComponent).X, tc.(*components.TransformComponent).Y})
		assert.Empty(t, pileItemIDs(t, piles[0]))
		assert.Equal(t, components.RunCurrency{Gold: 1}, pileHeld(t, piles[0]))
	})
	t.Run("items and gold share one pile", func(t *testing.T) {
		s := dropSession()
		// every chance hits: the boss's items and its gold
		newMonsterDrops(s, fixedRand{0}).ConsumeKill(bloodDemonRecord(1))

		piles := allDropPiles(s)
		require.Len(t, piles, 1)
		assert.NotEmpty(t, pileItemIDs(t, piles[0]))
		assert.Positive(t, pileHeld(t, piles[0]).Gold)
	})
	t.Run("gold scales with the kill's floor", func(t *testing.T) {
		s := dropSession()
		// 0.1: the gold chance hits; amount 0 → 3 × 1.6 on floor 5 = 4.8 → 5
		newMonsterDrops(s, fixedRand{0.1}).ConsumeKill(systems.KillRecord{
			Archetype: components.MonsterArchetypeTroll, Level: 1, X: 1, Y: 1, Floor: 5,
		})
		assert.Equal(t, 5, heldOnPiles(t, s).Gold)
	})
	t.Run("a miss on every bucket lays no pile", func(t *testing.T) {
		s := dropSession()
		newMonsterDrops(s, fixedRand{0.99}).ConsumeKill(systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Level: 1, Floor: 1})
		assert.Empty(t, allDropPiles(s))
	})
	t.Run("a boss always rolls gold", func(t *testing.T) {
		s := dropSession()
		// the highest draw: every chance below 1 misses, the certain gold does not
		newMonsterDrops(s, fixedRand{0.9999}).ConsumeKill(bloodDemonRecord(1))
		held := heldOnPiles(t, s)
		assert.Positive(t, held.Gold)
		assert.Zero(t, held.Diamonds+held.Fulgurite, "no gem")
	})
}

// An elite's diamond chance is its row's on any floor: the floor factor, which
// lifts its item chance on floor 10, never reaches the gem slot. FS-KX24C §A R7.
func TestMonsterDrops_DiamondChance_TakesNoFloorFactor(t *testing.T) {
	elite := systems.KillRecord{Archetype: components.MonsterArchetypeTroll, Elite: true, Level: 1, Floor: 10}

	under := dropSession()
	newMonsterDrops(under, fixedRand{EliteCurrency.Gem.Diamond - 1e-9}).ConsumeKill(elite)
	assert.Equal(t, 1, heldOnPiles(t, under).Diamonds, "just under 0.5%")

	at := dropSession()
	newMonsterDrops(at, fixedRand{EliteCurrency.Gem.Diamond}).ConsumeKill(elite)
	assert.Zero(t, heldOnPiles(t, at).Diamonds, "at 0.5%, unscaled by floor 10's 1.25")
}

// A Spire kill's potion chance is its row's times the floor factor, times
// BlessingDropFactor for a blessed killer: a roll just under it drops a potion
// in a pile, one just over drops nothing. FS-KX24C §A R8. I-KX24C-2.
func TestMonsterDrops_PotionChance_TakesTheFloorFactorAndTheBlessing(t *testing.T) {
	ghoul, troll := components.MonsterArchetypeGhoul, components.MonsterArchetypeTroll
	const margin = 1e-9
	tests := []struct {
		name    string
		record  systems.KillRecord
		blessed bool
		chance  float64
	}{
		{"fodder on floor 1", systems.KillRecord{Archetype: ghoul, Floor: 1}, false, 0.01},
		{"fodder on floor 10", systems.KillRecord{Archetype: ghoul, Floor: 10}, false, 0.0125},
		{"brute on floor 6, blessed", systems.KillRecord{Archetype: troll, Floor: 6}, true, 0.0231},
		{"elite on floor 10, blessed", systems.KillRecord{Archetype: ghoul, Elite: true, Floor: 10}, true, 0.06875},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for _, at := range []struct {
				roll  float64
				drops bool
			}{{tt.chance - margin, true}, {tt.chance + margin, false}} {
				s := dropSession()
				tt.record.Level = 1
				tt.record.KillerMemberID = uuid.New()
				killer := s.EntityManager.CreateEntity()
				killer.AddComponent(components.NewPlayerComponent(tt.record.KillerMemberID, "warrior", "Wren", false))
				if tt.blessed {
					systems.Bless(killer)
				}
				// the item chance misses, the potion draws at roll, its size,
				// then the gold and gem miss
				r := &drawQueue{floats: []float64{0.9999, at.roll, 0, 0.9999, 0.9999}}

				newMonsterDrops(s, r).ConsumeKill(tt.record)

				if !at.drops {
					assert.Empty(t, dropPiles(s), "a roll just over the chance drops nothing")
					continue
				}
				piles := dropPiles(s)
				require.Len(t, piles, 1, "a roll just under the chance drops a potion")
				items := itemsByID(s, pileItemIDs(t, piles[0]))
				require.Len(t, items, 1)
				assert.Equal(t, types.ItemTypeConsumable, items[0].ItemType)
			}
		})
	}
}

// A Spire kill's item and potion chances take the party bonus on top of the
// floor factor and the Blessing: an elite on floor 10, blessed, with three
// delvers in play rolls its item at 0.25 × 1.25 × 1.10 × 1.4 and its potion at
// 0.05 × 1.25 × 1.10 × 1.4; a roll just under drops, one just over does
// not. FS-KX24C §A R8, §C R13–R14; Edge States "Capped chances". I-KX24C-4.
func TestMonsterDrops_PartyBonus_LiftsTheKillsItemAndPotionChances(t *testing.T) {
	const margin = 1e-9
	bonus := 1.25 * BlessingDropFactor * 1.4
	tests := []struct {
		name     string
		chance   float64
		draws    func(roll float64) []float64
		itemType types.ItemType
	}{
		// the item chance at roll, its type, then the potion, gold and gem miss
		{"the item chance", EliteMonsterDrop.ItemChance * bonus,
			func(roll float64) []float64 { return []float64{roll, 0.9999, 0.9999, 0.9999} }, types.ItemTypeWeapon},
		// the item misses, the potion at roll, its size, then gold and gem miss
		{"the potion chance", EliteMonsterDrop.PotionChance * bonus,
			func(roll float64) []float64 { return []float64{0.9999, roll, 0, 0.9999, 0.9999} }, types.ItemTypeConsumable},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			for _, at := range []struct {
				roll  float64
				drops bool
			}{{tt.chance - margin, true}, {tt.chance + margin, false}} {
				s := dropSession()
				record := systems.KillRecord{Archetype: components.MonsterArchetypeGhoul, Elite: true, Level: 1, Floor: 10, KillerMemberID: uuid.New()}
				killer := s.EntityManager.CreateEntity()
				killer.AddComponent(components.NewPlayerComponent(record.KillerMemberID, "warrior", "Wren", false))
				killer.AddComponent(components.NewHealthComponent(100, 100))
				systems.Bless(killer)
				addPartyDelvers(s, 2)

				newMonsterDrops(s, &drawQueue{floats: tt.draws(at.roll)}).ConsumeKill(record)

				piles := dropPiles(s)
				if !at.drops {
					assert.Empty(t, piles, "a roll just over the chance drops nothing")
					continue
				}
				require.Len(t, piles, 1, "a roll just under the chance drops")
				items := itemsByID(s, pileItemIDs(t, piles[0]))
				require.Len(t, items, 1)
				assert.Equal(t, tt.itemType, items[0].ItemType)
			}
		})
	}
}

// A Spire kill's gold amount takes the party bonus before the rounding, and
// the bonus adds no draw: an elite's 8 is 8 solo, 9.6 → 10 for two, 11.2 → 11
// for three, each from the same four chance draws and one amount draw.
// FS-KX24C §A R6, R10, §C R13–R14. I-KX24C-4.
func TestMonsterDrops_PartyBonus_MultipliesTheGoldAmount(t *testing.T) {
	for _, tt := range []struct {
		inPlay int
		want   int
	}{{1, 8}, {2, 10}, {3, 11}} {
		t.Run(fmt.Sprintf("gold=%d", tt.want), func(t *testing.T) {
			s := dropSession()
			addPartyDelvers(s, tt.inPlay)
			// the item and potion miss, the gold hits at amount 8, the diamond misses
			draws := &drawCounter{lootRand: &drawQueue{floats: []float64{0.9999, 0.9999, 0, 0.9999}}}

			newMonsterDrops(s, draws).ConsumeKill(systems.KillRecord{
				Archetype: components.MonsterArchetypeGhoul, Elite: true, Level: 1, Floor: 1, X: 1, Y: 1,
			})

			assert.Equal(t, tt.want, heldOnPiles(t, s).Gold)
			assert.Equal(t, [2]int{4, 1}, draws.draws(), "the bonus adds no draw")
		})
	}
}
