package game

import (
	"errors"
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// The destroy_item replies' refusal reasons. FS-DQ0VV §E R32, §F R36.
const (
	// RefusalNotInRun is a destroy in the hub, or by a delver out of play
	// (escaped, left behind, fallen)
	RefusalNotInRun = "not_in_run"
	// RefusalItemNotFound is a destroy of an entity that is not in the
	// delver's bag (unknown, worn, already destroyed)
	RefusalItemNotFound = "item_not_found"
	// RefusalDestroyFailed is a destroy that failed for a reason neither of
	// the others names: answered all the same, so the client's pending
	// destroy never waits on a reply that is not coming
	RefusalDestroyFailed = "destroy_failed"
)

// destroyRefusal is a destroy_item refusal's reason and the line with it.
type destroyRefusal struct{ reason, message string }

// destroyRefusals are the refusals the delver is told of, with their message.
var destroyRefusals = map[error]destroyRefusal{
	systems.ErrUseOutOfPlay: {RefusalNotInRun, "you cannot destroy an item now"},
	systems.ErrUseNotInBag:  {RefusalItemNotFound, "that item is not in your bag"},
}

// destroyRefusalOf is the refusal err stands for, destroy_failed when it is
// none of them. FS-DQ0VV §E R31–R32 (amended 2026-12-02, review S1).
func destroyRefusalOf(err error) destroyRefusal {
	for sentinel, refusal := range destroyRefusals {
		if errors.Is(err, sentinel) {
			return refusal
		}
	}
	return destroyRefusal{RefusalDestroyFailed, "could not destroy that item"}
}

/**
* destroyItem applies a queued destroy_item on the tick: the delver destroys
* an item in their bag for good. A run or a field world, the delver in play;
* the hub, or out of play, is refused not_in_run. A field visit's settlement
* carries the destroyed ids as a run's does (endVisitLocked), so the owner's
* override of FS-DQ0VV §F R36 (2026-12-02) lets a field destroy too. An item
* not in the bag is refused item_not_found, and any other failure
* destroy_failed. Only the actor is replied, on the same action, naming the
* item: { success: true, item_entity_id }, or { success: false, reason,
* item_entity_id, message } with nothing changed. FS-DQ0VV §E R31–R34
* (amended 2026-12-02, review S1).
**/
func (s *Session) destroyItem(playerID, itemID uuid.UUID) {
	if s.worldType != types.WorldTypeRun && s.worldType != types.WorldTypeField {
		s.refuseDestroy(playerID, itemID, destroyRefusal{RefusalNotInRun, "you cannot destroy an item in town"})
		return
	}

	here, err := s.destroyHeldItem(playerID, itemID)
	if !here {
		// the body is gone: its visit or run was settled first, with the item
		return
	}
	if err != nil {
		refusal := destroyRefusalOf(err)
		if refusal.reason == RefusalDestroyFailed {
			slog.Error("destroy_item failed", "session_id", s.ID, "player_id", playerID, "item_entity_id", itemID, "error", err)
		}
		s.refuseDestroy(playerID, itemID, refusal)
		return
	}

	slog.Info("Bag item destroyed", "session_id", s.ID, "player_id", playerID, "item_entity_id", itemID)
	if err := s.sender.SendMessageToPlayer(playerID, types.Message{
		Action:  string(constants.ActionDestroyItem),
		Payload: map[string]interface{}{"success": true, "item_entity_id": itemID.String()},
	}); err != nil {
		slog.Debug("Could not tell the delver their item was destroyed", "player_id", playerID, "error", err)
	}
}

// refuseDestroy replies a destroy_item refusal, naming the item, to the actor
// alone.
func (s *Session) refuseDestroy(playerID, itemID uuid.UUID, refusal destroyRefusal) {
	slog.Debug("Refusing destroy_item", "session_id", s.ID, "player_id", playerID, "reason", refusal.reason)
	s.sendRefusalToPlayer(playerID, string(constants.ActionDestroyItem), refusal.message, refusal.reason,
		map[string]interface{}{"item_entity_id": itemID.String()})
}

/**
* destroyHeldItem destroys the item from the member's bag under the world's
* lock, so a field visit ending on another goroutine (EndVisit, which holds the
* lock while it snapshots the body) sees the destroy whole or not at all: never
* the item out of the bag but not yet recorded, which would release it home.
* False when the member has no body here.
**/
func (s *Session) destroyHeldItem(playerID, itemID uuid.UUID) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	entityID, seated := s.playerIDToEntitiesID[playerID]
	if !seated {
		return false, nil
	}
	delver, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return false, nil
	}
	return true, systems.NewPotionSystem(s.EntityManager).DestroyItem(delver, itemID)
}
