package types

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// A client can put anything on the socket. ParsePayload runs inside the session's
// message loop, which has no recover(), so a panic here takes the whole process
// down, and every concurrent world with it.
func TestParsePayload_MalformedPayload_ErrorsWithoutPanicking(t *testing.T) {
	tests := []struct {
		name    string
		action  constants.Action
		payload map[string]interface{}
	}{
		{"move, empty payload", constants.ActionMove, map[string]interface{}{}},
		{"move, no velocity", constants.ActionMove, map[string]interface{}{"vx": 1.0}},
		{"move, velocity as string", constants.ActionMove, map[string]interface{}{"vx": "1", "vy": "2"}},
		{"interact, empty payload", constants.ActionInteract, map[string]interface{}{}},
		{"interact, entity_id as number", constants.ActionInteract, map[string]interface{}{"entity_id": 7.0}},
		// a take names its part of the container's currency, gold or the gem
		// (FS-T60CR §B R8)
		{"interact, currency as number", constants.ActionInteract, map[string]interface{}{"entity_id": "pile-1", "currency": 7.0}},
		{"interact, currency neither gold nor gem", constants.ActionInteract, map[string]interface{}{"entity_id": "pile-1", "currency": "silver"}},
		// an offering names the item sent home by its entity id (FS-544VP §B R10)
		{"interact, item_id as number", constants.ActionInteract, map[string]interface{}{"entity_id": "altar-1", "item_id": 7.0}},
		{"interact, item_id not an id", constants.ActionInteract, map[string]interface{}{"entity_id": "altar-1", "item_id": "the sword"}},
		{"attack, empty payload", constants.ActionAttack, map[string]interface{}{}},
		{"attack, enemy_entity_id as number", constants.ActionAttack, map[string]interface{}{"enemy_entity_id": 7.0}},
		{"equip, empty payload", constants.ActionEquip, map[string]interface{}{}},
		{"equip, item_entity_id as number", constants.ActionEquip, map[string]interface{}{"item_entity_id": 7.0}},
		{"unequip, empty payload", constants.ActionUnequip, map[string]interface{}{}},
		{"use_item, empty payload", constants.ActionUseItem, map[string]interface{}{}},
		{"use_item, item_entity_id as number", constants.ActionUseItem, map[string]interface{}{"item_entity_id": 7.0}},
		{"destroy_item, empty payload", constants.ActionDestroyItem, map[string]interface{}{}},
		{"destroy_item, item_entity_id as number", constants.ActionDestroyItem, map[string]interface{}{"item_entity_id": 7.0}},
		{"buy, empty payload", constants.ActionBuy, map[string]interface{}{}},
		{"buy, no ware", constants.ActionBuy, map[string]interface{}{"merchant_id": "m-1"}},
		{"buy, ware as number", constants.ActionBuy, map[string]interface{}{"merchant_id": "m-1", "ware": 7.0}},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := &Message{Action: string(tt.action), Payload: tt.payload}

			assert.NotPanics(t, func() {
				_, err := m.ParsePayload()
				assert.Error(t, err, "malformed payload must be rejected, not accepted")
			})
		})
	}
}

// The hardening must not over-reject: every action a client legitimately sends
// still parses. No payload names its sender: who acts is the connection's
// player, which the message hub hands the world beside the message (FS-29KSH
// §Change: The acting player is the connection's, R38; ADR-0079).
func TestParsePayload_ValidPayload_Parses(t *testing.T) {
	tests := []struct {
		name    string
		action  constants.Action
		payload map[string]interface{}
		assert  func(t *testing.T, parsed interface{})
	}{
		{
			name:    "move",
			action:  constants.ActionMove,
			payload: map[string]interface{}{"vx": 1.5, "vy": -2.5},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerSessionMovePayload)
				assert.Equal(t, 1.5, p.Vx)
				assert.Equal(t, -2.5, p.Vy)
			},
		},
		{
			name:    "interact",
			action:  constants.ActionInteract,
			payload: map[string]interface{}{"entity_id": "door-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerSessionInteractPayload)
				assert.Equal(t, "door-1", p.EntityID)
				assert.Empty(t, p.Currency, "a plain interact takes no currency")
				assert.Equal(t, uuid.Nil, p.ItemID, "and names no item")
			},
		},
		{
			name:    "interact, a take of the gold",
			action:  constants.ActionInteract,
			payload: map[string]interface{}{"entity_id": "pile-1", "currency": "gold"},
			assert: func(t *testing.T, parsed interface{}) {
				assert.Equal(t, PlayerSessionInteractPayload{EntityID: "pile-1", Currency: CurrencyPartGold}, parsed)
			},
		},
		{
			name:    "interact, a take of the gem",
			action:  constants.ActionInteract,
			payload: map[string]interface{}{"entity_id": "pile-1", "currency": "gem"},
			assert: func(t *testing.T, parsed interface{}) {
				assert.Equal(t, PlayerSessionInteractPayload{EntityID: "pile-1", Currency: CurrencyPartGem}, parsed)
			},
		},
		{
			// FS-544VP §B R10
			name:    "interact, an offering names the item",
			action:  constants.ActionInteract,
			payload: map[string]interface{}{"entity_id": "altar-1", "item_id": "6f1c2a52-3d0e-4c39-9d1e-2b8f4a7c9e10"},
			assert: func(t *testing.T, parsed interface{}) {
				assert.Equal(t, PlayerSessionInteractPayload{EntityID: "altar-1", ItemID: uuid.MustParse("6f1c2a52-3d0e-4c39-9d1e-2b8f4a7c9e10")}, parsed)
			},
		},
		{
			name:    "attack",
			action:  constants.ActionAttack,
			payload: map[string]interface{}{"enemy_entity_id": "wight-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerSectionAttackPayload)
				assert.Equal(t, "wight-1", p.EnemyEntityID)
			},
		},
		{
			name:    "equip",
			action:  constants.ActionEquip,
			payload: map[string]interface{}{"item_entity_id": "blade-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerEquipPayload)
				assert.Equal(t, "blade-1", p.ItemEntityID)
			},
		},
		{
			name:    "unequip",
			action:  constants.ActionUnequip,
			payload: map[string]interface{}{"item_entity_id": "blade-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerEquipPayload)
				assert.Equal(t, "blade-1", p.ItemEntityID)
			},
		},
		{
			// FS-9JV5K §D R17
			name:    "use_item",
			action:  constants.ActionUseItem,
			payload: map[string]interface{}{"item_entity_id": "antidote-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerUseItemPayload)
				assert.Equal(t, "antidote-1", p.ItemEntityID)
			},
		},
		{
			// FS-DQ0VV §E R32
			name:    "destroy_item",
			action:  constants.ActionDestroyItem,
			payload: map[string]interface{}{"item_entity_id": "helm-1"},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerDestroyItemPayload)
				assert.Equal(t, "helm-1", p.ItemEntityID)
			},
		},
		{
			// Skill fields stay optional, as they were before this change.
			name:    "cast_skill with no fields",
			action:  constants.ActionCastSkill,
			payload: map[string]interface{}{},
			assert: func(t *testing.T, parsed interface{}) {
				p := parsed.(PlayerCastSkillPayload)
				assert.Empty(t, p.SkillID)
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			m := &Message{Action: string(tt.action), Payload: tt.payload}

			parsed, err := m.ParsePayload()

			require.NoError(t, err)
			tt.assert(t, parsed)
		})
	}
}

// A payload that still carries session_id (an old client, or a crafted one)
// parses fine and the field is simply ignored. It is not part of the contract.
func TestParsePayload_IgnoresSessionIDIfSent(t *testing.T) {
	m := &Message{
		Action: string(constants.ActionMove),
		Payload: map[string]interface{}{
			"session_id": "not-even-a-uuid",
			"vx":         0.0,
			"vy":         0.0,
		},
	}

	parsed, err := m.ParsePayload()

	require.NoError(t, err)
	assert.IsType(t, PlayerSessionMovePayload{}, parsed)
}

// face is no action: nothing about facing goes up, so it parses as any
// unknown action does. FS-JS7C8 §E R47.
func TestParsePayload_Face_IsAnUnknownAction(t *testing.T) {
	m := &Message{Action: "face", Payload: map[string]interface{}{"player_id": "5f9d1a3e-0000-4000-8000-000000000001", "facing": "nw"}}

	parsed, err := m.ParsePayload()

	require.ErrorIs(t, err, ErrInvalidPayload)
	assert.Nil(t, parsed)
}

// A payload that still carries player_id (an older client, or one naming
// somebody else) parses exactly as one without it: the field is not read and
// the parsed payload has nowhere to hold it. FS-29KSH §Change: The acting
// player is the connection's, R38.
func TestParsePayload_IgnoresPlayerIDIfSent(t *testing.T) {
	tests := []struct {
		action constants.Action
		fields map[string]interface{}
		want   interface{}
	}{
		{constants.ActionMove, map[string]interface{}{"vx": 1.0, "vy": 0.0}, PlayerSessionMovePayload{Vx: 1.0, Vy: 0.0}},
		{constants.ActionInteract, map[string]interface{}{"entity_id": "door-1"}, PlayerSessionInteractPayload{EntityID: "door-1"}},
		{constants.ActionAttack, map[string]interface{}{"enemy_entity_id": "wight-1"}, PlayerSectionAttackPayload{EnemyEntityID: "wight-1"}},
		{constants.ActionEquip, map[string]interface{}{"item_entity_id": "blade-1"}, PlayerEquipPayload{ItemEntityID: "blade-1"}},
		{constants.ActionUnequip, map[string]interface{}{"item_entity_id": "blade-1"}, PlayerEquipPayload{ItemEntityID: "blade-1"}},
		{constants.ActionCastSkill, map[string]interface{}{"skill_id": "dash"}, PlayerCastSkillPayload{SkillID: "dash"}},
		{constants.ActionUseItem, map[string]interface{}{"item_entity_id": "antidote-1"}, PlayerUseItemPayload{ItemEntityID: "antidote-1"}},
		{constants.ActionDestroyItem, map[string]interface{}{"item_entity_id": "helm-1"}, PlayerDestroyItemPayload{ItemEntityID: "helm-1"}},
		{constants.ActionBuy, map[string]interface{}{"merchant_id": "m-1", "ware": "antidote"}, PlayerBuyPayload{MerchantID: "m-1", Ware: "antidote"}},
	}

	for _, tt := range tests {
		for _, playerID := range []interface{}{"5f9d1a3e-0000-4000-8000-000000000001", "not-a-uuid", 42.0} {
			payload := map[string]interface{}{"player_id": playerID}
			for key, value := range tt.fields {
				payload[key] = value
			}
			m := &Message{Action: string(tt.action), Payload: payload}

			parsed, err := m.ParsePayload()

			require.NoError(t, err, "%s with player_id %v", tt.action, playerID)
			assert.Equal(t, tt.want, parsed, "%s with player_id %v", tt.action, playerID)
		}
	}
}
