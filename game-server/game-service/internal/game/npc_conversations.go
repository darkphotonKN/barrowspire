package game

import (
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
)

/**
* A wandering resident stops while a player talks to them (FS-29KSH §
* Change: A resident stops while a player talks to them). The client says
* when an NPC's dialogue card opens and closes (npc_conversation); the world
* keeps each open conversation with a wandering resident, one per player,
* and on every tick sets the resident Listening while any is open, turned to
* the player who opened one last. WanderSystem stands a listening resident
* still, their walk kept for after.
*
* A conversation ends on its close, when its player has no body here any
* more (they left the world or dropped), when its player stands past talk
* range and the margin, or once it has run the cap without a close. All of it
* is the loop's own: opens and closes are applied as intents, and the hold is
* settled on the tick, so nothing here takes a lock but to find a body.
**/

// npcConversation is one player's open conversation with a wandering
// resident.
type npcConversation struct {
	npcID  string
	member uuid.UUID
	// age is how long it has run since it was opened, seconds
	age float64
	// order is when it was opened against the others: the resident turns to
	// the highest
	order uint64
	// kept marks it still open on this tick's settling
	kept bool
}

/**
* openConversation is the member's word that a dialogue card opened on the
* NPC npcID, applied on the loop as an intent. It is held only for a
* wandering resident of this world standing within talk range and the margin
* of the member's body; anything else is ignored, as a function NPC or a
* fixed resident needs nothing (R44). An accepted open ends the member's
* conversation with anyone else, and one already open with the same resident
* is opened afresh: it turns them to the member again and counts the cap from
* now. Nothing answers it either way.
**/
func (s *Session) openConversation(member uuid.UUID, npcID string) {
	resident, at, reach, ok := wanderingResidentNamed(s.EntityManager.GetAllEntities(), npcID)
	if !ok {
		slog.Debug("Conversation open ignored: no wandering resident by that id here",
			"session_id", s.ID, "member_id", member, "npc_id", npcID)
		return
	}
	body, here := s.bodyAt(member)
	if !here || math.Hypot(body.X-at.X, body.Y-at.Y) > reach {
		slog.Debug("Conversation open ignored: the member is not within reach",
			"session_id", s.ID, "member_id", member, "npc_id", npcID)
		return
	}

	s.conversationOrder++
	s.conversations = slices.DeleteFunc(s.conversations, func(c *npcConversation) bool { return c.member == member })
	s.conversations = append(s.conversations, &npcConversation{npcID: resident.ID, member: member, order: s.conversationOrder})
	slog.Debug("Conversation opened", "session_id", s.ID, "member_id", member, "npc_id", npcID)
}

// closeConversation is the member's word that the dialogue card on the NPC
// npcID closed, applied on the loop as an intent: their conversation with
// that NPC, if one is open, ends. Nothing answers it. R42, R45.
func (s *Session) closeConversation(member uuid.UUID, npcID string) {
	before := len(s.conversations)
	s.conversations = slices.DeleteFunc(s.conversations, func(c *npcConversation) bool {
		return c.member == member && c.npcID == npcID
	})
	if len(s.conversations) < before {
		slog.Debug("Conversation closed", "session_id", s.ID, "member_id", member, "npc_id", npcID)
	}
}

/**
* holdListeners settles, on the tick and before WanderSystem, which wandering
* residents stand listening: each open conversation ages deltaTime seconds
* and ends past the cap, when its member has no body here, or when they stand
* past talk range and the margin (R45); every wandering resident with one
* still open listens, turned to whoever opened theirs last (R43, R46, R47),
* and every other stops listening. A world with no conversation open, and
* none ending, does nothing.
**/
func (s *Session) holdListeners(deltaTime float64, entities []*ecs.Entity) {
	if len(s.conversations) == 0 && !s.residentsListening {
		return
	}

	for _, c := range s.conversations {
		c.age += deltaTime
		c.kept = false
	}

	listening := false
	for _, entity := range entities {
		npc, at, reach, ok := wanderingResident(entity)
		if !ok {
			continue
		}
		var latest *npcConversation
		var latestBody bodyPosition
		for _, c := range s.conversations {
			if c.npcID != npc.ID {
				continue
			}
			body, ends := s.conversationEnds(c, at, reach)
			if ends != "" {
				slog.Info("Conversation ended without a close", "session_id", s.ID,
					"member_id", c.member, "npc_id", c.npcID, "reason", ends)
				continue
			}
			c.kept = true
			if latest == nil || c.order > latest.order {
				latest, latestBody = c, body
			}
		}

		npc.Listening = latest != nil
		npc.FacingX, npc.FacingY = 0, 0
		if latest == nil {
			continue
		}
		listening = true
		if dx, dy := latestBody.X-at.X, latestBody.Y-at.Y; dx != 0 || dy != 0 {
			length := math.Hypot(dx, dy)
			npc.FacingX, npc.FacingY = dx/length, dy/length
		}
	}
	s.residentsListening = listening

	s.conversations = slices.DeleteFunc(s.conversations, func(c *npcConversation) bool { return !c.kept })
}

// conversationEnds is why the conversation ends on this tick, empty while it
// goes on, and where its member's body stands.
func (s *Session) conversationEnds(c *npcConversation, at *components.TransformComponent, reach float64) (bodyPosition, string) {
	if c.age > constants.NPCConversationCapSeconds {
		return bodyPosition{}, "cap"
	}
	body, here := s.bodyAt(c.member)
	if !here {
		return bodyPosition{}, "left"
	}
	if math.Hypot(body.X-at.X, body.Y-at.Y) > reach {
		return bodyPosition{}, "out_of_reach"
	}
	return body, ""
}

// bodyAt is where the member's body stands in this world now, read live on
// the loop; false for a member with no body here.
func (s *Session) bodyAt(member uuid.UUID) (bodyPosition, bool) {
	s.mu.RLock()
	entityID, seated := s.playerIDToEntitiesID[member]
	s.mu.RUnlock()
	if !seated {
		return bodyPosition{}, false
	}
	body, exists := s.EntityManager.GetEntity(entityID)
	if !exists {
		return bodyPosition{}, false
	}
	transform, hasTransform := body.GetComponent(ecs.ComponentTypeTransform)
	if !hasTransform {
		return bodyPosition{}, false
	}
	at := transform.(*components.TransformComponent)
	return bodyPosition{X: at.X, Y: at.Y}, true
}

// wanderingResidentNamed is the wandering resident with the NPC id among
// entities, as wanderingResident reads it.
func wanderingResidentNamed(entities []*ecs.Entity, npcID string) (*components.NPCComponent, *components.TransformComponent, float64, bool) {
	if npcID == "" {
		return nil, nil, 0, false
	}
	for _, entity := range entities {
		if npc, at, reach, ok := wanderingResident(entity); ok && npc.ID == npcID {
			return npc, at, reach, true
		}
	}
	return nil, nil, 0, false
}

// wanderingResident is entity as a wandering resident with an NPC id: its
// NPC, where it stands, and how far a body may stand from it and still hold
// it in conversation (its talk range and the margin). False for anything
// else, a function NPC or a fixed resident included.
func wanderingResident(entity *ecs.Entity) (*components.NPCComponent, *components.TransformComponent, float64, bool) {
	npcComp, isNPC := entity.GetComponent(ecs.ComponentTypeNPC)
	if !isNPC {
		return nil, nil, 0, false
	}
	npc := npcComp.(*components.NPCComponent)
	if npc.ID == "" || npc.Wander == nil {
		return nil, nil, 0, false
	}
	transformComp, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
	rangeComp, hasRange := entity.GetComponent(ecs.ComponentTypeInteractable)
	if !hasTransform || !hasRange {
		return nil, nil, 0, false
	}
	reach := rangeComp.(*components.InteractableComponent).Range + constants.NPCConversationReachMargin
	return npc, transformComp.(*components.TransformComponent), reach, true
}
