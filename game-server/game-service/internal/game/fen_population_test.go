package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-3QHQZ §B Requirements 15–18 (the field rules the Forest set, kept), and the
// Fen's population, FS-T1V3G §B R11–R17. I-3QHQZ-3, I-T1V3G-1, I-T1V3G-2.

// The zombie's and the ghost's level-1 sheets and kill-XP bases, as R18 sets
// them. The ghost is faster and frailer than the zombie, and both are slower
// than a player.
func TestForestSheets_StartingValues(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		sheet     monsterSheet
		killXP    int
	}{
		{components.MonsterArchetypeZombie, monsterSheet{
			Name: "Zombie", HP: 70, Damage: 9,
			AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * constants.PaceScale,
			Defense: 5, MagicResistance: 1,
			AggroRadius: 240, LeashRadius: 480,
		}, 15},
		{components.MonsterArchetypeGhost, monsterSheet{
			Name: "Ghost", HP: 30, Damage: 8,
			AttackInterval: 0.9, WindUp: 0.3, AttackRange: 50, MoveSpeed: 175 * constants.PaceScale,
			Defense: 0, MagicResistance: 8,
			AggroRadius: 300, LeashRadius: 560,
		}, 20},
	}

	for _, tt := range tests {
		t.Run(string(tt.archetype), func(t *testing.T) {
			sheet, ok := monsterSheets[tt.archetype]
			require.True(t, ok)
			assert.Equal(t, tt.sheet, sheet)
			assert.Equal(t, tt.killXP, killExperienceBase[tt.archetype])
			assert.Less(t, sheet.MoveSpeed, constants.DefaultSpeed, "slower than a player")
		})
	}

	assert.Equal(t, "zombie", string(components.MonsterArchetypeZombie), "the client's creature_zombie_base")
	assert.Equal(t, "ghost", string(components.MonsterArchetypeGhost), "the client's creature_ghost_base")
}

// The Fen's own dead, their level-1 sheets, kill-XP bases and drop rows: the
// drowned zombie the zombie's sheet under its own name, dropping as the
// ghoul; the mire lurker slow and hard-hitting, dropping as the troll. Both
// slower than a player. FS-T1V3G §B R14, R15.
func TestFenDeadSheets_StartingValues(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		wire      string
		sheet     monsterSheet
		killXP    int
		dropsAs   components.MonsterArchetype
	}{
		{components.MonsterArchetypeDrownedZombie, "drowned_zombie", monsterSheet{
			Name: "Drowned Zombie", HP: 70, Damage: 9,
			AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * constants.PaceScale,
			Defense: 5, MagicResistance: 1,
			AggroRadius: 240, LeashRadius: 480,
		}, 15, components.MonsterArchetypeGhoul},
		{components.MonsterArchetypeMireLurker, "mire_lurker", monsterSheet{
			Name: "Mire Lurker", HP: 150, Damage: 18,
			AttackInterval: 2.2, WindUp: 0.8, AttackRange: 60, MoveSpeed: 80 * constants.PaceScale,
			Defense: 8, MagicResistance: 3,
			AggroRadius: 200, LeashRadius: 420,
		}, 30, components.MonsterArchetypeTroll},
	}

	for _, tt := range tests {
		t.Run(tt.wire, func(t *testing.T) {
			assert.Equal(t, tt.wire, string(tt.archetype), "the client's MONSTER_LOOKS key")
			sheet, ok := monsterSheets[tt.archetype]
			require.True(t, ok)
			assert.Equal(t, tt.sheet, sheet)
			assert.Equal(t, tt.killXP, killExperienceBase[tt.archetype])
			assert.Equal(t, tt.dropsAs, FieldDropsAs[tt.archetype])
			assert.Less(t, sheet.MoveSpeed, constants.DefaultSpeed, "slower than a player")
		})
	}
}

// A spawn point's elite rule decides its elites: a rolled point at the Spire's
// floor-1 chance (the Meadows, unchanged), an always point every time, with a
// name from the place's prefixes. R17.
func TestRollFieldSpawn_EliteRule(t *testing.T) {
	place := GentleMeadows()
	place.ElitePrefixes = ElitePrefixes

	const rolls = 6000
	count := func(rule FieldElite) (elites int) {
		rng := seededSpawns(17)
		for range rolls {
			m := rollFieldSpawn(rng, place, rule)
			if m.Elite {
				elites++
				assert.Contains(t, barrowNames(m.Archetype), m.Name, "an elite carries a prefix")
			} else {
				assert.Empty(t, m.Name)
			}
		}
		return elites
	}

	assert.Equal(t, rolls, count(FieldEliteAlways), "an always point is always elite")
	assert.InDelta(t, eliteChance(1), float64(count(FieldEliteRolled))/rolls, 0.01)
}

// The place's standard rule is what rollFieldMonster rolls by, and its zero
// value is the Meadows' rolled chance, so a place that names none keeps it.
func TestFieldPlace_StandardElitesDefaultToRolled(t *testing.T) {
	assert.Equal(t, FieldEliteRolled, GentleMeadows().StandardElites)

	// draws: the creature, the level, the prefix; no elite roll on an always point
	always := rollFieldSpawn(&drawQueue{floats: []float64{0}, ints: []int{1, 3}}, GentleMeadows(), FieldEliteAlways)
	assert.True(t, always.Elite)
	assert.Equal(t, MeadowsMinLevel+1, always.Level)
	assert.Equal(t, FieldElitePrefixes[3%len(FieldElitePrefixes)]+" Boar", always.Name)
}

// A field built with elite spawn points holds an elite on each, every time it
// refills; its standard points follow the place's rule, here a rolled chance
// whose roll always misses. R17.
func TestFieldPopulation_ElitePointsAlwaysHoldAnElite(t *testing.T) {
	place := GentleMeadows()
	layout := FieldLayout{
		SpawnPoints:      []FieldPoint{{X: 600, Y: 420}, {X: 1000, Y: 320}},
		EliteSpawnPoints: []FieldPoint{{X: 1460, Y: 110}},
	}

	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.spawnRand = fixedRand{f: 0.999} // above every elite chance
	field.InitialFieldMapObjects(place, layout)

	require.Len(t, field.fieldPopulation.spawns, 3)
	for range 20 {
		for i := range field.fieldPopulation.spawns {
			m := monsterOf(spawnedAt(t, field, i))
			assert.Equal(t, i == 2, m.Elite, "point %d", i)
			slay(t, field, spawnedAt(t, field, i))
		}
		// the first update sees every death, the second runs the delay out
		field.fieldPopulation.update(0, field.EntityManager.GetAllEntities())
		field.fieldPopulation.update(FieldRespawnDelay, field.EntityManager.GetAllEntities())
	}
}

// A place with EliteCreatures rolls its elite points from them at every spawn
// and respawn, its standard points still from Creatures; a place without (the
// Meadows) rolls its elite points from Creatures. FS-T1V3G §B R12.
func TestFieldPopulation_EliteCreaturesRollTheElitePoints(t *testing.T) {
	layout := FieldLayout{
		SpawnPoints:      []FieldPoint{{X: 600, Y: 420}, {X: 1000, Y: 320}},
		EliteSpawnPoints: []FieldPoint{{X: 1460, Y: 110}, {X: 1460, Y: 600}},
	}
	tests := []struct {
		name               string
		elite              []FieldCreature
		standard, atElites components.MonsterArchetype
	}{
		{"with EliteCreatures", []FieldCreature{{Archetype: components.MonsterArchetypeTroll}}, components.MonsterArchetypeBoar, components.MonsterArchetypeTroll},
		{"without, as the Meadows", nil, components.MonsterArchetypeBoar, components.MonsterArchetypeBoar},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			place := GentleMeadows()
			place.EliteCreatures = tt.elite

			field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
			field.spawnRand = seededSpawns(12)
			field.InitialFieldMapObjects(place, layout)

			standard := len(layout.SpawnPoints)
			for range 10 {
				for i := range field.fieldPopulation.spawns {
					m := monsterOf(spawnedAt(t, field, i))
					want := tt.standard
					if i >= standard {
						want = tt.atElites
						require.True(t, m.Elite, "point %d", i)
					}
					require.Equal(t, want, m.Archetype, "point %d", i)
					slay(t, field, spawnedAt(t, field, i))
				}
				// the first update sees every death, the second runs the delay out
				field.fieldPopulation.update(0, field.EntityManager.GetAllEntities())
				field.fieldPopulation.update(place.RespawnDelay, field.EntityManager.GetAllEntities())
			}
		})
	}
}

// The Spire's population never rolls a Forest or Fen creature, on any floor,
// and neither of the Fen's own dead is on its roster. R18; FS-T1V3G §B R14, R15.
func TestRollMonsters_NeverAForestOrFenCreature(t *testing.T) {
	field := []components.MonsterArchetype{
		components.MonsterArchetypeZombie, components.MonsterArchetypeGhost,
		components.MonsterArchetypeDrownedZombie, components.MonsterArchetypeMireLurker,
	}
	rng := seededSpawns(18)
	for floor := 1; floor <= 10; floor++ {
		pool := drawFloorPool(rng, tierOf(floorBaseLevel(5, floor)))
		for range 200 {
			for _, m := range rollMonsters(rng, pool, 5, floor) {
				assert.NotContains(t, field, m.Archetype)
			}
		}
	}
	for _, archetype := range field[2:] {
		_, onRoster := variantOf(archetype)
		assert.False(t, onRoster, "%s is on the Spire's roster", archetype)
	}
}

// Over many seeded rolls, a standard Fen point rolls a ghost 3 in 5 and a
// drowned zombie the rest, never the plain zombie or the lurker; it comes
// elite at the Meadows' chance, eliteChance(1), with a barrow prefix and no
// name otherwise. Every level in the 8–12 band rolls. R11, R13, R17.
func TestFenSpawns_GhostShareAndEliteRule(t *testing.T) {
	place := ForlornFen()
	rng := seededSpawns(12)

	ghosts, elites := 0, 0
	levels := map[int]bool{}
	const rolls = 24000
	for range rolls {
		m := rollFieldMonster(rng, place)
		require.Contains(t, []components.MonsterArchetype{components.MonsterArchetypeDrownedZombie, components.MonsterArchetypeGhost}, m.Archetype)
		if m.Elite {
			elites++
			require.Contains(t, barrowNames(m.Archetype), m.Name, "a standard elite carries a barrow prefix")
		} else {
			require.Empty(t, m.Name)
		}
		require.GreaterOrEqual(t, m.Level, 8)
		require.LessOrEqual(t, m.Level, 12)
		levels[m.Level] = true
		if m.Archetype == components.MonsterArchetypeGhost {
			ghosts++
		}
	}
	assert.InDelta(t, 0.6, float64(ghosts)/rolls, 0.01)
	assert.InDelta(t, eliteChance(1), float64(elites)/rolls, 0.01, "the standard points' elite share is the Meadows'")
	assert.Len(t, levels, place.MaxLevel-place.MinLevel+1, "every level in the band rolls")
}

// A booted Fen holds a ghost or drowned zombie on every standard point, now
// and then an elite, and an elite mire lurker on every elite point at its
// point, each in the band, at the field factor with the Spire's elite
// multipliers on top for an elite; each patrol rolled as a standard point.
// R9, R11–R13, R17, R35.
func TestForlornFen_BootedPopulation(t *testing.T) {
	fen, place := builtFen(t)
	layout := fen.fieldLayout
	require.Len(t, layout.EliteSpawnPoints, 3)

	// the standard points, the elite points and the patrols, which roll as a
	// standard point does (FS-THHST §A R3), in whatever order they are kept
	standard, elites := len(layout.SpawnPoints), len(layout.EliteSpawnPoints)
	require.Len(t, monstersIn(fen), standard+elites+len(layout.Patrols))
	var lurkerHomes []FieldPoint
	for i, spawn := range fen.fieldPopulation.spawns {
		m := spawnedAt(t, fen, i)
		monster := monsterOf(m)

		if spawn.elite == FieldEliteAlways {
			assert.True(t, monster.Elite, "point %d: an elite point is always elite", i)
			assert.Equal(t, components.MonsterArchetypeMireLurker, monster.Archetype, "point %d: a lurker in every pool", i)
			lurkerHomes = append(lurkerHomes, FieldPoint{X: monster.HomeX, Y: monster.HomeY})
		} else {
			assert.Contains(t, []components.MonsterArchetype{components.MonsterArchetypeDrownedZombie, components.MonsterArchetypeGhost}, monster.Archetype)
		}
		assert.GreaterOrEqual(t, monster.Level, place.MinLevel)
		assert.LessOrEqual(t, monster.Level, place.MaxLevel)
		assert.Equal(t, fieldFactored(monster.Archetype, monster.Level, place.StatFactor, monster.Elite), statsOf(t, m))
		if monster.Elite {
			assert.Contains(t, barrowNames(monster.Archetype), monster.Name)
		}
	}
	assert.ElementsMatch(t, layout.EliteSpawnPoints, lurkerHomes, "a lurker at every elite point, one each")
}

// A built Fen refilled many times holds on its standard points and patrols
// both elites and plain monsters, every elite factored alike, and an elite
// mire lurker on every elite point each time it refills. R12, R13.
func TestForlornFen_RefillsRollStandardElitesAndKeepPointElites(t *testing.T) {
	fen, place := builtFen(t)
	standardElites, standardPlain := 0, 0
	for range 60 {
		for i, spawn := range fen.fieldPopulation.spawns {
			e := spawnedAt(t, fen, i)
			m := monsterOf(e)
			require.Equal(t, fieldFactored(m.Archetype, m.Level, place.StatFactor, m.Elite), statsOf(t, e), "point %d", i)
			switch {
			case spawn.elite == FieldEliteAlways:
				require.True(t, m.Elite, "elite point %d is always elite", i)
				require.Equal(t, components.MonsterArchetypeMireLurker, m.Archetype, "elite point %d", i)
			case m.Elite:
				standardElites++
			default:
				standardPlain++
			}
			slay(t, fen, spawnedAt(t, fen, i))
		}
		// the first update sees every death, the second runs the delay out
		fen.fieldPopulation.update(0, fen.EntityManager.GetAllEntities())
		fen.fieldPopulation.update(place.RespawnDelay, fen.EntityManager.GetAllEntities())
	}
	assert.NotZero(t, standardElites, "a standard point now and then holds an elite")
	assert.NotZero(t, standardPlain, "most standard monsters are plain")
}

// A dead Fen monster's point refills FenRespawnDelay (60 s) after its death,
// not the shared 45 s. R17.
func TestForlornFen_APointRefillsSixtySecondsAfterItsDeath(t *testing.T) {
	fen, _ := builtFen(t)
	slain := spawnedAt(t, fen, 0)
	slay(t, fen, slain)

	fen.fieldPopulation.update(0, fen.EntityManager.GetAllEntities())
	fen.fieldPopulation.update(FieldRespawnDelay, fen.EntityManager.GetAllEntities())
	fen.fieldPopulation.update(FenRespawnDelay-FieldRespawnDelay-0.1, fen.EntityManager.GetAllEntities())
	assert.Equal(t, uuid.Nil, fen.fieldPopulation.spawns[0].monster, "still empty just short of 60 s")

	fen.fieldPopulation.update(0.2, fen.EntityManager.GetAllEntities())
	refilled := spawnedAt(t, fen, 0)
	assert.NotEqual(t, slain.ID, refilled.ID, "a fresh monster stands at 60 s")
}

// Killing a zombie, a ghost or one of the Fen's own dead is worth its row
// along FS-BDA7X's curve, with an elite's multiplier on top. R18; FS-T1V3G §B
// R14, R15.
func TestKillExperience_ForestCreatures(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		level     int
		elite     bool
		want      int
	}{
		{components.MonsterArchetypeZombie, 1, false, 15},
		{components.MonsterArchetypeZombie, 5, false, 24}, // 15 × 1.6
		{components.MonsterArchetypeZombie, 9, true, 99},  // 15 × 2.2 × 3
		{components.MonsterArchetypeGhost, 1, false, 20},
		{components.MonsterArchetypeGhost, 4, false, 29},         // 20 × 1.45
		{components.MonsterArchetypeGhost, 9, true, 132},         // 20 × 2.2 × 3
		{components.MonsterArchetypeDrownedZombie, 9, false, 33}, // 15 × 2.2
		{components.MonsterArchetypeMireLurker, 9, true, 198},    // 30 × 2.2 × 3
	}
	for _, tt := range tests {
		got := killExperience(systems.KillRecord{Archetype: tt.archetype, Level: tt.level, Elite: tt.elite})
		assert.Equal(t, tt.want, got, "%s level %d elite %v", tt.archetype, tt.level, tt.elite)
	}
}
