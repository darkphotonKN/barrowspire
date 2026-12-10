package game

import (
	"math"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

// npcPosition is where an NPC stood at the end of a tick, and how close a
// body must stand to talk to them.
type npcPosition struct {
	X, Y, Range float64
}

/**
* InTalkRange reports whether the member's body is in this world and no
* further from the NPC npcID than that NPC's talk range (FS-VHYYH §C R21; §B
* R14 reads it too). Measured from this world's own entities as the tick last
* recorded them, never from anything a client sends, and safe from any
* goroutine without the world's lock, as AtGate is. False for a member with
* no body here and for an NPC this world does not have; a run records
* neither, so nobody in a run is in reach of anyone.
**/
func (s *Session) InTalkRange(memberID uuid.UUID, npcID string) bool {
	npcs := s.npcsAt.Load()
	if npcs == nil {
		return false
	}
	npc, here := (*npcs)[npcID]
	if !here {
		return false
	}
	body, measured := s.measuredBody(memberID)
	if !measured {
		return false
	}
	return math.Hypot(body.X-npc.X, body.Y-npc.Y) <= npc.Range
}

// recordNPCs notes where every NPC with an NPC id stands, on the tick, and
// publishes it whole for InTalkRange. A wandering resident moves on the tick,
// so its live transform is read here, on the loop, and nowhere else. Called
// beside recordBodies, and like it never for a run.
func (s *Session) recordNPCs(entities []*ecs.Entity) {
	at := make(map[string]npcPosition)
	for _, entity := range entities {
		npcComp, isNPC := entity.GetComponent(ecs.ComponentTypeNPC)
		if !isNPC {
			continue
		}
		npc := npcComp.(*components.NPCComponent)
		if npc.ID == "" {
			continue
		}
		transformComp, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
		rangeComp, hasRange := entity.GetComponent(ecs.ComponentTypeInteractable)
		if !hasTransform || !hasRange {
			continue
		}
		transform := transformComp.(*components.TransformComponent)
		at[npc.ID] = npcPosition{X: transform.X, Y: transform.Y, Range: rangeComp.(*components.InteractableComponent).Range}
	}
	s.npcsAt.Store(&at)
}
