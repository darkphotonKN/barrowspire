package character

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/google/uuid"
	"google.golang.org/protobuf/types/known/emptypb"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// Handler is the gRPC surface. It parses ids, calls the service and maps the
// result; domain errors pass through as sentinels and become gRPC codes in the
// common Status interceptor.
type Handler struct {
	service Service
	pb.UnimplementedCharacterServiceServer
}

type Service interface {
	CreateCharacter(ctx context.Context, in CharacterCreate) (*Character, error)
	ListCharacters(ctx context.Context, memberID uuid.UUID) ([]*Character, error)
	GetCharacter(ctx context.Context, memberID, id uuid.UUID) (*Character, error)
	DeleteCharacter(ctx context.Context, memberID, id uuid.UUID) error
	SpendPassivePoint(ctx context.Context, spend PassiveSpend) (*PassiveSpendResult, error)
	ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error)
	GrantKeyedExperience(ctx context.Context, grant KeyedExperienceGrant) (*KeyedExperienceResult, error)
	ListRaces(ctx context.Context) ([]*Race, error)
}

func NewHandler(service Service) *Handler {
	return &Handler{service: service}
}

func (h *Handler) CreateCharacter(ctx context.Context, req *pb.CreateCharacterRequest) (*pb.Character, error) {
	memberID, err := parseID("member_id", req.GetMemberId())
	if err != nil {
		return nil, err
	}
	// an absent message would read as the valid 0/0/0 pick
	appearance := req.GetAppearance()
	if appearance == nil {
		return nil, fmt.Errorf("create character: appearance required: %w", commonconstants.ErrInvalidInput)
	}
	created, err := h.service.CreateCharacter(ctx, CharacterCreate{
		MemberID: memberID,
		Name:     req.GetName(),
		Class:    req.GetClass(),
		Race:     req.GetRace(),
		Gender:   req.GetGender(),
		Appearance: Appearance{
			Hairstyle:  appearance.GetHairstyle(),
			HairColour: appearance.GetHairColour(),
			SkinShade:  appearance.GetSkinShade(),
		},
	})
	if err != nil {
		return nil, err
	}
	return toProto(created), nil
}

func (h *Handler) ListCharacters(ctx context.Context, req *pb.ListCharactersRequest) (*pb.ListCharactersResponse, error) {
	memberID, err := parseID("member_id", req.GetMemberId())
	if err != nil {
		return nil, err
	}
	characters, err := h.service.ListCharacters(ctx, memberID)
	if err != nil {
		return nil, err
	}
	out := make([]*pb.Character, 0, len(characters))
	for _, c := range characters {
		out = append(out, toProto(c))
	}
	return &pb.ListCharactersResponse{Characters: out}, nil
}

func (h *Handler) GetCharacter(ctx context.Context, req *pb.GetCharacterRequest) (*pb.Character, error) {
	memberID, id, err := parseScoped(req.GetMemberId(), req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	character, err := h.service.GetCharacter(ctx, memberID, id)
	if err != nil {
		return nil, err
	}
	return toProto(character), nil
}

func (h *Handler) DeleteCharacter(ctx context.Context, req *pb.DeleteCharacterRequest) (*emptypb.Empty, error) {
	memberID, id, err := parseScoped(req.GetMemberId(), req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	if err := h.service.DeleteCharacter(ctx, memberID, id); err != nil {
		return nil, err
	}
	return &emptypb.Empty{}, nil
}

func (h *Handler) SpendPassivePoint(ctx context.Context, req *pb.SpendPassivePointRequest) (*pb.SpendPassivePointResponse, error) {
	memberID, id, err := parseScoped(req.GetMemberId(), req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	spent, err := h.service.SpendPassivePoint(ctx, PassiveSpend{
		MemberID:    memberID,
		CharacterID: id,
		NodeID:      req.GetNodeId(),
		Rank:        int(req.GetRank()),
	})
	// a refusal crosses as its code alone: gRPC would put a wrapped chain's
	// whole text on the wire as the message
	var refusal *errcode.Refusal
	if errors.As(err, &refusal) {
		return nil, refusal.GRPCStatus().Err()
	}
	if err != nil {
		return nil, err
	}
	return &pb.SpendPassivePointResponse{Applied: spent.Applied, PassiveRanks: ranksToProto(spent.Ranks)}, nil
}

// ResetPassiveRanks unlearns the character's whole tree under the caller's
// reset id (FS-8RZ51 §Change: A reset at the Confessor U3–U8). A malformed id
// of the three is InvalidArgument.
func (h *Handler) ResetPassiveRanks(ctx context.Context, req *pb.ResetPassiveRanksRequest) (*pb.ResetPassiveRanksResponse, error) {
	memberID, id, err := parseScoped(req.GetMemberId(), req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	resetID, err := parseID("reset_id", req.GetResetId())
	if err != nil {
		return nil, err
	}
	reset, err := h.service.ResetPassiveRanks(ctx, PassiveReset{MemberID: memberID, CharacterID: id, ResetID: resetID})
	if err != nil {
		return nil, err
	}
	return &pb.ResetPassiveRanksResponse{
		Applied:      reset.Applied,
		Cleared:      reset.Cleared,
		PassiveRanks: ranksToProto(reset.Ranks),
	}, nil
}

// GrantKeyedExperience adds experience to the character outside a run, once
// per key and character (FS-VHYYH §F R42). A malformed member or character id
// is InvalidArgument; the key and amount are the service's to judge.
func (h *Handler) GrantKeyedExperience(ctx context.Context, req *pb.GrantKeyedExperienceRequest) (*pb.GrantKeyedExperienceResponse, error) {
	memberID, id, err := parseScoped(req.GetMemberId(), req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	granted, err := h.service.GrantKeyedExperience(ctx, KeyedExperienceGrant{
		Key:         req.GetKey(),
		CharacterID: id,
		MemberID:    memberID,
		Amount:      req.GetAmount(),
	})
	if err != nil {
		return nil, err
	}
	return &pb.GrantKeyedExperienceResponse{
		Applied:    granted.Applied,
		Level:      granted.Level,
		Experience: granted.Exp,
	}, nil
}

// ListRaces answers the race catalogue in the service's order (FS-KHVYR R7).
func (h *Handler) ListRaces(ctx context.Context, _ *emptypb.Empty) (*pb.ListRacesResponse, error) {
	races, err := h.service.ListRaces(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]*pb.Race, 0, len(races))
	for _, r := range races {
		out = append(out, &pb.Race{
			Id:          r.ID,
			Name:        r.Name,
			Lore:        r.Lore,
			Bonus:       attributesToProto(r.Bonus),
			Hairstyles:  r.Hairstyles,
			HairColours: r.HairColours,
			SkinShades:  r.SkinShades,
		})
	}
	return &pb.ListRacesResponse{Races: out}, nil
}

func parseScoped(memberID, characterID string) (uuid.UUID, uuid.UUID, error) {
	member, err := parseID("member_id", memberID)
	if err != nil {
		return uuid.Nil, uuid.Nil, err
	}
	id, err := parseID("character_id", characterID)
	if err != nil {
		return uuid.Nil, uuid.Nil, err
	}
	return member, id, nil
}

func parseID(field, raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, fmt.Errorf("parse %s: %w", field, commonconstants.ErrUUIDCouldNotBeParsed)
	}
	return id, nil
}

// toProto fills the level floor and next-level threshold from the shared
// experience table; next_level_at stays unset at the cap, and specialization
// before the pick. The race, gender, appearance and race bonus are always set
// (FS-KHVYR R13).
func toProto(c *Character) *pb.Character {
	out := &pb.Character{
		Id:           c.ID.String(),
		Name:         c.Name,
		Class:        c.ClassID,
		Level:        c.Level,
		Experience:   c.Exp,
		LevelFloor:   progression.LevelFloor(c.Level),
		CreatedAt:    timestamppb.New(c.CreatedAt),
		PassiveRanks: ranksToProto(c.PassiveRanks),
		Race:         c.RaceID,
		Gender:       c.Gender,
		Appearance: &pb.Appearance{
			Hairstyle:  c.Appearance.Hairstyle,
			HairColour: c.Appearance.HairColour,
			SkinShade:  c.Appearance.SkinShade,
		},
		RaceBonus: attributesToProto(c.RaceBonus),
	}
	if next, ok := progression.NextLevelAt(c.Level); ok {
		out.NextLevelAt = &next
	}
	if c.Specialization != "" {
		out.Specialization = &c.Specialization
	}
	return out
}

func attributesToProto(a Attributes) *pb.Attributes {
	return &pb.Attributes{
		Strength:     a.Strength,
		Agility:      a.Agility,
		Intelligence: a.Intelligence,
		Vitality:     a.Vitality,
	}
}

// ranksToProto lists the nodes held at rank 1 or more, by node id, so the
// wire order is stable.
func ranksToProto(ranks passivetree.Ranks) []*pb.PassiveRank {
	out := make([]*pb.PassiveRank, 0, len(ranks))
	for _, node := range slices.Sorted(maps.Keys(ranks)) {
		if rank := ranks[node]; rank > 0 {
			out = append(out, &pb.PassiveRank{NodeId: node, Rank: int32(rank)})
		}
	}
	return out
}
