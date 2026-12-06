package components

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"

// StairsDirection is which way a floor's stairs lead.
type StairsDirection int

const (
	// StairsUp is the way up to the next floor: every floor but the top has
	// one (FS-F6F88 §Requirements 6).
	StairsUp StairsDirection = iota
	// StairsDown is the way back down to the kept floor below: every floor
	// above the run's first has one, at its arrival point (FS-2A6D8 §D R20).
	StairsDown
)

// StairsComponent marks a floor's stairs, up or down. Interacting with either
// moves the whole party one floor that way once everyone still in the fight
// has gathered there (FS-F6F88 §Requirements 17–22, FS-2A6D8 §D R23). Whatever
// treats stairs as stairs treats both the same (FS-2A6D8 §D R22).
type StairsComponent struct {
	Direction StairsDirection
}

func (s *StairsComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeStairs
}

func NewStairsComponent(direction StairsDirection) *StairsComponent {
	return &StairsComponent{Direction: direction}
}
