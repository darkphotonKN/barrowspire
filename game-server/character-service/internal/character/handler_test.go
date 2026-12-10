package character

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"testing"
	"time"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/character"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/interceptor"
	"github.com/google/uuid"
	"google.golang.org/grpc"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/credentials/insecure"
	"google.golang.org/grpc/status"
	"google.golang.org/grpc/test/bufconn"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/emptypb"
)

// stubService answers with canned results so the test pins the wire mapping
// and the error codes the Status interceptor produces.
type stubService struct {
	character *Character
	list      []*Character
	spend     *PassiveSpendResult
	spent     PassiveSpend
	reset     *PassiveResetResult
	resetIn   PassiveReset
	reseted   bool
	races     []*Race
	err       error
	created   CharacterCreate
	granted   *KeyedExperienceResult
	grantIn   KeyedExperienceGrant
	grantedTo bool
}

func (s *stubService) GrantKeyedExperience(ctx context.Context, grant KeyedExperienceGrant) (*KeyedExperienceResult, error) {
	s.grantIn, s.grantedTo = grant, true
	return s.granted, s.err
}

func (s *stubService) ListRaces(ctx context.Context) ([]*Race, error) {
	return s.races, s.err
}

func (s *stubService) CreateCharacter(ctx context.Context, in CharacterCreate) (*Character, error) {
	s.created = in
	if s.err != nil {
		return nil, s.err
	}
	return &Character{
		ID: uuid.New(), PlayerID: in.MemberID, ClassID: in.Class, Name: in.Name, Level: 1, CreatedAt: time.Now(),
		RaceID: in.Race, Gender: in.Gender, Appearance: in.Appearance, RaceBonus: Attributes{Strength: 3, Vitality: 2},
	}, nil
}

func (s *stubService) ListCharacters(ctx context.Context, memberID uuid.UUID) ([]*Character, error) {
	return s.list, s.err
}

func (s *stubService) GetCharacter(ctx context.Context, memberID, id uuid.UUID) (*Character, error) {
	return s.character, s.err
}

func (s *stubService) DeleteCharacter(ctx context.Context, memberID, id uuid.UUID) error {
	return s.err
}

func (s *stubService) SpendPassivePoint(ctx context.Context, spend PassiveSpend) (*PassiveSpendResult, error) {
	s.spent = spend
	return s.spend, s.err
}

func (s *stubService) ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error) {
	s.resetIn, s.reseted = reset, true
	return s.reset, s.err
}

func dial(t *testing.T, svc Service) pb.CharacterServiceClient {
	t.Helper()
	lis := bufconn.Listen(1 << 20)
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	srv := grpc.NewServer(grpc.ChainUnaryInterceptor(interceptor.Recovery(logger), interceptor.Status(logger)))
	pb.RegisterCharacterServiceServer(srv, NewHandler(svc))
	go func() { _ = srv.Serve(lis) }()
	t.Cleanup(srv.Stop)

	conn, err := grpc.NewClient("passthrough:///bufnet",
		grpc.WithContextDialer(func(ctx context.Context, _ string) (net.Conn, error) { return lis.DialContext(ctx) }),
		grpc.WithTransportCredentials(insecure.NewCredentials()),
	)
	if err != nil {
		t.Fatalf("dial: %v", err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return pb.NewCharacterServiceClient(conn)
}

func TestCreateCharacter_FreshCharacter_Level1Floor0Next100(t *testing.T) {
	client := dial(t, &stubService{})
	member := uuid.New().String()

	got, err := client.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{MemberId: member, Name: "Aldric", Class: "warrior", Appearance: &pb.Appearance{HairColour: 2, SkinShade: 1}})

	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if got.GetName() != "Aldric" || got.GetClass() != "warrior" || got.GetLevel() != 1 || got.GetExperience() != 0 {
		t.Fatalf("got %+v", got)
	}
	if got.GetLevelFloor() != 0 || got.NextLevelAt == nil || got.GetNextLevelAt() != 100 {
		t.Fatalf("floor %d next %v, want 0 / 100", got.GetLevelFloor(), got.NextLevelAt)
	}
	if _, err := uuid.Parse(got.GetId()); err != nil || got.GetCreatedAt() == nil {
		t.Fatalf("id %q created_at %v", got.GetId(), got.GetCreatedAt())
	}
}

// The creator's choices cross both ways, and every read carries the race
// bonus (FS-KHVYR R13-R14).
func TestCreateCharacter_ChoicesInAndOutWithTheRaceBonus(t *testing.T) {
	svc := &stubService{}
	client := dial(t, svc)

	got, err := client.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{
		MemberId: uuid.NewString(), Name: "Ursa", Class: "warrior",
		Race: "orc", Gender: "female", Appearance: &pb.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2},
	})

	if err != nil {
		t.Fatalf("create: %v", err)
	}
	wantIn := Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2}
	if svc.created.Race != "orc" || svc.created.Gender != "female" || svc.created.Appearance != wantIn {
		t.Fatalf("service got %s/%s/%+v", svc.created.Race, svc.created.Gender, svc.created.Appearance)
	}
	want := &pb.Character{
		Race: "orc", Gender: "female",
		Appearance: &pb.Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2},
		RaceBonus:  &pb.Attributes{Strength: 3, Vitality: 2},
	}
	if got.GetRace() != want.Race || got.GetGender() != want.Gender ||
		!proto.Equal(got.GetAppearance(), want.Appearance) || !proto.Equal(got.GetRaceBonus(), want.RaceBonus) {
		t.Fatalf("got race %q gender %q appearance %v bonus %v", got.GetRace(), got.GetGender(), got.GetAppearance(), got.GetRaceBonus())
	}
}

// A refused choice crosses the wire as InvalidArgument with the interceptor's
// fixed message and nothing else: R11's reason is logged here, never sent
// (FS-KHVYR R11, FS-22WKC R9), so the gateway answers the generic 400 a
// spaced name gets. Through the real service, so the refusal is the one it
// builds.
func TestCreateCharacter_RefusedChoice_InvalidArgumentWithoutTheReason(t *testing.T) {
	client := dial(t, NewService(&fakeRepo{}, nil))

	_, err := client.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{
		MemberId: uuid.NewString(), Name: "Ursa", Class: "warrior", Race: "goblin", Gender: GenderMale,
		Appearance: &pb.Appearance{Hairstyle: 0, HairColour: 2, SkinShade: 1},
	})

	st, _ := status.FromError(err)
	if st.Code() != codes.InvalidArgument || st.Message() != "invalid input" {
		t.Fatalf("status = %v %q, want InvalidArgument \"invalid input\"", st.Code(), st.Message())
	}
	if len(st.Details()) != 0 {
		t.Fatalf("status carries details %v; the reason stays server-side", st.Details())
	}
}

// A create with no appearance message is a missing appearance, not the 0/0/0
// pick its zero value reads as (FS-KHVYR R16): InvalidArgument, and the
// service never sees it.
func TestCreateCharacter_NoAppearance_InvalidArgumentAndNeverReachesTheService(t *testing.T) {
	svc := &stubService{}
	client := dial(t, svc)

	_, err := client.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{
		MemberId: uuid.NewString(), Name: "Ursa", Class: "warrior", Race: "orc", Gender: GenderFemale,
	})

	if got := status.Code(err); got != codes.InvalidArgument {
		t.Fatalf("code = %v (%v), want InvalidArgument", got, err)
	}
	if svc.created != (CharacterCreate{}) {
		t.Fatalf("service got %+v; a create with no appearance never reaches it", svc.created)
	}
}

func TestGetCharacter_AtCap_NextLevelAtUnset(t *testing.T) {
	client := dial(t, &stubService{character: &Character{ID: uuid.New(), Level: 20, Exp: 1_000_000}})

	got, err := client.GetCharacter(context.Background(), &pb.GetCharacterRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString()})

	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if got.GetLevel() != 20 || got.GetExperience() != 1_000_000 || got.GetLevelFloor() != 38530 || got.NextLevelAt != nil {
		t.Fatalf("got level %d exp %d floor %d next %v", got.GetLevel(), got.GetExperience(), got.GetLevelFloor(), got.NextLevelAt)
	}
}

func TestListCharacters_MapsEveryCharacterInOrder(t *testing.T) {
	client := dial(t, &stubService{list: []*Character{
		{ID: uuid.New(), Name: "first", Level: 1},
		{ID: uuid.New(), Name: "second", Level: 5, Exp: 650},
	}})

	got, err := client.ListCharacters(context.Background(), &pb.ListCharactersRequest{MemberId: uuid.NewString()})

	if err != nil {
		t.Fatalf("list: %v", err)
	}
	cs := got.GetCharacters()
	if len(cs) != 2 || cs[0].GetName() != "first" || cs[1].GetName() != "second" || cs[1].GetLevelFloor() != 600 || cs[1].GetNextLevelAt() != 870 {
		t.Fatalf("got %+v", cs)
	}
}

// The specialization is set on the wire when the character holds one, and
// unset (not "") before the pick. FS-E1ZDG R5.
func TestCharacterReads_SpecializationSetOnlyWhenHeld(t *testing.T) {
	client := dial(t, &stubService{
		character: &Character{ID: uuid.New(), ClassID: "warrior", Level: 20, Specialization: "berserker"},
		list: []*Character{
			{ID: uuid.New(), ClassID: "warrior", Level: 5},
			{ID: uuid.New(), ClassID: "archer", Level: 20, Specialization: "shadow_ranger"},
		},
	})

	got, err := client.GetCharacter(context.Background(), &pb.GetCharacterRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString()})
	if err != nil || got.Specialization == nil || got.GetSpecialization() != "berserker" {
		t.Fatalf("get specialization %v, %v; want berserker", got.Specialization, err)
	}
	list, err := client.ListCharacters(context.Background(), &pb.ListCharactersRequest{MemberId: uuid.NewString()})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	cs := list.GetCharacters()
	if cs[0].Specialization != nil || cs[1].GetSpecialization() != "shadow_ranger" {
		t.Fatalf("list specializations %v, %v; want unset, shadow_ranger", cs[0].Specialization, cs[1].Specialization)
	}
	created, err := client.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{MemberId: uuid.NewString(), Name: "Bram", Class: "warrior", Appearance: &pb.Appearance{HairColour: 2, SkinShade: 1}})
	if err != nil || created.Specialization != nil {
		t.Fatalf("created specialization %v, %v; want unset", created.Specialization, err)
	}
}

// Every race crosses in the service's order with its bonus and counts
// (FS-KHVYR R7, R14).
func TestListRaces_MapsEveryRaceInOrder(t *testing.T) {
	client := dial(t, &stubService{races: []*Race{
		{ID: "human", Name: "Human", Lore: "The barrow-folk.", Bonus: Attributes{Strength: 1, Agility: 1, Intelligence: 1, Vitality: 1}, Hairstyles: 3, HairColours: 4, SkinShades: 3},
		{ID: "dusk_elf", Name: "Dusk Elf", Lore: "High-born.", Bonus: Attributes{Agility: 2, Intelligence: 3}, Hairstyles: 2, HairColours: 5, SkinShades: 1},
	}})

	got, err := client.ListRaces(context.Background(), &emptypb.Empty{})

	if err != nil {
		t.Fatalf("list races: %v", err)
	}
	want := &pb.ListRacesResponse{Races: []*pb.Race{
		{Id: "human", Name: "Human", Lore: "The barrow-folk.", Bonus: &pb.Attributes{Strength: 1, Agility: 1, Intelligence: 1, Vitality: 1}, Hairstyles: 3, HairColours: 4, SkinShades: 3},
		{Id: "dusk_elf", Name: "Dusk Elf", Lore: "High-born.", Bonus: &pb.Attributes{Agility: 2, Intelligence: 3}, Hairstyles: 2, HairColours: 5, SkinShades: 1},
	}}
	if !proto.Equal(got, want) {
		t.Fatalf("got %v, want %v", got, want)
	}
}

func TestHandler_ErrorCodes(t *testing.T) {
	member, id := uuid.NewString(), uuid.NewString()
	tests := []struct {
		name string
		err  error
		call func(pb.CharacterServiceClient) error
		want codes.Code
	}{
		{"create invalid", commonconstants.ErrInvalidInput, func(c pb.CharacterServiceClient) error {
			_, err := c.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{MemberId: member, Name: "", Class: "warrior", Appearance: &pb.Appearance{HairColour: 2, SkinShade: 1}})
			return err
		}, codes.InvalidArgument},
		{"create taken name", commonconstants.ErrDuplicateResource, func(c pb.CharacterServiceClient) error {
			_, err := c.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{MemberId: member, Name: "aldric", Class: "warrior", Appearance: &pb.Appearance{HairColour: 2, SkinShade: 1}})
			return err
		}, codes.AlreadyExists},
		{"create with non-uuid member", nil, func(c pb.CharacterServiceClient) error {
			_, err := c.CreateCharacter(context.Background(), &pb.CreateCharacterRequest{MemberId: "nope", Name: "a", Class: "warrior"})
			return err
		}, codes.InvalidArgument},
		{"get not found", commonconstants.ErrNotFound, func(c pb.CharacterServiceClient) error {
			_, err := c.GetCharacter(context.Background(), &pb.GetCharacterRequest{MemberId: member, CharacterId: id})
			return err
		}, codes.NotFound},
		{"get non-uuid character", nil, func(c pb.CharacterServiceClient) error {
			_, err := c.GetCharacter(context.Background(), &pb.GetCharacterRequest{MemberId: member, CharacterId: "nope"})
			return err
		}, codes.InvalidArgument},
		{"delete not found", commonconstants.ErrNotFound, func(c pb.CharacterServiceClient) error {
			_, err := c.DeleteCharacter(context.Background(), &pb.DeleteCharacterRequest{MemberId: member, CharacterId: id})
			return err
		}, codes.NotFound},
		{"list with no member", nil, func(c pb.CharacterServiceClient) error {
			_, err := c.ListCharacters(context.Background(), &pb.ListCharactersRequest{})
			return err
		}, codes.InvalidArgument},
		{"list races failed", errors.New("db down"), func(c pb.CharacterServiceClient) error {
			_, err := c.ListRaces(context.Background(), &emptypb.Empty{})
			return err
		}, codes.Internal},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			client := dial(t, &stubService{err: tt.err})

			err := tt.call(client)

			if got := status.Code(err); got != tt.want {
				t.Fatalf("code = %v (%v), want %v", got, err, tt.want)
			}
		})
	}
}

func TestDeleteCharacter_Success_ReturnsEmpty(t *testing.T) {
	client := dial(t, &stubService{})

	if _, err := client.DeleteCharacter(context.Background(), &pb.DeleteCharacterRequest{MemberId: uuid.NewString(), CharacterId: uuid.NewString()}); err != nil {
		t.Fatalf("delete: %v", err)
	}
}
