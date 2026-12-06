package game

import (
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// askingChambers has every dungeon floor's generator asked for an owed
// chamber, and a reward chamber with reward: a floor that lays its mystery
// walls before slices 3 and 4 make live floors ask for one.
func askingChambers(reward bool) sessionOption {
	return func(s *Session) {
		generate := s.generateDungeon
		s.generateDungeon = func(p levelgen.DungeonParams, seed uint64) (levelgen.DungeonLayout, error) {
			p.OwedChamber, p.RewardChamber = true, reward
			return generate(p, seed)
		}
	}
}

// chamberRun is floor 1 of a seeded run of delvers whose layout holds one
// owed mystery chamber, with no monster on it; its sender records. Every
// delver stands in the start room's centre, far from the wall.
type chamberRun struct {
	s       *Session
	sender  *recordingSender
	delvers []uuid.UUID
	chamber levelgen.Chamber
	wall    *ecs.Entity
}

func newChamberRun(t *testing.T, seed uint64, delvers int, opts ...sessionOption) *chamberRun {
	t.Helper()
	s, ids := dungeonRun(t, seed, delvers, 0, append([]sessionOption{askingChambers(false)}, opts...)...)
	require.NotNil(t, s.dungeon, "seed %d: a dungeon floor", seed)
	require.Len(t, s.dungeon.layout.Chambers, 1, "the owed chamber")
	for _, m := range monstersInWorld(s.EntityManager) {
		s.EntityManager.RemoveEntity(m.ID)
	}
	sender := &recordingSender{}
	s.sender = sender
	c := &chamberRun{s: s, sender: sender, delvers: ids, chamber: s.dungeon.layout.Chambers[0]}
	walls := barriersOfKind(s, components.BarrierMysteryWall)
	require.Len(t, walls, 1, "one mystery wall")
	c.wall = walls[0]
	start := s.dungeon.roomCentre(s.dungeon.layout.Roles.Start)
	for _, id := range ids {
		at := transformOf(t, delverEntity(t, s, id))
		at.X, at.Y = start.x, start.y
	}
	return c
}

// inward is the unit step from the wall row into its host room.
func (c *chamberRun) inward() (dx, dy float64) {
	row, cells := c.chamber.WallRow, c.chamber.Cells
	if row.H == 1 {
		if row.Y > cells.Y {
			return 0, 1
		}
		return 0, -1
	}
	if row.X > cells.X {
		return 1, 0
	}
	return -1, 0
}

// standBefore stands the delver cells cells into the host room from the
// centre of the wall row's cell c.
func (c *chamberRun) standBefore(t *testing.T, delver uuid.UUID, at components.Cell, cells float64) {
	t.Helper()
	dx, dy := c.inward()
	centre, size := c.s.dungeon.cellCentre(at), c.s.dungeon.layout.CellSize
	body := transformOf(t, delverEntity(t, c.s, delver))
	body.X, body.Y = centre.x+dx*cells*size, centre.y+dy*cells*size
}

// middle is the wall row's middle cell.
func (c *chamberRun) middle() components.Cell {
	cells := cellsOf(c.chamber.WallRow)
	return cells[len(cells)/2]
}

// mysteryWallsIn is the mystery walls a frame lists.
func mysteryWallsIn(state *types.ClientGameState) []*types.BarrierState {
	return slices.DeleteFunc(slices.Clone(state.Barriers), func(b *types.BarrierState) bool {
		return b.Kind != string(components.BarrierMysteryWall)
	})
}

// FS-36KZS §C R18-R19: a mystery wall over the chamber's wall row is in no
// state until a delver's body centre comes within 2 cells of a wall cell's
// centre; from that tick it is in every member's barriers, shut, and stays
// there once they walk off.
func TestMysteryWall_DetectedWithinTwoCells_SentToEveryMember(t *testing.T) {
	c := newChamberRun(t, 7, 2)
	assert.Equal(t, cellsOf(c.chamber.WallRow), doorCellsOf(c.wall), "laid over the wall row")

	c.standBefore(t, c.delvers[0], c.middle(), 3)
	tick(c.s)
	for _, id := range c.delvers {
		assert.Empty(t, mysteryWallsIn(runState(t, c.s, id)), "3 cells off: in no state")
	}

	c.standBefore(t, c.delvers[0], c.middle(), 2)
	tick(c.s)
	for _, id := range c.delvers {
		walls := mysteryWallsIn(runState(t, c.s, id))
		require.Len(t, walls, 1, "2 cells off: in every member's state")
		assert.Equal(t, c.wall.ID, walls[0].EntityID)
		assert.False(t, walls[0].Open)
	}

	start := c.s.dungeon.roomCentre(c.s.dungeon.layout.Roles.Start)
	at := transformOf(t, delverEntity(t, c.s, c.delvers[0]))
	at.X, at.Y = start.x, start.y
	tick(c.s)
	assert.Len(t, mysteryWallsIn(runState(t, c.s, c.delvers[1])), 1, "detected for the floor's life")
}

// floorMapWalls is the shell walls of the floor map last published, as rects.
func floorMapWalls(t *testing.T, s *Session) []levelgen.Rect {
	t.Helper()
	message, ok := s.FloorMapMessage()
	require.True(t, ok)
	walls := message.Payload["walls"].([]shellWall)
	rects := make([]levelgen.Rect, len(walls))
	for i, w := range walls {
		rects[i] = levelgen.Rect{X: w.Position.X, Y: w.Position.Y, W: w.Width, H: w.Height}
	}
	return rects
}

// laidWalls is the wall entities standing, as rects: what bodies collide with.
func laidWalls(s *Session) []levelgen.Rect {
	var rects []levelgen.Rect
	for _, w := range wallStatesOf(s.EntityManager.GetAllEntities()) {
		rects = append(rects, levelgen.Rect{X: w.Position.X, Y: w.Position.Y, W: w.Width, H: w.Height})
	}
	return rects
}

// sortedRects is rects by top, then left, then size.
func sortedRects(rects []levelgen.Rect) []levelgen.Rect {
	out := slices.Clone(rects)
	slices.SortFunc(out, func(a, b levelgen.Rect) int {
		for _, d := range [4]float64{a.Y - b.Y, a.X - b.X, a.W - b.W, a.H - b.H} {
			switch {
			case d < 0:
				return -1
			case d > 0:
				return 1
			}
		}
		return 0
	})
	return out
}

// FS-36KZS §C R22: while the wall is shut the floor map leaves out the
// chamber's region, its wall row included, and sends the shell with the
// chamber left rock; collision is the carved shell (the wall entities) plus
// the shut barrier, so no body enters.
func TestFloorMap_LeavesOutAShutChamber(t *testing.T) {
	c := newChamberRun(t, 7, 1)
	d := c.s.dungeon

	regions := floorMapRegions(t, c.s)
	assert.False(t, slices.ContainsFunc(regions, func(r levelgen.Region) bool { return r.ID == c.chamber.Region }), "no chamber region")
	for _, cell := range cellsOf(c.chamber.Cells) {
		assert.False(t, cellShown(regions, cell), "chamber cell %v reads as rock", cell)
	}
	assert.NotEqual(t, sortedRects(d.layout.ShutWalls), sortedRects(d.layout.Walls), "the chamber changes the shell")
	assert.Equal(t, sortedRects(d.layout.ShutWalls), sortedRects(floorMapWalls(t, c.s)), "the shell with the chamber left rock")

	assert.Equal(t, sortedRects(d.layout.Walls), sortedRects(laidWalls(c.s)), "collision is the carved shell")
	for _, cell := range doorCellsOf(c.wall) {
		assert.False(t, c.s.navGrid.Walkable(cell.X, cell.Y), "a shut mystery wall is rock to monster paths")
	}
}

// withChest relays the run's mystery wall with a better chest standing at the
// chamber's back-row middle cell first, as slices 3 and 4 stand what a
// chamber holds before the walls are laid, and returns the chest.
func (c *chamberRun) withChest(t *testing.T) *ecs.Entity {
	t.Helper()
	d := c.s.dungeon
	c.s.EntityManager.RemoveEntity(c.wall.ID)
	back := cellsOf(c.chamber.Cells)
	row, cells := c.chamber.WallRow, c.chamber.Cells
	var at components.Cell
	switch {
	case row.H == 1 && row.Y > cells.Y:
		at = components.Cell{X: cells.X + 1, Y: cells.Y}
	case row.H == 1:
		at = components.Cell{X: cells.X + 1, Y: cells.Y + cells.H - 1}
	case row.X > cells.X:
		at = components.Cell{X: cells.X, Y: cells.Y + 1}
	default:
		at = components.Cell{X: cells.X + cells.W - 1, Y: cells.Y + 1}
	}
	require.Contains(t, back, at)
	chest := c.s.layBetterChest(d.cellCentre(at))
	c.s.layMysteryWalls(d)
	walls := barriersOfKind(c.s, components.BarrierMysteryWall)
	require.Len(t, walls, 1)
	c.wall = walls[0]
	return chest
}

// containerSent is whether the frame lists the container.
func containerSent(state *types.ClientGameState, id uuid.UUID) bool {
	return slices.ContainsFunc(state.Containers, func(cs *types.ContainerState) bool { return cs.EntityID == id })
}

// shiftTicks is a 5 s shift's ticks at 30 a second: it completes on the tick
// after 150 have counted its time.
const shiftTicks = 151

// shift stands the delver one cell before the wall row's cell at, ticks once
// so they detect it, and starts their shift.
func (c *chamberRun) shift(t *testing.T, delver uuid.UUID, at components.Cell) {
	t.Helper()
	c.standBefore(t, delver, at, 1)
	tick(c.s)
	require.NoError(t, c.s.handleInteract(delver, c.wall.ID))
	oc, ok := delverEntity(t, c.s, delver).GetComponent(ecs.ComponentTypeTimedOpen)
	require.True(t, ok, "the reach starts a shift")
	require.Equal(t, components.TimedTargetShift, oc.(*components.TimedOpenComponent).TargetKind)
	require.Equal(t, MysteryWallDuration, oc.(*components.TimedOpenComponent).Duration)
}

// FS-36KZS §C R20-R23: a 5 s shift opens the wall for good on the tick its
// time has passed, and not a tick sooner. Until then what stands in the
// chamber is sent to nobody and is no target; from then bodies and monster
// paths pass the wall, the chest is sent, and every member is sent the floor
// map again with the chamber's region and the carved shell. A reach for the
// open wall is refused quietly, door_open.
func TestMysteryWall_ShiftOpensItAfterFiveSeconds(t *testing.T) {
	c := newChamberRun(t, 7, 2)
	chest := c.withChest(t)
	d := c.s.dungeon

	c.standBefore(t, c.delvers[0], c.middle(), 1)
	tick(c.s)
	assert.False(t, containerSent(runState(t, c.s, c.delvers[0]), chest.ID), "a concealed chest is sent to nobody")
	err := c.s.handleInteract(c.delvers[0], chest.ID)
	assert.ErrorIs(t, err, ErrEntityNotFound, "a concealed chest is no target")

	c.shift(t, c.delvers[0], c.middle())
	sentBefore := map[uuid.UUID]int{}
	for _, id := range c.delvers {
		sentBefore[id] = len(floorMapsSent(c.sender, id))
	}
	for n := 1; n < shiftTicks; n++ {
		tick(c.s)
		require.False(t, barrierOpen(c.wall), "tick %d: still shifting", n)
	}
	tick(c.s)
	require.True(t, barrierOpen(c.wall), "the shift opens the wall")
	for _, cell := range doorCellsOf(c.wall) {
		assert.True(t, c.s.navGrid.Walkable(cell.X, cell.Y), "an open mystery wall is ground to monster paths")
	}
	assert.True(t, containerSent(runState(t, c.s, c.delvers[0]), chest.ID), "the chest is sent from this tick")
	regions := floorMapRegions(t, c.s)
	assert.Contains(t, regions, d.layout.Regions[c.chamber.Region-1], "the chamber's region is in")
	for _, cell := range cellsOf(c.chamber.Cells) {
		assert.True(t, cellShown(regions, cell), "chamber cell %v is ground", cell)
	}
	assert.Equal(t, sortedRects(d.layout.Walls), sortedRects(floorMapWalls(t, c.s)), "the carved shell")
	for _, id := range c.delvers {
		assert.Len(t, floorMapsSent(c.sender, id), sentBefore[id]+1, "every member is sent the map again")
	}

	require.NoError(t, c.s.handleInteract(c.delvers[0], c.wall.ID))
	reply := lastReply(t, c.sender, c.delvers[0])
	assert.Equal(t, false, reply["success"])
	assert.Equal(t, RefusalDoorOpen, reply["reason"])
	assert.False(t, delverEntity(t, c.s, c.delvers[0]).HasComponent(ecs.ComponentTypeTimedOpen), "no shift of an open wall")
}

// FS-36KZS §C R19-R20: an undetected wall is no target, refused quietly as not
// found; Far Hand works no mystery wall.
func TestMysteryWall_UndetectedIsNoTarget_FarHandNever(t *testing.T) {
	c := newChamberRun(t, 7, 1)
	c.standBefore(t, c.delvers[0], c.middle(), 1)
	err := c.s.handleInteract(c.delvers[0], c.wall.ID)
	assert.ErrorIs(t, err, ErrUndetected)
	assert.True(t, interactRefusedQuietly(err), "a quiet refusal")
	assert.False(t, delverEntity(t, c.s, c.delvers[0]).HasComponent(ecs.ComponentTypeTimedOpen))
	assert.False(t, farHandWorks(c.wall), "Far Hand works no barrier")
}

// FS-36KZS §C R20 (the FS-MQYEX rules): moving cancels a shift, and so does a
// hit; the wall stays shut.
func TestMysteryWall_ShiftCancelledByMovingOrAHit(t *testing.T) {
	t.Run("moving", func(t *testing.T) {
		c := newChamberRun(t, 7, 1)
		c.shift(t, c.delvers[0], c.middle())
		tick(c.s)
		transformOf(t, delverEntity(t, c.s, c.delvers[0])).X += 4
		tick(c.s)
		assert.False(t, delverEntity(t, c.s, c.delvers[0]).HasComponent(ecs.ComponentTypeTimedOpen), "a move cancels it")
		ticks(c.s, shiftTicks)
		assert.False(t, barrierOpen(c.wall))
	})
	t.Run("a hit", func(t *testing.T) {
		c := newChamberRun(t, 7, 1)
		c.shift(t, c.delvers[0], c.middle())
		tick(c.s)
		delver := delverEntity(t, c.s, c.delvers[0])
		c.s.hitByTrap(c.wall.ID, delver, TrapFactorDartWall)
		tick(c.s)
		assert.False(t, delver.HasComponent(ecs.ComponentTypeTimedOpen), "a hit cancels it")
		ticks(c.s, shiftTicks)
		assert.False(t, barrierOpen(c.wall))
	})
}

// FS-36KZS §C R20, Edge States: two delvers shift one wall, each on their own
// timer; the first to finish opens it once, and the other's ends that tick.
func TestMysteryWall_TwoWorkers_TheFirstToFinishOpensIt(t *testing.T) {
	c := newChamberRun(t, 7, 2)
	cells := doorCellsOf(c.wall)
	c.standBefore(t, c.delvers[0], cells[0], 1)
	c.standBefore(t, c.delvers[1], cells[len(cells)-1], 1)
	tick(c.s)
	require.NoError(t, c.s.handleInteract(c.delvers[0], c.wall.ID))
	ticks(c.s, 10)
	require.NoError(t, c.s.handleInteract(c.delvers[1], c.wall.ID))

	ticks(c.s, shiftTicks-11)
	require.False(t, barrierOpen(c.wall))
	for _, id := range c.delvers {
		require.True(t, delverEntity(t, c.s, id).HasComponent(ecs.ComponentTypeTimedOpen), "both still shift")
	}
	sent := len(floorMapsSent(c.sender, c.delvers[0]))
	tick(c.s)
	assert.True(t, barrierOpen(c.wall), "the first shift opens it")
	for _, id := range c.delvers {
		assert.False(t, delverEntity(t, c.s, id).HasComponent(ecs.ComponentTypeTimedOpen), "every shift of it ends")
	}
	assert.Len(t, floorMapsSent(c.sender, c.delvers[0]), sent+1, "opened once")
}

// FS-36KZS §C R24-R25: the host room's floor cells before each wall row, and
// every cell of each chamber, hold nothing the floor build places, a monster
// included; only the mystery wall stands there, and in an owed chamber the
// escape door or switch the floor owes (§D R27), and no wall clue points
// there. Floors 1 to 3 of many seeds,
// each asked for an owed and a reward chamber.
func TestMysteryWall_FrontAndChamberKeptClear(t *testing.T) {
	chambers := 0
	for seed := uint64(1); seed <= 30; seed++ {
		s, _ := dungeonRun(t, seed, 2, 0, askingChambers(true))
		for depth := 1; depth <= testSpireHeight; depth++ {
			if depth > 1 {
				require.NoError(t, s.stepFloor(components.StairsUp))
			}
			d := s.dungeon
			if d == nil {
				continue
			}
			kept := map[components.Cell]string{}
			for _, ch := range d.layout.Chambers {
				chambers++
				for _, c := range chamberFront(ch) {
					kept[components.Cell{X: c.X, Y: c.Y}] = "before the wall row"
					assert.True(t, d.doorway[c.Y*d.layout.Cols+c.X], "seed %d floor %d: front cell %v marked a doorway", seed, depth, c)
				}
				for _, c := range cellsOf(ch.Cells) {
					kept[c] = "in the chamber"
				}
			}
			for _, e := range s.EntityManager.GetAllEntities() {
				if systems.IsMysteryWall(e) || e.HasComponent(ecs.ComponentTypePlayer) {
					continue
				}
				tc, placed := e.GetComponent(ecs.ComponentTypeTransform)
				if !placed {
					continue
				}
				at := tc.(*components.TransformComponent)
				where, ok := kept[d.cellOf(point{at.X, at.Y})]
				// the escape door or switch the floor owes stands in its
				// chamber (FS-36KZS §D R27)
				if ok && (where != "in the chamber" || !isOwedFixture(e)) {
					t.Errorf("seed %d floor %d: entity %s with %v stands %s", seed, depth, e.ID, componentTypesOf(e), where)
				}
				// no wall clue points into a chamber (R25)
				if lc, ok := e.GetComponent(ecs.ComponentTypeLorePiece); ok && lc.(*components.LorePieceComponent).Kind == components.LoreWallClue {
					target := lc.(*components.LorePieceComponent).Target
					assert.Zero(t, kept[d.cellOf(point{target.X, target.Y})], "seed %d floor %d: a wall clue points at a chamber", seed, depth)
				}
			}
		}
	}
	require.Positive(t, chambers, "some floor held a chamber")
}

// componentTypesOf is e's component types, for a failure's message.
func componentTypesOf(e *ecs.Entity) []ecs.ComponentType {
	var out []ecs.ComponentType
	for _, c := range e.GetComponents() {
		out = append(out, (*c).Type())
	}
	return out
}

// FS-36KZS §C R25: the Cutthroats' tip reveals secret doors alone: given
// beside a mystery wall, the wall stays undetected.
func TestMysteryWall_CutthroatsTipNeverRevealsIt(t *testing.T) {
	c := newChamberRun(t, 7, 1)
	beside := c.s.dungeon.cellCentre(c.middle())
	tipper := encounterNPC{at: components.NewTransformComponent(beside.x, beside.y)}
	c.s.revealNearestSecretDoor([]encounterNPC{tipper})
	assert.False(t, detected(c.wall), "the wall stays undetected")
}

// assertShellOf checks walls are the shell of regions' cells on d's grid:
// they cover no shown cell, and cover every other cell 8-adjacent to one.
func assertShellOf(t *testing.T, d *dungeonFloor, regions []levelgen.Region, walls []levelgen.Rect, what string) {
	t.Helper()
	cols, rows, size := d.layout.Cols, d.layout.Rows, d.layout.CellSize
	shown := make([]bool, cols*rows)
	for _, r := range regions {
		for _, rect := range r.Cells {
			for _, c := range cellsOf(rect) {
				shown[c.Y*cols+c.X] = true
			}
		}
	}
	walled := make([]bool, cols*rows)
	for _, w := range walls {
		for y := int(w.Y / size); y < int((w.Y+w.H)/size); y++ {
			for x := int(w.X / size); x < int((w.X+w.W)/size); x++ {
				walled[y*cols+x] = true
			}
		}
	}
	for y := range rows {
		for x := range cols {
			near := false
			for ny := max(0, y-1); ny <= min(rows-1, y+1); ny++ {
				for nx := max(0, x-1); nx <= min(cols-1, x+1); nx++ {
					near = near || shown[ny*cols+nx]
				}
			}
			i := y*cols + x
			switch {
			case shown[i] && walled[i]:
				t.Errorf("%s: shown cell (%d, %d) is walled", what, x, y)
			case !shown[i] && near && !walled[i]:
				t.Errorf("%s: cell (%d, %d) beside the shown floor has no wall", what, x, y)
			}
		}
	}
}

// FS-36KZS §C R22-R23 with two chambers: one opened, the other shut, the
// floor map shows the opened chamber walled round as carved and the shut one
// as rock; a wall no chamber changes keeps its laid id.
func TestFloorMap_OneChamberOpenOneShut(t *testing.T) {
	for seed := uint64(1); seed <= 40; seed++ {
		s, _ := dungeonRun(t, seed, 1, 0, askingChambers(true))
		if s.dungeon == nil || len(s.dungeon.layout.Chambers) < 2 {
			continue
		}
		d := s.dungeon
		walls := barriersOfKind(s, components.BarrierMysteryWall)
		require.Len(t, walls, 2)
		assertShellOf(t, d, floorMapRegions(t, s), floorMapWalls(t, s), "both shut")

		s.openMysteryWall(walls[0])
		regions := floorMapRegions(t, s)
		opened, shut := d.layout.Chambers[0], d.layout.Chambers[1]
		if !slices.Equal(doorCellsOf(walls[0]), cellsOf(opened.WallRow)) {
			opened, shut = shut, opened
		}
		assert.Contains(t, regions, d.layout.Regions[opened.Region-1], "the opened chamber is shown")
		assert.NotContains(t, regions, d.layout.Regions[shut.Region-1], "the shut one is not")
		assertShellOf(t, d, regions, floorMapWalls(t, s), "one open")

		laid := map[levelgen.Rect]uuid.UUID{}
		for _, w := range wallStatesOf(s.EntityManager.GetAllEntities()) {
			laid[levelgen.Rect{X: w.Position.X, Y: w.Position.Y, W: w.Width, H: w.Height}] = w.EntityID
		}
		message, _ := s.FloorMapMessage()
		kept := 0
		for _, w := range message.Payload["walls"].([]shellWall) {
			if id, ok := laid[levelgen.Rect{X: w.Position.X, Y: w.Position.Y, W: w.Width, H: w.Height}]; ok {
				assert.Equal(t, id, w.EntityID, "an unchanged wall keeps its id")
				kept++
			}
		}
		assert.Positive(t, kept)
		return
	}
	t.Fatal("no seed's floor 1 held two chambers")
}

// FS-36KZS Edge States, FS-2A6D8 §A: a mystery wall is a floor entity, kept
// with its floor: going up and coming back finds the same wall, still
// detected and open, its chamber on the floor map; a shift under way is
// cancelled by the floor change.
func TestMysteryWall_KeptWithItsFloor(t *testing.T) {
	c := newChamberRun(t, 7, 1)
	c.shift(t, c.delvers[0], c.middle())
	ticks(c.s, shiftTicks)
	require.True(t, barrierOpen(c.wall))

	require.NoError(t, c.s.stepFloor(components.StairsUp))
	_, stands := c.s.EntityManager.GetEntity(c.wall.ID)
	assert.False(t, stands, "the wall left with its floor")
	require.NoError(t, c.s.changeFloor(1))

	back, stands := c.s.EntityManager.GetEntity(c.wall.ID)
	require.True(t, stands, "the same wall is back")
	assert.True(t, barrierOpen(back) && detected(back), "still detected and open")
	assert.Contains(t, floorMapRegions(t, c.s), c.s.dungeon.layout.Regions[c.chamber.Region-1], "its chamber still shown")

	t.Run("a shift under way is cancelled by the floor change", func(t *testing.T) {
		c := newChamberRun(t, 7, 1)
		c.shift(t, c.delvers[0], c.middle())
		require.NoError(t, c.s.stepFloor(components.StairsUp))
		tick(c.s)
		assert.False(t, delverEntity(t, c.s, c.delvers[0]).HasComponent(ecs.ComponentTypeTimedOpen))
		require.NoError(t, c.s.changeFloor(1))
		assert.False(t, barrierOpen(c.wall), "shut, its progress gone")
		assert.True(t, detected(c.wall), "detected still")
	})
}
