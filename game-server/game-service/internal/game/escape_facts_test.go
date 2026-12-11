package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R11, R13; ADR-0122 Decision 1. I-VHYYH-6.

// escapedFacts is the run_escaped facts among what the recorder was handed.
func escapedFacts(r *factRecorder) []facts.Fact {
	var escaped []facts.Fact
	for _, fact := range r.got() {
		if fact.Kind == facts.KindRunEscaped {
			escaped = append(escaped, fact)
		}
	}
	return escaped
}

// seatCharacter seats the member as the character and answers their body.
func seatCharacter(t *testing.T, s *Session, character types.CharacterInPlay) (uuid.UUID, *ecs.Entity) {
	t.Helper()
	memberID := uuid.New()
	body, ok := s.EntityManager.GetEntity(s.AddPlayer(memberID, character, ""))
	require.True(t, ok)
	return memberID, body
}

// Of two delvers, the one who escapes is stated to have escaped, as the
// character they are seated as; the one who dies, and the one removed while in
// play, are stated nothing. R13, issue's RED.
func TestSettleEscape_EscapeDeathAndRemoval_OnlyTheEscapeePublishes(t *testing.T) {
	s, _, _ := settlingRun(t)
	recorder := recordFacts(s)
	escapee, _ := seatCharacter(t, s, runWren)
	_, fallen := seatCharacter(t, s, runKaelen)
	dropped, _ := seatCharacter(t, s, runIlsa)

	s.handlePlayerEscape(escapee)
	kill(t, fallen)
	tick(s)
	s.RemovePlayer(dropped.String())

	got := escapedFacts(recorder)
	require.Len(t, got, 1)
	assert.Equal(t, facts.Fact{
		Kind:        facts.KindRunEscaped,
		MemberID:    escapee,
		CharacterID: runWren.ID,
		Count:       1,
	}, got[0], "no attributes (R11)")
}

// A delver settled once is stated to have escaped once, however often the
// escape is reached again and however they leave after it. R13.
func TestSettleEscape_SettledOnce_PublishesOnce(t *testing.T) {
	s, _, _ := settlingRun(t)
	recorder := recordFacts(s)
	escapee, _ := seatCharacter(t, s, runWren)
	seatCharacter(t, s, runKaelen)

	s.handlePlayerEscape(escapee)
	s.handlePlayerEscape(escapee)
	s.RemovePlayer(escapee.String())
	s.endSession()

	assert.Len(t, escapedFacts(recorder), 1)
}

// In a party, each delver who escapes is stated to have escaped, as their own
// character; nobody is credited with another's escape. R13.
func TestSettleEscape_Party_EachEscapeeGetsTheirOwnFact(t *testing.T) {
	s, _, _ := settlingRun(t)
	recorder := recordFacts(s)
	wren, _ := seatCharacter(t, s, runWren)
	kaelen, _ := seatCharacter(t, s, runKaelen)
	seatCharacter(t, s, runIlsa)

	s.handlePlayerEscape(wren)
	s.handlePlayerEscape(kaelen)

	got := escapedFacts(recorder)
	require.Len(t, got, 2)
	assert.Equal(t, map[uuid.UUID]uuid.UUID{
		wren:   runWren.ID,
		kaelen: runKaelen.ID,
	}, creditedTo(got))
}

// The fact is in hand once the escape returns, on the world's own loop, and
// its consumer may call back into the world: the world's lock is not held.
// ADR-0122 Decision 6.
func TestSettleEscape_ConsumerRunsWithoutTheWorldsLock(t *testing.T) {
	s, _, _ := settlingRun(t)
	outlet := facts.NewOutlet()
	var seatedAtFact []uuid.UUID
	outlet.Subscribe(facts.SubscriberFunc(func(facts.Fact) { seatedAtFact = s.GetPlayerIDs() }))
	s.UseFacts(outlet)
	escapee, _ := seatCharacter(t, s, runWren)

	s.handlePlayerEscape(escapee)

	assert.Equal(t, []uuid.UUID{escapee}, seatedAtFact)
}

// A run with no outlet settles the escape as ever, and states nothing.
func TestSettleEscape_NoOutlet_StillSettles(t *testing.T) {
	s, emitter, _ := settlingRun(t)
	escapee, _ := seatCharacter(t, s, runWren)

	require.NotPanics(t, func() { s.handlePlayerEscape(escapee) })
	assert.Equal(t, []string{escapee.String()}, emitter.settledMembers())
}
