package systems

import (
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// timedOpenEpsilon absorbs the float error of counting a whole timed open in
// tick-sized steps, so 1.5 s of ticks always reaches it.
const timedOpenEpsilon = 1e-9

// CompletedTimedOpen is one timed open whose time has passed: the delver's
// body, the target it was working, what completing it does and, for an
// offering, the item it sends home.
type CompletedTimedOpen struct {
	DelverEntityID uuid.UUID
	TargetID       uuid.UUID
	TargetKind     components.TimedTargetKind
	ItemID         uuid.UUID
}

/*
TimedOpenSystem counts each delver's timed open, and cancels it.
FS-MQYEX §Requirements 2, 4–14, 16, 28–33. A timed open is any timed interact:
its target kind says what completing it does (opening a container, searching a
secret door, FS-5FZ4J §F R38), and every kind counts and cancels by the same
rules; "container" below is whatever its target is.

A timed open starts at zero on the reach. Every tick from the one that applied
the reach counts the tick's simulation time on it, and the first tick to find
the whole duration already counted completes it: at 30 ticks a second a 1.5 s
timed open completes on the 45th tick after the reach's, never earlier. A
completed one leaves the body and is reported; opening the container is the
caller's.

A timed open is cancelled on the tick that finds its delver out of play or gone
from the world, their body not where it stood at the reach, health lost to the
tick's combat, an attack or cast of theirs gone off in it, the container out
of reach or gone, or, for a force, the reliquary no longer locked (FS-9TR4A
§B R18). A cancel is judged before the timer's end, leaves the body
silently and is reported to nobody; nothing else cancels: not a drink, an
equip, a take, a door, a parried strike, a heal, nor what a cast made before
the reach still does.

Any number of delvers may have a timed open on one container, each counted
and cancelled on its own. The first to complete is the one reported, and every
other timed open on that container ends on the same tick. An offering is the
exception: each is the delver's own, so every one that completes is reported
and none ends another (FS-544VP §B R13).
*/
type TimedOpenSystem struct {
	em *ecs.EntityManager
}

func NewTimedOpenSystem(em *ecs.EntityManager) *TimedOpenSystem {
	return &TimedOpenSystem{em: em}
}

// Start begins the delver's timed open of kind on the target, from zero,
// where the body stands now. It takes the place of one the delver had on
// another target; on the target they are already working it changes nothing,
// so a second reach neither restarts nor shortens the time (§Requirements 12).
func (s *TimedOpenSystem) Start(delver *ecs.Entity, targetID uuid.UUID, kind components.TimedTargetKind, duration float64) {
	if oc, ok := delver.GetComponent(ecs.ComponentTypeTimedOpen); ok && oc.(*components.TimedOpenComponent).TargetID == targetID {
		return
	}
	open := &components.TimedOpenComponent{TargetID: targetID, TargetKind: kind, Duration: duration}
	if tc, ok := delver.GetComponent(ecs.ComponentTypeTransform); ok {
		at := tc.(*components.TransformComponent)
		open.FromX, open.FromY = at.X, at.Y
		open.ReachX, open.ReachY = at.X, at.Y
	}
	if hc, ok := delver.GetComponent(ecs.ComponentTypeHealth); ok {
		open.HealthBeforeCombat = hc.(*components.HealthComponent).CurrentHealth
	}
	delver.AddComponent(open)
}

// StartOffering begins the delver's offering of the bag item itemID at the
// Altar of Transferring Light, a timed open of kind offer started as Start
// starts one. A second request while their offering at that altar runs
// changes nothing, the item it names included. FS-544VP §B R12-R13.
func (s *TimedOpenSystem) StartOffering(delver *ecs.Entity, altarID, itemID uuid.UUID, duration float64) {
	if oc, ok := delver.GetComponent(ecs.ComponentTypeTimedOpen); ok && oc.(*components.TimedOpenComponent).TargetID == altarID {
		return
	}
	s.Start(delver, altarID, components.TimedTargetOffer, duration)
	if oc, ok := delver.GetComponent(ecs.ComponentTypeTimedOpen); ok {
		oc.(*components.TimedOpenComponent).ItemID = itemID
	}
}

// StartAfar begins the delver's timed open of kind on the target as Start
// does, its reach measured from (x, y), a point beside the target, for as long
// as it runs: Far Hand's, worked from a distance (FS-X2CMM §J R50). The body's
// own place is still where it must stay.
func (s *TimedOpenSystem) StartAfar(delver *ecs.Entity, targetID uuid.UUID, kind components.TimedTargetKind, duration, x, y float64) {
	s.Start(delver, targetID, kind, duration)
	if oc, ok := delver.GetComponent(ecs.ComponentTypeTimedOpen); ok {
		open := oc.(*components.TimedOpenComponent)
		open.ReachX, open.ReachY = x, y
	}
}

// MarkHealth notes the health each timed open's delver takes into the tick's
// combat, the one place a hit costs health: Update, after it, reads a hit from
// the health that is missing. A heal or a change of gear earlier in the tick
// is already counted, so neither hides a hit nor passes for one.
func (s *TimedOpenSystem) MarkHealth(entities []*ecs.Entity) {
	for _, entity := range entities {
		oc, ok := entity.GetComponent(ecs.ComponentTypeTimedOpen)
		if !ok {
			continue
		}
		if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
			oc.(*components.TimedOpenComponent).HealthBeforeCombat = hc.(*components.HealthComponent).CurrentHealth
		}
	}
}

// Update is the tick on every timed open, after the tick's movement and
// combat: a cancelled one leaves the body, the rest count the tick, and the
// ones that completed on it are reported, in the order of entities, one to a
// container. attackers is the bodies whose attack or cast went off in the
// tick's combat (CombatSystem.Attackers): theirs is cancelled on this tick and
// on no later one, and a body among them with no timed open is passed over.
// FS-MQYEX §Change: An attack cancels the timed open, R28–R31.
func (s *TimedOpenSystem) Update(deltaTime float64, entities []*ecs.Entity, attackers []uuid.UUID) []CompletedTimedOpen {
	var completed []CompletedTimedOpen
	for _, entity := range entities {
		oc, ok := entity.GetComponent(ecs.ComponentTypeTimedOpen)
		if !ok {
			continue
		}
		open := oc.(*components.TimedOpenComponent)
		// a cancel is judged before the timer's end: one on the last tick
		// opens nothing (§Requirements 10)
		if s.cancelled(entity, open, slices.Contains(attackers, entity.ID)) {
			entity.RemoveComponent(ecs.ComponentTypeTimedOpen)
			continue
		}
		if open.Elapsed >= open.Duration-timedOpenEpsilon {
			entity.RemoveComponent(ecs.ComponentTypeTimedOpen)
			// two that complete on one tick open the container once: the
			// first in the tick's order is the one reported (§Requirements
			// 16); every offering is reported, each the delver's own
			// (FS-544VP §B R13)
			if open.TargetKind == components.TimedTargetOffer || !completedOn(completed, open.TargetID) {
				completed = append(completed, CompletedTimedOpen{DelverEntityID: entity.ID, TargetID: open.TargetID, TargetKind: open.TargetKind, ItemID: open.ItemID})
			}
			continue
		}
		open.Elapsed += deltaTime
	}
	// the first to finish opens the container for all: every other timed open
	// on it ends on this tick, wherever its body stood in the tick's order
	// (§Requirements 16)
	if len(completed) > 0 {
		for _, entity := range entities {
			oc, ok := entity.GetComponent(ecs.ComponentTypeTimedOpen)
			if ok && completedOn(completed, oc.(*components.TimedOpenComponent).TargetID) {
				entity.RemoveComponent(ecs.ComponentTypeTimedOpen)
			}
		}
	}
	return completed
}

// completedOn is whether one of the completed timed opens was on the target
// and ends the others on it: every kind but an offering, which ends no other
// (FS-544VP §B R13).
func completedOn(completed []CompletedTimedOpen, targetID uuid.UUID) bool {
	for _, done := range completed {
		if done.TargetKind != components.TimedTargetOffer && done.TargetID == targetID {
			return true
		}
	}
	return false
}

// cancelled is whether the tick's movement and combat left the delver's timed
// open cancelled; attacked is whether an attack or cast of theirs went off in
// the tick's combat. FS-MQYEX §Requirements 6–9, 28.
func (s *TimedOpenSystem) cancelled(delver *ecs.Entity, open *components.TimedOpenComponent, attacked bool) bool {
	// only a delver in play acts: one who died, escaped or was left behind
	// has none
	if !InPlay(delver) {
		return true
	}
	// nor has one whose body left the world on this tick: the tick's entities
	// were read before its intents took the body out (§Requirements 9)
	if _, stands := s.em.GetEntity(delver.ID); !stands {
		return true
	}
	// the body is not where it stood at the reach, whatever moved it; a body
	// with no place is in reach of nothing
	tc, placed := delver.GetComponent(ecs.ComponentTypeTransform)
	if !placed {
		return true
	}
	if at := tc.(*components.TransformComponent); at.X != open.FromX || at.Y != open.FromY {
		return true
	}
	// a hit cost the delver health in the tick's combat
	if hc, ok := delver.GetComponent(ecs.ComponentTypeHealth); ok {
		if hc.(*components.HealthComponent).CurrentHealth < open.HealthBeforeCombat {
			return true
		}
	}
	// an attack or cast of the delver's went off in the tick's combat
	if attacked {
		return true
	}
	// the container is out of reach, by the reach's own measure, or gone from
	// the world, as it is after a floor change
	container, ok := s.em.GetEntity(open.TargetID)
	if !ok {
		return true
	}
	// a force of a reliquary no longer locked has nothing to force: its key
	// unlocked it, or Pick the Lock opened it (FS-9TR4A §B R18, Edge States)
	if open.TargetKind == components.TimedTargetForce && !locked(container) {
		return true
	}
	return !withinInteractRangeOf(open.ReachX, open.ReachY, container)
}

// locked is whether e is a container under a lock, a locked reliquary.
func locked(e *ecs.Entity) bool {
	cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
	return ok && cc.(*components.ContainerComponent).Locked
}

// withinInteractRangeOf is whether the place (fromX, fromY) stands within
// the interact range of b; a thing with no place is in reach of nothing. A
// door-shaped target, a secret door, is measured to its rect's nearest point,
// as its reach is (FS-5FZ4J §F R38); a container to its centre, as ever.
func withinInteractRangeOf(fromX, fromY float64, b *ecs.Entity) bool {
	bc, ok := b.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return false
	}
	to := bc.(*components.TransformComponent)
	x, y := to.X, to.Y
	if dc, isDoor := b.GetComponent(ecs.ComponentTypeDoor); isDoor {
		door := dc.(*components.DoorComponent)
		x, y = min(max(fromX, to.X), to.X+door.Width), min(max(fromY, to.Y), to.Y+door.Height)
	}
	return WithinInteractRange(fromX, fromY, x, y)
}

// WithinInteractRange is whether two places are within the interact range of
// each other: the one measure for starting a reach and for staying in it
// (FS-MQYEX D5).
func WithinInteractRange(x, y, xTarget, yTarget float64) bool {
	distance := math.Sqrt(math.Pow(x-xTarget, 2) + math.Pow(y-yTarget, 2))
	return distance <= constants.DefaultInteractableRange
}
