package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// ContainerKind is what a container is: a floor's chest, a sack placed where a
// chest would be, a drop pile a slain monster left, or a hidden cache in a
// room's wall. All are taken from the same way. FS-4R9M9 §Requirements 46,
// 55; FS-1D6BX §Requirements 1; FS-0CQS4 §A R4.
type ContainerKind string

const (
	ContainerKindChest       ContainerKind = "chest"
	ContainerKindSack        ContainerKind = "sack"
	ContainerKindDropPile    ContainerKind = "drop_pile"
	ContainerKindHiddenCache ContainerKind = "hidden_cache"
)

type ContainerComponent struct {
	ContainerID uuid.UUID
	Kind        ContainerKind

	// ReservedFor is the member a field drop pile is held for while its
	// killer-first window is open: the killer, from landing until the window
	// ends, then uuid.Nil. Always uuid.Nil on a chest and on a run's pile.
	// FS-X2F2H §Requirements 33, 35.
	ReservedFor uuid.UUID
	// Age is how long, in seconds, a field drop pile has lain since it landed
	// (FS-X2F2H §Requirements 33–34); the field's tick advances it. Always 0
	// on a chest and in a run.
	Age float64
	// OpenedFor is how long, in seconds, a field chest has stood since its
	// first open, back to 0 as it restocks (FS-3QHQZ §Requirements 19); the
	// field's tick advances it. Always 0 on a pile and in a run.
	OpenedFor float64
	// Better marks a hidden room's better chest: its contents roll one
	// rarity step up from a chest's (FS-5FZ4J §F R39). On the wire it is a
	// chest.
	Better bool
	// Locked marks a locked reliquary's chest while it is still locked: an
	// interact opens it only once it unlocks, which is for good (FS-9TR4A §B
	// R13, R16). On the wire it is a chest with locked set.
	Locked bool
	// Held is the run currency a run's drop pile holds from the kill that
	// laid it, until the first delver to open it collects it (FS-T60CR §B
	// R8). Always empty on a chest, a sack and a field's pile: a chest's is
	// rolled as it opens, a field's never. Only the tick touches it.
	Held RunCurrency
}

func (d *ContainerComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeContainer
}

// TakeHeld is the run currency the container holds, leaving it none, so it is
// collected once. FS-T60CR §B R8.
func (d *ContainerComponent) TakeHeld() RunCurrency {
	held := d.Held
	d.Held = RunCurrency{}
	return held
}

// NewContainerComponent is a chest.
func NewContainerComponent(containerID uuid.UUID) *ContainerComponent {
	return &ContainerComponent{ContainerID: containerID, Kind: ContainerKindChest}
}
