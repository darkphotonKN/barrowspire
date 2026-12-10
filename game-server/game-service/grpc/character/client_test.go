package grpccharacter

import (
	"context"
	"errors"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// The record character-service returns becomes the character in play as is.
func TestToCharacterInPlay_TakesEverythingFromTheRecord(t *testing.T) {
	id := uuid.New()

	character, err := toCharacterInPlay(&pb.Character{
		Id: id.String(), Name: "Wren", Class: "archer", Level: 5, Experience: 640, LevelFloor: 600,
		PassiveRanks: []*pb.PassiveRank{{NodeId: "archer.t2a", Rank: 2}, {NodeId: "archer.r1", Rank: 1}},
	})

	require.NoError(t, err)
	assert.Equal(t, types.CharacterInPlay{ID: id, Name: "Wren", Class: "archer", Level: 5, Experience: 640,
		PassiveRanks: passivetree.Ranks{"archer.t2a": 2, "archer.r1": 1}}, character)
}

// The record's race, gender, appearance and race bonus ride with the character
// in play (FS-KHVYR R20); a record without them is in play with none (R22).
func TestToCharacterInPlay_TakesTheRaceAndAppearance(t *testing.T) {
	character, err := toCharacterInPlay(&pb.Character{
		Id: uuid.NewString(), Class: "warrior", Race: "orc", Gender: "female",
		Appearance: &pb.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 1},
		RaceBonus:  &pb.Attributes{Strength: 3, Agility: 0, Intelligence: 0, Vitality: 2},
	})

	require.NoError(t, err)
	assert.Equal(t, "orc", character.Race)
	assert.Equal(t, "female", character.Gender)
	assert.Equal(t, types.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 1}, character.Appearance)
	assert.Equal(t, types.RaceBonus{Strength: 3, Vitality: 2}, character.RaceBonus)

	bare, err := toCharacterInPlay(&pb.Character{Id: uuid.NewString(), Class: "mage"})
	require.NoError(t, err)
	assert.Equal(t, types.RaceBonus{}, bare.RaceBonus, "no bonus adds nothing")
}

func TestToCharacterInPlay_RefusesARecordWithoutAnID(t *testing.T) {
	_, err := toCharacterInPlay(&pb.Character{Id: "not-a-uuid", Class: "mage"})

	assert.Error(t, err)
}

// A character holding no rank is in play with none, never nil (FS-8RZ51 R14).
func TestToCharacterInPlay_NoRanksIsEmpty(t *testing.T) {
	character, err := toCharacterInPlay(&pb.Character{Id: uuid.NewString(), Class: "mage"})

	require.NoError(t, err)
	assert.Equal(t, passivetree.Ranks{}, character.PassiveRanks)
}

// FS-8RZ51 R13, R21, §Change: Tree v2 V19: a refusal carries the rule's code,
// read back as the spend rule's own refusal; a character not the member's is
// not found; anything else is the service failing to answer.
func TestSpendError_ReadsTheRefusal(t *testing.T) {
	for _, rule := range []*passivetree.Refusal{
		passivetree.ErrUnknownNode, passivetree.ErrRankOutOfOrder, passivetree.ErrMaxRank,
		passivetree.ErrSideTaken, passivetree.ErrNotReachable, passivetree.ErrNoPoints,
	} {
		err := spendError(errcode.Refuse(rule.Code))
		assert.ErrorIs(t, err, rule, "%s", rule.Code)
	}

	// either reason not reachable crosses as the one code, read as neither
	notReachable := spendError(errcode.Refuse(errcode.PassiveTierLocked))
	assert.NotErrorIs(t, notReachable, passivetree.ErrNotLinked)
	assert.NotErrorIs(t, notReachable, passivetree.ErrLevelTooLow)
	assert.ErrorIs(t, spendError(errcode.Refuse(passivetree.ErrNotLinked.Code)), passivetree.ErrNotReachable)

	assert.ErrorIs(t, spendError(status.Error(codes.NotFound, "character")), types.ErrCharacterNotFound)

	for name, cause := range map[string]error{
		"unavailable":      status.Error(codes.Unavailable, "connection refused"),
		"deadline":         context.DeadlineExceeded,
		"another refusal":  errcode.Refuse(errcode.Code("NOT_ENOUGH_GOLD")),
		"invalid argument": status.Error(codes.InvalidArgument, "rank"),
	} {
		err := spendError(cause)
		var refused *passivetree.Refusal
		assert.False(t, errors.As(err, &refused), name)
		assert.NotErrorIs(t, err, types.ErrCharacterNotFound, name)
		assert.Error(t, err, name)
	}
}

// FS-8RZ51 §Change: A reset at the Confessor U6–U8: the answer is taken as
// is, the ranks never nil.
func TestToPassiveReset_TakesTheAnswer(t *testing.T) {
	assert.Equal(t, types.PassiveReset{Applied: true, Cleared: true, Ranks: passivetree.Ranks{}},
		toPassiveReset(&pb.ResetPassiveRanksResponse{Applied: true, Cleared: true}))
	assert.Equal(t, types.PassiveReset{Ranks: passivetree.Ranks{"warrior.r1": 1}},
		toPassiveReset(&pb.ResetPassiveRanksResponse{PassiveRanks: []*pb.PassiveRank{{NodeId: "warrior.r1", Rank: 1}}}))
}

// U15: NotFound and InvalidArgument are a reset that certainly did not land,
// read as types.ErrResetRefused, a definite failure; anything else is the
// service failing to answer, whose outcome is unknown.
func TestResetError_ReadsADefiniteFailure(t *testing.T) {
	for _, code := range []codes.Code{codes.NotFound, codes.InvalidArgument} {
		assert.ErrorIs(t, resetError(status.Error(code, "no")), types.ErrResetRefused, "%s", code)
	}
	for _, code := range []codes.Code{codes.Unavailable, codes.DeadlineExceeded, codes.Internal} {
		err := resetError(status.Error(code, "down"))
		assert.NotErrorIs(t, err, types.ErrResetRefused, "%s", code)
		assert.Equal(t, code, status.Code(err))
	}
	plain := errors.New("context deadline exceeded")
	assert.Equal(t, plain, resetError(plain))
}

// FS-VHYYH §F R42, R43: the answer is taken as is.
func TestToExperienceGrant_TakesTheAnswer(t *testing.T) {
	assert.Equal(t, types.ExperienceGrant{Applied: true, Level: 4, Experience: 950},
		toExperienceGrant(&pb.GrantKeyedExperienceResponse{Applied: true, Level: 4, Experience: 950}))
	assert.Equal(t, types.ExperienceGrant{Level: 1},
		toExperienceGrant(&pb.GrantKeyedExperienceResponse{Level: 1}), "a key already recorded added nothing")
}

// A deleted or not-live character is NotFound, even on a replayed key: read as
// types.ErrCharacterNotFound, final. Anything else is passed on as is, an
// outcome the caller could not learn.
func TestGrantExperienceError_NotFoundIsTheCharacterGone(t *testing.T) {
	assert.ErrorIs(t, grantExperienceError(status.Error(codes.NotFound, "no")), types.ErrCharacterNotFound)
	for _, code := range []codes.Code{codes.InvalidArgument, codes.Unavailable, codes.DeadlineExceeded, codes.Internal} {
		err := grantExperienceError(status.Error(code, "down"))
		assert.NotErrorIs(t, err, types.ErrCharacterNotFound, "%s", code)
		assert.Equal(t, code, status.Code(err))
	}
}
