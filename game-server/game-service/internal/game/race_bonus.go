package game

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/types"

// withRaceBonus is a class body with the race bonus added to its attributes:
// once, at seating, after the level growth, so it is part of the base and never
// grown with level (FS-KHVYR §D R21). Whatever derives from attributes follows
// from them. An all-zero bonus adds nothing (R22).
func withRaceBonus(class ClassConfig, bonus types.RaceBonus) ClassConfig {
	class.Stats.Strength += bonus.Strength
	class.Stats.Agility += bonus.Agility
	class.Stats.Intelligence += bonus.Intelligence
	class.Stats.Vitality += bonus.Vitality
	return class
}
