package systems

import (
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/*
	Monster abilities: a monster's one special move, sheet data copied onto it
	at spawn. The MonsterAISystem chooses one in place of a swing and winds it
	up, its area or cone fixed where it will land; the CombatSystem lands it on
	delvers only, at the monster's level damage × the ability's multiplier.
	FS-C8VM7 §B R10-R14.
*/

// abilityReady reports whether a hunting monster uses its ability now, in
// place of starting its next swing: it has one, cooled, its attack interval
// has elapsed, and its target stands inside the ability's distances (and, for
// a shot, in sight by the shot sight test). FS-C8VM7 §B R12.
func (s *MonsterAISystem) abilityReady(monster *components.MonsterComponent, at *components.TransformComponent, target quarry) bool {
	ability := monster.Ability
	// a death burst and a call are never chosen by range
	if ability.Kind == "" || ability.Shape == components.AbilityDeathBurst || ability.Shape == components.AbilityCall {
		return false
	}
	if monster.AbilityCooldown > 0 || monster.AttackCooldown > 0 {
		return false
	}
	d := distance(at, target.at)
	if d < ability.MinRange || d > ability.MaxRange {
		return false
	}
	switch ability.Shape {
	case components.AbilityShots, components.AbilityLeap, components.AbilityCharge:
		// a leap (a charge's rush is one) has no shot: its sight is the thin
		// flight, its body's clearance tested as it leaves (R15)
		return s.clear(at.X, at.Y, target.at.X, target.at.Y, ability.ShotRadius)
	}
	return true
}

// clear reports whether a body of half-size half moving straight from a to b
// overlaps only walkable cells; with no grid, always.
func (s *MonsterAISystem) clear(ax, ay, bx, by, half float64) bool {
	return s.grid == nil || s.grid.Clear(ax, ay, bx, by, half)
}

// startAbility stands a monster, faces its target and winds its ability up,
// fixed where it stands and the way it faces now, or for a leap or a charge on
// the point its target stands on now, a charge's cone facing the way it will
// rush. Its cooldown starts here, and the ability takes the swing's place in
// the attack interval. FS-C8VM7 §B R12, R13, R15; FS-94CK3 §H R40.
func startAbility(monster *components.MonsterComponent, at *components.TransformComponent, velocity *components.VelocityComponent, target quarry) {
	velocity.VX, velocity.VY = 0, 0
	face(monster, at, target.at)
	monster.AttackCooldown = monster.AttackInterval
	monster.AbilityCooldown = monster.Ability.Cooldown
	pending := components.PendingAbility{
		Remaining: monster.Ability.WindUp,
		X:         at.X,
		Y:         at.Y,
		FacingX:   monster.FacingX,
		FacingY:   monster.FacingY,
	}
	if travels(monster.Ability) {
		pending.Remaining += monster.Ability.LeapTime
		pending.X, pending.Y = target.at.X, target.at.Y
	}
	monster.AbilityPending = pending
	monster.Action = components.MonsterActionAbility
}

// windUpAbility holds a monster still through its ability's wind-up and, when
// it ends, hands the ability to the CombatSystem. An area or cone lands where
// it was fixed, whoever is left to hit; a shot keeps turning to its target and
// leaves at where they stand at the end, and with no target is not loosed. A
// leap, or a charge, runs as pounce does. FS-C8VM7 §B R13, R15, §Edge States.
func (s *MonsterAISystem) windUpAbility(
	deltaTime float64,
	entity *ecs.Entity,
	monster *components.MonsterComponent,
	at *components.TransformComponent,
	velocity *components.VelocityComponent,
	target quarry,
	hunting bool,
) {
	velocity.VX, velocity.VY = 0, 0
	monster.Action = components.MonsterActionAbility
	if travels(monster.Ability) {
		s.pounce(deltaTime, entity, monster, at)
		return
	}
	if monster.Ability.Shape == components.AbilityCall {
		s.windUpCall(deltaTime, entity, monster, target, hunting)
		return
	}
	shot := monster.Ability.Shape == components.AbilityShots
	if shot && hunting {
		face(monster, at, target.at)
	}

	pending := &monster.AbilityPending
	pending.Remaining -= deltaTime
	if pending.Remaining > 0 {
		return
	}
	fixed := *pending
	*pending = components.PendingAbility{}

	if !shot {
		strike(entity, components.AttackIntent{
			Kind:    components.AttackMonsterAbility,
			TargetX: fixed.X,
			TargetY: fixed.Y,
			FacingX: fixed.FacingX,
			FacingY: fixed.FacingY,
		})
		return
	}
	if hunting {
		strike(entity, components.AttackIntent{
			Kind:    components.AttackMonsterAbility,
			TargetX: target.at.X,
			TargetY: target.at.Y,
		})
	}
}

// travels reports whether an ability moves its monster to where it lands: a
// leap, and a charge, whose rush is the leap's travel (FS-94CK3 D13).
func travels(ability components.MonsterAbility) bool {
	return ability.Shape == components.AbilityLeap || ability.Shape == components.AbilityCharge
}

/*
pounce runs a leap on by a tick: its wind-up, then, if the straight line to the
aimed point is clear for its body, the leap there over its leap time,
colliding with nothing, and the landing, its area centred where it stands. A
line not clear as the wind-up ends calls it off, its cooldown spent; so it
never leaves the floor's walkable cells. With no grid, as on a floor of
buildings, there are no walkable cells to test the line against, and it is
called off the same way, so it never leaps through a house wall.
FS-C8VM7 §B R15.

A charge is the same travel kept to the ground, its rush ignoring the pillars
and furniture it passes over (FS-94CK3 §H R40, §Edge States "The charge's rush
path crosses a pillar"), but never a wall: on a floor with no grid, as the
fields and the castle floors are, a line crossing a `wall` keep-out calls it
off the same way, and otherwise it rushes, the MovementSystem pushing it out
of any rect it lands in. Its landing is its cone, from where it lands along
the rush.

The leap moves the monster itself, the one place the AI does: the
MovementSystem would collide it.
*/
func (s *MonsterAISystem) pounce(deltaTime float64, entity *ecs.Entity, monster *components.MonsterComponent, at *components.TransformComponent) {
	pending := &monster.AbilityPending
	leap := monster.Ability.LeapTime
	pending.Remaining -= deltaTime

	if !pending.Leaping {
		if pending.Remaining > leap {
			return
		}
		if s.calledOff(monster.Ability, at, pending) {
			*pending = components.PendingAbility{}
			monster.Action = components.MonsterActionIdle
			return
		}
		pending.Leaping = true
		pending.FromX, pending.FromY = at.X, at.Y
	}

	if pending.Remaining > 0 {
		flown := 1 - pending.Remaining/leap
		at.X = pending.FromX + (pending.X-pending.FromX)*flown
		at.Y = pending.FromY + (pending.Y-pending.FromY)*flown
		return
	}
	at.X, at.Y = pending.X, pending.Y
	landed := *pending
	*pending = components.PendingAbility{}
	strike(entity, components.AttackIntent{
		Kind:    components.AttackMonsterAbility,
		TargetX: at.X,
		TargetY: at.Y,
		FacingX: landed.FacingX,
		FacingY: landed.FacingY,
	})
}

// calledOff reports whether a leap's line, as its wind-up ends, is not clear
// for its body on the floor's walkable cells, or there are none to test; a
// charge's where a grid says so or the line crosses a `wall` keep-out, its
// rush otherwise ignoring what it passes over.
func (s *MonsterAISystem) calledOff(ability components.MonsterAbility, at *components.TransformComponent, pending *components.PendingAbility) bool {
	if ability.Shape == components.AbilityCharge && crossesWall(s.entities, at.X, at.Y, pending.X, pending.Y) {
		return true
	}
	if s.grid == nil {
		return ability.Shape != components.AbilityCharge
	}
	return !s.grid.Clear(at.X, at.Y, pending.X, pending.Y, constants.PlayerRadius)
}

// crossesWall reports whether the line from a to b passes through the inside
// of a `wall` keep-out, a castle floor's wall; pillars, furniture and every
// other keep-out are passed over.
func crossesWall(entities []*ecs.Entity, ax, ay, bx, by float64) bool {
	for _, entity := range entities {
		wc, ok := entity.GetComponent(ecs.ComponentTypeWall)
		if !ok || wc.(*components.WallComponent).Dressing != components.WallDressingWall {
			continue
		}
		if wall, ok := blockerOf(entity, ecs.ComponentTypeWall); ok && lineCrosses(ax, ay, bx, by, wall) {
			return true
		}
	}
	return false
}

// lineCrosses reports whether the segment from a to b passes through the
// rect's inside; one only running along an edge or touching a corner does not.
func lineCrosses(ax, ay, bx, by float64, rect blocker) bool {
	x0, y0, x1, y1 := extent(rect)
	enter, exit := 0.0, 1.0
	for _, axis := range [2]struct{ from, by, lo, hi float64 }{
		{ax, bx - ax, x0, x1},
		{ay, by - ay, y0, y1},
	} {
		if axis.by == 0 {
			if axis.from <= axis.lo || axis.from >= axis.hi {
				return false
			}
			continue
		}
		t0, t1 := (axis.lo-axis.from)/axis.by, (axis.hi-axis.from)/axis.by
		enter, exit = max(enter, min(t0, t1)), min(exit, max(t0, t1))
		if enter >= exit {
			return false
		}
	}
	return true
}

// landAbility lands a monster's ability as its wind-up ends: its area or cone
// on every hunted body in it (huntedHit), or its shots. Each hit is the monster's level damage
// (an elite's or champion's, as its Combat holds it) × the multiplier,
// physical, with the base crit, mitigated. FS-C8VM7 §B R14.
func (s *CombatSystem) landAbility(attacker *ecs.Entity, intent components.AttackIntent, entities []*ecs.Entity) {
	mc, ok := attacker.GetComponent(ecs.ComponentTypeEnemy)
	if !ok {
		return
	}
	ability := mc.(*components.MonsterComponent).Ability
	spec := attackSpec{damageType: components.DamagePhysical, scaling: scaleNone, coefficient: ability.Multiplier}

	switch ability.Shape {
	case components.AbilityAreaAroundSelf, components.AbilityLeap:
		s.abilityArea(attacker, intent.TargetX, intent.TargetY, ability.Radius, spec, entities)
	case components.AbilityCone, components.AbilityCharge:
		s.abilityCone(attacker, intent, ability, spec, entities)
	case components.AbilityShots:
		tc, ok := attacker.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			return
		}
		spec.projectile = abilityShots(ability)
		s.fire(attacker, tc.(*components.TransformComponent), intent.TargetX, intent.TargetY, spec)
	}
}

// abilityArea hits every hunted body that overlaps the circle.
func (s *CombatSystem) abilityArea(attacker *ecs.Entity, x, y, radius float64, spec attackSpec, entities []*ecs.Entity) {
	s.areaHit(s.snapshot(attacker, spec), x, y, radius, entities)
}

// areaHit lands one hit on every hunted body that overlaps the circle.
func (s *CombatSystem) areaHit(attack components.AttackSnapshot, x, y, radius float64, entities []*ecs.Entity) {
	for _, target := range huntedHit(attack, entities, s.playerDamage) {
		to := target.at
		if math.Hypot(to.X-x, to.Y-y) <= radius+constants.PlayerRadius {
			s.applyHit(attack, target.entity)
		}
	}
}

// abilityCone hits every hunted body whose centre is within the cone's reach of its
// apex and within half its angle of its facing. A charge's cone also hits any
// body covering its apex, the point it lands on; a cleave's apex is the
// cleaver's own centre, and a body behind that is outside it.
func (s *CombatSystem) abilityCone(attacker *ecs.Entity, intent components.AttackIntent, ability components.MonsterAbility, spec attackSpec, entities []*ecs.Entity) {
	attack := s.snapshot(attacker, spec)
	facing := math.Atan2(intent.FacingY, intent.FacingX)
	halfArc := ability.Arc / 2 * math.Pi / 180
	charge := ability.Shape == components.AbilityCharge
	for _, target := range huntedHit(attack, entities, s.playerDamage) {
		dx, dy := target.at.X-intent.TargetX, target.at.Y-intent.TargetY
		d := math.Hypot(dx, dy)
		if d > ability.Radius {
			continue
		}
		onApex := charge && d <= constants.PlayerRadius
		if !onApex && math.Abs(normalizeAngle(math.Atan2(dy, dx)-facing)) > halfArc {
			continue
		}
		s.applyHit(attack, target.entity)
	}
}

// placedBody is a body an ability may hit, and where it stands.
type placedBody struct {
	entity *ecs.Entity
	at     *components.TransformComponent
}

// huntedHit is every body the attack may land on: a monster's ability hits
// the bodies monsters hunt, a delver in play, an ally and a peaceful
// encounter NPC (FS-4EC7Z §A R3), never a monster, a caged captive or
// anything else with health. A standing hound is hunted (chased and struck
// in melee, by shots too) but an area or cone spares it: monster area
// abilities strike delvers (FS-X2CMM "Reconciled at review (wave 1)").
func huntedHit(attack components.AttackSnapshot, entities []*ecs.Entity, playerDamage PlayerDamage) []placedBody {
	var out []placedBody
	for _, entity := range entities {
		if !BodyKindOf(entity).StruckByArea() || !CanHit(attack, entity, playerDamage) {
			continue
		}
		tc, ok := entity.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		out = append(out, placedBody{entity: entity, at: tc.(*components.TransformComponent)})
	}
	return out
}

// abilityShots is a shot ability's projectiles: Shots of them, Fan degrees
// apart and centred on the aim.
func abilityShots(ability components.MonsterAbility) projectileSpec {
	n := max(ability.Shots, 1)
	fan := ability.Fan * math.Pi / 180
	spread := make([]float64, n)
	for i := range spread {
		spread[i] = (float64(i) - float64(n-1)/2) * fan
	}
	return projectileSpec{
		kind:        ability.ProjectileType,
		speed:       ability.ShotSpeed,
		maxDistance: ability.ShotMaxFlight,
		radius:      ability.ShotRadius,
		spread:      spread,
	}
}

// armBurst lights a dead monster's death burst on its corpse: its fuse, its
// centre where the corpse lies, and its hit snapshotted now, at the damage it
// had at its death (an elite's if it was one). FS-C8VM7 §B R16.
func armBurst(entity *ecs.Entity, monster *components.MonsterComponent) {
	tc, ok := entity.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return
	}
	at := tc.(*components.TransformComponent)
	monster.AbilityPending = components.PendingAbility{
		Remaining: monster.Ability.WindUp,
		X:         at.X,
		Y:         at.Y,
		Attack: bareSnapshot(entity, attackSpec{
			damageType:  components.DamagePhysical,
			scaling:     scaleNone,
			coefficient: monster.Ability.Multiplier,
		}),
	}
}

// burnFuses runs every corpse's death burst fuse on by a tick and lands each
// that ends, once, on every hunted body in its circle, credited to the dead
// monster. FS-C8VM7 §B R16.
func (s *CombatSystem) burnFuses(deltaTime float64, entities []*ecs.Entity) {
	for _, entity := range entities {
		mc, ok := entity.GetComponent(ecs.ComponentTypeEnemy)
		if !ok {
			continue
		}
		monster := mc.(*components.MonsterComponent)
		pending := &monster.AbilityPending
		if monster.Ability.Shape != components.AbilityDeathBurst || pending.Remaining <= 0 {
			continue
		}
		pending.Remaining -= deltaTime
		if pending.Remaining > 0 {
			continue
		}
		burst := *pending
		*pending = components.PendingAbility{}
		s.areaHit(burst.Attack, burst.X, burst.Y, monster.Ability.Radius, entities)
	}
}

/*
Court is a boss's chamber of dormant dead as the monster AI calls them up
(FS-RSRDG §D R26): owned here, so the systems never import the field
population behind it.
*/
type Court interface {
	// WakeCourt wakes, on waker, every dormant slot in the chamber of the
	// boss king that is occupied now, as if a player had walked up (FS-THHST
	// §E R20); an unoccupied one is skipped.
	WakeCourt(king, waker uuid.UUID)
}

// callsCourt reports whether a hunting monster with a call, armed, starts it
// now: its health has fallen to CallThreshold of its maximum or below. Damage
// taken alone moves it; who has fallen does not. One armed again by a call
// that found no one waits for its next target. FS-RSRDG §D R26, R28-R30.
func callsCourt(entity *ecs.Entity, monster *components.MonsterComponent) bool {
	if monster.Ability.Shape != components.AbilityCall || monster.CallSpent {
		return false
	}
	hc, ok := entity.GetComponent(ecs.ComponentTypeHealth)
	if !ok {
		return false
	}
	health := hc.(*components.HealthComponent)
	return float64(health.CurrentHealth) <= float64(health.MaxHealth)*components.CallThreshold
}

// startCall stands a monster, faces its target and winds its call up,
// spending it for the engagement. FS-RSRDG §D R26, R28.
func startCall(monster *components.MonsterComponent, at *components.TransformComponent, velocity *components.VelocityComponent, target quarry) {
	velocity.VX, velocity.VY = 0, 0
	face(monster, at, target.at)
	monster.CallSpent = true
	monster.AbilityPending = components.PendingAbility{Remaining: monster.Ability.WindUp, X: at.X, Y: at.Y}
	monster.Action = components.MonsterActionAbility
}

/*
windUpCall holds a monster through its call's wind-up and, as it ends, asks its
court to wake on its target or, with that one fallen or gone, on the nearest
player in play inside its chamber (its tether). With no one there nothing
wakes and it is armed again, as for a call that never landed. A stun, a reset
or its death meanwhile drops the wind-up before this (stun, reset; a dead
monster does not think), so nothing lands. FS-RSRDG §D R26, R29.
*/
func (s *MonsterAISystem) windUpCall(deltaTime float64, entity *ecs.Entity, monster *components.MonsterComponent, target quarry, hunting bool) {
	pending := &monster.AbilityPending
	pending.Remaining -= deltaTime
	if pending.Remaining > 0 {
		return
	}
	*pending = components.PendingAbility{}

	waker, found := target.id, hunting
	if !found {
		waker, found = nearestInChamber(monster.Tether, s.entities)
	}
	if !found {
		monster.CallSpent = false
		return
	}
	if s.Court != nil {
		s.Court.WakeCourt(entity.ID, waker)
	}
}

// nearestInChamber is the player in play standing nearest the chamber's
// centre, within its radius; not ok with none. A fallen player never counts.
func nearestInChamber(chamber components.Tether, entities []*ecs.Entity) (uuid.UUID, bool) {
	best, bestDistance := uuid.Nil, math.Inf(1)
	for _, entity := range entities {
		if !InPlay(entity) {
			continue
		}
		tc, ok := entity.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		at := tc.(*components.TransformComponent)
		if d := math.Hypot(at.X-chamber.X, at.Y-chamber.Y); d <= chamber.Radius && d < bestDistance {
			best, bestDistance = entity.ID, d
		}
	}
	return best, best != uuid.Nil
}
