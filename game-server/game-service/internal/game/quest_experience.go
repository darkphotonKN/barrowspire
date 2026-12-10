package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* GainExperience gives the member's body seated here as characterID
* experience granted outside the world, a quest's at its turn-in (FS-VHYYH §F
* R46): added, what the grant added, levels it as a kill's experience does
* (gainExperience); then, when it is still below atLeast, what
* character-service holds after the grant, it is raised to that, so a grant
* whose first answer was lost still shows. It is never lowered: a field body
* holds its visit's kills, which character-service has not seen yet. The
* frame shows the new level from the next tick. Reports whether a body took
* it.
**/
func (s *Session) GainExperience(playerID, characterID uuid.UUID, added, atLeast int64) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	seatedAs, here := s.seatedCharacterLocked(playerID)
	if !here || seatedAs != characterID {
		return false
	}
	entity, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return false
	}
	pc, ok := entity.GetComponent(ecs.ComponentTypePlayer)
	if !ok {
		return false
	}
	sc, ok := entity.GetComponent(ecs.ComponentTypeStats)
	if !ok {
		return false
	}

	gain := max(added, atLeast-int64(sc.(*components.StatsComponent).Experience), 0)
	if gain > 0 {
		gainExperience(entity, Classes[pc.(*components.PlayerComponent).Class], int(gain))
	}
	return true
}
