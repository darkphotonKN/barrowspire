package systems

import (
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	CombatSystem is the only code that reduces Health. FS-77AB6 §Requirements 1–11.

	Handlers record attack intents as component data; this resolves them on the
	tick: cooldown, cost, delivery (a targeted strike, a cone, projectiles, a dash,
	a blink, an Arrow Rain), then each hit through the damage formula. A dash sets
	a charge going that the MovementSystem carries over the ticks after; this ends
	it once it is spent or stopped, or when a new cast lands. A blink is no charge:
	it moves its caster at once, as far as the Ground lets a body reach. An Arrow
	Rain is a floor entity this steps, its volleys falling on the ticks after.
	Projectile impacts detected earlier in the same tick are handed in by the ProjectileSystem and resolved here too.

	The worn uniques that ride on combat resolve here as well, every hit through
	applyHit so a kill they make is credited to the wearer: Gravewarden's Oath
	reflects a monster's strike, the Lantern of the Drowned gives projectiles
	pierce, and Ashwalk Greaves' dash lays a burning trail this pulses.
	FS-4R9M9 §Requirements 34–36.

	The mercenary's parry stance is server state here too (ADR-0030's
	exception): stances are raised before any strike resolves, and a monster
	strike landing on an open one is negated for a parry charge.
	FS-MAMHR §Requirements 10–21.

	The passive tree's kickers ride on combat too, read from the body's
	passive bonus (kickers.go): their stats change a row as a cast resolves,
	their rank-3 rules run on a resolved cast, a landing hit and an ended
	charge. FS-8RZ51 §F R29.
*/

// Impact is a projectile reaching a damageable entity, waiting to be resolved.
type Impact struct {
	Attack         components.AttackSnapshot
	TargetEntityID uuid.UUID
}

// KillRecord is one monster's death, produced exactly once, by the hit that took
// its health to 0. FS-77AB6 §Requirements 28–29. Consumers (experience, drops)
// read it in the same run; nothing about it is persisted or published here.
type KillRecord struct {
	MonsterEntityID uuid.UUID
	Archetype       components.MonsterArchetype
	Level           int
	Elite           bool
	Boss            bool
	// Champion is a top floor's champion boss (FS-C8VM7 §D R31)
	Champion bool
	// TopBoss is the run's top floor's boss, whose fall opens the way out
	// (FS-R82P4 §A R2)
	TopBoss bool
	// KillerMemberID is the delver whose hit took it to 0, credited even when
	// that delver died, escaped or left before a projectile of theirs landed;
	// for a hired ally's hit, its hirer (FS-4EC7Z §C R11).
	KillerMemberID uuid.UUID
	// ByAlly marks a kill a hired ally made: it is its hirer's for loot alone,
	// and gives no experience to anyone (FS-4EC7Z §C R11).
	ByAlly bool
	// X, Y is where it died: where its corpse lies and its drops land.
	X, Y float64
	// Floor is the depth it died on; 1 where the world keeps no floors.
	Floor int
}

// PlayerDamage is the run-level switch for delvers damaging delvers, fixed when
// the world is built and never sent by a client. It is off by default: co-op runs
// have no player-versus-player damage. The code paths are kept behind it, not
// deleted, so switching it on restores them through the same formula. FS-77AB6
// §Requirements 12.
type PlayerDamage bool

const (
	PlayerDamageOff PlayerDamage = false
	PlayerDamageOn  PlayerDamage = true
)

type CombatSystem struct {
	em *ecs.EntityManager
	// roll draws uniformly from [0, 1) for crits; injected so tests can pin it
	roll         func() float64
	playerDamage PlayerDamage
	effects      UniqueEffectTuning
	// Ground is what a Blink lands on: the world's walls, doors, edge and, on a
	// dungeon floor, its cells. A session hands over its own MovementSystem; a
	// bare system stands on a run floor of today's size.
	Ground Ground

	// per-tick scratch: the floor this tick resolves on, and the kills it made
	floor int
	kills []KillRecord
	// attackers is what the last Update recorded as gone off, reset by the
	// next one; Attackers hands out a copy
	attackers []uuid.UUID
}

func NewCombatSystem(em *ecs.EntityManager, roll func() float64, playerDamage PlayerDamage, effects UniqueEffectTuning) *CombatSystem {
	return &CombatSystem{em: em, roll: roll, playerDamage: playerDamage, effects: effects, Ground: NewMovementSystem()}
}

// Ground is where a straight move through the world lands: the farthest point
// toward to a body standing at from reaches without crossing anything that
// blocks a walk. FS-04EEA §D R19.
type Ground interface {
	Reach(entities []*ecs.Entity, fromX, fromY, toX, toY float64) (x, y float64)
}

type delivery int

const (
	deliverTargeted delivery = iota
	deliverCone
	deliverProjectile
	deliverMovement
	// deliverAround hits every valid target within reach all the way round
	// the caster, its aim ignored. FS-04EEA §B R8.
	deliverAround
	// deliverBlink moves the caster toward its aim on the tick it resolves,
	// never through what blocks a walk. FS-04EEA §D R18–R22.
	deliverBlink
	// deliverRain marks a circle at the aim, within reach, that volleys fall
	// on over the ticks after. FS-04EEA §E R23–R24.
	deliverRain
)

type scalingStat int

const (
	scaleNone scalingStat = iota
	scaleStrength
	scaleAgility
	scaleIntelligence
	// scaleStrengthAgility scales on the mean of Strength and Agility, its
	// half kept. FS-MAMHR §Requirements 7.
	scaleStrengthAgility
)

type projectileSpec struct {
	kind        string // what the client draws: "arrow", "fireball", "shadow_shot"
	speed       float64
	maxDistance float64
	radius      float64
	spread      []float64 // angle offsets from the aim, one projectile each
}

type attackSpec struct {
	// kind is the row this resolves as, set as a cast resolves: the intent's,
	// or the riposte a cut arms into.
	kind        components.AttackKind
	delivery    delivery
	damageType  components.DamageType
	scaling     scalingStat
	coefficient float64
	// cost is paid from the caster's own class resource, whatever its kind.
	// FS-8AY7S §Requirements 8–10.
	cost       int
	cooldown   float64 // seconds
	reach      float64 // px, how far a targeted strike or a cone lands
	halfArc    float64 // radians either side of the aim a cone sweeps
	projectile projectileSpec
	// parriable: an open parry stance on the target negates it.
	// FS-MAMHR §Requirements 14.
	parriable bool
	// pins: resolving it starts its caster's attack pin. Every row a player
	// casts but the dash; never a monster's. FS-JS7C8 §Change: Attacking pins
	// the attacker R51.
	pins bool
	// spendsPool: a resolving cast spends every unit the caster's pool holds,
	// n, cost being the least it needs, and lands at coefficient × n.
	// FS-04EEA §F R29–R32.
	spendsPool bool
	// stuns: every monster a hit of it leaves alive is stunned (stunFor).
	// FS-04EEA §B R10.
	stuns bool
	// pierce is what the caster's passives add to its projectiles' pierce, on
	// top of a worn Lantern's. FS-8RZ51 R29.
	pierce int
}

const (
	targetedAttackRange = 60.0
	slashRange          = 50.0
	slashHalfCone       = 1.05 // ~60°, a 120° cone
	// the cut: narrower and a little longer than the slash. FS-MAMHR §Requirements 6.
	cutRange    = 55.0
	cutHalfCone = 35 * math.Pi / 180 // a 70° cone
	// the riposte: a wide, long cleave toward the cursor, paid with every parry
	// charge the merc can hold; a Duelist's arms and pays at 2, a Sellsword's
	// never arms (quick_riposte.go).
	// Charter defaults. FS-MAMHR §Requirements 23.
	riposteRange        = 90.0
	riposteHalfCone     = 120 * math.Pi / 180 // a 240° cone
	riposteParryCharges = 3
	// Earthbreaker: a ground slam all round the warrior. Charter defaults.
	// FS-04EEA §B R8.
	earthbreakerRange = 90.0
	// its stun: monsterStun on what it leaves alive, bossStun on a boss, a
	// champion included. Charter defaults. FS-04EEA §B R10.
	monsterStun = 1.0 // seconds
	bossStun    = 0.5 // seconds
	// Blink: the farthest the mage moves. Charter default. FS-04EEA §D R18.
	blinkDistance = 180.0
	// Settle the Debt: a flurry all round the merc. settleTheDebtLeastCost is
	// the fewest parry charges it needs; it spends every one held. Charter
	// defaults. FS-04EEA §F R29–R31.
	settleTheDebtRange     = 90.0
	settleTheDebtLeastCost = 1
	// Arrow Rain: a circle of arrowRainRadius centred at most arrowRainReach
	// from the archer, arrowRainVolleys falling on it arrowRainVolleyGap apart,
	// the first one gap after the cast. Charter defaults. FS-04EEA §E R23–R24.
	arrowRainReach     = 300.0
	arrowRainRadius    = 70.0
	arrowRainVolleys   = 5
	arrowRainVolleyGap = 0.3 // seconds

	// The charge runs dashDistance at dashSpeed: 0.4 s, 12 ticks of 15 px at
	// the world's 30 per second. The distance is the old teleport's. Under the
	// fastest capped cooldown (0.4 s / 1.5 = 0.267 s) a charge can be recast
	// before it is over: the new cast stops the old one where the body stands
	// and starts afresh, so no cast ever carries anyone more than dashDistance.
	dashDistance = 180.0
	dashSpeed    = 450.0 // px per second
	// carryEpsilon absorbs the float drift of summing steps, so a carry (a
	// charge or a roll) whose last step lands it on its distance is over on
	// that tick.
	carryEpsilon = 1e-6

	// The parry stance: open for parryWindow from its opening tick; one that
	// closes having negated nothing locks the stance out for parryLockout from
	// its close. Charter defaults. FS-MAMHR §Requirements 11, 15.
	parryWindow  = 0.25 // seconds
	parryLockout = 1.0  // seconds
	// parryEpsilon absorbs the float drift of summing tick lengths, so a window
	// on 1/60 s ticks covers exactly the ticks within 0.25 s of its opening.
	parryEpsilon = 1e-9
)

// The attack pin: a player whose cast of a pinning row resolves is not walked,
// and has every cast on an attack-table row refused, for AttackPinDuration from
// that tick, shortened by worn attack speed as a cooldown is. 0.6 s is about the
// attack clip's 0.583 s. FS-JS7C8 §Change: Attacking pins the attacker R49–R50.
const (
	AttackPinDuration = 0.6 // seconds
	// attackPinEpsilon absorbs the float drift of summing tick lengths, so the
	// window covers exactly the ticks within its length of its start.
	attackPinEpsilon = 1e-9
)

// attackTable is FS-77AB6 §Requirements 6. Starting values. Projectile speed,
// range, radius and spread are what they were before the CombatSystem existed,
// the speed paced since (its full-pace figure × PaceScale, FS-TAGWA R2).
//
// Slash's coefficient is 1.5, not the table's 1.0: the FS tunes coefficients so a
// level-1 unequipped delver deals roughly today's numbers, and a warrior slash at
// 1.0 lands 16.8 against the old 25 (outside the ±20% acceptance band). At 1.5 it
// lands 25.2.
var attackTable = map[components.AttackKind]attackSpec{
	components.AttackTargeted: {
		delivery: deliverTargeted, damageType: components.DamagePhysical, scaling: scaleStrength,
		coefficient: 0.5, cooldown: 0.5, reach: targetedAttackRange,
		pins: true,
	},
	// a monster's strike is its damage at level, as is: no coefficient, no stat
	// (§Requirements 5). The MonsterAISystem paces it and measures its reach
	// (range × 1.25) as the wind-up ends, so it has no cooldown or reach here.
	// Every monster's strike is parriable, elites' and the boss's included, and
	// a demon's slam and fire claw alike (FS-VHGE7 §B R22).
	components.AttackMonsterStrike: {
		delivery: deliverTargeted, damageType: components.DamagePhysical, scaling: scaleNone,
		coefficient: 1, reach: math.Inf(1), parriable: true,
	},
	// a hired ally's swing is its sheet's hit, as is, at a monster: the
	// AllyAISystem paces it and measures its reach, as the monster AI does a
	// strike (FS-4EC7Z §C R9)
	components.AttackAllyStrike: {
		delivery: deliverTargeted, damageType: components.DamagePhysical, scaling: scaleNone,
		coefficient: 1, reach: math.Inf(1),
	},
	// a ranged monster's shot is its damage at level too, delivered as one
	// projectile. The row has no projectile of its own: the type, speed, radius
	// and max flight are the monster's, copied from its sheet (monsterShot).
	// The MonsterAISystem paces it, as it does a strike (FS-B4SG9 §A R9).
	components.AttackMonsterShot: {
		delivery: deliverProjectile, damageType: components.DamagePhysical, scaling: scaleNone,
		coefficient: 1,
	},
	components.AttackSlash: {
		delivery: deliverCone, damageType: components.DamagePhysical, scaling: scaleStrength,
		coefficient: 1.5, cooldown: 0.25, reach: slashRange, halfArc: slashHalfCone,
		pins: true,
	},
	// the mercenary's left-click: a narrow, heavy sword cut on Strength and
	// Agility together. FS-MAMHR §Requirements 6–8.
	components.AttackCut: {
		delivery: deliverCone, damageType: components.DamagePhysical, scaling: scaleStrengthAgility,
		coefficient: 1.8, cooldown: 0.25, reach: cutRange, halfArc: cutHalfCone,
		pins: true,
	},
	// the cut a merc throws at 3 parry charges, spending them all. No skill id
	// maps to it: armCut swaps it in for a resolving cut, and its 0.25 s starts
	// in the cut's cooldown slot. FS-MAMHR §Requirements 23–25.
	components.AttackRiposte: {
		delivery: deliverCone, damageType: components.DamagePhysical, scaling: scaleStrengthAgility,
		coefficient: 3.0, cost: riposteParryCharges, cooldown: 0.25, reach: riposteRange, halfArc: riposteHalfCone,
		pins: true,
	},
	components.AttackArrow: {
		delivery: deliverProjectile, damageType: components.DamagePhysical, scaling: scaleAgility,
		coefficient: 1.4, cooldown: 0.25,
		projectile: projectileSpec{kind: "arrow", speed: 480 * constants.PaceScale, maxDistance: 550, radius: 8, spread: []float64{0}},
		pins:       true,
	},
	components.AttackFireball: {
		delivery: deliverProjectile, damageType: components.DamageMagic, scaling: scaleIntelligence,
		coefficient: 1.1, cooldown: 0.25,
		projectile: projectileSpec{kind: "fireball", speed: 350 * constants.PaceScale, maxDistance: 500, radius: 12, spread: []float64{0}},
		pins:       true,
	},
	// the archer's ability: one slow, heavy bolt, paid in stamina. It takes the
	// archer's whole 100, so the next waits on regen. FS-JTNPR §Requirements 1,
	// 5 (amended 2026-10-30; ×1.5 capped at the pool by the 2026-11-25 pace
	// charter, I-8AY7S-7).
	components.AttackShadowShot: {
		delivery: deliverProjectile, damageType: components.DamagePhysical, scaling: scaleAgility,
		coefficient: 3.2, cost: 100, cooldown: 1.2,
		projectile: projectileSpec{kind: "shadow_shot", speed: 260 * constants.PaceScale, maxDistance: 650, radius: 10, spread: []float64{0}},
		pins:       true,
	},
	components.AttackTripleFireball: {
		delivery: deliverProjectile, damageType: components.DamageMagic, scaling: scaleIntelligence,
		coefficient: 0.9, cost: 25, cooldown: 0.4,
		projectile: projectileSpec{kind: "fireball", speed: 360 * constants.PaceScale, maxDistance: 500, radius: 12, spread: []float64{-0.26, 0, 0.26}},
		pins:       true,
	},
	// the charge is movement, not an attack: it never pins (FS-JS7C8 §Change:
	// Attacking pins the attacker R55), though a pin refuses it like any row
	components.AttackDash: {
		delivery: deliverMovement, cost: 40, cooldown: 0.4,
	},
	// the warrior's tree ability: a slam all round on Strength, as the slash.
	// FS-04EEA §B R8–R9 (integrator correction 2026-11-21), §A R5.
	components.AttackEarthbreaker: {
		delivery: deliverAround, damageType: components.DamagePhysical, scaling: scaleStrength,
		coefficient: 1.5, cost: 60, cooldown: 10, reach: earthbreakerRange,
		pins: true, stuns: true,
	},
	// the mage's tree ability: an instant move toward the cursor, paid in
	// mana. FS-04EEA §D R18, §A R5.
	components.AttackBlink: {
		delivery: deliverBlink, cost: 45, cooldown: 8, reach: blinkDistance,
		pins: true,
	},
	// the archer's tree ability: a circle the arrows fall on, 5 volleys each
	// on Agility. FS-04EEA §E R23–R25, §A R5.
	components.AttackArrowRain: {
		delivery: deliverRain, damageType: components.DamagePhysical, scaling: scaleAgility,
		coefficient: 0.5, cost: 55, cooldown: 12, reach: arrowRainReach,
		pins: true,
	},
	// the mercenary's tree ability: one hit all round per target at 1.0 per
	// parry charge spent, on the cut's hybrid scaling. Its 0.25 s is the cut's
	// slot (cooldownSlot), as the riposte's is. FS-04EEA §F R29–R33, §A R5.
	components.AttackSettleTheDebt: {
		delivery: deliverAround, damageType: components.DamagePhysical, scaling: scaleStrengthAgility,
		coefficient: 1.0, cost: settleTheDebtLeastCost, cooldown: 0.25, reach: settleTheDebtRange,
		pins: true, spendsPool: true,
	},
}

// AttackCost is what one resolved cast of an attack row costs its caster's
// class resource; 0 for a row that costs nothing or does not exist.
// FS-8AY7S §Requirements 9, 12.
func AttackCost(kind components.AttackKind) int {
	return attackTable[kind].cost
}

// TreeAbilityCost is what a tree ability costs its caster's class resource, as
// the wire shows it: its row's cost, which for Settle the Debt, spending every
// parry charge held, is the least it needs. FS-04EEA §A R5; FS-Q18Q3 §A R5.
func TreeAbilityCost(kind components.AttackKind) int {
	return AttackCost(kind)
}

// treeAbilities are the attack kinds only a caster holding them resolves.
// FS-04EEA §A R3.
var treeAbilities = map[components.AttackKind]bool{
	components.AttackEarthbreaker:  true,
	components.AttackBlink:         true,
	components.AttackArrowRain:     true,
	components.AttackSettleTheDebt: true,
}

// cooldownSlot is the cooldown a kind starts and waits on: Settle the Debt has
// none of its own and shares the cut's. FS-04EEA §F R33.
func cooldownSlot(kind components.AttackKind) components.AttackKind {
	if kind == components.AttackSettleTheDebt {
		return components.AttackCut
	}
	return kind
}

// skillAliases folds every cast_skill id the client sends onto its attack row.
var skillAliases = map[string]components.AttackKind{
	"slash":              components.AttackSlash,
	"melee_slash":        components.AttackSlash,
	"strike":             components.AttackSlash,
	"cut":                components.AttackCut,
	"arrow":              components.AttackArrow,
	"power_shot":         components.AttackArrow,
	"shoot":              components.AttackArrow,
	"fireball":           components.AttackFireball,
	"shadow_shot":        components.AttackShadowShot,
	"triple_fireball":    components.AttackTripleFireball,
	"multishot_fireball": components.AttackTripleFireball,
	"dash":               components.AttackDash,
	"sprint":             components.AttackDash,
	"parry":              components.AttackParry,
	"earthbreaker":       components.AttackEarthbreaker,
	"blink":              components.AttackBlink,
	"arrow_rain":         components.AttackArrowRain,
	"settle_the_debt":    components.AttackSettleTheDebt,
}

// SkillAttackKind names the attack a cast_skill id asks for, false when unknown.
func SkillAttackKind(skillID string) (components.AttackKind, bool) {
	kind, ok := skillAliases[skillID]
	return kind, ok
}

// NOTE: this runs every game tick
//
// Update resolves this tick's projectile impacts and attack intents, and returns
// a kill record for every monster a hit took to 0 on it, in resolution order.
func (s *CombatSystem) Update(deltaTime float64, entities []*ecs.Entity, impacts []Impact) []KillRecord {
	s.kills = nil
	s.attackers = nil
	s.floor = 1
	if floor, ok := CurrentFloor(entities); ok {
		s.floor = floor.Depth
	}

	// before any hit, so a mark laid last tick has run a tick down
	for _, entity := range entities {
		tickDashEnded(entity, deltaTime)
	}

	for _, impact := range impacts {
		if target, ok := s.em.GetEntity(impact.TargetEntityID); ok {
			s.applyHit(impact.Attack, target)
		}
	}

	// a death burst's fuse burns on its corpse (FS-C8VM7 §B R16)
	s.burnFuses(deltaTime, entities)

	for _, entity := range entities {
		if tc, ok := entity.GetComponent(ecs.ComponentTypeBurningTrail); ok {
			s.burn(entity, tc.(*components.BurningTrailComponent), deltaTime, entities)
		}
	}

	for _, entity := range entities {
		if rc, ok := entity.GetComponent(ecs.ComponentTypeArrowRain); ok {
			s.fall(entity, rc.(*components.ArrowRainComponent), deltaTime, entities)
		}
	}

	// the archers' hounds bite (FS-X2CMM §E R28, book_hound.go)
	s.houndsBite(deltaTime, entities)

	// after the burn, so a trail a charge lays as it ends first burns next tick
	for _, entity := range entities {
		s.settleCharge(entity)
	}

	// every stance before any strike, so a parry cast and a strike on the same
	// tick resolve with the stance open, whatever the entity order.
	// FS-MAMHR §Requirements 12
	for _, entity := range entities {
		if stepStance(entity, deltaTime) {
			s.attackers = append(s.attackers, entity.ID)
		}
	}

	for _, entity := range entities {
		tickCooldowns(entity, deltaTime)
		tickAttackPin(entity, deltaTime)

		ic, ok := entity.GetComponent(ecs.ComponentTypeAttackIntent)
		if !ok {
			continue
		}
		intents := ic.(*components.AttackIntentComponent)
		pending := intents.Pending
		intents.Pending = nil

		// a dead or resolved attacker is out of play: what it queued is
		// dropped; so is a rolling delver's, never kept for after (FS-7P736
		// §A R8)
		if !canAct(entity) || Rolling(entity) {
			continue
		}

		for _, intent := range pending {
			s.resolve(entity, intent, entities)
		}
	}

	kills := s.kills
	s.kills = nil
	return kills
}

// Attackers is a copy of the bodies the last Update recorded an attack or cast
// for: first each body whose parry cast raised its stance, once however many
// were queued, in entity order; then the caster of each attack intent resolve
// carried past every refusal, in resolution order, whether or not it hit
// anything, once for each. That is the basic attack, the class ability and
// every tree ability, and a monster's strike or shot; a monster ability,
// resolved by landAbility, is not recorded. A refused intent is not among
// them, and nor is what an earlier cast left behind: a projectile landing, an
// Arrow Rain falling, a trail burning. FS-MQYEX §Change: An attack cancels the
// timed open, R28–R30 and E1.
func (s *CombatSystem) Attackers() []uuid.UUID {
	return slices.Clone(s.attackers)
}

func tickCooldowns(entity *ecs.Entity, deltaTime float64) {
	cc, ok := entity.GetComponent(ecs.ComponentTypeCooldown)
	if !ok {
		return
	}
	cooldowns := cc.(*components.CooldownComponent)

	for kind, remaining := range cooldowns.Remaining {
		if remaining-deltaTime <= 0 {
			delete(cooldowns.Remaining, kind)
			delete(cooldowns.Total, kind)
			continue
		}
		cooldowns.Remaining[kind] = remaining - deltaTime
	}
}

// startCooldown runs kind's cooldown for length seconds from now, keeping the
// length it started at beside it. FS-Q18Q3 §A R3.
func startCooldown(cooldowns *components.CooldownComponent, kind components.AttackKind, length float64) {
	if cooldowns.Total == nil {
		cooldowns.Total = make(map[components.AttackKind]float64)
	}
	cooldowns.Remaining[kind] = length
	cooldowns.Total[kind] = length
}

// AbilityCooldown is the seconds left before the delver's right-click ability
// can be cast again and the length that wait started at; 0, 0 when none runs.
// A mercenary's parry has no cooldown row, so theirs is the whiff lockout.
// False when the entity has no ability. FS-Q18Q3 §A R1–R2.
func AbilityCooldown(entity *ecs.Entity) (remaining, total float64, ok bool) {
	ac, ok := entity.GetComponent(ecs.ComponentTypeAbility)
	if !ok {
		return 0, 0, false
	}
	kind := ac.(*components.AbilityComponent).Kind

	if kind == components.AttackParry {
		if pc, ok := entity.GetComponent(ecs.ComponentTypeParry); ok {
			stance := pc.(*components.ParryComponent)
			if stance.LockoutRemaining > 0 {
				return stance.LockoutRemaining, stance.LockoutTotal, true
			}
		}
		return 0, 0, true
	}

	if cc, ok := entity.GetComponent(ecs.ComponentTypeCooldown); ok {
		cooldowns := cc.(*components.CooldownComponent)
		if left := cooldowns.Remaining[kind]; left > 0 {
			return left, cooldowns.Total[kind], true
		}
	}
	return 0, 0, true
}

// HeldTreeAbility is the tree ability the delver holds: the one their class
// names, once the ranks on their body hold their tree's tier-3 node. False
// while the node is not held, or for anything whose class names none.
// FS-04EEA §A R2–R3; FS-Q18Q3 §A R4.
func HeldTreeAbility(entity *ecs.Entity) (components.AttackKind, bool) {
	tc, ok := entity.GetComponent(ecs.ComponentTypeTreeAbility)
	if !ok {
		return "", false
	}
	tree := tc.(*components.TreeAbilityComponent)
	if PassiveRanks(entity)[tree.Node] < 1 {
		return "", false
	}
	return tree.Kind, true
}

// TreeAbilityCooldown is the seconds left before the delver's held tree
// ability can be cast again and the length that wait started at; 0, 0 when
// none runs. A mercenary's is the cut's slot. False while the tree ability is
// not held. FS-04EEA §F R33; FS-Q18Q3 §A R4.
func TreeAbilityCooldown(entity *ecs.Entity) (remaining, total float64, ok bool) {
	kind, held := HeldTreeAbility(entity)
	if !held {
		return 0, 0, false
	}
	if cc, ok := entity.GetComponent(ecs.ComponentTypeCooldown); ok {
		cooldowns := cc.(*components.CooldownComponent)
		if left := cooldowns.Remaining[cooldownSlot(kind)]; left > 0 {
			return left, cooldowns.Total[cooldownSlot(kind)], true
		}
	}
	return 0, 0, true
}

// resolve carries out one intent. A request while its caster is pinned, inside
// its cooldown, short of its cost, or (for a targeted attack) with no valid
// target in range does nothing at all: no damage, nothing spent, no cooldown
// started, no pin. FS-8AY7S §Requirements 10, FS-JS7C8 §Change: Attacking pins
// the attacker R53.
func (s *CombatSystem) resolve(attacker *ecs.Entity, intent components.AttackIntent, entities []*ecs.Entity) {
	if intent.Kind == components.AttackMonsterAbility {
		// a monster ability's shape and numbers are the monster's own
		s.landAbility(attacker, intent, entities)
		return
	}
	if treeAbilities[intent.Kind] {
		// refused outright, like an unaffordable cast, unless the caster's
		// class names it and they hold the node granting it (FS-04EEA §A R3)
		if held, ok := HeldTreeAbility(attacker); !ok || held != intent.Kind {
			return
		}
	}
	spec, ok := attackTable[intent.Kind]
	if !ok {
		return
	}
	spec.kind = intent.Kind
	if intent.Kind == components.AttackMonsterStrike && intent.Coefficient > 0 {
		// a demon's slam: its multiple of its level damage (FS-VHGE7 §B R16)
		spec.coefficient = intent.Coefficient
	}

	if intent.Kind == components.AttackMonsterShot {
		// the shot is the monster's own; anything without one fires nothing
		if spec.projectile, ok = monsterShot(attacker); !ok {
			return
		}
	}

	tc, ok := attacker.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return
	}
	at := tc.(*components.TransformComponent)

	// a pinned caster is refused as if on cooldown, the dash included; the
	// parry has no row, so it never gets here (FS-JS7C8 §Change: Attacking
	// pins the attacker R53–R54)
	if attacker.HasComponent(ecs.ComponentTypeAttackPin) {
		return
	}
	// an afloat delver is refused as if on cooldown too (FS-X2CMM §E R23)
	if afloat(attacker) {
		return
	}

	var cooldowns *components.CooldownComponent
	if cc, ok := attacker.GetComponent(ecs.ComponentTypeCooldown); ok {
		cooldowns = cc.(*components.CooldownComponent)
		if cooldowns.Remaining[cooldownSlot(intent.Kind)] > 0 {
			return
		}
	}

	var pool *components.ResourceComponent
	if rc, ok := attacker.GetComponent(ecs.ComponentTypeResource); ok {
		pool = rc.(*components.ResourceComponent)
		spec = armCut(attacker, intent.Kind, pool, spec)
	}
	// the passive tree's per-rank stats, before the cost is checked, so a
	// lowered cost is affordable at what it is lowered to (FS-8RZ51 R29)
	spec = withPassives(spec, passiveBonus(attacker))
	// a Sellsword's charges held as it resolves, before its cost is spent
	// (FS-E1ZDG §J R35)
	stacks := sellswordStacks(attacker, pool)
	spec = withSellswordStacks(spec, stacks)
	if pool != nil {
		if pool.Current < spec.cost {
			return
		}
		if spec.spendsPool {
			spec = spendAll(spec, pool.Current)
		}
	} else if spec.spendsPool {
		return // nothing to spend
	}
	spec = kickAsCast(attacker, spec)

	landed, monstersHit, killsBefore := 0, 0, len(s.kills)
	switch spec.delivery {
	case deliverTargeted:
		if !s.strike(attacker, at, intent.TargetEntityID, spec) {
			return
		}
	case deliverCone:
		landed, monstersHit = s.cone(attacker, at, intent.TargetX, intent.TargetY, spec, entities)
	case deliverAround:
		landed, monstersHit = s.around(attacker, at, spec, entities)
	case deliverBlink:
		if !s.blink(attacker, at, intent.TargetX, intent.TargetY, spec, entities) {
			return
		}
	case deliverProjectile:
		s.fire(attacker, at, intent.TargetX, intent.TargetY, spec)
	case deliverRain:
		s.startRain(attacker, at, intent.TargetX, intent.TargetY, spec)
	}
	// past every refusal: the cast goes off
	s.attackers = append(s.attackers, attacker.ID)

	// a new cast stops a charge in flight where the body stands; a new dash then
	// starts afresh from there, never adding on what the old one had left
	s.EndCharge(attacker)
	if spec.delivery == deliverMovement {
		startCharge(attacker, at, intent.TargetX, intent.TargetY)
	}

	if pool != nil {
		pool.Current -= spec.cost
	}
	kickAfterCast(attacker, spec.kind, monstersHit, len(s.kills)-killsBefore)
	bloodHeal(attacker, spec.kind, landed)
	// worn attack speed, already capped, the Berserker's past the cap and a
	// Sellsword's stacks on top shorten every cooldown and the pin
	pace := 1 + (float64(wornGear(attacker).AttackSpeedPercent+passiveBonus(attacker).AttackSpeedPastCapPercent)+sellswordAttackSpeedPercent(stacks))/100
	if cooldowns != nil {
		startCooldown(cooldowns, cooldownSlot(intent.Kind), spec.cooldown/pace)
	}
	if spec.pins {
		startAttackPin(attacker, AttackPinDuration/pace)
	}
}

// blink moves the caster toward (aimX, aimY) by up to the row's reach, landing
// where the Ground lets a body reach, reporting false when that is nowhere: the
// aim under the caster, or a blocker at their edge. A charge in flight ends
// where the body stood before the move, so an Ashwalk trail never runs along
// the blink; nothing of the blink itself lasts past this tick. FS-04EEA §D
// R18–R22.
func (s *CombatSystem) blink(caster *ecs.Entity, at *components.TransformComponent, aimX, aimY float64, spec attackSpec, entities []*ecs.Entity) bool {
	dx, dy := aimX-at.X, aimY-at.Y
	dist := math.Hypot(dx, dy)
	if dist == 0 {
		return false
	}
	share := min(dist, spec.reach) / dist
	x, y := s.Ground.Reach(entities, at.X, at.Y, at.X+dx*share, at.Y+dy*share)
	if math.Hypot(x-at.X, y-at.Y) <= carryEpsilon {
		return false
	}
	s.EndCharge(caster)
	at.X, at.Y = x, y
	return true
}

// startAttackPin pins the caster for length seconds. A pinned caster's casts
// are refused, so it never meets a pin already running. FS-JS7C8 §Change:
// Attacking pins the attacker R49–R50.
func startAttackPin(caster *ecs.Entity, length float64) {
	caster.AddComponent(&components.AttackPinComponent{Remaining: length})
}

// tickAttackPin runs an attack pin down by a tick, and ends it once its window
// is over, before that tick's casts are judged, so the body walks again on the
// tick after. FS-JS7C8 §Change: Attacking pins the attacker R50.
func tickAttackPin(entity *ecs.Entity, deltaTime float64) {
	pc, ok := entity.GetComponent(ecs.ComponentTypeAttackPin)
	if !ok {
		return
	}
	pin := pc.(*components.AttackPinComponent)
	pin.Remaining -= deltaTime
	if pin.Remaining <= attackPinEpsilon {
		entity.RemoveComponent(ecs.ComponentTypeAttackPin)
	}
}

// armCut is the row a cut that passed its cooldown resolves as: the riposte
// when the caster holds the parry charges it arms at (riposteChargesOf: 3, a
// Duelist's 2, never for a Sellsword), else the cut as it is. Its cost then
// spends that many, whether or not it hits anything; the cooldown it starts
// stays the cut's slot. Any other attack, or any other resource, is left
// alone. FS-MAMHR §Requirements 23–25; FS-E1ZDG §I R32, §J R33.
func armCut(caster *ecs.Entity, kind components.AttackKind, pool *components.ResourceComponent, spec attackSpec) attackSpec {
	if kind != components.AttackCut || pool.Kind != components.ResourceParryCharges {
		return spec
	}
	charges, ripostes := riposteChargesOf(caster)
	if !ripostes || pool.Current < charges {
		return spec
	}
	riposte := attackTable[components.AttackRiposte]
	riposte.kind = components.AttackRiposte
	riposte.cost = charges
	return riposte
}

// spendAll is a pool-spending row as it resolves on n units held: it costs all
// n and lands at its coefficient × n. FS-04EEA §F R30–R31.
func spendAll(spec attackSpec, n int) attackSpec {
	spec.cost = n
	spec.coefficient *= float64(n)
	return spec
}

// strike lands a targeted attack, reporting false when there was nothing in
// range to swing at.
func (s *CombatSystem) strike(attacker *ecs.Entity, at *components.TransformComponent, targetID uuid.UUID, spec attackSpec) bool {
	if targetID == attacker.ID {
		return false
	}
	target, ok := s.em.GetEntity(targetID)
	if !ok {
		return false
	}
	attack := s.snapshot(attacker, spec)
	if !CanHit(attack, target, s.playerDamage) {
		return false
	}
	tc, ok := target.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return false
	}
	to := tc.(*components.TransformComponent)
	if math.Hypot(to.X-at.X, to.Y-at.Y) > spec.reach {
		return false
	}

	if spec.parriable && parryStrike(target) {
		return true
	}
	s.applyHit(attack, target)
	return true
}

// stepStance steps a mercenary's parry stance by a tick: it runs the window and
// whiff lockout clocks on, then takes their parry casts out of the queue and
// raises the stance for the first one it may. A cast while the stance is open
// or locked out is refused: it neither opens, extends nor restarts anything.
// Anyone else's parry cast is left to resolve, which finds no row for it and
// does nothing. A mercenary out of play keeps their parry state as it is.
// It reports whether it raised the stance on this tick. FS-MAMHR
// §Requirements 10–18.
func stepStance(entity *ecs.Entity, deltaTime float64) (raised bool) {
	pc, ok := entity.GetComponent(ecs.ComponentTypeParry)
	if !ok || !canAct(entity) {
		return false
	}
	stance := pc.(*components.ParryComponent)
	runStanceClocks(stance, deltaTime, parryWindowOf(entity))

	ic, ok := entity.GetComponent(ecs.ComponentTypeAttackIntent)
	if !ok {
		return false
	}
	intents := ic.(*components.AttackIntentComponent)
	var rest []components.AttackIntent
	for _, intent := range intents.Pending {
		if intent.Kind != components.AttackParry {
			rest = append(rest, intent)
			continue
		}
		// afloat refuses the class ability, the parry included (FS-X2CMM §E R23)
		if !stance.Open && stance.LockoutRemaining == 0 && !afloat(entity) {
			stance.Open, stance.OpenFor, stance.Negated = true, 0, false
			raised = true
		}
	}
	intents.Pending = rest
	return raised
}

// parryWindowOf is how long the entity's parry stance stays open: the
// charter's window and what their passives add to it. FS-8RZ51 R29.
func parryWindowOf(entity *ecs.Entity) float64 {
	return parryWindow + passiveBonus(entity).ParryWindowSeconds
}

// runStanceClocks advances the whiff lockout and an open stance of window by
// a tick. A stance past its window closes; if it negated nothing, the lockout
// starts, counted from the moment the window ended rather than from this tick.
// FS-MAMHR §Requirements 11, 15.
func runStanceClocks(stance *components.ParryComponent, deltaTime, window float64) {
	// before the close below, so a lockout started this tick is not shortened twice
	if stance.LockoutRemaining > 0 {
		stance.LockoutRemaining -= deltaTime
		if stance.LockoutRemaining <= parryEpsilon {
			stance.LockoutRemaining, stance.LockoutTotal = 0, 0
		}
	}

	if !stance.Open {
		return
	}
	stance.OpenFor += deltaTime
	if stance.OpenFor <= window+parryEpsilon {
		return
	}
	if !stance.Negated {
		stance.LockoutRemaining = parryLockout - (stance.OpenFor - window)
		stance.LockoutTotal = stance.LockoutRemaining
	}
	stance.Open, stance.OpenFor, stance.Negated = false, 0, false
}

// parryStrike negates a strike landing on the target's open parry stance: no
// damage, no crit roll, so nothing for Gravewarden's Oath to reflect. It grants
// a parry charge (two early in a Practiced Guard window, FS-8RZ51 R29) up to
// the cap, counts the parry even at the cap, and leaves the stance open. False
// when the target has no open stance. FS-MAMHR §Requirements 14, 19.
func parryStrike(target *ecs.Entity) bool {
	pc, ok := target.GetComponent(ecs.ComponentTypeParry)
	if !ok {
		return false
	}
	stance := pc.(*components.ParryComponent)
	if !stance.Open {
		return false
	}

	stance.Negated = true
	stance.Parries++
	if rc, ok := target.GetComponent(ecs.ComponentTypeResource); ok {
		if parryCharges := rc.(*components.ResourceComponent); parryCharges.Kind == components.ResourceParryCharges {
			parryCharges.Current = min(parryCharges.Current+chargesForParry(target, stance), parryCharges.Max)
		}
	}

	slog.Debug("strike parried", "entity_id", target.ID, "parries", stance.Parries)
	return true
}

// cone hits every valid target within the attack's reach and arc around the
// aim, each resolved on its own, and reports how many targets it landed on and
// how many of them were monsters.
func (s *CombatSystem) cone(attacker *ecs.Entity, at *components.TransformComponent, aimX, aimY float64, spec attackSpec, entities []*ecs.Entity) (landed, monstersHit int) {
	aim := math.Atan2(aimY-at.Y, aimX-at.X)
	return s.hitWithinReach(attacker, at, spec, entities, func(dx, dy float64) bool {
		return math.Abs(normalizeAngle(math.Atan2(dy, dx)-aim)) <= spec.halfArc
	})
}

// around hits every valid target within the attack's reach all the way round
// the caster, each resolved on its own, and reports how many targets it landed
// on and how many of them were monsters. FS-04EEA §B R8.
func (s *CombatSystem) around(attacker *ecs.Entity, at *components.TransformComponent, spec attackSpec, entities []*ecs.Entity) (landed, monstersHit int) {
	return s.hitWithinReach(attacker, at, spec, entities, allRound)
}

// hitWithinReach hits every valid target other than the attacker whose centre
// is within the attack's reach and inShape, given its offset from the attacker,
// and reports how many targets it landed on and how many of them were monsters.
func (s *CombatSystem) hitWithinReach(attacker *ecs.Entity, at *components.TransformComponent, spec attackSpec, entities []*ecs.Entity, inShape func(dx, dy float64) bool) (landed, monstersHit int) {
	return s.hitAround(s.snapshot(attacker, spec), at.X, at.Y, spec.reach, entities, inShape)
}

// hitAround lands the attack once on every valid target other than its
// attacker whose centre is within reach of (x, y) and inShape, given its
// offset from there, and reports how many targets a hit landed on and how many
// of them were monsters.
func (s *CombatSystem) hitAround(attack components.AttackSnapshot, x, y, reach float64, entities []*ecs.Entity, inShape func(dx, dy float64) bool) (landed, monstersHit int) {
	for _, target := range entities {
		if target.ID == attack.AttackerEntityID || !CanHit(attack, target, s.playerDamage) {
			continue
		}
		tc, ok := target.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		to := tc.(*components.TransformComponent)

		dx, dy := to.X-x, to.Y-y
		if math.Hypot(dx, dy) > reach || !inShape(dx, dy) {
			continue
		}

		if !s.applyHit(attack, target) {
			continue
		}
		landed++
		if target.HasComponent(ecs.ComponentTypeEnemy) {
			monstersHit++
		}
	}
	return landed, monstersHit
}

// allRound is a shape that takes every offset.
func allRound(_, _ float64) bool { return true }

// fire spawns the attack's projectiles, each carrying the attacker as they are now.
func (s *CombatSystem) fire(attacker *ecs.Entity, at *components.TransformComponent, aimX, aimY float64, spec attackSpec) {
	aim := math.Atan2(aimY-at.Y, aimX-at.X)
	attack := s.snapshot(attacker, spec)
	p := spec.projectile

	for _, offset := range p.spread {
		angle := aim + offset
		shot := s.em.CreateEntity()
		shot.AddComponent(components.NewTransformComponent(at.X, at.Y))
		shot.AddComponent(components.NewVelocityComponent(math.Cos(angle)*p.speed, math.Sin(angle)*p.speed, p.speed))
		shot.AddComponent(components.NewProjectileComponent(attack, p.speed, p.maxDistance, p.radius, p.kind))
	}
}

// monsterShot is the one projectile a ranged monster's shot fires, read from
// the shot on its component; false for anything that carries none (FS-B4SG9
// §A R1, R9).
func monsterShot(attacker *ecs.Entity) (projectileSpec, bool) {
	mc, ok := attacker.GetComponent(ecs.ComponentTypeEnemy)
	if !ok {
		return projectileSpec{}, false
	}
	monster := mc.(*components.MonsterComponent)
	if !shoots(monster) {
		return projectileSpec{}, false
	}
	return projectileSpec{
		kind:        monster.ShotProjectileType,
		speed:       monster.ShotSpeed,
		maxDistance: monster.ShotMaxFlight,
		radius:      monster.ShotRadius,
		spread:      []float64{0},
	}, true
}

// startCharge sets a charge going from where the attacker stands toward the
// aim: +x when the aim is where they stand. The MovementSystem carries it. A
// rolling body starts none: one carry at a time, as a roll refuses a charge in
// flight (FS-7P736 §A R6, R8).
func startCharge(attacker *ecs.Entity, at *components.TransformComponent, aimX, aimY float64) {
	if Rolling(attacker) {
		return
	}
	dirX, dirY := 1.0, 0.0
	dx, dy := aimX-at.X, aimY-at.Y
	if dist := math.Hypot(dx, dy); dist > 0 {
		dirX, dirY = dx/dist, dy/dist
	}
	attacker.AddComponent(&components.DashComponent{
		Carry: components.Carry{
			DirX: dirX, DirY: dirY,
			Speed:     dashSpeed,
			Remaining: dashDistance,
		},
		FromX: at.X, FromY: at.Y,
	})
}

// settleCharge ends a charge that is over: one out of play goes at once and
// lays nothing, one spent or stopped ends where it stands.
func (s *CombatSystem) settleCharge(entity *ecs.Entity) {
	dc, ok := entity.GetComponent(ecs.ComponentTypeDash)
	if !ok {
		return
	}
	if !canAct(entity) {
		entity.RemoveComponent(ecs.ComponentTypeDash)
		return
	}
	if dc.(*components.DashComponent).Remaining <= carryEpsilon {
		s.EndCharge(entity)
	}
}

// EndCharge ends the entity's charge, if one is in flight, where it stands, and
// lays an Ashwalk wearer's trail along the path it actually travelled.
func (s *CombatSystem) EndCharge(entity *ecs.Entity) {
	dc, ok := entity.GetComponent(ecs.ComponentTypeDash)
	if !ok {
		return
	}
	entity.RemoveComponent(ecs.ComponentTypeDash)
	tc, ok := entity.GetComponent(ecs.ComponentTypeTransform)
	if !ok || !canAct(entity) {
		return
	}
	charge := dc.(*components.DashComponent)
	at := tc.(*components.TransformComponent)
	slog.Debug("charge ended",
		"entity_id", entity.ID,
		"travelled", math.Hypot(at.X-charge.FromX, at.Y-charge.FromY),
		"unspent", charge.Remaining,
	)
	s.layBurningTrail(entity, charge.FromX, charge.FromY, at.X, at.Y)
	markDashEnded(entity)
}

// layBurningTrail lays an Ashwalk Greaves wearer's trail along the path just
// dashed, as the charge ends: a magic hit from the wearer at power BasePower + their level,
// coefficient 1, nothing scaling it and no crit. It first burns on the next
// tick. A wearer has one live trail: this one replaces any still burning from
// their last dash. FS-4R9M9 §Requirements 36 (user decision 2026-10-09).
func (s *CombatSystem) layBurningTrail(wearer *ecs.Entity, fromX, fromY, toX, toY float64) {
	if !WornUniqueEffects(s.em, wearer)[types.UniqueEffectBurningDash] {
		return
	}
	tuning := s.effects.BurningTrail
	s.putOutTrailOf(wearer.ID)

	attack := components.AttackSnapshot{
		AttackerEntityID: wearer.ID,
		DamageType:       components.DamageMagic,
		Power:            float64(tuning.BasePower),
		Coefficient:      1,
	}
	if pc, ok := wearer.GetComponent(ecs.ComponentTypePlayer); ok {
		attack.AttackerMemberID = pc.(*components.PlayerComponent).MemberID
	}
	if sc, ok := wearer.GetComponent(ecs.ComponentTypeStats); ok {
		attack.Power += float64(sc.(*components.StatsComponent).Level)
	}

	trail := s.em.CreateEntity()
	trail.AddComponent(&components.BurningTrailComponent{
		Attack: attack,
		FromX:  fromX, FromY: fromY,
		ToX: toX, ToY: toY,
		HalfWidth: tuning.HalfWidth,
		Remaining: tuning.Seconds,
	})
}

// putOutTrailOf removes the wearer's live burning trail, if any.
func (s *CombatSystem) putOutTrailOf(wearerID uuid.UUID) {
	for _, entity := range s.em.GetAllEntities() {
		tc, ok := entity.GetComponent(ecs.ComponentTypeBurningTrail)
		if ok && tc.(*components.BurningTrailComponent).Attack.AttackerEntityID == wearerID {
			s.em.RemoveEntity(entity.ID)
		}
	}
}

// trailEpsilon absorbs the float drift of summing tick lengths, so a 3 s trail
// on 1/60 s ticks pulses at exactly 0, 0.5 … 2.5 s and burns out on its 180th.
const trailEpsilon = 1e-9

// burn advances one burning trail by a tick: on a pulse it hits each monster
// within HalfWidth of the path once, through applyHit, so a kill is credited
// to the wearer. Delvers are never hurt by it. It goes out when it burns out
// or its wearer is no longer in play. FS-4R9M9 §Requirements 36, 38.
func (s *CombatSystem) burn(entity *ecs.Entity, trail *components.BurningTrailComponent, deltaTime float64, entities []*ecs.Entity) {
	wearer, ok := s.em.GetEntity(trail.Attack.AttackerEntityID)
	if !ok || !InPlay(wearer) {
		s.em.RemoveEntity(entity.ID)
		return
	}

	if trail.UntilPulse <= trailEpsilon {
		for _, target := range entities {
			if !target.HasComponent(ecs.ComponentTypeEnemy) {
				continue
			}
			tc, ok := target.GetComponent(ecs.ComponentTypeTransform)
			if !ok {
				continue
			}
			to := tc.(*components.TransformComponent)
			if distanceToSegment(to.X, to.Y, trail.FromX, trail.FromY, trail.ToX, trail.ToY) <= trail.HalfWidth {
				s.applyHit(trail.Attack, target)
			}
		}
		trail.UntilPulse += s.effects.BurningTrail.PulseSeconds
	}

	trail.UntilPulse -= deltaTime
	trail.Remaining -= deltaTime
	if trail.Remaining <= trailEpsilon {
		s.em.RemoveEntity(entity.ID)
	}
}

// startRain marks an Arrow Rain's circle: centred on the aim when it is
// within the row's reach of the archer, else on the point that far along the
// line toward it. The archer's volley hit is captured now, as a projectile's
// is when it is fired. Nothing checks line of sight. FS-04EEA §E R23, R25, R27.
func (s *CombatSystem) startRain(archer *ecs.Entity, at *components.TransformComponent, aimX, aimY float64, spec attackSpec) {
	x, y := aimX, aimY
	if dist := math.Hypot(aimX-at.X, aimY-at.Y); dist > spec.reach {
		share := spec.reach / dist
		x, y = at.X+(aimX-at.X)*share, at.Y+(aimY-at.Y)*share
	}

	rain := s.em.CreateEntity()
	rain.AddComponent(&components.ArrowRainComponent{
		Attack:      s.snapshot(archer, spec),
		X:           x,
		Y:           y,
		Radius:      arrowRainRadius,
		VolleysLeft: arrowRainVolleys,
		UntilVolley: arrowRainVolleyGap,
	})
}

// rainEpsilon absorbs the float drift of summing tick lengths, so the volleys
// fall on exactly the ticks at 0.3, 0.6 … 1.5 s on 1/30 and 1/60 s ticks.
const rainEpsilon = 1e-9

// fall advances one Arrow Rain by a tick: on a volley it hits each valid
// target whose centre is within its circle once, through applyHit, so each
// rolls its own crit and a kill is credited to the archer. It keeps falling
// whatever became of the archer, and goes once its last volley has fallen.
// FS-04EEA §E R24–R26.
func (s *CombatSystem) fall(entity *ecs.Entity, rain *components.ArrowRainComponent, deltaTime float64, entities []*ecs.Entity) {
	rain.UntilVolley -= deltaTime
	if rain.UntilVolley > rainEpsilon {
		return
	}

	s.hitAround(rain.Attack, rain.X, rain.Y, rain.Radius, entities, allRound)

	rain.VolleysLeft--
	rain.UntilVolley += arrowRainVolleyGap
	if rain.VolleysLeft <= 0 {
		s.em.RemoveEntity(entity.ID)
	}
}

// distanceToSegment is how far (px, py) lies from the segment (ax, ay)–(bx, by).
func distanceToSegment(px, py, ax, ay, bx, by float64) float64 {
	dx, dy := bx-ax, by-ay
	lengthSquared := dx*dx + dy*dy
	if lengthSquared == 0 {
		return math.Hypot(px-ax, py-ay)
	}
	t := max(0, min(1, ((px-ax)*dx+(py-ay)*dy)/lengthSquared))
	return math.Hypot(px-(ax+t*dx), py-(ay+t*dy))
}

// applyHit resolves one hit against one target. A hit CanHit refuses is
// discarded before the crit roll: one on a dead or resolved target, a monster's
// on a monster, with player damage off a delver's on a delver, and a monster's
// strike or shot an archer sidesteps (FS-8RZ51 R29). A hit on a
// monster records its attacker, and the killing blow records the kill. A
// Spellwarden's Arcane Ward takes its share from mana before HP. A monster's
// strike on a Gravewarden wearer is reflected, on the whole hit. A hit on a
// monster returning home after a tethered reset lands for nothing: no damage,
// no attacker, no stun (FS-THHST §C R14). It reports whether the hit landed.
func (s *CombatSystem) applyHit(attack components.AttackSnapshot, target *ecs.Entity) bool {
	if !CanHit(attack, target, s.playerDamage) || s.sidestepped(attack, target) || returning(target) {
		return false
	}
	hc, _ := target.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)
	mc, targetIsMonster := target.GetComponent(ecs.ComponentTypeEnemy)

	damage, crit := attack.TrueDamage, false
	if damage <= 0 {
		if s.forcedCrit(attack, target) {
			attack.CritChance = 1
		}
		damage, crit = ResolveDamage(attack, s.mitigation(target), s.roll())
	}
	damage = damageTaken(target, health, damage)
	damage = underLongNight(target, damage)
	// the ward's mana share comes off first; only the HP share can be a
	// killing blow (FS-E1ZDG Edge States)
	toHealth := arcaneWard(target, damage)
	before := health.CurrentHealth
	if !lastStand(target, health, toHealth) {
		health.CurrentHealth = max(health.CurrentHealth-toHealth, 0)
	}
	// poison blades poison with a hit that cost health (FS-4EC7Z §E R18)
	if attack.PoisonSeconds > 0 && health.CurrentHealth < before {
		Poison(target, attack.PoisonSeconds)
	}

	// the hit that took it to 0 is the killing blow; every later one stops at
	// the dead-target check above, so this is true once per monster
	kill := targetIsMonster && health.CurrentHealth == 0
	if targetIsMonster {
		monster := mc.(*components.MonsterComponent)
		monster.LastAttacker = attack.AttackerEntityID
		if kill {
			s.recordKill(attack, target, monster)
		} else if attack.Stuns {
			stun(monster, stunFor(monster))
		}
	}

	slog.Debug("hit resolved",
		"attacker_entity_id", attack.AttackerEntityID,
		"target_entity_id", target.ID,
		"damage", damage,
		"crit", crit,
		"remaining_health", health.CurrentHealth,
	)

	if attack.FromMonster {
		s.reflect(attack, target, damage)
	}
	s.kickAfterHit(attack, crit, kill)
	s.combust(attack, target, damage, crit)
	s.split(attack, target, crit)
	s.shadowRefund(attack, target)
	return true
}

// returning reports whether the target is a monster walking home after a
// tethered reset (FS-THHST §C R14).
func returning(target *ecs.Entity) bool {
	mc, ok := target.GetComponent(ecs.ComponentTypeEnemy)
	return ok && mc.(*components.MonsterComponent).Returning
}

// stunFor is how long Earthbreaker stuns the monster: bossStun on a boss,
// monsterStun on any other. FS-04EEA §B R10.
func stunFor(monster *components.MonsterComponent) float64 {
	if monster.Boss {
		return bossStun
	}
	return monsterStun
}

// reflect answers a monster's strike on a Gravewarden's Oath wearer still in
// play: the striker takes max(1, round(ReflectPercent × the damage dealt)) as an
// unmitigated, non-crit hit from the wearer, through applyHit so a killing blow
// is a kill credited to them. The reflected hit is a delver's, never a
// monster's, so it never reflects in turn; a striker already at 0 is refused by
// CanHit. FS-4R9M9 §Requirements 34, 38.
func (s *CombatSystem) reflect(strike components.AttackSnapshot, wearer *ecs.Entity, damage int) {
	pc, isDelver := wearer.GetComponent(ecs.ComponentTypePlayer)
	if !isDelver || !InPlay(wearer) || !WornUniqueEffects(s.em, wearer)[types.UniqueEffectMeleeReflect] {
		return
	}
	striker, ok := s.em.GetEntity(strike.AttackerEntityID)
	if !ok {
		return
	}

	s.applyHit(components.AttackSnapshot{
		AttackerEntityID: wearer.ID,
		AttackerMemberID: pc.(*components.PlayerComponent).MemberID,
		DamageType:       strike.DamageType,
		TrueDamage:       max(1, int(math.Round(float64(damage)*float64(s.effects.ReflectPercent)/100))),
	}, striker)
}

// recordKill makes the kill record for a monster's killing blow.
func (s *CombatSystem) recordKill(attack components.AttackSnapshot, target *ecs.Entity, monster *components.MonsterComponent) {
	record := KillRecord{
		MonsterEntityID: target.ID,
		Archetype:       monster.Archetype,
		Level:           monster.Level,
		Elite:           monster.Elite,
		Boss:            monster.Boss,
		Champion:        monster.Champion,
		TopBoss:         monster.TopBoss,
		KillerMemberID:  attack.AttackerMemberID,
		Floor:           s.floor,
	}
	if attack.AllyOf != uuid.Nil {
		record.KillerMemberID, record.ByAlly = attack.AllyOf, true
	}
	if tc, ok := target.GetComponent(ecs.ComponentTypeTransform); ok {
		transform := tc.(*components.TransformComponent)
		record.X, record.Y = transform.X, transform.Y
	}

	s.kills = append(s.kills, record)
}

// snapshot captures what the attacker brings to this attack right now: class
// attack plus the equipped weapon's attack_power and worn flat damage, the
// scaling stat plus the worn attribute, crit chance from the weapon's
// critical_rate plus worn crit points (or a forced crit the cast carries), and
// a worn Lantern's pierce, or a Shadow Ranger's Shadow Shot piercing all; a
// Berserker's coefficient blood-priced.
func (s *CombatSystem) snapshot(attacker *ecs.Entity, spec attackSpec) components.AttackSnapshot {
	attack := bareSnapshot(attacker, spec)
	if sc, ok := attacker.GetComponent(ecs.ComponentTypeStats); ok {
		stats := sc.(*components.StatsComponent)
		attack.ScalingStat = scalingValue(spec.scaling, stats.Strength, stats.Agility, stats.Intelligence)
	}
	critRate := 0.0
	if weapon := wornItem(s.em, attacker, wornWeapon); weapon != nil {
		attack.Power += float64(weapon.AttackPower)
		critRate = weapon.CriticalRate
	}

	// worn gear on top, never written into the character's own stats
	gear := wornGear(attacker)
	attack.ScalingStat += scalingValue(spec.scaling, gear.Strength, gear.Agility, gear.Intelligence)
	attack.Power += float64(gear.FlatDamage)
	attack.CritChance = CritChance(critRate + float64(gear.CritChance)/100)
	if critsAsCast(attacker, spec.kind) {
		attack.CritChance = 1
	}

	if WornUniqueEffects(s.em, attacker)[types.UniqueEffectPierce] {
		attack.Pierce = s.effects.PierceExtraTargets
	}
	attack.Pierce += spec.pierce
	attack.PiercesAll = shadowRangersShadowShot(attacker, spec.kind)
	attack.Coefficient *= bloodPricedDamage(attacker)
	// Contract Settled raises the taker's own hits (FS-4EC7Z §E R19)
	attack.Coefficient *= settledDamage(attacker)

	return attack
}

// bareSnapshot is the part of an attack that needs nothing worn: who makes
// it, its damage type and coefficient, the base crit, and its Combat attack
// as the power. A monster wears nothing, so this is the whole of a monster's.
func bareSnapshot(attacker *ecs.Entity, spec attackSpec) components.AttackSnapshot {
	attack := components.AttackSnapshot{
		AttackerEntityID: attacker.ID,
		Kind:             spec.kind,
		DamageType:       spec.damageType,
		Coefficient:      spec.coefficient,
		CritChance:       CritChance(0),
		FromMonster:      attacker.HasComponent(ecs.ComponentTypeEnemy),
		Stuns:            spec.stuns,
	}
	if pc, ok := attacker.GetComponent(ecs.ComponentTypePlayer); ok {
		attack.AttackerMemberID = pc.(*components.PlayerComponent).MemberID
	}
	attack.AllyOf = hirerOf(attacker)
	if mc, ok := attacker.GetComponent(ecs.ComponentTypeEnemy); ok {
		attack.PoisonSeconds = mc.(*components.MonsterComponent).PoisonSeconds
	}
	if cc, ok := attacker.GetComponent(ecs.ComponentTypeCombat); ok {
		attack.Power = float64(cc.(*components.CombatComponent).Attack)
	}
	return attack
}

// mitigation is the target's defense (own + Σ armor defense_rating + worn
// defense) and magic resistance (own + Σ armor magic_resistance + worn magic
// resistance), read at the moment of the hit, with a Spellwarden's spell
// resistance. A delver's own magic resistance is 0; a monster's comes from its
// stat sheet.
func (s *CombatSystem) mitigation(target *ecs.Entity) Mitigation {
	var m Mitigation

	if cc, ok := target.GetComponent(ecs.ComponentTypeCombat); ok {
		combat := cc.(*components.CombatComponent)
		m.Defense = combat.Defense
		m.MagicResistance = combat.MagicResistance
	}

	for _, slot := range armorSlots {
		if armor := wornItem(s.em, target, slot); armor != nil {
			m.Defense += armor.DefenseRating
			m.MagicResistance += armor.MagicResistance
		}
	}

	gear := wornGear(target)
	m.Defense += gear.Defense
	m.MagicResistance += gear.MagicResistance

	m.SpellResistance = spellResistanceOf(target)

	return m
}

// wornGear is what the entity's worn gear adds this tick; zero when it has none.
func wornGear(entity *ecs.Entity) components.GearBonusComponent {
	if gc, ok := entity.GetComponent(ecs.ComponentTypeGearBonus); ok {
		return *gc.(*components.GearBonusComponent)
	}
	return components.GearBonusComponent{}
}

// scalingValue is what an attack's scaling reads from one set of attributes,
// the character's own or their worn gear's: one stat as is, or the mean of two
// with its half kept. Own and worn values add, so a hybrid attack scales on
// ((STR + worn STR) + (AGI + worn AGI)) / 2. FS-MAMHR §Requirements 7.
func scalingValue(scaling scalingStat, strength, agility, intelligence int) float64 {
	switch scaling {
	case scaleStrength:
		return float64(strength)
	case scaleAgility:
		return float64(agility)
	case scaleIntelligence:
		return float64(intelligence)
	case scaleStrengthAgility:
		return float64(strength+agility) / 2
	default:
		return 0
	}
}

func alive(entity *ecs.Entity) bool {
	hc, ok := entity.GetComponent(ecs.ComponentTypeHealth)
	return ok && hc.(*components.HealthComponent).CurrentHealth > 0
}

// CanHit reports whether a hit may land on a target at all. A target that is
// dead, or a delver out of play (escaped or left behind), takes nothing.
// Monsters never damage monsters, and with player damage off a delver never
// damages a delver (FS-77AB6 §Requirements 12, 14, 17). A projectile passes
// through whatever this refuses. Only a monster's hit lands on an encounter
// NPC: a delver's, its reflect, and a trap's pass it by (FS-4EC7Z §A R3), and
// nothing lands on a caged captive, behind bars (§D R13). A hired ally's
// lands on a monster and nothing else (§C R9). Nothing whose source is a
// delver or a hired ally lands on a hound, whatever the player-damage setting
// (FS-X2CMM R28, §Change: The archer's wolf W3): this one rule, here. Nothing
// lands on a rolling delver: no strike, shot, area, trap or trail, so a
// projectile flies through them (FS-7P736 §A R5).
func CanHit(attack components.AttackSnapshot, target *ecs.Entity, playerDamage PlayerDamage) bool {
	if !alive(target) || BodyKindOf(target) == BodyCaptive {
		return false
	}
	if sparesHound(attack, target) {
		return false
	}
	if attack.AllyOf != uuid.Nil && !target.HasComponent(ecs.ComponentTypeEnemy) {
		return false
	}
	if !attack.FromMonster && target.HasComponent(ecs.ComponentTypeEncounterNPC) {
		return false
	}

	targetIsDelver := target.HasComponent(ecs.ComponentTypePlayer)
	if targetIsDelver && !InPlay(target) {
		return false
	}
	// no hit of any source lands on a rolling delver, and one refused here
	// does nothing at all (FS-7P736 §A R5)
	if targetIsDelver && Rolling(target) {
		return false
	}
	if attack.FromMonster && target.HasComponent(ecs.ComponentTypeEnemy) {
		return false
	}
	fromDelver := attack.AttackerMemberID != uuid.Nil
	if fromDelver && targetIsDelver && playerDamage == PlayerDamageOff {
		return false
	}

	return true
}

// canAct reports whether an entity may still have its attacks resolved: a delver
// while in play, anything else while alive.
func canAct(entity *ecs.Entity) bool {
	if entity.HasComponent(ecs.ComponentTypePlayer) {
		return InPlay(entity)
	}
	return alive(entity)
}

func normalizeAngle(angle float64) float64 {
	for angle > math.Pi {
		angle -= 2 * math.Pi
	}
	for angle < -math.Pi {
		angle += 2 * math.Pi
	}
	return angle
}
