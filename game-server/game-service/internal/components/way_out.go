package components

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"

// WayOutComponent marks the way out that opens where the run's top floor's
// boss fell: interacting with it in reach escapes the delver, as the escape
// door does, with no lock and no switch. It never moves, never closes and never
// collides. FS-R82P4 §B R7-R8, §C R10.
type WayOutComponent struct{}

func (w *WayOutComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeWayOut
}

func NewWayOutComponent() *WayOutComponent {
	return &WayOutComponent{}
}
