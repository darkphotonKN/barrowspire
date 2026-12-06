package levelgen

import (
	"fmt"
	"math/rand/v2"
	"slices"
)

// A mystery chamber's shape (FS-36KZS §B R10): ChamberWidth cells along its
// host room's wall by ChamberDepth deep, the row against the room its wall
// row; one shape for every chamber, so none's size tells what it holds.
const (
	ChamberWidth = 3
	ChamberDepth = 3
)

// chamberStream keys the chamber draws' source apart from the layout's own
// (R14), so asking for a chamber moves nothing else of an attempt.
const chamberStream = 0x6368616d626572 // "chamber"

/**
* Chamber is a mystery chamber (FS-36KZS §B R9-R14): a fixed-shape alcove
* carved into the rock behind one of a room's wall sections, outside the
* room's rect, joined to it only through its wall row. Not a room: it takes
* no role, no room index and rolls no contents. Its region, all its cells, is
* a corridor region after every other. Server-only, as the roles are; laying
* its mystery wall and keeping it off the floor map while shut are the floor
* build's.
**/
type Chamber struct {
	// Host is the room it opens into, as an index into the layout's Rooms.
	Host int `json:"host"`
	// Cells are its cells, the wall row among them.
	Cells CellRect `json:"cells"`
	// WallRow is its row against the host room, one cell thick.
	WallRow CellRect `json:"wall_row"`
	// Region is its corridor region id.
	Region int `json:"region"`
	// Owed says the floor owes it (the escape door's or the switch's); else
	// it is a reward chamber (R13).
	Owed bool `json:"owed"`
}

// chamberSpot is where a chamber may stand: its cells and its wall row.
type chamberSpot struct{ cells, wallRow CellRect }

/**
* carveChambers is l with the chambers asked for carved (R13-R14), the owed one
* first: each host drawn uniformly among the rooms that can take one, then its
* spot uniformly among the host's fitting spots, on a source seeded from the
* attempt's seed apart from the layout's own. Each chamber is its own corridor
* region, appended, and the shell walls are redrawn round it; ShutWalls keeps
* the shell with every chamber left rock (R15). An owed chamber no room can
* take fails the attempt; a reward chamber none can take is absent.
**/
func carveChambers(l DungeonLayout, owed, reward bool, seed uint64) (DungeonLayout, error) {
	l.ShutWalls = slices.Clone(l.Walls)
	if !owed && !reward {
		return l, nil
	}
	rng := rand.New(rand.NewPCG(splitmix64(seed^chamberStream), seed))
	if owed {
		host, spot, ok := drawChamber(l, rng)
		if !ok {
			return DungeonLayout{}, fmt.Errorf("%w: no room can take the owed chamber", errInvalidLayout)
		}
		l = carveChamber(l, host, spot, true)
	}
	if reward {
		if host, spot, ok := drawChamber(l, rng); ok {
			l = carveChamber(l, host, spot, false)
		}
	}
	return l, nil
}

// drawChamber draws a host uniformly among the rooms of l with a spot that
// fits, then one of its spots uniformly; false when no room has one.
func drawChamber(l DungeonLayout, rng *rand.Rand) (int, chamberSpot, bool) {
	var hosts []int
	var spots [][]chamberSpot
	for i := range l.Rooms {
		if s := chamberSpots(l, i); len(s) > 0 {
			hosts, spots = append(hosts, i), append(spots, s)
		}
	}
	if len(hosts) == 0 {
		return 0, chamberSpot{}, false
	}
	at := rng.IntN(len(hosts))
	return hosts[at], spots[at][rng.IntN(len(spots[at]))], true
}

// mayHostChamber reports whether room may hold a chamber (R12): never the
// start room, the stairs room or a hidden room, and none that holds one.
func (l DungeonLayout) mayHostChamber(room int) bool {
	if room == l.Roles.Start || room == l.Roles.Stairs {
		return false
	}
	return !slices.ContainsFunc(l.Hidden, func(h BarredRoom) bool { return h.Room == room }) &&
		!slices.ContainsFunc(l.Chambers, func(c Chamber) bool { return c.Host == room })
}

/**
* chamberSpots is every spot of room's where a chamber fits on l as it stands
* (R11), north side, south, west then east, each along its side: the wall row
* on the rock behind 3 of the room's floor cells in a line along a side of its
* rect, none a doorway nor a secret shortcut's mouth; the chamber's ring, one
* cell round it, inside the grid; and no walkable cell but the room's floor
* within two cells of the chamber, so the chamber and its ring are rock and
* the ring touches nothing walkable but the room's floor. None for a room
* that may not host one.
**/
func chamberSpots(l DungeonLayout, room int) []chamberSpot {
	if !l.mayHostChamber(room) {
		return nil
	}
	cols, rows := l.Cols, l.Rows
	grid := l.Grid()
	host := l.Rooms[room]
	kept := slices.Clone(host.Doorways)
	if l.Shortcut != nil {
		kept = append(kept, l.Shortcut.Mouths[:]...)
	}
	r := host.Rect
	var spots []chamberSpot
	try := func(side []Cell, s chamberSpot) {
		for _, c := range side {
			if grid[c.Y*cols+c.X] != host.Region || slices.Contains(kept, c) {
				return
			}
		}
		ring := CellRect{X: s.cells.X - 1, Y: s.cells.Y - 1, W: s.cells.W + 2, H: s.cells.H + 2}
		if ring.X < 0 || ring.Y < 0 || ring.X+ring.W > cols || ring.Y+ring.H > rows {
			return
		}
		for y := max(0, ring.Y-1); y < min(rows, ring.Y+ring.H+1); y++ {
			for x := max(0, ring.X-1); x < min(cols, ring.X+ring.W+1); x++ {
				if id := grid[y*cols+x]; id != 0 && id != host.Region {
					return
				}
			}
		}
		spots = append(spots, s)
	}
	for k := 0; k+ChamberWidth <= r.W; k++ {
		x := r.X + k
		try(lineCells(x, r.Y, 1, 0), chamberSpot{
			cells:   CellRect{X: x, Y: r.Y - ChamberDepth, W: ChamberWidth, H: ChamberDepth},
			wallRow: CellRect{X: x, Y: r.Y - 1, W: ChamberWidth, H: 1},
		})
	}
	for k := 0; k+ChamberWidth <= r.W; k++ {
		x := r.X + k
		try(lineCells(x, r.Y+r.H-1, 1, 0), chamberSpot{
			cells:   CellRect{X: x, Y: r.Y + r.H, W: ChamberWidth, H: ChamberDepth},
			wallRow: CellRect{X: x, Y: r.Y + r.H, W: ChamberWidth, H: 1},
		})
	}
	for k := 0; k+ChamberWidth <= r.H; k++ {
		y := r.Y + k
		try(lineCells(r.X, y, 0, 1), chamberSpot{
			cells:   CellRect{X: r.X - ChamberDepth, Y: y, W: ChamberDepth, H: ChamberWidth},
			wallRow: CellRect{X: r.X - 1, Y: y, W: 1, H: ChamberWidth},
		})
	}
	for k := 0; k+ChamberWidth <= r.H; k++ {
		y := r.Y + k
		try(lineCells(r.X+r.W-1, y, 0, 1), chamberSpot{
			cells:   CellRect{X: r.X + r.W, Y: y, W: ChamberDepth, H: ChamberWidth},
			wallRow: CellRect{X: r.X + r.W, Y: y, W: 1, H: ChamberWidth},
		})
	}
	return spots
}

// lineCells is the ChamberWidth cells from (x, y) a step of (dx, dy) apart.
func lineCells(x, y, dx, dy int) []Cell {
	out := make([]Cell, ChamberWidth)
	for i := range out {
		out[i] = Cell{X: x + i*dx, Y: y + i*dy}
	}
	return out
}

// carveChamber is l with a chamber at spot carved into host's wall: its own
// corridor region, the last, and the shell walls redrawn round it.
func carveChamber(l DungeonLayout, host int, spot chamberSpot, owed bool) DungeonLayout {
	open := make([]bool, l.Cols*l.Rows)
	for c, id := range l.Grid() {
		open[c] = id != 0
	}
	mask := make([]bool, len(open))
	for _, c := range rectCells(l.Cols, spot.cells) {
		open[c], mask[c] = true, true
	}
	ch := Chamber{Host: host, Cells: spot.cells, WallRow: spot.wallRow, Region: len(l.Regions) + 1, Owed: owed}
	l.Regions = append(slices.Clone(l.Regions), Region{ID: ch.Region, Kind: RegionCorridor, Cells: mergeCells(l.Cols, l.Rows, mask)})
	l.Walls = mergeWalls(l.Cols, l.Rows, shellCells(l.Cols, l.Rows, open), l.CellSize)
	l.Chambers = append(slices.Clone(l.Chambers), ch)
	return l
}
