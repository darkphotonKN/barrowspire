package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-3QHQZ §B Requirements 13, 15, 19; Acceptance Criteria "Forest world (§B)"
// chest item; Edge States "Two players open a chest at once", "A chest is
// mid-restock while someone stands at it". I-3QHQZ-4.

// containers is every container entity standing in the world.
func containers(s *Session) []*ecs.Entity {
	var found []*ecs.Entity
	for _, entity := range s.EntityManager.GetAllEntities() {
		if entity.HasComponent(ecs.ComponentTypeContainer) {
			found = append(found, entity)
		}
	}
	return found
}

// isRolledContainer is whether e is a container that is a room's contents: any
// but a hidden cache. FS-KE075 R77, R78 and R81 count a room's rolled
// containers only; a hidden cache is a find in the wall (FS-0CQS4 §A).
func isRolledContainer(e *ecs.Entity) bool {
	cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
	return ok && cc.(*components.ContainerComponent).Kind != components.ContainerKindHiddenCache
}

// rolledContainers is every container standing in the world that is a room's
// contents (isRolledContainer).
func rolledContainers(s *Session) []*ecs.Entity {
	var found []*ecs.Entity
	for _, entity := range s.EntityManager.GetAllEntities() {
		if isRolledContainer(entity) {
			found = append(found, entity)
		}
	}
	return found
}

// Every chest point of the Fen holds exactly one chest, and nothing else in
// the Fen is a container; each is recorded as occupied. FS-T1V3G §A R9, R10.
func TestForlornFen_OneChestAtEachChestPoint(t *testing.T) {
	fen, _ := builtFen(t)
	want := fenLayoutOf(t).Chests
	require.Len(t, want, 4)

	var got []FieldPoint
	for _, chest := range containers(fen) {
		cc, _ := chest.GetComponent(ecs.ComponentTypeContainer)
		assert.Equal(t, components.ContainerKindChest, cc.(*components.ContainerComponent).Kind)
		oc, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
		assert.False(t, oc.(*components.OpenableComponent).HasBeenOpened, "a chest starts unopened")
		at := transformOf(t, chest)
		got = append(got, FieldPoint{X: at.X, Y: at.Y})
	}
	assert.ElementsMatch(t, want, got, "one chest per chest point, at the point")

	for _, at := range want {
		assert.True(t, fen.IsAreaOccupied(PlaceArea{X: at.X, Y: at.Y, W: 1, H: 1}), "chest at %+v is not occupied", at)
		assert.True(t, fen.IsAreaOccupied(PlaceArea{X: at.X + constants.ContainerWidthRadius - 1, Y: at.Y, W: 1, H: 1}), "chest footprint is not occupied")
	}
}

// The Meadows has no chest: R19 was the Forest's, and is the Fen's.
func TestGentleMeadows_HasNoChest(t *testing.T) {
	assert.Empty(t, containers(builtField(t)))
}

// chestRoll is a recorded chest roll source: Float64 hands out floats in
// order, then is f every time; IntN(n) is pick(n), and every IntN asked of it
// is kept.
type chestRoll struct {
	f      float64
	floats []float64
	pick   func(n int) int
	asked  []int
}

func (r *chestRoll) Float64() float64 {
	if len(r.floats) > 0 {
		v := r.floats[0]
		r.floats = r.floats[1:]
		return v
	}
	return r.f
}

// twoItems is a chestRoll whose next chest count draw gives 2 items and whose
// potion chance then misses, every keep draw after it f.
func twoItems(f float64) *chestRoll {
	return &chestRoll{f: f, floats: []float64{chestRollsTwo, 0.99}}
}

// levelDraws is how many item level draws over the Fen band were asked of
// r: one per chest roll.
func levelDraws(r *chestRoll) int {
	n := 0
	for _, asked := range r.asked {
		if asked == FenMaxLevel-FenMinLevel+1 {
			n++
		}
	}
	return n
}
func (r *chestRoll) IntN(n int) int {
	r.asked = append(r.asked, n)
	if r.pick == nil {
		return 0
	}
	return r.pick(n)
}

// lootedFen is a built Fen, not started, with a tier I pool of every type
// to drop from, its chest rolls drawn from r.
func lootedFen(t *testing.T, r lootRand) *Session {
	t.Helper()
	fen, _ := builtFen(t)
	pool := dropSession()
	fen.itemPool, fen.lootRarities = pool.itemPool, pool.lootRarities
	fen.chestRand = r
	return fen
}

// firstChest is one of the Fen's chests, and a player seated beside it.
func firstChest(t *testing.T, fen *Session) (*ecs.Entity, uuid.UUID) {
	t.Helper()
	chests := containers(fen)
	require.NotEmpty(t, chests)
	at := transformOf(t, chests[0])
	return chests[0], seatAt(fen, FieldPoint{X: at.X, Y: at.Y})
}

func chestHolds(t *testing.T, chest *ecs.Entity) []uuid.UUID {
	t.Helper()
	lc, ok := chest.GetComponent(ecs.ComponentTypeItemIDList)
	require.True(t, ok)
	return lc.(*components.ItemIDListComponent).ItemIDs
}

func openable(t *testing.T, chest *ecs.Entity) *components.OpenableComponent {
	t.Helper()
	oc, ok := chest.GetComponent(ecs.ComponentTypeOpenable)
	require.True(t, ok)
	return oc.(*components.OpenableComponent)
}

// itemCount is how many item entities stand in the world.
func itemCount(s *Session) int {
	n := 0
	for _, e := range s.EntityManager.GetAllEntities() {
		if e.HasComponent(ecs.ComponentTypeItem) {
			n++
		}
	}
	return n
}

// A first open draws the item level uniformly from the Fen band, one draw
// over the band's five levels, and every item it holds is at that level. R19.
func TestFieldChest_FirstOpenRollsAtABandItemLevel(t *testing.T) {
	tests := []struct {
		name  string
		pick  func(n int) int
		level int
	}{
		{"the band's floor", func(int) int { return 0 }, FenMinLevel},
		{"the band's ceiling", func(n int) int { return n - 1 }, FenMaxLevel},
		{"inside the band", func(int) int { return 2 }, FenMinLevel + 2},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			r := twoItems(0)
			r.pick = tt.pick
			fen := lootedFen(t, r)
			chest, player := firstChest(t, fen)

			require.NoError(t, fen.handleInteract(player, chest.ID))

			require.NotEmpty(t, r.asked)
			assert.Equal(t, FenMaxLevel-FenMinLevel+1, r.asked[0], "the level is the first draw, over the band")
			assert.Equal(t, 1, levelDraws(r), "one level draw")
			held := chestHolds(t, chest)
			assert.Len(t, held, 2, "a whole chest roll at a keep roll under the factor")
			for _, item := range itemsByID(fen, held) {
				assert.Equal(t, tt.level, item.ItemLevel)
			}
			assert.True(t, openable(t, chest).IsOpen)
			assert.True(t, openable(t, chest).HasBeenOpened)
		})
	}
}

// The chest roll keeps each item at the Fen's drop factor, the container
// rule FS-X2F2H applies (R32): a keep roll under the factor keeps it, one at
// the factor leaves the world. R19.
func TestFieldChest_FirstOpenAppliesTheFenDropFactor(t *testing.T) {
	t.Run("under the factor keeps every item", func(t *testing.T) {
		fen := lootedFen(t, twoItems(FenDropFactor-1e-9))
		chest, player := firstChest(t, fen)

		require.NoError(t, fen.handleInteract(player, chest.ID))
		assert.Len(t, chestHolds(t, chest), 2)
		assert.Equal(t, len(chestHolds(t, chest)), itemCount(fen))
	})
	t.Run("at the factor keeps nothing and leaves nothing behind", func(t *testing.T) {
		fen := lootedFen(t, twoItems(FenDropFactor))
		chest, player := firstChest(t, fen)

		require.NoError(t, fen.handleInteract(player, chest.ID))
		assert.Empty(t, chestHolds(t, chest))
		assert.Zero(t, itemCount(fen))
		assert.True(t, openable(t, chest).HasBeenOpened, "an empty roll is still the first open")
	})
}

// Two players opening one chest on the same tick roll it once: the first open
// the tick applies rolls it, the second finds it open. Edge "Two players open a
// chest at once".
func TestFieldChest_TwoOpensInOneTickRollOnce(t *testing.T) {
	r := twoItems(0)
	fen := lootedFen(t, r)
	chest, first := firstChest(t, fen)
	at := transformOf(t, chest)
	second := seatAt(fen, FieldPoint{X: at.X, Y: at.Y})

	for _, player := range []uuid.UUID{first, second} {
		fen.queueIntent(func() { _ = fen.handleInteract(player, chest.ID) })
	}
	tick(fen)

	assert.Equal(t, 1, levelDraws(r), "one roll")
	held := chestHolds(t, chest)
	assert.NotEmpty(t, held)
	assert.Equal(t, len(held), itemCount(fen), "no second roll's items anywhere")
}

// A chest opened again after its first open rolls nothing new.
func TestFieldChest_ReopenRollsNothing(t *testing.T) {
	r := twoItems(0)
	fen := lootedFen(t, r)
	chest, player := firstChest(t, fen)

	require.NoError(t, fen.handleInteract(player, chest.ID))
	held := chestHolds(t, chest)
	releaseInteraction(fen, chest.ID, player)
	require.NoError(t, fen.handleInteract(player, chest.ID))

	assert.Equal(t, 1, levelDraws(r), "one roll")
	assert.Equal(t, held, chestHolds(t, chest))
}

// ageChests advances a world's field chests by seconds, as its tick would over
// that long.
func ageChests(s *Session, seconds float64) {
	s.restockFieldChests(seconds, s.EntityManager.GetAllEntities())
}

// FenChestRestockDelay is the FS's 5 minutes. R19, D20.
func TestFenChestRestockDelay_IsFiveMinutes(t *testing.T) {
	assert.Equal(t, 300.0, FenChestRestockDelay)
	assert.Equal(t, FenChestRestockDelay, ForlornFen().ChestRestockDelay)
}

// 5 minutes after its first open a chest is closed and empty, what it still
// held gone from the world; the next open rolls afresh. R19, AC chest item.
func TestFieldChest_RestocksFiveMinutesAfterFirstOpen(t *testing.T) {
	r := twoItems(0)
	fen := lootedFen(t, r)
	chest, player := firstChest(t, fen)

	require.NoError(t, fen.handleInteract(player, chest.ID))
	held := chestHolds(t, chest)
	require.NotEmpty(t, held)

	ageChests(fen, FenChestRestockDelay-0.1)
	assert.True(t, openable(t, chest).IsOpen, "still open just before the mark")
	assert.Equal(t, held, chestHolds(t, chest), "still holding just before the mark")

	ageChests(fen, 0.1)
	assert.False(t, openable(t, chest).IsOpen, "closed at the mark")
	assert.False(t, openable(t, chest).HasBeenOpened, "the next open rolls again")
	assert.Empty(t, chestHolds(t, chest), "empty at the mark")
	assert.Zero(t, itemCount(fen), "what it held is gone from the world")

	releaseInteraction(fen, chest.ID, player)
	r.floats = []float64{chestRollsTwo}
	require.NoError(t, fen.handleInteract(player, chest.ID))
	assert.Equal(t, 2, levelDraws(r), "the next open rolls afresh")
	assert.NotEmpty(t, chestHolds(t, chest))
}

// The 5 minutes run from the first open, not from the build: a chest left
// unopened does not age. R19.
func TestFieldChest_RestockCountsFromTheFirstOpen(t *testing.T) {
	fen := lootedFen(t, twoItems(0))
	chest, player := firstChest(t, fen)

	ageChests(fen, 2*FenChestRestockDelay)
	assert.False(t, openable(t, chest).IsOpen)

	require.NoError(t, fen.handleInteract(player, chest.ID))
	ageChests(fen, FenChestRestockDelay-0.1)
	assert.True(t, openable(t, chest).IsOpen, "a fresh 5 minutes from the first open")
	assert.NotEmpty(t, chestHolds(t, chest))
}

// A chest's time since its first open is its own clock, never a pile's age:
// it runs from the first open and is back to zero as the chest restocks. R19.
func TestFieldChest_TimeOpenIsKeptApartFromPileAge(t *testing.T) {
	fen := lootedFen(t, &chestRoll{f: 0})
	chest, player := firstChest(t, fen)
	require.NoError(t, fen.handleInteract(player, chest.ID))

	ageChests(fen, 10)
	container := pileOf(t, chest)
	assert.InDelta(t, 10.0, container.OpenedFor, 1e-9, "open for 10 s")
	assert.Zero(t, container.Age, "a chest has no pile age")

	ageChests(fen, FenChestRestockDelay)
	assert.Zero(t, container.OpenedFor, "back to zero as it restocks")
}

// An item already taken when the chest restocks is the taker's; only what is
// still inside vanishes. Edge "A chest is mid-restock while someone stands at it".
func TestFieldChest_RestockLeavesTakenItemsWithTheTaker(t *testing.T) {
	fen := lootedFen(t, twoItems(0))
	chest, player := firstChest(t, fen)
	require.NoError(t, fen.handleInteract(player, chest.ID))
	held := chestHolds(t, chest)
	require.GreaterOrEqual(t, len(held), 2)

	taken := held[0]
	require.NoError(t, pickUp(t, fen, player, taken), "anyone may take from a chest at once")

	ageChests(fen, FenChestRestockDelay)
	assert.Contains(t, inventory(t, fen, delverEntity(t, fen, player).ID).ItemIDs, taken)
	_, stillThere := fen.EntityManager.GetEntity(taken)
	assert.True(t, stillThere, "the taken item stays in the world")
	assert.Equal(t, 1, itemCount(fen), "only the taken item is left")
}

// The restock runs on the field's tick.
func TestFieldChest_RestockRunsOnTheTick(t *testing.T) {
	fen := lootedFen(t, &chestRoll{f: 0})
	chest, player := firstChest(t, fen)
	require.NoError(t, fen.handleInteract(player, chest.ID))

	ageChests(fen, FenChestRestockDelay-1.0/float64(constants.GameFrameRate)/2)
	require.True(t, openable(t, chest).IsOpen)
	tick(fen)
	assert.False(t, openable(t, chest).IsOpen, "a tick past the mark closes it")
}

// A run's chest never restocks: the Spire's chests are unchanged.
func TestRunChest_NeverRestocks(t *testing.T) {
	run := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, RunBounds())
	chest := CreateContainerEntity(run.EntityManager, ContainerConfig{X: 100, Y: 100}, []uuid.UUID{uuid.New()})
	open := openable(t, chest)
	open.IsOpen, open.HasBeenOpened = true, true

	ageChests(run, 10*FenChestRestockDelay)
	assert.True(t, open.IsOpen)
	assert.True(t, open.HasBeenOpened)
	assert.Len(t, chestHolds(t, chest), 1)
}

// releaseInteraction ends the short interaction cooldown on the chest and the
// player's body now, as its timers would a moment later.
func releaseInteraction(s *Session, chestID, playerID uuid.UUID) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.containerInteractedCache, chestID)
	delete(s.playerInteractedCache, s.playerIDToEntitiesID[playerID])
}
