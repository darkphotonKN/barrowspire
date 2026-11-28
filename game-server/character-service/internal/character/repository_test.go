package character

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	_ "github.com/lib/pq"
)

// Opt-in: runs only with CHARACTER_TEST_DSN pointing at a migrated character
// DB. Rows are committed (the repo runs on the pool) and removed on cleanup by
// the test's own member ids.
func testRepo(t *testing.T) (*repository, func(members ...uuid.UUID)) {
	t.Helper()
	dsn := os.Getenv("CHARACTER_TEST_DSN")
	if dsn == "" {
		t.Skip("CHARACTER_TEST_DSN not set")
	}
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	t.Cleanup(func() { _ = db.Close() })
	cleanup := func(members ...uuid.UUID) {
		t.Cleanup(func() {
			for _, m := range members {
				if _, err := db.Exec(`DELETE FROM characters WHERE player_id = $1`, m); err != nil {
					t.Errorf("cleanup: %v", err)
				}
			}
		})
	}
	return NewRepository(db), cleanup
}

// newCharacter is a live warrior with the backfill's choices: a Human man,
// picks 0/2/1 (FS-KHVYR R10).
func newCharacter(member uuid.UUID, name string) *Character {
	return withClass(member, name, "warrior")
}

func withClass(member uuid.UUID, name, class string) *Character {
	return &Character{
		ID: uuid.New(), PlayerID: member, ClassID: class, Name: name,
		RaceID: "human", Gender: GenderMale, Appearance: Appearance{Hairstyle: 0, HairColour: 2, SkinShade: 1},
	}
}

// uniqueName keeps runs independent: idx_characters_name is global across members.
func uniqueName(prefix string) string {
	return prefix + uuid.NewString()[:8]
}

func TestRepositoryCreate_StoresMemberClassNameWithDefaults(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)

	created, err := repo.Create(ctx, withClass(member, uniqueName("mira"), "mage"))

	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if created.PlayerID != member || created.ClassID != "mage" || created.Level != 1 || created.Exp != 0 || created.DeletedAt != nil {
		t.Fatalf("created %+v", created)
	}
}

func TestRepositoryList_OnlyThatMembersLiveCharactersOldestFirst(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	a, b := uuid.New(), uuid.New()
	cleanup(a, b)

	first, err := repo.Create(ctx, newCharacter(a, uniqueName("first")))
	if err != nil {
		t.Fatalf("create first: %v", err)
	}
	second, err := repo.Create(ctx, newCharacter(a, uniqueName("second")))
	if err != nil {
		t.Fatalf("create second: %v", err)
	}
	gone, err := repo.Create(ctx, newCharacter(a, uniqueName("gone")))
	if err != nil {
		t.Fatalf("create gone: %v", err)
	}
	if err := repo.SoftDelete(ctx, a, gone.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}

	listA, err := repo.ListByPlayer(ctx, a)
	if err != nil {
		t.Fatalf("list a: %v", err)
	}
	if len(listA) != 2 || listA[0].ID != first.ID || listA[1].ID != second.ID {
		t.Fatalf("list a = %+v, want [first, second]", listA)
	}

	listB, err := repo.ListByPlayer(ctx, b)
	if err != nil || len(listB) != 0 {
		t.Fatalf("list b = %v, %v, want empty", listB, err)
	}
}

func TestRepositoryGetAndDelete_ForeignDeletedUnknown_NotFound(t *testing.T) {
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

	if got, err := repo.GetByPlayer(ctx, owner, live.ID); err != nil || got.ID != live.ID {
		t.Fatalf("owner get = %v, %v", got, err)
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
			if _, err := repo.GetByPlayer(ctx, tt.member, tt.id); !errors.Is(err, commonconstants.ErrNotFound) {
				t.Errorf("get err = %v, want ErrNotFound", err)
			}
			if err := repo.SoftDelete(ctx, tt.member, tt.id); !errors.Is(err, commonconstants.ErrNotFound) {
				t.Errorf("delete err = %v, want ErrNotFound", err)
			}
		})
	}

	// the foreign delete above must not have touched the owner's character
	if _, err := repo.GetByPlayer(ctx, owner, live.ID); err != nil {
		t.Fatalf("owner's character after foreign delete: %v", err)
	}
}

func TestRepositoryCreate_NameTakenInAnyCase_Duplicate(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	a, b := uuid.New(), uuid.New()
	cleanup(a, b)
	name := uniqueName("Aldric")

	if _, err := repo.Create(ctx, newCharacter(a, name)); err != nil {
		t.Fatalf("create: %v", err)
	}
	_, err := repo.Create(ctx, withClass(b, strings.ToLower(name), "archer"))
	if !errors.Is(err, commonconstants.ErrDuplicateResource) {
		t.Fatalf("err = %v, want ErrDuplicateResource", err)
	}
}

func TestRepositoryCreate_NameFreedByDelete_CanBeReused(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	name := uniqueName("reuse")

	first, err := repo.Create(ctx, newCharacter(member, name))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := repo.SoftDelete(ctx, member, first.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := repo.Create(ctx, newCharacter(member, name)); err != nil {
		t.Fatalf("recreate after delete: %v", err)
	}
}

// A grant adds its experience and recomputes the level in one transaction;
// the same (session, character) applied again changes nothing. FS-BDA7X
// §Requirements 25–26.
func TestRepositoryApplyExperienceGrant_AppliedOnce(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c, err := repo.Create(ctx, newCharacter(member, uniqueName("grant")))
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	grant := ExperienceGrant{SessionID: uuid.New(), CharacterID: c.ID, MemberID: member, Amount: 120}
	apply := func(c *Character) { c.Exp += 120; c.Level = 2 }

	got, err := repo.ApplyExperienceGrant(ctx, grant, apply)
	if err != nil {
		t.Fatalf("first grant: %v", err)
	}
	if got.Exp != 120 || got.Level != 2 {
		t.Fatalf("after grant exp %d level %d", got.Exp, got.Level)
	}

	if _, err := repo.ApplyExperienceGrant(ctx, grant, apply); !errors.Is(err, commonconstants.ErrAlreadyProcessed) {
		t.Fatalf("replay err = %v, want ErrAlreadyProcessed", err)
	}
	stored, err := repo.GetByPlayer(ctx, member, c.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if stored.Exp != 120 || stored.Level != 2 {
		t.Fatalf("after replay exp %d level %d, want 120 / 2", stored.Exp, stored.Level)
	}

	// another run's grant is a fresh delta
	next := grant
	next.SessionID = uuid.New()
	if got, err := repo.ApplyExperienceGrant(ctx, next, func(c *Character) { c.Exp += 120 }); err != nil || got.Exp != 240 {
		t.Fatalf("second run = %v, %v", got, err)
	}
}

// A grant for another member's, a deleted or an unknown character records
// nothing and changes nothing. FS-BDA7X §Requirements 27.
func TestRepositoryApplyExperienceGrant_NotTheMembersLiveCharacter_NotFound(t *testing.T) {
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
			grant := ExperienceGrant{SessionID: uuid.New(), CharacterID: tt.id, MemberID: tt.member, Amount: 50}
			applied := false

			_, err := repo.ApplyExperienceGrant(ctx, grant, func(c *Character) { applied = true; c.Exp += 50 })

			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
			if applied {
				t.Fatal("the grant was applied")
			}
		})
	}

	if stored, err := repo.GetByPlayer(ctx, owner, live.ID); err != nil || stored.Exp != 0 {
		t.Fatalf("owner's character after foreign grant = %v, %v", stored, err)
	}
}

// Migration 000006 seeds the catalogue (FS-KHVYR R4–R5) and ListRaces reads it
// in position order (R7).
func TestRepositoryListRaces_TheSeededFourInOrder(t *testing.T) {
	repo, _ := testRepo(t)

	got, err := repo.ListRaces(context.Background())

	if err != nil {
		t.Fatalf("list races: %v", err)
	}
	want := []Race{
		{ID: "human", Name: "Human", Bonus: Attributes{Strength: 1, Agility: 1, Intelligence: 1, Vitality: 1}, Lore: "The barrow-folk. They farmed the old field for a hundred years and buried their dead in it, and when the Spire rose on it one morning, they were the first to go in. Best at nothing, and so good enough at everything."},
		{ID: "orc", Name: "Orc", Bonus: Attributes{Strength: 3, Vitality: 2}, Lore: "Clan-reavers out of the burnt hills, who came for the Spire the way they come for anything: it was there, and it was guarded. They count a life by its scars and a death by who saw it."},
		{ID: "dusk_elf", Name: "Dusk Elf", Bonus: Attributes{Agility: 2, Intelligence: 3}, Lore: "High-born of a court that keeps only twilight. They watched the barrow field long before men ploughed it, and they alone had a name for the Spire before it rose. They will not say it aloud."},
		{ID: "erfanthan", Name: "Erfanthan", Bonus: Attributes{Agility: 3, Vitality: 2}, Lore: "They came up out of the deep places the week the Spire stood, grey as its stone and as cold, and asked the way to its door. They say they have come to fight for the Spire. No one has asked them which side."},
	}
	if len(got) != len(want) {
		t.Fatalf("got %d races, want %d", len(got), len(want))
	}
	for i, w := range want {
		w.Hairstyles, w.HairColours, w.SkinShades = 3, 4, 3
		if *got[i] != w {
			t.Errorf("race %d = %+v, want %+v", i, *got[i], w)
		}
	}
}

// racesVersion is the migration that creates and seeds the race catalogue.
const racesVersion = 6

// 000006 down drops races and up seeds it again; the migrator puts the DB back
// at the latest migration.
func TestRacesMigration_DownDropsUpSeedsAgain(t *testing.T) {
	repo, _ := testRepo(t)
	m := migrator(t)

	if err := m.Migrate(racesVersion - 1); err != nil {
		t.Fatalf("down to %d: %v", racesVersion-1, err)
	}
	var exists bool
	if err := repo.db.Get(&exists, `SELECT to_regclass('races') IS NOT NULL`); err != nil || exists {
		t.Fatalf("races exists %v after down (%v), want dropped", exists, err)
	}

	if err := m.Migrate(racesVersion); err != nil {
		t.Fatalf("up to %d: %v", racesVersion, err)
	}
	races, err := repo.ListRaces(context.Background())
	if err != nil || len(races) != 4 {
		t.Fatalf("after up again %d races (%v), want 4", len(races), err)
	}
}

// The creator's choices are stored on the create and every read carries them
// with the race row's bonus joined in: create, list, get, and the rows the
// experience grant and the passive spend return (FS-KHVYR R8, R13).
func TestRepositoryCreate_ChoicesAndTheRaceBonusOnEveryRead(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	in := newCharacter(member, uniqueName("ursa"))
	in.RaceID, in.Gender, in.Appearance = "orc", GenderFemale, Appearance{Hairstyle: 2, HairColour: 3, SkinShade: 2}
	orcBonus := Attributes{Strength: 3, Vitality: 2}

	created, err := repo.Create(ctx, in)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	listed, err := repo.ListByPlayer(ctx, member)
	if err != nil || len(listed) != 1 {
		t.Fatalf("list = %v, %v", listed, err)
	}
	got, err := repo.GetByPlayer(ctx, member, created.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	granted, err := repo.ApplyExperienceGrant(ctx,
		ExperienceGrant{SessionID: uuid.New(), CharacterID: created.ID, MemberID: member, Amount: 10},
		func(c *Character) { c.Exp += 10 })
	if err != nil {
		t.Fatalf("grant: %v", err)
	}
	spent, err := repo.SpendPassivePoint(ctx,
		PassiveSpend{MemberID: member, CharacterID: created.ID, NodeID: "warrior.r1", Rank: 1},
		func(*Character) (bool, error) { return false, nil })
	if err != nil {
		t.Fatalf("spend: %v", err)
	}

	for read, c := range map[string]*Character{"create": created, "list": listed[0], "get": got, "grant": granted, "spend": spent} {
		if c.RaceID != "orc" || c.Gender != GenderFemale || c.Appearance != in.Appearance || c.RaceBonus != orcBonus {
			t.Errorf("%s read %s/%s/%+v bonus %+v, want orc/female/%+v bonus %+v",
				read, c.RaceID, c.Gender, c.Appearance, c.RaceBonus, in.Appearance, orcBonus)
		}
	}
}

// A race no row has is refused by the foreign key as ErrUnknownRace, with
// nothing written: a race deleted between the check and the insert (FS-KHVYR
// Edge States).
func TestRepositoryCreate_UnknownRace_RefusedByTheKey(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	in := newCharacter(member, uniqueName("ghost"))
	in.RaceID = "goblin"

	_, err := repo.Create(ctx, in)

	if !errors.Is(err, ErrUnknownRace) {
		t.Fatalf("err = %v, want ErrUnknownRace", err)
	}
	if listed, err := repo.ListByPlayer(ctx, member); err != nil || len(listed) != 0 {
		t.Fatalf("list = %v, %v, want nothing written", listed, err)
	}
}

// GetRace reads one seeded race, the create's check; an unknown id is
// ErrNotFound (FS-KHVYR R11).
func TestRepositoryGetRace_SeededRowOrNotFound(t *testing.T) {
	repo, _ := testRepo(t)
	ctx := context.Background()

	orc, err := repo.GetRace(ctx, "orc")
	if err != nil {
		t.Fatalf("get orc: %v", err)
	}
	if orc.ID != "orc" || orc.Bonus != (Attributes{Strength: 3, Vitality: 2}) || orc.Hairstyles != 3 || orc.HairColours != 4 || orc.SkinShades != 3 {
		t.Fatalf("orc = %+v", orc)
	}

	if _, err := repo.GetRace(ctx, "goblin"); !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("unknown race err = %v, want ErrNotFound", err)
	}
}

// choicesVersion is the migration that adds race, gender and appearance to
// characters.
const choicesVersion = 7

// 000007 backfills every row, live and soft-deleted, as a Human of its class's
// old gender with today's picks, then leaves the five columns NOT NULL with
// their key and checks; its down drops them (FS-KHVYR R8, R10).
func TestChoicesMigration_BackfillsEveryRowThenDownDrops(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	m := migrator(t)
	member := uuid.New()
	cleanup(member)

	if err := m.Migrate(choicesVersion - 1); err != nil {
		t.Fatalf("down to %d: %v", choicesVersion-1, err)
	}
	type want struct {
		gender                           string
		hairstyle, hairColour, skinShade int32
	}
	rows := map[string]want{
		"warrior":   {GenderMale, 0, 2, 1},
		"mercenary": {GenderMale, 1, 2, 1},
		"archer":    {GenderFemale, 1, 2, 1},
		"mage":      {GenderFemale, 2, 2, 1},
		"rogue":     {GenderMale, 0, 2, 1},
	}
	ids := map[uuid.UUID]string{}
	insert := func(class string, deleted bool) {
		id := uuid.New()
		ids[id] = class
		if _, err := repo.db.ExecContext(ctx, `
			INSERT INTO characters (id, player_id, class_id, name, deleted_at)
			VALUES ($1, $2, $3, $4, CASE WHEN $5 THEN NOW() END)`,
			id, member, class, uniqueName(class), deleted); err != nil {
			t.Fatalf("insert %s before 000007: %v", class, err)
		}
	}
	for class := range rows {
		insert(class, false)
	}
	insert("mage", true)

	if err := m.Migrate(choicesVersion); err != nil {
		t.Fatalf("up to %d: %v", choicesVersion, err)
	}

	type stored struct {
		ID         uuid.UUID `db:"id"`
		RaceID     string    `db:"race_id"`
		Gender     string    `db:"gender"`
		Hairstyle  int32     `db:"hairstyle"`
		HairColour int32     `db:"hair_colour"`
		SkinShade  int32     `db:"skin_shade"`
	}
	var got []stored
	if err := repo.db.SelectContext(ctx, &got, `
		SELECT id, race_id, gender, hairstyle, hair_colour, skin_shade
		FROM characters WHERE player_id = $1`, member); err != nil {
		t.Fatalf("read backfill: %v", err)
	}
	if len(got) != len(ids) {
		t.Fatalf("read %d rows, want %d (soft-deleted included)", len(got), len(ids))
	}
	for _, row := range got {
		w := rows[ids[row.ID]]
		if row.RaceID != "human" || row.Gender != w.gender || row.Hairstyle != w.hairstyle || row.HairColour != w.hairColour || row.SkinShade != w.skinShade {
			t.Errorf("%s backfilled %+v, want human %+v", ids[row.ID], row, w)
		}
	}

	var nullable int
	if err := repo.db.GetContext(ctx, &nullable, `
		SELECT count(*) FROM information_schema.columns
		WHERE table_name = 'characters' AND is_nullable = 'YES'
		  AND column_name IN ('race_id', 'gender', 'hairstyle', 'hair_colour', 'skin_shade')`); err != nil || nullable != 0 {
		t.Fatalf("%d of the five columns nullable (%v), want none", nullable, err)
	}
	refused := []struct{ name, set string }{
		{"unknown race", `race_id = 'goblin'`},
		{"gender other", `gender = 'other'`},
		{"negative hairstyle", `hairstyle = -1`},
		{"negative hair colour", `hair_colour = -1`},
		{"negative skin shade", `skin_shade = -1`},
	}
	for _, r := range refused {
		if _, err := repo.db.ExecContext(ctx, `UPDATE characters SET `+r.set+` WHERE player_id = $1`, member); !commonhelpers.IsConstraintViolation(err) {
			t.Errorf("%s: err = %v, want a constraint violation", r.name, err)
		}
	}

	if err := m.Migrate(choicesVersion - 1); err != nil {
		t.Fatalf("down to %d: %v", choicesVersion-1, err)
	}
	var left int
	if err := repo.db.GetContext(ctx, &left, `
		SELECT count(*) FROM information_schema.columns
		WHERE table_name = 'characters'
		  AND column_name IN ('race_id', 'gender', 'hairstyle', 'hair_colour', 'skin_shade')`); err != nil || left != 0 {
		t.Fatalf("%d of the five columns left after down (%v), want none", left, err)
	}
}
