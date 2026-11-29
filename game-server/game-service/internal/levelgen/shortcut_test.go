package levelgen

import (
	"fmt"
	"reflect"
	"slices"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// fixtureLayout reads a layout off rows of characters, one a cell: 'A', 'B',
// 'C'... are rooms 0, 1, 2... (each a full rect), '=' is corridor, anything
// else rock. The corridor cells are one region after the rooms; every room's
// doorways are its cells 4-adjacent to one, as the generator derives them.
func fixtureLayout(t *testing.T, art []string) DungeonLayout {
	t.Helper()
	rows, cols := len(art), len(art[0])
	grid := make([]int, cols*rows)
	corridor := make([]bool, cols*rows)
	rooms := 0
	for y, line := range art {
		require.Len(t, line, cols, "row %d", y)
		for x, ch := range line {
			switch {
			case ch >= 'A' && ch <= 'Z':
				grid[y*cols+x] = int(ch-'A') + 1
				rooms = max(rooms, int(ch-'A')+1)
			case ch == '=':
				corridor[y*cols+x] = true
			}
		}
	}
	l := DungeonLayout{CellSize: 80, Cols: cols, Rows: rows}
	for i := range rooms {
		mask := make([]bool, len(grid))
		for c, id := range grid {
			mask[c] = id == i+1
		}
		cells := mergeCells(cols, rows, mask)
		require.Len(t, cells, 1, "room %c is one rect", 'A'+i)
		l.Regions = append(l.Regions, Region{ID: i + 1, Kind: RegionRoom, Cells: cells})
		l.Rooms = append(l.Rooms, Room{Rect: cells[0], Region: i + 1})
	}
	l.Regions = append(l.Regions, Region{ID: rooms + 1, Kind: RegionCorridor, Cells: mergeCells(cols, rows, corridor)})
	for i := range l.Rooms {
		l.Rooms[i].Doorways = roomDoorways(cols, rows, l.Rooms[i].Rect, l.Grid(), corridor)
	}
	return l
}

// Three rooms in a row, two rock cells apart, joined below by a corridor that
// runs down to row 11: from A's top-right cell to B's top-left the walk is 27
// cells, from row 3 25, from row 4 23. B and C the same.
var longWayRound = []string{
	"....................",
	"....................",
	"..AAAA..BBBB..CCCC..",
	"..AAAA..BBBB..CCCC..",
	"..AAAA..BBBB..CCCC..",
	"..AAAA..BBBB..CCCC..",
	"...=.....=.....=....",
	"...=.....=.....=....",
	"...=.....=.....=....",
	"...=.....=.....=....",
	"...=.....=.....=....",
	"...=============....",
	"....................",
	"....................",
}

// FS-0CQS4 §E R24-R25: of the straight runs of rock between two rooms whose
// walk round is long enough, the one saving the most walk, ties by the lower
// rooms; none when the walk round is short or the rooms are passed over.
func TestFindShortcut_TakesTheRunSavingTheMostWalk(t *testing.T) {
	l := fixtureLayout(t, longWayRound)

	got, ok := findShortcut(l, nil)
	require.True(t, ok)
	assert.Equal(t, [2]int{0, 1}, got.Rooms, "A and B, before B and C's equal run")
	assert.Equal(t, []Cell{{X: 6, Y: 2}, {X: 7, Y: 2}}, got.Cells, "the top row walks 27, saves 25")
	assert.Equal(t, [2]Cell{{X: 5, Y: 2}, {X: 8, Y: 2}}, got.Mouths)

	got, ok = findShortcut(l, []int{0})
	require.True(t, ok)
	assert.Equal(t, [2]int{1, 2}, got.Rooms, "A passed over: B and C")
}

func TestFindShortcut_NoneWhenTheWalkRoundIsShortOrTheRunDoesNotFit(t *testing.T) {
	tests := []struct {
		name   string
		art    []string
		barred []int
	}{
		{"a walk round of 19", []string{
			"............",
			"............",
			"..AAAA..BBBB",
			"..AAAA..BBBB",
			"..AAAA..BBBB",
			"..AAAA..BBBB",
			"...=.....=..",
			"...=======..",
			"............",
		}, nil},
		{"both rooms passed over", longWayRound, []int{0, 1, 2}},
		{"rock four cells long", []string{
			".....................",
			".....................",
			"..AAAA....BBBB.......",
			"..AAAA....BBBB.......",
			"..AAAA....BBBB.......",
			"..AAAA....BBBB.......",
			"...=.......=.........",
			"...=.......=.........",
			"...=.......=.........",
			"...=.......=.........",
			"...=.......=.........",
			"...=========.........",
			".....................",
		}, nil},
		// only the top row walks 25 round; the stub above it would open
		// the passage sideways
		{"a corridor alongside the run", []string{
			"....................",
			"......==............",
			"..AAAA..BBBB........",
			"..AAAA..BBBB........",
			"..AAAA..BBBB........",
			"..AAAA..BBBB........",
			"...=.....=..........",
			"...=.....=..........",
			"...=.....=..........",
			"...=.....=..........",
			"...=======..........",
			"....................",
		}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, ok := findShortcut(fixtureLayout(t, tt.art), tt.barred)
			assert.False(t, ok)
		})
	}
}

// withoutShortcut is l with its secret shortcut's passage back to rock: the
// floor the rest of the layout's rules read (its walls aside).
func withoutShortcut(l DungeonLayout) DungeonLayout {
	if l.Shortcut == nil {
		return l
	}
	out := l
	out.Regions = slices.DeleteFunc(slices.Clone(l.Regions), func(r Region) bool { return r.ID == l.Shortcut.Region })
	out.Shortcut = nil
	return out
}

/**
* shortcutHolds asserts FS-0CQS4 §E R24-R26 on one layout for p, by the test's
* own walk (walkFrom) over base, the layout less the passage: none unless
* asked; asked, a passage straight and one cell wide, 1-3 long, every cell
* rock in base outside every room's rect with rock on both sides, opening
* into a floor cell of each of its two rooms at its ends, neither a doorway,
* neither room the stairs' or a hidden one, the walk round at least 24 cells
* and 4 x its length; its region the layout's last, a corridor of exactly its
* cells.
**/
func shortcutHolds(p DungeonParams, l, base DungeonLayout) error {
	sc := l.Shortcut
	if sc == nil {
		return nil
	}
	if !p.SecretShortcut {
		return fmt.Errorf("a secret shortcut on a floor that did not ask for one")
	}
	n := len(sc.Cells)
	if n < 1 || n > 3 {
		return fmt.Errorf("passage %v is %d cells long, want 1-3", sc.Cells, n)
	}
	step := Cell{X: sc.Mouths[1].X - sc.Mouths[0].X, Y: sc.Mouths[1].Y - sc.Mouths[0].Y}
	if (step.X != 0) == (step.Y != 0) || max(abs(step.X), abs(step.Y)) != n+1 {
		return fmt.Errorf("mouths %v do not face each other across %d cells", sc.Mouths, n)
	}
	dir := Cell{X: sign(step.X), Y: sign(step.Y)}
	open := openMask(base)
	grid := base.Grid()
	at := func(x, y int) int { return y*l.Cols + x }
	for i, c := range sc.Cells {
		want := Cell{X: sc.Mouths[0].X + (i+1)*dir.X, Y: sc.Mouths[0].Y + (i+1)*dir.Y}
		if c != want {
			return fmt.Errorf("passage cell %d is %v, want %v: not straight between its mouths", i, c, want)
		}
		if open[at(c.X, c.Y)] || open[at(c.X+dir.Y, c.Y+dir.X)] || open[at(c.X-dir.Y, c.Y-dir.X)] {
			return fmt.Errorf("passage cell %v or a side of it is walkable without the passage", c)
		}
		for _, room := range l.Rooms {
			if inRect(l.Cols, room.Rect, at(c.X, c.Y)) {
				return fmt.Errorf("passage cell %v is inside a room's rect", c)
			}
		}
	}
	barred := append([]BarredRoom{l.Stairs}, l.Hidden...)
	for end, room := range sc.Rooms {
		mouth := sc.Mouths[end]
		switch {
		case grid[at(mouth.X, mouth.Y)] != l.Rooms[room].Region:
			return fmt.Errorf("mouth %v is not on room %d's floor", mouth, room)
		case slices.Contains(l.Rooms[room].Doorways, mouth):
			return fmt.Errorf("mouth %v is a doorway of room %d", mouth, room)
		case slices.ContainsFunc(barred, func(b BarredRoom) bool { return b.Room == room }):
			return fmt.Errorf("room %d is behind a barrier", room)
		}
	}
	if sc.Rooms[0] >= sc.Rooms[1] {
		return fmt.Errorf("rooms %v not lower first", sc.Rooms)
	}
	walk := walkFrom(base, open, at(sc.Mouths[0].X, sc.Mouths[0].Y))[at(sc.Mouths[1].X, sc.Mouths[1].Y)]
	if walk < 24 || walk < 4*n {
		return fmt.Errorf("the walk round is %d cells for a passage of %d", walk, n)
	}
	last := l.Regions[len(l.Regions)-1]
	mask := make([]bool, l.Cols*l.Rows)
	for _, c := range sc.Cells {
		mask[at(c.X, c.Y)] = true
	}
	switch {
	case sc.Region != last.ID || last.Kind != RegionCorridor || !reflect.DeepEqual(last.Cells, mergeCells(l.Cols, l.Rows, mask)):
		return fmt.Errorf("region %d is not the last region, a corridor of the passage's cells", sc.Region)
	case !reflect.DeepEqual(sc.Segments, []SegmentCells{{Region: sc.Region, Cells: sc.Cells}}):
		return fmt.Errorf("segments %v, want the passage in its own region", sc.Segments)
	}
	return nil
}

func abs(v int) int { return max(v, -v) }
