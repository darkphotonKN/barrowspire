package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/navigation"
	"github.com/google/uuid"
)

/**
* A run keeps every floor the party has left, for the run's life (ADR-0120,
* FS-2A6D8 §A). Leaving a floor moves its floor entities out of the live entity
* manager into the run's kept-floor store, the same entities with every
* component as it stands, beside the floor's built layout; coming back moves
* them in again. Nothing of a kept floor is regenerated, rolled or ticked: it
* is frozen until the party returns, and its every clock resumes from where it
* stopped, since each is advanced by the tick's delta on its own component.
*
* The store belongs to its session alone. It is the tick's: only the floor
* change writes it, between ticks under buildMu.
**/

// keptFloors is a run's kept-floor store: the floors the party has left, by
// depth. A live floor has no entry, so the store holds at most one entry per
// floor of the Spire and never the floor the party stands on (§A R1).
type keptFloors map[int]*keptFloor

// keptFloor is one left floor: its entities and the per-floor session state
// as the party left them (§A R2–R3).
type keptFloor struct {
	// entities are the floor's own entities, moved out of the live manager:
	// the same pointers, so their ids and components are the same on return
	entities []*ecs.Entity
	layout   floorLayout
	// pool is the floor's monster pool, for its floor map (FS-C8VM7 §G R40)
	pool floorPool
	// occupied is the floor's occupied placement areas
	occupied []PlaceArea
}

// floorLayout is a floor's built layout as the session holds it while the
// floor stands: its dungeon (nil on a floor of buildings), its nav grid with
// every barrier as it stands (nil likewise), its size and its cell size.
type floorLayout struct {
	dungeon       *dungeonFloor
	navGrid       *navigation.Grid
	width, height float64
	cellSize      float64
}

// entity finds an entity on a kept floor by id, and the depth of its floor:
// for a run-wide effect acting on a floor the party is not on (§A R7).
func (k keptFloors) entity(id uuid.UUID) (*ecs.Entity, int, bool) {
	for depth, floor := range k {
		for _, entity := range floor.entities {
			if entity.ID == id {
				return entity, depth, true
			}
		}
	}
	return nil, 0, false
}

// delverSetEffect is whether an entity is something a delver's cast or attack
// set down: a book effect (a witchlight, a rune, a draught, the archer's
// hound), a projectile in flight, a burning trail or an arrow rain. None is the
// floor's state, so none is kept: each goes at the floor change (§A R5).
func delverSetEffect(entity *ecs.Entity) bool {
	return entity.HasComponent(ecs.ComponentTypeBookEffect) ||
		entity.HasComponent(ecs.ComponentTypeProjectile) ||
		entity.HasComponent(ecs.ComponentTypeBurningTrail) ||
		entity.HasComponent(ecs.ComponentTypeArrowRain)
}

/**
* keepFloor takes the floor the party is leaving out of the live world and into
* the store under its depth (§B R10): the delver-set effects are removed, every
* other floor entity is moved, and the per-floor session state goes with them.
* entities is the live world before the change; floor is the run's floor
* component, still at the depth being left.
**/
func (s *Session) keepFloor(floor *components.FloorComponent, entities []*ecs.Entity) {
	keep := persistentEntityIDs(entities)
	kept := &keptFloor{
		layout:   floorLayout{navGrid: s.navGrid, cellSize: floor.CellSize},
		occupied: s.objectOccupiedPlaceAreas,
	}
	for _, entity := range entities {
		if keep[entity.ID] {
			continue
		}
		s.EntityManager.RemoveEntity(entity.ID)
		if !delverSetEffect(entity) {
			kept.entities = append(kept.entities, entity)
		}
	}

	s.mu.RLock()
	kept.layout.dungeon = s.dungeon
	kept.layout.width, kept.layout.height = s.mapWidth, s.mapHeight
	kept.pool = s.floorPool
	s.mu.RUnlock()

	s.objectOccupiedPlaceAreas = nil
	if s.keptFloors == nil {
		s.keptFloors = make(keptFloors)
	}
	s.keptFloors[floor.Depth] = kept
}

/**
* restoreFloor makes a kept floor live again (§C R13): its entities re-enter
* the live manager, its layout, pool and occupied areas are put back, its
* escape door's lock is set from the run's escape plan (FS-36KZS §A R6), the
* party is set down beside the stairs it came by, the floor's stairs leading
* beside, and its map is published. Its store entry is emptied.
* Nothing is generated, rolled, spawned or refilled (§C R14). The run's floor
* component already names depth.
**/
func (s *Session) restoreFloor(depth int, kept *keptFloor, beside components.StairsDirection) {
	delete(s.keptFloors, depth)

	for _, entity := range kept.entities {
		s.EntityManager.AddEntity(entity)
	}
	// the layout as left, and a fresh monster AI over its kept grid
	s.standFloorLayout(kept.layout)
	s.setFloorPool(kept.pool)
	s.objectOccupiedPlaceAreas = kept.occupied
	// the escape door's lock is the plan's, set on every arrival before the
	// first state is sent: a switch pulled below since unlocks it (FS-36KZS
	// §A R6)
	s.lockEscapeDoorFromPlan()

	// beside the stairs it came by, holding no new ground, so round trips
	// never crowd the floor (§C R16-R17)
	s.standPartyBeside(beside)

	// the floor's regions as left, every opened hidden room still shown (§C R18)
	s.publishFloorMap(depth)
}
