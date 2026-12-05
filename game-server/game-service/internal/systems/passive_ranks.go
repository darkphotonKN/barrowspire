package systems

import (
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

// PassiveRanks is the passive tree ranks the body holds (FS-8RZ51 R31): what
// the tree's effects, the tree ability's gate (FS-04EEA) and the
// specialization (FS-E1ZDG) read. Empty, never nil, for a body holding none
// or an entity that is no body. Read only: never write the map.
func PassiveRanks(entity *ecs.Entity) passivetree.Ranks {
	pc, ok := entity.GetComponent(ecs.ComponentTypePassiveRanks)
	if !ok {
		return passivetree.Ranks{}
	}
	return pc.(*components.PassiveRanksComponent).Ranks
}

// Level is the body's level in play, from its Stats, 1 when it carries none
// or one below 1: the level its frame shows (the serializer) and a reset's
// log line carries (FS-8RZ51 §Change: A reset at the Confessor U20). No part
// of a reset's price, which is worked out from PassiveRanks (§Change: Reset
// price by points spent P3, P4).
func Level(entity *ecs.Entity) int {
	sc, ok := entity.GetComponent(ecs.ComponentTypeStats)
	if !ok {
		return 1
	}
	return max(sc.(*components.StatsComponent).Level, 1)
}
