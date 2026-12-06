package components

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"

// DormantPropKind is what a dormant slot's prop is, as the state broadcast
// names it (FS-THHST §E R18, §E′ R23).
type DormantPropKind string

// DormantPropSarcophagus is a stone sarcophagus, the first prop kind.
const DormantPropSarcophagus DormantPropKind = "sarcophagus"

/*
DormantPropComponent marks a dormant slot's prop in a field (FS-THHST §E
R18): built with the field and never removed. It is dressing, not a wall,
not interactable and not targetable. Occupied is set while its slot holds a
monster not yet woken, and no monster exists for it then. Its slot's
population sets and clears it.
*/
type DormantPropComponent struct {
	Prop     DormantPropKind
	Occupied bool
}

func (d *DormantPropComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeDormantProp
}
