package character

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
)

// The keyed experience grant outside a run (FS-VHYYH §F R42): once per key
// and character, a replay a success that added nothing, the level and
// experience answered either way. The transaction itself is proven against
// Postgres in keyed_experience_repository_test.go.

func keyedGrant(member uuid.UUID, c *Character, key string, amount int64) KeyedExperienceGrant {
	return KeyedExperienceGrant{Key: key, CharacterID: c.ID, MemberID: member, Amount: amount}
}

func TestGrantKeyedExperience_SameKeyTwice_AddsOnce(t *testing.T) {
	member := uuid.New()
	c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
	svc := NewService(&fakeRepo{get: c}, nil)
	grant := keyedGrant(member, c, "quest:"+c.ID.String()+":first_blood:1", 120)

	first, err := svc.GrantKeyedExperience(context.Background(), grant)
	if err != nil {
		t.Fatalf("first grant: %v", err)
	}
	again, err := svc.GrantKeyedExperience(context.Background(), grant)

	if err != nil {
		t.Fatalf("replay: %v", err)
	}
	if want := (KeyedExperienceResult{Applied: true, Level: 2, Exp: 120}); *first != want {
		t.Fatalf("first = %+v, want %+v", *first, want)
	}
	if want := (KeyedExperienceResult{Applied: false, Level: 2, Exp: 120}); *again != want {
		t.Fatalf("replay = %+v, want %+v", *again, want)
	}
	if c.Exp != 120 || c.Level != 2 {
		t.Fatalf("after replay exp %d level %d, want 120 / 2", c.Exp, c.Level)
	}
}

// Two keys are two grants; the key is per character, so one key adds once to
// each character it is used for.
func TestGrantKeyedExperience_AnotherKey_AddsAgain(t *testing.T) {
	member := uuid.New()
	c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
	svc := NewService(&fakeRepo{get: c}, nil)

	if _, err := svc.GrantKeyedExperience(context.Background(), keyedGrant(member, c, "a", 50)); err != nil {
		t.Fatalf("grant a: %v", err)
	}
	got, err := svc.GrantKeyedExperience(context.Background(), keyedGrant(member, c, "b", 50))

	if err != nil || !got.Applied || got.Exp != 100 || got.Level != 2 {
		t.Fatalf("grant b = %+v, %v; want applied, exp 100, level 2", got, err)
	}
}

// The level follows the run grant's rule: the shared table decides, several
// levels may be crossed at once, a level is never taken away, and at the cap
// the experience is accepted with the level unchanged (FS-VHYYH Edge States).
func TestGrantKeyedExperience_LevelFollowsTheRunGrantsRule(t *testing.T) {
	tests := []struct {
		name        string
		level       int32
		exp, amount int64
		wantLevel   int32
		wantExp     int64
	}{
		{"below a threshold", 1, 0, 99, 1, 99},
		{"over one threshold", 1, 0, 100, 2, 100},
		{"several levels at once", 1, 0, 600, 5, 600},
		{"at the cap accepted, level unchanged", 20, 40000, 500, 20, 40500},
		{"reaching the cap", 19, 38000, 530, 20, 38530},
		{"never below the stored level", 6, 10, 10, 6, 20},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			member := uuid.New()
			c := &Character{ID: uuid.New(), PlayerID: member, Level: tt.level, Exp: tt.exp}
			svc := NewService(&fakeRepo{get: c}, nil)

			got, err := svc.GrantKeyedExperience(context.Background(), keyedGrant(member, c, "k", tt.amount))

			if err != nil {
				t.Fatalf("grant: %v", err)
			}
			if want := (KeyedExperienceResult{Applied: true, Level: tt.wantLevel, Exp: tt.wantExp}); *got != want {
				t.Fatalf("got %+v, want %+v", *got, want)
			}
		})
	}
}

// A grant with no key, a key past the limit, no character, no member, or
// nothing to add is not one, and never reaches the repository.
func TestGrantKeyedExperience_Invalid_RefusedNothingAdded(t *testing.T) {
	member := uuid.New()
	tests := []struct {
		name string
		edit func(g *KeyedExperienceGrant)
	}{
		{"no key", func(g *KeyedExperienceGrant) { g.Key = "" }},
		{"key past the limit", func(g *KeyedExperienceGrant) { g.Key = strings.Repeat("k", maxGrantKeyLength+1) }},
		{"no character", func(g *KeyedExperienceGrant) { g.CharacterID = uuid.Nil }},
		{"no member", func(g *KeyedExperienceGrant) { g.MemberID = uuid.Nil }},
		{"nothing to add", func(g *KeyedExperienceGrant) { g.Amount = 0 }},
		{"negative", func(g *KeyedExperienceGrant) { g.Amount = -5 }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
			repo := &fakeRepo{get: c}
			grant := keyedGrant(member, c, "k", 10)
			tt.edit(&grant)

			_, err := NewService(repo, nil).GrantKeyedExperience(context.Background(), grant)

			if !errors.Is(err, commonconstants.ErrInvalidInput) {
				t.Fatalf("err = %v, want ErrInvalidInput", err)
			}
			if c.Exp != 0 || len(repo.keyedGrants) != 0 {
				t.Fatalf("exp %d, grants %v; want nothing added", c.Exp, repo.keyedGrants)
			}
		})
	}
}

// The longest key allowed is a grant.
func TestGrantKeyedExperience_KeyAtTheLimit_Applied(t *testing.T) {
	member := uuid.New()
	c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}

	got, err := NewService(&fakeRepo{get: c}, nil).GrantKeyedExperience(context.Background(), keyedGrant(member, c, strings.Repeat("k", maxGrantKeyLength), 10))

	if err != nil || !got.Applied {
		t.Fatalf("got %+v, %v; want applied", got, err)
	}
}

// Another member's, a deleted and an unknown character are all not found,
// with nothing added.
func TestGrantKeyedExperience_NotTheMembersLiveCharacter_NotFound(t *testing.T) {
	member := uuid.New()
	deletedAt := time.Now()
	live := &Character{ID: uuid.New(), PlayerID: member, Level: 1}
	dead := &Character{ID: uuid.New(), PlayerID: member, Level: 1, DeletedAt: &deletedAt}
	tests := []struct {
		name   string
		stored *Character
		grant  KeyedExperienceGrant
	}{
		{"another member's", live, KeyedExperienceGrant{Key: "k", CharacterID: live.ID, MemberID: uuid.New(), Amount: 10}},
		{"deleted", dead, KeyedExperienceGrant{Key: "k", CharacterID: dead.ID, MemberID: member, Amount: 10}},
		{"unknown", live, KeyedExperienceGrant{Key: "k", CharacterID: uuid.New(), MemberID: member, Amount: 10}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := NewService(&fakeRepo{get: tt.stored}, nil).GrantKeyedExperience(context.Background(), tt.grant)

			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
			if tt.stored.Exp != 0 {
				t.Fatalf("character changed: exp %d", tt.stored.Exp)
			}
		})
	}
}

// A repository failure passes through wrapped, for the Status interceptor to
// map.
func TestGrantKeyedExperience_RepositoryFails_PassesThrough(t *testing.T) {
	member := uuid.New()
	c := &Character{ID: uuid.New(), PlayerID: member, Level: 1}

	_, err := NewService(&fakeRepo{get: c, grantErr: commonconstants.ErrTransient}, nil).GrantKeyedExperience(context.Background(), keyedGrant(member, c, "k", 10))

	if !errors.Is(err, commonconstants.ErrTransient) {
		t.Fatalf("err = %v, want ErrTransient", err)
	}
}
