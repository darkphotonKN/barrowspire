package game

import (
	"math"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-RSRDG §C R18–R21; Acceptance Criteria (server) "five new archetypes"
// (the husk, the jackal and the dust ghost). I-RSRDG-1.

// The desert creatures' level-1 sheets and kill-XP bases, as §C sets them:
// the husk the zombie's numbers and the dust ghost the ghost's, each under its
// own name; the jackal its own quick, frail sheet.
func TestDesertSheets_StartingValues(t *testing.T) {
	tests := []struct {
		archetype components.MonsterArchetype
		wire      string
		sheet     monsterSheet
		killXP    int
	}{
		{components.MonsterArchetypeSunHusk, "sun_husk", monsterSheet{
			Name: "Husk", HP: 70, Damage: 9,
			AttackInterval: 1.4, WindUp: 0.5, AttackRange: 45, MoveSpeed: 100 * constants.PaceScale,
			Defense: 5, MagicResistance: 1,
			AggroRadius: 240, LeashRadius: 480,
		}, 15},
		{components.MonsterArchetypeJackal, "jackal", monsterSheet{
			Name: "Jackal", HP: 34, Damage: 7,
			AttackInterval: 0.9, WindUp: 0.3, AttackRange: 45, MoveSpeed: 170 * constants.PaceScale,
			Defense: 1, MagicResistance: 0,
			AggroRadius: 260, LeashRadius: 520,
		}, 9},
		{components.MonsterArchetypeDustGhost, "dust_ghost", monsterSheet{
			Name: "Dust Ghost", HP: 30, Damage: 8,
			AttackInterval: 0.9, WindUp: 0.3, AttackRange: 50, MoveSpeed: 175 * constants.PaceScale,
			Defense: 0, MagicResistance: 8,
			AggroRadius: 300, LeashRadius: 560,
		}, 20},
	}

	for _, tt := range tests {
		t.Run(tt.wire, func(t *testing.T) {
			assert.Equal(t, tt.wire, string(tt.archetype), "the client's MONSTER_LOOKS key")
			sheet, ok := monsterSheets[tt.archetype]
			require.True(t, ok)
			assert.Equal(t, tt.sheet, sheet)
			assert.Equal(t, tt.killXP, killExperienceBase[tt.archetype])
			assert.Equal(t, components.MonsterArchetypeGhoul, FieldDropsAs[tt.archetype], "fodder drops as fodder")
		})
	}
}

// Spawned at level 1 in a field, each carries §C's HP, damage, defense and MR
// × the field stat factor. R18–R20; AC "carries §C's numbers × the field stat
// factor".
func TestDesertCreatures_LevelOneInAFieldIsTheSheetTimesTheFieldFactor(t *testing.T) {
	factor := func(v int) int { return int(math.Round(float64(v) * FieldStatFactor)) }
	tests := []struct {
		archetype                   components.MonsterArchetype
		hp, damage, defense, magicR int
	}{
		{components.MonsterArchetypeSunHusk, 70, 9, 5, 1},
		{components.MonsterArchetypeJackal, 34, 7, 1, 0},
		{components.MonsterArchetypeDustGhost, 30, 8, 0, 8},
	}
	for _, tt := range tests {
		t.Run(string(tt.archetype), func(t *testing.T) {
			m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
				Archetype: tt.archetype, Level: 1, StatFactor: FieldStatFactor, X: 600, Y: 420,
			})

			assert.Equal(t, monsterStats{
				HP: factor(tt.hp), Damage: factor(tt.damage), Defense: factor(tt.defense), MagicResistance: factor(tt.magicR),
			}, statsOf(t, m))
			assert.Equal(t, monsterSheets[tt.archetype].Name, monsterOf(m).Name)
		})
	}
}

// Each drops through the ghoul's row at the place's drop factor. R21; AC
// "drops through the ghoul's row at the place's drop factor".
func TestDesertCreatures_DropAsTheGhoulAtThePlacesFactor(t *testing.T) {
	ghoul := MonsterDrops[components.MonsterArchetypeGhoul].ItemChance * MeadowsDropFactor
	const under = 1e-9

	for _, archetype := range []components.MonsterArchetype{
		components.MonsterArchetypeSunHusk, components.MonsterArchetypeJackal, components.MonsterArchetypeDustGhost,
	} {
		t.Run(string(archetype), func(t *testing.T) {
			below := lootedField(t)
			newFieldDrops(below, fixedRand{ghoul - under}).ConsumeKill(killedAt(archetype, uuid.New(), 2, false, 100, 100))
			assert.Len(t, dropPiles(below), 1, "under the ghoul's chance × factor")

			at := lootedField(t)
			newFieldDrops(at, fixedRand{ghoul}).ConsumeKill(killedAt(archetype, uuid.New(), 2, false, 100, 100))
			assert.Empty(t, dropPiles(at), "at the ghoul's chance × factor")
		})
	}
}

// FS-RSRDG §D R22–R23; Acceptance Criteria (server) "five new archetypes" (the
// mummy). I-RSRDG-4.

// The mummy's level-1 sheet and kill-XP base, as R22 sets them: slow, no
// ability, dropping as the troll. Its damage is OR1's 26 (FS-RSRDG §Change:
// Owner review 2026-12-06), its pace R22's; its HP 30 % under R22's 110 and
// its wind-up and interval R22's × 1.4, so each strike is a tell to dodge
// (OR13).
func TestMummySheet_StartingValues(t *testing.T) {
	assert.Equal(t, "mummy", string(components.MonsterArchetypeMummy), "the client's MONSTER_LOOKS key")
	sheet, ok := monsterSheets[components.MonsterArchetypeMummy]
	require.True(t, ok)
	assert.Equal(t, monsterSheet{
		Name: "Mummy", HP: 77, Damage: 26,
		AttackInterval: 2.24, WindUp: 0.84, AttackRange: 50, MoveSpeed: 85 * constants.PaceScale,
		Defense: 8, MagicResistance: 3,
		AggroRadius: 220, LeashRadius: 480,
	}, sheet)
	assert.Equal(t, components.MonsterArchetypeTroll, FieldDropsAs[components.MonsterArchetypeMummy], "the brute band drops as the troll")
}

// Spawned at level 1 in a field it carries R22's numbers × the field stat
// factor; elite-rolled, the Spire's elite multipliers over them under the
// place's prefix (R23, OR1, OR13). Worked by hand: 77 × .75 = 57.75, 26 ×
// .75 = 19.5, 8 × .75, 3 × .75 = 2.25; elite 58 × 2.5 = 145, 20 × 1.5.
func TestMummy_FieldSpawnIsTheSheetTimesTheFactorAndAnEliteTheEliteMultipliers(t *testing.T) {
	m := CreateMonsterEntity(ecs.NewEntityManager(), MonsterConfig{
		Archetype: components.MonsterArchetypeMummy, Level: 1, StatFactor: FieldStatFactor, X: 600, Y: 420,
	})
	assert.Equal(t, monsterStats{HP: 58, Damage: 20, Defense: 6, MagicResistance: 2}, statsOf(t, m))
	assert.Equal(t, "Mummy", monsterOf(m).Name)

	place := GentleMeadows()
	place.Creatures = []FieldCreature{{Archetype: components.MonsterArchetypeMummy, Weight: 1}}
	place.ElitePrefixes = []string{"Gilded", "Sealed"}
	place.MinLevel, place.MaxLevel = 1, 1

	// draws: the creature, the level, the prefix
	elite := rollFieldSpawn(&drawQueue{floats: []float64{0}, ints: []int{0, 1}}, place, FieldEliteAlways)
	assert.True(t, elite.Elite)
	assert.Equal(t, "Sealed Mummy", elite.Name)
	assert.Equal(t, monsterStats{HP: 145, Damage: 30, Defense: 6, MagicResistance: 2}, statsOf(t, CreateMonsterEntity(ecs.NewEntityManager(), elite)))
}

// It drops through the troll's row at the place's drop factor, and pays 28 ×
// the kill formula: 28 at level 1, an elite's three times over (R22).
func TestMummy_DropsAsTheTrollAtThePlacesFactorAndPaysTwentyEight(t *testing.T) {
	troll := MonsterDrops[components.MonsterArchetypeTroll].ItemChance * MeadowsDropFactor
	const under = 1e-9

	below := lootedField(t)
	newFieldDrops(below, fixedRand{troll - under}).ConsumeKill(killedAt(components.MonsterArchetypeMummy, uuid.New(), 2, false, 100, 100))
	assert.Len(t, dropPiles(below), 1, "under the troll's chance × factor")

	at := lootedField(t)
	newFieldDrops(at, fixedRand{troll}).ConsumeKill(killedAt(components.MonsterArchetypeMummy, uuid.New(), 2, false, 100, 100))
	assert.Empty(t, dropPiles(at), "at the troll's chance × factor")

	assert.Equal(t, 28, killExperience(systems.KillRecord{Archetype: components.MonsterArchetypeMummy, Level: 1}))
	assert.Equal(t, 84, killExperience(systems.KillRecord{Archetype: components.MonsterArchetypeMummy, Level: 1, Elite: true}))
}

// FS-RSRDG §D R25, §D′ R31; Acceptance Criteria (server) "five new archetypes"
// (the king). I-RSRDG-5.

// A boss point naming the mummy-king at level 20 builds a boss, a champion
// and never an elite, its HP and damage the champion promotion at level 20
// (never authored on its sheet) and R25's other numbers from its sheet, its
// one move the wake call: no hit, no range, a 1.0 s wind-up. Its damage
// takes the mummy-king damage multiplier over the promotion and the place's
// factor; its HP does not (FS-RSRDG §Change: Owner review 2026-12-06 OR2).
// Its strike timing is R25's × 1.4, the mummy's slowdown (OR13): its HP and
// damage are the promotion's and OR2's, untouched.
func TestMummyKing_BossPointBuildsAChampionWithR25sSheet(t *testing.T) {
	assert.Equal(t, "mummy_king", string(components.MonsterArchetypeMummyKing), "the client's MONSTER_LOOKS key")
	sheet, ok := monsterSheets[components.MonsterArchetypeMummyKing]
	require.True(t, ok)
	assert.Zero(t, sheet.HP, "HP never authored")
	assert.Zero(t, sheet.Damage, "damage never authored")
	assert.Equal(t, 1.5, MummyKingDamageMultiplier)
	assert.Equal(t, MummyKingDamageMultiplier, sheet.DamageMultiplier)
	assert.Equal(t, components.MonsterAbility{
		Kind: components.MonsterAbilityWakeCourt, Shape: components.AbilityCall, WindUp: 1.0,
	}, sheet.Ability)
	assert.Equal(t, 28, killExperienceBase[components.MonsterArchetypeMummyKing], "the mummy's base")

	king := FieldBoss{At: FieldPoint{X: 900, Y: 500}, Creature: components.MonsterArchetypeMummyKing, Name: "Sethra the Veiled", Level: 20}
	m := CreateMonsterEntity(ecs.NewEntityManager(), bossMonster(TombVeiledQueen(), &king))
	monster := monsterOf(m)
	assert.True(t, monster.Boss)
	assert.True(t, monster.Champion)
	assert.False(t, monster.Elite)
	assert.Equal(t, "Sethra the Veiled", monster.Name)
	assert.Equal(t, 20, monster.Level)
	assert.Equal(t, 2.52, monster.AttackInterval)
	assert.Equal(t, 0.98, monster.WindUp)
	assert.Equal(t, 70.0, monster.AttackRange)
	assert.Equal(t, 300.0, monster.AggroRadius)
	assert.Equal(t, components.MonsterAbilityWakeCourt, monster.Ability.Kind)
	vc, ok := m.GetComponent(ecs.ComponentTypeVelocity)
	require.True(t, ok)
	assert.Equal(t, 90*constants.PaceScale, vc.(*components.VelocityComponent).Speed)

	demon := monsterSheets[components.MonsterArchetypeDemon].statsAt(20)
	mitigation := 1 + MonsterMitigationGrowth*19
	champion := func(v int) int {
		return int(math.Round(float64(int(math.Round(float64(v)*mitigation))) * ChampionMitigationMultiplier))
	}
	factor := func(v int) int { return int(math.Round(float64(v) * TombVeiledQueen().StatFactor)) }
	assert.Equal(t, monsterStats{
		HP:              factor(demon.HP),
		Damage:          int(math.Round(float64(factor(demon.Damage)) * MummyKingDamageMultiplier)),
		Defense:         factor(champion(14)),
		MagicResistance: factor(champion(10)),
	}, statsOf(t, m), "the Demon's HP and damage at level 20; its own defense and MR, champion-scaled; then the tomb's factor; then the king's damage multiplier")
}

// OR2: no archetype but the mummy-king carries a damage multiplier, so no
// other field boss's damage changes.
func TestDamageMultiplier_OnlyTheMummyKingCarriesOne(t *testing.T) {
	for archetype, sheet := range monsterSheets {
		if archetype == components.MonsterArchetypeMummyKing {
			continue
		}
		assert.Zero(t, sheet.DamageMultiplier, "%s carries no damage multiplier", archetype)
	}
}
