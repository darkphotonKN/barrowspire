package components

import (
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

// SentHomeComponent is a delver's sent-home record (FS-544VP §B R14-R15):
// a copy of each item they sent home at the Altar of Transferring Light, as
// it would extract, its entity being gone. Its presence spends the delver's
// one sending for the run. It rides the body like the consumed record
// (PotionComponent.Consumed), across floor changes, kept floors and
// reconnects, and nothing in the world clears it.
type SentHomeComponent struct {
	Items []types.ExtractedItem
}

func (s *SentHomeComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeSentHome
}
