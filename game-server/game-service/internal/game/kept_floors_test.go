package game

import (
	"reflect"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// componentValues is every component of every entity given, by entity id and
// component type, copied by value at the moment of the call.
func componentValues(entities []*ecs.Entity) map[uuid.UUID]map[ecs.ComponentType]any {
	values := make(map[uuid.UUID]map[ecs.ComponentType]any, len(entities))
	for _, entity := range entities {
		byType := map[ecs.ComponentType]any{}
		for _, c := range entity.GetComponents() {
			byType[(*c).Type()] = reflect.ValueOf(*c).Elem().Interface()
		}
		values[entity.ID] = byType
	}
	return values
}

// floorEntities is the live world's floor entities: everything a floor change
// does not carry with the party.
func floorEntities(s *Session) []*ecs.Entity {
	all := s.EntityManager.GetAllEntities()
	keep := persistentEntityIDs(all)
	var floor []*ecs.Entity
	for _, entity := range all {
		if !keep[entity.ID] {
			floor = append(floor, entity)
		}
	}
	return floor
}

// Up from floor 2 to 3, time spent there, and back down to 2: the live world
// holds floor 2's own entities, same ids, every component as it stood at
// leaving (a wounded monster's health, its cooldowns, a trap's age, a corpse's
// fuse), its grid as it stood, and floor 3 is in the store, never live beside
// it. FS-2A6D8 §A R2, R3, R6, §B R12, §C R13, R15; AC 1, AC 2.
func TestChangeFloor_DownToAKeptFloorRestoresItExactly(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	s.endSessionCh = make(chan bool, 1)
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Equal(t, 2, currentFloor(t, s).Depth)
	require.NotNil(t, s.dungeon, "a dungeon floor")

	monsters := entityIDsWith(s, ecs.ComponentTypeEnemy)
	require.NotEmpty(t, monsters)
	wounded, _ := s.EntityManager.GetEntity(monsters[0])
	hc, _ := wounded.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)
	health.CurrentHealth = health.MaxHealth / 2
	// an opened barrier's cells: walkable on the floor's own grid
	grid := s.navGrid
	require.False(t, grid.Walkable(0, 0), "rock at the corner")
	grid.SetWalkable(0, 0, true)

	floor2 := componentValues(floorEntities(s))
	require.NotEmpty(t, floor2)

	require.NoError(t, s.stepFloor(components.StairsUp))
	for id := range floor2 {
		_, live := s.EntityManager.GetEntity(id)
		assert.False(t, live, "floor 2's entity %s is live on floor 3", id)
	}
	// floor 2 is frozen while the party is on floor 3
	ticks(s, 30)
	floor3 := componentValues(floorEntities(s))

	require.NoError(t, s.changeFloor(2))

	assert.Equal(t, 2, currentFloor(t, s).Depth)
	assert.Equal(t, floor2, componentValues(floorEntities(s)), "floor 2 as it was left")
	assert.Equal(t, health.MaxHealth/2, health.CurrentHealth)
	assert.Same(t, grid, s.navGrid, "the floor's own grid")
	assert.True(t, s.navGrid.Walkable(0, 0), "the opened cells stay open")
	assert.Same(t, grid, s.movementSystem.Grid, "straight moves read the kept grid")
	require.Contains(t, s.keptFloors, 3, "floor 3 is kept")
	assert.NotContains(t, s.keptFloors, 2, "a live floor has no store entry")
	assert.Len(t, s.keptFloors[3].entities, len(floor3))
	for id := range floor3 {
		_, live := s.EntityManager.GetEntity(id)
		assert.False(t, live, "floor 3's entity %s is live on floor 2", id)
	}
}

// Only a floor never visited is generated: going back down and climbing up
// again restores each floor, so the generator is never asked for a floor twice
// and the floor above comes back with its own entities. FS-2A6D8 §C R13, R14,
// R19; AC 3.
func TestChangeFloor_BuildsEachFloorOncePerRun(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	generations := 0
	generate := s.generateDungeon
	s.generateDungeon = func(params levelgen.DungeonParams, seed uint64) (levelgen.DungeonLayout, error) {
		generations++
		return generate(params, seed)
	}

	require.NoError(t, s.stepFloor(components.StairsUp))
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Positive(t, generations, "floors 2 and 3 were generated")
	floor3 := componentValues(floorEntities(s))
	built := generations

	require.NoError(t, s.changeFloor(2))
	require.NoError(t, s.changeFloor(1))
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.NoError(t, s.stepFloor(components.StairsUp))

	assert.Equal(t, built, generations, "no floor generated again")
	assert.Equal(t, 3, currentFloor(t, s).Depth)
	assert.Equal(t, floor3, componentValues(floorEntities(s)), "floor 3 restored, not rebuilt")
	assert.Len(t, s.keptFloors, 2, "floors 1 and 2 kept, one entry each")
}

// What a delver's cast or attack set down goes at the floor change and is
// never kept: a book effect, the archer's hound, a projectile, a burning trail
// and an arrow rain. FS-2A6D8 §A R5; AC 4.
func TestChangeFloor_LeavesNoDelverSetEffectOnTheKeptFloor(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	require.NoError(t, s.stepFloor(components.StairsUp))
	caster := delverEntity(t, s, p.carrier)

	effects := []uuid.UUID{
		systems.SetDownBookEffect(s.EntityManager, components.BookEffectWitchlight, 300, 300, 30, caster).ID,
		systems.SetDownBookEffect(s.EntityManager, components.BookEffectHound, 320, 300, 30, caster).ID,
	}
	for _, c := range []ecs.Component{
		components.NewProjectileComponent(components.AttackSnapshot{AttackerEntityID: caster.ID}, 300, 400, 8, "fireball"),
		&components.BurningTrailComponent{},
		&components.ArrowRainComponent{},
	} {
		effect := s.EntityManager.CreateEntity()
		effect.AddComponent(c)
		effects = append(effects, effect.ID)
	}

	require.NoError(t, s.stepFloor(components.StairsUp))
	require.NoError(t, s.changeFloor(2))

	for _, id := range effects {
		_, live := s.EntityManager.GetEntity(id)
		assert.False(t, live, "effect %s came back", id)
		_, _, kept := s.keptFloors.entity(id)
		assert.False(t, kept, "effect %s was kept", id)
	}
}

// Climbing back up into a kept floor sends its map, the regions as left, to
// every recipient before the floor's first state. FS-2A6D8 §C R18; AC 5.
func TestChangeFloor_RepublishesAKeptFloorsMapBeforeItsFirstState(t *testing.T) {
	c := newClimb(t)
	climbUp := func() {
		for _, playerID := range c.delvers {
			c.standAtStairs(t, playerID)
		}
		require.NoError(t, c.interactWithStairs(t, c.delvers[0]))
		c.s.applyRequestedFloorChange()
	}
	climbUp()
	left, ok := c.s.FloorMapMessage()
	require.True(t, ok)

	require.NoError(t, c.s.changeFloor(1))
	sender := &orderedSender{}
	c.s.sender = sender
	c.s.stateSerializer = serializer.NewStateSerializer(c.s.EntityManager, nil)
	climbUp()
	require.NoError(t, c.s.broadcastFullState(c.s.EntityManager.GetAllEntities()))

	back, ok := c.s.FloorMapMessage()
	require.True(t, ok)
	assert.Equal(t, left.Payload["regions"], back.Payload["regions"], "the regions as left")
	assert.ElementsMatch(t, left.Payload["walls"], back.Payload["walls"], "the walls as left")
	for _, playerID := range c.delvers {
		require.Eventually(t, func() bool { return len(sender.to(playerID)) == 2 }, time.Second, time.Millisecond)
		assert.Equal(t, []sentFrom{
			{action: string(constants.ActionFloorMap), floor: 2},
			{action: "state", floor: 2},
		}, sender.to(playerID))
	}
}

// Back on a kept floor, the party stands beside the stairs it came by: its
// stairs up coming down, its stairs down coming up. Round trip after round
// trip, a return holds no new ground on the floor, so its occupied areas stay
// as its build left them and the party is never crowded off its stairs.
// FS-2A6D8 §C R16-R17; AC "climbing up into a kept floor sets the party
// beside its stairs down".
func TestChangeFloor_RoundTripsStandThePartyBesideTheStairsItCameBy(t *testing.T) {
	c := newClimb(t)
	c.climbTo(t, 2)
	breakSeals(t, c.s)
	held := map[int]int{}

	for trip := range 5 {
		c.take(t, c.stairsDown(t))
		require.Equal(t, 1, currentFloor(t, c.s).Depth)
		assertStandsBeside(t, c, c.stairs(t))
		if trip == 0 {
			held[1] = len(c.s.objectOccupiedPlaceAreas)
		}
		assert.Len(t, c.s.objectOccupiedPlaceAreas, held[1], "trip %d: floor 1 holds no new ground", trip)

		c.take(t, c.stairs(t))
		require.Equal(t, 2, currentFloor(t, c.s).Depth)
		assertStandsBeside(t, c, c.stairsDown(t))
		if trip == 0 {
			held[2] = len(c.s.objectOccupiedPlaceAreas)
		}
		assert.Len(t, c.s.objectOccupiedPlaceAreas, held[2], "trip %d: floor 2 holds no new ground", trip)

		c.take(t, c.stairs(t))
		require.Equal(t, 3, currentFloor(t, c.s).Depth)
		if trip > 0 {
			assertStandsBeside(t, c, c.stairsDown(t))
		}

		c.take(t, c.stairsDown(t))
		require.Equal(t, 2, currentFloor(t, c.s).Depth)
		assertStandsBeside(t, c, c.stairs(t))
		assert.Len(t, c.s.objectOccupiedPlaceAreas, held[2], "trip %d: floor 2 holds no new ground", trip)
	}
}

// A floor change asked for by stairs on a floor now kept is dropped: the
// party has left that floor. FS-2A6D8 §B R9; AC 6.
func TestApplyRequestedFloorChange_DropsARequestByStairsOnAKeptFloor(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	stairs := entityIDsWith(s, ecs.ComponentTypeStairs)
	require.Len(t, stairs, 1)
	require.NoError(t, s.stepFloor(components.StairsUp))

	s.requestFloorChange(stairs[0])
	s.applyRequestedFloorChange()

	assert.Equal(t, 2, currentFloor(t, s).Depth)
	assert.Equal(t, 2, currentFloor(t, s).FloorChange, "no second change")
}

// A timed open in progress ends with nothing at the floor change; back on the
// floor, the container is as it was before the reach. FS-2A6D8 §B R11; AC 7.
func TestChangeFloor_EndsATimedOpenAndLeavesTheContainerShut(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	player := uuid.New()
	s.AddPlayer(player, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, "")
	delver := delverEntity(t, s, player)
	at := transformOf(t, delver)
	chestID := s.AddContainer(at.X+5, at.Y, components.ContainerKindChest)
	chest, _ := s.EntityManager.GetEntity(chestID)
	before := componentValues([]*ecs.Entity{chest})
	reach(t, s, player, chestID)
	require.NotNil(t, timedOpenOf(delver))

	require.NoError(t, s.stepFloor(components.StairsUp))
	require.NoError(t, s.changeFloor(1))

	assert.Nil(t, timedOpenOf(delver), "the timed open ended at the change")
	assert.Equal(t, before, componentValues([]*ecs.Entity{chest}), "the container as before the reach")
	assertShutAndUnrolled(t, chest)
}

// The run's floor component counts the floor changes: 1 on the first
// floor, one more at each change, either way. FS-2A6D8 §A R8; AC 8.
func TestChangeFloor_CountsFloorChanges(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	assert.Equal(t, 1, currentFloor(t, s).FloorChange)

	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.Equal(t, 2, currentFloor(t, s).FloorChange)

	require.NoError(t, s.changeFloor(1))
	assert.Equal(t, 3, currentFloor(t, s).FloorChange)
	assert.Equal(t, 1, currentFloor(t, s).Depth)
}

// A change to the floor the party stands on, or off the Spire, is refused and
// changes nothing. FS-2A6D8 §B.
func TestChangeFloor_RefusesNoSuchFloor(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	for _, target := range []int{0, 1, testSpireHeight + 1} {
		assert.ErrorIs(t, s.changeFloor(target), ErrNoSuchFloor, "floor %d", target)
	}
	assert.Equal(t, 1, currentFloor(t, s).Depth)
	assert.Equal(t, 1, currentFloor(t, s).FloorChange)
	assert.Empty(t, s.keptFloors)
}

// An entity on a kept floor is found by id, with its floor's depth; one on the
// live floor or nowhere is not. FS-2A6D8 §A R7.
func TestKeptFloors_FindsAKeptEntityByID(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	containers := entityIDsWith(s, ecs.ComponentTypeContainer)
	require.NotEmpty(t, containers)
	require.NoError(t, s.stepFloor(components.StairsUp))

	entity, depth, ok := s.keptFloors.entity(containers[0])
	require.True(t, ok)
	assert.Equal(t, containers[0], entity.ID)
	assert.Equal(t, 1, depth)

	live := entityIDsWith(s, ecs.ComponentTypeContainer)
	require.NotEmpty(t, live)
	_, _, ok = s.keptFloors.entity(live[0])
	assert.False(t, ok, "a live floor's entity is not kept")
	_, _, ok = s.keptFloors.entity(uuid.New())
	assert.False(t, ok)
}

// Once-per-floor readiness comes back only on a floor never visited: a new
// floor readies a Guardian's Last Stand and a once-per-floor page, a return to
// a kept floor readies neither, so bouncing between floors refreshes nothing.
// FS-2A6D8 §E R26; AC 12.
func TestChangeFloor_ReadiesOncePerFloorRulesOnlyOnAFirstArrival(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	delver := delverEntity(t, s, p.carrier)
	book := bookOf(t, delver)
	spend := func() {
		delver.AddComponent(&components.LastStandSpentComponent{})
		book.Spent[components.PageRecall] = true
	}
	require.NoError(t, s.stepFloor(components.StairsUp))

	spend()
	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.False(t, delver.HasComponent(ecs.ComponentTypeLastStandSpent), "a new floor readies Last Stand")
	assert.False(t, book.Spent[components.PageRecall], "a new floor readies a once-per-floor page")

	spend()
	require.NoError(t, s.changeFloor(2))
	assert.True(t, delver.HasComponent(ecs.ComponentTypeLastStandSpent), "a return leaves Last Stand spent")
	assert.True(t, book.Spent[components.PageRecall], "a return leaves the page spent")

	require.NoError(t, s.changeFloor(3))
	assert.True(t, delver.HasComponent(ecs.ComponentTypeLastStandSpent), "nor does climbing back")
	assert.True(t, book.Spent[components.PageRecall])
}

// A return to a kept floor ends a cast in progress, as climbing to a new floor
// does. Read before any tick, so no cast break can have ended it. FS-X2CMM
// §D R18, FS-2A6D8 §E R26.
func TestChangeFloor_EndsACastOnAReturnToAKeptFloor(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	delver := delverEntity(t, s, p.carrier)
	book := bookOf(t, delver)
	cast := func() {
		at := transformOf(t, delver)
		book.Casting = &components.BookCasting{Page: components.PageRecall, Total: 1, FromX: at.X, FromY: at.Y, HealthBeforeCombat: 100}
	}
	require.NoError(t, s.stepFloor(components.StairsUp))

	cast()
	require.NoError(t, s.changeFloor(1))
	assert.Nil(t, book.Casting, "a return ends the cast")

	cast()
	require.NoError(t, s.changeFloor(2))
	assert.Nil(t, book.Casting, "so does climbing back")
}

// A delver who falls on floor 2 is left behind while the party stands on
// another floor, and back on floor 2 is not left behind and lies where they
// fell: the formation never moves the dead. FS-2A6D8 §E R29; AC 14.
func TestChangeFloor_TheFallenLieOnTheFloorTheyFellOn(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	s.endSessionCh = make(chan bool, 1)
	member := uuid.New()
	s.AddPlayer(member, types.CharacterInPlay{Name: "Brann", Class: "warrior"}, "")
	require.NoError(t, s.stepFloor(components.StairsUp))

	body := delverEntity(t, s, member)
	hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 0
	tick(s)
	require.True(t, hc.(*components.HealthComponent).IsEliminated, "fell on floor 2")
	fellAt := *transformOf(t, body)
	pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
	player := pc.(*components.PlayerComponent)

	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.True(t, player.LeftBehind, "left behind on floor 3")

	require.NoError(t, s.changeFloor(2))
	assert.False(t, player.LeftBehind, "back on the floor they fell on")
	assert.Equal(t, fellAt, *transformOf(t, body), "lying where they fell")
	assert.False(t, systems.InPlay(body), "still dead")

	require.NoError(t, s.changeFloor(1))
	assert.True(t, player.LeftBehind, "left behind on floor 1 too")
}

// A hired ally stays behind on a floor change and is there, as left and still
// the hirer's, on return. FS-2A6D8 §E R30.
func TestChangeFloor_AHiredAllyStaysBehindAndIsThereOnReturn(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	require.NoError(t, s.stepFloor(components.StairsUp))
	at := transformOf(t, delverEntity(t, s, p.carrier))
	ally := standingNPC(s.EntityManager, components.EncounterNPCCaptive, components.StanceAlly, at.X+40, at.Y)
	nc, _ := ally.GetComponent(ecs.ComponentTypeEncounterNPC)
	nc.(*components.EncounterNPCComponent).HirerID = p.carrier
	left := componentValues([]*ecs.Entity{ally})

	require.NoError(t, s.stepFloor(components.StairsUp))
	_, here := s.EntityManager.GetEntity(ally.ID)
	assert.False(t, here, "the ally stays behind")
	_, depth, kept := s.keptFloors.entity(ally.ID)
	require.True(t, kept, "kept with floor 2")
	assert.Equal(t, 2, depth)

	require.NoError(t, s.changeFloor(2))
	_, here = s.EntityManager.GetEntity(ally.ID)
	assert.True(t, here, "there on return")
	assert.Equal(t, left, componentValues([]*ecs.Entity{ally}), "as left, the hirer's")
}
