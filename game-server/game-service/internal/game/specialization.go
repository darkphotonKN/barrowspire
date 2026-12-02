package game

import (
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
)

// gainedSpecialization is the pick's one-off changes to the body that has just
// become spec (FS-E1ZDG §B R8), run once from RaisePassiveRanks under the
// world's lock: the Sellsword's parry-charge max (§J R34). The Berserker's max
// HP clamp (§D R17) needs no case here: ApplyPassiveBonus, which
// RaisePassiveRanks runs first, lowers the max and clamps current HP.
func gainedSpecialization(entity *ecs.Entity, spec string) {
	switch spec {
	case passivetree.Sellsword:
		systems.ApplySellswordPool(entity)
	}
}

// lostSpecialization undoes the pick's one-off changes on a body that has just
// stopped being spec, at a reset (FS-8RZ51 §Change: A reset at the Confessor
// U26), run from ReplacePassiveRanks under the world's lock: the Sellsword's
// parry-charge max goes back to the mercenary's, its charges capped there.
// The Berserker's price needs no case here: ApplyPassiveBonus, which
// ReplacePassiveRanks runs first, gives the max back and leaves current HP.
// Every other specialization, and the tree ability, are read from the ranks
// cast by cast, so they go with them.
func lostSpecialization(entity *ecs.Entity, spec string) {
	switch spec {
	case passivetree.Sellsword:
		systems.CapParryCharges(entity, Classes["mercenary"].Resource.Max)
	}
}
