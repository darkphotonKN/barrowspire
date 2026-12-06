package components

import "github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"

// TransferAltarComponent marks the Altar of Transferring Light on its floor
// (FS-544VP §A R1): where a delver sends one unsafe find home. It is never
// spent, so it holds nothing; each delver's one sending rides their body.
// Never the hallowed altar's or the Altar of Consecration's component: they
// share a model, not a kind.
type TransferAltarComponent struct{}

func (a *TransferAltarComponent) Type() ecs.ComponentType {
	return ecs.ComponentTypeTransferAltar
}
