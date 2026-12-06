package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-W7RM2 §D R15: the Road's three bandits. I-W7RM2-4.

// Each bandit's sheet, kill-XP base and drop reference are R15's table, to
// the number: the cutthroat the turned Cutthroat's blade, the archer the Bone
// Archer's bow and arrow, the brute held light for its elite promotion with
// no ability.
func TestBanditSheets_AreTheTable(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		wire      string
		sheet     monsterSheet
		xp        int
	}{
		{components.MonsterArchetypeBanditCutthroat, "bandit_cutthroat", monsterSheet{
			Name: "Bandit Cutthroat", HP: 60, Damage: 10,
			AttackInterval: 1.0, WindUp: 0.35, AttackRange: 50, MoveSpeed: 165 * constants.PaceScale,
			Defense: 4, MagicResistance: 1,
			AggroRadius: 280, LeashRadius: 560,
		}, 15},
		{components.MonsterArchetypeBanditArcher, "bandit_archer", monsterSheet{
			Name: "Bandit Archer", HP: 34, Damage: 8,
			AttackInterval: 2.0, WindUp: 0.6, AttackRange: 320, MoveSpeed: 135 * constants.PaceScale,
			Defense: 3, MagicResistance: 1,
			AggroRadius: 360, LeashRadius: 560,
			Shot: boneArrowShot,
		}, 11},
		{components.MonsterArchetypeBanditBrute, "bandit_brute", monsterSheet{
			Name: "Bandit Brute", HP: 80, Damage: 11,
			AttackInterval: 1.8, WindUp: 0.7, AttackRange: 60, MoveSpeed: 110 * constants.PaceScale,
			Defense: 8, MagicResistance: 2,
			AggroRadius: 260, LeashRadius: 520,
		}, 20},
	}

	for _, tt := range tests {
		t.Run(tt.wire, func(t *testing.T) {
			assert.Equal(t, tt.wire, string(tt.archetype))
			sheet, ok := monsterSheets[tt.archetype]
			require.True(t, ok, "%s has a sheet", tt.archetype)
			assert.Equal(t, tt.sheet, sheet)
			assert.Equal(t, tt.xp, killExperienceBase[tt.archetype])
			assert.Equal(t, components.MonsterArchetypeGhoul, FieldDropsAs[tt.archetype], "drops as the ghoul's row")
		})
	}
}

// A level-10 field bandit is its sheet along the level curve × the Road's
// stat factor; the brute, always elite, takes the elite multipliers on top.
// Its kill rolls the ghoul's row, the elite brute's the elite row.
func TestFieldBandit_StatsAndDropRowAtLevelTen(t *testing.T) {
	const roadFactor = 0.75
	tests := []struct {
		archetype components.MonsterArchetype
		elite     bool
		drop      MonsterDrop
	}{
		{components.MonsterArchetypeBanditCutthroat, false, GhoulMonsterDrop},
		{components.MonsterArchetypeBanditArcher, false, GhoulMonsterDrop},
		{components.MonsterArchetypeBanditBrute, true, EliteMonsterDrop},
	}

	for _, tt := range tests {
		t.Run(string(tt.archetype), func(t *testing.T) {
			m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
				Archetype: tt.archetype, Level: 10, Elite: tt.elite, StatFactor: roadFactor, X: 600, Y: 420,
			})
			assert.Equal(t, fieldFactored(tt.archetype, 10, roadFactor, tt.elite), statsOf(t, m))

			drop, ok := fieldDropFor(systems.KillRecord{Archetype: tt.archetype, Level: 10, Elite: tt.elite})
			require.True(t, ok)
			assert.Equal(t, tt.drop, drop)
		})
	}
}

// A bandit archer with a delver in range looses the Bone Archer's own arrow:
// a `bone_arrow` at its speed, radius and flight. FS-W7RM2 §D R15, FS-B4SG9.
func TestBanditArcher_LoosesABoneArrow(t *testing.T) {
	s := unstartedRun(t)
	archer := CreateMonsterEntity(s.EntityManager, MonsterConfig{Archetype: components.MonsterArchetypeBanditArcher, Level: 1, X: 1000, Y: 1000})
	placeDelver(t, s, "warrior", 1300, 1000)

	arrow, _ := tickUntilLoosed(t, s, nil)

	pc, _ := arrow.GetComponent(ecs.ComponentTypeProjectile)
	shot := pc.(*components.ProjectileComponent)
	assert.Equal(t, archer.ID, shot.OwnerEntityID)
	assert.InDelta(t, boneArrowShot.Speed, velocityOf(arrow).VX, 1e-9, "flies straight at the delver at the bone arrow's speed")
	m := monsterOf(archer)
	assert.Equal(t, boneArrowShot.Radius, m.ShotRadius)
	assert.Equal(t, boneArrowShot.MaxFlight, m.ShotMaxFlight)
}

// banditPlace is a field whose every spawn is the one archetype, in the
// Road's band.
func banditPlace(archetype components.MonsterArchetype) FieldPlace {
	return FieldPlace{Creatures: []FieldCreature{{Archetype: archetype}}, MinLevel: 8, MaxLevel: 12, StatFactor: 0.75}
}

// A field spawn of a bandit wears a look from its archetype's list, drawn
// from the spawn source: the same seed draws the same look, the seeds
// between them draw every look on the list, and a spawn of any other
// archetype wears none. FS-W7RM2 §D R15.
func TestRollFieldSpawn_ABanditWearsALookFromItsList(t *testing.T) {
	lists := map[components.MonsterArchetype][]string{
		components.MonsterArchetypeBanditCutthroat: {"bandit_cutthroat_a", "bandit_cutthroat_b"},
		components.MonsterArchetypeBanditArcher:    {"bandit_archer_a", "bandit_archer_b"},
		components.MonsterArchetypeBanditBrute:     {"bandit_brute_a"},
	}

	for archetype, list := range lists {
		t.Run(string(archetype), func(t *testing.T) {
			seen := map[string]bool{}
			for seed := uint64(1); seed <= 40; seed++ {
				look := rollFieldSpawn(seededSpawns(seed), banditPlace(archetype), FieldEliteRolled).Look
				require.Contains(t, list, look)
				assert.Equal(t, look, rollFieldSpawn(seededSpawns(seed), banditPlace(archetype), FieldEliteRolled).Look, "seed %d draws one look", seed)
				seen[look] = true
			}
			assert.Len(t, seen, len(list), "every look on the list is drawn")

			m := CreateMonsterEntity(ecs.NewEntityManager(), rollFieldSpawn(seededSpawns(7), banditPlace(archetype), FieldEliteAlways))
			assert.Contains(t, list, monsterOf(m).Look, "the spawned monster wears it")
		})
	}

	assert.Empty(t, rollFieldSpawn(seededSpawns(1), banditPlace(components.MonsterArchetypeBoar), FieldEliteRolled).Look)
}

// banditFields are the fields a bandit may stand in: the Wayfarers' Road
// alone (FS-W7RM2 §D R15).
var banditFields = map[FieldID]bool{FieldWayfarersRoad: true}

// No Spire roster entry, so no floor pool, and no other field's creature
// table, camp, camp spot, patrol or boss can roll a bandit. FS-W7RM2 §D R15.
func TestBandits_NeverRolledOutsideTheRoad(t *testing.T) {
	isBandit := func(a components.MonsterArchetype) bool { _, ok := BanditLooks[a]; return ok }
	require.Len(t, BanditLooks, 3)

	for archetype := range rosterIndex {
		assert.False(t, isBandit(archetype), "the Spire's roster holds %s", archetype)
	}

	for id, laid := range laidOutPlaces(t) {
		if banditFields[id] {
			continue
		}
		tables := [][]FieldCreature{laid.place.Creatures}
		for _, camp := range laid.layout.Camps {
			tables = append(tables, camp.Creatures)
			for _, spot := range camp.Spots {
				tables = append(tables, []FieldCreature{{Archetype: spot.Archetype}})
			}
		}
		for _, patrol := range laid.layout.Patrols {
			tables = append(tables, patrol.Creatures)
		}
		for _, table := range tables {
			for _, row := range table {
				assert.False(t, isBandit(row.Archetype), "%s can roll %s", id, row.Archetype)
			}
		}
		for _, boss := range laid.layout.Bosses {
			assert.False(t, isBandit(boss.Creature), "%s holds a bandit boss", id)
		}
	}
}
