package systems

import (
	"errors"
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* Heave (the Scar of the Gate) shoves an adjacent stone block one full cell
* directly away from the warrior, as a walked push would take it: along the
* axis the warrior stands most along from the block's centre, along the row
* on an exact diagonal. The Spire's push rule judges the cell (refused: rock,
* a shut barrier, another block, a body, out of the block's plates room), at
* the cast and again at its completion; a shove refused at completion ends
* the cast with nothing, as any target that no longer holds. The block then
* lands as a push lands (ShoveStoneBlock), the warrior its pusher, so a plate
* it comes to rest on is held on the warrior's account.
*
* Heave also lifts a challenge vault's portcullis for good, shut or held open
* on a winch window (FS-9TR4A §C R24): at completion the world's lift entry
* point, reached through its own port, PortcullisLifter, which the session
* supplies in the page's PageEntryPoints, opens it for the floor's life, or
* refuses one already open with no window running, nothing spent. The gate is
* never a target: it opens only by its seals (ADR-0092), and a secret door or
* a pit is none either. FS-X2CMM §B R12, §J R52 as reconciled at wave 2.
**/

// ErrBlockWontShove is a Heave whose block may not go the way it is shoved.
var ErrBlockWontShove = errors.New("the stone block may not be shoved that way")

// ErrNoPortcullises refuses a Heave on a portcullis in a world that supplies
// no lift entry point.
var ErrNoPortcullises = errors.New("the world lifts no portcullis")

// PortcullisLifter is the world's lift entry point: it opens the portcullis
// portcullis for good for lifter, a member id, stopping any window, or
// refuses with it left as it was. FS-9TR4A §C R24.
type PortcullisLifter interface {
	LiftPortcullis(portcullis, lifter uuid.UUID) error
}

// isHeaveTarget is whether e is one of Heave's targets, a stone block or a
// portcullis (pageInteractables), judged with the page's range before
// gateHeave. A portcullis's state is the lift entry point's to judge.
func isHeaveTarget(e *ecs.Entity) bool {
	return isStoneBlock(e) || isPortcullis(e)
}

// isStoneBlock is whether e is a stone block.
func isStoneBlock(e *ecs.Entity) bool {
	return e.HasComponent(ecs.ComponentTypeStoneBlock)
}

// isPortcullis is whether e is a vault's portcullis: a barrier of that kind,
// never the gate, a secret door, a secret shortcut or a pit.
func isPortcullis(e *ecs.Entity) bool {
	bc, ok := e.GetComponent(ecs.ComponentTypeBarrier)
	return ok && bc.(*components.BarrierComponent).Kind == components.BarrierPortcullis
}

// enterHeave has Heave's effect on a portcullis: the world lifts it for the
// caster, or its refusal comes back as the cast's. A stone block is no entry
// point's: resolveHeave shoves it.
func enterHeave(cast BookCast) error {
	if !isPortcullis(cast.Target) {
		return nil
	}
	if cast.Portcullises == nil {
		return ErrNoPortcullises
	}
	return cast.Portcullises.LiftPortcullis(cast.Target.ID, memberIDOf(cast.Caster))
}

// gateHeave is Heave's own condition, its target in range already: for a
// stone block, the cell beyond it, away from the warrior, one a push may take
// it to over the floor's cells. A portcullis has none: the lift entry point
// judges it at completion.
func gateHeave(world *ecs.EntityManager, cast BookCast) error {
	if isPortcullis(cast.Target) {
		return nil
	}
	dx, dy, ok := heaveWay(cast)
	if !ok || !StoneBlockShovable(cast.Cells, cast.Target, dx, dy, world.GetAllEntities()) {
		return ErrBlockWontShove
	}
	return nil
}

// resolveHeave shoves the block, gateHeave having passed on this tick; a
// portcullis was lifted by enterHeave.
func resolveHeave(world *ecs.EntityManager, cast BookCast) {
	if !isStoneBlock(cast.Target) {
		return
	}
	if dx, dy, ok := heaveWay(cast); ok {
		ShoveStoneBlock(cast.Cells, cast.Target, dx, dy, cast.Caster.ID, world.GetAllEntities())
	}
}

// heaveWay is the unit step away from the warrior that the block is shoved:
// along x when the warrior stands at least as far off along x as along y,
// else along y. False with the warrior on the block's centre.
func heaveWay(cast BookCast) (dx, dy int, ok bool) {
	from, placed := bodyCentre(cast.Caster)
	to, standing := bodyCentre(cast.Target)
	if !placed || !standing {
		return 0, 0, false
	}
	offX, offY := to.X-from.X, to.Y-from.Y
	switch {
	case offX == 0 && offY == 0:
		return 0, 0, false
	case math.Abs(offX) >= math.Abs(offY):
		return int(math.Copysign(1, offX)), 0, true
	default:
		return 0, int(math.Copysign(1, offY)), true
	}
}
