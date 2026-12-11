package items

import (
	"context"
	"errors"
	"maps"
	"slices"
	"strings"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

// bagGrantRepo stubs what a bag grant reaches for: one character's bag of
// unworn items and the recorded grants. The embedded interface is nil:
// anything else the service reaches for panics the test.
type bagGrantRepo struct {
	Repository
	bag    int
	grants map[string]*ItemGrant

	minted     []*ItemInstance
	mintedAt   string
	lockedFor  uuid.UUID
	countedFor [2]uuid.UUID
}

func (r *bagGrantRepo) LockAccountTx(_ context.Context, _ *sqlx.Tx, member uuid.UUID) error {
	r.lockedFor = member
	return nil
}

func (r *bagGrantRepo) InsertItemGrantTx(_ context.Context, _ *sqlx.Tx, grant *ItemGrant) (bool, error) {
	if _, taken := r.grants[grant.GrantID]; taken {
		return false, nil
	}
	r.grants[grant.GrantID] = grant
	return true, nil
}

func (r *bagGrantRepo) ItemGrantTx(_ context.Context, _ *sqlx.Tx, grantID string) (*ItemGrant, error) {
	return r.grants[grantID], nil
}

func (r *bagGrantRepo) TemplateItemTypesTx(_ context.Context, _ *sqlx.Tx, ids []uuid.UUID) (map[uuid.UUID]string, error) {
	out := make(map[uuid.UUID]string, len(ids))
	for _, id := range ids {
		out[id] = "weapon"
	}
	return out, nil
}

func (r *bagGrantRepo) RarityIDsTx(context.Context, *sqlx.Tx) (map[string]uuid.UUID, error) {
	return map[string]uuid.UUID{"normal": uuid.New(), "rare": uuid.New()}, nil
}

func (r *bagGrantRepo) CountUnwornInBagTx(_ context.Context, _ *sqlx.Tx, member, character uuid.UUID) (int, error) {
	r.countedFor = [2]uuid.UUID{member, character}
	return r.bag, nil
}

func (r *bagGrantRepo) InsertItemInstancesAtTx(_ context.Context, _ *sqlx.Tx, items []*ItemInstance, location string) error {
	r.minted = append(r.minted, items...)
	r.mintedAt = location
	r.bag += len(items)
	return nil
}

// transactional runs fn as a transaction over repo: an error rolls back the
// grants recorded and the items minted in it.
func (r *bagGrantRepo) transactional(_ context.Context, fn func(*sqlx.Tx) error) error {
	grants, bag, minted := maps.Clone(r.grants), r.bag, len(r.minted)
	if err := fn(nil); err != nil {
		r.grants, r.bag, r.minted = grants, bag, r.minted[:minted]
		return err
	}
	return nil
}

func bagGrantService(repo *bagGrantRepo, characters CharacterOwnership) *service {
	return &service{repo: repo, characters: characters, withTx: repo.transactional}
}

// aSword is a mintable snapshot of a weapon template.
func aSword() *ItemSnapshot {
	attack := 9
	return &ItemSnapshot{
		TemplateID: uuid.New(), Name: "Rusted Sword", ItemType: "weapon", WeaponType: strPtr("sword"),
		Rarity: "rare", AttackPower: &attack, ItemLevel: 3, RequiredLevel: 1, Affixes: Affixes{},
	}
}

// FS-VHYYH R40, story 15: the grant lands whole in the named character's bag
// or not at all, a known grant id answers its first grant, and the character
// must be the member's.
func TestGrantItemsToBag_Rules(t *testing.T) {
	member, otherMember, character := uuid.New(), uuid.New(), uuid.New()
	firstIDs := []uuid.UUID{uuid.New(), uuid.New()}
	down := errors.New("connection refused")

	tests := []struct {
		name        string
		bag         int
		grants      map[string]*ItemGrant
		characters  CharacterOwnership
		wantErr     error
		wantRefusal errcode.Code
		wantIDs     []uuid.UUID
		wantAlready bool
		wantMinted  int
		wantBag     int
	}{
		{name: "two into a bag of 28 fill it", bag: BagCapacity - 2,
			wantMinted: 2, wantBag: BagCapacity},
		{name: "two into a bag of 29 are refused whole", bag: BagCapacity - 1,
			wantRefusal: errcode.BagFull, wantBag: BagCapacity - 1},
		{name: "a replayed grant id answers the first ids and mints nothing, even into a full bag", bag: BagCapacity,
			grants:  map[string]*ItemGrant{"quest:1": {GrantID: "quest:1", MemberID: member, ItemIDs: firstIDs}},
			wantIDs: firstIDs, wantAlready: true, wantBag: BagCapacity},
		{name: "a grant id of another member is refused", bag: 0,
			grants:  map[string]*ItemGrant{"quest:1": {GrantID: "quest:1", MemberID: otherMember, ItemIDs: firstIDs}},
			wantErr: ErrGrantIDTaken},
		{name: "a character not the member's is not found", characters: &characterCheck{owned: false},
			wantErr: errCharacterNotFound},
		{name: "character-service not answering is unavailable", characters: &characterCheck{err: down},
			wantErr: errCharacterCheckUnavailable},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			grants := tt.grants
			if grants == nil {
				grants = map[string]*ItemGrant{}
			}
			repo := &bagGrantRepo{bag: tt.bag, grants: maps.Clone(grants)}
			characters := tt.characters
			if characters == nil {
				characters = everyCharacterOwned{}
			}
			svc := bagGrantService(repo, characters)

			got, err := svc.GrantItemsToBag(context.Background(), member, character, "quest:1", []GrantLine{{Snapshot: aSword(), Quantity: 2}})

			switch {
			case tt.wantRefusal != "":
				var refusal *errcode.Refusal
				if !errors.As(err, &refusal) || refusal.Code != tt.wantRefusal {
					t.Fatalf("err = %v, want a %s refusal", err, tt.wantRefusal)
				}
			case tt.wantErr != nil:
				if !errors.Is(err, tt.wantErr) {
					t.Fatalf("err = %v, want %v", err, tt.wantErr)
				}
			case err != nil:
				t.Fatalf("err = %v", err)
			}
			if len(repo.minted) != tt.wantMinted {
				t.Errorf("minted %d, want %d", len(repo.minted), tt.wantMinted)
			}
			if repo.bag != tt.wantBag {
				t.Errorf("bag holds %d, want %d", repo.bag, tt.wantBag)
			}
			if err != nil {
				if _, recorded := repo.grants["quest:1"]; recorded != (grants["quest:1"] != nil) {
					t.Errorf("a refused grant changed the recorded grants")
				}
				return
			}
			if got.AlreadyGranted != tt.wantAlready {
				t.Errorf("already granted = %v, want %v", got.AlreadyGranted, tt.wantAlready)
			}
			if tt.wantIDs != nil && !slices.Equal(got.ItemIDs, tt.wantIDs) {
				t.Errorf("ids = %v, want the first grant's %v", got.ItemIDs, tt.wantIDs)
			}
		})
	}
}

// FS-VHYYH R40: what lands is the member's, AVAILABLE, in the bag and held by
// the named character, under the member's lock and measured against that
// character's bag; the answer is the minted ids in order.
func TestGrantItemsToBag_FitsLandsInTheCharactersBag(t *testing.T) {
	member, character := uuid.New(), uuid.New()
	repo := &bagGrantRepo{grants: map[string]*ItemGrant{}}

	got, err := bagGrantService(repo, everyCharacterOwned{}).GrantItemsToBag(context.Background(), member, character, "quest:1",
		[]GrantLine{{Snapshot: aSword(), Quantity: 1}, {Snapshot: aSword(), Quantity: 2}})
	if err != nil {
		t.Fatalf("grant: %v", err)
	}

	if got.AlreadyGranted || len(got.ItemIDs) != 3 {
		t.Fatalf("got %d ids, already granted %v; want 3 fresh", len(got.ItemIDs), got.AlreadyGranted)
	}
	if repo.lockedFor != member || repo.countedFor != [2]uuid.UUID{member, character} {
		t.Errorf("locked %s, counted %v; want the member's lock and the character's bag", repo.lockedFor, repo.countedFor)
	}
	if repo.mintedAt != LocationBag {
		t.Errorf("minted at %q, want the bag", repo.mintedAt)
	}
	for i, item := range repo.minted {
		if item.ID != got.ItemIDs[i] {
			t.Errorf("%d: minted %s, answered %s; want the answer in mint order", i, item.ID, got.ItemIDs[i])
		}
		if item.OwnerMemberID != member || item.Status != itemStatusAvailable || item.CharacterID == nil || *item.CharacterID != character {
			t.Errorf("%d: owner %s status %s holder %v, want the member's AVAILABLE item held by %s", i, item.OwnerMemberID, item.Status, item.CharacterID, character)
		}
	}
	if recorded := repo.grants["quest:1"]; recorded == nil || recorded.MemberID != member || !slices.Equal(recorded.ItemIDs, got.ItemIDs) {
		t.Errorf("recorded grant = %+v, want the member's with the minted ids", recorded)
	}
}

// FS-VHYYH R40: a grant refused for a full bag leaves its grant id free, so
// once there is room the same id grants.
func TestGrantItemsToBag_RefusedGrantIDGrantsOnceThereIsRoom(t *testing.T) {
	member, character := uuid.New(), uuid.New()
	repo := &bagGrantRepo{bag: BagCapacity - 1, grants: map[string]*ItemGrant{}}
	svc := bagGrantService(repo, everyCharacterOwned{})
	lines := []GrantLine{{Snapshot: aSword(), Quantity: 2}}

	if _, err := svc.GrantItemsToBag(context.Background(), member, character, "quest:1", lines); err == nil {
		t.Fatal("a grant into a bag one short was not refused")
	}
	repo.bag = BagCapacity - 2

	got, err := svc.GrantItemsToBag(context.Background(), member, character, "quest:1", lines)
	if err != nil {
		t.Fatalf("retry with room: %v", err)
	}
	if got.AlreadyGranted || len(got.ItemIDs) != 2 || repo.bag != BagCapacity {
		t.Errorf("retry = %d ids, already granted %v, bag %d; want 2 fresh and a full bag", len(got.ItemIDs), got.AlreadyGranted, repo.bag)
	}
}

// FS-50MTX R10: the character check runs before the transaction, so a refused
// one takes no lock and records nothing.
func TestGrantItemsToBag_RefusedCharacterOpensNoTransaction(t *testing.T) {
	opened := false
	svc := &service{characters: &characterCheck{owned: false}, withTx: func(context.Context, func(*sqlx.Tx) error) error {
		opened = true
		return nil
	}}

	_, err := svc.GrantItemsToBag(context.Background(), uuid.New(), uuid.New(), "quest:1", []GrantLine{{Snapshot: aSword(), Quantity: 1}})

	if !errors.Is(err, commonconstants.ErrNotFound) {
		t.Fatalf("err = %v, want not found", err)
	}
	if opened {
		t.Error("a refused character opened a transaction")
	}
}

// fakeBagGrantService records the GrantItemsToBag call the handler makes.
type fakeBagGrantService struct {
	Service
	calls     int
	member    uuid.UUID
	character uuid.UUID
	grantID   string
	lines     []GrantLine
	result    *GrantResult
	err       error
}

func (f *fakeBagGrantService) GrantItemsToBag(_ context.Context, member, character uuid.UUID, grantID string, lines []GrantLine) (*GrantResult, error) {
	f.calls++
	f.member, f.character, f.grantID, f.lines = member, character, grantID, lines
	return f.result, f.err
}

func bagGrantRequest(character string, quantities ...int32) *pb.GrantItemsToBagRequest {
	return &pb.GrantItemsToBagRequest{GrantId: "quest:1", CharacterId: character, Items: grantRequest(quantities...).Items}
}

// FS-VHYYH R40: the member is the forwarded token's and the character the
// request's; the minted ids and the already-granted flag come back as they were.
func TestHandler_GrantItemsToBag_GrantsToTheTokensMembersCharacter(t *testing.T) {
	member, character, minted := uuid.New(), uuid.New(), []uuid.UUID{uuid.New(), uuid.New()}
	svc := &fakeBagGrantService{result: &GrantResult{ItemIDs: minted, AlreadyGranted: true}}
	req := bagGrantRequest(character.String(), 2)

	got, err := NewHandler(svc, nil).GrantItemsToBag(asGrantMember(member), req)
	if err != nil {
		t.Fatalf("grant: %v", err)
	}

	if svc.member != member || svc.character != character || svc.grantID != "quest:1" {
		t.Errorf("service got member %s character %s grant %q, want the token's %s, the request's %s and quest:1", svc.member, svc.character, svc.grantID, member, character)
	}
	if len(svc.lines) != 1 || svc.lines[0].Quantity != 2 || svc.lines[0].Snapshot.TemplateID.String() != req.Items[0].Snapshot.TemplateId {
		t.Errorf("lines = %+v, want the request's one line of 2", svc.lines)
	}
	if !got.AlreadyGranted || !slices.Equal(got.ItemIds, []string{minted[0].String(), minted[1].String()}) {
		t.Errorf("response = %+v, want the service's ids in order, already granted", got)
	}
}

// No grant larger than an empty bag can ever land, so one is refused up front;
// exactly a bag's worth still reaches the service, whose bag check decides.
func TestHandler_GrantItemsToBag_ExactlyABagOfSlotsReachesTheService(t *testing.T) {
	svc := &fakeBagGrantService{result: &GrantResult{}}

	if _, err := NewHandler(svc, nil).GrantItemsToBag(asGrantMember(uuid.New()), bagGrantRequest(uuid.NewString(), 20, 9, 1)); err != nil {
		t.Fatalf("a %d-slot grant: %v", BagCapacity, err)
	}
	if svc.calls != 1 {
		t.Errorf("service calls = %d, want 1", svc.calls)
	}
}

// FS-VHYYH R40 (and FS-1GZGD D18): the member comes from the token only.
func TestGrantItemsToBagRequest_NamesNoMember(t *testing.T) {
	fields := (&pb.GrantItemsToBagRequest{}).ProtoReflect().Descriptor().Fields()
	for i := range fields.Len() {
		name := string(fields.Get(i).Name())
		if strings.Contains(name, "member") || strings.Contains(name, "owner") || strings.Contains(name, "account") {
			t.Errorf("GrantItemsToBagRequest has field %q: the member must come from the token only", name)
		}
	}
}

func TestHandler_GrantItemsToBag_Refusals(t *testing.T) {
	member, character := uuid.New(), uuid.NewString()
	tooLong := bagGrantRequest(character, 1)
	tooLong.GrantId = strings.Repeat("x", 201)
	noGrantID := bagGrantRequest(character, 1)
	noGrantID.GrantId = ""
	noSnapshot := bagGrantRequest(character, 1)
	noSnapshot.Items[0].Snapshot = nil
	tooManyLines := bagGrantRequest(character)
	for range BagCapacity + 1 {
		tooManyLines.Items = append(tooManyLines.Items, grantRequest(1).Items[0])
	}

	cases := []struct {
		name       string
		ctx        context.Context
		req        *pb.GrantItemsToBagRequest
		serviceErr error
		wantCode   codes.Code
		wantReason errcode.Code
		reaches    bool
	}{
		{name: "no token", ctx: context.Background(), req: bagGrantRequest(character, 1), wantCode: codes.Unauthenticated},
		{name: "no grant id", ctx: asGrantMember(member), req: noGrantID, wantCode: codes.InvalidArgument},
		{name: "grant id over 200 characters", ctx: asGrantMember(member), req: tooLong, wantCode: codes.InvalidArgument},
		{name: "malformed character id", ctx: asGrantMember(member), req: bagGrantRequest("not-a-uuid", 1), wantCode: codes.InvalidArgument},
		{name: "no character id", ctx: asGrantMember(member), req: bagGrantRequest("", 1), wantCode: codes.InvalidArgument},
		{name: "no items", ctx: asGrantMember(member), req: bagGrantRequest(character), wantCode: codes.InvalidArgument},
		{name: "more than 30 entries", ctx: asGrantMember(member), req: tooManyLines, wantCode: codes.InvalidArgument},
		{name: "quantity 0", ctx: asGrantMember(member), req: bagGrantRequest(character, 0), wantCode: codes.InvalidArgument},
		{name: "quantity 31", ctx: asGrantMember(member), req: bagGrantRequest(character, 31), wantCode: codes.InvalidArgument},
		{name: "over 30 slots in total", ctx: asGrantMember(member), req: bagGrantRequest(character, 30, 1), wantCode: codes.InvalidArgument},
		{name: "no snapshot", ctx: asGrantMember(member), req: noSnapshot, wantCode: codes.InvalidArgument},
		{name: "bag full", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: errcode.Refuse(errcode.BagFull),
			wantCode: codes.FailedPrecondition, wantReason: errcode.BagFull, reaches: true},
		{name: "not the member's character", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: errCharacterNotFound,
			wantCode: codes.NotFound, reaches: true},
		{name: "character-service down", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: errCharacterCheckUnavailable,
			wantCode: codes.Unavailable, reaches: true},
		{name: "invalid snapshot", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: ErrSnapshotInvalid,
			wantCode: codes.InvalidArgument, reaches: true},
		{name: "grant id of another member", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: ErrGrantIDTaken,
			wantCode: codes.AlreadyExists, reaches: true},
		{name: "store down", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: commonconstants.ErrTransient,
			wantCode: codes.Unavailable, reaches: true},
		{name: "anything else", ctx: asGrantMember(member), req: bagGrantRequest(character, 1), serviceErr: errors.New("boom"),
			wantCode: codes.Internal, reaches: true},
	}
	for _, tt := range cases {
		t.Run(tt.name, func(t *testing.T) {
			svc := &fakeBagGrantService{result: &GrantResult{}, err: tt.serviceErr}

			_, err := NewHandler(svc, nil).GrantItemsToBag(tt.ctx, tt.req)

			if got := status.Code(err); got != tt.wantCode {
				t.Fatalf("code = %v, want %v (err %v)", got, tt.wantCode, err)
			}
			if tt.wantReason != "" {
				if reason, ok := errcode.RefusalReason(status.Convert(err)); !ok || reason != tt.wantReason {
					t.Errorf("reason = %q, want %q", reason, tt.wantReason)
				}
			}
			if reached := svc.calls > 0; reached != tt.reaches {
				t.Errorf("service reached = %v, want %v", reached, tt.reaches)
			}
		})
	}
}

// Opt-in. FS-VHYYH R40 against the database: the minted rows are the member's,
// AVAILABLE, in the bag and held by the named character, so the holder check
// (FS-50MTX R2) holds and the bag reads them as that character's.
func TestGrantItemsToBag_DB_MintsIntoTheCharactersBag(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), db, nil, nil, nil, everyCharacterOwned{})
	sword := seedWeaponTemplate(t, ctx, db, "Rusted Sword", 1, 1)
	member, character := grantMember(t, ctx, db), uuid.New()
	a, _ := twoSnapshots(sword, uuid.Nil)

	got, err := svc.GrantItemsToBag(ctx, member, character, "quest:"+uuid.NewString(), []GrantLine{{Snapshot: a, Quantity: 2}})
	if err != nil {
		t.Fatalf("grant: %v", err)
	}

	rows := mintedRows(t, ctx, db, got.ItemIDs)
	if len(got.ItemIDs) != 2 || len(rows) != 2 {
		t.Fatalf("minted %d ids, %d rows; want 2", len(got.ItemIDs), len(rows))
	}
	for _, id := range got.ItemIDs {
		r := rows[id]
		if r.Owner != member || r.Status != itemStatusAvailable || r.Location != LocationBag || r.CharacterID == nil || *r.CharacterID != character || r.Source != "reward" {
			t.Errorf("%s: owner %s status %s location %s holder %v source %s, want the member's AVAILABLE reward in %s's bag",
				id, r.Owner, r.Status, r.Location, r.CharacterID, r.Source, character)
		}
	}
	var bag int
	if err := db.GetContext(ctx, &bag, `SELECT COUNT(*) FROM item_instances WHERE location = 'BAG' AND character_id = $1`, character); err != nil || bag != 2 {
		t.Errorf("the character's bag holds %d (err %v), want the 2 granted", bag, err)
	}
}

// Opt-in. FS-VHYYH R40, issue I-VHYYH-8 RED: 29 items in the bag, a grant of
// two is refused BAG_FULL whole, the bag still holds 29 and the grant id is not
// spent; once there is room the same grant id grants. The other character's
// bag is not this one's.
func TestGrantItemsToBag_DB_BagShortMintsNothingAndFreesTheGrantID(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), db, nil, nil, nil, everyCharacterOwned{})
	sword := seedWeaponTemplate(t, ctx, db, "Rusted Sword", 1, 1)
	member, character, other := grantMember(t, ctx, db), uuid.New(), uuid.New()
	var held []uuid.UUID
	for range BagCapacity - 1 {
		held = append(held, seedHeld(t, ctx, db, member, character))
	}
	for range BagCapacity {
		seedHeld(t, ctx, db, member, other)
	}
	a, _ := twoSnapshots(sword, uuid.Nil)
	lines := []GrantLine{{Snapshot: a, Quantity: 2}}
	grantID := "quest:" + uuid.NewString()

	_, err := svc.GrantItemsToBag(ctx, member, character, grantID, lines)

	var refusal *errcode.Refusal
	if !errors.As(err, &refusal) || refusal.Code != errcode.BagFull {
		t.Fatalf("err = %v, want a BAG_FULL refusal", err)
	}
	if n := ownedCount(t, ctx, db, member); n != 2*BagCapacity-1 {
		t.Errorf("member owns %d instances, want the %d seeded and nothing minted", n, 2*BagCapacity-1)
	}
	if grantRecorded(t, ctx, db, grantID) {
		t.Errorf("a refused grant recorded its grant id")
	}

	if _, err := db.ExecContext(ctx, `DELETE FROM item_instances WHERE id = $1`, held[0]); err != nil {
		t.Fatalf("free a slot: %v", err)
	}
	got, err := svc.GrantItemsToBag(ctx, member, character, grantID, lines)
	if err != nil {
		t.Fatalf("retry with room: %v", err)
	}
	if got.AlreadyGranted || len(got.ItemIDs) != 2 {
		t.Errorf("retry = %d ids, already granted %v; want 2 freshly minted", len(got.ItemIDs), got.AlreadyGranted)
	}
	again, err := svc.GrantItemsToBag(ctx, member, character, grantID, lines)
	if err != nil || !again.AlreadyGranted || !slices.Equal(again.ItemIDs, got.ItemIDs) {
		t.Errorf("replay = %+v (err %v), want the first grant's ids, already granted", again, err)
	}
	if n := ownedCount(t, ctx, db, member); n != 2*BagCapacity {
		t.Errorf("member owns %d instances, want one grant of 2 on top of %d", n, 2*BagCapacity-2)
	}
}
