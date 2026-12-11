package game

import (
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/google/uuid"
)

/**
* reportTalk is a member's report that they talked to an NPC about a quest
* (pressed a quest's talk row on its dialogue, FS-VHYYH §G R55), judged
* on the world's own loop as an intent: when the NPC stands in this world
* within talk range of the member's body, it is stated to the fact outlet as
* npc_talked, naming the NPC, as the character the member is seated as. A
* report failing either check is dropped, and nothing answers it either way
* (FS-VHYYH §B R14). A run records no NPC, so a report there is always
* dropped; the hub and the fields state it (§G R56).
*
* Called with neither the world's lock nor the server's held, so a consumer
* may call back into either (ADR-0122 Decision 6).
**/
func (s *Session) reportTalk(memberID uuid.UUID, npcID string) {
	outlet := s.facts
	if outlet == nil {
		return
	}
	if !s.InTalkRange(memberID, npcID) {
		slog.Debug("Talk report dropped: no such NPC within talk range here",
			"session_id", s.ID, "member_id", memberID, "npc_id", npcID)
		return
	}
	characterID, here := s.characterHere(memberID)
	if !here {
		slog.Debug("Talk report dropped: the member has no body here",
			"session_id", s.ID, "member_id", memberID, "npc_id", npcID)
		return
	}
	outlet.Publish(facts.Fact{
		Kind:        facts.KindNPCTalked,
		MemberID:    memberID,
		CharacterID: characterID,
		Attributes:  map[string]string{facts.AttrNPC: npcID},
		Count:       1,
	})
}
