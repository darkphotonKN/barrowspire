package character

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/google/uuid"
)

// fakeRepo records what the service hands it and returns canned results. The
// SQL-level rules (member scoping, case-insensitive uniqueness) are proven
// against Postgres in repository_test.go.
type fakeRepo struct {
	created   *Character
	createErr error

	listed    uuid.UUID
	list      []*Character
	got       [2]uuid.UUID
	get       *Character
	getErr    error
	deleted   [2]uuid.UUID
	deleteErr error

	grants   map[[2]uuid.UUID]bool
	grantErr error

	// the passive ranks get holds, and the spends written into them
	ranks       passivetree.Ranks
	spendWrites []PassiveSpend
	spendErr    error

	races    []*Race
	racesErr error
}

func (f *fakeRepo) ListRaces(ctx context.Context) ([]*Race, error) {
	return f.races, f.racesErr
}

func (f *fakeRepo) Create(ctx context.Context, c *Character) (*Character, error) {
	if f.createErr != nil {
		return nil, f.createErr
	}
	f.created = c
	out := *c
	out.Level, out.Exp = 1, 0
	return &out, nil
}

func (f *fakeRepo) ListByPlayer(ctx context.Context, playerID uuid.UUID) ([]*Character, error) {
	f.listed = playerID
	return f.list, nil
}

func (f *fakeRepo) GetByPlayer(ctx context.Context, playerID, id uuid.UUID) (*Character, error) {
	f.got = [2]uuid.UUID{playerID, id}
	return f.get, f.getErr
}

// ApplyExperienceGrant keeps one character and the grants recorded against it,
// so a replay is seen the way the grant table's key sees it.
func (f *fakeRepo) ApplyExperienceGrant(ctx context.Context, grant ExperienceGrant, apply func(*Character)) (*Character, error) {
	if f.grantErr != nil {
		return nil, f.grantErr
	}
	c := f.get
	if c == nil || c.ID != grant.CharacterID || c.PlayerID != grant.MemberID || c.DeletedAt != nil {
		return nil, commonconstants.ErrNotFound
	}
	key := [2]uuid.UUID{grant.SessionID, grant.CharacterID}
	if f.grants[key] {
		return nil, commonconstants.ErrAlreadyProcessed
	}
	if f.grants == nil {
		f.grants = map[[2]uuid.UUID]bool{}
	}
	f.grants[key] = true
	apply(c)
	out := *c
	return &out, nil
}

// SpendPassivePoint holds get's ranks the way the row lock would: decide sees
// them, and only a true answer writes the spend's rank.
func (f *fakeRepo) SpendPassivePoint(ctx context.Context, spend PassiveSpend, decide func(*Character) (bool, error)) (*Character, error) {
	if f.spendErr != nil {
		return nil, f.spendErr
	}
	c := f.get
	if c == nil || c.ID != spend.CharacterID || c.PlayerID != spend.MemberID || c.DeletedAt != nil {
		return nil, commonconstants.ErrNotFound
	}
	locked := *c
	locked.PassiveRanks = passivetree.Ranks{}
	for node, rank := range f.ranks {
		locked.PassiveRanks[node] = rank
	}
	write, err := decide(&locked)
	if err != nil {
		return nil, err
	}
	if write {
		f.spendWrites = append(f.spendWrites, spend)
		if f.ranks == nil {
			f.ranks = passivetree.Ranks{}
		}
		f.ranks[spend.NodeID] = spend.Rank
		locked.PassiveRanks[spend.NodeID] = spend.Rank
	}
	return &locked, nil
}

func (f *fakeRepo) SoftDelete(ctx context.Context, playerID, id uuid.UUID) error {
	f.deleted = [2]uuid.UUID{playerID, id}
	return f.deleteErr
}

func TestCreateCharacter_Validation(t *testing.T) {
	member := uuid.New()
	tests := []struct {
		name     string
		in       CharacterCreate
		wantErr  error
		wantName string
	}{
		{"valid warrior", CharacterCreate{member, "Aldric", "warrior"}, nil, "Aldric"},
		{"valid mage", CharacterCreate{member, "Mira", "mage"}, nil, "Mira"},
		{"valid archer", CharacterCreate{member, "Fen", "archer"}, nil, "Fen"},
		{"valid mercenary", CharacterCreate{member, "Corvin", "mercenary"}, nil, "Corvin"},
		{"name is trimmed", CharacterCreate{member, "  Aldric \t", "warrior"}, nil, "Aldric"},
		{"name of exactly 32", CharacterCreate{member, strings.Repeat("a", 32), "mage"}, nil, strings.Repeat("a", 32)},
		{"32 multibyte runes", CharacterCreate{member, strings.Repeat("é", 32), "mage"}, nil, strings.Repeat("é", 32)},
		{"unknown class", CharacterCreate{member, "Aldric", "paladin"}, commonconstants.ErrInvalidInput, ""},
		{"class is case-sensitive", CharacterCreate{member, "Aldric", "Warrior"}, commonconstants.ErrInvalidInput, ""},
		{"empty class", CharacterCreate{member, "Aldric", ""}, commonconstants.ErrInvalidInput, ""},
		{"empty name", CharacterCreate{member, "", "warrior"}, commonconstants.ErrInvalidInput, ""},
		{"blank name", CharacterCreate{member, "   ", "warrior"}, commonconstants.ErrInvalidInput, ""},
		{"name over 32", CharacterCreate{member, strings.Repeat("a", 33), "warrior"}, commonconstants.ErrInvalidInput, ""},
		{"no member", CharacterCreate{uuid.Nil, "Aldric", "warrior"}, commonconstants.ErrInvalidInput, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &fakeRepo{}
			svc := NewService(repo, nil)

			got, err := svc.CreateCharacter(context.Background(), tt.in)

			if tt.wantErr != nil {
				if !errors.Is(err, tt.wantErr) {
					t.Fatalf("err = %v, want %v", err, tt.wantErr)
				}
				if repo.created != nil {
					t.Fatalf("repo was written despite invalid input")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected err: %v", err)
			}
			if repo.created.PlayerID != member || repo.created.ClassID != tt.in.Class || repo.created.Name != tt.wantName {
				t.Fatalf("stored %+v, want member %s class %s name %q", repo.created, member, tt.in.Class, tt.wantName)
			}
			if got.Level != 1 || got.Exp != 0 {
				t.Fatalf("got level %d exp %d, want 1/0", got.Level, got.Exp)
			}
		})
	}
}

// A name is one word, so a whisper's "@Name message" always finds the whole
// name (FS-KCQ06 §Requirements 17). The trim runs first, so only whitespace
// left inside the name refuses it.
func TestCreateCharacter_NameIsOneWord(t *testing.T) {
	member := uuid.New()
	tests := []struct {
		name     string
		in       string
		wantErr  bool
		wantName string
	}{
		{"space", "Dark Knight", true, ""},
		{"tab", "Dark\tKnight", true, ""},
		{"ideographic space", "Dark\u3000Knight", true, ""},
		{"newline", "Dark\nKnight", true, ""},
		{"no-break space", "Dark\u00a0Knight", true, ""},
		{"zero-width no-break space", "Dark\ufeffKnight", true, ""},
		{"leading zero-width no-break space", "\ufeffAldric", true, ""},
		{"inner space survives the trim", "  Dark Knight  ", true, ""},
		{"one word", "Aldric", false, "Aldric"},
		{"leading and trailing spaces are trimmed", "  Aldric  ", false, "Aldric"},
		{"leading tab and trailing ideographic space are trimmed", "\tAldric\u3000", false, "Aldric"},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &fakeRepo{}
			svc := NewService(repo, nil)

			_, err := svc.CreateCharacter(context.Background(), CharacterCreate{member, tt.in, "warrior"})

			if tt.wantErr {
				if !errors.Is(err, commonconstants.ErrInvalidInput) {
					t.Fatalf("err = %v, want ErrInvalidInput", err)
				}
				if !strings.Contains(err.Error(), "A hero's name is one word.") {
					t.Fatalf("err = %q, want it to say \"A hero's name is one word.\"", err)
				}
				if repo.created != nil {
					t.Fatalf("repo was written for %q", tt.in)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected err: %v", err)
			}
			if repo.created.Name != tt.wantName {
				t.Fatalf("stored name %q, want %q", repo.created.Name, tt.wantName)
			}
		})
	}
}

func TestCreateCharacter_TakenName_IsAlreadyExists(t *testing.T) {
	svc := NewService(&fakeRepo{createErr: commonconstants.ErrDuplicateResource}, nil)

	_, err := svc.CreateCharacter(context.Background(), CharacterCreate{uuid.New(), "Aldric", "warrior"})

	if !errors.Is(err, commonconstants.ErrDuplicateResource) {
		t.Fatalf("err = %v, want ErrDuplicateResource", err)
	}
}

func TestListCharacters_ScopedToMember(t *testing.T) {
	member := uuid.New()
	repo := &fakeRepo{list: []*Character{{Name: "a"}, {Name: "b"}}}
	svc := NewService(repo, nil)

	got, err := svc.ListCharacters(context.Background(), member)

	if err != nil || len(got) != 2 || repo.listed != member {
		t.Fatalf("got %v, %v (listed for %s), want 2 characters for %s", got, err, repo.listed, member)
	}
}

func TestGetAndDeleteCharacter_ScopedToMember(t *testing.T) {
	member, id := uuid.New(), uuid.New()
	repo := &fakeRepo{get: &Character{ID: id}}
	svc := NewService(repo, nil)

	if _, err := svc.GetCharacter(context.Background(), member, id); err != nil {
		t.Fatalf("get: %v", err)
	}
	if err := svc.DeleteCharacter(context.Background(), member, id); err != nil {
		t.Fatalf("delete: %v", err)
	}
	want := [2]uuid.UUID{member, id}
	if repo.got != want || repo.deleted != want {
		t.Fatalf("scoped get %v delete %v, want %v", repo.got, repo.deleted, want)
	}
}

func TestGetAndDeleteCharacter_NotFound_PassesThrough(t *testing.T) {
	repo := &fakeRepo{getErr: commonconstants.ErrNotFound, deleteErr: commonconstants.ErrNotFound}
	svc := NewService(repo, nil)

	if _, err := svc.GetCharacter(context.Background(), uuid.New(), uuid.New()); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("get err = %v, want ErrNotFound", err)
	}
	if err := svc.DeleteCharacter(context.Background(), uuid.New(), uuid.New()); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("delete err = %v, want ErrNotFound", err)
	}
}

// A grant adds its experience and the level follows the shared table; the
// same run's grant applied again changes nothing. FS-BDA7X §Requirements 25–26.
func TestGrantExperience_AppliedOnce(t *testing.T) {
	member, session := uuid.New(), uuid.New()
	c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
	svc := NewService(&fakeRepo{get: c}, nil)
	grant := ExperienceGrant{SessionID: session, CharacterID: c.ID, MemberID: member, Amount: 120}

	if err := svc.GrantExperience(context.Background(), grant); err != nil {
		t.Fatalf("first grant: %v", err)
	}
	err := svc.GrantExperience(context.Background(), grant)

	if !errors.Is(err, commonconstants.ErrAlreadyProcessed) {
		t.Fatalf("replay err = %v, want ErrAlreadyProcessed", err)
	}
	if c.Exp != 120 || c.Level != 2 {
		t.Fatalf("after replay exp %d level %d, want 120 / 2", c.Exp, c.Level)
	}
}

// Levels follow total experience, may cross several at once, stop at the cap,
// and never drop below the stored level. FS-BDA7X §Requirements 15–16, 25.
func TestGrantExperience_LevelFollowsTheTable(t *testing.T) {
	tests := []struct {
		name        string
		level       int32
		exp, amount int64
		wantLevel   int32
		wantExp     int64
	}{
		{"below a threshold", 1, 0, 99, 1, 99},
		{"several levels at once", 1, 0, 600, 5, 600},
		{"at the cap experience accumulates", 20, 40000, 500, 20, 40500},
		{"never below the stored level", 6, 10, 10, 6, 20},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			member := uuid.New()
			c := &Character{ID: uuid.New(), PlayerID: member, Level: tt.level, Exp: tt.exp}
			svc := NewService(&fakeRepo{get: c}, nil)

			err := svc.GrantExperience(context.Background(), ExperienceGrant{SessionID: uuid.New(), CharacterID: c.ID, MemberID: member, Amount: tt.amount})

			if err != nil {
				t.Fatalf("grant: %v", err)
			}
			if c.Level != tt.wantLevel || c.Exp != tt.wantExp {
				t.Fatalf("level %d exp %d, want %d / %d", c.Level, c.Exp, tt.wantLevel, tt.wantExp)
			}
		})
	}
}

// A grant with no run, character or member, or nothing to add, is not one.
func TestGrantExperience_Invalid(t *testing.T) {
	valid := ExperienceGrant{SessionID: uuid.New(), CharacterID: uuid.New(), MemberID: uuid.New(), Amount: 10}
	tests := []struct {
		name string
		edit func(g *ExperienceGrant)
	}{
		{"no run", func(g *ExperienceGrant) { g.SessionID = uuid.Nil }},
		{"no character", func(g *ExperienceGrant) { g.CharacterID = uuid.Nil }},
		{"no member", func(g *ExperienceGrant) { g.MemberID = uuid.Nil }},
		{"nothing to add", func(g *ExperienceGrant) { g.Amount = 0 }},
		{"negative", func(g *ExperienceGrant) { g.Amount = -5 }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			grant := valid
			tt.edit(&grant)

			err := NewService(&fakeRepo{}, nil).GrantExperience(context.Background(), grant)

			if !errors.Is(err, commonconstants.ErrInvalidInput) {
				t.Fatalf("err = %v, want ErrInvalidInput", err)
			}
		})
	}
}

// Another member's, a deleted and an unknown character all pass through as
// not found, for the consumer to drop. FS-BDA7X §Requirements 27.
func TestGrantExperience_NotTheMembersLiveCharacter_NotFound(t *testing.T) {
	member := uuid.New()
	deletedAt := time.Now()
	live := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
	dead := &Character{ID: uuid.New(), PlayerID: member, Level: 1, DeletedAt: &deletedAt}
	tests := []struct {
		name   string
		stored *Character
		grant  ExperienceGrant
	}{
		{"another member's", live, ExperienceGrant{SessionID: uuid.New(), CharacterID: live.ID, MemberID: uuid.New(), Amount: 10}},
		{"deleted", dead, ExperienceGrant{SessionID: uuid.New(), CharacterID: dead.ID, MemberID: member, Amount: 10}},
		{"unknown", live, ExperienceGrant{SessionID: uuid.New(), CharacterID: uuid.New(), MemberID: member, Amount: 10}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := NewService(&fakeRepo{get: tt.stored}, nil).GrantExperience(context.Background(), tt.grant)

			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
			if tt.stored.Exp != 0 {
				t.Fatalf("character changed: exp %d", tt.stored.Exp)
			}
		})
	}
}

// A character's specialization is the one its held tier-6 node grants, read
// through the shared tree definition, on every read; none before the pick
// and none on a new character. FS-E1ZDG §B R4–R5.
func TestCharacterReads_SpecializationFromTheHeldSpecializationNode(t *testing.T) {
	tests := []struct {
		name  string
		class string
		ranks passivetree.Ranks
		want  string
	}{
		{"no ranks", "warrior", nil, ""},
		{"no specialization node", "warrior", passivetree.Ranks{"warrior.r1": 1, "warrior.t3": 1, "warrior.m4": 1}, ""},
		{"guardian", "warrior", passivetree.Ranks{"warrior.t6a": 1}, "guardian"},
		{"berserker", "warrior", passivetree.Ranks{"warrior.m4": 1, "warrior.t6b": 1}, "berserker"},
		{"spellwarden", "mage", passivetree.Ranks{"mage.t6a": 1}, "spellwarden"},
		{"pyromancer", "mage", passivetree.Ranks{"mage.t6b": 1}, "pyromancer"},
		{"hunter", "archer", passivetree.Ranks{"archer.t6a": 1}, "hunter"},
		{"shadow ranger", "archer", passivetree.Ranks{"archer.t6b": 1}, "shadow_ranger"},
		{"duelist", "mercenary", passivetree.Ranks{"mercenary.t6a": 1}, "duelist"},
		{"sellsword", "mercenary", passivetree.Ranks{"mercenary.t6b": 1}, "sellsword"},
		{"another class's node is none", "warrior", passivetree.Ranks{"mage.t6b": 1}, ""},
		{"rank 0 is not held", "warrior", passivetree.Ranks{"warrior.t6a": 0}, ""},
		{"unknown class is none", "bard", passivetree.Ranks{"bard.t6a": 1}, ""},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			held := func() *Character { return &Character{ID: uuid.New(), ClassID: tt.class, PassiveRanks: tt.ranks} }
			repo := &fakeRepo{get: held(), list: []*Character{held()}}
			svc := NewService(repo, nil)

			got, err := svc.GetCharacter(context.Background(), uuid.New(), repo.get.ID)
			if err != nil || got.Specialization != tt.want {
				t.Fatalf("get: specialization %q, %v; want %q", got.Specialization, err, tt.want)
			}
			list, err := svc.ListCharacters(context.Background(), uuid.New())
			if err != nil || list[0].Specialization != tt.want {
				t.Fatalf("list: specialization %q, %v; want %q", list[0].Specialization, err, tt.want)
			}
		})
	}
}

func TestCreateCharacter_HasNoSpecialization(t *testing.T) {
	svc := NewService(&fakeRepo{}, nil)

	got, err := svc.CreateCharacter(context.Background(), CharacterCreate{MemberID: uuid.New(), Name: "Bram", Class: "warrior"})

	if err != nil || got.Specialization != "" {
		t.Fatalf("created specialization %q, %v; want none", got.Specialization, err)
	}
}

// The catalogue is the repository's, in its order (FS-KHVYR R7): the service
// neither reorders nor filters it, and a read failure passes through.
func TestListRaces_TheRepositorysRacesInOrder(t *testing.T) {
	human := &Race{ID: "human", Bonus: Attributes{Strength: 1, Agility: 1, Intelligence: 1, Vitality: 1}}
	orc := &Race{ID: "orc", Bonus: Attributes{Strength: 3, Vitality: 2}}
	svc := NewService(&fakeRepo{races: []*Race{human, orc}}, nil)

	got, err := svc.ListRaces(context.Background())

	if err != nil || len(got) != 2 || got[0] != human || got[1] != orc {
		t.Fatalf("got %v, %v, want [human, orc]", got, err)
	}

	boom := errors.New("db down")
	if _, err := NewService(&fakeRepo{racesErr: boom}, nil).ListRaces(context.Background()); !errors.Is(err, boom) {
		t.Fatalf("err = %v, want it to wrap %v", err, boom)
	}
}
