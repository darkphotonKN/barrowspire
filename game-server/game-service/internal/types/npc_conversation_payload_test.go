package types

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-29KSH § Change: A resident stops while a player talks to them, R42.

// A conversation's open or close is the NPC id and which of the two it is,
// and nothing else: whatever else a client adds is dropped at the parse.
func TestParsePayload_NPCConversation_IsTheNPCAndOpenOrClosed(t *testing.T) {
	tests := []struct {
		name  string
		frame string
		want  PlayerNPCConversationPayload
	}{
		{"opened", `{"action":"npc_conversation","payload":{"npc_id":"cottar","open":true}}`, PlayerNPCConversationPayload{NPCID: "cottar", Open: true}},
		{"closed", `{"action":"npc_conversation","payload":{"npc_id":"cottar","open":false}}`, PlayerNPCConversationPayload{NPCID: "cottar"}},
		{"extras dropped", `{"action":"npc_conversation","payload":{"npc_id":"cottar","open":true,"seconds":1e9,"player_id":"x"}}`, PlayerNPCConversationPayload{NPCID: "cottar", Open: true}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var msg Message
			require.NoError(t, json.Unmarshal([]byte(tt.frame), &msg))
			parsed, err := msg.ParsePayload()
			require.NoError(t, err)
			assert.Equal(t, tt.want, parsed)
		})
	}
}

// A payload naming no NPC, an empty or overlong id, or no open flag (or one
// that is not a boolean) is refused at the parse, and the world drops it.
func TestParsePayload_NPCConversation_Malformed_Errors(t *testing.T) {
	tests := []struct {
		name  string
		frame string
	}{
		{"no payload", `{"action":"npc_conversation"}`},
		{"empty payload", `{"action":"npc_conversation","payload":{}}`},
		{"no npc id", `{"action":"npc_conversation","payload":{"open":true}}`},
		{"npc id a number", `{"action":"npc_conversation","payload":{"npc_id":7,"open":true}}`},
		{"empty npc id", `{"action":"npc_conversation","payload":{"npc_id":"","open":true}}`},
		{"overlong npc id", `{"action":"npc_conversation","payload":{"npc_id":"` + strings.Repeat("a", MaxNPCIDLength+1) + `","open":true}}`},
		{"no open flag", `{"action":"npc_conversation","payload":{"npc_id":"cottar"}}`},
		{"open as text", `{"action":"npc_conversation","payload":{"npc_id":"cottar","open":"true"}}`},
		{"open as number", `{"action":"npc_conversation","payload":{"npc_id":"cottar","open":1}}`},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var msg Message
			require.NoError(t, json.Unmarshal([]byte(tt.frame), &msg))
			_, err := msg.ParsePayload()
			assert.ErrorIs(t, err, ErrInvalidPayload)
		})
	}
}
