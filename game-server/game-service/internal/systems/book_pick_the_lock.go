package systems

import (
	"errors"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* Pick the Lock (FS-X2CMM §B R11, §J R55 as reconciled at wave 2; FS-9TR4A §B
* R18). The mercenary's page opens an adjacent cage without its key, as
* FS-4EC7Z's open-cage entry point does (game/captives.go OpenCage), or a
* locked reliquary without its key and with no ambush, as the open-reliquary
* entry point does (game/challenge.go OpenReliquary). Its target is judged at
* the cast and again at completion (R17): by the book at the cast, by the
* entry point at completion, so a cage its key opened during the cast is told
* cage_open, and a reliquary its key unlocked reliquary_open. The book reaches
* each entry point through its own port, CageOpener or ReliquaryOpener, which
* the session supplies in the page's PageEntryPoints, so this package never
* knows the session. It is had when the 4 s cast completes, before the page is
* paid for, so a refusal by the world (too many allies, a lock opened
* meanwhile) spends nothing.
**/

// ErrNoCages refuses a Pick the Lock in a world that supplies no open-cage
// entry point.
var ErrNoCages = errors.New("the world opens no cage")

// ErrNoReliquaries refuses a Pick the Lock on a chest in a world that
// supplies no open-reliquary entry point.
var ErrNoReliquaries = errors.New("the world opens no reliquary")

// CageOpener is the world's open-cage entry point: it opens the cage cage
// without its key for opener, a member id, freeing its captives as their
// allies, or refuses with the cage left shut. FS-4EC7Z §D R13.
type CageOpener interface {
	OpenCage(cage, opener uuid.UUID) error
}

// ReliquaryOpener is the world's open-reliquary entry point: it unlocks and
// opens the locked reliquary reliquary at once for opener, a member id, with
// no timed open and no ambush, or refuses with it left as it was. FS-9TR4A §B
// R18.
type ReliquaryOpener interface {
	OpenReliquary(reliquary, opener uuid.UUID) error
}

// enterPickTheLock has Pick the Lock's effect: the world opens the chest or
// the cage for the caster, or its refusal comes back as the cast's.
func enterPickTheLock(cast BookCast) error {
	if cast.Target.HasComponent(ecs.ComponentTypeContainer) {
		if cast.Reliquaries == nil {
			return ErrNoReliquaries
		}
		return cast.Reliquaries.OpenReliquary(cast.Target.ID, memberIDOf(cast.Caster))
	}
	if cast.Cages == nil {
		return ErrNoCages
	}
	return cast.Cages.OpenCage(cast.Target.ID, memberIDOf(cast.Caster))
}

// isLock is whether e is one of Pick the Lock's targets, a cage or a chest,
// whatever its state: the cast's gate (gateShutLock) judges that, once.
func isLock(e *ecs.Entity) bool {
	return e.HasComponent(ecs.ComponentTypeCage) || isChest(e)
}

// isChest is whether e is a chest, the kind a reliquary is.
func isChest(e *ecs.Entity) bool {
	cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
	return ok && cc.(*components.ContainerComponent).Kind == components.ContainerKindChest
}

// gateShutLock refuses a Pick the Lock on a cage already open or a chest
// under no lock, so the 4 s are never spent on either. Judged at the cast only
// (pageCastGates): a cage its key opens during the cast is refused at
// completion by the world's open-cage entry point, cage_open, and a reliquary
// its key unlocks by the open-reliquary one, reliquary_open, and the caster is
// told.
func gateShutLock(_ *ecs.EntityManager, cast BookCast) error {
	if cc, ok := cast.Target.GetComponent(ecs.ComponentTypeCage); ok && cc.(*components.CageComponent).Open {
		return ErrBadPageTarget
	}
	if cc, ok := cast.Target.GetComponent(ecs.ComponentTypeContainer); ok && !cc.(*components.ContainerComponent).Locked {
		return ErrBadPageTarget
	}
	return nil
}
