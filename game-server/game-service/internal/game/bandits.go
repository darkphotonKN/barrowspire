package game

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/components"

// BanditLooks is each bandit archetype's art variants, the hostile-human
// looks a spawn wears (FS-W7RM2 §D R15). Their sheets, XP and drop rows are
// monster tuning's.
var BanditLooks = map[components.MonsterArchetype][]string{
	components.MonsterArchetypeBanditCutthroat: {"bandit_cutthroat_a", "bandit_cutthroat_b"},
	components.MonsterArchetypeBanditArcher:    {"bandit_archer_a", "bandit_archer_b"},
	components.MonsterArchetypeBanditBrute:     {"bandit_brute_a"},
}

/**
* fieldLook is the look a field spawn of the archetype wears, drawn from the
* spawn source at each spawn and respawn: one of its BanditLooks, or none for
* an archetype with no list, which draws nothing, so every other creature's
* rolls are unchanged.
**/
func fieldLook(rng populationRand, archetype components.MonsterArchetype) string {
	looks := BanditLooks[archetype]
	if len(looks) == 0 {
		return ""
	}
	return looks[rng.IntN(len(looks))]
}
