package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

/**
* fieldKillCredit is a field world's experience consumer: a kill's XP goes to
* the killing blow alone, never shared (FS-X2F2H §Requirements 30, D12). It
* stands where a run's KillExperience stands; the run's party-wide award is
* unchanged.
**/
type fieldKillCredit struct {
	s *Session
}

func newFieldKillCredit(s *Session) *fieldKillCredit {
	return &fieldKillCredit{s: s}
}

// ConsumeKill gives the kill's experience, at the Spire's formula, to the
// killer. A kill with no player killer earns nothing.
func (c *fieldKillCredit) ConsumeKill(record systems.KillRecord) {
	if record.KillerMemberID == uuid.Nil {
		return
	}
	amount := killExperience(record)
	if amount <= 0 {
		return
	}

	c.s.creditKill(record.KillerMemberID, amount)
}

/**
* creditKill gives the member's body here the experience, alive or fallen, and
* levels it on the spot, and tallies it on their open journey. A member with no
* body here (they left, and a projectile of theirs landed after) earns nothing.
*
* Under the world's lock: whichever way out ends the journey, or carries it
* across a gate, takes the body and the journey together (endVisitLocked,
* TakeBodyThrough), so a kill either lands in the journey it was made in or
* finds nobody here, never a later journey.
**/
func (s *Session) creditKill(memberID uuid.UUID, amount int) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entityID, here := s.playerIDToEntitiesID[memberID]
	if !here {
		return
	}
	body, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return
	}
	pc, ok := body.GetComponent(ecs.ComponentTypePlayer)
	if !ok {
		return
	}

	gainExperience(body, Classes[pc.(*components.PlayerComponent).Class], amount)

	if journey, open := s.journeys[memberID]; open {
		journey.ExperienceGained += amount
		s.journeys[memberID] = journey
	}
}
