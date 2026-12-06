package game

import (
	"fmt"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-0CQS4 §A R1-R4, §B R5-R10, §C R11-R15, §H R45. I-0CQS4-1.

// hiddenCachesIn is the hidden caches a frame lists.
func hiddenCachesIn(state *types.ClientGameState) []*types.ContainerState {
	return slices.DeleteFunc(slices.Clone(state.Containers), func(c *types.ContainerState) bool {
		return c.Kind != string(components.ContainerKindHiddenCache)
	})
}

// cacheCell is where the open-ground tests lay their hidden cache.
var cacheCell = components.Cell{X: 10, Y: 5}

// openGroundCache is openGroundRun's world with one hidden cache laid on
// cacheCell's centre through layHiddenCache.
func openGroundCache(t *testing.T) (*Session, *recordingSender, *ecs.Entity) {
	t.Helper()
	s, sender := openGroundRun(t)
	x, y := cellCentreOf(cacheCell)
	return s, sender, s.layHiddenCache(point{x, y})
}

// standCellsFrom stands body n cells west of cacheCell's centre.
func standCellsFrom(t *testing.T, body *ecs.Entity, n float64) {
	t.Helper()
	x, y := cellCentreOf(cacheCell)
	at := transformOf(t, body)
	at.X, at.Y = x-n*cell, y
}

// layHiddenCache on a world with no dungeon floor stands one shut hidden
// cache, held in the occupied areas, that no recipient is sent and nothing
// may target until the party detects it: a warrior 2 cells off does not, 1
// cell off does, and from then every member's state carries it as
// hidden_cache, for good. An interact or a Far Hand naming it before is
// refused not found. R4-R6, R10, R45.
func TestLayHiddenCache_NoDungeonFloor_SentOnlyOnceDetected(t *testing.T) {
	s, _, cache := openGroundCache(t)
	warrior, body := placeDelver(t, s, "warrior", 0, 0)
	mage, _ := placeDelverAt(t, s, "mage", 5, 0, 9*cell)
	x, y := cellCentreOf(cacheCell)
	assert.True(t, s.IsAreaOccupied(centredArea(x, y, 1, 1)), "held in the occupied areas")
	assert.False(t, openable(t, cache).IsOpen)

	standCellsFrom(t, body, 2)
	tick(s)
	assert.Empty(t, hiddenCachesIn(runState(t, s, warrior)), "a warrior 2 cells off has not detected it")
	assert.ErrorIs(t, s.handleInteract(warrior, cache.ID), ErrEntityNotFound, "an interact naming it")
	assert.ErrorIs(t, s.ReachFar(mage, cache), ErrEntityNotFound, "a Far Hand naming it")
	assert.False(t, openable(t, cache).IsOpen)

	standCellsFrom(t, body, 1)
	tick(s)
	standCellsFrom(t, body, 8)
	tick(s)
	for _, id := range []uuid.UUID{warrior, mage} {
		got := hiddenCachesIn(runState(t, s, id))
		require.Len(t, got, 1, "1 cell off: in every member's state, and it stays")
		assert.Equal(t, cache.ID, got[0].EntityID)
		assert.False(t, got[0].IsOpen)
	}
}

// The session's own detection wiring senses a hidden cache by class: an
// archer or a mercenary detects it from 5 cells and not past them, a warrior
// or a mage not from 1.5 cells, and any delver from under 1 cell, on the tick
// they stand there. R6.
func TestLayHiddenCache_SensedByClass(t *testing.T) {
	tests := []struct {
		class string
		cells float64
		want  bool
	}{
		{"archer", 4.9, true},
		{"mercenary", 4.9, true},
		{"archer", 5.1, false},
		{"mercenary", 5.1, false},
		{"warrior", 1.5, false},
		{"mage", 1.5, false},
		{"warrior", 0.9, true},
		{"mage", 0.9, true},
		{"archer", 0.9, true},
		{"mercenary", 0.9, true},
	}
	for _, tt := range tests {
		t.Run(fmt.Sprintf("%s at %.1f cells", tt.class, tt.cells), func(t *testing.T) {
			s, _, _ := openGroundCache(t)
			id, body := placeDelver(t, s, tt.class, 0, 0)
			standCellsFrom(t, body, tt.cells)
			tick(s)
			assert.Equal(t, tt.want, len(hiddenCachesIn(runState(t, s, id))) == 1, "detected")
		})
	}
}

// A detected hidden cache opens like a sack: a reach starts the 1.5 s timed
// open, its end opens it and rolls the hidden-cache row once, its gold held
// in it through the currency seam until a take puts it in the pouch. A
// second open rolls nothing, and it stays in the state open. R11-R13, R15.
func TestLayHiddenCache_OpensOnItsTimedOpenAndRollsOnce(t *testing.T) {
	s, _, cache := openGroundCache(t)
	opener, body := placeDelver(t, s, "warrior", 0, 0)
	// potion 0.15 misses; amount 5 → 15 gold; diamond 0.02 misses
	s.chestRand = &drawQueue{floats: []float64{0.15, 0.02}, ints: []int{5}}
	standCellsFrom(t, body, 0.5)
	tick(s)

	require.NoError(t, s.handleInteract(opener, cache.ID))
	open := timedOpenOf(body)
	require.NotNil(t, open, "the reach starts a timed open")
	assert.InDelta(t, TimedOpenDuration, open.Duration, 1e-9)
	ticks(s, timedOpenTicks()-1)
	require.False(t, openable(t, cache).IsOpen, "still opening")
	ticks(s, 2)

	assert.True(t, openable(t, cache).IsOpen)
	assert.Empty(t, chestHolds(t, cache), "no potion rolled")
	assert.Equal(t, components.RunCurrency{}, pouchOf(t, body), "the open takes nothing")
	assert.Equal(t, components.RunCurrency{Gold: 15}, containerOf(t, cache).Held, "the gold lies in it")
	require.NoError(t, s.takeCurrency(opener, cache.ID, types.CurrencyPartGold))
	assert.Equal(t, components.RunCurrency{Gold: 15}, pouchOf(t, body))

	releaseInteraction(s, cache.ID, opener)
	require.NoError(t, s.handleInteract(opener, cache.ID))
	tick(s)
	assert.Empty(t, chestHolds(t, cache), "rolled once")
	assert.Equal(t, components.RunCurrency{}, containerOf(t, cache).Held, "and held once")
	assert.Equal(t, components.RunCurrency{Gold: 15}, pouchOf(t, body), "and paid once")
	got := hiddenCachesIn(runState(t, s, opener))
	require.Len(t, got, 1)
	assert.True(t, got[0].IsOpen, "a looted hollow stays, open")
}

// In a party of three in play, a hidden cache's gold taken is split and every
// member is told it, as FS-T60CR says for any coffer. R13.
func TestLayHiddenCache_PartyOfThreeSplitsItsGold(t *testing.T) {
	s, sent, cache := openGroundCache(t)
	party, view := uuid.New(), partyOf{}
	var members [3]uuid.UUID
	var bodies [3]*ecs.Entity
	for i, class := range []string{"warrior", "mage", "rogue"} {
		members[i], bodies[i] = placeDelver(t, s, class, 0, float64(i)*cell)
		view[members[i]] = party
	}
	pc, _ := bodies[0].GetComponent(ecs.ComponentTypePlayer)
	pc.(*components.PlayerComponent).Username = "Ash"
	s.UseParties(view)
	// potion 0.15 misses; amount 5 → 15 × 1.4 party bonus = 21; diamond misses
	s.chestRand = &drawQueue{floats: []float64{0.15, 0.02}, ints: []int{5}}
	standCellsFrom(t, bodies[0], 0.5)
	tick(s)

	require.NoError(t, s.handleInteract(members[0], cache.ID))
	ticks(s, timedOpenTicks()+1)
	require.NoError(t, s.takeCurrency(members[0], cache.ID, types.CurrencyPartGold))

	for i, want := range []int{7, 7, 7} {
		assert.Equal(t, components.RunCurrency{Gold: want}, pouchOf(t, bodies[i]), "member %d's share", i)
		assert.Equal(t, []map[string]interface{}{{"taker": "Ash", "gold": want, "yours": i == 0}},
			plunderSent(sent, members[i]), "member %d is told", i)
	}
}

// hiddenCaches is every hidden cache standing in s's world.
func hiddenCaches(s *Session) []*ecs.Entity {
	var caches []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		if cc, ok := e.GetComponent(ecs.ComponentTypeContainer); ok && cc.(*components.ContainerComponent).Kind == components.ContainerKindHiddenCache {
			caches = append(caches, e)
		}
	}
	return caches
}

// besideRock is whether cell c of d is 4-adjacent to a rock cell.
func besideRock(d *dungeonFloor, c components.Cell) bool {
	for _, n := range []components.Cell{{X: c.X + 1, Y: c.Y}, {X: c.X - 1, Y: c.Y}, {X: c.X, Y: c.Y + 1}, {X: c.X, Y: c.Y - 1}} {
		if n.X < 0 || n.Y < 0 || n.X >= d.layout.Cols || n.Y >= d.layout.Rows || d.region[n.Y*d.layout.Cols+n.X] == 0 {
			return true
		}
	}
	return false
}

// Over seeded floors, floor 1 lays 1-2 hidden caches and every floor above
// 1-3, each count seen; each stands shut, undetected and sensed on the
// centre of a room cell beside rock, off the doorways, at most one per room,
// never in the start, a hidden, the stairs or a challenge room. R1-R4.
func TestBuildFloor_LaysHiddenCaches(t *testing.T) {
	counts := map[bool]map[int]int{true: {}, false: {}}
	climbFloors(t, 20, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		caches := hiddenCaches(s)
		counts[depth == firstFloor][len(caches)]++
		rooms := map[int]bool{}
		for _, cache := range caches {
			at := transformOf(t, cache)
			c := d.cellOf(point{at.X, at.Y})
			centre := d.cellCentre(c)
			room := d.roomAt(at.X, at.Y)
			require.GreaterOrEqual(t, room, 0, "seed %d floor %d: in a room", seed, depth)
			assert.Equal(t, centre, point{at.X, at.Y}, "seed %d floor %d: on its cell's centre", seed, depth)
			assert.True(t, besideRock(d, c), "seed %d floor %d: beside a wall", seed, depth)
			assert.False(t, d.doorway[c.Y*d.layout.Cols+c.X], "seed %d floor %d: off the doorways", seed, depth)
			assert.False(t, rooms[room], "seed %d floor %d: one per room", seed, depth)
			rooms[room] = true
			roles := d.layout.Roles
			assert.NotEqual(t, roles.Start, room, "seed %d floor %d: never the start room", seed, depth)
			assert.NotEqual(t, roles.Stairs, room, "seed %d floor %d: never the stairs room", seed, depth)
			assert.False(t, d.isHidden(room), "seed %d floor %d: never a hidden room", seed, depth)
			assert.False(t, d.isChallengeRoom(room), "seed %d floor %d: never a challenge room", seed, depth)
			dc, ok := cache.GetComponent(ecs.ComponentTypeDetectable)
			require.True(t, ok)
			assert.True(t, dc.(*components.DetectableComponent).Sensed)
			assert.False(t, dc.(*components.DetectableComponent).Detected)
			assert.False(t, openable(t, cache).IsOpen)
		}
	})
	assert.Equal(t, []int{1, 2}, sortedKeys(counts[true]), "floor 1 lays 1 or 2")
	assert.Equal(t, []int{1, 2, 3}, sortedKeys(counts[false]), "floors above lay 1 to 3")
}

// A hidden cache stands beside a floor's room contents, not among them: on
// seeded floor 1s that lay caches, the rolled containers keep FS-KE075 R81's
// exact total and the caches stand as well. R2.
func TestBuildFloor_HiddenCachesStandApartFromTheRolledContainerTotal(t *testing.T) {
	for seed := uint64(1); seed <= 40; seed++ {
		s, _ := dungeonRun(t, seed, 2, 0)
		caches := hiddenCaches(s)
		require.NotEmpty(t, caches, "seed %d: floor 1 lays its caches", seed)
		want := rolledContainerTotal(s.dungeon)
		assert.Len(t, rolledContainers(s), want, "seed %d: R81's total, the caches apart", seed)
		assert.Len(t, containers(s), want+len(caches), "seed %d: and the caches beside it", seed)
	}
}

// On floors that lay a reliquary, no hidden cache stands in its key room: the
// key's claimed room rolls nothing, and a cache is laid around it too. R2.
func TestBuildFloor_NoHiddenCacheInTheReliquarysKeyRoom(t *testing.T) {
	keyRooms := 0
	climbFloors(t, 20, func(seed uint64, depth int, s *Session, d *dungeonFloor) {
		keyRoom, _, ok := d.reliquaryKey()
		if !ok {
			return
		}
		keyRooms++
		for _, cache := range hiddenCaches(s) {
			at := transformOf(t, cache)
			assert.NotEqual(t, keyRoom, d.roomAt(at.X, at.Y), "seed %d floor %d: not in the key room", seed, depth)
		}
	}, forcedChallenge(components.ChallengeReliquary))
	require.Positive(t, keyRooms, "the sweep lays reliquaries")
}

// sortedKeys is m's keys, ascending.
func sortedKeys(m map[int]int) []int {
	keys := make([]int, 0, len(m))
	for k := range m {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	return keys
}

// A floor of buildings, a failed generation's, lays no hidden cache. R1.
func TestBuildFloor_AFloorOfBuildingsLaysNoHiddenCache(t *testing.T) {
	s, _ := dungeonRun(t, 1, 1, 0)
	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Nil(t, s.dungeon)
	assert.Empty(t, hiddenCaches(s))
}
