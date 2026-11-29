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

// An open container sends what currency it still holds, gold as its amount
// and its one gem by name, each key absent when it holds none of it; a
// container holding none, and every shut one, carries no currency key.
// FS-T60CR §F R29a.
func TestFormatStateToClientState_AnOpenContainersHeldCurrency(t *testing.T) {
	tests := []struct {
		name string
		open bool
		held components.RunCurrency
		want any // the currency key's value; nil when absent
	}{
		{"gold and a diamond", true, components.RunCurrency{Gold: 14, Diamonds: 1}, map[string]any{"gold": float64(14), "gem": "diamond"}},
		{"fulgurite alone", true, components.RunCurrency{Fulgurite: 1}, map[string]any{"gem": "fulgurite"}},
		{"gold alone", true, components.RunCurrency{Gold: 3}, map[string]any{"gold": float64(3)}},
		{"nothing held", true, components.RunCurrency{}, nil},
		{"shut, holding gold", false, components.RunCurrency{Gold: 30}, nil},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			me := uuid.New()
			addDelver(em, me, 0, 0, 100)
			chest := addContainer(em, components.ContainerKindChest, 10, 0, tt.open)
			cc, _ := chest.GetComponent(ecs.ComponentTypeContainer)
			cc.(*components.ContainerComponent).Held = tt.held

			_, frame := wireFor(t, em, types.WorldTypeRun, me)

			containers := frame["containers"].([]any)
			require.Len(t, containers, 1)
			sent := containers[0].(map[string]any)
			if tt.want == nil {
				assert.NotContains(t, sent, "currency")
				return
			}
			assert.Equal(t, tt.want, sent["currency"])
		})
	}
}
