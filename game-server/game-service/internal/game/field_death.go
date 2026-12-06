package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

// FieldPlayerRespawnDelay is how long a fallen field player lies before they
// stand at their way in again, s. FS-X2F2H §Requirements 23, D11; FS-JMQ16 §D
// R19.
const FieldPlayerRespawnDelay = 3.0

/**
* settleFieldDeaths is a field's share of the elimination on a tick: the
* players who fell on it are counted in their journeys' deaths, never recorded as
* eliminations, and every fallen body counts down to rising at its own way in
* (FS-X2F2H §Requirements 22–24; FS-JMQ16 §D R18, R19). Nothing they wear or
* carry is touched.
**/
func (s *Session) settleFieldDeaths(deltaTime float64, entities []*ecs.Entity, fallen []types.Player) {
	s.mu.Lock()
	place := s.place
	for _, player := range fallen {
		if journey, open := s.journeys[player.ID]; open {
			journey.Deaths++
			s.journeys[player.ID] = journey
		}
	}
	s.mu.Unlock()

	if place == nil {
		return
	}
	systems.NewFieldRespawnSystem(s.wayInOf, FieldPlayerRespawnDelay).Update(deltaTime, entities)
}
