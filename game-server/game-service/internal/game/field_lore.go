package game

import (
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// ReasonLoreObject is the reply to a reading of a field's lore object; its key
// names the line the client says. FS-6J5F3 §A R4.
const ReasonLoreObject = "lore_object"

// fieldLoreObjectRadius is half the side of the ground a lore object holds
// against anything placed after it (FS-6J5F3 §A R2): a headstone's footprint.
const fieldLoreObjectRadius = 16.0

/**
* FieldLoreObject is a lore object as layout data (FS-6J5F3 §A R1): a key and a
* point. Key is a stable snake_case id, prefixed with its zone by convention,
* unique within its field and never shown to a player; its look and its line
* are the client's, keyed by it.
**/
type FieldLoreObject struct {
	Key string
	At  FieldPoint
}

// standLoreObjects stands one lore piece of kind lore_object per entry, with
// its key, at the lore piece's interact range, colliding with nothing; its
// point is recorded as occupied, so nothing placed later lands on it.
// FS-6J5F3 §A R2.
func (s *Session) standLoreObjects(lore []FieldLoreObject) {
	for _, object := range lore {
		CreateLorePieceEntity(s.EntityManager, LorePieceConfig{
			Kind: components.LoreObject, X: object.At.X, Y: object.At.Y, Key: object.Key,
		})
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(object.At.X, object.At.Y, fieldLoreObjectRadius, fieldLoreObjectRadius))
	}
}

// readLoreObject answers a reading of a lore object in reach, to the reader
// alone: its key, which names the line. It changes nothing. FS-6J5F3 §A R4.
func (s *Session) readLoreObject(playerID uuid.UUID, key string) {
	if err := s.sender.SendMessageToPlayer(playerID, types.Message{
		Action:  string(constants.ActionInteract),
		Payload: map[string]interface{}{"success": true, "reason": ReasonLoreObject, "key": key},
	}); err != nil {
		slog.Debug("Could not answer the lore object's reader", "player_id", playerID, "error", err)
	}
}
