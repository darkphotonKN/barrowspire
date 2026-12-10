package character

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/google/uuid"
	amqp "github.com/rabbitmq/amqp091-go"
)

// maxNameLength matches characters.name VARCHAR(32), counted in characters.
const maxNameLength = 32

// classes is the closed set a character may be (FS-BDA7X R3; FS-MAMHR R4).
var classes = map[string]bool{"warrior": true, "mage": true, "archer": true, "mercenary": true}

// splitsAName reports whether r would break a name in two. U+FEFF counts although Go's
// unicode.IsSpace leaves it out, because the client's whisper parse (JS \s) splits on it.
func splitsAName(r rune) bool { return unicode.IsSpace(r) || r == '\uFEFF' }

// withSpecialization sets c's specialization from the tier-6 node it holds,
// through the shared table (FS-E1ZDG R4, R7): none before the pick, and none
// for a node of another class.
func withSpecialization(c *Character) *Character {
	c.Specialization, _ = passivetree.SpecializationOf(c.ClassID, c.PassiveRanks)
	return c
}

type service struct {
	repo      Repository
	publishCh *amqp.Channel
}

// Repository is what the service needs from persistence. Every read and delete
// is scoped by the owning member; a miss (another member's, deleted, unknown)
// is commonconstants.ErrNotFound, and a taken name is ErrDuplicateResource.
type Repository interface {
	Create(ctx context.Context, character *Character) (*Character, error)
	ListByPlayer(ctx context.Context, playerID uuid.UUID) ([]*Character, error)
	GetByPlayer(ctx context.Context, playerID, id uuid.UUID) (*Character, error)
	SoftDelete(ctx context.Context, playerID, id uuid.UUID) error
	// ApplyExperienceGrant records the grant and applies it to the member's
	// live character in one transaction. A grant already recorded is
	// ErrAlreadyProcessed; a character that is not the member's live one is
	// ErrNotFound. Either way nothing changes.
	ApplyExperienceGrant(ctx context.Context, grant ExperienceGrant, apply func(*Character)) (*Character, error)
	// ApplyKeyedExperienceGrant locks the member's live character and, for a
	// key not yet recorded for it, records the grant and runs apply, writing
	// the level and experience back, in one transaction. A known key runs
	// nothing and answers Applied false with the level and experience held
	// now. A character that is not the member's live one is ErrNotFound, with
	// nothing recorded.
	ApplyKeyedExperienceGrant(ctx context.Context, grant KeyedExperienceGrant, apply func(*Character)) (*KeyedExperienceResult, error)
	// SpendPassivePoint locks the member's live character, reads its ranks
	// onto it and asks decide whether to write the spend's rank; the
	// character comes back with the ranks held after. decide's error is
	// returned as is with nothing written; a character that is not the
	// member's live one is ErrNotFound.
	SpendPassivePoint(ctx context.Context, spend PassiveSpend, decide func(*Character) (bool, error)) (*Character, error)
	// ResetPassiveRanks locks the member's live character as SpendPassivePoint
	// does and, for a reset id not yet recorded for it, records the id and
	// deletes every rank it holds. A known reset id deletes nothing and
	// answers the ranks held now. A character that is not the member's live
	// one is ErrNotFound, with nothing recorded or deleted.
	ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error)
	// ListRaces reads every race in catalogue order (FS-KHVYR R7).
	ListRaces(ctx context.Context) ([]*Race, error)
	// GetRace reads one race; an id no row has is ErrNotFound.
	GetRace(ctx context.Context, id string) (*Race, error)
}

// ErrUnknownRace is a create the races foreign key refused: the race was
// deleted between the service's check and the insert (FS-KHVYR Edge States).
var ErrUnknownRace = fmt.Errorf("unknown race: %w", commonconstants.ErrInvalidInput)

// R11's reasons. A refusal says its reason in the error's text, which the
// Status interceptor logs; the client gets the generic 400, as for a spaced
// name (FS-KHVYR R11, FS-22WKC R9).
const (
	reasonNoSuchPeople = "No such people."
	reasonGender       = "A hero is a man or a woman."
)

func NewService(repo Repository, ch *amqp.Channel) *service {
	return &service{repo: repo, publishCh: ch}
}

func (s *service) CreateCharacter(ctx context.Context, in CharacterCreate) (*Character, error) {
	name := strings.TrimSpace(in.Name)
	if in.MemberID == uuid.Nil {
		return nil, fmt.Errorf("create character: member required: %w", commonconstants.ErrInvalidInput)
	}
	if !classes[in.Class] {
		return nil, fmt.Errorf("create character: unknown class %q: %w", in.Class, commonconstants.ErrInvalidInput)
	}
	if err := s.checkChoices(ctx, in); err != nil {
		return nil, fmt.Errorf("create character: %w", err)
	}
	if n := utf8.RuneCountInString(name); n < 1 || n > maxNameLength {
		return nil, fmt.Errorf("create character: name must be 1-%d characters: %w", maxNameLength, commonconstants.ErrInvalidInput)
	}
	// one word, so a whisper's "@Name message" finds the whole name (FS-KCQ06 R17)
	if strings.IndexFunc(name, splitsAName) >= 0 {
		return nil, fmt.Errorf("create character: A hero's name is one word.: %w", commonconstants.ErrInvalidInput)
	}

	created, err := s.repo.Create(ctx, &Character{
		ID:         uuid.New(),
		PlayerID:   in.MemberID,
		ClassID:    in.Class,
		Name:       name,
		RaceID:     in.Race,
		Gender:     in.Gender,
		Appearance: in.Appearance,
	})
	if errors.Is(err, ErrUnknownRace) {
		return nil, fmt.Errorf("create character: %s: %w", reasonNoSuchPeople, err)
	}
	if err != nil {
		return nil, fmt.Errorf("create character: %w", err)
	}
	return withSpecialization(created), nil
}

// checkChoices holds the creator's choices to the race table (FS-KHVYR R11):
// a race it has, a man or a woman, and each pick in 0 <= pick < its race's
// count. A refusal is ErrInvalidInput naming R11's reason; a failed race read
// is returned as is.
func (s *service) checkChoices(ctx context.Context, in CharacterCreate) error {
	if in.Race == "" {
		return fmt.Errorf("no race: %s: %w", reasonNoSuchPeople, commonconstants.ErrInvalidInput)
	}
	race, err := s.repo.GetRace(ctx, in.Race)
	if errors.Is(err, commonconstants.ErrNotFound) {
		return fmt.Errorf("race %q: %s: %w", in.Race, reasonNoSuchPeople, commonconstants.ErrInvalidInput)
	}
	if err != nil {
		return fmt.Errorf("read race %q: %w", in.Race, err)
	}
	if in.Gender != GenderMale && in.Gender != GenderFemale {
		return fmt.Errorf("gender %q: %s: %w", in.Gender, reasonGender, commonconstants.ErrInvalidInput)
	}
	picks := []struct {
		what, reason string
		pick, count  int32
	}{
		{"hairstyle", "No such hairstyle for that people.", in.Appearance.Hairstyle, race.Hairstyles},
		{"hair colour", "No such hair colour for that people.", in.Appearance.HairColour, race.HairColours},
		{"skin shade", "No such skin shade for that people.", in.Appearance.SkinShade, race.SkinShades},
	}
	for _, p := range picks {
		if p.pick < 0 || p.pick >= p.count {
			return fmt.Errorf("%s %d of %d: %s: %w", p.what, p.pick, p.count, p.reason, commonconstants.ErrInvalidInput)
		}
	}
	return nil
}

// ListRaces answers the race catalogue in its order, the same for every
// member (FS-KHVYR R7).
func (s *service) ListRaces(ctx context.Context) ([]*Race, error) {
	races, err := s.repo.ListRaces(ctx)
	if err != nil {
		return nil, fmt.Errorf("list races: %w", err)
	}
	return races, nil
}

func (s *service) ListCharacters(ctx context.Context, memberID uuid.UUID) ([]*Character, error) {
	characters, err := s.repo.ListByPlayer(ctx, memberID)
	if err != nil {
		return nil, fmt.Errorf("list characters: %w", err)
	}
	for _, c := range characters {
		withSpecialization(c)
	}
	return characters, nil
}

func (s *service) GetCharacter(ctx context.Context, memberID, id uuid.UUID) (*Character, error) {
	character, err := s.repo.GetByPlayer(ctx, memberID, id)
	if err != nil {
		return nil, fmt.Errorf("get character: %w", err)
	}
	return withSpecialization(character), nil
}

func (s *service) DeleteCharacter(ctx context.Context, memberID, id uuid.UUID) error {
	if err := s.repo.SoftDelete(ctx, memberID, id); err != nil {
		return fmt.Errorf("delete character: %w", err)
	}
	return nil
}

// GrantExperience applies what a run earned a member's character, once per run
// and character. FS-BDA7X §Requirements 25–27.
func (s *service) GrantExperience(ctx context.Context, grant ExperienceGrant) error {
	if grant.SessionID == uuid.Nil || grant.CharacterID == uuid.Nil || grant.MemberID == uuid.Nil {
		return fmt.Errorf("grant experience: session, character and member required: %w", commonconstants.ErrInvalidInput)
	}
	if grant.Amount <= 0 {
		return fmt.Errorf("grant experience: amount %d must be positive: %w", grant.Amount, commonconstants.ErrInvalidInput)
	}

	if _, err := s.repo.ApplyExperienceGrant(ctx, grant, gainExperience(grant.Amount)); err != nil {
		return fmt.Errorf("grant experience: %w", err)
	}
	return nil
}

// gainExperience adds amount to a character's experience and recomputes its
// level, the rule every experience grant follows (FS-BDA7X R15–R16, R25).
func gainExperience(amount int64) func(*Character) {
	return func(c *Character) {
		c.Exp += amount
		// the shared table decides; a level is never taken away, and at the
		// cap the experience still accumulates
		c.Level = max(c.Level, progression.LevelFor(c.Exp))
	}
}

// maxGrantKeyLength is the longest keyed grant key, in characters; the
// keyed_experience_grants check holds the same limit.
const maxGrantKeyLength = 255

// GrantKeyedExperience adds experience to a member's character outside a run,
// once per key and character (FS-VHYYH §F R42). The level follows the run
// grant's rule. A key already recorded for the character is a success that
// added nothing (Applied false); either way the answer carries the level and
// experience after. A missing key, member or character, a key past
// maxGrantKeyLength, or a non-positive amount is ErrInvalidInput; a character
// that is not the member's live one is ErrNotFound.
func (s *service) GrantKeyedExperience(ctx context.Context, grant KeyedExperienceGrant) (*KeyedExperienceResult, error) {
	if grant.Key == "" || grant.CharacterID == uuid.Nil || grant.MemberID == uuid.Nil {
		return nil, fmt.Errorf("grant keyed experience: key, character and member required: %w", commonconstants.ErrInvalidInput)
	}
	if n := utf8.RuneCountInString(grant.Key); n > maxGrantKeyLength {
		return nil, fmt.Errorf("grant keyed experience: key of %d characters past %d: %w", n, maxGrantKeyLength, commonconstants.ErrInvalidInput)
	}
	if grant.Amount <= 0 {
		return nil, fmt.Errorf("grant keyed experience: amount %d must be positive: %w", grant.Amount, commonconstants.ErrInvalidInput)
	}

	result, err := s.repo.ApplyKeyedExperienceGrant(ctx, grant, gainExperience(grant.Amount))
	if err != nil {
		return nil, fmt.Errorf("grant keyed experience: %w", err)
	}
	return result, nil
}

// SpendPassivePoint takes one rank of a passive tree node, deciding the spend
// rule again on what the locked character holds (FS-8RZ51 R13). A target
// already held answers Applied false and writes nothing (R10); a refusal is
// the rule's errcode.Refusal (wrapped; match it with errors.As), with nothing
// written.
func (s *service) SpendPassivePoint(ctx context.Context, spend PassiveSpend) (*PassiveSpendResult, error) {
	if spend.MemberID == uuid.Nil || spend.CharacterID == uuid.Nil || spend.NodeID == "" {
		return nil, fmt.Errorf("spend passive point: member, character and node required: %w", commonconstants.ErrInvalidInput)
	}
	if spend.Rank < 1 {
		return nil, fmt.Errorf("spend passive point: rank %d must be at least 1: %w", spend.Rank, commonconstants.ErrInvalidInput)
	}

	var verdict passivetree.Verdict
	decide := func(c *Character) (bool, error) {
		v, err := passivetree.CheckSpend(c.ClassID, c.Level, c.PassiveRanks, spend.NodeID, spend.Rank)
		var refusal *passivetree.Refusal
		if errors.As(err, &refusal) {
			return false, errcode.Refuse(refusal.Code)
		}
		if err != nil {
			return false, err
		}
		verdict = v
		return v == passivetree.Allowed, nil
	}

	c, err := s.repo.SpendPassivePoint(ctx, spend, decide)
	if err != nil {
		return nil, fmt.Errorf("spend passive point: %w", err)
	}
	return &PassiveSpendResult{Applied: verdict == passivetree.Allowed, Ranks: c.PassiveRanks}, nil
}

// ResetPassiveRanks unlearns the character's whole passive tree: every rank,
// the tree ability and the specialization with them (FS-8RZ51 §Change: A
// reset at the Confessor U3–U8). Points derive from level, so nothing else
// changes. A missing member, character or reset id is ErrInvalidInput.
func (s *service) ResetPassiveRanks(ctx context.Context, reset PassiveReset) (*PassiveResetResult, error) {
	if reset.MemberID == uuid.Nil || reset.CharacterID == uuid.Nil || reset.ResetID == uuid.Nil {
		return nil, fmt.Errorf("reset passive ranks: member, character and reset id required: %w", commonconstants.ErrInvalidInput)
	}
	result, err := s.repo.ResetPassiveRanks(ctx, reset)
	if err != nil {
		return nil, fmt.Errorf("reset passive ranks: %w", err)
	}
	return result, nil
}
