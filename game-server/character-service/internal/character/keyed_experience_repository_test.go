package character

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/google/uuid"
	"github.com/lib/pq"
)

// The keyed experience grant against Postgres (FS-VHYYH §F R42). Same opt-in
// as repository_test.go: CHARACTER_TEST_DSN, a migrated character DB.

// keyedRows reads the character's keyed_experience_grants rows: amount by key.
func keyedRows(t *testing.T, repo *repository, characterID uuid.UUID) map[string]int64 {
	t.Helper()
	rows := []struct {
		Key    string `db:"grant_key"`
		Amount int64  `db:"amount"`
	}{}
	if err := repo.db.Select(&rows, `SELECT grant_key, amount FROM keyed_experience_grants WHERE character_id = $1`, characterID); err != nil {
		t.Fatalf("read keyed grants: %v", err)
	}
	out := map[string]int64{}
	for _, r := range rows {
		out[r.Key] = r.Amount
	}
	return out
}

func TestRepositoryApplyKeyedExperienceGrant_SameKeyTwice_AddsOnceAnswersLevelAndExp(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("keyed")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	svc := NewService(repo, nil)
	grant := KeyedExperienceGrant{Key: "quest:" + c.ID.String() + ":first_blood:1", CharacterID: c.ID, MemberID: member, Amount: 120}

	first, err := svc.GrantKeyedExperience(ctx, grant)
	if err != nil {
		t.Fatalf("first grant: %v", err)
	}
	again, err := svc.GrantKeyedExperience(ctx, grant)

	if err != nil {
		t.Fatalf("replay: %v", err)
	}
	if want := (KeyedExperienceResult{Applied: true, Level: 2, Exp: 120}); *first != want {
		t.Fatalf("first = %+v, want %+v", *first, want)
	}
	if want := (KeyedExperienceResult{Applied: false, Level: 2, Exp: 120}); *again != want {
		t.Fatalf("replay = %+v, want %+v", *again, want)
	}
	stored, err := repo.GetByPlayer(ctx, member, c.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if stored.Exp != 120 || stored.Level != 2 {
		t.Fatalf("stored exp %d level %d, want 120 / 2", stored.Exp, stored.Level)
	}
	if rows := keyedRows(t, repo, c.ID); len(rows) != 1 || rows[grant.Key] != 120 {
		t.Fatalf("recorded %v, want the one grant of 120", rows)
	}
}

// A replay answers what the character holds now, not what the first grant
// left: experience earned since is in the answer.
func TestRepositoryApplyKeyedExperienceGrant_ReplayAfterMore_AnswersWhatIsHeldNow(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("keyed")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	svc := NewService(repo, nil)
	grant := KeyedExperienceGrant{Key: "a", CharacterID: c.ID, MemberID: member, Amount: 50}
	if _, err := svc.GrantKeyedExperience(ctx, grant); err != nil {
		t.Fatalf("grant a: %v", err)
	}
	if _, err := svc.GrantKeyedExperience(ctx, KeyedExperienceGrant{Key: "b", CharacterID: c.ID, MemberID: member, Amount: 100}); err != nil {
		t.Fatalf("grant b: %v", err)
	}

	again, err := svc.GrantKeyedExperience(ctx, grant)

	if err != nil {
		t.Fatalf("replay a: %v", err)
	}
	if want := (KeyedExperienceResult{Applied: false, Level: 2, Exp: 150}); *again != want {
		t.Fatalf("replay a = %+v, want %+v", *again, want)
	}
}

// The key is per character: one key adds once to each character it names.
func TestRepositoryApplyKeyedExperienceGrant_SameKeyTwoCharacters_EachAddsOnce(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	a, err := repo.Create(ctx, newCharacter(member, uniqueName("ka")))
	if err != nil {
		t.Fatalf("create a: %v", err)
	}
	b, err := repo.Create(ctx, newCharacter(member, uniqueName("kb")))
	if err != nil {
		t.Fatalf("create b: %v", err)
	}
	svc := NewService(repo, nil)

	for _, c := range []*Character{a, b} {
		got, err := svc.GrantKeyedExperience(ctx, KeyedExperienceGrant{Key: "shared", CharacterID: c.ID, MemberID: member, Amount: 30})
		if err != nil || !got.Applied || got.Exp != 30 {
			t.Fatalf("grant to %s = %+v, %v; want applied, exp 30", c.Name, got, err)
		}
	}
}

// At the cap the experience is accepted and the level does not change
// (FS-VHYYH Edge States).
func TestRepositoryApplyKeyedExperienceGrant_AtTheCap_AcceptedLevelUnchanged(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("capped")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if _, err := repo.db.Exec(`UPDATE characters SET level = 20, exp = 40000 WHERE id = $1`, c.ID); err != nil {
		t.Fatalf("set cap: %v", err)
	}

	got, err := NewService(repo, nil).GrantKeyedExperience(ctx, KeyedExperienceGrant{Key: "k", CharacterID: c.ID, MemberID: member, Amount: 500})

	if err != nil {
		t.Fatalf("grant: %v", err)
	}
	if want := (KeyedExperienceResult{Applied: true, Level: 20, Exp: 40500}); *got != want {
		t.Fatalf("got %+v, want %+v", *got, want)
	}
}

// A grant for another member's, a deleted or an unknown character records
// nothing and changes nothing, even under a key already recorded for the
// owner's character.
func TestRepositoryApplyKeyedExperienceGrant_NotTheMembersLiveCharacter_NotFoundNothingTouched(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	owner, other := uuid.New(), uuid.New()
	cleanup(owner, other)
	live, err := repo.Create(ctx, newCharacter(owner, uniqueName("live")))
	if err != nil {
		t.Fatalf("create live: %v", err)
	}
	deleted, err := repo.Create(ctx, newCharacter(owner, uniqueName("dead")))
	if err != nil {
		t.Fatalf("create deleted: %v", err)
	}
	if err := repo.SoftDelete(ctx, owner, deleted.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}

	tests := []struct {
		name   string
		member uuid.UUID
		id     uuid.UUID
	}{
		{"another member's", other, live.ID},
		{"deleted", owner, deleted.ID},
		{"unknown", owner, uuid.New()},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			grant := KeyedExperienceGrant{Key: "k", CharacterID: tt.id, MemberID: tt.member, Amount: 50}
			applied := false

			_, err := repo.ApplyKeyedExperienceGrant(ctx, grant, func(c *Character) { applied = true; c.Exp += 50 })

			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
			if applied {
				t.Fatal("the grant was applied")
			}
			if rows := keyedRows(t, repo, tt.id); len(rows) != 0 {
				t.Fatalf("recorded %v, want none", rows)
			}
		})
	}

	if stored, err := repo.GetByPlayer(ctx, owner, live.ID); err != nil || stored.Exp != 0 {
		t.Fatalf("owner's character after foreign grant = %v, %v", stored, err)
	}
}

// The run grant keyed by session and character is untouched: a run grant and
// a keyed grant of one character both apply, each recorded in its own table,
// and a run grant's replay is still ErrAlreadyProcessed.
func TestRepositoryApplyKeyedExperienceGrant_BesideTheRunGrant_BothApplyRunGrantUnchanged(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("both")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	svc := NewService(repo, nil)
	session := uuid.New()
	run := ExperienceGrant{SessionID: session, CharacterID: c.ID, MemberID: member, Amount: 60}

	if err := svc.GrantExperience(ctx, run); err != nil {
		t.Fatalf("run grant: %v", err)
	}
	// a key spelled as the run's session is still a separate, keyed grant
	keyed, err := svc.GrantKeyedExperience(ctx, KeyedExperienceGrant{Key: session.String(), CharacterID: c.ID, MemberID: member, Amount: 40})
	if err != nil {
		t.Fatalf("keyed grant: %v", err)
	}
	replay := svc.GrantExperience(ctx, run)

	if !errors.Is(replay, commonconstants.ErrAlreadyProcessed) {
		t.Fatalf("run replay err = %v, want ErrAlreadyProcessed", replay)
	}
	if want := (KeyedExperienceResult{Applied: true, Level: 2, Exp: 100}); *keyed != want {
		t.Fatalf("keyed = %+v, want %+v", *keyed, want)
	}
	var runRows int
	if err := repo.db.Get(&runRows, `SELECT count(*) FROM experience_grants WHERE character_id = $1`, c.ID); err != nil {
		t.Fatalf("count run grants: %v", err)
	}
	if rows := keyedRows(t, repo, c.ID); runRows != 1 || len(rows) != 1 {
		t.Fatalf("run rows %d keyed rows %v, want one each", runRows, rows)
	}
}

// One key sent twice at once adds once: the row lock and the key decide, and
// the loser answers the winner's result as a replay.
func TestRepositoryApplyKeyedExperienceGrant_SameKeyConcurrently_AddsOnce(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("race")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	svc := NewService(repo, nil)
	grant := KeyedExperienceGrant{Key: "k", CharacterID: c.ID, MemberID: member, Amount: 70}

	const callers = 4
	results := make([]*KeyedExperienceResult, callers)
	errs := make([]error, callers)
	var wg sync.WaitGroup
	for i := range callers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			results[i], errs[i] = svc.GrantKeyedExperience(ctx, grant)
		}()
	}
	wg.Wait()

	applied := 0
	for i := range callers {
		if errs[i] != nil {
			t.Fatalf("caller %d: %v", i, errs[i])
		}
		if results[i].Exp != 70 {
			t.Fatalf("caller %d answered exp %d, want 70", i, results[i].Exp)
		}
		if results[i].Applied {
			applied++
		}
	}
	if applied != 1 {
		t.Fatalf("%d callers applied, want 1", applied)
	}
}

// The table's check holds the service's key limit.
func TestKeyedExperienceGrantsMigration_KeyLimitHeldByTheTable(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("limit")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	insert := `INSERT INTO keyed_experience_grants (character_id, grant_key, amount) VALUES ($1, $2, 1)`

	if _, err := repo.db.ExecContext(ctx, insert, c.ID, strings.Repeat("k", maxGrantKeyLength)); err != nil {
		t.Fatalf("key at the limit: %v", err)
	}
	for _, key := range []string{"", strings.Repeat("k", maxGrantKeyLength+1)} {
		var pqErr *pq.Error
		if _, err := repo.db.ExecContext(ctx, insert, c.ID, key); !errors.As(err, &pqErr) || pqErr.Code != checkViolation || pqErr.Constraint != "keyed_experience_grants_grant_key_check" {
			t.Fatalf("key of %d: err = %v, want a check violation", len(key), err)
		}
	}
}
