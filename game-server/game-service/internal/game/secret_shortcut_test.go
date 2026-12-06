package game

import (
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/navigation"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-0CQS4 §E R27-R30, §H R45. I-0CQS4-2.

// shortcutsIn is the secret shortcuts a frame lists.
func shortcutsIn(state *types.ClientGameState) []*types.BarrierState {
	return slices.DeleteFunc(slices.Clone(state.Barriers), func(b *types.BarrierState) bool {
		return b.Kind != string(components.BarrierSecretShortcut)
	})
}

// openGroundRun is a run world with no dungeon floor, as the dev room trial
// builds one: a 20 x 10 grid of open 80 px cells of its own, its sender
// recording.
func openGroundRun(t *testing.T) (*Session, *recordingSender) {
	t.Helper()
	s := unstartedRun(t)
	walkable := make([]bool, 20*10)
	for i := range walkable {
		walkable[i] = true
	}
	s.navGrid = navigation.NewGrid(20, 10, cell, walkable)
	s.movementSystem.Grid = s.navGrid
	sender := &recordingSender{}
	s.sender = sender
	return s, sender
}

// cellCentreOf is cell c's centre on an 80 px grid.
func cellCentreOf(c components.Cell) (float64, float64) {
	return (float64(c.X) + 0.5) * cell, (float64(c.Y) + 0.5) * cell
}

// standOnCell stands body on cell c's centre.
func standOnCell(t *testing.T, body *ecs.Entity, c components.Cell) {
	t.Helper()
	at := transformOf(t, body)
	at.X, at.Y = cellCentreOf(c)
}

// laySecretShortcut on a world with no dungeon floor stands one that works as
// on a dungeon floor: shut, rock to monster paths, in no state until a delver
// comes within 2 cells of an end (either end), then in every member's
// barriers as secret_shortcut; an interact in reach starts the 2 s search,
// which opens it for good; an open one is refused door_open.
func TestLaySecretShortcut_NoDungeonFloor_FoundSearchedAndOpened(t *testing.T) {
	s, sender := openGroundRun(t)
	passage := []components.Cell{{X: 10, Y: 5}, {X: 11, Y: 5}}
	shortcut := s.laySecretShortcut(passage, cell)
	delver, body := placeDelver(t, s, "warrior", 0, 0)
	other, _ := placeDelver(t, s, "mage", 0, 0)
	for _, c := range passage {
		require.False(t, s.navGrid.Walkable(c.X, c.Y), "a shut secret shortcut is rock to monster paths")
	}

	standOnCell(t, body, components.Cell{X: 7, Y: 5})
	tick(s)
	assert.Empty(t, shortcutsIn(runState(t, s, delver)), "3 cells from an end: in no state")
	err := s.handleInteract(delver, shortcut.ID)
	assert.ErrorIs(t, err, ErrUndetected, "undetected, no target")

	standOnCell(t, body, components.Cell{X: 8, Y: 5})
	tick(s)
	for _, id := range []uuid.UUID{delver, other} {
		got := shortcutsIn(runState(t, s, id))
		require.Len(t, got, 1, "2 cells from an end: in every member's state")
		assert.Equal(t, shortcut.ID, got[0].EntityID)
		assert.False(t, got[0].Open)
		assert.Equal(t, []types.CellState{{X: 10, Y: 5}, {X: 11, Y: 5}}, got[0].Cells)
	}

	// searched from the other end
	standOnCell(t, body, components.Cell{X: 12, Y: 5})
	require.NoError(t, s.handleInteract(delver, shortcut.ID))
	oc, ok := body.GetComponent(ecs.ComponentTypeTimedOpen)
	require.True(t, ok, "the reach starts a search")
	require.Equal(t, components.TimedTargetSearch, oc.(*components.TimedOpenComponent).TargetKind)
	for n := 1; n < searchTicks; n++ {
		tick(s)
		require.False(t, barrierOpen(shortcut), "tick %d: still searching", n)
	}
	tick(s)
	assert.True(t, barrierOpen(shortcut), "the search opens it")
	for _, c := range passage {
		assert.True(t, s.navGrid.Walkable(c.X, c.Y), "open, ground to monster paths")
	}
	assert.True(t, shortcutsIn(runState(t, s, other))[0].Open, "open for everyone")

	require.NoError(t, s.handleInteract(delver, shortcut.ID))
	reply := lastReply(t, sender, delver)
	assert.Equal(t, false, reply["success"])
	assert.Equal(t, RefusalDoorOpen, reply["reason"])
	assert.False(t, body.HasComponent(ecs.ComponentTypeTimedOpen), "no search of an open one")
}

// FS-0CQS4 §E R27: shut, it blocks a delver walking into it.
func TestLaySecretShortcut_ShutBlocksABody(t *testing.T) {
	s, _ := openGroundRun(t)
	s.laySecretShortcut([]components.Cell{{X: 10, Y: 5}, {X: 11, Y: 5}}, cell)
	_, body := placeDelver(t, s, "warrior", 0, 0)
	standOnCell(t, body, components.Cell{X: 12, Y: 5})
	vc, _ := body.GetComponent(ecs.ComponentTypeVelocity)
	vc.(*components.VelocityComponent).VX = -1
	ticks(s, 60)
	assert.GreaterOrEqual(t, transformOf(t, body).X, 12*cell, "the shut passage keeps the body out")
}

// askingShortcut has every dungeon floor the world builds ask for a secret
// shortcut, or none.
func askingShortcut(chance float64) sessionOption {
	return withTuning(func(t *floorTuning) { t.secretShortcutFloorChance = chance })
}

// shortcutRuns is floor 1 of the first n seeded runs of two delvers whose
// floor, asked for a secret shortcut, has one.
func shortcutRuns(t *testing.T, n int) []*Session {
	t.Helper()
	var runs []*Session
	for seed := uint64(1); len(runs) < n; seed++ {
		require.Less(t, seed, uint64(200), "too few floors with a secret shortcut")
		s, _ := dungeonRun(t, seed, 2, 0, askingShortcut(1))
		if s.dungeon == nil || s.dungeon.layout.Shortcut == nil {
			continue
		}
		runs = append(runs, s)
	}
	return runs
}

// passageOf is the layout's secret shortcut's passage cells.
func passageOf(d *dungeonFloor) []components.Cell {
	return cellsOfShortcut(*d.layout.Shortcut)
}

// FS-0CQS4 §E R23: a floor asks at the share; asked, its layout carves one
// when it can; never asked, none; a floor of buildings has none.
func TestSecretShortcut_FloorAsksAtItsShare(t *testing.T) {
	rng := seededSpawns(3)
	asked := 0
	const draws = 4000
	for range draws {
		if secretShortcutFor(rng, SecretShortcutFloorChance) {
			asked++
		}
	}
	assert.InDelta(t, SecretShortcutFloorChance, float64(asked)/draws, 0.03)

	for seed := uint64(1); seed <= 20; seed++ {
		s, _ := dungeonRun(t, seed, 1, 0, askingShortcut(0))
		require.NotNil(t, s.dungeon)
		assert.Nil(t, s.dungeon.layout.Shortcut, "seed %d: never asked, none", seed)
		assert.Empty(t, barriersOfKind(s, components.BarrierSecretShortcut))
	}

	buildings := runFrom(t, &scriptedGenerator{}, seededSpawns(1), askingShortcut(1))
	require.Nil(t, buildings.dungeon, "a floor of buildings")
	assert.Empty(t, barriersOfKind(buildings, components.BarrierSecretShortcut))
}

// FS-0CQS4 §E R26-R29, §H R45: the floor build stands the layout's secret
// shortcut through laySecretShortcut, one barrier over its passage; nothing
// stands in the passage or on its mouths; and the shortcut's rooms are named
// for the challenge-room pick to pass over.
func TestSecretShortcut_FloorLaysItsLayoutsShortcut(t *testing.T) {
	for _, s := range shortcutRuns(t, 30) {
		d := s.dungeon
		sc := d.layout.Shortcut
		shortcuts := barriersOfKind(s, components.BarrierSecretShortcut)
		require.Len(t, shortcuts, 1)
		assert.Equal(t, passageOf(d), doorCellsOf(shortcuts[0]))
		assert.False(t, detected(shortcuts[0]), "laid undetected")
		assert.Equal(t, sc.Rooms[:], d.shortcutRooms())

		kept := map[components.Cell]bool{}
		for _, c := range passageOf(d) {
			kept[c] = true
			require.False(t, s.navGrid.Walkable(c.X, c.Y))
		}
		for _, m := range sc.Mouths {
			kept[components.Cell{X: m.X, Y: m.Y}] = true
		}
		for _, e := range s.EntityManager.GetAllEntities() {
			tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
			if !ok || e.HasComponent(ecs.ComponentTypePlayer) || e.HasComponent(ecs.ComponentTypeBarrier) {
				continue
			}
			at := tc.(*components.TransformComponent)
			assert.False(t, kept[d.cellOf(point{at.X, at.Y})], "nothing stands in the passage or on a mouth: %v", e.ID)
		}
	}
}

// FS-0CQS4 §E R29, Edge States: shut, the floor map leaves the passage out,
// every other walkable cell in once; the tick its search opens it, every
// member is sent the map again with the passage.
func TestSecretShortcut_FloorMapHasThePassageOnceOpen(t *testing.T) {
	s := shortcutRuns(t, 1)[0]
	clearMonsters(s)
	d := s.dungeon
	sender := &recordingSender{}
	s.sender = sender
	ids := delverIDs(s)
	passage := passageOf(d)
	region := d.layout.Shortcut.Region

	before := floorMapRegions(t, s)
	assert.False(t, slices.ContainsFunc(before, func(r levelgen.Region) bool { return r.ID == region }), "no passage region")
	for _, c := range passage {
		assert.False(t, cellShown(before, c), "passage cell %v reads as rock", c)
	}
	hiddenCells := 0
	for _, h := range d.shutHiddenRooms(s.EntityManager.GetAllEntities()) {
		hiddenCells += roomCells(d, h.Room) + h.Barrier.W*h.Barrier.H
	}
	// a shut mystery chamber reads as rock too (FS-36KZS §C R22)
	for _, ch := range d.shutChambers(s.EntityManager.GetAllEntities()) {
		hiddenCells += ch.Cells.W * ch.Cells.H
	}
	assert.Equal(t, walkableCells(d)-hiddenCells-len(passage), shownCells(before), "every other walkable cell is shown, once")

	shortcut := barriersOfKind(s, components.BarrierSecretShortcut)[0]
	mouth := d.layout.Shortcut.Mouths[0]
	body := delverEntity(t, s, ids[0])
	standOnCell(t, body, components.Cell{X: mouth.X, Y: mouth.Y})
	tick(s)
	require.True(t, detected(shortcut), "a delver at a mouth detects it")
	require.NoError(t, s.handleInteract(ids[0], shortcut.ID))
	sent := len(floorMapsSent(sender, ids[1]))
	ticks(s, searchTicks)
	require.True(t, barrierOpen(shortcut))

	after := floorMapRegions(t, s)
	assert.True(t, slices.ContainsFunc(after, func(r levelgen.Region) bool { return r.ID == region }), "the passage is in")
	for _, c := range passage {
		assert.True(t, cellShown(after, c), "passage cell %v is ground", c)
	}
	assert.Len(t, floorMapsSent(sender, ids[1]), sent+1, "every member is sent the map again")
}
