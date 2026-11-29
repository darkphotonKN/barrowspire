package types_test

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	matchqueue "github.com/darkphotonKN/barrowspire-server/game-service/internal/match_queue"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/matchmaker"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/testutil"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
)

// chosenOrc is a character in play carrying every creation choice and a bonus.
func chosenOrc() types.CharacterInPlay {
	return types.CharacterInPlay{
		ID: uuid.New(), Name: "Grask", Class: "warrior", Level: 4, Experience: 1200,
		Race: "orc", Gender: "female",
		Appearance: types.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 1},
		RaceBonus:  types.RaceBonus{Strength: 3, Vitality: 2},
	}
}

// The queue entry and a handoff serialize the character in play whole, so its
// race, gender, appearance and bonus arrive with it and neither carrier changes
// (FS-KHVYR R20, R35). The queue's Lua decodes and re-encodes the character, so
// it is run for real.
func TestCharacterInPlay_CarriedWholeByTheQueueAndTheHandoff(t *testing.T) {
	t.Run("the queue entry", func(t *testing.T) {
		client, _ := testutil.NewRedis(t)
		queue := matchqueue.NewRedis(client)
		ctx := context.Background()
		orc := chosenOrc()

		require.NoError(t, queue.MarkPodAlive(ctx, "pod-a"))
		require.NoError(t, queue.QueuePlayer(ctx, "p1", "pod-a", orc))
		matched, err := queue.Matchmake(ctx, matchmaker.MatchCriteria{MatchSize: 1})

		require.NoError(t, err)
		require.Len(t, matched, 1)
		assert.Equal(t, orc, matched[0].Character)
	})

	t.Run("the handoff", func(t *testing.T) {
		orc := chosenOrc()
		raw, err := json.Marshal(matchmaker.MatchStart{
			Step:    matchmaker.MatchStepHandoff,
			Players: []matchmaker.MatchStartPlayer{{ID: uuid.New(), Pod: "pod-a", Character: orc}},
		})
		require.NoError(t, err)

		var arrived matchmaker.MatchStart
		require.NoError(t, json.Unmarshal(raw, &arrived))
		require.Len(t, arrived.Players, 1)
		assert.Equal(t, orc, arrived.Players[0].Character)
	})
}

// The wire names of the choices, as another pod on this code decodes them.
func TestCharacterInPlay_WireForm(t *testing.T) {
	raw, err := json.Marshal(chosenOrc())
	require.NoError(t, err)

	var wire map[string]any
	require.NoError(t, json.Unmarshal(raw, &wire))

	assert.Equal(t, "orc", wire["race"])
	assert.Equal(t, "female", wire["gender"])
	assert.Equal(t, map[string]any{"hairstyle": 2.0, "hair_colour": 3.0, "skin_shade": 1.0}, wire["appearance"])
	assert.Equal(t, map[string]any{"strength": 3.0, "agility": 0.0, "intelligence": 0.0, "vitality": 2.0}, wire["race_bonus"])
}

// A pod on the old code writes the character with no race fields. It decodes to
// no choices and an all-zero bonus, which seats with nothing added (the all-zero
// row of TestAddPlayer_AddsTheRaceBonusOnceAtSeating), and re-encodes unchanged.
// FS-KHVYR R20, R22.
func TestCharacterInPlay_OldFormDecodesToNoRaceAndNoBonus(t *testing.T) {
	old := `{"id":"7b0c3f52-4b8e-4f43-9a51-2a8e2d6c1f10","name":"Grask","class":"warrior","level":4,"experience":1200,"passive_ranks":{"warrior.t2b":1}}`

	var character types.CharacterInPlay
	require.NoError(t, json.Unmarshal([]byte(old), &character))

	assert.Equal(t, "warrior", character.Class)
	assert.Equal(t, 4, character.Level)
	assert.Empty(t, character.Race)
	assert.Empty(t, character.Gender)
	assert.Zero(t, character.Appearance)
	assert.Zero(t, character.RaceBonus)

	again, err := json.Marshal(character)
	require.NoError(t, err)
	assert.JSONEq(t, old, string(again))
}
