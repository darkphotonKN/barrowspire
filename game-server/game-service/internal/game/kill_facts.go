package game

import (
	"strconv"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

/**
* killFacts is the adapter between combat's kill records and the fact outlet:
* a kill consumer that publishes one monster_killed fact per character the kill
* is credited to. Combat knows nothing of it (FS-VHYYH §B R12, ADR-0122
* Decision 4).
*
* Who is credited follows the world's kill experience, without its amount: in a
* run every delver in play, as KillExperience shares a kill; in a field the
* killer alone, if they have a body here, as fieldKillCredit credits one. A
* kill with no player killer, or a hired ally's, is credited to no one.
*
* Where the kill is follows the world too: a run's is in the Spire, on the
* floor it died on, a field's in that field, on no floor (FS-VHYYH §B R11).
**/
type killFacts struct {
	s *Session
	// field credits the killer alone rather than every delver in play
	field bool
}

func newRunKillFacts(s *Session) *killFacts {
	return &killFacts{s: s}
}

func newFieldKillFacts(s *Session) *killFacts {
	return &killFacts{s: s, field: true}
}

// creditedCharacter is one member's character a kill is credited to.
type creditedCharacter struct {
	memberID, characterID uuid.UUID
}

// ConsumeKill publishes the kill to the world's outlet, on the tick that made
// it. A world with no outlet publishes nothing.
func (k *killFacts) ConsumeKill(record systems.KillRecord) {
	outlet := k.s.facts
	if outlet == nil || record.KillerMemberID == uuid.Nil || record.ByAlly {
		return
	}

	var credited []creditedCharacter
	place := facts.PlaceSpire
	if k.field {
		credited = k.s.fieldKiller(record.KillerMemberID)
		place = string(k.s.FieldID())
	} else {
		credited = delversInPlay(k.s.EntityManager)
	}

	attributes := monsterKilledAttributes(record, place)
	if !k.field {
		attributes[facts.AttrFloor] = strconv.Itoa(record.Floor)
	}
	for _, who := range credited {
		outlet.Publish(facts.Fact{
			Kind:        facts.KindMonsterKilled,
			MemberID:    who.memberID,
			CharacterID: who.characterID,
			Attributes:  attributes,
			Count:       1,
		})
	}
}

// monsterKilledAttributes is a kill record, made in place, as a
// monster_killed fact's attributes (FS-VHYYH §B R11).
func monsterKilledAttributes(record systems.KillRecord, place string) map[string]string {
	return map[string]string{
		facts.AttrPlace:    place,
		facts.AttrMonster:  string(record.Archetype),
		facts.AttrElite:    strconv.FormatBool(record.Elite),
		facts.AttrBoss:     strconv.FormatBool(record.Boss),
		facts.AttrChampion: strconv.FormatBool(record.Champion),
		facts.AttrTopBoss:  strconv.FormatBool(record.TopBoss),
	}
}

// delversInPlay is every delver in play in the run, alive, not escaped and not
// left behind (systems.InPlay), with the character each is seated as.
func delversInPlay(em *ecs.EntityManager) []creditedCharacter {
	var credited []creditedCharacter
	for _, entity := range em.GetAllEntities() {
		if !systems.InPlay(entity) {
			continue
		}
		pc, _ := entity.GetComponent(ecs.ComponentTypePlayer)
		player := pc.(*components.PlayerComponent)
		credited = append(credited, creditedCharacter{memberID: player.MemberID, characterID: player.CharacterID})
	}
	return credited
}

// fieldKiller is the killer's character, if the killer has a body here, alive
// or fallen; nobody if they left before their kill landed.
func (s *Session) fieldKiller(memberID uuid.UUID) []creditedCharacter {
	characterID, here := s.characterHere(memberID)
	if !here {
		return nil
	}
	return []creditedCharacter{{memberID: memberID, characterID: characterID}}
}

// characterHere is the character the member's body here is seated as, alive
// or fallen; false with no body here. Read under the world's lock, which the
// publish that follows does not hold: a consumer may call back into the
// world.
func (s *Session) characterHere(memberID uuid.UUID) (uuid.UUID, bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	entityID, here := s.playerIDToEntitiesID[memberID]
	if !here {
		return uuid.Nil, false
	}
	body, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return uuid.Nil, false
	}
	pc, ok := body.GetComponent(ecs.ComponentTypePlayer)
	if !ok {
		return uuid.Nil, false
	}
	return pc.(*components.PlayerComponent).CharacterID, true
}
