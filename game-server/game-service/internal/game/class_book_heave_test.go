package game

import (
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2CMM §B R12, §J R52 as reconciled at wave 2, on FS-5FZ4J §C R17-R19's
// Weighted Plates. I-X2CMM-17. Heave on a vault's portcullis: FS-9TR4A §C R24,
// I-9TR4A-3.

// heaveReady stands block one cell short of target along a free axis of its
// room and the warrior behind it, level 3, on a floor's grid as a push would
// have left them. The cell the block is shoved to is target.
func heaveReady(t *testing.T, s *Session, warrior, block *ecs.Entity, target components.Cell) {
	t.Helper()
	d := s.dungeon
	room := d.layout.Rooms[d.roomAt(transformOf(t, block).X, transformOf(t, block).Y)].Rect
	inRoom := func(c components.Cell) bool {
		return c.X >= room.X && c.Y >= room.Y && c.X < room.X+room.W && c.Y < room.Y+room.H
	}
	taken := func(c components.Cell) bool {
		for _, other := range slices.Concat(piecesOfKind(s, components.SealPieceBlock), piecesOfKind(s, components.SealPiecePlate)) {
			if other.ID != block.ID && pieceOf(other).Cell == c {
				return true
			}
		}
		return false
	}
	sc, _ := warrior.GetComponent(ecs.ComponentTypeStats)
	sc.(*components.StatsComponent).Level = 3
	for _, dir := range [][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
		from, behind := offset(target, -dir[0], -dir[1]), offset(target, -2*dir[0], -2*dir[1])
		if !inRoom(from) || !inRoom(behind) || taken(from) || taken(behind) {
			continue
		}
		was := pieceOf(block).Cell
		s.navGrid.SetWalkable(was.X, was.Y, true)
		pieceOf(block).Cell = from
		standOn(t, s, block, from)
		s.navGrid.SetWalkable(from.X, from.Y, false)
		standOn(t, s, warrior, behind)
		return
	}
	require.Fail(t, "no free axis to heave the block onto the target")
}

// A level-3 warrior beside a stone block heaves it, by its entity id, onto
// the plate beyond: after the 2 s cast the block slides there (a cell at half
// the paced walk), comes to rest
// and holds the plate on the warrior's account; its 20 s cooldown runs.
func TestCastSkill_HeaveShovesABlockOntoAPlate(t *testing.T) {
	s, player, _ := platesRun(t, 7)
	plates := piecesOfKind(s, components.SealPiecePlate)
	blocks := piecesOfKind(s, components.SealPieceBlock)
	warrior := delverEntity(t, s, player)
	target := pieceOf(plates[0]).Cell
	heaveReady(t, s, warrior, blocks[0], target)

	require.NoError(t, s.castSkill(player, types.PlayerCastSkillPayload{SkillID: "heave", TargetID: blocks[0].ID.String()}))
	require.NotNil(t, bookOf(t, warrior).Casting, "a 2 s cast")
	ticks(s, castTicks(2)+castTicks(1/constants.PaceScale))

	assert.Equal(t, target, pieceOf(blocks[0]).Cell, "shoved onto the plate")
	assert.False(t, stoneOf(blocks[0]).Sliding, "come to rest")
	assert.Equal(t, warrior.ID, stoneOf(blocks[0]).PushedBy, "the warrior's shove")
	assert.True(t, pieceOf(plates[0]).Active, "the block holds the plate")
	assert.Equal(t, 20.0, bookOf(t, warrior).Cooldowns[components.PageHeave].Total, "paid for: its cooldown runs")
}

// bookPoolOf is the delver's class resource.
func bookPoolOf(t *testing.T, delver *ecs.Entity) *components.ResourceComponent {
	t.Helper()
	rc, ok := delver.GetComponent(ecs.ComponentTypeResource)
	require.True(t, ok)
	return rc.(*components.ResourceComponent)
}

// besidePortcullis stands body on a walkable cell outside the vault, off the
// portcullis's cells, within a cell and a bit of its middle.
func besidePortcullis(t *testing.T, s *Session, body, barrier *ecs.Entity) {
	t.Helper()
	d := s.dungeon
	mx, my, _ := systems.TargetMiddle(barrier)
	cells := doorCellsOf(barrier)
	pc, ok := portcullisState(barrier)
	require.True(t, ok, "a portcullis")
	for i, region := range d.region {
		c := components.Cell{X: i % d.layout.Cols, Y: i / d.layout.Cols}
		p := d.cellCentre(c)
		if region == 0 || slices.Contains(cells, c) || d.roomAt(p.x, p.y) == pc.Room {
			continue
		}
		if math.Hypot(p.x-mx, p.y-my) <= 1.2*d.layout.CellSize {
			stand(t, body, p)
			return
		}
	}
	require.Fail(t, "no cell beside the portcullis")
}

// FS-9TR4A §C R24, §E R33, R37: a level-3 warrior beside the vault's shut
// portcullis heaves it: after the 2 s cast it stands open for good, its winch
// up and no closes_in, and no window drops it; the page is paid for. A Heave
// on it again is refused portcullis_open, told, with nothing spent.
func TestCastSkill_HeaveLiftsThePortcullisForGood(t *testing.T) {
	s, _, _ := vaultRun(t, 1)
	barrier, pc := portcullisOf(t, s)
	warrior, body := placeDelverAt(t, s, "warrior", 3, 0, 0)
	besidePortcullis(t, s, body, barrier)
	heave := func() error {
		return s.castSkill(warrior, types.PlayerCastSkillPayload{SkillID: "heave", TargetID: barrier.ID.String()})
	}

	require.NoError(t, heave())
	require.NotNil(t, bookOf(t, body).Casting, "a 2 s cast")
	ticks(s, castTicks(2))

	assert.True(t, pc.Lifted, "lifted for good")
	assertPortcullis(t, s, true, "heaved")
	assert.Equal(t, 20.0, bookOf(t, body).Cooldowns[components.PageHeave].Total, "paid for")
	passSeconds(s, WinchWindow+1)
	assertPortcullis(t, s, true, "no window drops it")

	delete(bookOf(t, body).Cooldowns, components.PageHeave)
	stamina := bookPoolOf(t, body).Current
	require.NoError(t, heave())
	ticks(s, castTicks(2))

	assert.NotContains(t, bookOf(t, body).Cooldowns, components.PageHeave, "nothing spent")
	assert.Equal(t, stamina, bookPoolOf(t, body).Current, "nothing spent")
	reply := lastReply(t, s.sender.(*recordingSender), warrior)
	assert.Equal(t, false, reply["success"])
	assert.Equal(t, RefusalPortcullisOpen, reply["reason"])
}
