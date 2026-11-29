package serializer

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-T60CR §A R1–R3. I-T60CR-3.

// A run's current_player carries the recipient's run currency, zeros present
// when they hold none yet, and the counts their body holds once they do, read
// afresh each frame, so a reconnect's first frame shows the same. The hub and
// a field leave the key out. R1–R3.
func TestFormatStateToClientState_RunCurrencyOnTheRecipientInARun(t *testing.T) {
	em := ecs.NewEntityManager()
	wren := uuid.New()
	body := seatWithResource(em, wren, "warrior", stamina(100, 100), components.AttackDash)

	raw, _ := wireFor(t, em, types.WorldTypeRun, wren)
	assert.Contains(t, raw, `"run_currency":{"gold":0,"diamonds":0,"fulgurite":0}`, "zeros present at seating")

	pouch := components.NewRunCurrencyComponent()
	pouch.Add(components.RunCurrency{Gold: 30, Diamonds: 1, Fulgurite: 2})
	body.AddComponent(pouch)
	_, frame := wireFor(t, em, types.WorldTypeRun, wren)
	me := frame["current_player"].(map[string]any)
	assert.Equal(t, map[string]any{"gold": float64(30), "diamonds": float64(1), "fulgurite": float64(2)}, me["run_currency"])

	for _, world := range []types.WorldType{types.WorldTypeHub, types.WorldTypeField} {
		_, frame := wireFor(t, em, world, wren)
		assert.NotContains(t, frame["current_player"], "run_currency", string(world))
	}
}

// No other_players entry carries run currency, a party member's included. R2.
func TestFormatStateToClientState_RunCurrencyIsTheRecipientsAlone(t *testing.T) {
	w := newPartyWorld()
	frames := w.frameFor(t, types.WorldTypeRun, w.wren)
	require.NotEmpty(t, frames)
	for id, other := range frames {
		assert.NotContains(t, other, "run_currency", id.String())
	}
}
