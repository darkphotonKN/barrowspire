package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-310T5 §F R30: the keys a floor's party carries, as the takes leave them:
// floor state on a floor-level entity, never a bag item.

// carryStairKey stands a Hidden Key seal whose stair key the party carries;
// broken, the key has turned in its gate.
func carryStairKey(s *Session, broken bool) {
	sc := components.NewSealComponent(components.SealHiddenKey, 1)
	sc.KeyCarried, sc.Broken = true, broken
	s.EntityManager.CreateEntity().AddComponent(sc)
}

// carryReliquaryKey stands a reliquary whose key the party carries.
func carryReliquaryKey(s *Session) {
	s.EntityManager.CreateEntity().AddComponent(&components.ChallengeComponent{Kind: components.ChallengeReliquary, KeyCarried: true})
}

// carryCageKey stands a Captives encounter whose cage key the party carries.
func carryCageKey(s *Session) {
	e := s.EntityManager.CreateEntity()
	e.AddComponent(&components.EncounterComponent{Kind: components.EncounterCaptives})
	e.AddComponent(&components.CaptivesComponent{KeyCarried: true})
}

func carryAllKeys(s *Session) {
	carryStairKey(s, false)
	carryReliquaryKey(s)
	carryCageKey(s)
}

// keysSent counts the key flags the state sends for the floor.
func keysSent(state *types.ClientGameState) int {
	n := 0
	for _, carried := range []bool{state.Seal != nil && state.Seal.KeyCarried, state.ReliquaryKeyCarried, state.CageKeyCarried} {
		if carried {
			n++
		}
	}
	return n
}

// The count is one per key the party carries on the floor, and always the
// count of the key flags the state sends for it. R30.
func TestCarriedKeys_CountsWhatTheStateSends(t *testing.T) {
	tests := []struct {
		name  string
		carry func(*Session)
		want  int
	}{
		{"no key", func(*Session) {}, 0},
		{"the stair key", func(s *Session) { carryStairKey(s, false) }, 1},
		{"a broken seal's key counts none", func(s *Session) { carryStairKey(s, true) }, 0},
		{"the reliquary key", carryReliquaryKey, 1},
		{"the cage key", carryCageKey, 1},
		{"three keys count three", carryAllKeys, 3},
		{"a reliquary key not taken counts none", func(s *Session) {
			s.EntityManager.CreateEntity().AddComponent(&components.ChallengeComponent{Kind: components.ChallengeReliquary})
		}, 0},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s, _ := equipRun(t, nil)
			tt.carry(s)

			assert.Equal(t, tt.want, s.carriedKeys())
			assert.Equal(t, keysSent(runState(t, s, uuid.New())), s.carriedKeys(), "the count and the flags agree")
		})
	}
}

// A floor's key belongs to its floor: carried on floor 2, it counts toward
// the bag on floor 2, not on floor 3, and again back on floor 2. FS-2A6D8 §E
// R31; AC 16.
func TestCarriedKeys_CountOnlyOnTheirOwnFloor(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	require.NoError(t, s.stepFloor(components.StairsUp))
	carryReliquaryKey(s)
	require.Equal(t, 1, s.carriedKeys(), "carried on floor 2")

	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.Equal(t, 0, s.carriedKeys(), "floor 2's key stays with floor 2")

	require.NoError(t, s.changeFloor(2))
	assert.Equal(t, 1, s.carriedKeys(), "carried again on return")
}
