package character

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/common/apperr"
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

	// the keyed grants recorded, by key and character
	keyedGrants map[keyedGrantID]bool

	// the passive ranks get holds, and the spends written into them
	ranks       passivetree.Ranks
	spendWrites []PassiveSpend
	spendErr    error

	// the resets handed in, and the canned answer
	resets   []PassiveReset
	reset    *PassiveResetResult
	resetErr error

	races    []*Race
	racesErr error
	// raceErr fails GetRace, as a database outage would
	raceErr error
}

func (f *fakeRepo) ListRaces(ctx context.Context) ([]*Race, error) {
	return f.races, f.racesErr
}

// catalogue is the seeded counts (FS-KHVYR R4): every race offers 3
// hairstyles, 4 hair colours and 3 skin shades.
var catalogue = map[string]*Race{
	"human":     {ID: "human", Hairstyles: 3, HairColours: 4, SkinShades: 3},
	"orc":       {ID: "orc", Hairstyles: 3, HairColours: 4, SkinShades: 3},
	"dusk_elf":  {ID: "dusk_elf", Hairstyles: 3, HairColours: 4, SkinShades: 3},
	"erfanthan": {ID: "erfanthan", Hairstyles: 3, HairColours: 4, SkinShades: 3},
}

func (f *fakeRepo) GetRace(ctx context.Context, id string) (*Race, error) {
	if f.raceErr != nil {
		return nil, f.raceErr
	}
	race, ok := catalogue[id]
	if !ok {
		return nil, commonconstants.ErrNotFound
	}
	return race, nil
}

// create is a create with good choices: a Human man with the warrior's picks.
func create(member uuid.UUID, name, class string) CharacterCreate {
	return CharacterCreate{
		MemberID: member, Name: name, Class: class,
		Race: "human", Gender: GenderMale, Appearance: Appearance{Hairstyle: 0, HairColour: 2, SkinShade: 1},
	}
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

// keyedGrantID is a keyed grant's identity: the caller's key and the character.
type keyedGrantID struct {
	key         string
	characterID uuid.UUID
}

// ApplyKeyedExperienceGrant keeps one character and the keyed grants recorded
// against it, so a replay is seen the way the keyed grant table's key sees it:
// nothing added, the level and experience held now answered.
func (f *fakeRepo) ApplyKeyedExperienceGrant(ctx context.Context, grant KeyedExperienceGrant, apply func(*Character)) (*KeyedExperienceResult, error) {
	if f.grantErr != nil {
		return nil, f.grantErr
	}
	c := f.get
	if c == nil || c.ID != grant.CharacterID || c.PlayerID != grant.MemberID || c.DeletedAt != nil {
		return nil, commonconstants.ErrNotFound
	}
	id := keyedGrantID{grant.Key, grant.CharacterID}
	if f.keyedGrants[id] {
		return &KeyedExperienceResult{Applied: false, Level: c.Level, Exp: c.Exp}, nil
	}
	if f.keyedGrants == nil {
		f.keyedGrants = map[keyedGrantID]bool{}
	}
	f.keyedGrants[id] = true
	apply(c)
	return &KeyedExperienceResult{Applied: true, Level: c.Level, Exp: c.Exp}, nil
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

// ResetPassiveRanks records the reset handed in and answers the canned
// result; the transaction itself is proven against Postgres in
// passive_reset_repository_test.go.
func (f *fakeRepo) ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error) {
	f.resets = append(f.resets, reset)
	return f.reset, f.resetErr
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
		{"valid warrior", create(member, "Aldric", "warrior"), nil, "Aldric"},
		{"valid mage", create(member, "Mira", "mage"), nil, "Mira"},
		{"valid archer", create(member, "Fen", "archer"), nil, "Fen"},
		{"valid mercenary", create(member, "Corvin", "mercenary"), nil, "Corvin"},
		{"name is trimmed", create(member, "  Aldric \t", "warrior"), nil, "Aldric"},
		{"name of exactly 32", create(member, strings.Repeat("a", 32), "mage"), nil, strings.Repeat("a", 32)},
		{"32 multibyte runes", create(member, strings.Repeat("é", 32), "mage"), nil, strings.Repeat("é", 32)},
		{"unknown class", create(member, "Aldric", "paladin"), commonconstants.ErrInvalidInput, ""},
		{"class is case-sensitive", create(member, "Aldric", "Warrior"), commonconstants.ErrInvalidInput, ""},
		{"empty class", create(member, "Aldric", ""), commonconstants.ErrInvalidInput, ""},
		{"empty name", create(member, "", "warrior"), commonconstants.ErrInvalidInput, ""},
		{"blank name", create(member, "   ", "warrior"), commonconstants.ErrInvalidInput, ""},
		{"name over 32", create(member, strings.Repeat("a", 33), "warrior"), commonconstants.ErrInvalidInput, ""},
		{"no member", create(uuid.Nil, "Aldric", "warrior"), commonconstants.ErrInvalidInput, ""},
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

			_, err := svc.CreateCharacter(context.Background(), create(member, tt.in, "warrior"))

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

// The creator's choices are character-service's rule (FS-KHVYR R11): a race
// the table has, a man or a woman, and each pick inside its race's range. A
// refusal is ErrInvalidInput with R11's reason in its text, for the log, the
// way a spaced name is; it carries no client-safe detail, so the gateway
// answers the generic 400 (FS-22WKC R9). Nothing is written. The checks run
// after the class and before the name.
func TestCreateCharacter_Choices(t *testing.T) {
	member := uuid.New()
	with := func(edit func(*CharacterCreate)) CharacterCreate {
		in := create(member, "Aldric", "warrior")
		edit(&in)
		return in
	}
	tests := []struct {
		name       string
		in         CharacterCreate
		wantReason string
	}{
		{"orc woman at the top of every range", with(func(c *CharacterCreate) {
			c.Race, c.Gender, c.Appearance = "orc", GenderFemale, Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2}
		}), ""},
		{"dusk elf man at zero", with(func(c *CharacterCreate) {
			c.Race, c.Appearance = "dusk_elf", Appearance{}
		}), ""},
		{"unknown race", with(func(c *CharacterCreate) { c.Race = "goblin" }), "No such people."},
		{"empty race", with(func(c *CharacterCreate) { c.Race = "" }), "No such people."},
		{"race is case-sensitive", with(func(c *CharacterCreate) { c.Race = "Orc" }), "No such people."},
		{"gender other", with(func(c *CharacterCreate) { c.Gender = "other" }), "A hero is a man or a woman."},
		{"empty gender", with(func(c *CharacterCreate) { c.Gender = "" }), "A hero is a man or a woman."},
		{"hairstyle below zero", with(func(c *CharacterCreate) { c.Appearance.Hairstyle = -1 }), "No such hairstyle for that people."},
		{"hairstyle at the count", with(func(c *CharacterCreate) { c.Appearance.Hairstyle = 3 }), "No such hairstyle for that people."},
		{"hair colour below zero", with(func(c *CharacterCreate) { c.Appearance.HairColour = -1 }), "No such hair colour for that people."},
		{"hair colour at the count", with(func(c *CharacterCreate) { c.Appearance.HairColour = 4 }), "No such hair colour for that people."},
		{"skin shade below zero", with(func(c *CharacterCreate) { c.Appearance.SkinShade = -1 }), "No such skin shade for that people."},
		{"skin shade at the count", with(func(c *CharacterCreate) { c.Appearance.SkinShade = 3 }), "No such skin shade for that people."},
		{"bad choices on a spaced name refuse the choices first", with(func(c *CharacterCreate) {
			c.Name, c.Race = "Dark Knight", "goblin"
		}), "No such people."},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			repo := &fakeRepo{}
			svc := NewService(repo, nil)

			got, err := svc.CreateCharacter(context.Background(), tt.in)

			if tt.wantReason != "" {
				assertRefusedFor(t, err, tt.wantReason)
				if repo.created != nil {
					t.Fatalf("repo was written despite a refusal")
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected err: %v", err)
			}
			stored := repo.created
			if stored.RaceID != tt.in.Race || stored.Gender != tt.in.Gender || stored.Appearance != tt.in.Appearance {
				t.Fatalf("stored %s/%s/%+v, want %s/%s/%+v", stored.RaceID, stored.Gender, stored.Appearance, tt.in.Race, tt.in.Gender, tt.in.Appearance)
			}
			if got.RaceID != tt.in.Race || got.Gender != tt.in.Gender || got.Appearance != tt.in.Appearance {
				t.Fatalf("returned %s/%s/%+v", got.RaceID, got.Gender, got.Appearance)
			}
		})
	}
}

// A bad class still reads "unknown class" with bad choices beside it: the
// class check runs first (FS-KHVYR R11).
func TestCreateCharacter_BadClassBeforeBadChoices(t *testing.T) {
	in := create(uuid.New(), "Aldric", "paladin")
	in.Race, in.Gender = "goblin", "other"

	_, err := NewService(&fakeRepo{}, nil).CreateCharacter(context.Background(), in)

	if !errors.Is(err, commonconstants.ErrInvalidInput) || !strings.Contains(err.Error(), "unknown class") {
		t.Fatalf("err = %v, want unknown class", err)
	}
	if strings.Contains(err.Error(), "No such people.") {
		t.Fatalf("a bad class carries no choice reason: %v", err)
	}
}

// A race deleted between the check and the insert is refused by the foreign
// key, and answered as the unknown-race refusal (FS-KHVYR Edge States). A
// failed race read is the database's failure, not the member's.
func TestCreateCharacter_RaceGoneOrUnreadable(t *testing.T) {
	_, err := NewService(&fakeRepo{createErr: ErrUnknownRace}, nil).
		CreateCharacter(context.Background(), create(uuid.New(), "Aldric", "warrior"))
	assertRefusedFor(t, err, "No such people.")

	boom := errors.New("db down")
	repo := &fakeRepo{raceErr: boom}
	_, err = NewService(repo, nil).CreateCharacter(context.Background(), create(uuid.New(), "Aldric", "warrior"))
	if !errors.Is(err, boom) || errors.Is(err, commonconstants.ErrInvalidInput) || repo.created != nil {
		t.Fatalf("race read failed: err = %v, created %v; want the failure, nothing written", err, repo.created)
	}
}

// assertRefusedFor pins a refused choice: ErrInvalidInput, R11's reason in
// the text the Status interceptor logs, and no client-safe detail riding it.
func assertRefusedFor(t *testing.T, err error, reason string) {
	t.Helper()
	if !errors.Is(err, commonconstants.ErrInvalidInput) {
		t.Fatalf("err = %v, want ErrInvalidInput", err)
	}
	if !strings.Contains(err.Error(), reason) {
		t.Fatalf("err = %q, want it to say %q", err, reason)
	}
	if detail, ok := apperr.DetailOf(err); ok {
		t.Fatalf("refusal carries client-safe detail %q; the reason stays server-side", detail)
	}
}

func TestCreateCharacter_TakenName_IsAlreadyExists(t *testing.T) {
	svc := NewService(&fakeRepo{createErr: commonconstants.ErrDuplicateResource}, nil)

	_, err := svc.CreateCharacter(context.Background(), create(uuid.New(), "Aldric", "warrior"))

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

	got, err := svc.CreateCharacter(context.Background(), create(uuid.New(), "Bram", "warrior"))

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
