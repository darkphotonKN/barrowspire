package character

import (
	"context"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// The keyed experience grant on the wire (FS-VHYYH §F R42).

func TestGrantKeyedExperience_ParsesAndAnswersAppliedLevelExperience(t *testing.T) {
	stub := &stubService{granted: &KeyedExperienceResult{Applied: true, Level: 3, Exp: 320}}
	client := dial(t, stub)
	member, id := uuid.New(), uuid.New()

	got, err := client.GrantKeyedExperience(context.Background(), &pb.GrantKeyedExperienceRequest{
		MemberId: member.String(), CharacterId: id.String(), Key: "quest:k:1", Amount: 120,
	})

	if err != nil {
		t.Fatalf("grant: %v", err)
	}
	if want := (KeyedExperienceGrant{Key: "quest:k:1", CharacterID: id, MemberID: member, Amount: 120}); stub.grantIn != want {
		t.Fatalf("service got %+v, want %+v", stub.grantIn, want)
	}
	if !got.GetApplied() || got.GetLevel() != 3 || got.GetExperience() != 320 {
		t.Fatalf("got %+v, want applied, level 3, experience 320", got)
	}
}

// A replayed key is OK, not applied, with the level and experience held.
func TestGrantKeyedExperience_ReplayedKey_OKNotAppliedWithLevelAndExperience(t *testing.T) {
	client := dial(t, &stubService{granted: &KeyedExperienceResult{Applied: false, Level: 2, Exp: 120}})

	got, err := client.GrantKeyedExperience(context.Background(), &pb.GrantKeyedExperienceRequest{
		MemberId: uuid.NewString(), CharacterId: uuid.NewString(), Key: "k", Amount: 120,
	})

	if err != nil {
		t.Fatalf("replay: %v", err)
	}
	if got.GetApplied() || got.GetLevel() != 2 || got.GetExperience() != 120 {
		t.Fatalf("got %+v, want not applied, level 2, experience 120", got)
	}
}

func TestGrantKeyedExperience_ErrorCodes(t *testing.T) {
	member, id := uuid.NewString(), uuid.NewString()
	ok := func() *pb.GrantKeyedExperienceRequest {
		return &pb.GrantKeyedExperienceRequest{MemberId: member, CharacterId: id, Key: "k", Amount: 10}
	}
	tests := []struct {
		name       string
		err        error
		req        *pb.GrantKeyedExperienceRequest
		want       codes.Code
		wantCalled bool
	}{
		{"not the member's live character", commonconstants.ErrNotFound, ok(), codes.NotFound, true},
		{"refused input", commonconstants.ErrInvalidInput, ok(), codes.InvalidArgument, true},
		{"database down", commonconstants.ErrTransient, ok(), codes.Unavailable, true},
		{"non-uuid member", nil, &pb.GrantKeyedExperienceRequest{MemberId: "nope", CharacterId: id, Key: "k", Amount: 10}, codes.InvalidArgument, false},
		{"non-uuid character", nil, &pb.GrantKeyedExperienceRequest{MemberId: member, CharacterId: "nope", Key: "k", Amount: 10}, codes.InvalidArgument, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			stub := &stubService{err: tt.err}
			client := dial(t, stub)

			_, err := client.GrantKeyedExperience(context.Background(), tt.req)

			if got := status.Code(err); got != tt.want || stub.grantedTo != tt.wantCalled {
				t.Fatalf("code = %v (%v) called %v, want %v called %v", got, err, stub.grantedTo, tt.want, tt.wantCalled)
			}
		})
	}
}

// Through the real service: a non-positive amount and a missing key are
// InvalidArgument before anything is recorded.
func TestGrantKeyedExperience_RefusedByTheService_InvalidArgument(t *testing.T) {
	repo := &fakeRepo{}
	client := dial(t, NewService(repo, nil))
	tests := []struct {
		name string
		req  *pb.GrantKeyedExperienceRequest
	}{
		{"no key", &pb.GrantKeyedExperienceRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString(), Amount: 10}},
		{"zero amount", &pb.GrantKeyedExperienceRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString(), Key: "k"}},
		{"negative amount", &pb.GrantKeyedExperienceRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString(), Key: "k", Amount: -1}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := client.GrantKeyedExperience(context.Background(), tt.req)

			if got := status.Code(err); got != codes.InvalidArgument {
				t.Fatalf("code = %v (%v), want InvalidArgument", got, err)
			}
			if len(repo.keyedGrants) != 0 {
				t.Fatalf("recorded %v, want none", repo.keyedGrants)
			}
		})
	}
}
