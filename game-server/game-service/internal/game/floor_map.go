package game

import (
	"fmt"
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* A run floor's static layout leaves the per-tick state and travels once per
* floor as floor_map (FS-KE075 §F, ADR-0060 Decisions 1–2): its size and its
* walls. A floor of buildings sends its walls in today's WallState, house id
* included, and no cell grid. A dungeon floor adds its cell size and regions,
* and its walls carry no house id: they belong to no building (§F R31). Room
* roles never leave the server (ADR-0060 Decision 8).
**/

// FloorMapMessage is the current run floor's floor_map, safe to read from any
// goroutine: the message is published whole and nothing writes it after. False
// before a run's first floor stands, and in every world that is not a run.
func (s *Session) FloorMapMessage() (types.Message, bool) {
	if s.worldType != types.WorldTypeRun {
		return types.Message{}, false
	}
	message := s.floorMap.Load()
	if message == nil {
		return types.Message{}, false
	}
	return *message, true
}

// FieldWalls is a field world's walls, every one, whole and never cut by
// nearness, for its world_entered: a field's walls are static map geometry and
// ride the arrival, never a state (FS-JMQ16 §G R30d, D27). Safe to read from
// any goroutine: walls never move. False in every world that is not a field.
func (s *Session) FieldWalls() ([]*types.WallState, bool) {
	if s.worldType != types.WorldTypeField {
		return nil, false
	}
	return wallStatesOf(s.EntityManager.GetAllEntities()), true
}

// publishFloorMap makes the floor at depth, as it stands now, the one the map
// describes: after its build, and again when a secret door or a mystery wall
// opens (FS-5FZ4J §F R37, FS-36KZS §C R23). Its walls are fresh values, never
// the pooled backend state's.
func (s *Session) publishFloorMap(depth int) {
	if s.worldType != types.WorldTypeRun {
		return
	}
	s.mu.RLock()
	width, height, dungeon, pool := s.mapWidth, s.mapHeight, s.dungeon, s.floorPool
	s.mu.RUnlock()

	entities := s.EntityManager.GetAllEntities()
	// the run's floor-change count, so the client tells this map from an older
	// one of the same floor (FS-2A6D8 §F R35)
	floorChange := 0
	if floor, ok := systems.CurrentFloor(entities); ok {
		floorChange = floor.FloorChange
	}
	walls := wallStatesOf(entities)
	message := floorMapMessage(s.ID, depth, floorChange, width, height, walls)
	if dungeon != nil {
		// a shut mystery chamber reads as rock: its region left out, the shell
		// sent with it left rock (FS-36KZS §C R22)
		walls = dungeon.shownWalls(s.floorNamespace(depth), walls, dungeon.shutChambers(entities))
		message = dungeonFloorMapMessage(s.ID, depth, floorChange, dungeon, dungeon.shownRegions(entities), walls, pool)
	}
	s.floorMap.Store(&message)
}

// floorNamespace is the namespace the floor at depth's sent-only walls are
// named in: one per run and floor, so no two floors' walls share an id.
func (s *Session) floorNamespace(depth int) uuid.UUID {
	return uuid.NewSHA1(s.ID, fmt.Appendf(nil, "floor %d", depth))
}

// sendFloorMap hands the current floor's map to everyone the run's broadcast
// reaches. Called by the loop after a floor change and before the new floor's
// first broadcast, so it is queued ahead of that floor's states. A full queue
// drops it like any frame; the client asks again (FS-KE075 §F R33).
func (s *Session) sendFloorMap() {
	message, ok := s.FloorMapMessage()
	if !ok || s.sender == nil {
		return
	}
	s.mu.RLock()
	recipients := s.recipientsLocked()
	s.mu.RUnlock()

	for _, playerID := range recipients {
		if err := s.sender.SendMessageToPlayer(playerID, message); err != nil {
			slog.Warn("Floor map not delivered, the client asks again", "sessionID", s.ID, "player_id", playerID, "error", err)
		}
	}
}

// floorMapMessage is the floor_map for one floor of buildings: no cell grid.
func floorMapMessage(sessionID uuid.UUID, depth, floorChange int, width, height float64, walls []*types.WallState) types.Message {
	return types.Message{
		Action: string(constants.ActionFloorMap),
		Payload: map[string]interface{}{
			"session_id":   sessionID.String(),
			"floor":        depth,
			"floor_change": floorChange,
			"width":        width,
			"height":       height,
			"walls":        walls,
		},
	}
}

// dungeonFloorMapMessage is the floor_map for a dungeon floor: its size and
// cell size from the one layout the floor was built from, the regions shown of
// it (every unopened hidden room left out, FS-5FZ4J §F R37), and its shell
// walls with no house id. Its enemy_pool is every archetype the floor's
// pool can spawn, never a boss, so it says nothing of the top floor
// (FS-C8VM7 §G R40).
func dungeonFloorMapMessage(sessionID uuid.UUID, depth, floorChange int, d *dungeonFloor, regions []levelgen.Region, walls []*types.WallState, pool floorPool) types.Message {
	shell := make([]shellWall, len(walls))
	for i, wall := range walls {
		shell[i] = shellWall{EntityID: wall.EntityID, Position: wall.Position, Width: wall.Width, Height: wall.Height}
	}
	return types.Message{
		Action: string(constants.ActionFloorMap),
		Payload: map[string]interface{}{
			"session_id":   sessionID.String(),
			"floor":        depth,
			"floor_change": floorChange,
			"width":        d.layout.Bounds.W,
			"height":       d.layout.Bounds.H,
			"cell_size":    d.layout.CellSize,
			"regions":      regions,
			"walls":        shell,
			"enemy_pool":   pool.archetypes(),
			// the rooms that rolled quiet, by region, for their dressing
			// (FS-KE075 §Change: Room variety R84)
			"quiet_rooms": d.quietRegions(),
		},
	}
}

// shellWall is a dungeon floor's wall on the wire: WallState without the house
// it never has, its position its top-left corner (FS-KE075 §F R31).
type shellWall struct {
	EntityID uuid.UUID       `json:"entity_id"`
	Position *types.Position `json:"position"`
	Width    float64         `json:"width"`
	Height   float64         `json:"height"`
}

// wallStatesOf is every wall among entities as a snapshot used to carry it:
// its house, its id, its top-left corner, its size and, a field keep-out's
// only, its dressing kind (FS-X2F2H §Change: A sprawling Meadows R73).
func wallStatesOf(entities []*ecs.Entity) []*types.WallState {
	walls := []*types.WallState{}
	for _, entity := range entities {
		wc, isWall := entity.GetComponent(ecs.ComponentTypeWall)
		if !isWall {
			continue
		}
		tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
		if !hasTransform {
			continue
		}
		wall := wc.(*components.WallComponent)
		transform := tc.(*components.TransformComponent)
		walls = append(walls, &types.WallState{
			HouseID:  wall.HouseID,
			EntityID: entity.ID,
			Position: &types.Position{X: transform.X, Y: transform.Y},
			Width:    wall.Width,
			Height:   wall.Height,
			Dressing: string(wall.Dressing),
		})
	}
	return walls
}
