package game

import (
	"fmt"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* Mystery walls (FS-36KZS §C R18-R25). A mystery wall is a shut barrier over a
* mystery chamber's wall row, the alcove the layout carved behind one of a
* room's wall sections: rock to bodies and monster paths while shut, kept off
* the wire until a delver comes within 2 cells of it (detection, R19), and
* opened for good by the first 5 s timed interact to complete (R20). Until it
* opens, everything standing in its chamber is concealed by it (R21), and the
* floor map leaves out the chamber's region and sends the shell with the
* chamber left rock (R22); its opening sends every member the floor map again
* (R23). It is a mechanic beside the corridor secret door, not one of them: no
* book page, the Cutthroats' tip or a wall clue touches it (R25).
**/

// MysteryWallDuration is the seconds of simulation time a mystery wall's timed
// interact takes. FS-36KZS §C R20.
const MysteryWallDuration = 5.0

/**
* layMysteryWalls stands each of the floor's chambers' mystery wall over its
* wall row, shut and undetected, detected from the wall cells' centres at the
* detection radius secret doors use (not a hidden cache's sensing), and
* conceals everything standing in the chamber by it (FS-36KZS §C R18-R21). The
* floor build calls it after anything laid in a chamber and before the
* containers.
**/
func (s *Session) layMysteryWalls(d *dungeonFloor) {
	size := d.layout.CellSize
	for _, ch := range d.layout.Chambers {
		wall := s.layBarrier(d, components.BarrierMysteryWall, ch.WallRow)
		cells := cellsOf(ch.WallRow)
		spots := make([]components.Spot, len(cells))
		for i, c := range cells {
			spots[i] = spotAt(c, size)
		}
		wall.AddComponent(&components.DetectableComponent{Spots: spots})
		s.concealInChamber(d, ch, wall.ID)
	}
}

// concealInChamber marks everything placed in ch, bodies of delvers aside, as
// hidden by its wall (FS-36KZS §C R21).
func (s *Session) concealInChamber(d *dungeonFloor, ch levelgen.Chamber, wall uuid.UUID) {
	for _, e := range s.EntityManager.GetAllEntities() {
		tc, placed := e.GetComponent(ecs.ComponentTypeTransform)
		if !placed || e.HasComponent(ecs.ComponentTypePlayer) || e.HasComponent(ecs.ComponentTypeBarrier) {
			continue
		}
		if at := tc.(*components.TransformComponent); d.regionAt(at.X, at.Y) == ch.Region {
			e.AddComponent(&components.ConcealedComponent{By: wall})
		}
	}
}

/**
* reachMysteryWall answers a delver's interact on a detected mystery wall, in
* reach: a shut one starts their 5 s shift, a timed interact on the FS-MQYEX
* rules; an open one is refused quietly, door_open, as an open secret door is.
* (An undetected one is no target: interactFrom finds it not found.) FS-36KZS
* §C R20.
**/
func (s *Session) reachMysteryWall(playerID uuid.UUID, delver, wall *ecs.Entity) error {
	if barrierOpen(wall) {
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the wall stands open", RefusalDoorOpen, nil)
		return nil
	}
	systems.NewTimedOpenSystem(s.EntityManager).Start(delver, wall.ID, components.TimedTargetShift, MysteryWallDuration)
	return nil
}

// openMysteryWall opens a mystery wall for everyone, for the floor's life, on
// the tick its first shift completes, as a secret door opens (FS-36KZS §C
// R23): its chamber's contents are sent and the floor map is sent again, now
// with the chamber's region and the carved shell.
func (s *Session) openMysteryWall(wall *ecs.Entity) {
	if !systems.IsMysteryWall(wall) || barrierOpen(wall) {
		return
	}
	s.openHiding(wall)
}

// chamberFront is the host room's floor cells before ch's wall row, one a wall
// cell: kept clear as a doorway is, so nothing laid blocks the wall
// (FS-36KZS §C R24).
func chamberFront(ch levelgen.Chamber) []levelgen.Cell {
	row, cells := ch.WallRow, ch.Cells
	dx, dy := 0, 0
	switch {
	case row.H == 1 && row.Y > cells.Y:
		dy = 1
	case row.H == 1:
		dy = -1
	case row.X > cells.X:
		dx = 1
	default:
		dx = -1
	}
	front := make([]levelgen.Cell, 0, row.W*row.H)
	for _, c := range cellsOf(row) {
		front = append(front, levelgen.Cell{X: c.X + dx, Y: c.Y + dy})
	}
	return front
}

// isChamberRegion is whether region is one of the floor's mystery chambers:
// no placement of the floor's rolls stands in one (FS-36KZS §C R24).
func (d *dungeonFloor) isChamberRegion(region int) bool {
	return slices.ContainsFunc(d.layout.Chambers, func(ch levelgen.Chamber) bool { return ch.Region == region })
}

// hostsChamber is whether room is a mystery chamber's host.
func (d *dungeonFloor) hostsChamber(room int) bool {
	return slices.ContainsFunc(d.layout.Chambers, func(ch levelgen.Chamber) bool { return ch.Host == room })
}

// shutChambers is the floor's chambers whose mystery wall stands shut: a wall
// is its chamber's when it stands on the chamber's wall row.
func (d *dungeonFloor) shutChambers(entities []*ecs.Entity) []levelgen.Chamber {
	if len(d.layout.Chambers) == 0 {
		return nil
	}
	open := map[components.Cell]bool{}
	for _, e := range entities {
		if systems.IsMysteryWall(e) && barrierOpen(e) {
			for _, c := range doorCells(e) {
				open[c] = true
			}
		}
	}
	var shut []levelgen.Chamber
	for _, ch := range d.layout.Chambers {
		if !open[components.Cell{X: ch.WallRow.X, Y: ch.WallRow.Y}] {
			shut = append(shut, ch)
		}
	}
	return shut
}

/**
* shownWalls is the floor map's shell walls (FS-36KZS §C R22): laid, the wall
* entities bodies collide with (the carved shell), while no chamber of the
* floor stands shut; with one shut, the shell of the floor with every shut
* chamber left rock, so no wall outlines it and none is missing at its wall
* row. A wall the same as a laid one keeps the laid one's id, so the client
* redraws only what changed; any other's id is named from floor (the floor's
* own namespace) and its rect, the same on every send.
**/
func (d *dungeonFloor) shownWalls(floor uuid.UUID, laid []*types.WallState, shut []levelgen.Chamber) []*types.WallState {
	if len(shut) == 0 {
		return laid
	}
	l := d.layout
	open := make([]bool, len(d.region))
	for c, region := range d.region {
		open[c] = region != 0
	}
	for _, ch := range shut {
		for _, c := range cellsOf(ch.Cells) {
			open[c.Y*l.Cols+c.X] = false
		}
	}
	ids := make(map[levelgen.Rect]uuid.UUID, len(laid))
	for _, w := range laid {
		ids[levelgen.Rect{X: w.Position.X, Y: w.Position.Y, W: w.Width, H: w.Height}] = w.EntityID
	}
	rects := shellRects(l.Cols, l.Rows, open, l.CellSize)
	walls := make([]*types.WallState, len(rects))
	for i, r := range rects {
		id, same := ids[r]
		if !same {
			id = uuid.NewSHA1(floor, fmt.Appendf(nil, "shut shell %v %v %v %v", r.X, r.Y, r.W, r.H))
		}
		walls[i] = &types.WallState{EntityID: id, Position: &types.Position{X: r.X, Y: r.Y}, Width: r.W, Height: r.H}
	}
	return walls
}

/**
* shellRects is the shell of a cols x rows grid's open cells, every closed
* cell 8-adjacent to an open one, merged into rects in px as the generator
* merges its own (levelgen's shellCells and mergeWalls): each row splits into
* runs, a run the same as one in the row above extends that rect down, and
* the rects come by top, then left. The same grid gives the generator's rects.
**/
func shellRects(cols, rows int, open []bool, size float64) []levelgen.Rect {
	shell := func(x, y int) bool {
		if open[y*cols+x] {
			return false
		}
		for ny := max(0, y-1); ny <= min(rows-1, y+1); ny++ {
			for nx := max(0, x-1); nx <= min(cols-1, x+1); nx++ {
				if open[ny*cols+nx] {
					return true
				}
			}
		}
		return false
	}
	type run struct{ x0, x1, y0 int }
	var cells []levelgen.CellRect
	closeRun := func(r run, y int) {
		cells = append(cells, levelgen.CellRect{X: r.x0, Y: r.y0, W: r.x1 - r.x0, H: y - r.y0})
	}
	var runs []run
	for y := range rows {
		var next []run
		i := 0 // runs are sorted by x0, as are this row's
		for x := 0; x < cols; {
			if !shell(x, y) {
				x++
				continue
			}
			x0 := x
			for x < cols && shell(x, y) {
				x++
			}
			for i < len(runs) && runs[i].x0 < x0 {
				closeRun(runs[i], y)
				i++
			}
			if i < len(runs) && runs[i].x0 == x0 && runs[i].x1 == x {
				next = append(next, runs[i])
				i++
				continue
			}
			next = append(next, run{x0: x0, x1: x, y0: y})
		}
		for ; i < len(runs); i++ {
			closeRun(runs[i], y)
		}
		runs = next
	}
	for _, r := range runs {
		closeRun(r, rows)
	}
	slices.SortStableFunc(cells, func(a, b levelgen.CellRect) int {
		if a.Y != b.Y {
			return a.Y - b.Y
		}
		return a.X - b.X
	})
	rects := make([]levelgen.Rect, len(cells))
	for i, c := range cells {
		rects[i] = levelgen.Rect{X: float64(c.X) * size, Y: float64(c.Y) * size, W: float64(c.W) * size, H: float64(c.H) * size}
	}
	return rects
}
