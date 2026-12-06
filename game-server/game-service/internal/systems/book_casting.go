package systems

import (
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* Cast time (FS-X2CMM §D). A page with a cast time is not resolved on the tick
* it is taken: its caster starts casting it (BookComponent.Casting), and the
* tick counts it in simulation time, after its movement and combat, as a timed
* open is counted (FS-MQYEX). Once the cast time has run out the page's cost
* and target are judged again; if they hold it is paid for and has its effect
* through the same resolve an instant page takes, else it ends with nothing.
*
* A cast breaks, with no effect, no cost and no cooldown, on the tick that
* finds its caster out of play or gone from the world, their body not where it
* stood when the cast was taken (whatever moved it), health lost to the tick's
* combat, or an attack or cast of theirs gone off in it (R18). Every floor
* change ends it too, a return to a kept floor as well (EndCastOnFloorChange).
* A break is judged before the cast time's
* end: one on the last tick has no effect. Casting does not root (R20): walking
* is never refused, it breaks the cast.
**/

// castEpsilon absorbs the float error of counting a whole cast time in
// tick-sized steps, so 1 s of ticks always reaches it.
const castEpsilon = 1e-9

// castRangeSlackCells is how far past the page's range, in cells, a target
// may have shuffled by the cast's end and still count (R17).
const castRangeSlackCells = 1.0

// gateNotCasting: one cast at a time; a page cast while casting is refused,
// instant or not (R19).
func gateNotCasting(_ BookCast, book *components.BookComponent) error {
	if book.Casting != nil {
		return ErrAlreadyCasting
	}
	return nil
}

// BreakCast ends the body's cast in progress with nothing, as its world goes
// from under it: a body carried across a gate (FS-X2CMM §Change: Owner review
// 2026-12-06). Its book's cooldowns and uses stay as they are.
func BreakCast(entity *ecs.Entity) {
	if book, ok := bookOf(entity); ok {
		book.Casting = nil
	}
}

// startCasting begins the accepted cast from zero, where the caster stands
// now and with the health they hold now (R16).
func startCasting(cast BookCast, book *components.BookComponent) {
	casting := &components.BookCasting{
		Page:     cast.Page.ID,
		Total:    cast.Page.CastTime,
		TargetX:  cast.TargetX,
		TargetY:  cast.TargetY,
		CellSize: cast.CellSize,
	}
	if at, ok := bodyCentre(cast.Caster); ok {
		casting.FromX, casting.FromY = at.X, at.Y
	}
	if hc, ok := cast.Caster.GetComponent(ecs.ComponentTypeHealth); ok {
		casting.HealthBeforeCombat = hc.(*components.HealthComponent).CurrentHealth
	}
	if cast.Target != nil {
		casting.TargetID = cast.Target.ID
	}
	book.Casting = casting
}

// MarkHealth notes the health each casting delver takes into the tick's
// combat, the one place a hit costs health: AdvanceCasts, after it, reads a
// hit from the health that is missing. A heal earlier in the tick is already
// counted, so it neither hides a hit nor passes for one.
func (s *BookSystem) MarkHealth(entities []*ecs.Entity) {
	for _, entity := range entities {
		book, ok := bookOf(entity)
		if !ok || book.Casting == nil {
			continue
		}
		if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
			book.Casting.HealthBeforeCombat = hc.(*components.HealthComponent).CurrentHealth
		}
	}
}

// AdvanceCasts is the tick on every cast in progress, after the tick's
// movement and combat: a broken one ends with nothing, the rest count the
// tick, and one whose cast time runs out on it completes (R17): a 1 s page
// cast on a tick completes on the 60th at 60 Hz, its own counted. attackers is
// the bodies whose attack or cast went off in the tick's combat
// (CombatSystem.Attackers); ground is the floor a completed page has its
// effect on, a ground page's point judged again on it, and entries the
// world's entry points a completed page calls. What comes back is each
// completed page an entry point refused, for its caster to be told.
func (s *BookSystem) AdvanceCasts(deltaTime float64, entities []*ecs.Entity, attackers []uuid.UUID, ground BookGround, entries PageEntryPoints) []CastRefusal {
	var refused []CastRefusal
	for _, entity := range entities {
		book, ok := bookOf(entity)
		if !ok || book.Casting == nil {
			continue
		}
		casting := book.Casting
		if s.castBroken(entity, casting, slices.Contains(attackers, entity.ID)) {
			book.Casting = nil
			continue
		}
		if casting.Elapsed += deltaTime; casting.Elapsed >= casting.Total-castEpsilon {
			book.Casting = nil
			if err := s.complete(entity, book, casting, ground, entries); err != nil {
				refused = append(refused, CastRefusal{Member: memberIDOf(entity), Err: err})
			}
		}
	}
	return refused
}

// CastRefusal is a page whose cast completed and whose entry point then
// refused it, nothing spent: the caster, a member id, is told Err as an
// instant page's refusal is told (game's refusePage).
type CastRefusal struct {
	Member uuid.UUID
	Err    error
}

// castBroken is whether the tick's movement and combat broke the caster's
// cast; attacked is whether an attack or cast of theirs went off in it (R18).
func (s *BookSystem) castBroken(caster *ecs.Entity, casting *components.BookCasting, attacked bool) bool {
	if !InPlay(caster) {
		return true
	}
	// the tick's entities were read before its intents took the body out
	if _, stands := s.em.GetEntity(caster.ID); !stands {
		return true
	}
	if at, ok := bodyCentre(caster); ok && (at.X != casting.FromX || at.Y != casting.FromY) {
		return true
	}
	if hc, ok := caster.GetComponent(ecs.ComponentTypeHealth); ok &&
		hc.(*components.HealthComponent).CurrentHealth < casting.HealthBeforeCombat {
		return true
	}
	return attacked
}

// complete judges the page's cost and target once more, the target within
// range plus one cell, and the page's own conditions, and, if they hold, pays
// for the page and has its effect; if not, the cast ends with nothing (R17).
// A page that is an entry point may still be refused by the world: it too
// ends with nothing, and the refusal comes back for its caster to be told.
// A failed gate's is never told, as the cast's own are not.
func (s *BookSystem) complete(caster *ecs.Entity, book *components.BookComponent, casting *components.BookCasting, ground BookGround, entries PageEntryPoints) error {
	page, ok := classBooks[casting.Page]
	if !ok {
		return nil
	}
	cast := BookCast{
		Caster:          caster,
		Page:            page,
		TargetX:         casting.TargetX,
		TargetY:         casting.TargetY,
		Target:          s.castTarget(casting.TargetID),
		CellSize:        casting.CellSize,
		BookGround:      ground,
		PageEntryPoints: entries,
	}
	recheck := cast
	recheck.Page.RangeCells += castRangeSlackCells
	for _, gate := range []bookGate{gateInPlay, gateCost, gateTarget} {
		if gate(recheck, book) != nil {
			return nil
		}
	}
	if s.ownGate(cast) != nil {
		return nil
	}
	return s.resolve(cast, book)
}

// castTarget is the entity a cast named, nil when it named none or it is gone.
func (s *BookSystem) castTarget(id uuid.UUID) *ecs.Entity {
	if id == uuid.Nil {
		return nil
	}
	target, ok := s.em.GetEntity(id)
	if !ok {
		return nil
	}
	return target
}

// PointInWall is whether (x, y) lies inside a wall's rect, top-left corner
// in, the far edges out: no ground for a page's point (R14).
func PointInWall(entities []*ecs.Entity, x, y float64) bool {
	for _, entity := range entities {
		wall, ok := blockerOf(entity, ecs.ComponentTypeWall)
		if ok && x >= wall.x && x < wall.x+wall.w && y >= wall.y && y < wall.y+wall.h {
			return true
		}
	}
	return false
}
