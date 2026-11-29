package game

import (
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
)

/**
* Secret shortcuts (FS-0CQS4 §E R23-R30). A secret shortcut is a cracked wall
* between two rooms far apart by corridor: a shut barrier over a passage the
* layout carved, found and searched like a secret door (FS-5FZ4J §F R38), then
* open to everyone for the floor's life. It only saves walking: both rooms
* are already joined by the corridors (ADR-0092).
**/

// SecretShortcutFloorChance is the share of dungeon floors that ask their
// layout for a secret shortcut; a floor with no candidate has none (R23, R25).
const SecretShortcutFloorChance = 0.4

// secretShortcutFor is whether a dungeon floor asks for a secret shortcut, on
// one draw. FS-0CQS4 §E R23.
func secretShortcutFor(rng populationRand, chance float64) bool {
	return rng.Float64() < chance
}

/**
* laySecretShortcut stands one shut, undetected secret shortcut over cells,
* a straight passage of cellSize px cells, rock to bodies and monster paths
* while shut, detected from its two end cells' centres (FS-0CQS4 §E R27-R28,
* §H R45). It reads no dungeon floor: carving the passage walkable, and
* keeping it off the floor map while shut, are the floor builder's, so a
* floor built another way (the dev room trial's) lays one through it too.
**/
func (s *Session) laySecretShortcut(cells []components.Cell, cellSize float64) *ecs.Entity {
	x0, y0, x1, y1 := cells[0].X, cells[0].Y, cells[0].X, cells[0].Y
	for _, c := range cells {
		x0, y0, x1, y1 = min(x0, c.X), min(y0, c.Y), max(x1, c.X), max(y1, c.Y)
	}
	shortcut := CreateBarrierEntity(s.EntityManager, BarrierConfig{
		Kind:   components.BarrierSecretShortcut,
		X:      float64(x0) * cellSize,
		Y:      float64(y0) * cellSize,
		Width:  float64(x1-x0+1) * cellSize,
		Height: float64(y1-y0+1) * cellSize,
		Cells:  cells,
	})
	s.setWalkable(cells, false)
	spots := []components.Spot{spotAt(cells[0], cellSize)}
	if len(cells) > 1 {
		spots = append(spots, spotAt(cells[len(cells)-1], cellSize))
	}
	shortcut.AddComponent(&components.DetectableComponent{Spots: spots})
	return shortcut
}

// spotAt is cell c's centre on a grid of size px cells.
func spotAt(c components.Cell, size float64) components.Spot {
	return components.Spot{X: (float64(c.X) + 0.5) * size, Y: (float64(c.Y) + 0.5) * size}
}

// isSecretShortcut is whether e is a secret shortcut.
func isSecretShortcut(e *ecs.Entity) bool {
	bc, ok := e.GetComponent(ecs.ComponentTypeBarrier)
	return ok && bc.(*components.BarrierComponent).Kind == components.BarrierSecretShortcut
}

// isSearched is whether e is a barrier found and searched open: a secret door
// or a secret shortcut (FS-5FZ4J §F R38, FS-0CQS4 §E R28).
func isSearched(e *ecs.Entity) bool { return isSecretDoor(e) || isSecretShortcut(e) }

// cellsOfShortcut is sc's passage cells as the floor's cells.
func cellsOfShortcut(sc levelgen.Shortcut) []components.Cell {
	cells := make([]components.Cell, len(sc.Cells))
	for i, c := range sc.Cells {
		cells[i] = components.Cell{X: c.X, Y: c.Y}
	}
	return cells
}

// shortcutRooms is the two rooms the floor's secret shortcut joins, none
// without one: rooms a challenge room is never picked from (FS-0CQS4 §E R26,
// FS-9TR4A).
func (d *dungeonFloor) shortcutRooms() []int {
	if d.layout.Shortcut == nil {
		return nil
	}
	return []int{d.layout.Shortcut.Rooms[0], d.layout.Shortcut.Rooms[1]}
}

// isPassage is whether cell i, by index, is on the floor's secret shortcut's
// passage.
func (d *dungeonFloor) isPassage(i int) bool { return d.isPassageRegion(d.region[i]) }

// isPassageRegion is whether region is the floor's secret shortcut's passage.
func (d *dungeonFloor) isPassageRegion(region int) bool {
	return d.layout.Shortcut != nil && region == d.layout.Shortcut.Region
}

// shortcutShut is whether the floor has a secret shortcut and it stands
// shut: no open secret shortcut stands on its passage's first cell.
func (d *dungeonFloor) shortcutShut(entities []*ecs.Entity) bool {
	sc := d.layout.Shortcut
	if sc == nil {
		return false
	}
	first := components.Cell{X: sc.Cells[0].X, Y: sc.Cells[0].Y}
	for _, e := range entities {
		if isSecretShortcut(e) && barrierOpen(e) && slices.Contains(doorCells(e), first) {
			return false
		}
	}
	return true
}

// doorCells is a barrier's cells.
func doorCells(e *ecs.Entity) []components.Cell {
	bc, _ := e.GetComponent(ecs.ComponentTypeBarrier)
	return bc.(*components.BarrierComponent).Cells
}
