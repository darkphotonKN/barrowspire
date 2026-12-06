package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

type EscapeDoorComponent struct {
	// Home marks the room trial's door home, the developer's own exit in
	// each floor's start room: always unlocked, apart from the run's escape
	// door, so no escape plan or switch locks or unlocks it (FS-JKGJF R30).
	// Never set on a Spire run.
	Home bool
}

func (e *EscapeDoorComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeEscapeDoor
}

func NewEscapeDoorComponent() *EscapeDoorComponent {
	return &EscapeDoorComponent{}
}

// EscapePlanComponent is a run's escape plan: the floor its one escape door
// stands on, the floor its one switch stands on, below the door's, and whether
// the switch has been pulled. It sits on the run-level entity, beside the
// floor component, so it survives every floor change. It never reaches a
// client: nothing on the wire names either floor. FS-36KZS §A R1-R5.
type EscapePlanComponent struct {
	// DoorFloor is the escape door's floor, never floor 1.
	DoorFloor int
	// SwitchFloor is the switch's floor, below DoorFloor.
	SwitchFloor int
	// Pulled is whether the switch was pulled: the door is unlocked for the
	// run's life.
	Pulled bool
}

func (p *EscapePlanComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeEscapePlan
}
