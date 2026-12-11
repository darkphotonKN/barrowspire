package game

import (
	"fmt"
	"log/slog"
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

// WayOutOffset is how far from the top boss's fall the way out stands, so the
// hoard's pile on the fall point never stands between a delver with full bags
// and it (FS-R82P4 §B R7).
const WayOutOffset = 96.0

// wayOutCompass is the order the way out tries its spots in: N, NE, E, SE, S,
// SW, W, NW, each a unit step, north up the map (FS-R82P4 §B R7).
var wayOutCompass = [...]point{
	{0, -1}, {math.Sqrt2 / 2, -math.Sqrt2 / 2}, {1, 0}, {math.Sqrt2 / 2, math.Sqrt2 / 2},
	{0, 1}, {-math.Sqrt2 / 2, math.Sqrt2 / 2}, {-1, 0}, {-math.Sqrt2 / 2, -math.Sqrt2 / 2},
}

/**
* wayOut is the kill consumer that opens the run's way out on the tick its top
* floor's boss dies, beside where it fell, whoever dealt the blow, at most once
* a run. The top-boss mark decides, never the Champion flag a contract mark
* also carries. FS-R82P4 §A R1-R6. It runs on the run's tick (KillConsumer),
* so it changes the world without the session lock.
**/
type wayOut struct {
	s      *Session
	opened bool
}

func newWayOut(s *Session) *wayOut {
	return &wayOut{s: s}
}

func (w *wayOut) ConsumeKill(record systems.KillRecord) {
	if !record.TopBoss || w.opened {
		return
	}
	w.opened = true

	x, y := w.s.wayOutSpot(record.X, record.Y)
	entity := CreateWayOutEntity(w.s.EntityManager, x, y)
	slog.Info("The way out opens where the top boss fell",
		"sessionID", w.s.ID,
		"wayOutID", entity.ID,
		"archetype", record.Archetype,
		"floor", record.Floor,
		"fallX", record.X, "fallY", record.Y,
		"x", x, "y", y,
	)
}

// CreateWayOutEntity stands the way out at (x, y): a mark and a place, nothing
// that collides, locks or opens (FS-R82P4 §B R8).
func CreateWayOutEntity(em *ecs.EntityManager, x, y float64) *ecs.Entity {
	entity := em.CreateEntity()
	entity.AddComponent(components.NewWayOutComponent())
	entity.AddComponent(components.NewTransformComponent(x, y))
	return entity
}

// wayOutSpot is where the way out stands for a fall at (x, y): WayOutOffset
// away in the first compass direction whose point is walkable ground, else on
// the fall point itself (FS-R82P4 §B R7).
func (s *Session) wayOutSpot(x, y float64) (float64, float64) {
	walkable := s.wayOutGround()
	for _, dir := range wayOutCompass {
		cx, cy := x+dir.x*WayOutOffset, y+dir.y*WayOutOffset
		if walkable(cx, cy) {
			return cx, cy
		}
	}
	return x, y
}

// wayOutGround is the floor's walkable ground for the way out: an open cell of
// a dungeon floor, or on a floor of buildings, ground inside the map clear of
// every building (FS-R82P4 §B R7, §A R6).
func (s *Session) wayOutGround() func(x, y float64) bool {
	if d := s.dungeon; d != nil {
		return func(x, y float64) bool { return d.regionAt(x, y) != 0 }
	}
	houses := houseFootprints(s.EntityManager.GetAllEntities())
	width, height := s.mapWidth, s.mapHeight
	return func(x, y float64) bool {
		if x < 0 || y < 0 || x > width || y > height {
			return false
		}
		for _, house := range houses {
			if x >= house.X && x <= house.X+house.W && y >= house.Y && y <= house.Y+house.H {
				return false
			}
		}
		return true
	}
}

/**
* stepThroughWayOut escapes the delver through the way out, reached from
* `from` (nil: from where they stand): the escape door's reach and its one
* escape call, so settlement, the escaped count, the run's result, experience
* and match.ended follow unchanged; it also passes the top floor (FS-VHYYH §B
* R11). Nothing is unlocked or opened first, and
* it holds no per-target cooldown, so several may step through on one tick.
* FS-R82P4 §C R10-R15.
**/
func (s *Session) stepThroughWayOut(playerID uuid.UUID, target *ecs.Entity, from *components.TransformComponent) error {
	tc, ok := target.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return fmt.Errorf("way out %s has no transform: %w", target.ID, ErrComponentNotFound)
	}
	at := tc.(*components.TransformComponent)

	reach := from
	if reach == nil {
		body, err := s.bodyTransform(playerID)
		if err != nil {
			return fmt.Errorf("step through the way out: %w", err)
		}
		reach = body
	}

	if !s.calcWithinDistance(reach.X, reach.Y, at.X, at.Y) {
		slog.Debug("Way out out of range for interaction", "targetID", target.ID, "playerID", playerID)
		s.refuseTooFar(playerID)
		return ErrOutOfRange
	}

	slog.Info("Player steps through the way out", "sessionID", s.ID, "playerID", playerID, "wayOutID", target.ID)
	// stepping through passes the top floor, stated while the delver is still
	// in play, and then escapes them, stated as ever (FS-VHYYH §B R11)
	s.passTopFloor(playerID)
	s.handlePlayerEscape(playerID)
	return nil
}

// bodyTransform is where the player's body stands.
func (s *Session) bodyTransform(playerID uuid.UUID) (*components.TransformComponent, error) {
	s.mu.RLock()
	entityID, here := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()
	body, ok := s.EntityManager.GetEntity(entityID)
	if !here || !ok {
		return nil, ErrEntityNotFound
	}
	tc, ok := body.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return nil, ErrComponentNotFound
	}
	return tc.(*components.TransformComponent), nil
}
