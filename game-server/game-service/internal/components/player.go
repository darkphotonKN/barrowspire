package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

type PlayerComponent struct {
	MemberID uuid.UUID
	// CharacterID is the character in play this delver is seated as: who a
	// run's experience is reported for. FS-BDA7X §Requirements 7, 22.
	CharacterID uuid.UUID
	Class       string
	Username    string
	Escape      bool
	// LeftBehind marks a dead delver whose body stayed on a floor the party has
	// since left. Their record persists for run-end accounting, but they are no
	// longer present on the current floor; back on the floor they fell on, they
	// are again. FS-F6F88 §Requirements 15, FS-2A6D8 §E R29.
	LeftBehind bool
	// FellOnFloor is the depth of the floor the delver fell on, set at their
	// elimination; 0 while they live (FS-2A6D8 §E R29).
	FellOnFloor int
	// LoadoutUnknown marks a delver seated without their stored loadout because
	// it could not be read. What they wear says nothing about what is stored,
	// so the run's extraction tells the settlement to leave the stored loadout
	// alone rather than overwrite it with empty slots.
	LoadoutUnknown bool
	// SeatedLevel is the character's level when seated, for the settlement
	// record's level before (FS-GV8WN §G R19).
	SeatedLevel int
	// Race, Gender and Appearance are the character's creation choices, set
	// at seating from the character in play, for the state broadcast only: no
	// rule reads them. None when the character in play has no race.
	// FS-KHVYR §E R23.
	Race       string
	Gender     string
	Appearance types.Appearance
}

func (p *PlayerComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypePlayer
}

func NewPlayerComponent(memberID uuid.UUID, className string, username string, escape bool) *PlayerComponent {
	return &PlayerComponent{MemberID: memberID, Class: className, Username: username, Escape: escape}
}
