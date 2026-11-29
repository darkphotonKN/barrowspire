package game

import "math"

/*
	The plunder roll's currency buckets (FS-KX24C §A R6–R7, R10): gold, then
	the gem slot, drawn after a source's items. Pure draws on the row given;
	the callers say the floor and the party bonus. A field never calls them
	(§F R22).
*/

// roundingSlack absorbs float error at an exact half (5 × 1.3 is 6.4999…),
// far below any whole-coin step.
const roundingSlack = 1e-9

/**
* rollCurrency is a Spire source's gold and gem on the floor given, its gold
* amount times partyBonus. FS-KX24C §A R6–R7.
*
* Draws, in order: rollGold's, then rollGem's.
**/
func rollCurrency(r lootRand, roll CurrencyRoll, floor int, partyBonus float64) (int, Gem) {
	gold := rollGold(r, roll.Gold, floor, partyBonus)
	return gold, rollGem(r, roll.Gem, floor)
}

/**
* rollGold is a gold bucket's amount: 0 on a miss, else an integer uniform in
* the row's range times the gold floor scale and partyBonus, rounded half up
* once at the end, at least 1. FS-KX24C §A R6.
*
* Draws, in order: the chance, when between 0 and 1; the amount, on a hit.
**/
func rollGold(r lootRand, roll GoldRoll, floor int, partyBonus float64) int {
	if roll.Chance <= 0 {
		return 0
	}
	if roll.Chance < 1 && r.Float64() >= roll.Chance {
		return 0
	}
	amount := roll.Min + r.IntN(max(roll.Max-roll.Min+1, 1))
	scaled := float64(amount) * goldFloorScale(floor) * partyBonus
	return max(1, int(math.Floor(scaled+0.5+roundingSlack)))
}

/**
* rollGem is a gem slot's gem: fulgurite first, from its floor on, then a
* diamond on a miss; at most one. FS-KX24C §A R7.
*
* Draws, in order: the fulgurite chance, when above 0 on this floor; the
* diamond chance, when above 0 and no fulgurite.
**/
func rollGem(r lootRand, roll GemRoll, floor int) Gem {
	if roll.Fulgurite > 0 && floor >= roll.FulguriteMinFloor && r.Float64() < roll.Fulgurite {
		return GemFulgurite
	}
	if roll.Diamond > 0 && r.Float64() < roll.Diamond {
		return GemDiamond
	}
	return GemNone
}
