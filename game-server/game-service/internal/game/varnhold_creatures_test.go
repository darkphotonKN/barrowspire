package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-94CK3 §D R21, §G R34, R36, §C R19; Acceptance Criteria (server) "sheets,
// drop rows and kill experience". I-94CK3-2.

// The fallen soldiers' and the undead knight's level-1 sheets and kill-XP
// bases, as §D's table and §G R34 set them.
func TestVarnholdSheets_StartingValues(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		sheet     monsterSheet
		killXP    int
	}{
		{components.MonsterArchetypeFallenSoldier, monsterSheet{
			Name: "Fallen Soldier", HP: 80, Damage: 10,
			AttackInterval: 1.4, WindUp: 0.5, AttackRange: 48, MoveSpeed: 105 * constants.PaceScale,
			Defense: 7, MagicResistance: 1,
			AggroRadius: 230, LeashRadius: 480,
		}, 17},
		{components.MonsterArchetypeFallenGhoul, monsterSheet{
			Name: "Fallen Ghoul", HP: 48, Damage: 7,
			AttackInterval: 1.0, WindUp: 0.35, AttackRange: 45, MoveSpeed: 150 * constants.PaceScale,
			Defense: 3, MagicResistance: 0,
			AggroRadius: 260, LeashRadius: 520,
		}, 12},
		{components.MonsterArchetypeUndeadKnight, monsterSheet{
			Name: "Undead Knight", HP: 110, Damage: 13,
			AttackInterval: 1.5, WindUp: 0.55, AttackRange: 55, MoveSpeed: 115 * constants.PaceScale,
			Defense: 12, MagicResistance: 4,
			AggroRadius: 220, LeashRadius: 520,
		}, 20},
	}

	for _, tt := range tests {
		t.Run(string(tt.archetype), func(t *testing.T) {
			sheet, ok := monsterSheets[tt.archetype]
			require.True(t, ok)
			assert.Equal(t, tt.sheet, sheet)
			assert.Equal(t, tt.killXP, killExperience(systems.KillRecord{Archetype: tt.archetype, Level: 1}))
		})
	}

	// the client's MONSTER_LOOKS keys
	assert.Equal(t, "fallen_soldier", string(components.MonsterArchetypeFallenSoldier))
	assert.Equal(t, "fallen_ghoul", string(components.MonsterArchetypeFallenGhoul))
	assert.Equal(t, "undead_knight", string(components.MonsterArchetypeUndeadKnight))
}

// Spawned at level 1 in a field, each carries its sheet × FieldStatFactor
// (0.75), rounded: worked by hand from §D and §G.
func TestVarnholdCreatures_FieldSpawnIsTheSheetTimesTheFactor(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		want      monsterStats
	}{
		// 80 × .75, 10 × .75 = 7.5, 7 × .75 = 5.25, 1 × .75
		{components.MonsterArchetypeFallenSoldier, monsterStats{HP: 60, Damage: 8, Defense: 5, MagicResistance: 1}},
		// 48 × .75, 7 × .75 = 5.25, 3 × .75 = 2.25, 0
		{components.MonsterArchetypeFallenGhoul, monsterStats{HP: 36, Damage: 5, Defense: 2, MagicResistance: 0}},
		// 110 × .75 = 82.5, 13 × .75 = 9.75, 12 × .75, 4 × .75
		{components.MonsterArchetypeUndeadKnight, monsterStats{HP: 83, Damage: 10, Defense: 9, MagicResistance: 3}},
	}

	for _, tt := range tests {
		t.Run(string(tt.archetype), func(t *testing.T) {
			m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
				Archetype: tt.archetype, Level: 1, StatFactor: FieldStatFactor, X: 600, Y: 420,
			})
			assert.Equal(t, tt.want, statsOf(t, m))
		})
	}
}

// A kill rolls the row its creature drops as: the soldier and the ghoul the
// ghoul's, the knight the troll's; any elite the elite row (R21, R34).
func TestFieldDropFor_VarnholdCreatures(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		elite     bool
		want      MonsterDrop
	}{
		{components.MonsterArchetypeFallenSoldier, false, MonsterDrops[components.MonsterArchetypeGhoul]},
		{components.MonsterArchetypeFallenGhoul, false, MonsterDrops[components.MonsterArchetypeGhoul]},
		{components.MonsterArchetypeUndeadKnight, false, MonsterDrops[components.MonsterArchetypeTroll]},
		{components.MonsterArchetypeUndeadKnight, true, EliteMonsterDrop},
	}

	for _, tt := range tests {
		got, ok := fieldDropFor(systems.KillRecord{Archetype: tt.archetype, Elite: tt.elite, Level: 1})
		require.True(t, ok, "%s drops", tt.archetype)
		assert.Equal(t, tt.want, got, "%s elite %v", tt.archetype, tt.elite)
	}
}

// An elite knight is its own sheet under the shipped elite rule, named from
// VarnholdElitePrefixes (R19, R36).
func TestRollFieldSpawn_VarnholdEliteKnight(t *testing.T) {
	assert.Equal(t, []string{"Oathbroken", "Rusted", "Forsworn"}, VarnholdElitePrefixes)

	place := GentleMeadows()
	place.Creatures = []FieldCreature{{Archetype: components.MonsterArchetypeUndeadKnight, Weight: 1}}
	place.ElitePrefixes = VarnholdElitePrefixes
	place.MinLevel, place.MaxLevel = 1, 1

	// draws: the creature, the level, the prefix
	knight := rollFieldSpawn(&drawQueue{floats: []float64{0}, ints: []int{0, 2}}, place, FieldEliteAlways)
	assert.True(t, knight.Elite)
	assert.Equal(t, "Forsworn Undead Knight", knight.Name)

	m := CreateMonsterEntity(ecs.NewEntityManager(), knight)
	// 83 × 2.5 = 207.5, 10 × 1.5; mitigation unchanged
	assert.Equal(t, monsterStats{HP: 208, Damage: 15, Defense: 9, MagicResistance: 3}, statsOf(t, m))
}

// None of the four, Sir Corvane's knight-lord among them (§H R38), is on the Spire's roster, in a floor's pool or rolled as a
// floor's monster or champion, on any floor (R21, R34: field-only).
func TestSpire_NeverAVarnholdCreature(t *testing.T) {
	varnhold := []components.MonsterArchetype{
		components.MonsterArchetypeFallenSoldier,
		components.MonsterArchetypeFallenGhoul,
		components.MonsterArchetypeUndeadKnight,
		components.MonsterArchetypeKnightLord,
	}

	for _, family := range spireRoster {
		for _, v := range family.Variants {
			assert.NotContains(t, varnhold, v.Archetype, "on the roster")
			assert.NotContains(t, varnhold, v.ShieldLook, "on the roster")
		}
	}

	rng := seededSpawns(94)
	for floor := 1; floor <= 10; floor++ {
		for _, partyLevel := range []int{1, 15, 40} {
			pool := drawFloorPool(rng, tierOf(floorBaseLevel(partyLevel, floor)))
			for _, m := range pool.Members {
				assert.NotContains(t, varnhold, m.Variant.Archetype, "in a floor pool")
			}
			for range 50 {
				for _, m := range rollMonsters(rng, pool, partyLevel, floor) {
					assert.NotContains(t, varnhold, m.Archetype, "rolled on floor %d", floor)
				}
				assert.NotContains(t, varnhold, rollChampion(rng, pool, partyLevel, floor).Archetype, "a champion")
			}
		}
	}
}

// FS-94CK3 §H R38, R39; Acceptance Criteria (server) "Sir Corvane spawns on
// F4's dais". I-94CK3-13.

// Sir Corvane's boss point builds a boss, a champion and never an elite: the
// Demon's HP and damage at level 20 by the champion promotion (never authored
// on his sheet), his own sheet's other numbers, defense and MR champion-scaled,
// then the Keep's field factor; the charge his one move. His kill pays the
// Demon's base 25 at the boss multiplier and drops the boss row, never a
// FieldDropsAs row.
func TestKnightLord_BossPointBuildsAChampionWithR38sSheet(t *testing.T) {
	assert.Equal(t, "knight_lord", string(components.MonsterArchetypeKnightLord), "the client's MONSTER_LOOKS key")
	sheet, ok := monsterSheets[components.MonsterArchetypeKnightLord]
	require.True(t, ok)
	assert.Zero(t, sheet.HP, "HP never authored")
	assert.Zero(t, sheet.Damage, "damage never authored")
	assert.Equal(t, components.MonsterAbilityCharge, sheet.Ability.Kind)
	assert.Equal(t, 25, killExperienceBase[components.MonsterArchetypeKnightLord], "the Demon's base")
	_, dropsAs := FieldDropsAs[components.MonsterArchetypeKnightLord]
	assert.False(t, dropsAs, "no FieldDropsAs row: the boss row")

	keep := VarnholdKeep()
	layout := mustLayout(t, keep)
	require.Len(t, layout.Bosses, 1)
	m := CreateMonsterEntity(ecs.NewEntityManager(), bossMonster(keep, &layout.Bosses[0]))
	monster := monsterOf(m)
	assert.True(t, monster.Boss)
	assert.True(t, monster.Champion)
	assert.False(t, monster.Elite)
	assert.Equal(t, "Sir Corvane the Oathbound", monster.Name)
	assert.Equal(t, 20, monster.Level)
	assert.Equal(t, 1.6, monster.AttackInterval)
	assert.Equal(t, 0.7, monster.WindUp)
	assert.Equal(t, 70.0, monster.AttackRange)
	assert.Equal(t, 320.0, monster.AggroRadius)
	assert.Equal(t, 700.0, monster.LeashRadius)
	assert.Equal(t, components.MonsterAbilityCharge, monster.Ability.Kind)
	vc, ok := m.GetComponent(ecs.ComponentTypeVelocity)
	require.True(t, ok)
	assert.Equal(t, 125*constants.PaceScale, vc.(*components.VelocityComponent).Speed)

	demon := monsterSheets[components.MonsterArchetypeDemon].statsAt(20)
	mitigation := 1 + MonsterMitigationGrowth*19
	champion := func(v int) int {
		return int(math.Round(float64(int(math.Round(float64(v)*mitigation))) * ChampionMitigationMultiplier))
	}
	factor := func(v int) int { return int(math.Round(float64(v) * keep.StatFactor)) }
	assert.Equal(t, monsterStats{
		HP:              factor(demon.HP),
		Damage:          factor(demon.Damage),
		Defense:         factor(champion(18)),
		MagicResistance: factor(champion(10)),
	}, statsOf(t, m), "the Demon's HP and damage at level 20; his own defense and MR, champion-scaled; then the Keep's factor")

	kill := systems.KillRecord{Archetype: components.MonsterArchetypeKnightLord, Level: 20, Boss: true, Champion: true}
	spireChampion := systems.KillRecord{Archetype: components.MonsterArchetypeDemon, Level: 20, Boss: true, Champion: true}
	assert.Equal(t, killExperience(spireChampion), killExperience(kill), "a Spire champion's at level 20 (THHST R26)")
	assert.Positive(t, killExperience(kill))
	row, ok := fieldDropFor(kill)
	require.True(t, ok)
	assert.Equal(t, BossMonsterDrop, row)
}
