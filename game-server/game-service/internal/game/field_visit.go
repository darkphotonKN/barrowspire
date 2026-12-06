package game

import (
	"fmt"
	"log/slog"
	"math"
	"time"

	pbitems "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* FieldJourney is one player's trip through the linked fields, from leaving the
* hub to leaving the linked fields by whichever way out removes their body
* first: the road home, a disconnect, leave_hub or enter_hub (FS-JMQ16 §C R14,
* R15; ADR-0114). It is what settles, once. The visit it generalises holds the
* rest (FS-X2F2H §F):
*
*   - ID is the journey id, minted at enter_field and carried across every
*     gate: the gear is checked out under it and it is the settlement's
*     session_id (D10).
*   - Field is the field world the journey is in now, and the one it ended in
*     once it has (R15).
*   - ExperienceGained and Deaths are summed over every world crossed;
*     Level, Experience, Equipment, Satchel and ConsumedItemIDs are the body's
*     at the end.
*
* HubGate is the hub gate it left the hub by, where the player comes home to
* from a field with no road home (D20). BeganInDevRoom marks a journey begun in
* the dev test room, which never settles wherever it ends (D21).
*
* wayIn is the body's way in to the world the journey is in now: the arrival
* point it was set down at as it came in, where it rises when it falls (§D R18,
* R19). Each world it enters sets it afresh, and it goes when the body leaves.
**/
type FieldJourney struct {
	FieldVisit
	HubGate        components.GateDestination
	BeganInDevRoom bool
	wayIn          FieldPoint
}

/**
* CarriedBody is a body on its way between two field worlds: taken out of one
* with every item entity it holds and its journey, not yet set down in the
* next. The entities are the very ones the first world held, every component
* as it was (FS-JMQ16 §B R8).
**/
type CarriedBody struct {
	journey FieldJourney
	body    *ecs.Entity
	items   []*ecs.Entity
}

/**
* SeatVisitor builds a fresh body for the member at the field's arrival point,
* as their character in play wearing and carrying the gear the caller checked
* out of items-service under journeyID before taking any lock (FS-X2F2H
* §Requirements 11, 12; FS-18Z5F §C R13), and opens their journey under that id
* with the entry time, the hub gate it left by and the arrival point as its way
* in (FS-18Z5F R14; FS-X2F2H R13; FS-JMQ16 §C R14, §D R18).
*
* Refused in a world that is not a field, for a member who already has a body
* here (a stale enter), and with no loadout: a bare body would clear the stored
* loadout when its journey settles (D27).
**/
func (s *Session) SeatVisitor(memberID uuid.UUID, character types.CharacterInPlay, journeyID uuid.UUID, gear *pbitems.CheckOutRunGearResponse) (FieldJourney, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.worldType != types.WorldTypeField || s.place == nil {
		return FieldJourney{}, fmt.Errorf("seat visitor %s in %s: %w", memberID, s.ID, ErrNotAField)
	}
	if _, alreadyHere := s.playerIDToEntitiesID[memberID]; alreadyHere {
		return FieldJourney{}, fmt.Errorf("seat visitor %s in %s: %w", memberID, s.ID, ErrAlreadyHere)
	}
	if gear.GetLoadout() == nil {
		return FieldJourney{}, fmt.Errorf("seat visitor %s in %s: %w", memberID, s.ID, ErrNoLoadout)
	}

	arrival := s.place.homeArrival()
	s.buildBodyLocked(memberID, character, arrival.X, arrival.Y, gear.GetLoadout(), gear.GetBag())

	journey := FieldJourney{
		FieldVisit: FieldVisit{
			ID:          journeyID,
			Field:       s.place.ID,
			MemberID:    memberID,
			CharacterID: character.ID,
			Username:    character.Name,
			EnteredAt:   time.Now(),
		},
		HubGate:        s.place.HubGate,
		BeganInDevRoom: s.place.ID == FieldDevTestRoom,
		wayIn:          arrival,
	}
	s.journeys[memberID] = journey
	// the character's running lockouts here draw their containers spent
	// (FS-RSRDG §Change: Tomb loot 2026-12-06 TL7)
	s.readLootLockoutsLocked(memberID, character.ID)

	slog.Info("Journey opened", "field", s.place.ID, "journey_id", journey.ID, "member_id", memberID)

	return journey, nil
}

/**
* EndVisit removes the member's body from the field, with every item entity it
* held, and hands back their journey, closed. It is the one step every way out
* of the linked fields takes (leave, disconnect, leave_hub, enter_hub), so
* whichever comes first ends the journey and every other finds nothing: not ok
* (FS-X2F2H §Requirements 15, 49; FS-JMQ16 §C R15).
**/
func (s *Session) EndVisit(memberID uuid.UUID) (FieldJourney, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.endVisitLocked(memberID)
}

/**
* LeaveThroughEntrance ends the member's journey if they may walk out: their
* body is here, standing within the road home's range as the tick last measured
* it, and alive. FS-X2F2H §Requirements 14.
**/
func (s *Session) LeaveThroughEntrance(memberID uuid.UUID) (FieldJourney, error) {
	gate, hasEntrance := s.gateTo(components.GateDestinationHub)

	s.mu.Lock()
	defer s.mu.Unlock()

	entityID, here := s.playerIDToEntitiesID[memberID]
	if !here {
		return FieldJourney{}, fmt.Errorf("leave field %s: %w", s.ID, ErrNotInThisWorld)
	}
	if !hasEntrance {
		return FieldJourney{}, fmt.Errorf("leave field %s: %w", s.ID, ErrNotAtGate)
	}
	if err := s.mayTakeGateLocked(memberID, entityID, gate); err != nil {
		return FieldJourney{}, fmt.Errorf("leave field %s: %w", s.ID, err)
	}

	journey, _ := s.endVisitLocked(memberID)
	return journey, nil
}

/**
* TakeBodyThrough takes the member's body out of this field through its gate to
* destination, with every item entity it holds and its journey, and settles
* nothing: the body is carried to the next world as it is (FS-JMQ16 §B R7, R8;
* ADR-0114), its book's cooldowns and uses and its roll cooldown with it, but
* for a cast in progress and a roll in flight, which end here. Refused, in order, for a member with no body here, a destination
* this world has no gate to, a body away from that gate as the tick last
* measured it, and a fallen body; a refusal leaves the body where it is.
*
* Under the world's lock, as every way out takes the body: whichever of a
* crossing and a way out comes first has it, and the other finds nothing here.
* A monster that was after the body loses it, and whatever the body left here
* stays (R11).
*
* And between this world's ticks, under buildMu: a tick steps its systems over
* a snapshot of the world's entities without the lock, so one in flight could
* still move, hit or fell the body after the next world has it. The caller
* holds no other world's buildMu: one world's at a time, never two.
**/
func (s *Session) TakeBodyThrough(memberID uuid.UUID, destination components.GateDestination) (CarriedBody, error) {
	gate, hasGate := s.gateTo(destination)

	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()

	entityID, here := s.playerIDToEntitiesID[memberID]
	journey, open := s.journeys[memberID]
	if !here || !open {
		return CarriedBody{}, fmt.Errorf("cross from %s: %w", s.ID, ErrNotInThisWorld)
	}
	if !hasGate {
		return CarriedBody{}, fmt.Errorf("cross from %s to %s: %w", s.ID, destination, ErrUnknownGate)
	}
	if err := s.mayTakeGateLocked(memberID, entityID, gate); err != nil {
		return CarriedBody{}, fmt.Errorf("cross from %s to %s: %w", s.ID, destination, err)
	}

	body, exists := s.EntityManager.GetEntity(entityID)
	if !exists {
		return CarriedBody{}, fmt.Errorf("cross from %s: %w", s.ID, ErrNotInThisWorld)
	}
	carried := CarriedBody{journey: journey, body: body}
	// the book and the roll's cooldown go with the body as the rest of it does;
	// a cast in progress and a roll in flight end with the world they were in
	// (FS-X2CMM, FS-7P736 §Change: Owner review 2026-12-06)
	systems.BreakCast(body)
	body.RemoveComponent(ecs.ComponentTypeRoll)
	for _, itemID := range heldItems(body) {
		if item, ok := s.EntityManager.GetEntity(itemID); ok {
			carried.items = append(carried.items, item)
			s.EntityManager.RemoveEntity(itemID)
		}
	}
	s.removePlayerLocked(memberID)
	delete(s.journeys, memberID)

	slog.Info("Body taken across a gate", "field", journey.Field, "to", destination, "journey_id", journey.ID, "member_id", memberID)

	return carried, nil
}

/**
* AdoptBody sets a body carried from the field world from down in this one, at
* the arrival point of this world's gate back to from (FS-JMQ16 §B R8, D18), as
* the same entities with every component as it was but where it stands, and
* standing still. Its journey goes on here, with that arrival point its way in
* (§D R18), and is handed back.
*
* It never refuses: a crossing never fails half-way (R10). A member has one
* body on a pod, so one already here is a stale one, and is taken out first.
*
* Between this world's ticks, under buildMu, as TakeBodyThrough is: no tick
* steps the world while the body goes in and is set down. The caller holds no
* other world's buildMu.
**/
func (s *Session) AdoptBody(carried CarriedBody, from FieldID) FieldJourney {
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	s.mu.Lock()
	defer s.mu.Unlock()

	memberID := carried.journey.MemberID
	if _, stale := s.playerIDToEntitiesID[memberID]; stale {
		dropped := s.journeys[memberID]
		slog.Warn("A stale body stood where a carried one arrives, taking it out and dropping its journey",
			"session_id", s.ID, "member_id", memberID, "dropped_journey_id", dropped.ID)
		s.removeBodyLocked(memberID)
	}

	arrival := s.arrivalFromLocked(from)
	if tc, ok := carried.body.GetComponent(ecs.ComponentTypeTransform); ok {
		tc.(*components.TransformComponent).X = arrival.X
		tc.(*components.TransformComponent).Y = arrival.Y
	}
	if vc, ok := carried.body.GetComponent(ecs.ComponentTypeVelocity); ok {
		vc.(*components.VelocityComponent).VX = 0
		vc.(*components.VelocityComponent).VY = 0
	}

	for _, item := range carried.items {
		s.EntityManager.AdoptEntity(item)
	}
	s.EntityManager.AdoptEntity(carried.body)
	s.playerIDToEntitiesID[memberID] = carried.body.ID
	s.playerEntityIDToPlayerID[carried.body.ID] = memberID

	journey := carried.journey
	if s.place != nil {
		journey.Field = s.place.ID
	}
	journey.wayIn = arrival
	s.journeys[memberID] = journey
	// the character's running lockouts here draw their containers spent
	// (FS-RSRDG §Change: Tomb loot 2026-12-06 TL7)
	s.readLootLockoutsLocked(memberID, journey.CharacterID)

	slog.Info("Body set down across a gate", "field", journey.Field, "from", from, "journey_id", journey.ID, "member_id", memberID)

	return journey
}

// arrivalFromLocked is where a body coming in from the field world from is set
// down: the arrival point of this world's gate back to it, else where an
// entrant from the hub is. Callers hold the world's lock.
func (s *Session) arrivalFromLocked(from FieldID) FieldPoint {
	if s.place == nil {
		return FieldPoint{}
	}
	if gateBack, ok := s.place.GateTo(FieldGateTo(from)); ok {
		return gateBack.Arrival
	}
	return s.place.homeArrival()
}

// wayInOf is the way in of the body with this entity id, and false for a body
// with no journey here: the field respawn's lookup (FS-JMQ16 §D R19). It takes
// the world's lock, so its caller holds none.
func (s *Session) wayInOf(entityID uuid.UUID) (x, y float64, ok bool) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	journey, open := s.journeys[s.playerEntityIDToPlayerID[entityID]]
	return journey.wayIn.X, journey.wayIn.Y, open
}

// mayTakeGateLocked is whether the member's body may take gate: within its
// range as the tick last measured it, and alive. Callers hold the world's lock.
func (s *Session) mayTakeGateLocked(memberID, entityID uuid.UUID, gate gateAt) error {
	body, measured := s.measuredBody(memberID)
	if !measured || math.Hypot(body.X-gate.X, body.Y-gate.Y) > gate.Range {
		return ErrNotAtGate
	}
	if entity, ok := s.EntityManager.GetEntity(entityID); ok && !systems.InPlay(entity) {
		return ErrFallen
	}
	return nil
}

// endVisitLocked is EndVisit's body. Callers hold the world's lock.
func (s *Session) endVisitLocked(memberID uuid.UUID) (FieldJourney, bool) {
	journey, open := s.journeys[memberID]
	entityID, here := s.playerIDToEntitiesID[memberID]
	if !open || !here {
		return FieldJourney{}, false
	}

	if entity, ok := s.EntityManager.GetEntity(entityID); ok {
		if sc, hasStats := entity.GetComponent(ecs.ComponentTypeStats); hasStats {
			stats := sc.(*components.StatsComponent)
			journey.Level = stats.Level
			journey.Experience = int64(stats.Experience)
		}
		journey.Equipment, journey.Satchel = s.gearOf(entity)
		journey.ConsumedItemIDs = consumedItemIDsOf(entity)
	}

	s.removeBodyLocked(memberID)
	delete(s.journeys, memberID)
	journey.LeftAt = time.Now()

	slog.Info("Journey ended", "field", journey.Field, "journey_id", journey.ID, "member_id", memberID)

	return journey, true
}

// removeBodyLocked takes the member's body out of this world with every item
// entity it holds. Callers hold the world's lock.
func (s *Session) removeBodyLocked(memberID uuid.UUID) {
	if entity, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[memberID]); ok {
		for _, itemID := range heldItems(entity) {
			s.EntityManager.RemoveEntity(itemID)
		}
	}
	s.removePlayerLocked(memberID)
}

// gearOf is what the body wears, slot by slot, and carries in its satchel, as
// the run's end extracts it (FS-X2F2H §Requirements 38). Callers hold the
// world's lock.
func (s *Session) gearOf(body *ecs.Entity) (types.ExtractedEquipment, []*types.ExtractedItem) {
	items := make(map[uuid.UUID]*components.ItemComponent)
	for _, itemID := range heldItems(body) {
		entity, ok := s.EntityManager.GetEntity(itemID)
		if !ok {
			continue
		}
		if ic, isItem := entity.GetComponent(ecs.ComponentTypeItem); isItem {
			items[itemID] = ic.(*components.ItemComponent)
		}
	}

	equipment := types.ExtractedEquipment{}
	if ec, ok := body.GetComponent(ecs.ComponentTypeEquipment); ok {
		equipment = extractedEquipmentOf(items, ec.(*components.EquipmentComponent))
	}

	satchel := []*types.ExtractedItem{}
	if lc, ok := body.GetComponent(ecs.ComponentTypeItemIDList); ok {
		for _, itemID := range lc.(*components.ItemIDListComponent).ItemIDs {
			if item, ok := items[itemID]; ok {
				satchel = append(satchel, extractedItemFrom(item))
			}
		}
	}

	return equipment, satchel
}

// heldItems is every item entity a body holds: what it wears and what it
// carries.
func heldItems(body *ecs.Entity) []uuid.UUID {
	var held []uuid.UUID
	if ec, ok := body.GetComponent(ecs.ComponentTypeEquipment); ok {
		held = append(held, systems.WornIDs(ec.(*components.EquipmentComponent))...)
	}
	if lc, ok := body.GetComponent(ecs.ComponentTypeItemIDList); ok {
		held = append(held, lc.(*components.ItemIDListComponent).ItemIDs...)
	}
	return held
}
