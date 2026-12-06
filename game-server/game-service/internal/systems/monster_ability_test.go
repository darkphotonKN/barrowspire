package systems

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// groundSlam is R11's Blood Troll slam.
var groundSlam = components.MonsterAbility{
	Kind: components.MonsterAbilityGroundSlam, Shape: components.AbilityAreaAroundSelf,
	MaxRange: 90, WindUp: 0.9, Cooldown: 7, Multiplier: 1.5, Radius: 130,
}

// bloodTroll stands a troll-timed monster with the ground slam at (x, y), its
// level damage 20.
func bloodTroll(t *testing.T, em *ecs.EntityManager, x, y float64) *ecs.Entity {
	t.Helper()
	e := troll(t, em, x, y)
	m := monster(e)
	m.Archetype, m.Name = components.MonsterArchetypeBloodTroll, "Blood Troll"
	m.Ability = groundSlam
	cc, _ := e.GetComponent(ecs.ComponentTypeCombat)
	cc.(*components.CombatComponent).Attack = 20
	return e
}

// A Blood Troll with its slam ready and a delver at 80 px, outside its 60 px
// reach but inside the slam's 90, stands and winds the slam up instead of
// chasing or swinging: `ability`, fixed where it stands, its cooldown started.
// FS-C8VM7 §B R12, R13, R17.
func TestMonsterAbility_ReadySlamInItsDistances_WindsUpInsteadOfASwing(t *testing.T) {
	em := ecs.NewEntityManager()
	b := bloodTroll(t, em, 500, 500)
	delver(em, 580, 500)

	brawl(em, 1)

	m := monster(b)
	assert.Equal(t, components.MonsterActionAbility, m.Action)
	assert.Zero(t, velocityOf(t, b).VX, "it stands to wind up")
	assert.Equal(t, 0.9, m.AbilityPending.Remaining)
	assert.Equal(t, 500.0, m.AbilityPending.X)
	assert.Equal(t, 500.0, m.AbilityPending.Y)
	assert.Equal(t, 7.0, m.AbilityCooldown, "the cooldown starts with the wind-up")
	assert.Zero(t, m.WindUpRemaining, "no swing wound up beside it")
}

// The slam lands on the circle fixed at the wind-up's start: a delver who
// stepped out is not hit, one inside is hit at 1.5 × level damage, mitigated;
// a monster inside is never hit. FS-C8VM7 §B R13, R14.
func TestMonsterAbility_SlamLandsOnTheFixedCircle(t *testing.T) {
	em := ecs.NewEntityManager()
	bloodTroll(t, em, 500, 500)
	target := sturdy(delver(em, 580, 500))
	inside := sturdy(delver(em, 500, 620)) // 120 px: its body overlaps the 130 px circle
	g := hunter(em, 420, 500)
	brawl(em, 1)

	moveTo(t, target, 700, 500) // steps out during the wind-up
	brawl(em, ticks(0.9))

	assert.Equal(t, 100000, health(target), "the delver who left the circle is not hit")
	assert.Equal(t, 100000-mitigated(20, 1.5), health(inside))
	assert.Equal(t, 40, health(g), "no monster is hit by a monster's ability")
}

// With the slam cooling, the troll attacks as before: it chases into reach and
// swings. FS-C8VM7 §B R12.
func TestMonsterAbility_Cooling_AttacksAsBefore(t *testing.T) {
	em := ecs.NewEntityManager()
	b := bloodTroll(t, em, 500, 500)
	d := sturdy(delver(em, 550, 500))
	monster(b).AbilityCooldown = 3

	brawl(em, 1)

	assert.Equal(t, components.MonsterActionAttack, monster(b).Action)
	require.Positive(t, monster(b).WindUpRemaining)
	brawl(em, ticks(0.7))
	assert.Equal(t, 100000-mitigated(20, 1), health(d))
}

// cleave is R11's dark warrior cleave.
var cleave = components.MonsterAbility{
	Kind: components.MonsterAbilityCleave, Shape: components.AbilityCone,
	MaxRange: 110, WindUp: 0.8, Cooldown: 6, Multiplier: 1.6, Radius: 110, Arc: 120,
}

// darkWarrior stands a troll-timed monster with the cleave at (x, y), its level
// damage 30.
func darkWarrior(t *testing.T, em *ecs.EntityManager, x, y float64) *ecs.Entity {
	t.Helper()
	e := troll(t, em, x, y)
	m := monster(e)
	m.Archetype, m.Name = components.MonsterArchetypeDarkWarrior, "Dark Warrior"
	m.Ability = cleave
	cc, _ := e.GetComponent(ecs.ComponentTypeCombat)
	cc.(*components.CombatComponent).Attack = 30
	return e
}

// A cleave points along the facing at its wind-up's start: it hits a delver in
// front within 110 px and 60° of that facing, not one behind, even with its
// body over the cleaver's back, nor one at the side past 60°, nor one in front
// beyond its reach. FS-C8VM7 §B R13, R14.
func TestMonsterAbility_CleaveHitsTheConeInFront(t *testing.T) {
	em := ecs.NewEntityManager()
	w := darkWarrior(t, em, 500, 500)
	target := sturdy(delver(em, 600, 500))  // in front, 100 px: aimed at
	flank := sturdy(delver(em, 550, 570))   // 54° off the facing, 86 px
	behind := sturdy(delver(em, 420, 500))  // 80 px behind
	hugging := sturdy(delver(em, 490, 500)) // 10 px behind, its body over the cleaver's
	side := sturdy(delver(em, 500, 590))    // 90° off
	far := sturdy(delver(em, 500+115, 500)) // in front, past the reach
	monster(w).Target = target.ID           // the one it is after, though another stands nearer
	brawl(em, 1)
	require.Equal(t, components.MonsterActionAbility, monster(w).Action)

	brawl(em, ticks(0.8))

	assert.Equal(t, 100000-mitigated(30, 1.6), health(target))
	assert.Equal(t, 100000-mitigated(30, 1.6), health(flank))
	assert.Equal(t, 100000, health(behind))
	assert.Equal(t, 100000, health(hugging), "a body behind the cleaver's centre is outside the cone")
	assert.Equal(t, 100000, health(side))
	assert.Equal(t, 100000, health(far))
}

// The target dies during the wind-up: an area still lands where it was fixed,
// on whoever is left in it, and the cooldown stays spent. FS-C8VM7 §Edge States.
func TestMonsterAbility_TargetGoneDuringTheWindUp_TheAreaStillLands(t *testing.T) {
	em := ecs.NewEntityManager()
	b := bloodTroll(t, em, 500, 500)
	target := delver(em, 580, 500)
	other := sturdy(delver(em, 500, 400))
	brawl(em, 1)

	killDelver(target)
	brawl(em, ticks(0.9))

	assert.Equal(t, 100000-mitigated(20, 1.5), health(other))
	assert.Positive(t, monster(b).AbilityCooldown)
}

// A monster that dies mid wind-up drops its ability: nothing lands, nothing
// stays pending on the corpse. FS-C8VM7 §B R17.
func TestMonsterAbility_DiesDuringTheWindUp_NothingLands(t *testing.T) {
	em := ecs.NewEntityManager()
	b := bloodTroll(t, em, 500, 500)
	d := sturdy(delver(em, 580, 500))
	brawl(em, 1)

	hc, _ := b.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 0
	NewMonsterDeathSystem(em, 4).Update(tickSeconds, em.GetAllEntities())
	brawl(em, ticks(0.9))

	assert.Zero(t, monster(b).AbilityPending.Remaining)
	assert.Equal(t, 100000, health(d))
}

// The shot abilities, as R11 gives them.
var (
	volley = components.MonsterAbility{
		Kind: components.MonsterAbilityVolley, Shape: components.AbilityShots,
		MaxRange: 320, WindUp: 0.6, Cooldown: 5, Multiplier: 1,
		ProjectileType: "bone_arrow", ShotSpeed: 420, ShotRadius: 8, ShotMaxFlight: 850, Shots: 3, Fan: 12,
	}
	thrownDagger = components.MonsterAbility{
		Kind: components.MonsterAbilityDagger, Shape: components.AbilityShots,
		MinRange: 90, MaxRange: 260, WindUp: 0.4, Cooldown: 5, Multiplier: 1,
		ProjectileType: "thrown_dagger", ShotSpeed: 480, ShotRadius: 8, ShotMaxFlight: 520, Shots: 1,
	}
	rockThrow = components.MonsterAbility{
		Kind: components.MonsterAbilityRock, Shape: components.AbilityShots,
		MinRange: 140, MaxRange: 380, WindUp: 1.0, Cooldown: 7, Multiplier: 1.5,
		ProjectileType: "ogre_rock", ShotSpeed: 240, ShotRadius: 18, ShotMaxFlight: 420, Shots: 1,
	}
)

// goblin stands a ghoul-timed monster with the thrown dagger at (x, y), its
// aggro wide enough to see a delver at its dagger's reach.
func goblin(em *ecs.EntityManager, x, y float64) *ecs.Entity {
	e := hunter(em, x, y)
	m := monster(e)
	m.Archetype, m.Name = components.MonsterArchetypeGoblin, "Goblin"
	m.AggroRadius = 280
	m.Ability = thrownDagger
	return e
}

// aloft is a projectile in the air: what it is and where it heads.
type aloft struct {
	shot  *components.ProjectileComponent
	angle float64 // degrees
	speed float64
}

func aloftShots(em *ecs.EntityManager) []aloft {
	var out []aloft
	for _, e := range em.GetAllEntities() {
		pc, ok := e.GetComponent(ecs.ComponentTypeProjectile)
		if !ok {
			continue
		}
		vc, _ := e.GetComponent(ecs.ComponentTypeVelocity)
		v := vc.(*components.VelocityComponent)
		out = append(out, aloft{
			shot:  pc.(*components.ProjectileComponent),
			angle: math.Atan2(v.VY, v.VX) * 180 / math.Pi,
			speed: math.Hypot(v.VX, v.VY),
		})
	}
	return out
}

// A Wight Archer's volley looses 3 `bone_arrow`s 12° apart, the middle one on
// its target, at the arrow's numbers. FS-C8VM7 §B R11, R14, R18.
func TestMonsterAbility_VolleyLoosesThreeArrowsFanned(t *testing.T) {
	em := ecs.NewEntityManager()
	a := archer(em, 500, 500)
	monster(a).Ability = volley
	delver(em, 700, 500)

	brawl(em, 1)
	require.Equal(t, components.MonsterActionAbility, monster(a).Action)
	brawl(em, ticks(0.6))

	got := aloftShots(em)
	require.Len(t, got, 3)
	var angles []float64
	for _, f := range got {
		assert.Equal(t, "bone_arrow", f.shot.ProjectileType)
		assert.InDelta(t, 420.0, f.speed, 1e-9)
		assert.Equal(t, 8.0, f.shot.Radius)
		assert.Equal(t, 850.0, f.shot.MaxDistance)
		assert.True(t, f.shot.Attack.FromMonster)
		assert.Equal(t, 1.0, f.shot.Attack.Coefficient)
		angles = append(angles, f.angle)
	}
	assert.ElementsMatch(t, []float64{-12, 0, 12}, roundAll(angles))
}

func roundAll(vs []float64) []float64 {
	out := make([]float64, len(vs))
	for i, v := range vs {
		out[i] = math.Round(v*1e6) / 1e6
	}
	return out
}

// A goblin at 200 px with its dagger ready stops chasing and throws it, as a
// `thrown_dagger` with R11's numbers, at where its target stands as the
// wind-up ends; with the dagger cooling it chases. FS-C8VM7 §B R12, R13.
func TestMonsterAbility_GoblinAt200px_ThrowsItsDaggerOrChases(t *testing.T) {
	t.Run("ready: stops and throws", func(t *testing.T) {
		em := ecs.NewEntityManager()
		g := goblin(em, 500, 500)
		d := delver(em, 700, 500)

		brawl(em, 1)
		assert.Equal(t, components.MonsterActionAbility, monster(g).Action)
		assert.Zero(t, velocityOf(t, g).VX, "it stops to throw")

		moveTo(t, d, 700, 600) // the dagger tracks them through the wind-up
		brawl(em, ticks(0.4))

		got := aloftShots(em)
		require.Len(t, got, 1)
		assert.Equal(t, "thrown_dagger", got[0].shot.ProjectileType)
		assert.InDelta(t, 480.0, got[0].speed, 1e-9)
		assert.Equal(t, 8.0, got[0].shot.Radius)
		assert.Equal(t, 520.0, got[0].shot.MaxDistance)
		assert.InDelta(t, math.Atan2(100, 200)*180/math.Pi, got[0].angle, 1e-6)
		assert.InDelta(t, 100/math.Hypot(100, 200), monster(g).FacingY, 1e-9, "it turned with its target")
	})
	t.Run("cooling: chases", func(t *testing.T) {
		em := ecs.NewEntityManager()
		g := goblin(em, 500, 500)
		delver(em, 700, 500)
		monster(g).AbilityCooldown = 2

		brawl(em, 1)

		assert.Equal(t, components.MonsterActionMove, monster(g).Action)
		assert.Empty(t, aloftShots(em))
	})
}

// Inside a shot ability's least distance it is not used: an ogre at 100 px
// swings, never throws. FS-C8VM7 §B R11, R12.
func TestMonsterAbility_InsideTheLeastDistance_IsNotUsed(t *testing.T) {
	em := ecs.NewEntityManager()
	o := troll(t, em, 500, 500)
	monster(o).Ability = rockThrow
	delver(em, 550, 500)

	brawl(em, 1)

	assert.Equal(t, components.MonsterActionAttack, monster(o).Action)
}

// An ogre's rock leaves as an `ogre_rock` with R11's numbers and lands at 1.5
// × its level damage; a wall in its flight stops it. FS-C8VM7 §B R14, R18.
func TestMonsterAbility_OgreRock(t *testing.T) {
	t.Run("lands at × 1.5", func(t *testing.T) {
		em := ecs.NewEntityManager()
		o := troll(t, em, 500, 500)
		monster(o).Ability = rockThrow
		cc, _ := o.GetComponent(ecs.ComponentTypeCombat)
		cc.(*components.CombatComponent).Attack = 24
		d := sturdy(delver(em, 700, 500))

		skirmish(em, ticks(1.0))
		got := aloftShots(em)
		require.Len(t, got, 1)
		assert.Equal(t, "ogre_rock", got[0].shot.ProjectileType)
		assert.InDelta(t, 240.0, got[0].speed, 1e-9)
		assert.Equal(t, 18.0, got[0].shot.Radius)
		assert.Equal(t, 420.0, got[0].shot.MaxDistance)

		skirmish(em, ticks(1.0))
		assert.Equal(t, 100000-mitigated(24, 1.5), health(d))
	})
	t.Run("a wall stops it", func(t *testing.T) {
		em := ecs.NewEntityManager()
		o := troll(t, em, 500, 500)
		monster(o).Ability = rockThrow
		d := sturdy(delver(em, 700, 500))
		wall := em.CreateEntity()
		wall.AddComponent(components.NewWallComponent(uuid.New(), uuid.New(), 20, 100))
		wall.AddComponent(components.NewTransformComponent(600, 450))

		skirmish(em, ticks(3))

		assert.Positive(t, monster(o).AbilityCooldown, "it threw")
		assert.Equal(t, 100000, health(d))
		assert.Empty(t, aloftShots(em))
	})
}

// A shot ability is used only in sight, by the shot sight test at its own
// radius: a goblin with rock between it and its target walks on; with a clear
// flight it stands and throws. FS-C8VM7 §B R12.
func TestMonsterAbility_ShotOutOfSight_IsNotUsed(t *testing.T) {
	tests := []struct {
		name         string
		gx, gy       float64
		dx, dy       float64
		wantThrowing bool
	}{
		{"rock between", 200, 180, 200, 380, false},
		{"through the gap", 600, 200, 600, 400, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			grid, _ := floorOf(t, em, behindAWall)
			g := goblin(em, tt.gx, tt.gy)
			delver(em, tt.dx, tt.dy)

			NewMonsterAISystem(firstRoll, grid).Update(tickSeconds, em.GetAllEntities())

			if tt.wantThrowing {
				assert.Equal(t, components.MonsterActionAbility, monster(g).Action)
				return
			}
			assert.Equal(t, components.MonsterActionMove, monster(g).Action)
			assert.Zero(t, monster(g).AbilityCooldown, "still ready")
		})
	}
}

// A Banshee's wail is the widest circle: from 200 px it winds up, and it lands
// on a delver whose body overlaps its 180 px at 1.2 × level damage, never on
// one who backed out of it. FS-C8VM7 §B R11, R14.
func TestMonsterAbility_WailLandsOnItsCircle(t *testing.T) {
	em := ecs.NewEntityManager()
	b := hunter(em, 500, 500)
	m := monster(b)
	m.Archetype, m.Name, m.AggroRadius = components.MonsterArchetypeBanshee, "Banshee", 300
	m.Ability = components.MonsterAbility{
		Kind: components.MonsterAbilityWail, Shape: components.AbilityAreaAroundSelf,
		MaxRange: 200, WindUp: 0.7, Cooldown: 8, Multiplier: 1.2, Radius: 180,
	}
	leaves := sturdy(delver(em, 690, 500))
	stays := sturdy(delver(em, 500, 320))
	brawl(em, 1)
	require.Equal(t, components.MonsterActionAbility, m.Action)

	moveTo(t, leaves, 760, 500)
	brawl(em, ticks(0.7))

	assert.Equal(t, 100000, health(leaves))
	assert.Equal(t, 100000-mitigated(6, 1.2), health(stays))
}

// FS-4EC7Z §A R3, §C R9: a monster's area lands on the encounter NPCs it
// hunts, an ally and a peaceful one, as on a delver; a caged captive in it is
// passed by.
func TestMonsterAbility_SlamLandsOnTheHuntedEncounterNPCs(t *testing.T) {
	em := ecs.NewEntityManager()
	bloodTroll(t, em, 500, 500)
	sturdy(delver(em, 580, 500))
	ally := allyNPC(em, 500, 600)
	peaceful := pilgrim(em, 420, 500)
	caged := encounterNPC(em, 500, 400, components.StanceCaged)
	brawl(em, 1)
	brawl(em, ticks(0.9))

	assert.Less(t, health(ally), 1000, "an ally in the circle is hit")
	assert.Less(t, health(peaceful), 1000, "a peaceful NPC in the circle is hit")
	assert.Equal(t, 1000, health(caged), "a caged captive is passed by")
}

// FS-4EC7Z §A R3: a cleave in front lands on a peaceful NPC there.
func TestMonsterAbility_CleaveLandsOnAPeacefulNPCInFront(t *testing.T) {
	em := ecs.NewEntityManager()
	w := darkWarrior(t, em, 500, 500)
	target := sturdy(delver(em, 600, 500))
	peaceful := pilgrim(em, 560, 530)
	monster(w).Target = target.ID
	brawl(em, 1)
	require.Equal(t, components.MonsterActionAbility, monster(w).Action)
	brawl(em, ticks(0.8))
	assert.Less(t, health(peaceful), 1000)
}

// FS-4EC7Z §A R3: a death burst lands on an ally and a peaceful NPC inside
// it; a caged captive inside it is passed by.
func TestDeathBurst_LandsOnTheHuntedEncounterNPCs(t *testing.T) {
	em := ecs.NewEntityManager()
	b := blightborn(em, 500, 500)
	ally := allyNPC(em, 580, 500)
	peaceful := pilgrim(em, 420, 500)
	caged := encounterNPC(em, 500, 580, components.StanceCaged)
	slay(em, uuid.New(), b)
	burstOut(em, ticks(0.8)+1)
	assert.Less(t, health(ally), 1000)
	assert.Less(t, health(peaceful), 1000)
	assert.Equal(t, 1000, health(caged))
}

// charge is FS-94CK3 §H R40's charge, on a test sheet.
var charge = components.MonsterAbility{
	Kind: components.MonsterAbilityCharge, Shape: components.AbilityCharge,
	MinRange: 160, MaxRange: 420, WindUp: 0.9, LeapTime: 0.45, Cooldown: 9, Multiplier: 1.8,
	Radius: 130, Arc: 140,
}

// charger stands a troll-timed monster with the charge at (x, y), its level
// damage 30 and its aggro wide enough to see past the charge's reach.
func charger(t *testing.T, em *ecs.EntityManager, x, y float64) *ecs.Entity {
	t.Helper()
	e := troll(t, em, x, y)
	m := monster(e)
	m.Ability = charge
	m.AggroRadius, m.LeashRadius = 600, 900
	cc, _ := e.GetComponent(ecs.ComponentTypeCombat)
	cc.(*components.CombatComponent).Attack = 30
	return e
}

// The charge is chosen only with its target between 160 and 420 px: at 100 or
// 500 px it is not, at 300 it is. FS-94CK3 §H R40.
func TestCharge_ChosenOnlyInsideItsDistances(t *testing.T) {
	tests := []struct {
		name string
		at   float64
		want bool
	}{
		{"100 px", 100, false},
		{"300 px", 300, true},
		{"500 px", 500, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			c := charger(t, em, 500, 500)
			d := delver(em, 500+tt.at, 500)

			brawl(em, 1)

			m := monster(c)
			require.Equal(t, d.ID, m.Target, "it is after the delver")
			assert.Equal(t, tt.want, m.Action == components.MonsterActionAbility)
			assert.Equal(t, tt.want, m.AbilityCooldown > 0)
		})
	}
}

// A charge winds up 0.9 s rooted on the point its target stood on, rushes
// there in 0.45 s, the target stepping off it not moving it, and lands a
// 140°/130 px cone facing the rush at 1.8 × its level damage: on whoever
// stands on the point or ahead of it within reach, never behind it, nor on
// the target who left. Its 9 s cooldown starts with the wind-up.
// FS-94CK3 §H R40, R41.
func TestCharge_WindsUpRootedThenRushesToTheFixedPointAndLandsItsCone(t *testing.T) {
	em := ecs.NewEntityManager()
	c := charger(t, em, 800, 500)
	target := sturdy(delver(em, 500, 500)) // 300 px west
	brawl(em, 1)

	m := monster(c)
	require.Equal(t, components.MonsterActionAbility, m.Action)
	assert.Equal(t, 500.0, m.AbilityPending.X, "fixed where its target stood")
	assert.Equal(t, 500.0, m.AbilityPending.Y)
	assert.InDelta(t, 1.35, m.AbilityPending.Remaining, 1e-9, "the wind-up and the rush until it lands")
	assert.Equal(t, 9.0, m.AbilityCooldown)
	assert.Equal(t, -1.0, m.FacingX, "it faces the rush")

	moveTo(t, target, 500, 700)                 // steps off the point
	onPoint := sturdy(delver(em, 500, 500))     // on the landing point, the cone's apex
	ahead := sturdy(delver(em, 380, 540))       // 126 px past it, 18° off the rush
	behind := sturdy(delver(em, 560, 500))      // 60 px behind it
	wide := sturdy(delver(em, 500-30, 500+100)) // 73° off the rush, past the 70°

	brawl(em, ticks(0.9)-2)
	assert.Equal(t, 800.0, transformOf(t, c).X, "rooted through the wind-up")
	assert.Zero(t, velocityOf(t, c).VX)
	assert.Equal(t, 500.0, m.AbilityPending.X, "the point did not follow the target")

	brawl(em, ticks(0.2))
	assert.Less(t, transformOf(t, c).X, 800.0, "it is rushing")
	assert.Greater(t, transformOf(t, c).X, 500.0)
	assert.Equal(t, components.MonsterActionAbility, m.Action)
	assert.Equal(t, -1.0, m.FacingX, "still facing the rush")

	brawl(em, ticks(0.45))
	assert.Equal(t, 500.0, transformOf(t, c).X, "it ends on the point")
	assert.Equal(t, 500.0, transformOf(t, c).Y)
	hit := 100000 - mitigated(30, 1.8)
	assert.Equal(t, hit, health(onPoint))
	assert.Equal(t, hit, health(ahead))
	assert.Equal(t, 100000, health(behind), "behind the point is outside the cone")
	assert.Equal(t, 100000, health(wide))
	assert.Equal(t, 100000, health(target), "the target who left is missed")
	assert.Zero(t, m.AbilityPending.Remaining)
}

// keepOut lays a keep-out rect of a dressing kind, by its top-left corner.
func keepOut(em *ecs.EntityManager, x, y, w, h float64, dressing components.WallDressing) {
	wall := components.NewWallComponent(uuid.New(), uuid.New(), w, h)
	wall.Dressing = dressing
	e := em.CreateEntity()
	e.AddComponent(wall)
	e.AddComponent(components.NewTransformComponent(x, y))
}

// On a floor with no grid, as the fields and the castle floors are, a charge
// whose line from where it stands to its landing point crosses a `wall`
// keep-out is called off as its wind-up ends: it never rushes, lands nothing,
// and its cooldown stays spent, as a leap's call-off does. Coordinator ruling
// on FS-94CK3 §H R40 (2026-12-06).
func TestCharge_NoGrid_RushLineCrossingAWall_IsCalledOff(t *testing.T) {
	em := ecs.NewEntityManager()
	c := charger(t, em, 800, 500)
	target := sturdy(delver(em, 500, 500))
	keepOut(em, 640, 300, 20, 400, components.WallDressingWall) // between them: x 640–660
	skirmish(em, 1)
	m := monster(c)
	require.Equal(t, components.MonsterActionAbility, m.Action, "chosen: it cannot tell yet")

	skirmish(em, ticks(0.9))

	assert.Zero(t, m.AbilityPending.Remaining, "called off")
	assert.Greater(t, transformOf(t, c).X, 660.0, "it never crossed the wall")
	assert.Greater(t, m.AbilityCooldown, 7.0, "its cooldown stays spent")
	assert.Equal(t, 100000, health(target))
}

// The rush ignores the pillars and furniture it passes over: a line crossing
// only a pillar and a long table rushes, lands on its point and lands its cone.
// FS-94CK3 §H R40, §Edge States "The charge's rush path crosses a pillar".
func TestCharge_NoGrid_RushLineCrossingOnlyAPillarAndATable_RushesAndLands(t *testing.T) {
	em := ecs.NewEntityManager()
	c := charger(t, em, 800, 500)
	target := delver(em, 500, 500)
	keepOut(em, 630, 480, 40, 40, components.WallDressingPillar)
	keepOut(em, 540, 470, 60, 60, "long_table")
	skirmish(em, 1)
	m := monster(c)
	require.Equal(t, components.MonsterActionAbility, m.Action)

	moveTo(t, target, 500, 900) // steps away, out of the cone
	ahead := sturdy(delver(em, 400, 500))
	for range ticks(1.35) {
		if m.AbilityPending.Remaining == 0 {
			break
		}
		skirmish(em, 1)
	}

	require.Zero(t, m.AbilityPending.Remaining, "it landed")
	at := transformOf(t, c)
	assert.InDelta(t, 500.0, at.X, 1e-9, "it rushed over the pillar and the table to the point")
	assert.InDelta(t, 500.0, at.Y, 1e-9)
	assert.Equal(t, 100000-mitigated(30, 1.8), health(ahead), "its cone landed")
}

// FS-RSRDG §D R26–R30, §D′ R31 (I-RSRDG-5): the mummy-king's wake call.

// wakeCall is the mummy-king's call as its sheet gives it.
var wakeCall = components.MonsterAbility{
	Kind: components.MonsterAbilityWakeCourt, Shape: components.AbilityCall, WindUp: 1.0,
}

// court records each call it is asked to wake, king and waker.
type court struct{ calls [][2]uuid.UUID }

func (c *court) WakeCourt(king, waker uuid.UUID) {
	c.calls = append(c.calls, [2]uuid.UUID{king, waker})
}

// mummyKing stands a troll-timed king with the wake call at (x, y), at
// health of 1000, tethered to a 420 px chamber round where it stands.
func mummyKing(t *testing.T, em *ecs.EntityManager, x, y float64) *ecs.Entity {
	t.Helper()
	e := troll(t, em, x, y)
	m := monster(e)
	m.Archetype, m.Name, m.Boss = components.MonsterArchetypeMummyKing, "Sethra the Veiled", true
	m.Ability = wakeCall
	m.Tether = components.Tether{X: x, Y: y, Radius: 420}
	hc, _ := e.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth, hc.(*components.HealthComponent).MaxHealth = 1000, 1000
	return e
}

// wound sets a monster's health.
func wound(e *ecs.Entity, hp int) {
	hc, _ := e.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = hp
}

// summon ticks monster AI, with its court, and combat together for n ticks.
func summon(em *ecs.EntityManager, c Court, n int) {
	ai := NewMonsterAISystem(firstRoll, nil)
	ai.Court = c
	combat := NewCombatSystem(em, neverCrit, PlayerDamageOff, testUniqueEffects)
	for range n {
		entities := em.GetAllEntities()
		ai.Update(tickSeconds, entities)
		combat.Update(tickSeconds, entities, nil)
	}
}

// Above half health the king fights as any monster, the call never chosen by
// range; at half or below it starts `wake_court`, rooted, striking no one for
// its 1.0 s wind-up, then asks its court to wake on its target, once, dealing
// no damage. R26, R31; AC "the wake call".
func TestWakeCall_AtHalfHealth_WindsUpRootedThenWakesTheCourtOnItsTarget(t *testing.T) {
	em := ecs.NewEntityManager()
	k := mummyKing(t, em, 500, 500)
	d := sturdy(delver(em, 550, 500))
	c := &court{}

	wound(k, 501)
	summon(em, c, 1)
	require.Equal(t, components.MonsterActionAttack, monster(k).Action, "above half it swings")
	monster(k).WindUpRemaining, monster(k).AttackCooldown = 0, 0

	wound(k, 500)
	summon(em, c, 1)
	m := monster(k)
	assert.Equal(t, components.MonsterActionAbility, m.Action)
	assert.InDelta(t, 1.0, m.AbilityPending.Remaining, 1e-9)
	assert.True(t, m.CallSpent)

	struck := health(d)
	for range ticks(1.0) - 2 {
		summon(em, c, 1)
		assert.Zero(t, velocityOf(t, k).VX, "rooted through the wind-up")
		assert.Equal(t, components.MonsterActionAbility, monster(k).Action)
	}
	assert.Empty(t, c.calls, "not before the wind-up ends")
	summon(em, c, 1)
	assert.Equal(t, [][2]uuid.UUID{{k.ID, d.ID}}, c.calls)
	assert.Equal(t, struck, health(d), "the call deals no damage")

	wound(k, 100)
	summon(em, c, ticks(3))
	assert.Len(t, c.calls, 1, "once per engagement")
}

// A reset during the wind-up drops it: nothing wakes, and the king is armed
// again, so its next fall to half calls again. A death during the wind-up
// lands nothing. R28, R29; Edge States.
func TestWakeCall_ResetOrDeathDuringTheWindUp_WakesNothing(t *testing.T) {
	t.Run("reset, armed again", func(t *testing.T) {
		em := ecs.NewEntityManager()
		k := mummyKing(t, em, 500, 500)
		d := sturdy(delver(em, 550, 500))
		c := &court{}
		wound(k, 400)
		summon(em, c, 1)
		require.True(t, monster(k).CallSpent)

		reset(k, monster(k))
		assert.False(t, monster(k).CallSpent, "armed again")
		assert.Zero(t, monster(k).AbilityPending.Remaining, "its wind-up dropped")
		monster(k).Returning = false
		summon(em, c, ticks(1.0))
		assert.Empty(t, c.calls, "full health: no call")

		wound(k, 400)
		summon(em, c, ticks(1.0)+1)
		assert.Equal(t, [][2]uuid.UUID{{k.ID, d.ID}}, c.calls, "its next fall to half calls")
	})
	t.Run("death", func(t *testing.T) {
		em := ecs.NewEntityManager()
		k := mummyKing(t, em, 500, 500)
		sturdy(delver(em, 550, 500))
		c := &court{}
		wound(k, 400)
		summon(em, c, 1)

		wound(k, 0)
		NewMonsterDeathSystem(em, 4).Update(tickSeconds, em.GetAllEntities())
		summon(em, c, ticks(1.0))
		assert.Empty(t, c.calls)
	})
}

// Its target gone by the landing, the waker is the nearest player in play
// inside its chamber; with none (a fallen player beside it counts for
// nothing), nothing wakes and it is armed again, calling once it has someone
// to fight. R29, R30.
func TestWakeCall_TargetGoneAtTheLanding_WakesOnTheNearestInTheChamberOrNone(t *testing.T) {
	t.Run("the nearest in play in the chamber", func(t *testing.T) {
		em := ecs.NewEntityManager()
		k := mummyKing(t, em, 500, 500)
		target := sturdy(delver(em, 550, 500))
		c := &court{}
		wound(k, 400)
		summon(em, c, 1)

		leaveDelver(target)
		near := sturdy(delver(em, 500, 800))   // 300 px in, out of its aggro
		sturdy(delver(em, 500, 860))           // 360 px in, farther
		sturdy(delver(em, 1000, 500))          // outside the chamber
		wound(sturdy(delver(em, 520, 500)), 0) // fallen beside it
		summon(em, c, ticks(1.0))
		assert.Equal(t, [][2]uuid.UUID{{k.ID, near.ID}}, c.calls)
		assert.True(t, monster(k).CallSpent)
	})
	t.Run("nobody in play in the chamber", func(t *testing.T) {
		em := ecs.NewEntityManager()
		k := mummyKing(t, em, 500, 500)
		target := sturdy(delver(em, 550, 500))
		c := &court{}
		wound(k, 400)
		summon(em, c, 1)

		wound(target, 0) // fallen at its feet
		sturdy(delver(em, 1000, 500))
		summon(em, c, ticks(1.0))
		assert.Empty(t, c.calls)
		assert.False(t, monster(k).CallSpent, "armed again")
		assert.NotEqual(t, components.MonsterActionAbility, monster(k).Action, "with no one to fight it waits for its next target")

		newcomer := sturdy(delver(em, 600, 500))
		summon(em, c, ticks(1.0)+1)
		assert.Equal(t, [][2]uuid.UUID{{k.ID, newcomer.ID}}, c.calls, "and calls on them")
	})
}

// A stun during the wind-up drops it as it drops any monster ability's,
// nothing landing and the call left spent for the engagement. R29 (C8VM7 §B).
func TestWakeCall_StunDuringTheWindUp_LandsNothingAndStaysSpent(t *testing.T) {
	em := ecs.NewEntityManager()
	k := mummyKing(t, em, 500, 500)
	sturdy(delver(em, 550, 500))
	c := &court{}
	wound(k, 400)
	summon(em, c, 1)

	stun(monster(k), 0.5)
	summon(em, c, ticks(2.0))
	assert.Empty(t, c.calls)
	assert.True(t, monster(k).CallSpent)
}
