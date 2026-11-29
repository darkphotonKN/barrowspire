package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-9TR4A §A R4, R9, §D R27-R30. I-9TR4A-4.

// spareOf is the first hand-built floor, of seeds 1..300, holding a spare
// dead end whose room is shaped as shape asks and wide x deep in the Chasm's
// frame, with that dead end.
func spareOf(t *testing.T, wide, deep int, plain bool) (*Session, *dungeonFloor, levelgen.BarredRoom) {
	t.Helper()
	for seed := uint64(1); seed <= 300; seed++ {
		s, d := handBuiltFloor(t, seed)
		for _, spare := range d.layout.Spare {
			room := d.layout.Rooms[spare.Room]
			f := chasmFrameOf(room.Rect, spare.Barrier)
			if (room.Shape == levelgen.ShapeRectangle) == plain && f.wide == wide && f.deep == deep {
				return s, d, spare
			}
		}
	}
	require.Failf(t, "no spare dead end", "%d x %d, plain %v, in seeds 1..300", wide, deep, plain)
	return nil, nil, levelgen.BarredRoom{}
}

// shutPitCells is every cell under a shut pit barrier of the world.
func shutPitCells(s *Session) map[components.Cell]bool {
	cells := map[components.Cell]bool{}
	for _, p := range barriersOfKind(s, components.BarrierPit) {
		if barrierOpen(p) {
			continue
		}
		for _, c := range doorCellsOf(p) {
			cells[c] = true
		}
	}
	return cells
}

// daisWalk is the 4-neighbour walk in steps over the dais room's cells off
// its shut pits, from its apron (row v = 0, every cell of it at 0), by cell:
// the ground a body may cross to reach each.
func daisWalk(f chasmFrame, pits map[components.Cell]bool) map[components.Cell]int {
	walk := map[components.Cell]int{}
	var queue []components.Cell
	for u := range f.wide {
		walk[f.cell(u, 0)] = 0
		queue = append(queue, f.cell(u, 0))
	}
	inRoom := func(c components.Cell) bool {
		r := f.room
		return c.X >= r.X && c.X < r.X+r.W && c.Y >= r.Y && c.Y < r.Y+r.H
	}
	for len(queue) > 0 {
		c := queue[0]
		queue = queue[1:]
		for _, n := range []components.Cell{offset(c, 1, 0), offset(c, -1, 0), offset(c, 0, 1), offset(c, 0, -1)} {
			if _, seen := walk[n]; seen || !inRoom(n) || pits[n] {
				continue
			}
			walk[n] = walk[c] + 1
			queue = append(queue, n)
		}
	}
	return walk
}

// R4, R9, R27, §E R36: layDais on a hand-built plain dead end, 5 x 6 and 8 x
// 7, with no floor draw: every cell past the apron is a shut pit but a ledge
// one cell wide that leads, in a single line, from the apron down a side
// wall, along the far wall and up a spur onto the island, so the only way
// from the apron to the island is the ledge. Every other ledge cell from the
// first holds an armed, undetected spike plate. The island holds a better
// chest within Far Hand's 6 cells of the apron, and the room is the floor's
// challenge room.
func TestLayDais_HandBuiltDeadEnds_TheLedgeIsTheOnlyWayToTheIsland(t *testing.T) {
	for _, size := range [][2]int{{5, 6}, {8, 7}} {
		wide, deep := size[0], size[1]
		t.Run(map[int]string{5: "5x6", 8: "8x7"}[wide], func(t *testing.T) {
			s, d, dais := spareOf(t, wide, deep, true)

			require.NoError(t, s.layDais(d, dais))

			f := chasmFrameOf(d.layout.Rooms[dais.Room].Rect, dais.Barrier)
			pits := shutPitCells(s)
			for _, p := range barriersOfKind(s, components.BarrierPit) {
				assert.False(t, barrierOpen(p), "a pit is shut for good")
			}
			walk := daisWalk(f, pits)
			c := wide / 2
			island := f.cell(c, deep-3)
			ledgeAt := 0
			if !pits[f.cell(0, 1)] {
				assert.True(t, pits[f.cell(wide-1, 1)], "one side wall carries the ledge")
			} else {
				ledgeAt = wide - 1
				assert.False(t, pits[f.cell(wide-1, 1)], "the ledge starts on a side wall")
			}

			var ground []components.Cell
			for v := 1; v < deep; v++ {
				for u := range wide {
					if cell := f.cell(u, v); !pits[cell] {
						ground = append(ground, cell)
					}
				}
			}
			ledge := (deep - 1) + abs(c-ledgeAt) + 1
			assert.Len(t, ground, ledge+1, "past the apron only the ledge and the island stand")
			require.Contains(t, walk, island, "the island is reached")
			assert.Equal(t, len(ground), walk[island], "reached only along the ledge, every ledge cell in one line")
			steps := map[int]bool{}
			for _, cell := range ground {
				steps[walk[cell]] = true
			}
			assert.Len(t, steps, len(ground), "no two ledge cells side by side: a single line")

			traps := map[components.Cell]*ecs.Entity{}
			for _, e := range trapsOf(s) {
				traps[trapOf(e).Cell] = e
			}
			for _, cell := range ground {
				trap, spiked := traps[cell]
				if cell == island {
					assert.False(t, spiked, "the island holds no trap")
					continue
				}
				require.Equal(t, walk[cell]%2 == 1, spiked, "ledge cell %d from the apron", walk[cell])
				if spiked {
					assert.Equal(t, components.TrapSpikePlate, trapOf(trap).Kind)
					assert.True(t, trapOf(trap).Armed)
					dc, _ := trap.GetComponent(ecs.ComponentTypeDetectable)
					assert.False(t, dc.(*components.DetectableComponent).Detected, "undetected until detected")
				}
			}
			assert.Len(t, traps, (ledge+1)/2, "the spikes alone")

			challenge := challengeOf(t, s)
			assert.Equal(t, components.ChallengeDais, challenge.Kind)
			chest, ok := s.EntityManager.GetEntity(challenge.Chest)
			require.True(t, ok)
			assert.True(t, containerOf(t, chest).Better, "a reward chest")
			at := transformOf(t, chest)
			assert.Equal(t, island, d.cellOf(point{at.X, at.Y}), "on the island")
			apron := d.cellCentre(f.cell(c, 0))
			assert.LessOrEqual(t, math.Hypot(at.X-apron.x, at.Y-apron.y), 6*d.layout.CellSize, "within Far Hand's reach of the apron")
			for room := range d.layout.Rooms {
				assert.Equal(t, room == dais.Room, d.isChallengeRoom(room), "room %d", room)
			}
			assert.True(t, d.isRoleRoom(dais.Room), "the dais rolls nothing")
			_, _, keyed := d.reliquaryKey()
			assert.False(t, keyed, "a dais has no key")
			assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeChallengePiece), "no piece")
		})
	}
}

func abs(n int) int { return max(n, -n) }

// R4, R9: a shaped room, or a plain one under 5 x 6, does not fit: the fit
// never picks it, and layDais on it lays nothing and errors.
func TestLayDais_AShapedOrSmallRoom_DoesNotFit(t *testing.T) {
	for _, tt := range []struct {
		name       string
		wide, deep int
		plain      bool
	}{
		{"shaped", 6, 7, false},
		{"4 wide", 4, 6, true},
		{"5 deep", 5, 5, true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s, d, dais := spareOf(t, tt.wide, tt.deep, tt.plain)
			if picked, ok := d.daisFits(); ok {
				assert.NotEqual(t, dais.Room, picked.Room, "never picked")
			}

			assert.Error(t, s.layDais(d, dais))

			for _, kind := range []ecs.ComponentType{ecs.ComponentTypeContainer, ecs.ComponentTypeBarrier, ecs.ComponentTypeTrap, ecs.ComponentTypeChallenge} {
				assert.Empty(t, entityIDsWith(s, kind), "no %s", kind)
			}
			assert.False(t, d.isChallengeRoom(dais.Room))
			assert.Empty(t, s.objectOccupiedPlaceAreas, "its ground is not held")
		})
	}
}

// R4: what daisFits picks is a spare dead end that is an ordinary room, plain
// and at least 5 x 6, on every hand-built floor of a seed sweep; and some
// floors have one.
func TestDaisFits_APlainSpareDeadEndAtLeastFiveBySix(t *testing.T) {
	fits := 0
	for seed := uint64(1); seed <= 100; seed++ {
		_, d := handBuiltFloor(t, seed)
		dais, ok := d.daisFits()
		if !ok {
			continue
		}
		fits++
		room := d.layout.Rooms[dais.Room]
		f := chasmFrameOf(room.Rect, dais.Barrier)
		assert.Contains(t, d.layout.Spare, dais, "seed %d", seed)
		assert.Contains(t, d.ordinaryRooms(), dais.Room, "seed %d", seed)
		assert.Equal(t, levelgen.ShapeRectangle, room.Shape, "seed %d", seed)
		assert.GreaterOrEqual(t, f.wide, 5, "seed %d", seed)
		assert.GreaterOrEqual(t, f.deep, 6, "seed %d", seed)
	}
	assert.Positive(t, fits)
}

// daisRun is floor 1 of the first seeded run of delvers with a forced dais,
// with no monster, the dais's frame, its ground's walk and its chest.
func daisRun(t *testing.T, delvers int) (*Session, []uuid.UUID, chasmFrame, map[components.Cell]int, *ecs.Entity) {
	t.Helper()
	for seed := uint64(1); seed <= 60; seed++ {
		s, ids := dungeonRun(t, seed, delvers, 0, forcedChallenge(components.ChallengeDais))
		if s.dungeon == nil || soleChallenge(s.dungeon) == nil {
			continue
		}
		s.sender = &recordingSender{}
		clearMonsters(s)
		d := s.dungeon
		dais, ok := d.spareRoom(soleChallenge(d).room)
		require.True(t, ok, "seed %d: the dais is a spare dead end", seed)
		f := chasmFrameOf(d.layout.Rooms[dais.Room].Rect, dais.Barrier)
		chest, ok := s.EntityManager.GetEntity(challengeOf(t, s).Chest)
		require.True(t, ok)
		for _, id := range ids {
			farFrom(t, s, delverEntity(t, s, id))
		}
		return s, ids, f, daisWalk(f, shutPitCells(s)), chest
	}
	require.Fail(t, "no seed in 1..60 lays a dais on floor 1")
	return nil, nil, chasmFrame{}, nil, nil
}

// ledgePath is the walk from the apron cell beside the ledge to the spur, in
// walk order.
func ledgePath(f chasmFrame, walk map[components.Cell]int) []components.Cell {
	island := f.cell(f.wide/2, f.deep-3)
	path := make([]components.Cell, walk[island])
	for cell, w := range walk {
		if w > 0 && w < walk[island] {
			path[w] = cell
		}
	}
	// the apron cell the ledge leaves from
	for _, n := range []components.Cell{offset(path[1], 1, 0), offset(path[1], -1, 0), offset(path[1], 0, 1), offset(path[1], 0, -1)} {
		if w, ok := walk[n]; ok && w == 0 {
			path[0] = n
		}
	}
	return path
}

// R7, R28, User Story 17: a delver with no page walks the ledge, over its
// spikes, to the spur, and opens the chest from beside it.
func TestDais_ADelverWithNoPageWalksTheLedgeAndOpensTheChest(t *testing.T) {
	s, ids, f, walk, chest := daisRun(t, 1)
	delver := delverEntity(t, s, ids[0])
	path := ledgePath(f, walk)
	standOn(t, s, delver, path[0])

	took := walkCells(t, s, delver, path, 30*20)

	require.LessOrEqual(t, took, 30*20, "along the ledge to the spur")
	at := transformOf(t, delver)
	assert.Equal(t, path[len(path)-1], s.dungeon.cellOf(point{at.X, at.Y}), "on the spur")
	fired := 0
	for _, e := range trapsOf(s) {
		if !trapOf(e).Armed {
			fired++
		}
	}
	assert.Positive(t, fired, "the ledge's spikes fired under them")

	besideChest(t, delver, chest)
	reach(t, s, ids[0], chest.ID)
	require.NotNil(t, timedOpenOf(delver), "the chest opens to them")
	passSeconds(s, TimedOpenDuration+0.2)
	assert.True(t, openable(t, chest).HasBeenOpened)
}

// besideChest stands body a little short of chest's centre, on the spur's side
// (the cell below it, in the walk), within an interact's reach.
func besideChest(t *testing.T, body, chest *ecs.Entity) {
	t.Helper()
	at, b := transformOf(t, chest), transformOf(t, body)
	dx, dy := b.X-at.X, b.Y-at.Y
	dist := math.Hypot(dx, dy)
	b.X, b.Y = at.X+dx/dist*45, at.Y+dy/dist*45
}
