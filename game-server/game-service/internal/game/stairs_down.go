package game

import (
	"log/slog"
	"math/rand/v2"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/**
* The stairs down (FS-2A6D8 §D): every floor above the run's first has them,
* at its arrival point, and they take the gathered party down to the kept
* floor below. They are stairs like the way up, of the other direction, so
* whatever treats stairs as stairs treats them the same (R22). Like the stairs
* up they never silently fail to place (FS-F6F88 §Requirements 7).
**/

// hasStairsDown is whether the floor at depth has a way down: every floor
// above the run's first, so neither floor 1 of a normal run nor the endgame
// test run's first floor has one (FS-2A6D8 §D R21).
func (s *Session) hasStairsDown(depth int) bool { return depth > s.startFloor() }

// stairsDownStream is the stairs down's own draw stream, apart from the
// session's spawn source: the spot draws nothing from it, so no other
// placement's draws shift. The spot it holds still takes ground, so a later
// placement that would have stood there finds it taken and moves on.
const stairsDownStream = 0x444f574e // "DOWN"

// placeStairsDown finds the stairs down's spot on a dungeon floor: in its
// start room, off the doorways and clear of what is placed, and holds it, so
// the party's formation and the monsters keep clear (§D R20). Its draw is the
// floor seed's and the depth's. A start room with no free spot gets them on
// its centre, loudly.
func (s *Session) placeStairsDown(d *dungeonFloor, depth int) point {
	start := d.layout.Roles.Start
	rng := rand.New(rand.NewPCG(d.layout.Seed^stairsDownStream, uint64(depth)))
	if at, ok := s.fixtureSpot(d, rng, start, constants.StairsWidthRadius, constants.StairsHeightRadius); ok {
		s.holdFixture(at, constants.StairsWidthRadius, constants.StairsHeightRadius)
		return at
	}
	slog.Error("Stairs down forced onto the start room's centre: no free spot", "sessionID", s.ID)
	at := d.roomCentre(start)
	s.holdFixture(at, constants.StairsWidthRadius, constants.StairsHeightRadius)
	return at
}

/**
* placeStairsDownBeside stands a floor of buildings' stairs down at the
* nearest free spot to the party's formation, by the occupied-area check, and
* holds it (§D R20). With no one set down they go as near the floor's middle as
* is free; a floor with no free spot gets them on its middle, loudly.
**/
func (s *Session) placeStairsDownBeside(formation PlaceArea, gathered bool) {
	w := 2*constants.StairsWidthRadius + 2*containerPadding
	h := 2*constants.StairsHeightRadius + 2*containerPadding

	from := point{s.mapWidth / 2, s.mapHeight / 2}
	if gathered {
		from = point{formation.X + formation.W/2, formation.Y + formation.H/2}
	}
	area, ok := nearestFit(from, w, h, PlaceArea{W: s.mapWidth, H: s.mapHeight}, s.isFree)
	if !ok {
		slog.Error("Stairs down forced into the middle of the floor: no free spot", "sessionID", s.ID)
		area = PlaceArea{X: (s.mapWidth - w) / 2, Y: (s.mapHeight - h) / 2, W: w, H: h}
	}

	CreateStairsEntity(s.EntityManager, StairsConfig{X: area.X + area.W/2, Y: area.Y + area.H/2, Direction: components.StairsDown})
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, area)
}

// stairsLeading is the floor's stairs that lead direction, false when it has
// none that way.
func stairsLeading(entities []*ecs.Entity, direction components.StairsDirection) (*ecs.Entity, bool) {
	for _, entity := range entities {
		if sc, ok := entity.GetComponent(ecs.ComponentTypeStairs); ok && sc.(*components.StairsComponent).Direction == direction {
			return entity, true
		}
	}
	return nil, false
}
