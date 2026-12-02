package game

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/**
* carriedKeys is how many party keys the floor's party carries: the stair key
* (a Hidden Key seal's, while it is unbroken), the reliquary key and the cage
* key, one each. Each takes a space in every member's bag (FS-310T5 §F R30).
* Read the way the state serializer reads key_carried, reliquary_key_carried
* and cage_key_carried, so the count and the flags never disagree. The hub and
* the fields hold none of these, so their count is 0 (R32). Callers hold the
* world's lock.
**/
func (s *Session) carriedKeys() int {
	var stair, reliquary, cage bool
	for _, e := range s.EntityManager.GetAllEntities() {
		if sc, ok := e.GetComponent(ecs.ComponentTypeSeal); ok {
			seal := sc.(*components.SealComponent)
			stair = stair || (seal.KeyCarried && !seal.Broken)
		}
		if cc, ok := e.GetComponent(ecs.ComponentTypeChallenge); ok {
			challenge := cc.(*components.ChallengeComponent)
			reliquary = reliquary || (challenge.Kind == components.ChallengeReliquary && challenge.KeyCarried)
		}
		if cc, ok := e.GetComponent(ecs.ComponentTypeCaptives); ok {
			cage = cage || cc.(*components.CaptivesComponent).KeyCarried
		}
	}
	n := 0
	for _, carried := range []bool{stair, reliquary, cage} {
		if carried {
			n++
		}
	}
	return n
}
