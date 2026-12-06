package levelgen

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// chamberFixture is art read by fixtureLayout with no room holding the start
// or the stairs, so every room may host a chamber.
func chamberFixture(t *testing.T, art []string) DungeonLayout {
	t.Helper()
	l := fixtureLayout(t, art)
	l.Roles = Roles{Start: noRoom, Stairs: noRoom}
	l.Stairs.Room = noRoom
	return l
}

// One room against the grid's top, left and bottom: only its east side has
// the rock a chamber and its ring need.
var roomWithRockEast = []string{
	"............",
	".AAA........",
	".AAA........",
	".AAA........",
	"............",
	"............",
	"............",
}

// FS-36KZS §B R9-R11, R14: asked for an owed chamber, the generator carves a
// 3 x 3 region into the rock east of the room, its west row, the wall row,
// against 3 of the room's floor cells, the layout's last region.
func TestCarveChambers_OwedChamberBehindTheOnlyFittingWall(t *testing.T) {
	l := chamberFixture(t, roomWithRockEast)
	before := len(l.Regions)

	got, err := carveChambers(l, true, false, 1)

	require.NoError(t, err)
	require.Len(t, got.Chambers, 1)
	ch := got.Chambers[0]
	assert.Equal(t, Chamber{
		Host:    0,
		Cells:   CellRect{X: 4, Y: 1, W: ChamberWidth, H: ChamberDepth},
		WallRow: CellRect{X: 4, Y: 1, W: 1, H: ChamberWidth},
		Region:  before + 1,
		Owed:    true,
	}, ch)
	require.Len(t, got.Regions, before+1)
	assert.Equal(t, Region{ID: before + 1, Kind: RegionCorridor, Cells: []CellRect{ch.Cells}}, got.Regions[before])
}

// R11-R13: no room may take a chamber when the only fitting wall belongs to
// the start, the stairs or a hidden room, when the room already holds one,
// or when a corridor comes within two cells of the chamber or opens at its
// wall; then an owed chamber fails the attempt and a reward chamber is absent.
func TestCarveChambers_NoRoomCanTakeOne(t *testing.T) {
	tests := []struct {
		name   string
		art    []string
		mutate func(l *DungeonLayout)
	}{
		{"the start room", roomWithRockEast, func(l *DungeonLayout) { l.Roles.Start = 0 }},
		{"the stairs room", roomWithRockEast, func(l *DungeonLayout) { l.Roles.Stairs = 0 }},
		{"a hidden room", roomWithRockEast, func(l *DungeonLayout) { l.Hidden = []BarredRoom{{Room: 0}} }},
		{"a room holding one", roomWithRockEast, func(l *DungeonLayout) { l.Chambers = []Chamber{{Host: 0}} }},
		{"a corridor beside the ring", []string{
			"............",
			".AAA........",
			".AAA........",
			".AAA........",
			"........==..",
			"........==..",
			"............",
		}, func(*DungeonLayout) {}},
		{"a doorway on the wall", []string{
			"............",
			".AAA........",
			".AAA==......",
			".AAA==......",
			"............",
			"............",
			"............",
		}, func(*DungeonLayout) {}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			l := chamberFixture(t, tt.art)
			tt.mutate(&l)

			_, err := carveChambers(l, true, false, 1)
			assert.ErrorIs(t, err, errInvalidLayout, "owed")

			got, err := carveChambers(l, false, true, 1)
			require.NoError(t, err, "reward")
			assert.Equal(t, l.Chambers, got.Chambers, "reward: none carved")
		})
	}
}

// Two rooms, each with rock enough on one side for a chamber and its ring.
var twoRoomsWithRock = []string{
	"....................",
	".AAA..........BBB...",
	".AAA..........BBB...",
	".AAA..........BBB...",
	"....................",
	"....................",
	"....................",
}

// FS-36KZS §B R13, R16: a floor holds at most one reward chamber, so a layout
// with two, each in a room that may take it, fails validation and the test's
// own reading alike; with only the first, both pass.
func TestCheckChambers_TwoRewardChambersFail(t *testing.T) {
	p := DungeonParams{RewardChamber: true}
	one, err := carveChambers(chamberFixture(t, twoRoomsWithRock), false, true, 1)
	require.NoError(t, err)
	require.Len(t, one.Chambers, 1)
	require.NoError(t, checkChambers(p, one), "one reward chamber")
	require.NoError(t, chambersHold(p, one), "one reward chamber")

	two, err := carveChambers(one, false, true, 2)
	require.NoError(t, err)
	require.Len(t, two.Chambers, 2)
	require.NotEqual(t, two.Chambers[0].Host, two.Chambers[1].Host)

	assert.ErrorContains(t, checkChambers(p, two), "2 reward chambers", "validation")
	assert.ErrorContains(t, chambersHold(p, two), "2 reward chambers", "test reader")
}

/**
* FS-36KZS §B R9-R16, the 1 000-seed property test: asked for an owed
* chamber, every floor has exactly one, and a reward chamber when asked has
* one or none, each meeting R9-R14 by the test's own reading (chamberHolds);
* the stairs and hidden rooms stay dead ends behind their barriers with the
* chambers carved; the carved walls are the shell of the floor with them; and
* on seeds where the same attempt passes with and without, the layout less
* its chambers is the layout asked for none, its shell walls the shut ones.
* A layout asked for none is pinned to the one before chambers by
* TestGenerateDungeon_NoChamber_EverySeedAsBefore.
**/
func TestGenerateDungeon_Chambers_EverySeed(t *testing.T) {
	floor := func(hidden int, shortcut, owed, reward bool) DungeonParams {
		p := DungeonFloor1Params
		p.HiddenRooms, p.SecretShortcut = hidden, shortcut
		p.OwedChamber, p.RewardChamber = owed, reward
		return p
	}
	for _, f := range []sealedFloor{
		{"an owed chamber", floor(0, false, true, false)},
		{"one hidden room, owed and reward", floor(1, false, true, true)},
		{"two hidden rooms, the key's, a secret shortcut, owed and reward", floor(3, true, true, true)},
		{"a reward chamber alone", floor(0, false, false, true)},
	} {
		t.Run(f.name, func(t *testing.T) {
			t.Parallel()
			chambersEverySeed(t, f.p)
		})
	}
}

/**
* FS-36KZS §B R16: asked for no chamber, every one of 1 000 seeds' layouts is
* the one before chambers, on every floor the sealed-floor property test
* sweeps. The golden holds a digest of each floor's 1 000 layouts as JSON,
* cut from the generator before chambers; the escape roles' retirement
* (I-36KZS-3) moves seeded floors and re-cuts it with -update.
**/
func TestGenerateDungeon_NoChamber_EverySeedAsBefore(t *testing.T) {
	const seeds = 1000
	floors := sealedFloors()
	digests := make([]string, len(floors))
	var wg sync.WaitGroup
	for i, f := range floors {
		wg.Add(1)
		go func() {
			defer wg.Done()
			h := sha256.New()
			for seed := uint64(0); seed < seeds; seed++ {
				l, err := GenerateDungeon(f.p, seed)
				if err != nil {
					t.Errorf("%s, seed %d: %v", f.name, seed, err)
					return
				}
				b, err := json.Marshal(l)
				if err != nil {
					t.Errorf("%s, seed %d: marshal: %v", f.name, seed, err)
					return
				}
				h.Write(append(b, '\n'))
			}
			digests[i] = fmt.Sprintf("%x  %s\n", h.Sum(nil), f.name)
		}()
	}
	wg.Wait()
	got := []byte(strings.Join(digests, ""))
	path := filepath.Join("testdata", "dungeon_no_chamber_1000_seeds.golden")

	if *update {
		require.NoError(t, os.WriteFile(path, got, 0o644), "write golden")
	}
	want, err := os.ReadFile(path)
	require.NoError(t, err, "read golden (run with -update to create it)")
	assert.Equal(t, string(want), string(got), "a floor asked for no chamber moved (run with -update if intended)")
}

func chambersEverySeed(t *testing.T, p DungeonParams) {
	const seeds = 1000
	none := p
	none.OwedChamber, none.RewardChamber = false, false
	rewards, compared := 0, 0
	for seed := uint64(0); seed < seeds; seed++ {
		l, err := GenerateDungeon(p, seed)
		require.NoError(t, err, "seed %d", seed)
		fail := func(err error) {
			t.Helper()
			t.Fatalf("seed %d: %v\n%s", seed, err, renderDungeonASCII(l))
		}
		// GenerateDungeon returns only a layout validateDungeon passed; the
		// checks below are the test's own reading
		if err := chambersHold(p, l); err != nil {
			fail(err)
		}
		if err := cutOff(l, openMask(l), append([]BarredRoom{l.Stairs}, l.Hidden...)); err != nil {
			fail(fmt.Errorf("with the chambers carved: %w", err))
		}
		if !slices.Equal(wallCover(t, l), shellCover(l)) {
			fail(fmt.Errorf("the walls are not the shell of the floor with its chambers carved"))
		}
		if len(l.Chambers) > 0 && !l.Chambers[len(l.Chambers)-1].Owed {
			rewards++
		}

		b, err := GenerateDungeon(none, seed)
		require.NoError(t, err, "seed %d asked for no chamber", seed)
		switch {
		case l.Attempt < b.Attempt:
			fail(fmt.Errorf("attempt %d passes with a chamber, the first without is %d", l.Attempt, b.Attempt))
		case l.Attempt == b.Attempt:
			compared++
			if !reflect.DeepEqual(withoutChambers(l), b) {
				fail(fmt.Errorf("less its chambers, the layout is not the one asked for none"))
			}
		}
	}
	if compared*10 < seeds*9 {
		t.Errorf("only %d of %d seeds pass on the same attempt with and without a chamber", compared, seeds)
	}
	if p.RewardChamber && rewards*2 < seeds {
		t.Errorf("%d of %d floors asked for a reward chamber have one, want most", rewards, seeds)
	}
	t.Logf("%d seeds: %d reward chambers, %d compared with the layout asked for none", seeds, rewards, compared)
}

// shellCover is 1 on every shell cell of l's walkable cells, 0 elsewhere.
func shellCover(l DungeonLayout) []int {
	cover := make([]int, l.Cols*l.Rows)
	for c, s := range shellMask(l, openMask(l)) {
		if s {
			cover[c] = 1
		}
	}
	return cover
}

// withoutChambers is l with every mystery chamber left rock: their regions
// dropped, its walls the shut shell.
func withoutChambers(l DungeonLayout) DungeonLayout {
	if len(l.Chambers) == 0 {
		return l
	}
	out := l
	out.Regions = slices.DeleteFunc(slices.Clone(l.Regions), func(r Region) bool {
		return slices.ContainsFunc(l.Chambers, func(c Chamber) bool { return c.Region == r.ID })
	})
	out.Chambers, out.Walls = nil, l.ShutWalls
	return out
}

// chambersHold asserts R9-R14 on l's chambers for p: exactly one owed
// chamber when asked, first, at most one reward chamber when asked, none
// otherwise, no two in a room, and each as chamberHolds reads it.
func chambersHold(p DungeonParams, l DungeonLayout) error {
	owed, reward := 0, 0
	for i, ch := range l.Chambers {
		switch {
		case ch.Owed && i > 0:
			return fmt.Errorf("owed chamber %d is not the first", i)
		case ch.Owed:
			owed++
		default:
			reward++
		}
		if slices.ContainsFunc(l.Chambers[:i], func(o Chamber) bool { return o.Host == ch.Host }) {
			return fmt.Errorf("room %d hosts two chambers", ch.Host)
		}
		others := l
		others.Regions = slices.DeleteFunc(slices.Clone(l.Regions), func(r Region) bool { return r.ID == ch.Region })
		if err := chamberHolds(l, others, ch, len(l.Regions)-len(l.Chambers)+i+1); err != nil {
			return fmt.Errorf("chamber %d: %w", i, err)
		}
	}
	switch {
	case p.OwedChamber && owed != 1, !p.OwedChamber && owed != 0:
		return fmt.Errorf("%d owed chambers, asked for %v", owed, p.OwedChamber)
	case !p.RewardChamber && reward != 0:
		return fmt.Errorf("%d reward chambers, none asked for", reward)
	case reward > 1:
		return fmt.Errorf("%d reward chambers, asked for one", reward)
	}
	return nil
}

/**
* chamberHolds asserts R9-R14 on one chamber of l, others the floor with the
* rest of the chambers but this one: a 3 x 3 rect, its wall row a side of it
* one cell thick, the 3 cells before the wall row the host room's floor on
* its rect's edge, none a doorway nor a shortcut mouth; the host neither the
* start, the stairs nor a hidden room; its ring inside the grid and every
* walkable cell of others within two cells of it the host's floor; its region
* the wantRegion-th, a corridor of exactly its cells.
**/
func chamberHolds(l, others DungeonLayout, ch Chamber, wantRegion int) error {
	if ch.Host < 0 || ch.Host >= len(l.Rooms) {
		return fmt.Errorf("host %d is not a room", ch.Host)
	}
	host := l.Rooms[ch.Host]
	switch {
	case ch.Host == l.Roles.Start, ch.Host == l.Roles.Stairs,
		slices.ContainsFunc(l.Hidden, func(h BarredRoom) bool { return h.Room == ch.Host }):
		return fmt.Errorf("host %d is the start, the stairs or a hidden room", ch.Host)
	case min(ch.Cells.W, ch.Cells.H) != min(ChamberWidth, ChamberDepth) || max(ch.Cells.W, ch.Cells.H) != max(ChamberWidth, ChamberDepth):
		return fmt.Errorf("cells %+v are not %d x %d", ch.Cells, ChamberWidth, ChamberDepth)
	}
	c, w := ch.Cells, ch.WallRow
	var step Cell // from the wall row toward the host
	switch {
	case w.H == 1 && w.W == ChamberWidth && w.X == c.X && c.W == ChamberWidth && w.Y == c.Y:
		step = Cell{Y: -1}
	case w.H == 1 && w.W == ChamberWidth && w.X == c.X && c.W == ChamberWidth && w.Y == c.Y+c.H-1:
		step = Cell{Y: 1}
	case w.W == 1 && w.H == ChamberWidth && w.Y == c.Y && c.H == ChamberWidth && w.X == c.X:
		step = Cell{X: -1}
	case w.W == 1 && w.H == ChamberWidth && w.Y == c.Y && c.H == ChamberWidth && w.X == c.X+c.W-1:
		step = Cell{X: 1}
	default:
		return fmt.Errorf("wall row %+v is not a long side of %+v", w, c)
	}
	grid := others.Grid()
	for _, wc := range rectCells(l.Cols, w) {
		front := Cell{X: wc%l.Cols + step.X, Y: wc/l.Cols + step.Y}
		at := front.Y*l.Cols + front.X
		switch {
		case grid[at] != host.Region || !inRect(l.Cols, host.Rect, at) || inRect(l.Cols, host.Rect, wc):
			return fmt.Errorf("wall row cell (%d, %d) is not rock behind host %d's floor at its rect's edge", wc%l.Cols, wc/l.Cols, ch.Host)
		case slices.Contains(host.Doorways, front):
			return fmt.Errorf("the wall stands before doorway %v", front)
		case l.Shortcut != nil && slices.Contains(l.Shortcut.Mouths[:], front):
			return fmt.Errorf("the wall stands before shortcut mouth %v", front)
		}
	}
	if c.X < 1 || c.Y < 1 || c.X+c.W+1 > l.Cols || c.Y+c.H+1 > l.Rows {
		return fmt.Errorf("the ring round %+v leaves the grid", c)
	}
	for y := max(0, c.Y-2); y < min(l.Rows, c.Y+c.H+2); y++ {
		for x := max(0, c.X-2); x < min(l.Cols, c.X+c.W+2); x++ {
			if id := grid[y*l.Cols+x]; id != 0 && id != host.Region {
				return fmt.Errorf("cell (%d, %d) of region %d is within two cells of the chamber", x, y, id)
			}
		}
	}
	if wantRegion < 1 || wantRegion > len(l.Regions) {
		return fmt.Errorf("region %d is not a region", wantRegion)
	}
	if reg := l.Regions[wantRegion-1]; ch.Region != wantRegion || reg.ID != wantRegion || reg.Kind != RegionCorridor ||
		!reflect.DeepEqual(reg.Cells, []CellRect{c}) {
		return fmt.Errorf("region %d is not the %d-th region, a corridor of exactly the chamber", ch.Region, wantRegion)
	}
	return nil
}
