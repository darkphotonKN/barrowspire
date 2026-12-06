package systems

import (
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/*
tetherGroup is one tethered group's tally over a tick (FS-THHST §C R12): a
camp, keyed by its tag, or a tethered monster of no camp alone, keyed by its
own id. Only members not returning are counted.
*/
type tetherGroup struct {
	key     uuid.UUID
	beyond  bool // a member stands farther than the tether radius from the anchor
	hunting bool // a member has a target
	engaged bool // a member has hunted since the group last stood at its post
	away    bool // a member stands beyond the home radius of its home
}

// resets is whether the group resets this tick: a member is past the tether,
// or an engaged group has no one left to hunt while a member is away from
// home (R12).
func (g tetherGroup) resets() bool {
	return g.beyond || (g.engaged && !g.hunting && g.away)
}

// settled is whether the group stands at its post with no one to hunt: its
// engagement is over.
func (g tetherGroup) settled() bool {
	return !g.hunting && !g.away
}

// groupKey is the group a tethered monster resets with: its camp, or itself.
func groupKey(entity *ecs.Entity, monster *components.MonsterComponent) uuid.UUID {
	if monster.Camp != uuid.Nil {
		return monster.Camp
	}
	return entity.ID
}

/*
tally counts a tethered monster that is not returning into its group, once
its target is settled for the tick: had is the target it held before. A
monster that held or holds a target is engaged.
*/
func (s *MonsterAISystem) tally(entity *ecs.Entity, monster *components.MonsterComponent, at *components.TransformComponent, had uuid.UUID) {
	if monster.Tether.Radius <= 0 || monster.Returning {
		return
	}
	if had != uuid.Nil || monster.Target != uuid.Nil {
		monster.Engaged = true
	}

	key := groupKey(entity, monster)
	i := 0
	for i < len(s.tethers) && s.tethers[i].key != key {
		i++
	}
	if i == len(s.tethers) {
		s.tethers = append(s.tethers, tetherGroup{key: key})
	}
	g := &s.tethers[i]
	g.beyond = g.beyond || math.Hypot(at.X-monster.Tether.X, at.Y-monster.Tether.Y) > monster.Tether.Radius
	g.hunting = g.hunting || monster.Target != uuid.Nil
	g.engaged = g.engaged || monster.Engaged
	g.away = g.away || math.Hypot(at.X-monster.HomeX, at.Y-monster.HomeY) > constants.MonsterHomeRadius
}

/*
resetTethers resets every tethered group its tally says resets this tick,
every living member at once, returning ones included (R12, R13); a group
standing at its post with no one to hunt is no longer engaged. Untethered
monsters are never touched (R15). Runs once the tick's targets and camp pulls
are settled.
*/
func (s *MonsterAISystem) resetTethers(entities []*ecs.Entity) {
	if len(s.tethers) == 0 {
		return
	}
	defer func() { s.tethers = s.tethers[:0] }()

	for _, entity := range entities {
		mc, isMonster := entity.GetComponent(ecs.ComponentTypeEnemy)
		if !isMonster || !alive(entity) {
			continue
		}
		monster := mc.(*components.MonsterComponent)
		if monster.Tether.Radius <= 0 {
			continue
		}
		key := groupKey(entity, monster)
		for _, g := range s.tethers {
			if g.key != key {
				continue
			}
			if g.resets() {
				reset(entity, monster)
			} else if g.settled() {
				monster.Engaged = false
			}
			break
		}
	}
}

/*
reset is one tethered monster's reset (FS-THHST §C R13): its target,
retaliation, taunt, wind-up, claw show, stun and any pending ability or
strike dropped, a call armed again, its health full, and it returns home for at most
MonsterReturnSeconds (R14).
*/
func reset(entity *ecs.Entity, monster *components.MonsterComponent) {
	monster.Target, monster.LastAttacker = uuid.Nil, uuid.Nil
	monster.Retaliating, monster.Taunted, monster.Engaged = false, false, false
	monster.WindUpRemaining, monster.ClawShowRemaining, monster.StunRemaining = 0, 0, 0
	monster.AbilityPending = components.PendingAbility{}
	monster.CallSpent = false // armed again (FS-RSRDG §D R28)
	monster.Wander = components.Wandering{}
	forget(&monster.Route)
	monster.Returning, monster.ReturnRemaining = true, constants.MonsterReturnSeconds

	if ic, ok := entity.GetComponent(ecs.ComponentTypeAttackIntent); ok {
		intents := ic.(*components.AttackIntentComponent)
		intents.Pending = intents.Pending[:0]
	}
	if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
		health := hc.(*components.HealthComponent)
		health.CurrentHealth = health.MaxHealth
	}
}

/*
goHome runs a returning monster's tick (FS-THHST §C R14): it answers no hit
and walks home at its move speed, by path on a dungeon floor, until it stands
within the home radius of home or its window runs out. Then it is an
ordinary monster again, and false says so: the rest of its tick is an
ordinary one.
*/
func (s *MonsterAISystem) goHome(deltaTime float64, monster *components.MonsterComponent, at *components.TransformComponent, velocity *components.VelocityComponent) bool {
	monster.LastAttacker = uuid.Nil
	monster.ReturnRemaining -= deltaTime
	if math.Hypot(monster.HomeX-at.X, monster.HomeY-at.Y) <= constants.MonsterHomeRadius || monster.ReturnRemaining <= stunEpsilon {
		monster.Returning, monster.ReturnRemaining = false, 0
		forget(&monster.Route)
		return false
	}
	x, y := s.towards(monster, at, monster.HomeX, monster.HomeY)
	faceAt(monster, at, x, y)
	velocity.VX, velocity.VY = monster.FacingX, monster.FacingY
	monster.Action = components.MonsterActionMove
	return true
}
