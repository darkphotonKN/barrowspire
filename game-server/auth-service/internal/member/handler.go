package member

import (
	"context"
	"fmt"
	"log/slog"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/auth"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
)

type Handler struct {
	pb.UnimplementedAuthServiceServer
	service Service
}

type Service interface {
	CreateMember(ctx context.Context, req *pb.CreateMemberRequest) (*pb.Member, error)
	GetMember(ctx context.Context, req *pb.GetMemberRequest) (*pb.Member, error)
	LoginMember(ctx context.Context, req *pb.LoginRequest) (*pb.LoginResponse, error)
	UpdateMemberInfo(ctx context.Context, req *pb.UpdateMemberInfoRequest) (*pb.Member, error)
	UpdateMemberPassword(ctx context.Context, req *pb.UpdatePasswordRequest) (*pb.UpdatePasswordResponse, error)
	ValidateToken(ctx context.Context, req *pb.ValidateTokenRequest) (*pb.ValidateTokenResponse, error)
	SetStripeCustomerID(ctx context.Context, req *pb.SetStripeCustomerIDRequest) (*pb.SetStripeCustomerIDResponse, error)
	GetStripeCustomerID(ctx context.Context, req *pb.GetStripeCustomerIDRequest) (*pb.GetStripeCustomerIDResponse, error)
	UpdateSubscriptionStatus(ctx context.Context, req *pb.UpdateSubscriptionStatusRequest) (*pb.UpdateSubscriptionStatusResponse, error)
	CheckEmailExists(ctx context.Context, req *pb.CheckEmailRequest) (*pb.CheckEmailResponse, error)
	VerifyEmail(ctx context.Context, req *pb.VerifyEmailRequest) (*pb.LoginResponse, error)
	ResendVerification(ctx context.Context, req *pb.ResendVerificationRequest) (*pb.ResendVerificationResponse, error)
	ChangeUnverifiedEmail(ctx context.Context, req *pb.ChangeUnverifiedEmailRequest) (*pb.Member, error)
	RefreshAccessToken(ctx context.Context, req *pb.RefreshAccessTokenRequest) (*pb.RefreshAccessTokenResponse, error)
	CreateDefaultMembers(members []CreateDefaultMember) error
	SeenTutorialCards(ctx context.Context, memberID uuid.UUID) ([]string, error)
	MarkTutorialCardSeen(ctx context.Context, memberID uuid.UUID, cardID string) error
}

func NewHandler(service Service) *Handler {
	return &Handler{
		service: service,
	}
}

func (s *Handler) LoginMember(ctx context.Context, req *pb.LoginRequest) (*pb.LoginResponse, error) {
	slog.Info("login", "user", req.Email)
	return s.service.LoginMember(ctx, req)
}

func (s *Handler) GetMember(ctx context.Context, req *pb.GetMemberRequest) (*pb.Member, error) {
	return s.service.GetMember(ctx, req)
}

func (s *Handler) CreateMember(ctx context.Context, req *pb.CreateMemberRequest) (*pb.Member, error) {
	slog.Info("Creating member through auth-service", "request", req)
	return s.service.CreateMember(ctx, req)
}

func (s *Handler) UpdateMemberInfo(ctx context.Context, req *pb.UpdateMemberInfoRequest) (*pb.Member, error) {
	return s.service.UpdateMemberInfo(ctx, req)
}

func (s *Handler) UpdateMemberPassword(ctx context.Context, req *pb.UpdatePasswordRequest) (*pb.UpdatePasswordResponse, error) {
	return s.service.UpdateMemberPassword(ctx, req)
}

func (s *Handler) ValidateToken(ctx context.Context, req *pb.ValidateTokenRequest) (*pb.ValidateTokenResponse, error) {
	return s.service.ValidateToken(ctx, req)
}

func (s *Handler) SetStripeCustomerID(ctx context.Context, req *pb.SetStripeCustomerIDRequest) (*pb.SetStripeCustomerIDResponse, error) {
	return s.service.SetStripeCustomerID(ctx, req)
}

func (s *Handler) GetStripeCustomerID(ctx context.Context, req *pb.GetStripeCustomerIDRequest) (*pb.GetStripeCustomerIDResponse, error) {
	return s.service.GetStripeCustomerID(ctx, req)
}

func (s *Handler) UpdateSubscriptionStatus(ctx context.Context, req *pb.UpdateSubscriptionStatusRequest) (*pb.UpdateSubscriptionStatusResponse, error) {
	return s.service.UpdateSubscriptionStatus(ctx, req)
}

func (s *Handler) CheckEmailExists(ctx context.Context, req *pb.CheckEmailRequest) (*pb.CheckEmailResponse, error) {
	return s.service.CheckEmailExists(ctx, req)
}

// The three verification RPCs log nothing from the request: it carries a
// verification code or an address, and neither belongs in a log line.

func (s *Handler) VerifyEmail(ctx context.Context, req *pb.VerifyEmailRequest) (*pb.LoginResponse, error) {
	return s.service.VerifyEmail(ctx, req)
}

func (s *Handler) ResendVerification(ctx context.Context, req *pb.ResendVerificationRequest) (*pb.ResendVerificationResponse, error) {
	return s.service.ResendVerification(ctx, req)
}

func (s *Handler) ChangeUnverifiedEmail(ctx context.Context, req *pb.ChangeUnverifiedEmailRequest) (*pb.Member, error) {
	return s.service.ChangeUnverifiedEmail(ctx, req)
}

// RefreshAccessToken mints a new access token from a refresh token (FS-ZPX58).
func (s *Handler) RefreshAccessToken(ctx context.Context, req *pb.RefreshAccessTokenRequest) (*pb.RefreshAccessTokenResponse, error) {
	return s.service.RefreshAccessToken(ctx, req)
}

// ListSeenTutorialCards answers the member's seen tutorial card ids, in any
// order; none is an empty list (FS-PG5A4 §D R28).
func (s *Handler) ListSeenTutorialCards(ctx context.Context, req *pb.ListSeenTutorialCardsRequest) (*pb.ListSeenTutorialCardsResponse, error) {
	memberID, err := parseMemberID(req.MemberId)
	if err != nil {
		return nil, err
	}

	cardIDs, err := s.service.SeenTutorialCards(ctx, memberID)
	if err != nil {
		return nil, err
	}

	return &pb.ListSeenTutorialCardsResponse{CardIds: cardIDs}, nil
}

// MarkTutorialCardSeen marks one tutorial card seen for the member; marking it
// again succeeds (FS-PG5A4 §D R25-R26).
func (s *Handler) MarkTutorialCardSeen(ctx context.Context, req *pb.MarkTutorialCardSeenRequest) (*pb.MarkTutorialCardSeenResponse, error) {
	memberID, err := parseMemberID(req.MemberId)
	if err != nil {
		return nil, err
	}

	if err := s.service.MarkTutorialCardSeen(ctx, memberID, req.CardId); err != nil {
		return nil, err
	}

	return &pb.MarkTutorialCardSeenResponse{}, nil
}

// parseMemberID reads a member id off the wire. One that is not a UUID answers
// ErrUUIDCouldNotBeParsed, which the status interceptor sends as
// InvalidArgument.
func parseMemberID(raw string) (uuid.UUID, error) {
	id, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, fmt.Errorf("member id %q: %w", raw, commonconstants.ErrUUIDCouldNotBeParsed)
	}
	return id, nil
}
