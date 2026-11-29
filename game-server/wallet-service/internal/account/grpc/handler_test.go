package grpc

import (
	"context"
	"errors"
	"fmt"
	"math"
	"testing"
	"time"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/wallet"
	commonauth "github.com/darkphotonKN/barrowspire-server/common/auth"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/utils/cursor"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/domain/account"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/dto"
	"github.com/darkphotonKN/barrowspire-server/wallet-service/internal/account/usecase"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	grpclib "google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/metadata"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/timestamppb"
)

// stubReader stands in for the read-side query the handler depends on. It
// records the member id it was handed so tests can prove the handler reads the
// *authenticated* account and not something supplied by the caller.
type stubReader struct {
	res *dto.AccountDetails
	err error

	calls       int
	gotMemberID uuid.UUID
}

func (s *stubReader) Execute(ctx context.Context, memberID uuid.UUID) (*dto.AccountDetails, error) {
	s.calls++
	s.gotMemberID = memberID
	return s.res, s.err
}

// authedCtx builds the context a request actually arrives with, by driving the
// real auth interceptor rather than faking its context key.
//
// commonauth.EmbedIdentity could build this directly, but going through the
// interceptor also proves the interceptor is what puts the identity there.
func authedCtx(t *testing.T, memberID uuid.UUID) context.Context {
	t.Helper()

	var captured context.Context

	interceptor := commonauth.Auth(func(token string) (commonauth.Identity, error) {
		return commonauth.Identity{MemberID: memberID, Role: commonauth.RolePlayer}, nil
	})

	incoming := metadata.NewIncomingContext(
		context.Background(),
		metadata.New(map[string]string{"authorization": "Bearer test-token"}),
	)

	_, err := interceptor(
		incoming,
		nil,
		&grpclib.UnaryServerInfo{FullMethod: "/wallet.WalletService/GetAccount"},
		func(ctx context.Context, req any) (any, error) {
			captured = ctx
			return nil, nil
		},
	)

	require.NoError(t, err, "auth interceptor should accept a valid token")
	require.NotNil(t, captured, "interceptor did not invoke the handler")

	return captured
}

// newTestHandler wires a Handler with only the read dependency populated. The
// write use cases are nil because GetAccount must never touch them; if that
// changes, these tests panic loudly rather than passing quietly.
//
// The write-path tests below rely on the same property: a guard that returns
// early never reaches its nil use case, so a passing case proves the guard fired.
func newTestHandler(reader AccountReader) *Handler {
	return NewHandler(Deps{AccountReader: reader})
}

// TestGetAccount_RejectsUnauthenticatedRequest covers the guard that matters
// most: with no identity on the context there is no account to read, so the
// handler must refuse *before* reaching the read side.
func TestGetAccount_RejectsUnauthenticatedRequest(t *testing.T) {
	reader := &stubReader{res: &dto.AccountDetails{}}
	h := newTestHandler(reader)

	res, err := h.GetAccount(context.Background(), &pb.GetAccountRequest{})

	assert.Nil(t, res)

	st, ok := status.FromError(err)
	require.True(t, ok, "error should be a gRPC status")
	assert.Equal(t, codes.Unauthenticated, st.Code())
	assert.Equal(t, "missing identity", st.Message())

	assert.Zero(t, reader.calls, "must not query the read side without an identity")
}

// TestGetAccount_ReadsTheAuthenticatedMembersAccount pins the security-relevant
// promise documented in the proto: identity comes from the authenticated
// context, never from the request.
func TestGetAccount_ReadsTheAuthenticatedMembersAccount(t *testing.T) {
	memberID := uuid.New()
	reader := &stubReader{res: &dto.AccountDetails{ID: uuid.New(), MemberID: memberID}}
	h := newTestHandler(reader)

	_, err := h.GetAccount(authedCtx(t, memberID), &pb.GetAccountRequest{})

	require.NoError(t, err)
	assert.Equal(t, 1, reader.calls)
	assert.Equal(t, memberID, reader.gotMemberID)
}

// TestGetAccount_MapsSnapshotToResponse walks the value mapping across the
// balance ranges the read side can realistically produce. The interesting part
// is not "the fields are copied" but that ids become strings, that the int ->
// int64 widening does not truncate, and that a negative available balance is
// passed through rather than clamped.
func TestGetAccount_MapsSnapshotToResponse(t *testing.T) {
	createdAt := time.Date(2026, 3, 14, 9, 30, 0, 0, time.UTC)

	tests := []struct {
		name    string
		details dto.AccountDetails
	}{
		{
			name: "typical balance with holds",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          1_000,
				HeldGold:      250,
				AvailableGold: 750,
				Diamonds:      3,
				Fulgurite:     1,
				CreatedAt:     createdAt,
			},
		},
		{
			name: "freshly created empty account",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          0,
				HeldGold:      0,
				AvailableGold: 0,
				CreatedAt:     createdAt,
			},
		},
		{
			name: "everything held leaves nothing available",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          500,
				HeldGold:      500,
				AvailableGold: 0,
				CreatedAt:     createdAt,
			},
		},
		{
			// REVIEW: available_gold is computed in SQL and can go negative if holds
			// ever outlive the balance backing them. The handler reports it verbatim.
			// Confirm the client is expected to handle a negative available balance.
			name: "holds exceeding balance report a negative available amount",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          100,
				HeldGold:      400,
				AvailableGold: -300,
				CreatedAt:     createdAt,
			},
		},
		{
			name: "balance beyond 32 bits is not truncated",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          math.MaxInt32 + 1,
				HeldGold:      math.MaxInt32 + 1,
				AvailableGold: 0,
				Diamonds:      math.MaxInt32 + 1,
				Fulgurite:     math.MaxInt32 + 1,
				CreatedAt:     createdAt,
			},
		},
		{
			// REVIEW: the GetAccountQuery SELECT does not project created_at, so
			// CreatedAt arrives as the zero time and goes on the wire as year 1
			// rather than the account's real creation date.
			name: "zero creation time is emitted as-is",
			details: dto.AccountDetails{
				ID:            uuid.New(),
				MemberID:      uuid.New(),
				Gold:          10,
				HeldGold:      0,
				AvailableGold: 10,
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			details := tt.details
			h := newTestHandler(&stubReader{res: &details})

			res, err := h.GetAccount(authedCtx(t, details.MemberID), &pb.GetAccountRequest{})

			require.NoError(t, err)
			require.NotNil(t, res)

			assert.Equal(t, details.ID.String(), res.Id)
			assert.Equal(t, details.MemberID.String(), res.MemberId)
			assert.Equal(t, int64(details.Gold), res.Gold)
			assert.Equal(t, int64(details.HeldGold), res.HeldGold)
			assert.Equal(t, int64(details.AvailableGold), res.AvailableGold)
			assert.Equal(t, int64(details.Diamonds), res.Diamonds)
			assert.Equal(t, int64(details.Fulgurite), res.Fulgurite)
			assert.True(t, res.CreatedAt.AsTime().Equal(details.CreatedAt),
				"created_at: want %s, got %s", details.CreatedAt, res.CreatedAt.AsTime())
		})
	}
}

// TestGetAccount_MapsReadErrorsToStatusCodes is the contract the caller codes
// against: which failures are retriable, which are the client's fault, and
// which are ours. Each case goes through the handler rather than mapError
// directly, so the mapping stays covered if the handler is restructured.
func TestGetAccount_MapsReadErrorsToStatusCodes(t *testing.T) {
	tests := []struct {
		name     string
		readErr  error
		wantCode codes.Code
		wantMsg  string
	}{
		{
			name:     "retry exhaustion is a retriable conflict",
			readErr:  usecase.ErrMaxRetries,
			wantCode: codes.Aborted,
			wantMsg:  "conflict, retry request",
		},
		{
			name:     "optimistic concurrency loss is a retriable conflict",
			readErr:  account.ErrConcurrentModification,
			wantCode: codes.Aborted,
			wantMsg:  "conflict, retry request",
		},
		{
			// Repositories wrap with fmt.Errorf("context: %w", err); the mapping
			// must survive that, otherwise every real error degrades to Internal.
			name:     "wrapped sentinel is still recognised",
			readErr:  fmt.Errorf("get account query: %w", commonconstants.ErrNotFound),
			wantCode: codes.NotFound,
			wantMsg:  "account not found",
		},
		{
			name:     "deeply wrapped sentinel is still recognised",
			readErr:  fmt.Errorf("handler: %w", fmt.Errorf("query: %w", commonconstants.ErrTransient)),
			wantCode: codes.Unavailable,
			wantMsg:  "temporarily unavailable, retry shortly",
		},
		{
			name:     "duplicate resource",
			readErr:  commonconstants.ErrDuplicateResource,
			wantCode: codes.AlreadyExists,
			wantMsg:  "already exists",
		},
		{
			name:     "missing account",
			readErr:  commonconstants.ErrNotFound,
			wantCode: codes.NotFound,
			wantMsg:  "account not found",
		},
		{
			name:     "transient infrastructure failure",
			readErr:  commonconstants.ErrTransient,
			wantCode: codes.Unavailable,
			wantMsg:  "temporarily unavailable, retry shortly",
		},
		{
			name:     "holds exceeding balance is a state violation",
			readErr:  account.ErrHoldsExceedBalance,
			wantCode: codes.FailedPrecondition,
			wantMsg:  "insufficient available gold",
		},
		{
			name:     "invalid amount",
			readErr:  account.ErrInvalidAmount,
			wantCode: codes.InvalidArgument,
			wantMsg:  "invalid argument",
		},
		{
			name:     "invalid gold",
			readErr:  account.ErrInvalidGold,
			wantCode: codes.InvalidArgument,
			wantMsg:  "invalid argument",
		},
		{
			// the caller sent an expiry already in the past — its request is
			// wrong, not wallet; left in the default arm it reads as Internal
			name:     "a hold expiry that is not in the future",
			readErr:  account.ErrInvalidHoldExpiry,
			wantCode: codes.InvalidArgument,
			wantMsg:  "invalid argument",
		},
		{
			name:     "unrecognised error is internal",
			readErr:  errors.New("dial tcp 10.0.0.4:5432: connection refused"),
			wantCode: codes.Internal,
			wantMsg:  "internal error",
		},
		{
			// REVIEW: commonconstants.ErrInvalidInput and ErrConstraintViolation are
			// not in the switch, so bad input surfaces to the client as Internal
			// (a 500) instead of InvalidArgument / FailedPrecondition. Current
			// behaviour is captured here — is it intended?
			name:     "unmapped invalid-input sentinel falls through to internal",
			readErr:  commonconstants.ErrInvalidInput,
			wantCode: codes.Internal,
			wantMsg:  "internal error",
		},
		{
			// REVIEW: same question for the authorization sentinels — a forbidden
			// read currently reads as a server fault, not PermissionDenied.
			name:     "unmapped forbidden sentinel falls through to internal",
			readErr:  commonconstants.ErrForbidden,
			wantCode: codes.Internal,
			wantMsg:  "internal error",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newTestHandler(&stubReader{err: tt.readErr})

			res, err := h.GetAccount(authedCtx(t, uuid.New()), &pb.GetAccountRequest{})

			assert.Nil(t, res, "no partial response alongside an error")

			st, ok := status.FromError(err)
			require.True(t, ok, "error should be a gRPC status")
			assert.Equal(t, tt.wantCode, st.Code())
			assert.Equal(t, tt.wantMsg, st.Message())
		})
	}
}

// TestGetAccount_DoesNotLeakInternalDetails guards the promise made in
// mapError's default branch: the underlying failure is logged, never returned.
// A regression here quietly exposes infrastructure detail to every client.
func TestGetAccount_DoesNotLeakInternalDetails(t *testing.T) {
	leaky := errors.New(`pq: relation "accounts" does not exist (host=wallet-db-1.internal)`)
	h := newTestHandler(&stubReader{err: leaky})

	_, err := h.GetAccount(authedCtx(t, uuid.New()), &pb.GetAccountRequest{})

	st, _ := status.FromError(err)
	assert.Equal(t, "internal error", st.Message())
	assert.NotContains(t, st.Message(), "accounts")
	assert.NotContains(t, st.Message(), "wallet-db-1.internal")
}

// TestWritePathsRejectBadRequestsBeforeReachingTheUseCase covers every write RPC's
// front door: the checks a handler performs before it touches its use case.
//
// These cases run against a handler whose write use cases are all nil, which is
// deliberate — it means each case doubles as proof that the guard really does
// return early. A handler that fell through to its use case would panic here
// rather than fail an assertion.
//
// This is exactly how CommitHold shipped broken: its use case was never assigned
// in NewHandler, so every authenticated call nil-dereferenced. Nothing caught it
// because no test constructed a handler that reached that line.
func TestWritePathsRejectBadRequestsBeforeReachingTheUseCase(t *testing.T) {
	badUUID := "not-a-uuid"

	tests := []struct {
		name string
		// call performs the RPC; authed decides whether an identity is present
		call     func(h *Handler, ctx context.Context) (any, error)
		authed   bool
		wantCode codes.Code
		wantMsg  string
	}{
		{
			name: "PlaceHold without an identity",
			call: func(h *Handler, ctx context.Context) (any, error) {
				return h.PlaceHold(ctx, &pb.PlaceHoldRequest{BidId: uuid.NewString(), Gold: 100})
			},
			authed:   false,
			wantCode: codes.Unauthenticated,
			wantMsg:  "missing identity",
		},
		{
			name: "PlaceHold with an unparseable bid id",
			call: func(h *Handler, ctx context.Context) (any, error) {
				return h.PlaceHold(ctx, &pb.PlaceHoldRequest{BidId: badUUID, Gold: 100})
			},
			authed:   true,
			wantCode: codes.InvalidArgument,
			wantMsg:  "bidId from req was unparseable as a uuid",
		},
		{
			// FS-NXP1W §Req 19: the expiry is the caller's to set. Without one a
			// hold would have to invent it, which is exactly what let the sweeper
			// race settlement.
			name: "PlaceHold without an expiry",
			call: func(h *Handler, ctx context.Context) (any, error) {
				return h.PlaceHold(ctx, &pb.PlaceHoldRequest{BidId: uuid.NewString(), Gold: 100})
			},
			authed:   true,
			wantCode: codes.InvalidArgument,
			wantMsg:  "expires_at is required",
		},
		{
			name: "Deposit without an identity",
			call: func(h *Handler, ctx context.Context) (any, error) {
				return h.Deposit(ctx, &pb.DepositRequest{Gold: 100})
			},
			authed:   false,
			wantCode: codes.Unauthenticated,
			wantMsg:  "missing identity",
		},
		{
			name: "Withdraw without an identity",
			call: func(h *Handler, ctx context.Context) (any, error) {
				return h.Withdraw(ctx, &pb.WithdrawRequest{Gold: 100})
			},
			authed:   false,
			wantCode: codes.Unauthenticated,
			wantMsg:  "missing identity",
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := newTestHandler(&stubReader{res: &dto.AccountDetails{}})

			ctx := context.Background()
			if tt.authed {
				ctx = authedCtx(t, uuid.New())
			}

			res, err := tt.call(h, ctx)

			assert.Nil(t, res, "no partial response alongside an error")

			st, ok := status.FromError(err)
			require.True(t, ok, "error should be a gRPC status")
			assert.Equal(t, tt.wantCode, st.Code())
			assert.Equal(t, tt.wantMsg, st.Message())
		})
	}
}

// TestEveryDeclaredUseCaseIsAssigned is the regression test for the defect this
// file previously could not catch: CommitHold's use case was declared on Handler
// but omitted from the constructor, so it stayed nil and every authenticated call
// nil-dereferenced. go build and go vet both passed — a nil struct pointer is a
// legal value, and only the dereference fails.
//
// Asserting on unexported fields is unusual, but the constructor's whole job is
// to populate them, and the alternative is discovering an omission in production.
func TestEveryDeclaredUseCaseIsAssigned(t *testing.T) {
	reader := &stubReader{res: &dto.AccountDetails{}}

	h := NewHandler(Deps{
		CreateAccountUC: &usecase.CreateAccountUC{},
		PlaceHoldUC:     &usecase.PlaceHoldUC{},
		DepositGoldUC:   &usecase.DepositGoldUC{},
		WithdrawGoldUC:  &usecase.WithdrawGoldUC{},
		CreditUC:        &usecase.CreditUC{},
		DebitUC:         &usecase.DebitUC{},
		AccountReader:   reader,
	})

	assert.NotNil(t, h.createAccountUC, "createAccountUC")
	assert.NotNil(t, h.placeHoldUC, "placeHoldUC")
	assert.NotNil(t, h.depositGoldUC, "depositGoldUC")
	assert.NotNil(t, h.withdrawGoldUC, "withdrawGoldUC")
	assert.NotNil(t, h.creditUC, "creditUC")
	assert.NotNil(t, h.debitUC, "debitUC")
	assert.NotNil(t, h.accountReader, "accountReader")
}

// stubCreditor records the command the handler built, so tests can prove the
// credit goes to the authenticated member and carries the caller's key.
type stubCreditor struct {
	applied bool
	err     error

	calls  int
	gotCmd *usecase.CreditCommand
}

func (s *stubCreditor) Handle(ctx context.Context, cmd *usecase.CreditCommand) (bool, error) {
	s.calls++
	s.gotCmd = cmd
	return s.applied, s.err
}

// D18: the request names no account, so the only member a credit can reach is the
// one in the forwarded token.
func TestCredit_CreditsTheAuthenticatedMemberWithTheCallersKey(t *testing.T) {
	memberID := uuid.New()
	creditor := &stubCreditor{applied: true}
	h := NewHandler(Deps{CreditUC: creditor})

	res, err := h.Credit(authedCtx(t, memberID), &pb.CreditRequest{Amount: 500, IdempotencyKey: "mail:L:M"})

	require.NoError(t, err)
	assert.True(t, res.GetApplied())
	require.Equal(t, 1, creditor.calls)
	assert.Equal(t, memberID, creditor.gotCmd.MemberID)
	assert.Equal(t, 500, creditor.gotCmd.Amount)
	assert.Equal(t, "mail:L:M", creditor.gotCmd.IdempotencyKey)
	assert.False(t, creditor.gotCmd.Now.IsZero(), "the credit is stamped with the time it applies")
}

// Guard 4 over the wire: an already-applied key is success with applied = false,
// never an error the claim would have to interpret.
func TestCredit_AlreadyApplied_IsSuccessReportingNotApplied(t *testing.T) {
	h := NewHandler(Deps{CreditUC: &stubCreditor{applied: false}})

	res, err := h.Credit(authedCtx(t, uuid.New()), &pb.CreditRequest{Amount: 500, IdempotencyKey: "mail:L:M"})

	require.NoError(t, err)
	assert.False(t, res.GetApplied())
}

func TestCredit_WithoutAnIdentity_IsUnauthenticatedAndCreditsNothing(t *testing.T) {
	creditor := &stubCreditor{applied: true}
	h := NewHandler(Deps{CreditUC: creditor})

	res, err := h.Credit(context.Background(), &pb.CreditRequest{Amount: 500, IdempotencyKey: "mail:L:M"})

	assert.Nil(t, res)
	assert.Equal(t, codes.Unauthenticated, status.Code(err))
	assert.Zero(t, creditor.calls)
}

// The claim tells a refusal (fix the request) from a missing account (R24: stay
// claiming, retry later) by these codes.
func TestCredit_MapsUseCaseErrorsToStatusCodes(t *testing.T) {
	tests := []struct {
		name     string
		err      error
		wantCode codes.Code
	}{
		{"empty key", fmt.Errorf("wrapped: %w", usecase.ErrMissingCreditKey), codes.InvalidArgument},
		{"non-positive amount", fmt.Errorf("wrapped: %w", account.ErrInvalidGold), codes.InvalidArgument},
		{"amount the balance cannot hold", fmt.Errorf("wrapped: %w", usecase.ErrCreditOverflow), codes.InvalidArgument},
		{"no account", fmt.Errorf("wrapped: %w", commonconstants.ErrNotFound), codes.NotFound},
		{"raced out", fmt.Errorf("wrapped: %w", usecase.ErrMaxRetries), codes.Aborted},
		{"transient", fmt.Errorf("wrapped: %w", commonconstants.ErrTransient), codes.Unavailable},
		{"unexpected", errors.New("boom"), codes.Internal},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := NewHandler(Deps{CreditUC: &stubCreditor{err: tt.err}})

			res, err := h.Credit(authedCtx(t, uuid.New()), &pb.CreditRequest{Amount: 500, IdempotencyKey: "mail:L:M"})

			assert.Nil(t, res)
			assert.Equal(t, tt.wantCode, status.Code(err))
		})
	}
}

// ========================= STALE RESERVED HOLDS  =========================

// stubStaleHolds records the position and limit the handler decoded, and answers
// a fixed page.
type stubStaleHolds struct {
	page *dto.StaleReservedHoldsPage
	err  error

	calls     int
	gotBefore time.Time
	gotAfter  *cursor.Cursor
	gotLimit  int
}

func (s *stubStaleHolds) Execute(ctx context.Context, createdBefore time.Time, after *cursor.Cursor, limit int) (*dto.StaleReservedHoldsPage, error) {
	s.calls++
	s.gotBefore, s.gotAfter, s.gotLimit = createdBefore, after, limit
	return s.page, s.err
}

// FS-9BJCP Req 6, 7: the handler reads strictly after the decoded position and
// hands back the next position encoded, so a caller pages with the strings alone.
func TestListStaleReservedHolds_PagesWithAnOpaquePosition(t *testing.T) {
	before := time.Date(2026, 11, 5, 10, 0, 0, 0, time.UTC)
	sent := cursor.Cursor{CreatedAt: before.Add(-time.Hour), ID: uuid.New()}
	next := cursor.Cursor{CreatedAt: before.Add(-30 * time.Minute), ID: uuid.New()}
	bid := uuid.New()
	reader := &stubStaleHolds{page: &dto.StaleReservedHoldsPage{BidIDs: []uuid.UUID{bid}, Next: &next}}
	h := NewHandler(Deps{StaleHoldsReader: reader})

	res, err := h.ListStaleReservedHolds(context.Background(), &pb.ListStaleReservedHoldsRequest{
		ReservedBefore: timestamppb.New(before),
		Limit:          50,
		After:          sent.Encode(),
	})

	require.NoError(t, err)
	assert.Equal(t, []string{bid.String()}, res.GetBidIds())
	assert.Equal(t, next.Encode(), res.GetNext())
	require.NotNil(t, reader.gotAfter)
	assert.Equal(t, sent.ID, reader.gotAfter.ID)
	assert.True(t, sent.CreatedAt.Equal(reader.gotAfter.CreatedAt))
	assert.Equal(t, 50, reader.gotLimit)
	assert.True(t, before.Equal(reader.gotBefore))
}

// Req 7, 18: no after reads from the first page, and the last page answers no
// next — the shape an old caller sees today.
func TestListStaleReservedHolds_NoPosition_ReadsTheFirstPageAndTheLastAnswersNoNext(t *testing.T) {
	reader := &stubStaleHolds{page: &dto.StaleReservedHoldsPage{BidIDs: []uuid.UUID{uuid.New()}}}
	h := NewHandler(Deps{StaleHoldsReader: reader})

	res, err := h.ListStaleReservedHolds(context.Background(), &pb.ListStaleReservedHoldsRequest{
		ReservedBefore: timestamppb.Now(),
	})

	require.NoError(t, err)
	assert.Nil(t, reader.gotAfter)
	assert.Empty(t, res.GetNext())
}

// Req 9: a position that cannot be read is refused, never read as "start over";
// so is a missing cutoff, as today.
func TestListStaleReservedHolds_BadRequest_IsInvalidArgumentAndReadsNothing(t *testing.T) {
	tests := []struct {
		name string
		req  *pb.ListStaleReservedHoldsRequest
	}{
		{"malformed after", &pb.ListStaleReservedHoldsRequest{ReservedBefore: timestamppb.Now(), After: "not-a-cursor"}},
		{"missing reserved_before", &pb.ListStaleReservedHoldsRequest{}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			reader := &stubStaleHolds{page: &dto.StaleReservedHoldsPage{}}
			h := NewHandler(Deps{StaleHoldsReader: reader})

			_, err := h.ListStaleReservedHolds(context.Background(), tt.req)

			assert.Equal(t, codes.InvalidArgument, status.Code(err))
			assert.Zero(t, reader.calls)
		})
	}
}

// ========================= DEBIT  =========================

// stubDebitor records the command the handler built, so tests can prove the
// debit is taken from the authenticated member and carries the caller's key.
type stubDebitor struct {
	applied bool
	err     error

	calls  int
	gotCmd *usecase.DebitCommand
}

func (s *stubDebitor) Handle(ctx context.Context, cmd *usecase.DebitCommand) (bool, error) {
	s.calls++
	s.gotCmd = cmd
	return s.applied, s.err
}

// FS-9JV5K R13: the request names no account, so the only member a debit can
// reach is the one in the forwarded token.
func TestDebit_DebitsTheAuthenticatedMemberWithTheCallersKey(t *testing.T) {
	memberID := uuid.New()
	debitor := &stubDebitor{applied: true}
	h := NewHandler(Deps{DebitUC: debitor})

	res, err := h.Debit(authedCtx(t, memberID), &pb.DebitRequest{Amount: 120, IdempotencyKey: "purchase:R:M:1"})

	require.NoError(t, err)
	assert.True(t, res.GetApplied())
	require.Equal(t, 1, debitor.calls)
	assert.Equal(t, memberID, debitor.gotCmd.MemberID)
	assert.Equal(t, 120, debitor.gotCmd.Amount)
	assert.Equal(t, "purchase:R:M:1", debitor.gotCmd.IdempotencyKey)
	assert.False(t, debitor.gotCmd.Now.IsZero(), "the debit is stamped with the time it applies")
}

// ADR-0093: a retried purchase whose debit already committed is success with
// applied = false, never an error the run would have to interpret.
func TestDebit_AlreadyApplied_IsSuccessReportingNotApplied(t *testing.T) {
	h := NewHandler(Deps{DebitUC: &stubDebitor{applied: false}})

	res, err := h.Debit(authedCtx(t, uuid.New()), &pb.DebitRequest{Amount: 120, IdempotencyKey: "purchase:R:M:1"})

	require.NoError(t, err)
	assert.False(t, res.GetApplied())
}

// R15: no member in the context is refused before the use case is reached.
func TestDebit_WithoutAnIdentity_IsUnauthenticatedAndDebitsNothing(t *testing.T) {
	debitor := &stubDebitor{applied: true}
	h := NewHandler(Deps{DebitUC: debitor})

	res, err := h.Debit(context.Background(), &pb.DebitRequest{Amount: 120, IdempotencyKey: "purchase:R:M:1"})

	assert.Nil(t, res)
	assert.Equal(t, codes.Unauthenticated, status.Code(err))
	assert.Zero(t, debitor.calls)
}

// R15: the run tells a refusal it reports to the buyer (not enough gold) from a
// request it built wrong and from a missing account by these codes.
func TestDebit_MapsUseCaseErrorsToStatusCodes(t *testing.T) {
	tests := []struct {
		name     string
		err      error
		wantCode codes.Code
	}{
		{"empty key", fmt.Errorf("wrapped: %w", usecase.ErrMissingDebitKey), codes.InvalidArgument},
		{"non-positive amount", fmt.Errorf("wrapped: %w", account.ErrInvalidGold), codes.InvalidArgument},
		{"not enough available gold", fmt.Errorf("wrapped: %w", account.ErrHoldsExceedBalance), codes.FailedPrecondition},
		{"no account", fmt.Errorf("wrapped: %w", commonconstants.ErrNotFound), codes.NotFound},
		{"raced out", fmt.Errorf("wrapped: %w", usecase.ErrMaxRetries), codes.Aborted},
		{"transient", fmt.Errorf("wrapped: %w", commonconstants.ErrTransient), codes.Unavailable},
		{"unexpected", errors.New("boom"), codes.Internal},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			h := NewHandler(Deps{DebitUC: &stubDebitor{err: tt.err}})

			res, err := h.Debit(authedCtx(t, uuid.New()), &pb.DebitRequest{Amount: 120, IdempotencyKey: "purchase:R:M:1"})

			assert.Nil(t, res)
			assert.Equal(t, tt.wantCode, status.Code(err))
		})
	}
}
