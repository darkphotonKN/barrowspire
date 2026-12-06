package levelgen

import "slices"

// A secret shortcut's bounds (FS-0CQS4 §E R24-R25): its passage is 1 to
// SecretShortcutMaxRockCells rock cells long, and the walk between its two
// mouths without it is at least SecretShortcutMinWalkCells and at least
// SecretShortcutWalkFactor x its length.
const (
	SecretShortcutMaxRockCells = 3
	SecretShortcutMinWalkCells = 24
	SecretShortcutWalkFactor   = 4
)

/**
* Shortcut is a floor's secret shortcut (FS-0CQS4 §E R24): a straight passage
* one cell wide, carved through rock between a floor cell of each of two rooms,
* its own corridor region. The rooms were already joined by the corridors, so
* it only saves walking (R26). Server-only, as the hidden rooms are; laying
* its barrier and keeping it off the floor map while shut are the floor
* build's.
**/
type Shortcut struct {
	// Rooms are the two rooms it joins, as indices into the layout's Rooms,
	// the lower first.
	Rooms [2]int `json:"rooms"`
	// Cells are the passage's cells, from the lower room's end (row by row
	// for a passage across a column, column by column along a row).
	Cells []Cell `json:"cells"`
	// Mouths are the room floor cells the passage opens into, Rooms[0]'s
	// beside Cells' first and Rooms[1]'s beside its last. Neither is a doorway.
	Mouths [2]Cell `json:"mouths"`
	// Region is the passage's corridor region id, the last before any chamber.
	Region int `json:"region"`
	// Segments are its cells by the corridor segment holding them: one, its
	// own region, as a barrier's BarrierSegments name them.
	Segments []SegmentCells `json:"segments"`
}

// barredRooms is every room behind a barrier: the stairs room and the hidden
// rooms, which a secret shortcut never joins (R26).
func (l DungeonLayout) barredRooms() []int {
	barred := []int{l.Stairs.Room}
	for _, h := range l.Hidden {
		barred = append(barred, h.Room)
	}
	return barred
}

/**
* findShortcut is the secret shortcut l's walkable cells allow (FS-0CQS4 §E
* R24-R25): of every straight run of rock east or south from a room's floor
* cell to another room's, 1 to SecretShortcutMaxRockCells long, each run cell
* outside every room's rect with rock on both its sides, neither end cell a
* doorway nor in a barred room, the ones whose walk between the end cells over
* l's walkable cells is at least SecretShortcutMinWalkCells and
* SecretShortcutWalkFactor x the run's length; of those the one saving the
* most walk (walk less length), ties by the lower rooms, then the first found
* in row order. Deterministic, so a seeded layout moves only by whether it was
* asked. False with no candidate. Region and Segments are left to the carve.
**/
func findShortcut(l DungeonLayout, barred []int) (Shortcut, bool) {
	cols, rows := l.Cols, l.Rows
	grid := l.Grid()
	walkable := make([]bool, len(grid))
	for c, id := range grid {
		walkable[c] = id != 0
	}
	doorway := make([]bool, len(grid))
	inRects := make([]bool, len(grid))
	for _, room := range l.Rooms {
		for _, d := range room.Doorways {
			doorway[d.Y*cols+d.X] = true
		}
		for _, c := range rectCells(cols, room.Rect) {
			inRects[c] = true
		}
	}
	// roomOf is the room whose floor holds cell c, -1 for none
	roomOf := func(c int) int {
		if id := grid[c]; id >= 1 && id <= len(l.Rooms) && !slices.Contains(barred, id-1) {
			return id - 1
		}
		return -1
	}
	rock := func(x, y int) bool { return x >= 0 && y >= 0 && x < cols && y < rows && !walkable[y*cols+x] }

	walks := map[int][]int{}
	var best Shortcut
	bestSaving, found := 0, false
	for from := range grid {
		a := roomOf(from)
		if a < 0 || doorway[from] {
			continue
		}
		fx, fy := from%cols, from/cols
		for _, dir := range [2]Cell{{X: 1}, {Y: 1}} {
			var cells []Cell
			for k := 1; k <= SecretShortcutMaxRockCells+1; k++ {
				x, y := fx+k*dir.X, fy+k*dir.Y
				if x >= cols || y >= rows {
					break
				}
				c := y*cols + x
				if walkable[c] {
					b := roomOf(c)
					if len(cells) == 0 || b < 0 || b == a || doorway[c] {
						break
					}
					if _, ok := walks[from]; !ok {
						walks[from] = walkDistances(cols, rows, walkable, from)
					}
					walk := walks[from][c]
					if walk < SecretShortcutMinWalkCells || walk < SecretShortcutWalkFactor*len(cells) {
						break
					}
					pair := [2]int{min(a, b), max(a, b)}
					saving := walk - len(cells)
					if !found || saving > bestSaving || (saving == bestSaving && lowerPair(pair, best.Rooms)) {
						best, bestSaving, found = shortcutOf(a, b, cells, Cell{X: fx, Y: fy}, Cell{X: x, Y: y}), saving, true
					}
					break
				}
				// rock: outside every room's rect, with rock on both sides
				// so the passage opens into its two rooms and nothing else
				if k > SecretShortcutMaxRockCells || inRects[c] || !rock(x+dir.Y, y+dir.X) || !rock(x-dir.Y, y-dir.X) {
					break
				}
				cells = append(cells, Cell{X: x, Y: y})
			}
		}
	}
	return best, found
}

// shortcutOf is the shortcut through cells from room a's mouth to room b's,
// its rooms, cells and mouths ordered lower room first.
func shortcutOf(a, b int, cells []Cell, mouthA, mouthB Cell) Shortcut {
	if a > b {
		cells = slices.Clone(cells)
		slices.Reverse(cells)
		return Shortcut{Rooms: [2]int{b, a}, Cells: cells, Mouths: [2]Cell{mouthB, mouthA}}
	}
	return Shortcut{Rooms: [2]int{a, b}, Cells: slices.Clone(cells), Mouths: [2]Cell{mouthA, mouthB}}
}

// lowerPair is whether room pair p comes before q.
func lowerPair(p, q [2]int) bool { return p[0] < q[0] || (p[0] == q[0] && p[1] < q[1]) }

// carveShortcut is l with sc's passage carved on open: its own corridor
// region, the last, and the shell walls redrawn round it. Nothing else moves:
// the doorways, distances and barred rooms are the floor's without it.
func carveShortcut(l DungeonLayout, open []bool, sc Shortcut) DungeonLayout {
	mask := make([]bool, len(open))
	for _, c := range sc.Cells {
		open[c.Y*l.Cols+c.X] = true
		mask[c.Y*l.Cols+c.X] = true
	}
	sc.Region = len(l.Regions) + 1
	sc.Segments = []SegmentCells{{Region: sc.Region, Cells: slices.Clone(sc.Cells)}}
	l.Regions = append(slices.Clone(l.Regions), Region{ID: sc.Region, Kind: RegionCorridor, Cells: mergeCells(l.Cols, l.Rows, mask)})
	l.Walls = mergeWalls(l.Cols, l.Rows, shellCells(l.Cols, l.Rows, open), l.CellSize)
	l.Shortcut = &sc
	return l
}
