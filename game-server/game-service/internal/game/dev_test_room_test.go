package game

import (
	"context"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-BDRTJ §Requirements 6-7, 11-17; §Acceptance Criteria. I-BDRTJ-1.

// devRoom is a built room, not started: the test is the only thing ticking it.
func devRoom(t *testing.T) *Session {
	t.Helper()

	place := DevTestRoom()
	layout, err := place.Layout.Layout()
	require.NoError(t, err)

	room := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	room.InitialFieldMapObjects(place, layout)
	return room
}

// devVisitor seats a body in the room as it is seated on entry.
func devVisitor(t *testing.T, room *Session) (uuid.UUID, *ecs.Entity) {
	t.Helper()

	memberID := uuid.New()
	character, gear := DevTestRoomSeat(fieldWren)
	_, err := room.SeatVisitor(memberID, character, uuid.New(), gear)
	require.NoError(t, err)
	return memberID, delverEntity(t, room, memberID)
}

func devStep(room *Session, seconds float64) {
	const dt = 1.0 / 60
	for elapsed := 0.0; elapsed < seconds-dt/2; elapsed += dt {
		room.step(dt, room.EntityManager.GetAllEntities())
	}
}

// devMonsters is the room's own three still enemies and their corpses: every
// monster homed in its west half (FS-THHST §H R34).
func devMonsters(room *Session) []*ecs.Entity {
	var monsters []*ecs.Entity
	for _, entity := range room.EntityManager.GetAllEntities() {
		mc, ok := entity.GetComponent(ecs.ComponentTypeEnemy)
		if ok && mc.(*components.MonsterComponent).HomeX < devTestRoomWestWidth {
			monsters = append(monsters, entity)
		}
	}
	return monsters
}

func devChests(room *Session) []*ecs.Entity {
	var chests []*ecs.Entity
	for _, entity := range room.EntityManager.GetAllEntities() {
		if entity.HasComponent(ecs.ComponentTypeContainer) {
			chests = append(chests, entity)
		}
	}
	return chests
}

func heldBy(t *testing.T, chest *ecs.Entity) []uuid.UUID {
	t.Helper()
	lc, ok := chest.GetComponent(ecs.ComponentTypeItemIDList)
	require.True(t, ok)
	return lc.(*components.ItemIDListComponent).ItemIDs
}

func itemOf(t *testing.T, room *Session, id uuid.UUID) *components.ItemComponent {
	t.Helper()
	entity, ok := room.EntityManager.GetEntity(id)
	require.True(t, ok, "the item stands in the world")
	ic, ok := entity.GetComponent(ecs.ComponentTypeItem)
	require.True(t, ok)
	return ic.(*components.ItemComponent)
}

// The room is 1800 × 600 and drops and restocks nothing; its layout lays the
// yard's placements in its east half and nothing else, so the field
// population rolls only the yard. R6, R7; FS-THHST §H R34–R35.
func TestDevTestRoom_PlaceIsTheRoomAndItsYard(t *testing.T) {
	place := DevTestRoom()

	assert.Equal(t, FieldDevTestRoom, place.ID)
	assert.Equal(t, 1800.0, place.Width)
	assert.Equal(t, 600.0, place.Height)
	assert.Empty(t, place.Creatures, "every yard placement names its own")
	assert.Equal(t, 20, place.MinLevel)
	assert.Equal(t, 20, place.MaxLevel)
	assert.Zero(t, place.DropFactor)
	assert.Zero(t, place.ChestRestockDelay)
	assert.Equal(t, 10.0, place.RespawnDelay, "the yard patrol's dev delay")

	layout, err := place.Layout.Layout()
	require.NoError(t, err)
	assert.Equal(t, FieldLayout{Camps: layout.Camps, Patrols: layout.Patrols, Bosses: layout.Bosses, Dormant: layout.Dormant}, layout, "the yard's placements and nothing else")

	require.Len(t, layout.Camps, 1)
	camp := layout.Camps[0]
	assert.Len(t, camp.Spots, 3)
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeGhoul}}, camp.Creatures)
	assert.Equal(t, 10.0, camp.RespawnDelay)

	require.Len(t, layout.Patrols, 1)
	patrol := layout.Patrols[0]
	assert.Len(t, patrol.Route, 4, "a 4-point loop")
	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeTroll}}, patrol.Creatures)

	require.Len(t, layout.Bosses, 1)
	boss := layout.Bosses[0]
	assert.Equal(t, components.MonsterArchetypeTroll, boss.Creature)
	assert.Equal(t, "Gorrath the Unburied", boss.Name)
	assert.Equal(t, 20, boss.Level)
	assert.Equal(t, 400.0, boss.Chamber.Radius)
	assert.Equal(t, 20.0, boss.RespawnDelay)

	require.Len(t, layout.Dormant, 2)
	var props []FieldPoint
	for i, want := range []components.MonsterArchetype{components.MonsterArchetypeGhoul, components.MonsterArchetypeZombie} {
		slot := layout.Dormant[i]
		assert.Equal(t, components.DormantPropSarcophagus, slot.Prop)
		assert.Equal(t, []FieldCreature{{Archetype: want}}, slot.Creatures)
		props = append(props, slot.At)
	}

	for _, at := range append(append(append([]FieldPoint{camp.Centre, boss.At}, spotPoints(camp)...), patrol.Route...), props...) {
		assert.True(t, at.X > devTestRoomWestWidth && at.X < place.Width && at.Y > 0 && at.Y < place.Height,
			"%+v stands in the east half", at)
	}
}

// No sarcophagus wakes from outside the yard: every bit of ground within its
// wake radius lies east of the west half (the map's own edges bound the
// rest), and holds none of the camp's spots, the patrol's route points or the
// boss's point; and it stands outside the boss's chamber. FS-THHST §H R34.
func TestDevTestRoom_SarcophagiWakeOnlyFromTheYard(t *testing.T) {
	layout, err := DevTestRoom().Layout.Layout()
	require.NoError(t, err)
	camp, patrol, boss := layout.Camps[0], layout.Patrols[0], layout.Bosses[0]
	others := append(append([]FieldPoint{camp.Centre, boss.At}, spotPoints(camp)...), patrol.Route...)

	require.NotEmpty(t, layout.Dormant)
	for _, slot := range layout.Dormant {
		r := dormantWakeRadius(&fieldDormant{FieldDormant: slot})
		assert.GreaterOrEqual(t, slot.At.X-r, float64(devTestRoomWestWidth), "%s wakes from the west half", slot.Name)
		for _, at := range others {
			assert.Greater(t, math.Hypot(slot.At.X-at.X, slot.At.Y-at.Y), r, "%s wakes from %+v", slot.Name, at)
		}
		assert.Greater(t, math.Hypot(slot.At.X-boss.At.X, slot.At.Y-boss.At.Y), boss.Chamber.Radius,
			"%s stands in the boss's chamber", slot.Name)
	}
}

func spotPoints(camp FieldCamp) []FieldPoint {
	points := make([]FieldPoint, 0, len(camp.Spots))
	for _, spot := range camp.Spots {
		points = append(points, spot.At)
	}
	return points
}

// The yard's camp stands 3 level-20 ghouls with their Velocity, which come for
// a body walking up and fight it, and stands all 3 again 10 s after the last
// dies. FS-THHST §H R35; AC "the yard's camp moves and fights".
func TestDevTestRoom_TheYardsCampMovesAndFights(t *testing.T) {
	room := devRoom(t)
	ghouls := campMembers(t, room, 0)
	require.Len(t, ghouls, 3)
	for _, ghoul := range ghouls {
		monster := monsterOf(ghoul)
		assert.Equal(t, components.MonsterArchetypeGhoul, monster.Archetype)
		assert.Equal(t, 20, monster.Level)
		assert.True(t, ghoul.HasComponent(ecs.ComponentTypeVelocity))
		assert.NotEqual(t, uuid.Nil, monster.Camp)
	}

	_, body := devVisitor(t, room)
	camp := room.fieldLayout.Camps[0]
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	at.X, at.Y = camp.Centre.X-150, camp.Centre.Y
	hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)

	devStep(room, 4)

	assert.Less(t, health.CurrentHealth, health.MaxHealth, "struck")
	for _, ghoul := range ghouls {
		assert.Equal(t, body.ID, monsterOf(ghoul).Target, "the whole camp on the body")
	}

	at.X, at.Y = 450, 300 // back west, out of the way
	for _, ghoul := range ghouls {
		slay(t, room, ghoul)
	}
	devStep(room, 9.9)
	assert.Empty(t, livingCampMembers(t, room, 0), "not yet")
	devStep(room, 0.2)
	assert.Len(t, livingCampMembers(t, room, 0), 3, "the camp stands again")
}

// The yard's patrol is a level-20 troll with its Velocity on its route's first
// point, and walks its loop in order. FS-THHST §H R35; AC "the yard's patrol
// walks its loop in the dev test room".
func TestDevTestRoom_TheYardsPatrolWalksItsLoop(t *testing.T) {
	room := devRoom(t)
	route := room.fieldLayout.Patrols[0].Route
	entity := spawnedAt(t, room, 0)
	troll := monsterOf(entity)
	assert.Equal(t, components.MonsterArchetypeTroll, troll.Archetype)
	assert.Equal(t, 20, troll.Level)
	assert.True(t, entity.HasComponent(ecs.ComponentTypeVelocity))
	assert.Len(t, livingMonstersNear(room, route[0], 1), 1, "on its first point")

	var visits []int
	tc, _ := entity.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	// 2 s on each point; 200 then 120 px at the troll's pace
	for range 12 * 60 {
		devStep(room, 1.0/60)
		for i, p := range route {
			if math.Hypot(at.X-p.X, at.Y-p.Y) <= 12 && (len(visits) == 0 || visits[len(visits)-1] != i) {
				visits = append(visits, i)
			}
		}
	}
	require.GreaterOrEqual(t, len(visits), 3)
	assert.Equal(t, []int{0, 1, 2}, visits[:3])
}

// The yard's boss is a level-20 troll named Gorrath the Unburied, standing on
// its point with its Velocity and its 400 px chamber, sent on the wire as a
// boss with its name; it stands again 20 s after it dies. FS-THHST §F R28,
// §H R35; AC "the yard holds ... boss of R35".
func TestDevTestRoom_TheYardsBossStandsInItsChamber(t *testing.T) {
	room := devRoom(t)
	boss := room.fieldLayout.Bosses[0]
	entity := spawnedAt(t, room, 1) // after the patrol
	troll := monsterOf(entity)
	assert.Equal(t, components.MonsterArchetypeTroll, troll.Archetype)
	assert.True(t, troll.Boss)
	assert.True(t, entity.HasComponent(ecs.ComponentTypeVelocity), "it moves and fights")
	assert.Equal(t, components.Tether{X: boss.At.X, Y: boss.At.Y, Radius: 400}, troll.Tether)

	memberID, body := devVisitor(t, room)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	at.X, at.Y = boss.At.X-400, boss.At.Y // near enough to be sent, out of its aggro

	stateSerializer := serializer.NewStateSerializer(room.EntityManager, nil)
	backendState, err := stateSerializer.SerializeBackendState(context.Background(), room.ID, room.worldType, room.EntityManager.GetAllEntities())
	require.NoError(t, err)
	state := stateSerializer.FormatStateToClientState(backendState, memberID)
	i := slices.IndexFunc(state.Monsters, func(m *types.MonsterState) bool { return m.Boss && m.Name == "Gorrath the Unburied" })
	require.GreaterOrEqual(t, i, 0, "the boss is on the wire as a boss, by its name")
	assert.Equal(t, 20, state.Monsters[i].Level)
	assert.False(t, state.Monsters[i].Elite)

	at.X, at.Y = 450, 300 // back west, out of the way
	slay(t, room, entity)
	devStep(room, 19.9)
	assert.Equal(t, uuid.Nil, room.fieldPopulation.spawns[1].monster, "not yet")
	devStep(room, 0.2)
	assert.NotEqual(t, entity.ID, spawnedAt(t, room, 1).ID, "the boss stands again")
}

// The yard's two sarcophagi lie shut with nothing in them until a body walks
// up: then a level-20 ghoul rises from the first with its Velocity, and the
// zombie's stays shut. 10 s after the ghoul dies, the body gone west, the
// first is shut again. FS-THHST §H R35; AC "the yard holds ... two dormant
// slots".
func TestDevTestRoom_TheYardsSarcophagiWakeAndRearm(t *testing.T) {
	room := devRoom(t)
	ghoulSlot, zombieSlot := room.fieldLayout.Dormant[0], room.fieldLayout.Dormant[1]
	props := dormantProps(room)
	require.Len(t, props, 2)
	assert.Empty(t, livingMonstersNear(room, ghoulSlot.At, 1))
	assert.Empty(t, livingMonstersNear(room, zombieSlot.At, 1))

	_, body := devVisitor(t, room)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	at.X, at.Y = ghoulSlot.At.X-100, ghoulSlot.At.Y
	devStep(room, 1.0/60)

	risen := risenAt(t, room, 0)
	ghoul := monsterOf(risen)
	assert.Equal(t, components.MonsterArchetypeGhoul, ghoul.Archetype)
	assert.Equal(t, 20, ghoul.Level)
	assert.Equal(t, components.MonsterActionRise, ghoul.Action)
	assert.True(t, risen.HasComponent(ecs.ComponentTypeVelocity), "it moves and fights once up")
	assert.False(t, props[ghoulSlot.At].Occupied)
	assert.True(t, props[zombieSlot.At].Occupied, "the other stays shut")

	at.X, at.Y = 450, 300 // back west, out of the way
	slay(t, room, risen)
	devStep(room, 9.9)
	assert.False(t, props[ghoulSlot.At].Occupied, "not yet")
	devStep(room, 0.2)
	assert.True(t, props[ghoulSlot.At].Occupied, "shut again 10 s after it died")
	assert.Equal(t, uuid.Nil, room.fieldPopulation.dormant[0].monster, "with nothing in it")
}

// A level 20 Troll, elite Troll and Demon boss stand without Velocity. R14, R15.
func TestDevTestRoom_EnemiesStandWithoutVelocity(t *testing.T) {
	monsters := devMonsters(devRoom(t))
	require.Len(t, monsters, 3)

	var elite, boss, plain int
	for _, entity := range monsters {
		mc, _ := entity.GetComponent(ecs.ComponentTypeEnemy)
		monster := mc.(*components.MonsterComponent)
		assert.Equal(t, 20, monster.Level)
		assert.False(t, entity.HasComponent(ecs.ComponentTypeVelocity))

		switch {
		case monster.Boss:
			boss++
			assert.Equal(t, components.MonsterArchetypeDemon, monster.Archetype)
		case monster.Elite:
			elite++
			assert.Equal(t, components.MonsterArchetypeTroll, monster.Archetype)
		default:
			plain++
			assert.Equal(t, components.MonsterArchetypeTroll, monster.Archetype)
		}
	}
	assert.Equal(t, []int{1, 1, 1}, []int{plain, elite, boss})
}

// Standing beside them for seconds, a body is never struck and they never move.
// R15.
func TestDevTestRoom_EnemiesNeverMoveOrStrike(t *testing.T) {
	room := devRoom(t)
	_, body := devVisitor(t, room)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	at.X, at.Y = 450, 320 // beside the Demon, inside everyone's aggro

	hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)

	before := map[uuid.UUID]components.TransformComponent{}
	for _, monster := range devMonsters(room) {
		mt, _ := monster.GetComponent(ecs.ComponentTypeTransform)
		before[monster.ID] = *mt.(*components.TransformComponent)
	}

	devStep(room, 5)

	assert.Equal(t, health.MaxHealth, health.CurrentHealth, "never struck")
	for _, monster := range devMonsters(room) {
		mt, _ := monster.GetComponent(ecs.ComponentTypeTransform)
		assert.Equal(t, before[monster.ID], *mt.(*components.TransformComponent), "never moved")
	}
}

// A body walks straight through where an enemy stands. R15.
func TestDevTestRoom_EnemiesCanBeWalkedThrough(t *testing.T) {
	room := devRoom(t)
	_, body := devVisitor(t, room)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	at.X, at.Y = 400, 150 // west of the Troll, on its line
	vc, _ := body.GetComponent(ecs.ComponentTypeVelocity)
	vc.(*components.VelocityComponent).VX = 1

	devStep(room, 1)

	assert.Greater(t, at.X, 500.0, "through the Troll at x 450")
	assert.Equal(t, 150.0, at.Y, "and not pushed round it")
}

// 2s after a death the corpse is gone and a fresh enemy stands, with no drop. R16, R17.
func TestDevTestRoom_AKilledEnemyIsReplacedWithNoDrop(t *testing.T) {
	room := devRoom(t)
	ids := func() []uuid.UUID {
		var out []uuid.UUID
		for _, monster := range devMonsters(room) {
			out = append(out, monster.ID)
		}
		return out
	}

	for _, slain := range devMonsters(room) {
		mc, _ := slain.GetComponent(ecs.ComponentTypeEnemy)
		monster := mc.(*components.MonsterComponent)
		hc, _ := slain.GetComponent(ecs.ComponentTypeHealth)
		hc.(*components.HealthComponent).CurrentHealth = 0
		newFieldDrops(room, fixedRand{0}).ConsumeKill(killedAt(monster.Archetype, uuid.New(), monster.Level, monster.Elite, 450, 300))
		room.step(1.0/60, room.EntityManager.GetAllEntities())

		devStep(room, 1.9)
		assert.Contains(t, ids(), slain.ID, "the corpse still lies inside the 2s")
		assert.Equal(t, components.MonsterActionDead, monster.Action)

		devStep(room, 0.2)
		assert.NotContains(t, ids(), slain.ID, "the corpse is gone")
		assert.Len(t, ids(), 3, "and one stands in its place")
	}

	assert.Empty(t, dropPiles(room), "no drops")
	for _, monster := range devMonsters(room) {
		assert.False(t, monster.HasComponent(ecs.ComponentTypeVelocity), "spawned the same way")
		mc, _ := monster.GetComponent(ecs.ComponentTypeEnemy)
		assert.NotEqual(t, components.MonsterActionDead, mc.(*components.MonsterComponent).Action)
	}
}

// A corpse its lifetime already took is no error: the slot still refills. R16.
func TestDevTestRoom_ACorpseAlreadyGoneStillRefills(t *testing.T) {
	room := devRoom(t)
	slain := devMonsters(room)[0]
	hc, _ := slain.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 0
	room.step(1.0/60, room.EntityManager.GetAllEntities())
	room.EntityManager.RemoveEntity(slain.ID)

	devStep(room, 2.1)

	assert.Len(t, devMonsters(room), 3)
}

// Four pre-opened chests hold the fixed list, every unique included, at max
// affix values, and nothing rolls. R11, R12.
func TestDevTestRoom_ChestsArePreOpenedAndHoldTheList(t *testing.T) {
	room := devRoom(t)
	chests := devChests(room)
	require.Len(t, chests, 4)

	effects := map[string]bool{}
	byType := map[types.ItemType]int{}
	for _, chest := range chests {
		oc, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
		openable := oc.(*components.OpenableComponent)
		assert.True(t, openable.IsOpen)
		assert.True(t, openable.HasBeenOpened, "so opening it never rolls")

		for _, id := range heldBy(t, chest) {
			item := itemOf(t, room, id)
			byType[item.ItemType]++
			assert.LessOrEqual(t, item.RequiredLevel, 20, item.Name)
			assert.Nil(t, item.InstanceID, "%s is in ECS memory only", item.Name)

			if item.UniqueEffectCode != "" {
				effects[item.UniqueEffectCode] = true
				assert.Equal(t, rarityFabled, item.RarityCode)
				continue
			}
			assert.Equal(t, rarityRuned, item.RarityCode, item.Name)
			for _, affix := range item.Affixes {
				rule := devAffixRule(t, affix.Stat)
				assert.Equal(t, rule.Bands[len(rule.Bands)-1].Max, affix.Value, "%s %s", item.Name, affix.Stat)
				assert.True(t, slices.Contains(rule.On, string(item.ItemType)) || slices.Contains(rule.On, string(item.ArmorSlot)),
					"%s cannot carry %s", item.Name, affix.Stat)
			}
		}
	}

	for code := range knownUniqueEffects {
		assert.True(t, effects[code], "no unique carries %s", code)
	}
	assert.Positive(t, byType[types.ItemTypeWeapon])
	assert.Positive(t, byType[types.ItemTypeArmor])
	assert.Positive(t, byType[types.ItemTypeRing])
}

func devAffixRule(t *testing.T, stat string) AffixRule {
	t.Helper()
	for _, rule := range AffixTable {
		if rule.Stat == stat {
			return rule
		}
	}
	t.Fatalf("no affix rule for %s", stat)
	return AffixRule{}
}

// A taken item is the taker's, and a copy is back in its chest 2s later. R13.
func TestDevTestRoom_ATakenItemIsBackInItsChestAfterTwoSeconds(t *testing.T) {
	room := devRoom(t)
	memberID, body := devVisitor(t, room)

	chest := devChests(room)[0]
	held := heldBy(t, chest)
	size := len(held)
	require.Positive(t, size)
	taken := held[0]
	name := itemOf(t, room, taken).Name

	ct, _ := chest.GetComponent(ecs.ComponentTypeTransform)
	bt, _ := body.GetComponent(ecs.ComponentTypeTransform)
	at := bt.(*components.TransformComponent)
	at.X, at.Y = ct.(*components.TransformComponent).X, ct.(*components.TransformComponent).Y
	require.NoError(t, pickUp(t, room, memberID, taken))
	assert.Len(t, heldBy(t, chest), size-1)

	devStep(room, 1.9)
	assert.Len(t, heldBy(t, chest), size-1, "not yet")

	devStep(room, 0.2)
	now := heldBy(t, chest)
	require.Len(t, now, size, "back")
	assert.NotContains(t, now, taken, "a new entity")
	assert.Equal(t, name, itemOf(t, room, now[len(now)-1]).Name)
	assert.Equal(t, name, itemOf(t, room, taken).Name, "and the taker keeps theirs")

	lc, _ := body.GetComponent(ecs.ComponentTypeItemIDList)
	assert.Contains(t, lc.(*components.ItemIDListComponent).ItemIDs, taken)
}
