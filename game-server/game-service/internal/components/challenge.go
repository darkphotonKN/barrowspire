package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/*
	A challenge room (FS-9TR4A): an optional room holding a reward chest, never
	on the way up. Each is one floor entity carrying a ChallengeComponent, its
	pieces floor entities carrying a ChallengePieceComponent that names it, as
	a seal and its pieces are (seal.go). A floor change clears them with the
	rest of the floor, so a challenge's state never outlives its floor (§A R11).
*/

// ChallengeKind is what a challenge room is. FS-9TR4A §A R4.
type ChallengeKind string

const (
	// ChallengeReliquary is the locked reliquary: a reward chest under a
	// lock, opened by its key, by forcing it or by Pick the Lock (§B)
	ChallengeReliquary ChallengeKind = "reliquary"
	// ChallengeVault is the portcullis vault: a reward chest in a spare dead
	// end behind a portcullis, opened for a window by a winch in a nearby
	// room, or for good by Heave (§C)
	ChallengeVault ChallengeKind = "vault"
	// ChallengeDais is the pit-ringed dais: a reward chest on an island in a
	// pit filling a spare dead end, reached along a spiked ledge round the
	// rim, crossed by Levitate or worked from the edge by Far Hand (§D)
	ChallengeDais ChallengeKind = "dais"
)

// ChallengeComponent is one challenge room of a floor: its kind and its
// chest's entity. KeyCarried is a reliquary's: the party took its key, which
// is floor state, not a bag item, kept when the delver who took it dies and
// gone with the floor (§B R14). Portcullis is a vault's: its portcullis's
// entity, a barrier carrying a PortcullisComponent (§C R21).
type ChallengeComponent struct {
	Kind       ChallengeKind
	Chest      uuid.UUID
	KeyCarried bool
	Portcullis uuid.UUID
}

func (c *ChallengeComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeChallenge
}

// ChallengePieceKind is what a challenge piece is. Its values are the wire's
// seal piece kinds for it: a challenge piece rides seal_pieces (§E R32).
type ChallengePieceKind string

const (
	ChallengePieceReliquaryKey ChallengePieceKind = "reliquary_key"
	ChallengePieceWinch        ChallengePieceKind = "winch"
)

// ChallengePieceComponent is one piece of a challenge room. Challenge is the
// challenge entity it belongs to; Cell the floor cell it stands on. Active is
// a winch's: its portcullis stands open, whatever opened it (§E R32).
// FS-9TR4A §B R14-R15, §C R20.
type ChallengePieceComponent struct {
	Kind      ChallengePieceKind
	Challenge uuid.UUID
	Cell      Cell
	Active    bool
}

func (p *ChallengePieceComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeChallengePiece
}

/*
PortcullisComponent is a vault's portcullis's, beside its BarrierComponent of
kind portcullis (FS-9TR4A §C R21-R24). Room is the vault room it shuts, Winch
the winch piece that opens it. WindowLeft is the seconds left of a winch
window while one runs (R22), 0 otherwise: once it has run out the portcullis
drops on the first tick the way is clear (R23). Lifted is a Heave's: it stands
open for the floor's life, and no window drops it again (R24).
*/
type PortcullisComponent struct {
	Room       int
	Winch      uuid.UUID
	WindowLeft float64
	Lifted     bool
}

func (p *PortcullisComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypePortcullis
}
