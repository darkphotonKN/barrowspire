package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
)

// FS-KX24C §C R13–R15. I-KX24C-4.

// addPartyDelvers puts n delvers in play on s's floor: alive, not escaped,
// not left behind.
func addPartyDelvers(s *Session, n int) {
	for range n {
		addDelverBody(s)
	}
}

// addDelverBody is one delver in play on s's floor, its player and health for
// a test to take out of play.
func addDelverBody(s *Session) (*components.PlayerComponent, *components.HealthComponent) {
	body := s.EntityManager.CreateEntity()
	player := components.NewPlayerComponent(uuid.New(), "warrior", "Wren", false)
	health := components.NewHealthComponent(100, 100)
	body.AddComponent(player)
	body.AddComponent(health)
	return player, health
}

// addEncounterNPC is an encounter NPC of kind on s's floor, alive: a captive,
// or an ally once hired.
func addEncounterNPC(s *Session, kind components.EncounterNPCKind, stance components.EncounterStance) {
	npc := s.EntityManager.CreateEntity()
	npc.AddComponent(&components.EncounterNPCComponent{Kind: kind, Stance: stance})
	npc.AddComponent(components.NewHealthComponent(100, 100))
}

// The party bonus is 1 + 0.2 per delver in play past the first, at most +0.4:
// 1.0 solo, 1.2 for two, 1.4 for three, and a fourth does not raise it. An
// escaped, dead or left-behind delver, an ally and a captive never count.
func TestPartyBonus_CountsTheDelversInPlay(t *testing.T) {
	outOfPlay := func(s *Session) {
		p, _ := addDelverBody(s)
		p.Escape = true
		_, h := addDelverBody(s)
		h.CurrentHealth = 0
		p, _ = addDelverBody(s)
		p.LeftBehind = true
		addEncounterNPC(s, components.EncounterNPCPilgrim, components.StanceAlly)
		addEncounterNPC(s, components.EncounterNPCCaptive, components.StanceCaged)
	}
	tests := []struct {
		name   string
		inPlay int
		want   float64
	}{
		{"no delver in play is solo", 0, 1.0},
		{"solo", 1, 1.0},
		{"two in play", 2, 1.2},
		{"three in play", 3, 1.4},
		{"a fourth would not raise it", 4, 1.4},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := &Session{EntityManager: ecs.NewEntityManager()}
			addPartyDelvers(s, tt.inPlay)
			outOfPlay(s)

			assert.InDelta(t, tt.want, s.partyBonus(), 1e-12)
		})
	}
}
