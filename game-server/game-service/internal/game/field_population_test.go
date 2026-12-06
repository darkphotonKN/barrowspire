package game

import (
	"context"
	"log/slog"
	"math"
	"strings"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §Requirements 26–29, 36–37. I-X2F2H-3.

// fieldFactored is what the test expects of a field monster's stats: the
// Spire's level curve, × the place's factor, rounded, HP and damage at least 1;
// then the Spire's elite multipliers on top. Built from the live functions and
// constants, never from copied numbers (R29).
func fieldFactored(archetype components.MonsterArchetype, level int, factor float64, elite bool) monsterStats {
	spire := monsterSheets[archetype].statsAt(level)
	scale := func(v int) int { return int(math.Round(float64(v) * factor)) }

	want := monsterStats{
		HP:              max(scale(spire.HP), 1),
		Damage:          max(scale(spire.Damage), 1),
		Defense:         scale(spire.Defense),
		MagicResistance: scale(spire.MagicResistance),
	}
	if elite {
		want.HP = int(math.Round(float64(want.HP) * EliteHPMultiplier))
		want.Damage = int(math.Round(float64(want.Damage) * EliteDamageMultiplier))
	}
	return want
}

// statsOf reads a spawned monster's stats off its Health and Combat.
func statsOf(t *testing.T, m *ecs.Entity) monsterStats {
	t.Helper()
	hc, ok := m.GetComponent(ecs.ComponentTypeHealth)
	require.True(t, ok)
	cc, ok := m.GetComponent(ecs.ComponentTypeCombat)
	require.True(t, ok)
	health := hc.(*components.HealthComponent)
	combat := cc.(*components.CombatComponent)
	assert.Equal(t, health.MaxHealth, health.CurrentHealth, "spawned at full health")
	return monsterStats{HP: health.MaxHealth, Damage: combat.Attack, Defense: combat.Defense, MagicResistance: combat.MagicResistance}
}

// A field boar is the Spire's level formula × the Meadows' factor, and an elite
// takes the Spire's multipliers on top of that. Speeds, radii and timings are
// the sheet's, unscaled. R29, D16.
func TestFieldMonster_StatsAreTheSpiresTimesTheFactor(t *testing.T) {
	place := GentleMeadows()
	boar := components.MonsterArchetypeBoar

	tests := []struct {
		name   string
		level  int
		elite  bool
		factor float64
	}{
		{"level 1", 1, false, place.StatFactor},
		{"level 4", 4, false, place.StatFactor},
		{"elite level 1", 1, true, place.StatFactor},
		{"elite level 4", 4, true, place.StatFactor},
		{"a factor small enough to floor HP and damage at 1", 1, false, 0.01},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
				Archetype: boar, Level: tt.level, Elite: tt.elite, StatFactor: tt.factor, X: 600, Y: 420,
			})

			assert.Equal(t, fieldFactored(boar, tt.level, tt.factor, tt.elite), statsOf(t, m))

			sheet := monsterSheets[boar]
			monster := monsterOf(m)
			assert.Equal(t, sheet.AttackInterval, monster.AttackInterval)
			assert.Equal(t, sheet.WindUp, monster.WindUp)
			assert.Equal(t, sheet.AttackRange, monster.AttackRange)
			assert.Equal(t, sheet.AggroRadius, monster.AggroRadius)
			assert.Equal(t, sheet.LeashRadius, monster.LeashRadius)
			vc, _ := m.GetComponent(ecs.ComponentTypeVelocity)
			assert.Equal(t, sheet.MoveSpeed, vc.(*components.VelocityComponent).Speed)
		})
	}
}

// A Spire monster, which names no factor, keeps the Spire's stats unchanged.
func TestCreateMonsterEntity_NoFactorIsTheSpiresOwn(t *testing.T) {
	m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
		Archetype: components.MonsterArchetypeGhoul, Level: 3, Elite: true,
	})

	assert.Equal(t, monsterSheets[components.MonsterArchetypeGhoul].statsAt(3).elite(), statsOf(t, m))
}

// The boar's starting sheet and kill-XP base, as FS-X2F2H R37 sets them.
func TestBoarSheet_StartingValues(t *testing.T) {
	sheet, ok := monsterSheets[components.MonsterArchetypeBoar]
	require.True(t, ok)

	assert.Equal(t, monsterSheet{
		Name: "Boar", HP: 36, Damage: 5,
		AttackInterval: 1.2, WindUp: 0.45, AttackRange: 45, MoveSpeed: 140 * constants.PaceScale,
		Defense: 2, MagicResistance: 0,
		AggroRadius: 200, LeashRadius: 450,
	}, sheet)
	assert.Equal(t, 8, killExperienceBase[components.MonsterArchetypeBoar])
}

// The wolf's starting sheet, kill-XP base and drop row, as FS-X2F2H W4 sets
// them: fodder, dropping as the ghoul. §Change: A sprawling Meadows R75.
func TestWolfSheet_StartingValues(t *testing.T) {
	sheet, ok := monsterSheets[components.MonsterArchetypeWolf]
	require.True(t, ok)

	assert.Equal(t, components.MonsterArchetype("wolf"), components.MonsterArchetypeWolf, "the id the client and the wire use")
	assert.Equal(t, monsterSheet{
		Name: "Wolf", HP: 30, Damage: 6,
		AttackInterval: 1.0, WindUp: 0.35, AttackRange: 45, MoveSpeed: 165 * constants.PaceScale,
		Defense: 1, MagicResistance: 0,
		AggroRadius: 240, LeashRadius: 500,
	}, sheet)
	assert.Equal(t, 10, killExperienceBase[components.MonsterArchetypeWolf])
	assert.Equal(t, components.MonsterArchetypeGhoul, FieldDropsAs[components.MonsterArchetypeWolf])
}

// drawQueue hands back the draws a test scripts, in order, each kind on its
// own queue; past the end it hands back 0.
type drawQueue struct {
	floats []float64
	ints   []int
}

func (r *drawQueue) Float64() float64 {
	if len(r.floats) == 0 {
		return 0
	}
	v := r.floats[0]
	r.floats = r.floats[1:]
	return v
}

func (r *drawQueue) IntN(n int) int {
	if len(r.ints) == 0 {
		return 0
	}
	v := r.ints[0]
	r.ints = r.ints[1:]
	return v % n
}

// A Meadows roll is a boar, its level uniform in the place's band whoever is in
// the field, carrying the place's factor. R28, D15.
func TestRollFieldMonster_LevelUniformInTheBand(t *testing.T) {
	place := GentleMeadows()
	rng := seededSpawns(31)
	seen := map[int]int{}

	const rolls = 4000
	for range rolls {
		m := rollFieldMonster(rng, place)
		assert.Equal(t, components.MonsterArchetypeBoar, m.Archetype)
		assert.Equal(t, place.StatFactor, m.StatFactor)
		assert.False(t, m.Boss)
		require.GreaterOrEqual(t, m.Level, place.MinLevel)
		require.LessOrEqual(t, m.Level, place.MaxLevel)
		seen[m.Level]++
	}

	band := place.MaxLevel - place.MinLevel + 1
	assert.Len(t, seen, band, "every level in the band rolls")
	for level, n := range seen {
		assert.InDelta(t, 1/float64(band), float64(n)/rolls, 0.03, "level %d", level)
	}
}

// A field elite rolls at the Spire's floor-1 chance, read from the live
// function: just under eliteChance(1) is an elite, at it is not, so retuning the
// Spire's chance moves the field's with no field edit. R28, D24.
func TestRollFieldMonster_EliteAtTheSpiresFloorOneChance(t *testing.T) {
	place := GentleMeadows()
	chance := eliteChance(1)

	// draws: the creature, then the elite roll; the level and the prefix are ints
	elite := rollFieldMonster(&drawQueue{floats: []float64{0, chance - 1e-9}, ints: []int{0, 1}}, place)
	assert.True(t, elite.Elite)
	assert.Equal(t, FieldElitePrefixes[1]+" Boar", elite.Name, "a field prefix, not a barrow one")

	plain := rollFieldMonster(&drawQueue{floats: []float64{0, chance}}, place)
	assert.False(t, plain.Elite)
	assert.Empty(t, plain.Name, "a plain monster goes by its archetype")

	rng := seededSpawns(77)
	elites := 0
	const rolls = 20000
	for range rolls {
		if rollFieldMonster(rng, place).Elite {
			elites++
		}
	}
	assert.InDelta(t, chance, float64(elites)/rolls, 0.005)
}

// The creature table is weighted, and a place may name its own elite prefixes:
// the path the Forest's zombies and rare ghost come through (FS-3QHQZ).
func TestRollFieldMonster_WeightedTableAndThePlacesPrefixes(t *testing.T) {
	place := GentleMeadows()
	place.Creatures = []FieldCreature{
		{Archetype: components.MonsterArchetypeGhoul, Weight: 11},
		{Archetype: components.MonsterArchetypeTroll, Weight: 1},
	}
	place.ElitePrefixes = ElitePrefixes

	rng := seededSpawns(12)
	trolls := 0
	const rolls = 24000
	for range rolls {
		m := rollFieldMonster(rng, place)
		if m.Archetype == components.MonsterArchetypeTroll {
			trolls++
		}
		if m.Elite {
			assert.Contains(t, barrowNames(m.Archetype), m.Name)
		}
	}
	assert.InDelta(t, 1.0/12, float64(trolls)/rolls, 0.01)
}

// barrowNames is every elite name the barrow prefixes give an archetype.
func barrowNames(archetype components.MonsterArchetype) []string {
	var names []string
	for _, prefix := range ElitePrefixes {
		names = append(names, prefix+" "+monsterSheets[archetype].Name)
	}
	return names
}

// The Meadows' tuning is the field constants beside the Spire's. R36, R53.
func TestGentleMeadows_CarriesTheFieldTuning(t *testing.T) {
	place := GentleMeadows()

	assert.Equal(t, []FieldCreature{{Archetype: components.MonsterArchetypeBoar, Weight: 1}}, place.Creatures)
	assert.Equal(t, MeadowsMinLevel, place.MinLevel)
	assert.Equal(t, MeadowsMaxLevel, place.MaxLevel)
	assert.Equal(t, FieldStatFactor, place.StatFactor)
	assert.Equal(t, MeadowsDropFactor, place.DropFactor)
	assert.Equal(t, FieldRespawnDelay, place.RespawnDelay)
	assert.Equal(t, FieldElitePrefixes, place.ElitePrefixes)
}

// livingMonstersNear is every living monster within r of the point.
func livingMonstersNear(s *Session, at FieldPoint, r float64) []*ecs.Entity {
	var near []*ecs.Entity
	for _, m := range monstersIn(s) {
		if monsterOf(m).Action == components.MonsterActionDead {
			continue
		}
		tc, _ := m.GetComponent(ecs.ComponentTypeTransform)
		transform := tc.(*components.TransformComponent)
		if math.Hypot(transform.X-at.X, transform.Y-at.Y) <= r {
			near = append(near, m)
		}
	}
	return near
}

// slay takes a monster to 0 and ticks once, so it lies dead from that tick as
// any kill does, and the spawn point sees it fall.
func slay(t *testing.T, s *Session, monster *ecs.Entity) {
	t.Helper()
	setHealth(t, monster, 0)
	tick(s)
	require.Equal(t, components.MonsterActionDead, monsterOf(monster).Action)
}

// spawnedAt is the living monster a spawn point holds.
func spawnedAt(t *testing.T, s *Session, i int) *ecs.Entity {
	t.Helper()
	require.NotNil(t, s.fieldPopulation)
	id := s.fieldPopulation.spawns[i].monster
	require.NotEqual(t, uuid.Nil, id, "spawn point %d holds nothing", i)
	m, ok := s.EntityManager.GetEntity(id)
	require.True(t, ok)
	return m
}

// moveBody puts a member's body at a point.
func moveBody(t *testing.T, s *Session, memberID uuid.UUID, x, y float64) {
	t.Helper()
	tc, _ := delverEntity(t, s, memberID).GetComponent(ecs.ComponentTypeTransform)
	transform := tc.(*components.TransformComponent)
	transform.X, transform.Y = x, y
}

// atFullStrength is how many monsters a layout of spawn points and camps
// stands with every one filled: one a spawn point, one a camp spot.
func atFullStrength(layout FieldLayout) int {
	n := len(layout.SpawnPoints)
	for _, camp := range layout.Camps {
		n += len(camp.Spots)
	}
	return n
}

// A booted Meadows has one boar standing on every spawn point, its level in the
// band, at the field's stats, and nothing else but its dens' packs. R26, AC "a
// booted Meadows"; §Change: A sprawling Meadows R76.
func TestFieldChannel_EverySpawnPointHoldsOneBoarAtBoot(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	layout, _ := place.Layout.Layout()

	require.Len(t, monstersIn(field), atFullStrength(layout))
	for i, at := range layout.SpawnPoints {
		m := spawnedAt(t, field, i)
		monster := monsterOf(m)
		assert.Equal(t, components.MonsterArchetypeBoar, monster.Archetype)
		assert.Equal(t, at.X, monster.HomeX)
		assert.Equal(t, at.Y, monster.HomeY)
		assert.GreaterOrEqual(t, monster.Level, place.MinLevel)
		assert.LessOrEqual(t, monster.Level, place.MaxLevel)
		assert.Equal(t, fieldFactored(monster.Archetype, monster.Level, place.StatFactor, monster.Elite), statsOf(t, m))
		assert.Len(t, livingMonstersNear(field, at, 1), 1, "one monster on point %d", i)
	}
}

// A field's broadcast carries its beasts, each with its level, name and health,
// for the field scene to draw: those near the visitor, since a field is cut by
// nearness (FS-JMQ16 §G; the cut itself is pinned in the serializer). R1, R56.
func TestFieldBroadcast_CarriesItsMonsters(t *testing.T) {
	field := builtField(t)
	memberID := visitor(t, field, fieldWren)

	stateSerializer := serializer.NewStateSerializer(field.EntityManager, nil)
	backendState, err := stateSerializer.SerializeBackendState(context.Background(), field.ID, field.worldType, field.EntityManager.GetAllEntities())
	require.NoError(t, err)
	state := stateSerializer.FormatStateToClientState(backendState, memberID)

	require.NotEmpty(t, state.Monsters)
	assert.LessOrEqual(t, len(state.Monsters), atFullStrength(field.fieldLayout))
	for _, m := range state.Monsters {
		assert.Contains(t, []string{"boar", "wolf"}, m.Archetype)
		assert.Equal(t, "idle", m.Action)
		assert.Positive(t, m.MaxHealth)
	}
	assert.Nil(t, state.Stairs, "a field says nothing of stairs")
}

// A point stays empty while its monster lies dead and after, and rolls a new one
// at its spot the place's delay after the death. R26, R27, D14.
func TestFieldRespawn_RefillsTheDelayAfterTheDeath(t *testing.T) {
	field := builtField(t)
	at := field.fieldLayout.SpawnPoints[0]
	first := spawnedAt(t, field, 0)

	slay(t, field, first)
	assert.Equal(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "the point holds nothing living")

	field.fieldPopulation.update(FieldRespawnDelay-1, field.EntityManager.GetAllEntities())
	assert.Empty(t, livingMonstersNear(field, at, 1), "not yet due")

	field.fieldPopulation.update(1, field.EntityManager.GetAllEntities())
	next := spawnedAt(t, field, 0)
	assert.NotEqual(t, first.ID, next.ID, "a new monster, freshly rolled")
	assert.Len(t, livingMonstersNear(field, at, 1), 1)
	statsOf(t, next) // at full health

	// the rest of the field is untouched
	assert.Len(t, monstersIn(field), atFullStrength(field.fieldLayout)+1, "the first one's corpse still lies")
}

// The respawn rides the world's tick: the corpse clears as in a run, and the
// point refills on the tick its delay runs out.
func TestFieldRespawn_OnTheWorldsTick(t *testing.T) {
	field := builtField(t)
	first := spawnedAt(t, field, 0)

	slay(t, field, first)
	tickFor(field, MonsterCorpseLifetime+0.1)
	_, corpse := field.EntityManager.GetEntity(first.ID)
	assert.False(t, corpse, "the corpse clears as in a run")
	assert.Equal(t, uuid.Nil, field.fieldPopulation.spawns[0].monster)

	tickFor(field, FieldRespawnDelay-MonsterCorpseLifetime)
	assert.NotEqual(t, uuid.Nil, field.fieldPopulation.spawns[0].monster, "refilled once the delay ran out")
	assert.Len(t, monstersIn(field), atFullStrength(field.fieldLayout))
}

// A due respawn waits while a player in play stands within the Spire's
// exclusion radius of the point, retrying each second; a fallen player does not
// hold it. R27, D26.
func TestFieldRespawn_WaitsWhileAPlayerStandsNear(t *testing.T) {
	field := builtField(t)
	at := field.fieldLayout.SpawnPoints[0]
	memberID := uuid.New()
	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)

	slay(t, field, spawnedAt(t, field, 0))
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }

	moveBody(t, field, memberID, at.X+MonsterDelverExclusion-1, at.Y)
	pop.update(FieldRespawnDelay, entities())
	assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "waits while a player stands near")
	pop.update(5, entities())
	assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "still waiting")

	moveBody(t, field, memberID, at.X+MonsterDelverExclusion+1, at.Y)
	pop.update(FieldRespawnRetry/2, entities())
	assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "retries each second, not each tick")
	pop.update(FieldRespawnRetry/2, entities())
	assert.NotEqual(t, uuid.Nil, pop.spawns[0].monster, "refilled once the player moved off")

	t.Run("a fallen player does not hold it", func(t *testing.T) {
		slay(t, field, spawnedAt(t, field, 0))
		moveBody(t, field, memberID, at.X, at.Y)
		setHealth(t, delverEntity(t, field, memberID), 0)

		pop.update(FieldRespawnDelay, entities())
		assert.NotEqual(t, uuid.Nil, pop.spawns[0].monster)
	})
}

// FS-THHST §A, §B R7–R9. I-THHST-1.

// testCamp is a camp of 3 round (1000, 600), rolling from creatures (none: the
// place's table), on the default delay.
func testCamp(creatures []FieldCreature) FieldCamp {
	return FieldCamp{
		Centre: FieldPoint{X: 1000, Y: 600},
		Spots: []FieldCampSpot{
			{At: FieldPoint{X: 960, Y: 580}},
			{At: FieldPoint{X: 1040, Y: 580}},
			{At: FieldPoint{X: 1000, Y: 650}},
		},
		Creatures: creatures,
	}
}

// campField is a Meadows channel whose layout is the camps alone.
func campField(t *testing.T, camps ...FieldCamp) *Session {
	t.Helper()
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{Camps: camps})
	return field
}

// campMembers is the living monsters camp i holds, in spot order.
func campMembers(t *testing.T, s *Session, i int) []*ecs.Entity {
	t.Helper()
	require.NotNil(t, s.fieldPopulation)
	var members []*ecs.Entity
	for _, id := range s.fieldPopulation.camps[i].members {
		if id == uuid.Nil {
			continue
		}
		m, ok := s.EntityManager.GetEntity(id)
		require.True(t, ok)
		members = append(members, m)
	}
	return members
}

// livingCampMembers is every living monster tagged with camp i, wherever it
// stands: the camp's own, never a passer-by near its centre.
func livingCampMembers(t *testing.T, s *Session, i int) []*ecs.Entity {
	t.Helper()
	require.NotNil(t, s.fieldPopulation)
	tag := s.fieldPopulation.camps[i].tag
	var members []*ecs.Entity
	for _, m := range monstersIn(s) {
		monster := monsterOf(m)
		if monster.Camp == tag && monster.Action != components.MonsterActionDead {
			members = append(members, m)
		}
	}
	return members
}

// A camp of 3 fills at boot, one monster on each spot, all tagged with one
// camp, rolled from the camp's own table when it names one and from the
// place's otherwise, in the place's band. R1–R3, R7; AC "a camp of 3 fills".
func TestFieldCamp_FillsEverySpotAtBoot(t *testing.T) {
	tests := []struct {
		name      string
		creatures []FieldCreature
		want      components.MonsterArchetype
	}{
		{"its own table", []FieldCreature{{Archetype: components.MonsterArchetypeGhoul}}, components.MonsterArchetypeGhoul},
		{"the place's table", nil, components.MonsterArchetypeBoar},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			camp := testCamp(tt.creatures)
			field := campField(t, camp)
			place := GentleMeadows()

			members := campMembers(t, field, 0)
			require.Len(t, members, 3)
			require.Len(t, monstersIn(field), 3, "nothing but the camp")
			tag := monsterOf(members[0]).Camp
			assert.NotEqual(t, uuid.Nil, tag)
			for i, m := range members {
				monster := monsterOf(m)
				assert.Equal(t, tt.want, monster.Archetype)
				assert.Equal(t, camp.Spots[i].At, FieldPoint{X: monster.HomeX, Y: monster.HomeY})
				assert.Equal(t, tag, monster.Camp, "one camp")
				assert.GreaterOrEqual(t, monster.Level, place.MinLevel)
				assert.LessOrEqual(t, monster.Level, place.MaxLevel)
				assert.True(t, m.HasComponent(ecs.ComponentTypeVelocity), "it moves and fights")
			}
		})
	}
}

// A camp that names its own band rolls every member in it, at boot and at
// every group respawn, never in the place's: a Meadows den's wolves at 2–4
// over the boars' 1–2. FS-X2F2H §Change: A sprawling Meadows R76, W2.
func TestFieldCamp_RollsInItsOwnBand(t *testing.T) {
	camp := testCamp(nil)
	camp.MinLevel, camp.MaxLevel = 2, 4
	field := campField(t, camp)
	pop := field.fieldPopulation

	seen := map[int]bool{}
	for range 20 {
		members := campMembers(t, field, 0)
		require.Len(t, members, 3)
		for _, m := range members {
			level := monsterOf(m).Level
			require.GreaterOrEqual(t, level, 2, "never below the camp's band")
			require.LessOrEqual(t, level, 4, "never above it")
			seen[level] = true
		}
		for _, m := range members {
			slay(t, field, m)
		}
		pop.update(FieldCampRespawnDelay, field.EntityManager.GetAllEntities())
	}
	assert.Len(t, seen, 3, "every level in the camp's band rolls")
}

// Two camps are two units: each tags its members with its own camp.
func TestFieldCamp_EachCampItsOwnTag(t *testing.T) {
	other := testCamp(nil)
	other.Centre = FieldPoint{X: 2000, Y: 600}
	for i := range other.Spots {
		other.Spots[i].At.X += 1000
	}
	field := campField(t, testCamp(nil), other)

	assert.NotEqual(t, monsterOf(campMembers(t, field, 0)[0]).Camp, monsterOf(campMembers(t, field, 1)[0]).Camp)
}

// Every camp member is tethered to its camp's centre at the camp's radius:
// 600 px by default, or the camp's own. FS-THHST §B R10, §C R11. I-THHST-2.
func TestFieldCamp_MembersAreTetheredToItsCentre(t *testing.T) {
	tests := []struct {
		name   string
		radius float64
		want   float64
	}{
		{"the default radius", 0, FieldCampTetherRadius},
		{"its own radius", 450, 450},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			camp := testCamp(nil)
			camp.TetherRadius = tt.radius
			field := campField(t, camp)

			for _, m := range campMembers(t, field, 0) {
				assert.Equal(t, components.Tether{X: 1000, Y: 600, Radius: tt.want}, monsterOf(m).Tether)
			}
		})
	}
}

// Killing 2 of 3 respawns nothing; killing the third stands 3 fresh monsters
// on the spots exactly the camp's delay later: 180 s by default, or its own.
// R5, R9; AC "killing 2 of 3".
func TestFieldCamp_RespawnsAsOneTheDelayAfterTheLastDies(t *testing.T) {
	tests := []struct {
		name  string
		own   float64
		delay float64
	}{
		{"the default delay", 0, FieldCampRespawnDelay},
		{"its own delay", 10, 10},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			camp := testCamp(nil)
			camp.RespawnDelay = tt.own
			field := campField(t, camp)
			pop := field.fieldPopulation
			entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
			first := campMembers(t, field, 0)

			slay(t, field, first[0])
			slay(t, field, first[1])
			pop.update(FieldCampRespawnDelay*2, entities())
			assert.Len(t, campMembers(t, field, 0), 1, "a half-cleared camp stays half-cleared")

			slay(t, field, first[2])
			pop.update(tt.delay-1, entities())
			assert.Empty(t, campMembers(t, field, 0), "not yet due")

			pop.update(1, entities())
			next := campMembers(t, field, 0)
			require.Len(t, next, 3, "all three at once")
			for i, m := range next {
				assert.NotEqual(t, first[i].ID, m.ID, "freshly rolled")
				monster := monsterOf(m)
				assert.Equal(t, camp.Spots[i].At, FieldPoint{X: monster.HomeX, Y: monster.HomeY})
				assert.Equal(t, monsterOf(first[0]).Camp, monster.Camp, "still the one camp")
				statsOf(t, m) // at full health
			}
		})
	}
}

// A due camp waits while a player in play stands within the exclusion radius
// of its centre, retrying each FieldRespawnRetry. R4; AC "not while a player".
func TestFieldCamp_WaitsWhileAPlayerStandsNearItsCentre(t *testing.T) {
	camp := testCamp(nil)
	field := campField(t, camp)
	memberID := visitor(t, field, fieldWren)
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }

	moveBody(t, field, memberID, camp.Centre.X+MonsterDelverExclusion+400, camp.Centre.Y)
	for _, m := range campMembers(t, field, 0) {
		slay(t, field, m)
	}

	moveBody(t, field, memberID, camp.Centre.X+MonsterDelverExclusion-1, camp.Centre.Y)
	pop.update(FieldCampRespawnDelay, entities())
	assert.Empty(t, campMembers(t, field, 0), "waits while a player stands near")

	moveBody(t, field, memberID, camp.Centre.X+MonsterDelverExclusion+1, camp.Centre.Y)
	pop.update(FieldRespawnRetry/2, entities())
	assert.Empty(t, campMembers(t, field, 0), "retries each second, not each tick")
	pop.update(FieldRespawnRetry/2, entities())
	assert.Len(t, campMembers(t, field, 0), 3, "stood once the player moved off")
}

// A camp spot naming its creature stands that creature, and a spot naming its
// elite rule comes elite by it, at boot and at every group respawn, whatever
// the spawn source draws: an always-elite brute, a never-elite archer. A spot
// naming neither rolls from the place's table under the place's rule. Each
// bandit wears a look from its list. FS-W7RM2 §D R15, R16.
func TestFieldCamp_ASpotNamingItsCreatureAndEliteRuleHoldsThemAtEveryRespawn(t *testing.T) {
	always, never := FieldEliteAlways, FieldEliteNever
	camp := testCamp(nil)
	camp.Spots[0].Archetype, camp.Spots[0].Elite = components.MonsterArchetypeBanditBrute, &always
	camp.Spots[1].Archetype, camp.Spots[1].Elite = components.MonsterArchetypeBanditArcher, &never
	field := campField(t, camp)
	pop := field.fieldPopulation
	place := GentleMeadows()

	check := func(t *testing.T, rolledElite *bool) {
		t.Helper()
		members := campMembers(t, field, 0)
		require.Len(t, members, 3)
		brute, archer, rolled := monsterOf(members[0]), monsterOf(members[1]), monsterOf(members[2])

		assert.Equal(t, components.MonsterArchetypeBanditBrute, brute.Archetype)
		assert.True(t, brute.Elite, "the brute's spot is always elite")
		assert.Equal(t, "bandit_brute_a", brute.Look)
		assert.Equal(t, components.MonsterArchetypeBanditArcher, archer.Archetype)
		assert.False(t, archer.Elite, "the archer's spot is never elite")
		assert.Contains(t, BanditLooks[components.MonsterArchetypeBanditArcher], archer.Look)
		assert.Equal(t, components.MonsterArchetypeBoar, rolled.Archetype, "a spot naming nothing rolls the place's table")
		if rolledElite != nil {
			assert.Equal(t, *rolledElite, rolled.Elite, "under the place's rule")
		}
		for _, m := range []*components.MonsterComponent{brute, archer, rolled} {
			assert.GreaterOrEqual(t, m.Level, place.MinLevel, "in the place's band")
			assert.LessOrEqual(t, m.Level, place.MaxLevel)
		}
	}
	check(t, nil)

	for _, tt := range []struct {
		name  string
		draw  float64
		elite bool
	}{
		{"every elite chance hits", 0, true},
		{"no elite chance hits", 0.999, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			pop.rng = fixedRand{tt.draw}
			for _, m := range campMembers(t, field, 0) {
				slay(t, field, m)
			}
			pop.update(FieldCampRespawnDelay, field.EntityManager.GetAllEntities())
			check(t, &tt.elite)
		})
	}
}

// A camp whose creature has no sheet stands nothing, and tries again after
// its delay, never a sheetless monster. Edge State "a creature with no sheet".
func TestFieldCamp_NoSheetLeavesItEmptyAndRetries(t *testing.T) {
	field := campField(t, testCamp([]FieldCreature{{Archetype: "no_such_creature"}}))
	pop := field.fieldPopulation

	assert.Empty(t, monstersIn(field))
	assert.Equal(t, FieldCampRespawnDelay, pop.camps[0].respawnIn, "retries after its delay")

	pop.update(FieldCampRespawnDelay, field.EntityManager.GetAllEntities())
	assert.Empty(t, monstersIn(field), "tried again, and still nothing sheetless")
	assert.Equal(t, FieldCampRespawnDelay, pop.camps[0].respawnIn, "and waits its delay again")
}

// On the Meadows' own place, every den stands its pack as wolves in the dens'
// band at the field's stats, an elite's multipliers on top and its name a
// field prefix; striking one wolf sets its whole pack on the striker that
// tick; and once the last of them dies the pack stands again, all at once,
// 180 s later. FS-X2F2H §Change: A sprawling Meadows R75–R77; FS-THHST §B.
func TestGentleMeadows_ADensPackPullsAndRespawnsAsOne(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }

	for i, den := range field.fieldLayout.Camps {
		for _, m := range campMembers(t, field, i) {
			wolf := monsterOf(m)
			assert.Equal(t, components.MonsterArchetypeWolf, wolf.Archetype)
			assert.GreaterOrEqual(t, wolf.Level, MeadowsWolfMinLevel, "den %d", i)
			assert.LessOrEqual(t, wolf.Level, MeadowsWolfMaxLevel, "den %d", i)
			assert.Equal(t, fieldFactored(wolf.Archetype, wolf.Level, place.StatFactor, wolf.Elite), statsOf(t, m))
		}
		// an elite wolf, as the den's roll makes one: a field prefix, not a barrow one
		denPlace := place
		denPlace.Creatures = den.Creatures
		elite := rollFieldSpawn(&drawQueue{floats: []float64{0, eliteChance(1) - 1e-9}, ints: []int{0, 1}}, denPlace, place.StandardElites)
		assert.Equal(t, FieldElitePrefixes[1]+" Wolf", elite.Name)
	}

	den := field.fieldLayout.Camps[0]
	memberID := visitor(t, field, fieldWren)
	body := delverEntity(t, field, memberID)
	moveBody(t, field, memberID, den.Centre.X, den.Centre.Y+400) // beyond every wolf's sight
	pack := campMembers(t, field, 0)
	require.Len(t, pack, 3)

	monsterOf(pack[0]).LastAttacker = body.ID // struck
	tick(field)
	for _, wolf := range pack {
		assert.Equal(t, body.ID, monsterOf(wolf).Target, "the whole pack on the striker")
	}

	home := homeGate(place).Arrival
	moveBody(t, field, memberID, home.X, home.Y) // out of the way of the respawn
	for _, wolf := range pack {
		slay(t, field, wolf)
	}
	pop.update(FieldCampRespawnDelay-1, entities())
	assert.Empty(t, campMembers(t, field, 0), "not yet due")
	pop.update(1, entities())
	next := campMembers(t, field, 0)
	require.Len(t, next, 3, "the pack stands again, all together")
	for i, wolf := range next {
		assert.NotEqual(t, pack[i].ID, wolf.ID, "freshly rolled")
		assert.Equal(t, components.MonsterArchetypeWolf, monsterOf(wolf).Archetype)
	}
}

// FS-THHST §A R3–R4, §D R16. I-THHST-3.

// testPatrol is a 3-point patrol round (1000, 600), rolling from creatures
// (none: the place's table), at the default pause.
func testPatrol(creatures []FieldCreature) FieldPatrol {
	return FieldPatrol{
		Route:     []FieldPoint{{X: 1000, Y: 600}, {X: 1200, Y: 600}, {X: 1200, Y: 800}},
		Creatures: creatures,
	}
}

// patrolField is a Meadows channel whose layout is the patrols alone.
func patrolField(t *testing.T, patrols ...FieldPatrol) *Session {
	t.Helper()
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{Patrols: patrols})
	return field
}

// A patrol stands on its route's first point at boot, walking its route at
// the default pause, rolled from its own table when it names one and from
// the place's otherwise, never tethered and in no camp. Once it dies it
// stands again on its first point the place's delay later, waiting while a
// player in play is within the exclusion radius of that point. R3, R4, R16;
// AC "a patrol spawns at its first point", "it respawns at its first point".
func TestFieldPatrol_StandsOnItsFirstPointAndRespawnsThere(t *testing.T) {
	tests := []struct {
		name      string
		creatures []FieldCreature
		want      components.MonsterArchetype
	}{
		{"its own table", []FieldCreature{{Archetype: components.MonsterArchetypeTroll}}, components.MonsterArchetypeTroll},
		{"the place's table", nil, components.MonsterArchetypeBoar},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			patrol := testPatrol(tt.creatures)
			field := patrolField(t, patrol)
			first := patrol.Route[0]
			wantRoute := components.Patrol{
				Points: []components.PatrolPoint{{X: 1000, Y: 600}, {X: 1200, Y: 600}, {X: 1200, Y: 800}},
				Pause:  FieldPatrolPause,
			}

			m := spawnedAt(t, field, 0)
			monster := monsterOf(m)
			assert.Equal(t, tt.want, monster.Archetype)
			assert.Len(t, livingMonstersNear(field, first, 1), 1, "on its first point")
			assert.Equal(t, wantRoute, monster.Patrol)
			assert.Equal(t, components.Tether{}, monster.Tether, "never tethered")
			assert.Equal(t, uuid.Nil, monster.Camp, "in no camp")

			memberID := visitor(t, field, fieldWren)
			pop := field.fieldPopulation
			entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
			moveBody(t, field, memberID, first.X+MonsterDelverExclusion+400, first.Y)
			slay(t, field, m)

			moveBody(t, field, memberID, first.X+MonsterDelverExclusion-1, first.Y)
			pop.update(FieldRespawnDelay, entities())
			assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "waits while a player stands near its first point")

			moveBody(t, field, memberID, first.X+MonsterDelverExclusion+1, first.Y)
			pop.update(FieldRespawnRetry, entities())
			next := spawnedAt(t, field, 0)
			assert.NotEqual(t, m.ID, next.ID, "freshly rolled")
			assert.Len(t, livingMonstersNear(field, first, 1), 1, "on its first point again")
			assert.Equal(t, wantRoute, monsterOf(next).Patrol)
		})
	}
}

// FS-THHST §A R4, §F R24–R27. I-THHST-6.

// testBoss is a level-10 troll boss point at (1500, 700), at the default
// chamber and delay.
func testBoss() FieldBoss {
	return FieldBoss{
		At:       FieldPoint{X: 1500, Y: 700},
		Creature: components.MonsterArchetypeTroll,
		Name:     "Gorrath the Tested",
		Level:    10,
	}
}

// bossField is a Meadows channel (stat factor 0.75) whose layout is the boss
// points alone.
func bossField(t *testing.T, bosses ...FieldBoss) *Session {
	t.Helper()
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{Bosses: bosses})
	return field
}

// A boss point holds one monster named as the point names it, at its level, a
// boss and never an elite, homed on the point and tethered to its chamber
// alone (600 px round the point by default, or its own). Its stats are its
// sheet's champion promotion at its level, then the place's factor. R24, R25,
// R27; AC "a boss point fills".
func TestFieldBoss_StandsNamedAtItsLevelAsAChampionTimesTheFactor(t *testing.T) {
	tests := []struct {
		name    string
		chamber FieldChamber
		want    components.Tether
	}{
		{"the default chamber", FieldChamber{}, components.Tether{X: 1500, Y: 700, Radius: FieldBossChamberRadius}},
		{"its own chamber", FieldChamber{Centre: &FieldPoint{X: 1400, Y: 650}, Radius: 400}, components.Tether{X: 1400, Y: 650, Radius: 400}},
		{"a chamber centred on the map's origin", FieldChamber{Centre: &FieldPoint{}, Radius: 2000}, components.Tether{X: 0, Y: 0, Radius: 2000}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			boss := testBoss()
			boss.Chamber = tt.chamber
			field := bossField(t, boss)

			require.Len(t, monstersIn(field), 1, "one monster on the point")
			m := spawnedAt(t, field, 0)
			monster := monsterOf(m)
			assert.Equal(t, components.MonsterArchetypeTroll, monster.Archetype)
			assert.Equal(t, "Gorrath the Tested", monster.Name)
			assert.Equal(t, 10, monster.Level)
			assert.True(t, monster.Boss)
			assert.True(t, monster.Champion, "its kill pays as a champion's, at the boss multiplier")
			assert.False(t, monster.Elite, "never elite")
			assert.Equal(t, boss.At, FieldPoint{X: monster.HomeX, Y: monster.HomeY})
			assert.Equal(t, tt.want, monster.Tether)
			assert.Equal(t, uuid.Nil, monster.Camp, "a tether of one")
			assert.True(t, m.HasComponent(ecs.ComponentTypeVelocity), "it moves and fights")

			champion := monsterSheets[components.MonsterArchetypeTroll].statsAt(10).champion(10)
			factor := func(v int) int { return int(math.Round(float64(v) * FieldStatFactor)) }
			assert.Equal(t, monsterStats{
				HP:              factor(champion.HP),
				Damage:          factor(champion.Damage),
				Defense:         factor(champion.Defense),
				MagicResistance: factor(champion.MagicResistance),
			}, statsOf(t, m))
		})
	}
}

// A boss stands again on its point its delay after it dies, 15 min by default
// or its own, and waits while a player in play stands within the exclusion
// radius of the point, retrying each FieldRespawnRetry. R4, R5, R24; AC "it
// respawns its delay after death".
func TestFieldBoss_RespawnsItsDelayAfterDeathWaitingWhileAPlayerIsNear(t *testing.T) {
	tests := []struct {
		name  string
		own   float64
		delay float64
	}{
		{"the default delay", 0, FieldBossRespawnDelay},
		{"its own delay", 20, 20},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			boss := testBoss()
			boss.RespawnDelay = tt.own
			field := bossField(t, boss)
			memberID := visitor(t, field, fieldWren)
			pop := field.fieldPopulation
			entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
			first := spawnedAt(t, field, 0)

			moveBody(t, field, memberID, boss.At.X+MonsterDelverExclusion+400, boss.At.Y)
			slay(t, field, first)
			pop.update(tt.delay-1, entities())
			assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "not yet due")

			moveBody(t, field, memberID, boss.At.X+MonsterDelverExclusion-1, boss.At.Y)
			pop.update(1, entities())
			assert.Equal(t, uuid.Nil, pop.spawns[0].monster, "waits while a player stands near")

			moveBody(t, field, memberID, boss.At.X+MonsterDelverExclusion+1, boss.At.Y)
			pop.update(FieldRespawnRetry, entities())
			next := spawnedAt(t, field, 0)
			assert.NotEqual(t, first.ID, next.ID, "stood again")
			monster := monsterOf(next)
			assert.Equal(t, "Gorrath the Tested", monster.Name)
			assert.True(t, monster.Boss)
			assert.Equal(t, boss.At, FieldPoint{X: monster.HomeX, Y: monster.HomeY})
			assert.Equal(t, FieldBossChamberRadius, monster.Tether.Radius, "in its chamber again")
		})
	}
}

// A boss point whose creature has no sheet stands nothing and tries again
// after its own delay, loudly, never a sheetless monster. Edge State "a
// creature with no sheet".
func TestFieldBoss_NoSheetLeavesItEmptyAndRetries(t *testing.T) {
	boss := testBoss()
	boss.Creature = "no_such_creature"
	field := bossField(t, boss)

	assert.Empty(t, monstersIn(field))
	assert.Equal(t, FieldBossRespawnDelay, field.fieldPopulation.spawns[0].refillIn)
}

// FS-THHST §A R3–R5, §E R18–R21. I-THHST-4.

// testDormant is a sarcophagus at (1000, 600) holding a troll, at the default
// wake radius.
func testDormant() FieldDormant {
	return FieldDormant{
		Prop:      components.DormantPropSarcophagus,
		At:        FieldPoint{X: 1000, Y: 600},
		Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeTroll}},
	}
}

// dormantField is a Meadows channel whose layout is the dormant slots alone.
func dormantField(t *testing.T, slots ...FieldDormant) *Session {
	t.Helper()
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{Dormant: slots})
	return field
}

// dormantProps is every dormant prop standing in the world, where it stands.
func dormantProps(s *Session) map[FieldPoint]*components.DormantPropComponent {
	props := map[FieldPoint]*components.DormantPropComponent{}
	for _, e := range s.EntityManager.GetAllEntities() {
		dc, ok := e.GetComponent(ecs.ComponentTypeDormantProp)
		if !ok {
			continue
		}
		tc, _ := e.GetComponent(ecs.ComponentTypeTransform)
		at := tc.(*components.TransformComponent)
		props[FieldPoint{X: at.X, Y: at.Y}] = dc.(*components.DormantPropComponent)
	}
	return props
}

// risenAt is the living monster dormant slot i has woken.
func risenAt(t *testing.T, s *Session, i int) *ecs.Entity {
	t.Helper()
	id := s.fieldPopulation.dormant[i].monster
	require.NotEqual(t, uuid.Nil, id, "dormant slot %d has woken nothing", i)
	m, ok := s.EntityManager.GetEntity(id)
	require.True(t, ok)
	return m
}

// An occupied slot is its prop alone: no monster, the prop occupied on its
// point. A player in play coming within the wake radius wakes it on that
// tick, the nearest of two the waker: a monster from the slot's table stands
// on the prop rising, homed there, and the prop is left unoccupied. A fallen
// player lying inside the radius wakes nothing. R18, R19; AC "an occupied
// dormant slot", "a player in play coming within 180 px", "a fallen player";
// Edge State "two players at a sarcophagus at once".
func TestFieldDormant_WakesWhenAPlayerInPlayComesWithinItsRadius(t *testing.T) {
	slot := testDormant()
	field := dormantField(t, slot)
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
	first, second := visitor(t, field, fieldWren), visitor(t, field, fieldKael)

	assert.Empty(t, monstersIn(field), "nothing to see, target or hit")
	props := dormantProps(field)
	require.Len(t, props, 1)
	prop := props[slot.At]
	require.NotNil(t, prop, "the prop stands on the slot's point")
	assert.Equal(t, components.DormantPropSarcophagus, prop.Prop)
	assert.True(t, prop.Occupied)

	moveBody(t, field, first, slot.At.X+FieldDormantWakeRadius+1, slot.At.Y)
	moveBody(t, field, second, slot.At.X+400, slot.At.Y)
	pop.update(1, entities())
	assert.Empty(t, monstersIn(field), "outside the wake radius")

	moveBody(t, field, second, slot.At.X, slot.At.Y+10)
	setHealth(t, delverEntity(t, field, second), 0)
	pop.update(1, entities())
	assert.Empty(t, monstersIn(field), "a fallen player wakes nothing")
	assert.True(t, prop.Occupied)

	setHealth(t, delverEntity(t, field, second), 100)
	moveBody(t, field, first, slot.At.X+FieldDormantWakeRadius-30, slot.At.Y)
	moveBody(t, field, second, slot.At.X+FieldDormantWakeRadius-10, slot.At.Y)
	pop.update(1.0/60, entities())

	require.Len(t, monstersIn(field), 1, "one wake")
	monster := monsterOf(risenAt(t, field, 0))
	assert.Equal(t, components.MonsterArchetypeTroll, monster.Archetype)
	assert.Equal(t, slot.At, FieldPoint{X: monster.HomeX, Y: monster.HomeY}, "on the prop, homed there")
	assert.Len(t, livingMonstersNear(field, slot.At, 1), 1)
	assert.Equal(t, components.MonsterActionRise, monster.Action)
	assert.Equal(t, FieldRiseDuration, monster.RiseRemaining)
	assert.Equal(t, delverEntity(t, field, first).ID, monster.Waker, "the nearest is the waker")
	assert.False(t, prop.Occupied)
}

// The wake seam rises every occupied slot it is named on the waker, with the
// same rise, and skips a slot whose monster is already up. R20; AC "waking by
// the seam"; Edge State "wake seam on a slot whose monster is up".
func TestFieldDormant_WakeSeamRisesEveryOccupiedSlotNamed(t *testing.T) {
	near, named, other := testDormant(), testDormant(), testDormant()
	near.Name, named.Name, other.Name = "near", "named", "other"
	named.At = FieldPoint{X: 1600, Y: 600}
	other.At = FieldPoint{X: 2200, Y: 600}
	field := dormantField(t, near, named, other)
	pop := field.fieldPopulation
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, near.At.X, near.At.Y+100)
	pop.update(1.0/60, field.EntityManager.GetAllEntities())
	up := risenAt(t, field, 0).ID

	waker := uuid.New()
	require.NoError(t, pop.wakeDormant([]string{"near", "named"}, waker))

	assert.Equal(t, up, risenAt(t, field, 0).ID, "the slot already up is skipped")
	risen := monsterOf(risenAt(t, field, 1))
	assert.Equal(t, components.MonsterActionRise, risen.Action)
	assert.Equal(t, FieldRiseDuration, risen.RiseRemaining)
	assert.Equal(t, waker, risen.Waker)
	assert.Equal(t, named.At, FieldPoint{X: risen.HomeX, Y: risen.HomeY})
	assert.False(t, dormantProps(field)[named.At].Occupied)

	assert.Equal(t, uuid.Nil, pop.dormant[2].monster, "a slot not named stays asleep")
	assert.True(t, dormantProps(field)[other.At].Occupied)
	assert.Len(t, monstersIn(field), 2)
}

// A name the layout has no slot by is an error, never skipped in silence: the
// slots it does name still rise.
func TestFieldDormant_WakeSeamRefusesAnUnknownName(t *testing.T) {
	slot := testDormant()
	slot.Name = "king_left"
	field := dormantField(t, slot)

	err := field.fieldPopulation.wakeDormant([]string{"king_left", "king_right"}, uuid.New())

	require.ErrorIs(t, err, ErrUnknownDormantSlot)
	assert.Contains(t, err.Error(), "king_right")
	assert.Equal(t, components.MonsterActionRise, monsterOf(risenAt(t, field, 0)).Action, "the known name still rises")
}

// A risen monster keeps its slot open for as long as it lives, however far
// it wanders off and back. Once it dies the slot waits the place's delay,
// and then while a player in play stands within the exclusion radius of the
// prop, before it is occupied again with no monster; the next approach wakes
// it again. R4, R5, R21; AC "a risen monster that leashes home stays awake";
// Edge State "player standing on the prop at re-arm time".
func TestFieldDormant_RearmsThePlacesDelayAfterItsMonsterDies(t *testing.T) {
	slot := testDormant()
	field := dormantField(t, slot)
	pop := field.fieldPopulation
	entities := func() []*ecs.Entity { return field.EntityManager.GetAllEntities() }
	memberID := visitor(t, field, fieldWren)
	prop := dormantProps(field)[slot.At]

	moveBody(t, field, memberID, slot.At.X+100, slot.At.Y)
	pop.update(1.0/60, entities())
	first := risenAt(t, field, 0)

	moveBody(t, field, memberID, slot.At.X+MonsterDelverExclusion+400, slot.At.Y)
	pop.update(FieldRespawnDelay*3, entities())
	assert.Equal(t, first.ID, risenAt(t, field, 0).ID, "stays awake while it lives")
	assert.False(t, prop.Occupied)

	slay(t, field, first)
	pop.update(FieldRespawnDelay-1, entities())
	assert.False(t, prop.Occupied, "not yet due")

	moveBody(t, field, memberID, slot.At.X+MonsterDelverExclusion-1, slot.At.Y)
	pop.update(1, entities())
	assert.False(t, prop.Occupied, "waits while a player stands near the prop")

	moveBody(t, field, memberID, slot.At.X+MonsterDelverExclusion+1, slot.At.Y)
	pop.update(FieldRespawnRetry, entities())
	assert.True(t, prop.Occupied, "occupied again")
	assert.Equal(t, uuid.Nil, pop.dormant[0].monster, "with no monster")
	assert.Empty(t, livingMonstersNear(field, slot.At, MonsterDelverExclusion))

	moveBody(t, field, memberID, slot.At.X+100, slot.At.Y)
	pop.update(1.0/60, entities())
	assert.NotEqual(t, first.ID, risenAt(t, field, 0).ID, "and wakes again on the next approach")
	assert.False(t, prop.Occupied)
}

// A slot whose creature has no sheet wakes nothing sheetless: it is left
// open and tries again after the place's delay, loudly. Edge State "a
// creature with no sheet".
func TestFieldDormant_NoSheetWakesNothingAndRetries(t *testing.T) {
	slot := testDormant()
	slot.Creatures = []FieldCreature{{Archetype: "no_such_creature"}}
	field := dormantField(t, slot)
	memberID := visitor(t, field, fieldWren)

	moveBody(t, field, memberID, slot.At.X+100, slot.At.Y)
	field.fieldPopulation.update(1.0/60, field.EntityManager.GetAllEntities())

	assert.Empty(t, monstersIn(field))
	assert.False(t, dormantProps(field)[slot.At].Occupied)
	assert.Equal(t, FieldRespawnDelay, field.fieldPopulation.dormant[0].rearmIn)
}

// A slot whose prop has gone from the world stops: nothing wakes there, it
// never re-arms, and it says so once, not every tick.
func TestFieldDormant_StopsOnceItsPropIsGone(t *testing.T) {
	logs := &logBuffer{}
	prev := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(logs, nil)))
	t.Cleanup(func() { slog.SetDefault(prev) })

	slot := testDormant()
	field := dormantField(t, slot)
	for _, e := range field.EntityManager.GetAllEntities() {
		if e.HasComponent(ecs.ComponentTypeDormantProp) {
			field.EntityManager.RemoveEntity(e.ID)
		}
	}
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, slot.At.X+100, slot.At.Y)

	for range 3 {
		field.fieldPopulation.update(1.0/60, field.EntityManager.GetAllEntities())
	}
	assert.Empty(t, monstersIn(field), "a slot with no prop wakes nothing")
	assert.Equal(t, 1, strings.Count(logs.String(), "prop is gone"), "said once")
}

// FS-RSRDG §D R26–R27 (I-RSRDG-5): the mummy-king's wake call reaches its
// chamber's dormant slots through the wake seam, by their names.

// kingsChamberField is a Meadows channel holding a mummy-king's boss point
// at (1500, 700), its chamber 420 px round the point, with two dormant slots
// inside it and one outside, each of a troll.
func kingsChamberField(t *testing.T) *Session {
	t.Helper()
	slot := func(name string, x float64) FieldDormant {
		return FieldDormant{Name: name, Prop: components.DormantPropSarcophagus, At: FieldPoint{X: x, Y: 700},
			Creatures: []FieldCreature{{Archetype: components.MonsterArchetypeTroll}}}
	}
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{
		Bosses: []FieldBoss{{
			At: FieldPoint{X: 1500, Y: 700}, Creature: components.MonsterArchetypeMummyKing,
			Name: "Sethra the Tested", Level: 20, Chamber: FieldChamber{Radius: 420},
		}},
		Dormant: []FieldDormant{slot("king_left", 1300), slot("king_right", 1700), slot("antechamber", 2100)},
	})
	return field
}

// Damaged to half, the king winds up its call and, a second later, every
// occupied slot inside its chamber rises on its target, and the one outside
// it sleeps on. R26, R27; AC "the wake call".
func TestMummyKing_WakeCallRisesTheSlotsInsideItsChamberOnly(t *testing.T) {
	field := kingsChamberField(t)
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, 1500, 760) // beside the king, out of every slot's wake radius
	waker := delverEntity(t, field, memberID).ID
	king := spawnedAt(t, field, 0)
	hc, _ := king.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)

	setHealth(t, king, health.MaxHealth/2)
	tick(field)
	require.Equal(t, components.MonsterAbilityWakeCourt, monsterOf(king).Ability.Kind)
	require.Equal(t, components.MonsterActionAbility, monsterOf(king).Action, "it starts its call")
	for range int(WakeCallWindUp*float64(constants.GameFrameRate)) - 2 {
		tick(field)
	}
	assert.Empty(t, livingMonstersNear(field, FieldPoint{X: 1300, Y: 700}, 1), "nothing before the wind-up ends")

	for range 3 {
		tick(field)
	}
	for i := range 2 {
		risen := monsterOf(risenAt(t, field, i))
		assert.Equal(t, components.MonsterActionRise, risen.Action, "slot %d", i)
		assert.Equal(t, waker, risen.Waker, "slot %d", i)
	}
	assert.Equal(t, uuid.Nil, field.fieldPopulation.dormant[2].monster, "the slot outside the chamber sleeps on")
	assert.True(t, dormantProps(field)[FieldPoint{X: 2100, Y: 700}].Occupied)
}
