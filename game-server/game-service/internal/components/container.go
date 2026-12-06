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
	// ContainerKindUrn and ContainerKindSarcophagus are a tomb's personal
	// containers: a burial urn and an open sarcophagus each character loots
	// for themselves (FS-RSRDG §Change: Tomb loot 2026-12-06 TL2).
	ContainerKindUrn         ContainerKind = "urn"
	ContainerKindSarcophagus ContainerKind = "sarcophagus"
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
	// Held is the run currency a run's container holds for a take, each part
	// (its gold, its gem) until a delver in reach takes it with a click
	// (FS-T60CR §B R8): a chest's, sack's or hidden cache's as rolled on its
	// first open, a drop pile's from the kill that laid it. Always empty in a
	// field and the hub. Only the tick touches it.
	Held RunCurrency
	// Personal is a personal container's stable name in its field's layout,
	// the name its lockouts are keyed by (ADR-0119): set on the one shut
	// container every player sees and on each member's own copy of it, empty
	// on every other container. FS-RSRDG §Change: Tomb loot 2026-12-06 TL2.
	Personal string
	// OwnCopyOf is, on a member's own copy of a personal container, the
	// member: only they are sent it and may take from it, and the shut
	// container it copies is not sent to them while it stands. uuid.Nil on
	// every other container (TL3, TL5).
	OwnCopyOf uuid.UUID
	// LockedFor is how long, in seconds, a member's own copy still stands:
	// the time left on their lockout. The field's tick counts it down and
	// removes the copy, with what it still holds, at zero (TL5, TL8).
	LockedFor float64
}

func (d *ContainerComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeContainer
}

// NewContainerComponent is a chest.
func NewContainerComponent(containerID uuid.UUID) *ContainerComponent {
	return &ContainerComponent{ContainerID: containerID, Kind: ContainerKindChest}
}
