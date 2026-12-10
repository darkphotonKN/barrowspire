// Package grpccharacter reads characters from character-service, the owner of
// a member's characters, their level and experience (FS-BDA7X) and their
// passive tree ranks (FS-8RZ51), spends a passive point there and resets
// them all, and grants a quest's experience once per key (FS-VHYYH §F R42).
package grpccharacter

import (
	"context"
	"fmt"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
	"github.com/darkphotonKN/barrowspire-server/common/discovery"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// Client reads characters, and spends their passive points, over gRPC. It dials once and reuses the connection.
type Client struct {
	conn *grpc.ClientConn
}

// NewClient dials character-service at addr ("host:port"). The dial is lazy:
// nothing connects until the first RPC, so game-service boots with
// character-service absent.
func NewClient(addr string) (*Client, error) {
	conn, err := discovery.Dial(addr)
	if err != nil {
		return nil, fmt.Errorf("dial character service at %s: %w", addr, err)
	}
	return &Client{conn: conn}, nil
}

// Close releases the connection.
func (c *Client) Close() error {
	return c.conn.Close()
}

// GetCharacter reads one of the member's characters as the character in play.
// Another member's, a deleted, and an unknown character are all
// types.ErrCharacterNotFound; any other failure means the service could not
// answer.
func (c *Client) GetCharacter(ctx context.Context, memberID, characterID uuid.UUID) (types.CharacterInPlay, error) {
	character, err := pb.NewCharacterServiceClient(c.conn).GetCharacter(ctx, &pb.GetCharacterRequest{
		MemberId:    memberID.String(),
		CharacterId: characterID.String(),
	})
	if err != nil {
		switch status.Code(err) {
		case codes.NotFound, codes.InvalidArgument:
			return types.CharacterInPlay{}, fmt.Errorf("get character %s: %w", characterID, types.ErrCharacterNotFound)
		default:
			return types.CharacterInPlay{}, fmt.Errorf("get character %s: %w", characterID, err)
		}
	}

	return toCharacterInPlay(character)
}

func toCharacterInPlay(character *pb.Character) (types.CharacterInPlay, error) {
	id, err := uuid.Parse(character.GetId())
	if err != nil {
		return types.CharacterInPlay{}, fmt.Errorf("character service returned id %q: %w", character.GetId(), err)
	}

	return types.CharacterInPlay{
		ID:           id,
		Name:         character.GetName(),
		Class:        character.GetClass(),
		Level:        int(character.GetLevel()),
		Experience:   character.GetExperience(),
		PassiveRanks: ranksOf(character.GetPassiveRanks()),
		Race:         character.GetRace(),
		Gender:       character.GetGender(),
		Appearance:   appearanceOf(character.GetAppearance()),
		RaceBonus:    raceBonusOf(character.GetRaceBonus()),
	}, nil
}

// appearanceOf is the three picks the service sent; all 0 when it sent none.
func appearanceOf(picks *pb.Appearance) types.Appearance {
	return types.Appearance{
		Hairstyle:  int(picks.GetHairstyle()),
		HairColour: int(picks.GetHairColour()),
		SkinShade:  int(picks.GetSkinShade()),
	}
}

// raceBonusOf is the race bonus the service sent; all 0, adding nothing, when it
// sent none (FS-KHVYR R22).
func raceBonusOf(bonus *pb.Attributes) types.RaceBonus {
	return types.RaceBonus{
		Strength:     int(bonus.GetStrength()),
		Agility:      int(bonus.GetAgility()),
		Intelligence: int(bonus.GetIntelligence()),
		Vitality:     int(bonus.GetVitality()),
	}
}

// ranksOf is the held ranks the service sent, by node id; never nil.
func ranksOf(held []*pb.PassiveRank) passivetree.Ranks {
	ranks := make(passivetree.Ranks, len(held))
	for _, r := range held {
		ranks[r.GetNodeId()] = int(r.GetRank())
	}
	return ranks
}

/**
* SpendPassivePoint takes the character to rank of nodeID (FS-8RZ51 R12–R13)
* and answers every rank it holds after: on a new rank and on one already held
* alike (R10). A refusal is the spend rule's own (*passivetree.Refusal, match
* with errors.Is); another member's, a deleted and an unknown character are
* types.ErrCharacterNotFound; anything else means the service could not answer.
**/
func (c *Client) SpendPassivePoint(ctx context.Context, memberID, characterID uuid.UUID, nodeID string, rank int) (passivetree.Ranks, error) {
	res, err := pb.NewCharacterServiceClient(c.conn).SpendPassivePoint(ctx, &pb.SpendPassivePointRequest{
		MemberId:    memberID.String(),
		CharacterId: characterID.String(),
		NodeId:      nodeID,
		Rank:        int32(rank),
	})
	if err != nil {
		return nil, fmt.Errorf("spend %s rank %d for character %s: %w", nodeID, rank, characterID, spendError(err))
	}
	return ranksOf(res.GetPassiveRanks()), nil
}

// spendRefusals is the spend rule's refusals by the code they cross gRPC with
// (FS-8RZ51 §Change: Tree v2 V19). PASSIVE_TIER_LOCKED reads as not reachable
// yet, which of its two reasons the code does not say.
var spendRefusals = func() map[errcode.Code]*passivetree.Refusal {
	byCode := map[errcode.Code]*passivetree.Refusal{}
	for _, rule := range []*passivetree.Refusal{
		passivetree.ErrUnknownNode, passivetree.ErrRankOutOfOrder, passivetree.ErrMaxRank,
		passivetree.ErrSideTaken, passivetree.ErrNotReachable, passivetree.ErrNoPoints,
	} {
		byCode[rule.Code] = rule
	}
	return byCode
}()

// spendError reads what a failed spend means: the rule's refusal by its
// ErrorInfo code, not found, or the service failing to answer.
func spendError(err error) error {
	st, ok := status.FromError(err)
	if !ok {
		return err
	}
	if code, refused := errcode.RefusalReason(st); refused {
		if rule, known := spendRefusals[code]; known {
			return rule
		}
	}
	if st.Code() == codes.NotFound {
		return types.ErrCharacterNotFound
	}
	return err
}

/**
* ResetPassiveRanks unlearns the character's whole passive tree under resetID,
* the caller's idempotency key (FS-8RZ51 §Change: A reset at the Confessor
* U3–U8), and answers what character-service did: applied false for a known
* id, cleared false when nothing was held, and every rank held after.
* Another member's, a deleted and an unknown character, and a malformed id,
* are types.ErrResetRefused, a reset that certainly did not land;
* anything else means the service could not answer, and the reset may have
* landed (U15).
**/
func (c *Client) ResetPassiveRanks(ctx context.Context, memberID, characterID, resetID uuid.UUID) (types.PassiveReset, error) {
	res, err := pb.NewCharacterServiceClient(c.conn).ResetPassiveRanks(ctx, &pb.ResetPassiveRanksRequest{
		MemberId:    memberID.String(),
		CharacterId: characterID.String(),
		ResetId:     resetID.String(),
	})
	if err != nil {
		return types.PassiveReset{}, fmt.Errorf("reset passive ranks of character %s: %w", characterID, resetError(err))
	}
	return toPassiveReset(res), nil
}

func toPassiveReset(res *pb.ResetPassiveRanksResponse) types.PassiveReset {
	return types.PassiveReset{Applied: res.GetApplied(), Cleared: res.GetCleared(), Ranks: ranksOf(res.GetPassiveRanks())}
}

// resetError reads what a failed reset means: NotFound and InvalidArgument
// are a definite failure, the reset refused; anything else is passed on as
// is, an outcome unknown.
func resetError(err error) error {
	switch status.Code(err) {
	case codes.NotFound, codes.InvalidArgument:
		return fmt.Errorf("%w: %w", types.ErrResetRefused, err)
	default:
		return err
	}
}

/**
* GrantKeyedExperience adds amount experience to the member's character
* outside a run, once per key and character (FS-VHYYH §F R42, ADR-0123), and
* answers whether this call added it and the level and experience held after.
* A deleted or not-live character, and another member's, are
* types.ErrCharacterNotFound, even for a key already recorded: final, nothing
* will ever be added. Anything else means the service could not answer, and
* the grant may have landed.
**/
func (c *Client) GrantKeyedExperience(ctx context.Context, memberID, characterID uuid.UUID, key string, amount int64) (types.ExperienceGrant, error) {
	res, err := pb.NewCharacterServiceClient(c.conn).GrantKeyedExperience(ctx, &pb.GrantKeyedExperienceRequest{
		MemberId:    memberID.String(),
		CharacterId: characterID.String(),
		Key:         key,
		Amount:      amount,
	})
	if err != nil {
		return types.ExperienceGrant{}, fmt.Errorf("grant %d experience to character %s under %s: %w", amount, characterID, key, grantExperienceError(err))
	}
	return toExperienceGrant(res), nil
}

func toExperienceGrant(res *pb.GrantKeyedExperienceResponse) types.ExperienceGrant {
	return types.ExperienceGrant{Applied: res.GetApplied(), Level: int(res.GetLevel()), Experience: res.GetExperience()}
}

// grantExperienceError reads what a failed grant means: NotFound is the
// character gone, final; anything else is passed on as is.
func grantExperienceError(err error) error {
	if status.Code(err) == codes.NotFound {
		return fmt.Errorf("%w: %w", types.ErrCharacterNotFound, err)
	}
	return err
}
