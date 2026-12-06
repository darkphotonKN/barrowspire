package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §Requirements 31–36 (D13, D17, D23, D25); Edge States "Killer leaves
// before the window ends". I-X2F2H-5.

// lootedField is a built Meadows channel, not started, with a tier I pool of
// every type to drop from.
func lootedField(t *testing.T) *Session {
	t.Helper()
	field := builtField(t)
	pool := dropSession()
	field.itemPool, field.lootRarities = pool.itemPool, pool.lootRarities
	return field
}

// killedAt is a kill of the archetype by the killer, lying at (x, y).
func killedAt(archetype components.MonsterArchetype, killer uuid.UUID, level int, elite bool, x, y float64) systems.KillRecord {
	return systems.KillRecord{
		MonsterEntityID: uuid.New(), Archetype: archetype, Level: level, Elite: elite,
		KillerMemberID: killer, X: x, Y: y, Floor: 1,
	}
}

func pileOf(t *testing.T, pile *ecs.Entity) *components.ContainerComponent {
	t.Helper()
	cc, ok := pile.GetComponent(ecs.ComponentTypeContainer)
	require.True(t, ok)
	return cc.(*components.ContainerComponent)
}

// landPile drops one pile from the killer's kill where the killer stands, and
// hands it back with the item it holds.
func landPile(t *testing.T, field *Session, killer uuid.UUID) (*ecs.Entity, uuid.UUID) {
	t.Helper()
	before := map[uuid.UUID]bool{}
	for _, p := range dropPiles(field) {
		before[p.ID] = true
	}
	at := field.place.homeArrival()
	// the item chance hits, the potion chance misses
	r := &drawQueue{floats: []float64{0, 0.99}}
	newFieldDrops(field, r).ConsumeKill(killedAt(components.MonsterArchetypeBoar, killer, 2, false, at.X, at.Y))

	var landed []*ecs.Entity
	for _, p := range dropPiles(field) {
		if !before[p.ID] {
			landed = append(landed, p)
		}
	}
	require.Len(t, landed, 1)
	pile := landed[0]
	ids := pileItemIDs(t, pile)
	require.Len(t, ids, 1)
	return pile, ids[0]
}

// pickUp is the member's pickup of the item from where their body stands.
func pickUp(t *testing.T, field *Session, memberID, itemID uuid.UUID) error {
	t.Helper()
	body := delverEntity(t, field, memberID)
	tc, ok := body.GetComponent(ecs.ComponentTypeTransform)
	require.True(t, ok)
	return field.pickUpItem(body, tc.(*components.TransformComponent), itemID)
}

func ageFieldPiles(field *Session, seconds float64) {
	field.ageFieldDropPiles(seconds, field.EntityManager.GetAllEntities())
}

// A field kill drops at the chance of the Spire row its creature drops as,
// times the place's drop factor: the boar, the zombie and the ghost as the
// ghoul, any elite as the elite row. R31, D23.
func TestFieldDrops_ChanceIsTheSpireRowTimesThePlacesFactor(t *testing.T) {
	ghoul := MonsterDrops[components.MonsterArchetypeGhoul].ItemChance * MeadowsDropFactor
	elite := EliteMonsterDrop.ItemChance * MeadowsDropFactor
	const under = 1e-9

	tests := []struct {
		name      string
		archetype components.MonsterArchetype
		elite     bool
		roll      float64
		drops     bool
	}{
		{"boar under the ghoul's chance × factor", components.MonsterArchetypeBoar, false, ghoul - under, true},
		{"boar at the ghoul's chance × factor", components.MonsterArchetypeBoar, false, ghoul, false},
		{"elite boar under the elite chance × factor", components.MonsterArchetypeBoar, true, elite - under, true},
		{"elite boar at the elite chance × factor", components.MonsterArchetypeBoar, true, elite, false},
		{"zombie drops as the ghoul", components.MonsterArchetypeZombie, false, ghoul - under, true},
		{"ghost drops as the ghoul", components.MonsterArchetypeGhost, false, ghoul, false},
		{"elite zombie drops as the elite row", components.MonsterArchetypeZombie, true, elite - under, true},
		{"a creature naming no row drops nothing", "wisp", false, 0, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			field := lootedField(t)

			newFieldDrops(field, fixedRand{tt.roll}).ConsumeKill(killedAt(tt.archetype, uuid.New(), 2, tt.elite, 100, 100))

			if tt.drops {
				assert.Len(t, dropPiles(field), 1)
			} else {
				assert.Empty(t, dropPiles(field))
			}
		})
	}
}

// The field reads the Spire's rows at roll time: retuning the ghoul's or the
// elite row retunes the field's chance with no field edit. R31, AC 16.
func TestFieldDrops_ReadTheSpireRowsLive(t *testing.T) {
	ghoulRow := MonsterDrops[components.MonsterArchetypeGhoul]
	eliteRow := EliteMonsterDrop
	t.Cleanup(func() {
		MonsterDrops[components.MonsterArchetypeGhoul] = ghoulRow
		EliteMonsterDrop = eliteRow
	})

	retuned := ghoulRow
	retuned.ItemChance = 0.6
	MonsterDrops[components.MonsterArchetypeGhoul] = retuned
	EliteMonsterDrop.ItemChance = 0.9

	tests := []struct {
		name  string
		elite bool
		roll  float64
		drops bool
	}{
		{"boar under the retuned ghoul row", false, 0.6*MeadowsDropFactor - 1e-9, true},
		{"boar at the retuned ghoul row", false, 0.6 * MeadowsDropFactor, false},
		{"elite boar under the retuned elite row", true, 0.9*MeadowsDropFactor - 1e-9, true},
		{"elite boar at the retuned elite row", true, 0.9 * MeadowsDropFactor, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			field := lootedField(t)

			newFieldDrops(field, fixedRand{tt.roll}).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, tt.elite, 100, 100))

			assert.Equal(t, tt.drops, len(dropPiles(field)) == 1)
		})
	}
}

// Over many seeded kills a field's item drop rate lands on the Spire row's
// chance × the factor, one item a drop as the row says; a pile without one
// holds the potion bucket's potion alone. R31, AC "Field drop chance".
func TestFieldDrops_SeededRates(t *testing.T) {
	tests := []struct {
		name  string
		elite bool
		rate  float64
	}{
		{"boar", false, MonsterDrops[components.MonsterArchetypeGhoul].ItemChance * MeadowsDropFactor},
		{"elite boar", true, EliteMonsterDrop.ItemChance * MeadowsDropFactor},
	}
	const kills = 8000
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			field := lootedField(t)
			drops := newFieldDrops(field, seeded())
			for range kills {
				drops.ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, tt.elite, 100, 100))
			}

			withGear := 0
			for _, pile := range dropPiles(field) {
				ids := pileItemIDs(t, pile)
				gear := gearByID(field, ids)
				if len(gear) == 0 {
					assert.Len(t, ids, 1, "a potion alone")
					continue
				}
				withGear++
				assert.Len(t, gear, 1)
			}
			assert.InDelta(t, tt.rate, float64(withGear)/kills, 0.01)
		})
	}
}

// A field pile lands open where the monster fell, holds items at the kill's
// level and is reserved for the killer from the moment it lands. R31, R33.
func TestFieldDrops_PileLandsReservedForTheKiller(t *testing.T) {
	field := lootedField(t)
	killer := uuid.New()
	// the item chance hits, the potion chance misses
	r := &drawQueue{floats: []float64{0, 0.99}}

	newFieldDrops(field, r).ConsumeKill(killedAt(components.MonsterArchetypeBoar, killer, 3, false, 321, 654))

	piles := dropPiles(field)
	require.Len(t, piles, 1)
	tc, _ := piles[0].GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, 321.0, tc.(*components.TransformComponent).X)
	assert.Equal(t, 654.0, tc.(*components.TransformComponent).Y)
	oc, _ := piles[0].GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, oc.(*components.OpenableComponent).IsOpen)
	assert.Equal(t, killer, pileOf(t, piles[0]).ReservedFor)

	items := itemsByID(field, pileItemIDs(t, piles[0]))
	require.Len(t, items, 1)
	assert.Equal(t, 3, items[0].ItemLevel)
}

// A kill with no player killer still drops, reserved for nobody.
func TestFieldDrops_NoKiller_PileIsOpenToAnyone(t *testing.T) {
	field := lootedField(t)

	newFieldDrops(field, fixedRand{0}).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.Nil, 3, false, 100, 100))

	piles := dropPiles(field)
	require.Len(t, piles, 1)
	assert.Equal(t, uuid.Nil, pileOf(t, piles[0]).ReservedFor)
}

// A field boss's kill rolls the Spire's boss row, read live, at the place's
// drop factor, ahead of its creature's own row: its 2-3 items in a pile
// reserved for the killer, none of them Fabled even with the DB's Fabled
// weight swamping the table. FS-THHST §F R26; AC "a boss kill rolls
// BossMonsterDrop".
func TestFieldDrops_ABossRollsTheBossRowAtThePlacesFactor(t *testing.T) {
	bossRow := BossMonsterDrop
	t.Cleanup(func() { BossMonsterDrop = bossRow })
	BossMonsterDrop.ItemChance = 0.8 // retuned, and under 1 so the chance is drawn
	chance := 0.8 * MeadowsDropFactor

	tests := []struct {
		name  string
		roll  float64
		drops bool
	}{
		{"under the retuned boss row × factor", chance - 1e-9, true},
		{"at the retuned boss row × factor", chance, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			field := fabledField(t)
			killer := uuid.New()
			kill := killedAt(components.MonsterArchetypeTroll, killer, 10, false, 100, 100)
			kill.Boss, kill.Champion = true, true

			newFieldDrops(field, fixedRand{tt.roll}).ConsumeKill(kill)

			piles := dropPiles(field)
			if !tt.drops {
				assert.Empty(t, piles)
				return
			}
			require.Len(t, piles, 1)
			assert.Equal(t, killer, pileOf(t, piles[0]).ReservedFor)
			gear := gearByID(field, pileItemIDs(t, piles[0]))
			assert.GreaterOrEqual(t, len(gear), BossMonsterDrop.MinItems, "the boss row's count, not the troll's")
			assert.LessOrEqual(t, len(gear), BossMonsterDrop.MaxItems)
			for _, item := range gear {
				assert.NotEqual(t, rarityFabled, item.RarityCode, item.Name)
			}
		})
	}
}

// The container rule keeps each chest-rolled item with probability equal to
// the factor. R32, AC "container rule".
func TestKeepEach_KeepsEachItemWithTheFactor(t *testing.T) {
	r := seeded()
	const items = 20000
	ids := make([]uuid.UUID, items)
	for i := range ids {
		ids[i] = uuid.New()
	}

	kept, dropped := keepEach(r, ids, MeadowsDropFactor)

	assert.Len(t, append(kept, dropped...), items, "every item is kept or dropped")
	assert.InDelta(t, MeadowsDropFactor, float64(len(kept))/items, 0.01)
}

// A field container rolls the Spire's chest row unchanged and keeps each item
// at the factor; what it does not keep leaves the world. R32; FS-KX24C §F R22.
func TestFieldContainerRoll_KeepsTheChestRollAtTheFactor(t *testing.T) {
	items := func(s *Session) int {
		n := 0
		for _, e := range s.EntityManager.GetAllEntities() {
			if e.HasComponent(ecs.ComponentTypeItem) {
				n++
			}
		}
		return n
	}

	t.Run("factor 1 keeps the whole chest roll", func(t *testing.T) {
		field := lootedField(t)
		plunder, err := field.fieldContainerRoll(fixedRand{f: chestRollsTwo}, components.ContainerKindChest, 1, 1)
		ids := plunder.Items
		require.NoError(t, err)
		assert.Len(t, ids, 2)
		assert.Equal(t, len(ids), items(field))
		assert.Zero(t, plunder.Gold, "a field rolls no gold")
		assert.Equal(t, GemNone, plunder.Gem, "a field rolls no gem")
	})
	t.Run("factor 0 keeps nothing and leaves nothing behind", func(t *testing.T) {
		field := lootedField(t)
		plunder, err := field.fieldContainerRoll(seeded(), components.ContainerKindChest, 1, 0)
		ids := plunder.Items
		require.NoError(t, err)
		assert.Empty(t, ids)
		assert.Zero(t, items(field))
	})
	t.Run("the Meadows' factor keeps about that share", func(t *testing.T) {
		field := lootedField(t)
		r := seeded()
		kept, keptGear := 0, 0
		for range 2000 {
			plunder, err := field.fieldContainerRoll(r, components.ContainerKindChest, 1, MeadowsDropFactor)
			ids := plunder.Items
			require.NoError(t, err)
			requirePotionBucketOnly(t, field, ids)
			kept += len(ids)
			keptGear += len(gearByID(field, ids))
		}
		// the chest row draws 0 to 2 items, 0.55 on average, and its potion
		// is kept the same way (TestFieldDrops_PotionFollowsTheDropFactor)
		assert.InDelta(t, 0.55*MeadowsDropFactor, float64(keptGear)/2000, 0.05)
		assert.Equal(t, kept, items(field))
	})
}

// A field rolls no gold and no gem and draws nothing for them: a field kill's
// only draws are its item chance, count and types, then its potion chance and
// size; a field container's its count, types, potion chance and size, then its
// keep rolls. FS-KX24C §F R22.
func TestFieldRolls_DrawNothingForCurrency(t *testing.T) {
	t.Run("a kill that misses its item and potion chances draws only the chances", func(t *testing.T) {
		field := lootedField(t)
		draws := &drawCounter{lootRand: fixedRand{0.99}}
		newFieldDrops(field, draws).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, true, 100, 100))
		assert.Equal(t, [2]int{2, 0}, draws.draws())
		assert.Empty(t, dropPiles(field))
	})
	t.Run("an elite kill that drops draws its chance, its type, its potion chance and size", func(t *testing.T) {
		field := lootedField(t)
		draws := &drawCounter{lootRand: fixedRand{0}}
		newFieldDrops(field, draws).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, true, 100, 100))
		assert.Equal(t, [2]int{3, 1}, draws.draws())
	})
	t.Run("a chest draws its count, its types, its potion chance and its keeps", func(t *testing.T) {
		field := lootedField(t)
		draws := &drawCounter{lootRand: fixedRand{f: chestRollsTwo}}
		plunder, err := field.fieldContainerRoll(draws, components.ContainerKindChest, 1, 1)
		require.NoError(t, err)
		require.Len(t, plunder.Items, 2)
		assert.Equal(t, [2]int{4, 2}, draws.draws(), "count, potion chance (a miss) and two keeps; two types")
	})
}

// Inside the window anyone else's pickup is refused loot_reserved and the
// item stays; the killer's succeeds at once. After it, anyone in range takes.
// R33, AC "loot_reserved".
func TestFieldPile_KillerFirstWindow(t *testing.T) {
	field := lootedField(t)
	killer := visitor(t, field, fieldWren)
	other := visitor(t, field, fieldKael)

	pile, itemID := landPile(t, field, killer)
	require.ErrorIs(t, pickUp(t, field, other, itemID), ErrLootReserved)
	assert.Equal(t, []uuid.UUID{itemID}, pileItemIDs(t, pile), "the item stays")

	ageFieldPiles(field, FieldLootWindow-0.1)
	require.ErrorIs(t, pickUp(t, field, other, itemID), ErrLootReserved, "still inside the window")

	ageFieldPiles(field, 0.1)
	require.NoError(t, pickUp(t, field, other, itemID), "the window is over")
	assert.Contains(t, inventory(t, field, delverEntity(t, field, other).ID).ItemIDs, itemID)

	_, mine := landPile(t, field, killer)
	require.NoError(t, pickUp(t, field, killer, mine), "the killer takes at once")
	assert.Contains(t, inventory(t, field, delverEntity(t, field, killer).ID).ItemIDs, mine)
}

// The window runs whether or not the killer is still in the field. Edge State
// "Killer leaves before the window ends".
func TestFieldPile_KillerLeft_WindowStillRuns(t *testing.T) {
	field := lootedField(t)
	killer := visitor(t, field, fieldWren)
	other := visitor(t, field, fieldKael)
	_, itemID := landPile(t, field, killer)

	field.RemovePlayer(killer.String())

	require.ErrorIs(t, pickUp(t, field, other, itemID), ErrLootReserved)
	ageFieldPiles(field, FieldLootWindow)
	require.NoError(t, pickUp(t, field, other, itemID))
}

// A pickup that lands after its body's visit ended takes nothing: the item
// stays in the pile, never in a satchel nobody will settle. R49.
func TestPickUpItem_BodyNoLongerSeated_TakesNothing(t *testing.T) {
	field := lootedField(t)
	killer := visitor(t, field, fieldWren)
	pile, itemID := landPile(t, field, killer)
	ageFieldPiles(field, FieldLootWindow) // open to anyone
	body := delverEntity(t, field, killer)
	tc, ok := body.GetComponent(ecs.ComponentTypeTransform)
	require.True(t, ok)

	_, ended := field.EndVisit(killer)
	require.True(t, ended)

	err := field.pickUpItem(body, tc.(*components.TransformComponent), itemID)

	require.ErrorIs(t, err, ErrNotInThisWorld)
	assert.Equal(t, []uuid.UUID{itemID}, pileItemIDs(t, pile), "the item stays in the pile")
	satchel, ok := body.GetComponent(ecs.ComponentTypeItemIDList)
	require.True(t, ok)
	assert.NotContains(t, satchel.(*components.ItemIDListComponent).ItemIDs, itemID, "the orphaned satchel takes nothing")
}

// A refused pickup tells the player why, with the loot_reserved reason.
// R33, R60.
func TestHandleInteract_ReservedPile_RefusesWithLootReserved(t *testing.T) {
	field := lootedField(t)
	sender := &recordingSender{}
	field.sender = sender
	killer := visitor(t, field, fieldWren)
	other := visitor(t, field, fieldKael)
	_, itemID := landPile(t, field, killer)

	require.ErrorIs(t, field.handleInteract(other, itemID), ErrLootReserved)

	sent := sender.to(other)
	require.Len(t, sent, 1)
	payload := sent[0].Payload
	assert.Equal(t, string(constants.ActionInteract), sent[0].Action)
	assert.Equal(t, false, payload["success"])
	assert.Equal(t, "loot_reserved", payload["reason"])
}

// The pile carries who it is reserved for only while the window is open.
// R35.
func TestFieldPile_ReservationEndsWithTheWindow(t *testing.T) {
	field := lootedField(t)
	killer := uuid.New()
	pile, _ := landPile(t, field, killer)

	ageFieldPiles(field, FieldLootWindow-0.1)
	assert.Equal(t, killer, pileOf(t, pile).ReservedFor)

	ageFieldPiles(field, 0.1)
	assert.Equal(t, uuid.Nil, pileOf(t, pile).ReservedFor)
}

// A field pile is removed 120 s after landing with whatever it holds; an
// emptied one at once, on the world's tick. R34, D25.
func TestFieldPile_Expires(t *testing.T) {
	t.Run("gone with its items 120 s after landing", func(t *testing.T) {
		field := lootedField(t)
		pile, itemID := landPile(t, field, uuid.New())

		ageFieldPiles(field, FieldDropPileLifetime-0.1)
		_, ok := field.EntityManager.GetEntity(pile.ID)
		require.True(t, ok, "still there just before")

		ageFieldPiles(field, 0.1)
		_, ok = field.EntityManager.GetEntity(pile.ID)
		assert.False(t, ok, "the pile is gone")
		_, ok = field.EntityManager.GetEntity(itemID)
		assert.False(t, ok, "and what it held with it")
	})
	t.Run("an emptied pile goes on the next tick", func(t *testing.T) {
		field := lootedField(t)
		killer := visitor(t, field, fieldWren)
		pile, itemID := landPile(t, field, killer)
		require.NoError(t, pickUp(t, field, killer, itemID))

		tick(field)

		_, ok := field.EntityManager.GetEntity(pile.ID)
		assert.False(t, ok)
		_, ok = field.EntityManager.GetEntity(itemID)
		assert.True(t, ok, "the taken item is the killer's, not removed")
	})
	t.Run("the world's tick ages a pile", func(t *testing.T) {
		field := lootedField(t)
		pile, _ := landPile(t, field, uuid.New())

		tick(field)

		assert.InDelta(t, 1.0/float64(constants.GameFrameRate), pileOf(t, pile).Age, 1e-9)
	})
}

// A run's piles never expire, are never reserved and stay when emptied.
// R34, R35: "run piles unchanged".
func TestRunPile_Unchanged(t *testing.T) {
	s := lootedRun(t)
	_, delver := placeDelver(t, s, "warrior", 500, 500)
	itemID := s.AddItem(oneOfEverySlot()["weapon"])
	kept := s.AddItem(oneOfEverySlot()["weapon"])
	emptied := CreateDropPileEntity(s.EntityManager, 500, 500, []uuid.UUID{itemID})
	full := CreateDropPileEntity(s.EntityManager, 520, 500, []uuid.UUID{kept})

	tc, _ := delver.GetComponent(ecs.ComponentTypeTransform)
	require.NoError(t, s.pickUpItem(delver, tc.(*components.TransformComponent), itemID))
	ageFieldPiles(s, FieldDropPileLifetime*2)
	tick(s)

	for _, pile := range []*ecs.Entity{emptied, full} {
		_, ok := s.EntityManager.GetEntity(pile.ID)
		assert.True(t, ok)
		assert.Equal(t, uuid.Nil, pileOf(t, pile).ReservedFor)
		assert.Zero(t, pileOf(t, pile).Age)
	}
}

// A field subscribes the field drop consumer and not the run's; a run the
// run's alone. R31.
func TestNewSession_FieldDropsInFieldsOnly(t *testing.T) {
	count := func(s *Session) (run, field int) {
		for _, consumer := range s.killConsumers {
			switch consumer.(type) {
			case *monsterDrops:
				run++
			case *fieldDrops:
				field++
			}
		}
		return run, field
	}

	run, field := count(builtField(t))
	assert.Equal(t, 0, run)
	assert.Equal(t, 1, field)

	run, field = count(unstartedRun(t))
	assert.Equal(t, 1, run)
	assert.Equal(t, 0, field)
}

// A field loads the item catalogue as it is built, so its kills have
// something to drop. R31.
func TestNewSession_FieldLoadsTheItemPool(t *testing.T) {
	place := GentleMeadows()

	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, FieldBounds(place))

	assert.Positive(t, field.itemPool.count())
}

// A field takes no floor factor, whatever floor its kill record says: the boar
// rolls the fodder row's 2% and an elite boar the elite row's 25%, each times the
// place's drop factor, as before. The rows are named by value so that rewriting
// one to absorb the factor fails here. FS-M8CSE §F R30; FS-X2F2H R31.
func TestFieldDrops_FloorFactor_DoesNotReachAField(t *testing.T) {
	const margin = 1e-9
	tests := []struct {
		name   string
		elite  bool
		chance float64
	}{
		{"boar", false, 0.02 * MeadowsDropFactor},
		{"elite boar", true, 0.25 * MeadowsDropFactor},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			kill := killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, tt.elite, 100, 100)
			kill.Floor = 10

			under := lootedField(t)
			newFieldDrops(under, fixedRand{tt.chance - margin}).ConsumeKill(kill)
			assert.Len(t, dropPiles(under), 1, "a roll just under the old chance still drops")

			at := lootedField(t)
			newFieldDrops(at, fixedRand{tt.chance}).ConsumeKill(kill)
			assert.Empty(t, dropPiles(at), "a roll at the old chance still does not")
		})
	}
}

// fabledField is a built field with every unique eligible and a DB Fabled
// weight that would swamp the table if it still reached a roll.
func fabledField(t *testing.T) *Session {
	t.Helper()
	field := lootedField(t)
	field.itemPool.Uniques = sixUniques
	field.lootRarities = []lootRarity{
		{ID: "r-normal", Code: rarityNormal, DropRate: 1},
		{ID: "r-runed", Code: rarityRuned, DropRate: 0.05},
		{ID: "r-fabled", Code: rarityFabled, DropRate: 5000},
	}
	return field
}

// A field kill rolls no Fabled, an elite's on a high floor record included:
// the Spire's rate never reaches a field, and neither does the DB weight.
// FS-M8CSE §G R33.
func TestFieldDrops_Kill_RollsNoFabled(t *testing.T) {
	field := fabledField(t)
	drops := newFieldDrops(field, fixedRand{0})

	kill := killedAt(components.MonsterArchetypeBoar, uuid.New(), 20, true, 100, 100)
	kill.Floor = 10
	const kills = 20_000
	for range kills {
		drops.ConsumeKill(kill)
	}

	piles := dropPiles(field)
	require.Len(t, piles, kills, "every kill at the lowest roll drops: the chance is untouched")
	for _, pile := range piles {
		for _, item := range itemsByID(field, pileItemIDs(t, pile)) {
			assert.NotEqual(t, rarityFabled, item.RarityCode, item.Name)
			assert.Empty(t, item.UniqueEffectCode, item.Name)
		}
	}
}

// A field chest and sack roll no Fabled either. FS-M8CSE §G R33.
func TestFieldContainerRoll_RollsNoFabled(t *testing.T) {
	for _, kind := range []components.ContainerKind{components.ContainerKindChest, components.ContainerKindSack} {
		t.Run(string(kind), func(t *testing.T) {
			field := fabledField(t)
			for range 2000 {
				// the most each row draws, every item kept
				plunder, err := field.fieldContainerRoll(fixedRand{chestRollsTwo}, kind, 20, 1)
				ids := plunder.Items
				require.NoError(t, err)
				for _, item := range itemsByID(field, ids) {
					assert.NotEqual(t, rarityFabled, item.RarityCode, item.Name)
					assert.Empty(t, item.UniqueEffectCode, item.Name)
				}
			}
		})
	}
}

// A field's potions follow its drop factor: a kill rolls the row's potion
// chance times the place's factor (fodder 1% × 0.35 in the Meadows), and a
// container keeps its rolled potion as it keeps each item (keepEach). Neither
// rolls gold or a gem. FS-KX24C §F R22. I-KX24C-2.
func TestFieldDrops_PotionFollowsTheDropFactor(t *testing.T) {
	const margin = 1e-9
	potion := FodderPotionChance * MeadowsDropFactor
	for _, tt := range []struct {
		name  string
		roll  float64
		drops bool
	}{
		{"a kill under the potion chance × factor drops one", potion - margin, true},
		{"a kill over it drops nothing", potion + margin, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			field := lootedField(t)
			// the item chance misses, the potion draws at roll, then its size
			r := &drawQueue{floats: []float64{0.9999, tt.roll, 0}}

			newFieldDrops(field, r).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, false, 100, 100))

			if !tt.drops {
				assert.Empty(t, dropPiles(field))
				return
			}
			piles := dropPiles(field)
			require.Len(t, piles, 1)
			items := itemsByID(field, pileItemIDs(t, piles[0]))
			require.Len(t, items, 1)
			assert.Equal(t, lesserHeal.Config.Name, items[0].Name)
		})
	}
	for _, tt := range []struct {
		name string
		keep float64
		kept bool
	}{
		{"a container keeps its potion under the factor", MeadowsDropFactor - margin, true},
		{"and lets it go over the factor", MeadowsDropFactor + margin, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			field := lootedField(t)
			// a sack's count 0, its potion a hit, its size, then the keep roll
			r := &drawQueue{floats: []float64{0, 0, 0, tt.keep}}

			plunder, err := field.fieldContainerRoll(r, components.ContainerKindSack, 1, MeadowsDropFactor)

			require.NoError(t, err)
			assert.Zero(t, plunder.Gold)
			assert.Equal(t, GemNone, plunder.Gem)
			if !tt.kept {
				assert.Empty(t, plunder.Items)
				assert.Empty(t, itemsByID(field, plunder.Items))
				return
			}
			items := itemsByID(field, plunder.Items)
			require.Len(t, items, 1)
			assert.Equal(t, lesserHeal.Config.Name, items[0].Name)
		})
	}
}

// A field kill never takes the party bonus: with three delvers in play, a roll
// at the row's chance × the place's factor still drops nothing, where the
// bonus would have lifted it 1.4×. FS-KX24C §C R15. I-KX24C-4.
func TestFieldDrops_PartyBonus_NeverReachesAField(t *testing.T) {
	field := lootedField(t)
	addPartyDelvers(field, 3)
	elite := EliteMonsterDrop.ItemChance * MeadowsDropFactor

	newFieldDrops(field, fixedRand{elite}).ConsumeKill(killedAt(components.MonsterArchetypeBoar, uuid.New(), 2, true, 100, 100))

	assert.Empty(t, dropPiles(field))
}
