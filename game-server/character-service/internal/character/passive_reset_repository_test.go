package character

import (
	"context"
	"errors"
	"maps"
	"sync"
	"testing"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/google/uuid"
)

// The passive reset against Postgres (FS-8RZ51 §Change: A reset at the
// Confessor U3–U8). Same opt-in as repository_test.go: CHARACTER_TEST_DSN, a
// migrated character DB.

// specced is a new level-20 warrior of member's holding guardianPath, r1 to
// t6a: the tree ability and the Guardian specialization among its ranks.
func specced(t *testing.T, repo *repository, member uuid.UUID) *Character {
	t.Helper()
	c := leveled(t, repo, member, 20)
	spendAll(t, NewService(repo, nil), member, c, guardianPath...)
	return c
}

// spendAll spends each node of c at rank 1, in order.
func spendAll(t *testing.T, svc *service, member uuid.UUID, c *Character, nodes ...string) {
	t.Helper()
	for _, node := range nodes {
		if _, err := svc.SpendPassivePoint(context.Background(), PassiveSpend{MemberID: member, CharacterID: c.ID, NodeID: node, Rank: 1}); err != nil {
			t.Fatalf("spend %s: %v", node, err)
		}
	}
}

func resetOf(member uuid.UUID, c *Character) PassiveReset {
	return PassiveReset{MemberID: member, CharacterID: c.ID, ResetID: uuid.New()}
}

func TestRepositoryResetPassiveRanks_TakesEveryRank_ReadsBackEarnedPoints(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c := specced(t, repo, member)
	svc := NewService(repo, nil)

	reset := resetOf(member, c)

	got, err := svc.ResetPassiveRanks(ctx, reset)

	if err != nil {
		t.Fatalf("reset: %v", err)
	}
	if !got.Applied || !got.Cleared || len(got.Ranks) != 0 {
		t.Fatalf("got %+v, want applied, cleared, no ranks", got)
	}
	if stored := storedRanks(t, repo, c.ID); len(stored) != 0 {
		t.Fatalf("stored %v, want none", stored)
	}
	if recorded := recordedResets(t, repo, c.ID); len(recorded) != 1 || !recorded[reset.ResetID] {
		t.Fatalf("recorded %v, want the reset, cleared", recorded)
	}
	read, err := svc.GetCharacter(ctx, member, c.ID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if len(read.PassiveRanks) != 0 || read.Specialization != "" {
		t.Fatalf("reads ranks %v specialization %q, want none", read.PassiveRanks, read.Specialization)
	}
	if unspent := passivetree.Unspent(read.Level, read.PassiveRanks); unspent != passivetree.Earned(20) {
		t.Fatalf("unspent %d, want earned %d", unspent, passivetree.Earned(20))
	}
}

// recordedResets reads the character's passive_resets rows: cleared by reset id.
func recordedResets(t *testing.T, repo *repository, characterID uuid.UUID) map[uuid.UUID]bool {
	t.Helper()
	rows := []struct {
		ResetID uuid.UUID `db:"reset_id"`
		Cleared bool      `db:"cleared"`
	}{}
	if err := repo.db.Select(&rows, `SELECT reset_id, cleared FROM passive_resets WHERE character_id = $1`, characterID); err != nil {
		t.Fatalf("read resets: %v", err)
	}
	out := map[uuid.UUID]bool{}
	for _, r := range rows {
		out[r.ResetID] = r.Cleared
	}
	return out
}

// U7: a re-sent reset never undoes a spend made after it.
func TestRepositoryResetPassiveRanks_SameIDAfterASpend_KeepsTheSpend(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c := specced(t, repo, member)
	svc := NewService(repo, nil)
	reset := resetOf(member, c)
	if _, err := svc.ResetPassiveRanks(ctx, reset); err != nil {
		t.Fatalf("first reset: %v", err)
	}
	spendAll(t, svc, member, c, "warrior.r1")

	again, err := svc.ResetPassiveRanks(ctx, reset)

	if err != nil {
		t.Fatalf("re-sent reset: %v", err)
	}
	want := passivetree.Ranks{"warrior.r1": 1}
	if again.Applied || !maps.Equal(again.Ranks, want) {
		t.Fatalf("got %+v, want not applied with %v", again, want)
	}
	if stored := storedRanks(t, repo, c.ID); len(stored) != 1 || stored["warrior.r1"].Rank != 1 {
		t.Fatalf("stored %v, want the spend kept", stored)
	}
	if recorded := recordedResets(t, repo, c.ID); len(recorded) != 1 || !recorded[reset.ResetID] {
		t.Fatalf("recorded %v, want the one reset, cleared", recorded)
	}
}

// U8: a reset of nothing is still recorded, so its id is never replayed into
// a later wipe.
func TestRepositoryResetPassiveRanks_NothingHeld_RecordedNotCleared(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	c := leveled(t, repo, member, 6)
	svc := NewService(repo, nil)
	reset := resetOf(member, c)

	first, err := svc.ResetPassiveRanks(ctx, reset)

	if err != nil || !first.Applied || first.Cleared || len(first.Ranks) != 0 {
		t.Fatalf("got %+v, %v; want applied, not cleared, no ranks", first, err)
	}
	if recorded := recordedResets(t, repo, c.ID); len(recorded) != 1 || recorded[reset.ResetID] {
		t.Fatalf("recorded %v, want the id, not cleared", recorded)
	}

	spendAll(t, svc, member, c, "warrior.r1")
	again, err := svc.ResetPassiveRanks(ctx, reset)

	if err != nil || again.Applied || !maps.Equal(again.Ranks, passivetree.Ranks{"warrior.r1": 1}) {
		t.Fatalf("again %+v, %v; want not applied with r1", again, err)
	}
	if stored := storedRanks(t, repo, c.ID); len(stored) != 1 {
		t.Fatalf("stored %v, want r1 kept", stored)
	}
}

// U7 (amended 2026-12-02, review): a known reset id answers the cleared it
// was recorded with, never one worked out again from the ranks held now, so a
// caller re-sending it can tell a reset of nothing (refund it) from one that
// cleared ranks (keep the charge), however the ranks moved since.
func TestRepositoryResetPassiveRanks_KnownID_AnswersTheStoredCleared(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	svc := NewService(repo, nil)

	t.Run("recorded not cleared, ranks gained since", func(t *testing.T) {
		c := leveled(t, repo, member, 6)
		reset := resetOf(member, c)
		if _, err := svc.ResetPassiveRanks(ctx, reset); err != nil {
			t.Fatalf("first reset: %v", err)
		}
		spendAll(t, svc, member, c, "warrior.r1")

		again, err := svc.ResetPassiveRanks(ctx, reset)

		if err != nil || again.Applied || again.Cleared {
			t.Fatalf("again %+v, %v; want not applied, cleared false as recorded", again, err)
		}
		if !maps.Equal(again.Ranks, passivetree.Ranks{"warrior.r1": 1}) {
			t.Fatalf("ranks %v, want the ranks held now", again.Ranks)
		}
	})

	t.Run("recorded cleared, nothing held since", func(t *testing.T) {
		c := specced(t, repo, member)
		reset := resetOf(member, c)
		if _, err := svc.ResetPassiveRanks(ctx, reset); err != nil {
			t.Fatalf("first reset: %v", err)
		}

		again, err := svc.ResetPassiveRanks(ctx, reset)

		if err != nil || again.Applied || !again.Cleared || len(again.Ranks) != 0 {
			t.Fatalf("again %+v, %v; want not applied, cleared true as recorded, no ranks", again, err)
		}
	})
}

// U3: scoped by member. Another member's, a deleted and an unknown character
// are NotFound, and nothing is recorded or deleted.
func TestRepositoryResetPassiveRanks_NotTheMembersLiveCharacter_NotFoundNothingTouched(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	owner, other := uuid.New(), uuid.New()
	cleanup(owner, other)
	svc := NewService(repo, nil)
	live := specced(t, repo, owner)
	deleted := leveled(t, repo, owner, 6)
	spendAll(t, svc, owner, deleted, "warrior.r1")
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
			_, err := svc.ResetPassiveRanks(ctx, PassiveReset{MemberID: tt.member, CharacterID: tt.id, ResetID: uuid.New()})

			if !errors.Is(err, commonconstants.ErrNotFound) {
				t.Fatalf("err = %v, want ErrNotFound", err)
			}
		})
	}
	if stored := storedRanks(t, repo, live.ID); len(stored) != len(guardianPath) {
		t.Fatalf("live stored %v, want every rank kept", stored)
	}
	if stored := storedRanks(t, repo, deleted.ID); len(stored) != 1 {
		t.Fatalf("deleted stored %v, want its rank kept", stored)
	}
	for _, id := range []uuid.UUID{live.ID, deleted.ID} {
		if recorded := recordedResets(t, repo, id); len(recorded) != 0 {
			t.Fatalf("recorded %v for %s, want none", recorded, id)
		}
	}
}

// U4 (T7): a spend and a reset of one character, at once. The row lock
// decides their order, and the end state is one of the two orders: the spend
// then the reset (the reset clears r1, nothing left), or the reset of nothing
// then the spend (r1 left). Never both halves of one and none of the other.
// Repeated so both orders get a chance to occur.
func TestRepositoryResetPassiveRanks_ConcurrentWithASpend_EndsInOneOfTheTwoOrders(t *testing.T) {
	repo, cleanup := testRepo(t)
	ctx := context.Background()
	member := uuid.New()
	cleanup(member)
	svc := NewService(repo, nil)

	for range 10 {
		c := leveled(t, repo, member, 6)
		reset := resetOf(member, c)
		var (
			spent    *PassiveSpendResult
			reseted  *PassiveResetResult
			spendErr error
			resetErr error
			wg       sync.WaitGroup
		)
		start := make(chan struct{})
		wg.Add(2)
		go func() {
			defer wg.Done()
			<-start
			spent, spendErr = svc.SpendPassivePoint(ctx, PassiveSpend{MemberID: member, CharacterID: c.ID, NodeID: "warrior.r1", Rank: 1})
		}()
		go func() {
			defer wg.Done()
			<-start
			reseted, resetErr = svc.ResetPassiveRanks(ctx, reset)
		}()
		close(start)
		wg.Wait()

		if spendErr != nil || resetErr != nil {
			t.Fatalf("spend %v, reset %v", spendErr, resetErr)
		}
		stored := storedRanks(t, repo, c.ID)
		recorded := recordedResets(t, repo, c.ID)
		cleared, ok := recorded[reset.ResetID]
		if !spent.Applied || !reseted.Applied || !ok || cleared != reseted.Cleared {
			t.Fatalf("spend %+v reset %+v recorded %v", spent, reseted, recorded)
		}
		spendThenReset := reseted.Cleared && len(stored) == 0
		resetThenSpend := !reseted.Cleared && len(stored) == 1 && stored["warrior.r1"].Rank == 1
		if !spendThenReset && !resetThenSpend {
			t.Fatalf("reset cleared %v, stored %v: neither order", reseted.Cleared, stored)
		}
	}
}
