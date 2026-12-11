package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-VHYYH §B R11 (owner, 2026-12-11, at the browser check): floor_passed.
// I-VHYYH-3.

// floorsPassed is each floor_passed fact recorded, as the member credited
// with it and the floor it names.
func floorsPassed(recorder *factRecorder) []passedFloor {
	var passed []passedFloor
	for _, fact := range recorder.got() {
		if fact.Kind != facts.KindFloorPassed {
			continue
		}
		passed = append(passed, passedFloor{member: fact.MemberID, character: fact.CharacterID, floor: fact.Attributes[facts.AttrFloor], count: fact.Count})
	}
	return passed
}

type passedFloor struct {
	member, character uuid.UUID
	floor             string
	count             int
}

// climbingParty is escapeRun's three-floor run with two more delvers seated:
// Kaelen, who climbs with Wren, and Ilsa, dead on floor 1.
func climbingParty(t *testing.T) (s *Session, wren, kaelen uuid.UUID) {
	t.Helper()
	s, wren = escapeRun(t, 7, 3, 2)
	kaelen = uuid.New()
	s.AddPlayer(kaelen, runKaelen, "")
	ilsa := uuid.New()
	s.AddPlayer(ilsa, runIlsa, "")
	kill(t, delverEntity(t, s, ilsa))
	return s, wren, kaelen
}

// The party's climb up the stairs passes the floor it leaves, for every
// delver who climbs, as the character each is; the dead, left on the floor
// they fell on, pass nothing.
func TestFloorPassed_StairsUp_EveryClimberPassesTheFloorLeft(t *testing.T) {
	s, wren, kaelen := climbingParty(t)
	recorder := recordFacts(s)

	require.NoError(t, s.stepFloor(components.StairsUp))

	assert.ElementsMatch(t, []passedFloor{
		{member: wren, character: uuid.Nil, floor: "1", count: 1},
		{member: kaelen, character: runKaelen.ID, floor: "1", count: 1},
	}, floorsPassed(recorder))

	clearMonsters(s)
	require.NoError(t, s.stepFloor(components.StairsUp))
	assert.Len(t, floorsPassed(recorder), 4, "floor 2 is passed in its turn")
	assert.Equal(t, "2", floorsPassed(recorder)[3].floor)
}

// Going down passes nothing, and climbing back up to a floor the run has
// stood on passes nothing again: backtracking farms nothing (after FS-2A6D8
// §E R26).
func TestFloorPassed_DownAndBackUp_PassesNothingMore(t *testing.T) {
	s, _, _ := climbingParty(t)
	recorder := recordFacts(s)
	climbTo(t, s, 2)
	require.Len(t, floorsPassed(recorder), 2)

	require.NoError(t, s.stepFloor(components.StairsDown))
	require.NoError(t, s.stepFloor(components.StairsUp))

	assert.Len(t, floorsPassed(recorder), 2)
}

// Stepping through the top floor's way out passes the top floor, for that
// delver alone, and is an escape too: both facts are stated.
func TestFloorPassed_WayOut_PassesTheTopFloorAndEscapes(t *testing.T) {
	s, wren, _ := climbingParty(t)
	climbTo(t, s, testSpireHeight)
	recorder := recordFacts(s)
	body := delverEntity(t, s, wren)
	at := transformOf(t, body)
	wayOut := CreateWayOutEntity(s.EntityManager, at.X, at.Y)

	require.NoError(t, s.handleInteract(wren, wayOut.ID))

	assert.Equal(t, []passedFloor{{member: wren, character: uuid.Nil, floor: "3", count: 1}}, floorsPassed(recorder))
	var escaped []uuid.UUID
	for _, fact := range recorder.got() {
		if fact.Kind == facts.KindRunEscaped {
			escaped = append(escaped, fact.MemberID)
		}
	}
	assert.Equal(t, []uuid.UUID{wren}, escaped, "the way out is an escape as ever")
}

// A run with no outlet climbs as ever.
func TestFloorPassed_NoOutlet_ClimbsAsEver(t *testing.T) {
	s, _ := escapeRun(t, 7, 3, 2)
	s.AddPlayer(uuid.New(), types.CharacterInPlay{ID: uuid.New(), Name: "Kaelen", Class: "mage"}, "")

	require.NoError(t, s.stepFloor(components.StairsUp))

	assert.Equal(t, 2, currentFloor(t, s).Depth)
}
