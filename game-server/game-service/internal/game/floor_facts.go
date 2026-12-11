package game

import (
	"strconv"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

/*
	Passing a floor of the Spire, stated to the fact outlet as floor_passed
	(FS-VHYYH §B R11, owner, 2026-12-11, at the browser check; ADR-0122). The
	climb and the way out know nothing of who listens.
*/

// publishFloorPassed states that each delver given passed the floor at depth.
// It runs on the world's own loop with the world's lock let go, so a consumer
// may call back into the world (ADR-0122 Decision 6). A world with no outlet
// states nothing.
func (s *Session) publishFloorPassed(depth int, passed []creditedCharacter) {
	outlet := s.facts
	if outlet == nil {
		return
	}
	floor := strconv.Itoa(depth)
	for _, who := range passed {
		outlet.Publish(facts.Fact{
			Kind:        facts.KindFloorPassed,
			MemberID:    who.memberID,
			CharacterID: who.characterID,
			Attributes:  map[string]string{facts.AttrFloor: floor},
			Count:       1,
		})
	}
}

// passTopFloor passes the floor the delver stands on as they step through
// its way out, which stands only on the top floor (FS-R82P4 §A R3): the
// delver alone, as the character they are seated as. Nothing is passed where
// the world keeps no floors.
func (s *Session) passTopFloor(memberID uuid.UUID) {
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	if !ok {
		return
	}
	characterID, here := s.characterHere(memberID)
	if !here {
		return
	}
	s.publishFloorPassed(floor.Depth, []creditedCharacter{{memberID: memberID, characterID: characterID}})
}
