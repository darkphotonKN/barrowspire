package items

import (
	"bytes"
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	commonutils "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/common/utils/cursor"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
)

// Opt-in: runs only with ITEMS_TEST_DSN pointing at a migrated items DB.
// Everything happens in one transaction that is rolled back. A find is
// inserted in the bag (FS-VPD8Y R9, FS-18Z5F R27), and the insert never
// writes an existing row: there is no conflict path left for a row the run
// fence skipped.
func TestInsertItemInstancesAtTx_Executes(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer func() { _ = db.Close() }()

	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	var rarityID uuid.UUID
	if err := tx.GetContext(ctx, &rarityID, `SELECT id FROM item_rarities ORDER BY sort_order LIMIT 1`); err != nil {
		t.Fatalf("rarity: %v", err)
	}
	weaponID, templateID := uuid.New(), uuid.New()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO weapons (id, rarity_id, attack_power, critical_rate, weapon_type) VALUES ($1, $2, 6, 0.08, 'sword')`,
		weaponID, rarityID); err != nil {
		t.Fatalf("weapon: %v", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO item_templates (id, item_name, rarity_id, item_type, item_id, required_level) VALUES ($1, 'Test Blade', $2, 'weapon', $3, 1)`,
		templateID, rarityID, weaponID); err != nil {
		t.Fatalf("template: %v", err)
	}

	attack, crit, wtype, character := 6, 0.08, "sword", uuid.New()
	item := &ItemInstance{
		ID: uuid.New(), TemplateID: templateID, OwnerMemberID: uuid.New(), Source: "extracted",
		ItemType: "weapon", Name: "Test Blade", RarityID: &rarityID,
		AttackPower: &attack, CriticalRate: &crit, WeaponType: &wtype, Status: "AVAILABLE",
		Location: LocationStash, CharacterID: &character,
	}

	repo := NewRepository(db)
	if err := repo.InsertItemInstancesAtTx(ctx, tx, []*ItemInstance{item}, LocationBag); err != nil {
		t.Fatalf("insert: %v", err)
	}
	var row struct {
		Location string     `db:"location"`
		RunID    *uuid.UUID `db:"run_id"`
	}
	if err := tx.GetContext(ctx, &row, `SELECT location, run_id FROM item_instances WHERE id = $1`, item.ID); err != nil {
		t.Fatalf("read back: %v", err)
	}
	if row.Location != LocationBag || row.RunID != nil {
		t.Errorf("find = %+v, want the bag and no run id", row)
	}

	if _, err := tx.ExecContext(ctx, `SAVEPOINT again`); err != nil {
		t.Fatalf("savepoint: %v", err)
	}
	if err := repo.InsertItemInstancesAtTx(ctx, tx, []*ItemInstance{item}, LocationBag); !errors.Is(err, commonconstants.ErrDuplicateResource) {
		t.Errorf("re-insert = %v, want a duplicate, never a write over the stored row", err)
	}
}

// Opt-in like the test above, but committed: FreezeItem runs on the pool, not a
// caller's tx, so seeded rows are deleted on cleanup. FreezeItem is settlement step 0b: one conditional
// write, LISTED -> PENDING_SETTLEMENT, guarded on status, owner and the listing
// the item is reserved for (FS-NXP1W §Req 24a).
func TestFreezeItem(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	seller, stranger := uuid.New(), uuid.New()
	thisListing, otherListing := uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	tests := []struct {
		name   string
		status string
		owner  uuid.UUID
		// the listing the seeded item is reserved for
		reservedFor *uuid.UUID
		caller      uuid.UUID
		// the listing the settlement freezes for; uuid.Nil is a pre-ListingID replay
		callerListing uuid.UUID
		skipSeed      bool
		wantFrozen    bool
		wantStatus    string
		// a row the freeze does not match, or an already-frozen one, must come
		// back untouched, updated_at included
		wantUpdatedAtKept bool
	}{
		{name: "listed item owned by seller freezes", status: "LISTED", owner: seller, reservedFor: &thisListing, caller: seller, callerListing: thisListing,
			wantFrozen: true, wantStatus: "PENDING_SETTLEMENT"},
		{name: "already frozen for seller is success and changes nothing", status: "PENDING_SETTLEMENT", owner: seller, reservedFor: &thisListing, caller: seller, callerListing: thisListing,
			wantFrozen: true, wantStatus: "PENDING_SETTLEMENT", wantUpdatedAtKept: true},
		{name: "listed item owned by someone else is refused", status: "LISTED", owner: stranger, reservedFor: &thisListing, caller: seller, callerListing: thisListing,
			wantStatus: "LISTED", wantUpdatedAtKept: true},
		{name: "frozen item owned by someone else is refused", status: "PENDING_SETTLEMENT", owner: stranger, reservedFor: &thisListing, caller: seller, callerListing: thisListing,
			wantStatus: "PENDING_SETTLEMENT", wantUpdatedAtKept: true},
		{name: "available item was unlisted, refused", status: "AVAILABLE", owner: seller, caller: seller, callerListing: thisListing,
			wantStatus: "AVAILABLE", wantUpdatedAtKept: true},
		{name: "missing item is refused", caller: seller, callerListing: thisListing, skipSeed: true},
		// relisted since: the item is the seller's and LISTED, but for a new listing.
		// A retried 0b for the old one must leave it alone.
		{name: "listed for another listing is refused and stays listed", status: "LISTED", owner: seller, reservedFor: &otherListing, caller: seller, callerListing: thisListing,
			wantStatus: "LISTED", wantUpdatedAtKept: true},
		{name: "frozen for another listing is not already applied", status: "PENDING_SETTLEMENT", owner: seller, reservedFor: &otherListing, caller: seller, callerListing: thisListing,
			wantStatus: "PENDING_SETTLEMENT", wantUpdatedAtKept: true},
		// a 0b scheduled before ListingID existed replays with none: it keeps the
		// status-and-owner guard it was started under
		{name: "unscoped replay freezes on status and owner", status: "LISTED", owner: seller, reservedFor: &thisListing, caller: seller, callerListing: uuid.Nil,
			wantFrozen: true, wantStatus: "PENDING_SETTLEMENT"},
		{name: "unscoped replay of an already frozen item is success", status: "PENDING_SETTLEMENT", owner: seller, reservedFor: &thisListing, caller: seller, callerListing: uuid.Nil,
			wantFrozen: true, wantStatus: "PENDING_SETTLEMENT", wantUpdatedAtKept: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID := uuid.New()
			if !tt.skipSeed {
				seedItemInstanceForListing(t, ctx, db, itemID, tt.owner, tt.status, earlier, tt.reservedFor)
			}

			frozen, err := NewRepository(db).FreezeItem(ctx, itemID, tt.caller, tt.callerListing)
			if err != nil {
				t.Fatalf("freeze: %v", err)
			}
			if frozen != tt.wantFrozen {
				t.Errorf("frozen = %v, want %v", frozen, tt.wantFrozen)
			}
			if tt.skipSeed {
				return
			}

			var row struct {
				Status    string     `db:"status"`
				UpdatedAt time.Time  `db:"updated_at"`
				ListingID *uuid.UUID `db:"listing_id"`
			}
			if err := db.GetContext(ctx, &row, `SELECT status, updated_at, listing_id FROM item_instances WHERE id = $1`, itemID); err != nil {
				t.Fatalf("read back: %v", err)
			}
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			if tt.wantUpdatedAtKept && !row.UpdatedAt.Equal(earlier) {
				t.Errorf("updated_at = %v, want untouched %v", row.UpdatedAt, earlier)
			}
			// freezing never re-points or clears the reservation
			switch {
			case tt.reservedFor == nil && row.ListingID != nil:
				t.Errorf("listing_id = %v, want NULL", *row.ListingID)
			case tt.reservedFor != nil && (row.ListingID == nil || *row.ListingID != *tt.reservedFor):
				t.Errorf("listing_id = %v, want %v", row.ListingID, *tt.reservedFor)
			}
		})
	}
}

// Opt-in and committed like TestFreezeItem. TransferItem is settlement step 4
// (FS-NXP1W Req 31): PENDING_SETTLEMENT for this listing -> the buyer's,
// AVAILABLE, listing_id cleared, recorded in item_transfers in the same
// transaction. Already applied is that record, not the item's current state, so
// it holds whatever the buyer has done with the item since (crash point #11).
// A purchase lands in the buyer's stash (FS-VPD8Y R7); every seed starts in the
// bag, so a refusal or an already-applied retry reads bag.
func TestTransferItem(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	seller, buyer, nextOwner := uuid.New(), uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	const (
		thisListing  = "this"
		otherListing = "other"
		noListing    = ""
	)

	tests := []struct {
		name    string
		status  string
		owner   uuid.UUID
		listing string
		// recorded: an earlier attempt already transferred for this listing
		recorded        bool
		skipSeed        bool
		wantTransferred bool
		wantStatus      string
		wantOwner       uuid.UUID
		wantListing     string
		// wantStash: the transfer itself happened in this call
		wantStash bool
	}{
		{name: "frozen for this listing moves to the buyer's stash, unfreezes and is recorded", status: "PENDING_SETTLEMENT", owner: seller, listing: thisListing,
			wantTransferred: true, wantStatus: "AVAILABLE", wantOwner: buyer, wantListing: noListing, wantStash: true},
		{name: "already transferred is success and changes nothing", status: "AVAILABLE", owner: buyer, listing: noListing, recorded: true,
			wantTransferred: true, wantStatus: "AVAILABLE", wantOwner: buyer, wantListing: noListing},
		{name: "already transferred and relisted by the buyer is still success", status: "LISTED", owner: buyer, listing: otherListing, recorded: true,
			wantTransferred: true, wantStatus: "LISTED", wantOwner: buyer, wantListing: otherListing},
		{name: "already transferred and frozen by the buyer's own sale is success and left alone", status: "PENDING_SETTLEMENT", owner: buyer, listing: otherListing, recorded: true,
			wantTransferred: true, wantStatus: "PENDING_SETTLEMENT", wantOwner: buyer, wantListing: otherListing},
		{name: "already transferred and sold on to someone else is still success", status: "AVAILABLE", owner: nextOwner, listing: noListing, recorded: true,
			wantTransferred: true, wantStatus: "AVAILABLE", wantOwner: nextOwner, wantListing: noListing},
		{name: "frozen for another listing is refused, left alone and not recorded", status: "PENDING_SETTLEMENT", owner: seller, listing: otherListing,
			wantStatus: "PENDING_SETTLEMENT", wantOwner: seller, wantListing: otherListing},
		{name: "listed but never frozen is refused and not recorded", status: "LISTED", owner: seller, listing: thisListing,
			wantStatus: "LISTED", wantOwner: seller, wantListing: thisListing},
		{name: "missing item is refused and not recorded", skipSeed: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID, listingID, otherListingID := uuid.New(), uuid.New(), uuid.New()
			listingFor := map[string]*uuid.UUID{thisListing: &listingID, otherListing: &otherListingID, noListing: nil}
			t.Cleanup(func() {
				db.ExecContext(ctx, `DELETE FROM item_transfers WHERE listing_id = $1`, listingID)
			})

			if !tt.skipSeed {
				seedItemInstance(t, ctx, db, itemID, tt.owner, tt.status, earlier)
				if _, err := db.ExecContext(ctx, `UPDATE item_instances SET listing_id = $2 WHERE id = $1`, itemID, listingFor[tt.listing]); err != nil {
					t.Fatalf("seed listing_id: %v", err)
				}
			}
			if tt.recorded {
				if _, err := db.ExecContext(ctx,
					`INSERT INTO item_transfers (listing_id, item_id, buyer_member_id) VALUES ($1, $2, $3)`,
					listingID, itemID, buyer); err != nil {
					t.Fatalf("seed transfer record: %v", err)
				}
			}

			transferred, err := NewRepository(db).TransferItem(ctx, itemID, buyer, listingID)
			if err != nil {
				t.Fatalf("transfer: %v", err)
			}
			if transferred != tt.wantTransferred {
				t.Errorf("transferred = %v, want %v", transferred, tt.wantTransferred)
			}

			// the record exists exactly when the transfer happened: a refusal rolls
			// it back with the write it would have described
			var record struct {
				ItemID uuid.UUID `db:"item_id"`
				Buyer  uuid.UUID `db:"buyer_member_id"`
			}
			err = db.GetContext(ctx, &record, `SELECT item_id, buyer_member_id FROM item_transfers WHERE listing_id = $1`, listingID)
			switch {
			case tt.wantTransferred && err != nil:
				t.Errorf("transfer record: %v, want one for the listing", err)
			case tt.wantTransferred && (record.ItemID != itemID || record.Buyer != buyer):
				t.Errorf("transfer record = (item %v, buyer %v), want (%v, %v)", record.ItemID, record.Buyer, itemID, buyer)
			case !tt.wantTransferred && !errors.Is(err, sql.ErrNoRows):
				t.Errorf("transfer record lookup = %v, want none for a refused transfer", err)
			}

			if tt.skipSeed {
				return
			}

			var row struct {
				Status    string     `db:"status"`
				Owner     uuid.UUID  `db:"owner_member_id"`
				ListingID *uuid.UUID `db:"listing_id"`
				Location  string     `db:"location"`
			}
			if err := db.GetContext(ctx, &row, `SELECT status, owner_member_id, listing_id, location FROM item_instances WHERE id = $1`, itemID); err != nil {
				t.Fatalf("read back: %v", err)
			}
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			if row.Owner != tt.wantOwner {
				t.Errorf("owner = %v, want %v", row.Owner, tt.wantOwner)
			}
			wantLocation := LocationBag
			if tt.wantStash {
				wantLocation = LocationStash
			}
			if row.Location != wantLocation {
				t.Errorf("location = %q, want %q", row.Location, wantLocation)
			}
			want := listingFor[tt.wantListing]
			switch {
			case want == nil && row.ListingID != nil:
				t.Errorf("listing_id = %v, want NULL", *row.ListingID)
			case want != nil && (row.ListingID == nil || *row.ListingID != *want):
				t.Errorf("listing_id = %v, want %v", row.ListingID, *want)
			}
		})
	}
}

// Opt-in and committed like TestFreezeItem. UnfreezeItem is items' share of the
// pre-pivot rollback (FS-NXP1W Req 12): the item goes back to its seller,
// AVAILABLE, listing_id cleared — but only while it is still this listing's
// (Req 24a). It is retried without a cap, so every outcome is success; a row it
// does not match is already applied or no longer this settlement's to touch.
func TestUnfreezeItem(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	seller, stranger := uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	const (
		thisListing  = "this"
		otherListing = "other"
		noListing    = ""
	)

	tests := []struct {
		name        string
		status      string
		owner       uuid.UUID
		listing     string
		skipSeed    bool
		wantStatus  string
		wantListing string
		// a row the rollback does not match must come back untouched, updated_at included
		wantUpdatedAtKept bool
		// still reserved for this listing yet unmatched is an invariant breach: it
		// stays frozen with nothing else to free it, so it has to leave a trace
		wantWarn bool
	}{
		{name: "frozen for this listing goes back to the seller", status: "PENDING_SETTLEMENT", owner: seller, listing: thisListing,
			wantStatus: "AVAILABLE", wantListing: noListing},
		{name: "listed for this listing but never frozen goes back too", status: "LISTED", owner: seller, listing: thisListing,
			wantStatus: "AVAILABLE", wantListing: noListing},
		{name: "already back with the seller is success and changes nothing", status: "AVAILABLE", owner: seller, listing: noListing,
			wantStatus: "AVAILABLE", wantListing: noListing, wantUpdatedAtKept: true},
		{name: "relisted under another listing is left alone", status: "LISTED", owner: seller, listing: otherListing,
			wantStatus: "LISTED", wantListing: otherListing, wantUpdatedAtKept: true},
		{name: "frozen for another listing is left alone", status: "PENDING_SETTLEMENT", owner: seller, listing: otherListing,
			wantStatus: "PENDING_SETTLEMENT", wantListing: otherListing, wantUpdatedAtKept: true},
		{name: "owned by someone else is left alone, and warned about", status: "PENDING_SETTLEMENT", owner: stranger, listing: thisListing,
			wantStatus: "PENDING_SETTLEMENT", wantListing: thisListing, wantUpdatedAtKept: true, wantWarn: true},
		{name: "missing item is nothing to do", skipSeed: true},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID, listingID, otherListingID := uuid.New(), uuid.New(), uuid.New()
			listingFor := map[string]*uuid.UUID{thisListing: &listingID, otherListing: &otherListingID, noListing: nil}

			if !tt.skipSeed {
				// listing_id at INSERT: updated_at is trigger-stamped on any UPDATE,
				// so seeding it afterwards would hide whether the rollback touched the row
				seedItemInstanceForListing(t, ctx, db, itemID, tt.owner, tt.status, earlier, listingFor[tt.listing])
			}

			var logs bytes.Buffer
			prev := slog.Default()
			slog.SetDefault(slog.New(slog.NewTextHandler(&logs, nil)))
			t.Cleanup(func() { slog.SetDefault(prev) })

			if err := NewRepository(db).UnfreezeItem(ctx, itemID, seller, listingID); err != nil {
				t.Fatalf("unfreeze: %v", err)
			}
			if warned := strings.Contains(logs.String(), "level=WARN"); warned != tt.wantWarn {
				t.Errorf("warned = %v, want %v; logs: %s", warned, tt.wantWarn, logs.String())
			}
			if tt.skipSeed {
				return
			}

			var row struct {
				Status    string     `db:"status"`
				Owner     uuid.UUID  `db:"owner_member_id"`
				ListingID *uuid.UUID `db:"listing_id"`
				UpdatedAt time.Time  `db:"updated_at"`
				Location  string     `db:"location"`
			}
			if err := db.GetContext(ctx, &row, `SELECT status, owner_member_id, listing_id, updated_at, location FROM item_instances WHERE id = $1`, itemID); err != nil {
				t.Fatalf("read back: %v", err)
			}
			if row.Location != LocationBag {
				t.Errorf("location = %q, want %q: a rollback keeps where the item was (FS-VPD8Y R8)", row.Location, LocationBag)
			}
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			if row.Owner != tt.owner {
				t.Errorf("owner = %v, want %v: the rollback never changes hands", row.Owner, tt.owner)
			}
			want := listingFor[tt.wantListing]
			switch {
			case want == nil && row.ListingID != nil:
				t.Errorf("listing_id = %v, want NULL", *row.ListingID)
			case want != nil && (row.ListingID == nil || *row.ListingID != *want):
				t.Errorf("listing_id = %v, want %v", row.ListingID, *want)
			}
			if tt.wantUpdatedAtKept && !row.UpdatedAt.Equal(earlier) {
				t.Errorf("updated_at = %v, want untouched %v", row.UpdatedAt, earlier)
			}
		})
	}
}

// Opt-in like TestUnfreezeItem. ReturnItem is settlement step NB1 (FS-NXP1W Req
// 34a): LISTED -> AVAILABLE with listing_id cleared, guarded on status and on the
// listing ID. Zero rows changed is success, unless the row is still tagged for
// this listing, which no retry can fix.
func TestReturnItem(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	seller := uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	const (
		thisListing  = "this"
		otherListing = "other"
		noListing    = ""
	)

	tests := []struct {
		name        string
		status      string
		listing     string
		skipSeed    bool
		wantErr     error
		wantStatus  string
		wantListing string
		// a row NB1 does not match must come back untouched, updated_at included
		wantUpdatedAtKept bool
	}{
		{name: "listed for this listing goes back to the seller with no listing", status: "LISTED", listing: thisListing,
			wantStatus: "AVAILABLE", wantListing: noListing},
		{name: "already returned is success and changes nothing", status: "AVAILABLE", listing: noListing,
			wantStatus: "AVAILABLE", wantListing: noListing, wantUpdatedAtKept: true},
		{name: "relisted under another listing is success and left listed", status: "LISTED", listing: otherListing,
			wantStatus: "LISTED", wantListing: otherListing, wantUpdatedAtKept: true},
		{name: "frozen for another listing is success and left alone", status: "PENDING_SETTLEMENT", listing: otherListing,
			wantStatus: "PENDING_SETTLEMENT", wantListing: otherListing, wantUpdatedAtKept: true},
		{name: "still tagged for this listing but not listed is corrupted", status: "PENDING_SETTLEMENT", listing: thisListing,
			wantErr: ErrItemCorrupted, wantStatus: "PENDING_SETTLEMENT", wantListing: thisListing, wantUpdatedAtKept: true},
		{name: "missing item is not found", skipSeed: true, wantErr: ErrNoItemFound},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID, listingID, otherListingID := uuid.New(), uuid.New(), uuid.New()
			listingFor := map[string]*uuid.UUID{thisListing: &listingID, otherListing: &otherListingID, noListing: nil}

			if !tt.skipSeed {
				// listing_id at INSERT: updated_at is trigger-stamped on any UPDATE
				seedItemInstanceForListing(t, ctx, db, itemID, seller, tt.status, earlier, listingFor[tt.listing])
			}

			err := NewRepository(db).ReturnItem(ctx, itemID, listingID)
			if !errors.Is(err, tt.wantErr) {
				t.Fatalf("err = %v, want %v", err, tt.wantErr)
			}
			if tt.skipSeed {
				return
			}

			row := readItemListing(t, ctx, db, itemID)
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			if row.Owner != seller {
				t.Errorf("owner = %v, want %v: NB1 never changes hands", row.Owner, seller)
			}
			want := listingFor[tt.wantListing]
			switch {
			case want == nil && row.ListingID != nil:
				t.Errorf("listing_id = %v, want NULL", *row.ListingID)
			case want != nil && (row.ListingID == nil || *row.ListingID != *want):
				t.Errorf("listing_id = %v, want %v", row.ListingID, *want)
			}
			if tt.wantUpdatedAtKept && !row.UpdatedAt.Equal(earlier) {
				t.Errorf("updated_at = %v, want untouched %v", row.UpdatedAt, earlier)
			}
		})
	}
}

// Opt-in like TestReturnItem. The race NB1 has to survive (FS-NXP1W Req 24a, Edge
// States "Item relisted before a release retry ran"): NB1 commits but its
// completion is lost, the seller relists the now-AVAILABLE item under a new
// listing, and only then does Temporal retry NB1 with the old listing ID. The
// retry matches nothing and succeeds, and the new listing's item stays LISTED.
func TestReturnItem_RetryAfterRelist_LeavesTheNewListingAlone(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	repo := NewRepository(db)
	seller, itemID, oldListing, newListing := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	seedItemInstanceForListing(t, ctx, db, itemID, seller, "LISTED", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), &oldListing)

	// NB1 commits; Temporal never hears back
	if err := repo.ReturnItem(ctx, itemID, oldListing); err != nil {
		t.Fatalf("first return: %v", err)
	}

	// the seller relists through the real reserve, which stamps the new ID
	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	now := time.Now()
	if _, err := repo.ReserveItemTx(ctx, tx, seller, itemID, newListing, now); err != nil {
		_ = tx.Rollback()
		t.Fatalf("relist: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatalf("commit relist: %v", err)
	}

	// the lost completion makes Temporal retry NB1 with the old listing ID
	if err := repo.ReturnItem(ctx, itemID, oldListing); err != nil {
		t.Fatalf("retried return = %v, want success", err)
	}

	row := readItemListing(t, ctx, db, itemID)
	if row.Status != "LISTED" {
		t.Errorf("status = %q, want LISTED: the retry freed the new listing's item", row.Status)
	}
	if row.ListingID == nil || *row.ListingID != newListing {
		t.Errorf("listing_id = %v, want the new listing %v", row.ListingID, newListing)
	}
}

type itemListingRow struct {
	Status    string     `db:"status"`
	Owner     uuid.UUID  `db:"owner_member_id"`
	ListingID *uuid.UUID `db:"listing_id"`
	UpdatedAt time.Time  `db:"updated_at"`
}

func readItemListing(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID) itemListingRow {
	t.Helper()
	var row itemListingRow
	if err := db.GetContext(ctx, &row, `SELECT status, owner_member_id, listing_id, updated_at FROM item_instances WHERE id = $1`, itemID); err != nil {
		t.Fatalf("read back: %v", err)
	}
	return row
}

func seedItemInstance(t *testing.T, ctx context.Context, db *sqlx.DB, itemID, owner uuid.UUID, status string, updatedAt time.Time) {
	t.Helper()
	seedItemInstanceAtLevel(t, ctx, db, itemID, owner, status, updatedAt, 1)
}

// seedItemInstanceAtLevel seeds an instance whose template requires level.
func seedItemInstanceAtLevel(t *testing.T, ctx context.Context, db *sqlx.DB, itemID, owner uuid.UUID, status string, updatedAt time.Time, level int) {
	t.Helper()
	seedItem(t, ctx, db, itemID, owner, status, updatedAt, level, nil)
}

// seedItemInstanceForListing seeds an instance already reserved for listingID
// (nil for none), written in the INSERT so updated_at stays as given.
func seedItemInstanceForListing(t *testing.T, ctx context.Context, db *sqlx.DB, itemID, owner uuid.UUID, status string, updatedAt time.Time, listingID *uuid.UUID) {
	t.Helper()
	seedItem(t, ctx, db, itemID, owner, status, updatedAt, 1, listingID)
}

func seedItem(t *testing.T, ctx context.Context, db *sqlx.DB, itemID, owner uuid.UUID, status string, updatedAt time.Time, level int, listingID *uuid.UUID) {
	t.Helper()

	var rarityID uuid.UUID
	if err := db.GetContext(ctx, &rarityID, `SELECT id FROM item_rarities ORDER BY sort_order LIMIT 1`); err != nil {
		t.Fatalf("rarity: %v", err)
	}
	weaponID, templateID := uuid.New(), uuid.New()
	if _, err := db.ExecContext(ctx,
		`INSERT INTO weapons (id, rarity_id, attack_power, critical_rate, weapon_type) VALUES ($1, $2, 6, 0.08, 'sword')`,
		weaponID, rarityID); err != nil {
		t.Fatalf("weapon: %v", err)
	}
	if _, err := db.ExecContext(ctx,
		`INSERT INTO item_templates (id, item_name, rarity_id, item_type, item_id, required_level) VALUES ($1, 'Test Blade', $2, 'weapon', $3, $4)`,
		templateID, rarityID, weaponID, level); err != nil {
		t.Fatalf("template: %v", err)
	}
	t.Cleanup(func() {
		// children first: instance -> template -> weapon
		db.ExecContext(ctx, `DELETE FROM item_instances WHERE id = $1`, itemID)
		db.ExecContext(ctx, `DELETE FROM item_templates WHERE id = $1`, templateID)
		db.ExecContext(ctx, `DELETE FROM weapons WHERE id = $1`, weaponID)
	})
	// seeded in the bag, not the column's STASH default, so a write that moves
	// it to the stash (a transfer, FS-VPD8Y R7) is visible, and so is one that
	// must leave it alone (R8)
	if _, err := db.ExecContext(ctx,
		`INSERT INTO item_instances (id, template_id, owner_member_id, source, item_type, name, rarity_id, attack_power, critical_rate, weapon_type, status, updated_at, listing_id, location, character_id)
		 VALUES ($1, $2, $3, 'extracted', 'weapon', 'Test Blade', $4, 6, 0.08, 'sword', $5, $6, $7, $8, $9)`,
		itemID, templateID, owner, rarityID, status, updatedAt, listingID, LocationBag, testCharacter(owner)); err != nil {
		t.Fatalf("item instance: %v", err)
	}
}

// Opt-in: runs only with ITEMS_TEST_DSN. ListItemInstances reads through the
// pool rather than a transaction, so the seed is committed and deleted in
// cleanup instead of rolled back.
func TestListItemInstances_ReturnsStatus(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	owner := uuid.New()
	listedID, availableID, frozenID := uuid.New(), uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	seedItemInstance(t, ctx, db, listedID, owner, "LISTED", earlier)
	seedItemInstance(t, ctx, db, availableID, owner, "AVAILABLE", earlier)
	seedItemInstance(t, ctx, db, frozenID, owner, "PENDING_SETTLEMENT", earlier)

	items, err := NewRepository(db).ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	got := map[uuid.UUID]string{}
	for _, it := range items {
		got[it.ID] = it.Status
	}
	want := map[uuid.UUID]string{listedID: "LISTED", availableID: "AVAILABLE", frozenID: "PENDING_SETTLEMENT"}
	for id, status := range want {
		if got[id] != status {
			t.Errorf("instance %s status = %q, want %q", id, got[id], status)
		}
	}
}

// Opt-in like TestListItemInstances_ReturnsStatus. Both instance reads carry
// where the owner keeps each item (FS-VPD8Y R14).
func TestItemInstanceReads_CarryLocation(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	owner := uuid.New()
	bagID, stashID := uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	seedItemInstance(t, ctx, db, bagID, owner, "AVAILABLE", earlier)
	seedItemInstance(t, ctx, db, stashID, owner, "LISTED", earlier)
	if _, err := db.ExecContext(ctx, `UPDATE item_instances SET location = $2, character_id = NULL WHERE id = $1`, stashID, LocationStash); err != nil {
		t.Fatalf("seed stash location: %v", err)
	}
	want := map[uuid.UUID]string{bagID: LocationBag, stashID: LocationStash}

	repo := NewRepository(db)
	items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	got := map[uuid.UUID]string{}
	for _, it := range items {
		got[it.ID] = it.Location
	}
	for id, location := range want {
		if got[id] != location {
			t.Errorf("ListItemInstances: instance %s location = %q, want %q", id, got[id], location)
		}
		item, err := repo.GetItemInstanceByID(ctx, id)
		if err != nil || item == nil {
			t.Fatalf("GetItemInstanceByID(%s) = %v, %v", id, item, err)
		}
		if item.Location != location {
			t.Errorf("GetItemInstanceByID: instance %s location = %q, want %q", id, item.Location, location)
		}
	}
}

// Opt-in and committed like TestFreezeItem. A listing that ends unsold or is
// cancelled gives the item back where it was (FS-VPD8Y R8): seeded in the bag,
// it reads bag again once AVAILABLE.
func TestListingRelease_KeepsLocation(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	tests := []struct {
		name    string
		release func(r *repository, itemID, listingID uuid.UUID) error
	}{
		{name: "returned unsold", release: func(r *repository, itemID, listingID uuid.UUID) error {
			return r.ReturnItem(ctx, itemID, listingID)
		}},
		{name: "reservation cancelled", release: func(r *repository, itemID, listingID uuid.UUID) error {
			// the reconciler only cancels a reservation still waiting for its listing
			markReservedAgo(t, ctx, db, itemID, 11*time.Minute)
			ok, err := r.CancelReservation(ctx, itemID, listingID)
			if err == nil && !ok {
				return errors.New("cancel matched no row")
			}
			return err
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID, listingID := uuid.New(), uuid.New()
			seedItemInstanceForListing(t, ctx, db, itemID, uuid.New(), "LISTED", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), &listingID)

			if err := tt.release(NewRepository(db), itemID, listingID); err != nil {
				t.Fatalf("release: %v", err)
			}

			var row struct {
				Status   string `db:"status"`
				Location string `db:"location"`
			}
			if err := db.GetContext(ctx, &row, `SELECT status, location FROM item_instances WHERE id = $1`, itemID); err != nil {
				t.Fatalf("read back: %v", err)
			}
			if row.Status != "AVAILABLE" || row.Location != LocationBag {
				t.Errorf("status, location = %q, %q, want AVAILABLE, %q", row.Status, row.Location, LocationBag)
			}
		})
	}
}

// Opt-in like TestFreezeItem. ReserveItemTx is AVAILABLE -> LISTED and stamps the
// listing ID the service minted (FS-NXP1W Req 24a); a refused reserve leaves the
// row's listing_id untouched.
func TestReserveItemTx_SetsListingID(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer db.Close()

	seller, stranger := uuid.New(), uuid.New()
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	tests := []struct {
		name          string
		status        string
		owner         uuid.UUID
		wantReserved  bool
		wantStatus    string
		wantListingID bool
	}{
		{name: "available item owned by seller is listed with the minted id", status: "AVAILABLE", owner: seller, wantReserved: true, wantStatus: "LISTED", wantListingID: true},
		{name: "already listed item is refused and keeps no new id", status: "LISTED", owner: seller, wantStatus: "LISTED"},
		{name: "available item owned by someone else is refused", status: "AVAILABLE", owner: stranger, wantStatus: "AVAILABLE"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			itemID, listingID := uuid.New(), uuid.New()
			seedItemInstance(t, ctx, db, itemID, tt.owner, tt.status, earlier)

			tx, err := db.BeginTxx(ctx, nil)
			if err != nil {
				t.Fatalf("begin: %v", err)
			}
			now := time.Now()
			item, err := NewRepository(db).ReserveItemTx(ctx, tx, seller, itemID, listingID, now)
			if tt.wantReserved {
				if err != nil {
					tx.Rollback()
					t.Fatalf("reserve: %v", err)
				}
				if item.ListingID == nil || *item.ListingID != listingID {
					t.Errorf("returned ListingID = %v, want %v", item.ListingID, listingID)
				}
			} else if !errors.Is(err, ErrItemNotReservable) {
				tx.Rollback()
				t.Fatalf("err = %v, want ErrItemNotReservable", err)
			}
			if err := tx.Commit(); err != nil {
				t.Fatalf("commit: %v", err)
			}

			var row struct {
				Status    string     `db:"status"`
				ListingID *uuid.UUID `db:"listing_id"`
				Location  string     `db:"location"`
			}
			if err := db.GetContext(ctx, &row, `SELECT status, listing_id, location FROM item_instances WHERE id = $1`, itemID); err != nil {
				t.Fatalf("read back: %v", err)
			}
			if row.Location != LocationBag {
				t.Errorf("location = %q, want %q: listing keeps where the item is (FS-VPD8Y R8)", row.Location, LocationBag)
			}
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			switch {
			case tt.wantListingID && (row.ListingID == nil || *row.ListingID != listingID):
				t.Errorf("listing_id = %v, want %v", row.ListingID, listingID)
			case !tt.wantListingID && row.ListingID != nil:
				t.Errorf("listing_id = %v, want NULL", *row.ListingID)
			}
		})
	}
}

// Opt-in like TestListItemInstances_ReturnsStatus. An instance reports its
// template's required level on both instance reads (FS-BDA7X Req 30).
func TestItemInstances_CarryTemplateRequiredLevel(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer func() { _ = db.Close() }()

	owner, itemID := uuid.New(), uuid.New()
	seedItemInstanceAtLevel(t, ctx, db, itemID, owner, "AVAILABLE", time.Now(), 7)
	repo := NewRepository(db)

	items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if len(items) != 1 || items[0].RequiredLevel != 7 {
		t.Fatalf("ListItemInstances = %+v, want one instance at required level 7", items)
	}

	item, err := repo.GetItemInstanceByID(ctx, itemID)
	if err != nil {
		t.Fatalf("get: %v", err)
	}
	if item == nil || item.RequiredLevel != 7 {
		t.Fatalf("GetItemInstanceByID = %+v, want required level 7", item)
	}
}

// Opt-in like TestItemInstances_CarryTemplateRequiredLevel; committed and
// cleaned up because the instance reads go through the pool. FS-4R9M9 R48-52:
// a legacy row reads ilvl 1, no affixes and its template's required level; an
// extracted row keeps its own and every read returns them identically; a
// re-extraction with the same affixes leaves them unchanged.
func TestItemInstances_LevelAffixesAndRequiredLevel(t *testing.T) {
	dsn := os.Getenv("ITEMS_TEST_DSN")
	if dsn == "" {
		t.Skip("ITEMS_TEST_DSN not set")
	}
	ctx := context.Background()
	db, err := sqlx.Connect("postgres", dsn)
	if err != nil {
		t.Fatalf("connect: %v", err)
	}
	defer func() { _ = db.Close() }()

	owner, legacyID, rolledID, freshID := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	seedItemInstanceAtLevel(t, ctx, db, legacyID, owner, "AVAILABLE", time.Now(), 2)
	t.Cleanup(func() {
		_, _ = db.ExecContext(ctx, `DELETE FROM item_instances WHERE id = ANY($1)`, pq.Array([]uuid.UUID{rolledID, freshID}))
	})
	repo := NewRepository(db)

	type facts struct {
		itemLevel, requiredLevel int
		affixes                  Affixes
	}
	check := func(t *testing.T, where string, gotLevel, gotRequired int, gotAffixes Affixes, want facts) {
		t.Helper()
		if gotLevel != want.itemLevel || gotRequired != want.requiredLevel || len(gotAffixes) != len(want.affixes) {
			t.Fatalf("%s: ilvl %d, required %d, affixes %+v; want %+v", where, gotLevel, gotRequired, gotAffixes, want)
		}
		for i := range want.affixes {
			if gotAffixes[i] != want.affixes[i] {
				t.Errorf("%s: affix[%d] = %+v, want %+v", where, i, gotAffixes[i], want.affixes[i])
			}
		}
	}
	readAll := func(t *testing.T, id uuid.UUID, want facts) {
		t.Helper()
		items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
		if err != nil {
			t.Fatalf("list: %v", err)
		}
		var listed *ItemInstance
		for _, it := range items {
			if it.ID == id {
				listed = it
			}
		}
		if listed == nil {
			t.Fatalf("ListItemInstances: %s missing", id)
		}
		check(t, "ListItemInstances", listed.ItemLevel, listed.RequiredLevel, listed.Affixes, want)

		byID, err := repo.GetItemInstanceByID(ctx, id)
		if err != nil || byID == nil {
			t.Fatalf("get: %v %v", byID, err)
		}
		check(t, "GetItemInstanceByID", byID.ItemLevel, byID.RequiredLevel, byID.Affixes, want)

		summaries, err := repo.GetItemSummaries(ctx, []uuid.UUID{id})
		if err != nil || len(summaries) != 1 {
			t.Fatalf("summaries: %v %v", summaries, err)
		}
		check(t, "GetItemSummaries", summaries[0].ItemLevel, summaries[0].RequiredLevel, summaries[0].Affixes, want)
	}

	t.Run("legacy row reads defaults and its template's required level", func(t *testing.T) {
		readAll(t, legacyID, facts{itemLevel: 1, requiredLevel: 2, affixes: Affixes{}})
	})

	var templateID uuid.UUID
	if err := db.GetContext(ctx, &templateID, `SELECT template_id FROM item_instances WHERE id = $1`, legacyID); err != nil {
		t.Fatalf("template id: %v", err)
	}
	attack, crit, wtype := 6, 0.08, "sword"
	instance := func(id uuid.UUID, ilvl, required int, affixes Affixes) *ItemInstance {
		return &ItemInstance{
			ID: id, TemplateID: templateID, OwnerMemberID: owner, Source: "extracted", Status: "AVAILABLE",
			ItemType: "weapon", Name: "Test Blade", AttackPower: &attack, CriticalRate: &crit, WeaponType: &wtype,
			ItemLevel: ilvl, RequiredLevel: required, Affixes: affixes, Location: LocationStash,
		}
	}
	rolled := Affixes{{Stat: "strength", Tier: 2, Value: 3}, {Stat: "crit_chance", Tier: 1, Value: 1}}
	inTx := func(t *testing.T, fn func(tx *sqlx.Tx) error) {
		t.Helper()
		if err := commonutils.ExecTx(ctx, db, nil, fn); err != nil {
			t.Fatal(err)
		}
	}
	insert := func(t *testing.T, items ...*ItemInstance) {
		t.Helper()
		inTx(t, func(tx *sqlx.Tx) error { return repo.InsertItemInstancesAtTx(ctx, tx, items, LocationStash) })
	}
	// reextract checks the items out into a run and brings them back out
	// through the run fence (FS-18Z5F R27)
	reextract := func(t *testing.T, items ...*ItemInstance) {
		t.Helper()
		runID := uuid.New()
		inTx(t, func(tx *sqlx.Tx) error {
			for _, item := range items {
				if _, err := tx.ExecContext(ctx, `UPDATE item_instances SET status = 'IN_RUN', run_id = $2 WHERE id = $1`, item.ID, runID); err != nil {
					return fmt.Errorf("check out: %w", err)
				}
			}
			applied, err := repo.ApplyRunItemsTx(ctx, tx, owner, runID, items)
			if err != nil {
				return err
			}
			if len(applied) != len(items) {
				return fmt.Errorf("applied %d of %d", len(applied), len(items))
			}
			return nil
		})
	}

	t.Run("extracted rows keep their own level, required level and affixes", func(t *testing.T) {
		// two new rows in one batch, one with no required level of its own
		// (stored NULL, reads the template's)
		insert(t, instance(rolledID, 9, 6, rolled), instance(freshID, 4, 0, nil))

		readAll(t, rolledID, facts{itemLevel: 9, requiredLevel: 6, affixes: rolled})
		readAll(t, freshID, facts{itemLevel: 4, requiredLevel: 2, affixes: Affixes{}})

		var own *int
		if err := db.GetContext(ctx, &own, `SELECT required_level FROM item_instances WHERE id = $1`, freshID); err != nil {
			t.Fatalf("raw required level: %v", err)
		}
		if own != nil {
			t.Errorf("stored required_level = %d, want NULL", *own)
		}
	})

	t.Run("re-extracting a loadout item with its affixes leaves them unchanged", func(t *testing.T) {
		reextract(t, instance(rolledID, 9, 6, rolled))
		readAll(t, rolledID, facts{itemLevel: 9, requiredLevel: 6, affixes: rolled})
	})

	// the roll is fixed once (R20): an event that does not carry it back, an
	// older producer's zero values, never resets it (I-4R9M9-15)
	t.Run("re-extracting without the roll keeps the stored one", func(t *testing.T) {
		reextract(t, instance(rolledID, 0, 0, nil), instance(legacyID, 0, 0, nil))
		readAll(t, rolledID, facts{itemLevel: 9, requiredLevel: 6, affixes: rolled})
		readAll(t, legacyID, facts{itemLevel: 1, requiredLevel: 2, affixes: Affixes{}})
	})
}

// Every row's placeholders must line up with its arguments; a column count
// that drifts from the argument list breaks any batch of more than one item.
func TestInsertItemsQuery_PlaceholdersMatchArgs(t *testing.T) {
	items := []*ItemInstance{{ItemLevel: 9, RequiredLevel: 6}, {}, {}}

	query, args := insertItemsQueryAt(items, LocationBag)

	if want := 3 * len(insertItemColumns); len(args) != want {
		t.Fatalf("len(args) = %d, want %d", len(args), want)
	}
	if !strings.Contains(query, fmt.Sprintf("$%d)", len(args))) || strings.Contains(query, fmt.Sprintf("$%d", len(args)+1)) {
		t.Errorf("highest placeholder is not $%d:\n%s", len(args), query)
	}
	for _, item := range items {
		if item.ID == uuid.Nil {
			t.Errorf("an item without an id must be given one")
		}
	}

	row := len(insertItemColumns)
	ilvl, required := args[row-3], args[row-1]
	if ilvl != 9 || required.(*int) == nil || *required.(*int) != 6 {
		t.Errorf("first row ilvl, required = %v, %v, want 9, 6", ilvl, required)
	}
	// second row: no level given stores 1, no own requirement stores NULL
	if args[2*row-3] != 1 || args[2*row-1].(*int) != nil {
		t.Errorf("second row ilvl, required = %v, %v, want 1, NULL", args[2*row-3], args[2*row-1])
	}
}

// A foreign-key violation keeps its SQLSTATE through the repo boundary, so the
// consumer can tell a reference that is not there yet from a malformed event,
// while still reading as a constraint violation to every other caller.
func TestWrapDBErr_ForeignKeyViolationKeepsSQLState(t *testing.T) {
	got := wrapDBErr("insert item instances (tx)", &pq.Error{Code: "23503"})

	if !errors.Is(got, commonconstants.ErrConstraintViolation) {
		t.Fatalf("%v is not a constraint violation", got)
	}
	var pqErr *pq.Error
	if !errors.As(got, &pqErr) || pqErr.Code != "23503" {
		t.Fatalf("%v lost its SQLSTATE 23503", got)
	}
	if o := classify(got); o.disposition != retryBounded {
		t.Fatalf("classified as %v, want %v", o.disposition, retryBounded)
	}
}

// Every other constraint violation is still only the sentinel, and rejected.
func TestWrapDBErr_OtherConstraintViolationIsRejected(t *testing.T) {
	got := wrapDBErr("insert item instances (tx)", &pq.Error{Code: "23502"})

	if !errors.Is(got, commonconstants.ErrConstraintViolation) {
		t.Fatalf("%v is not a constraint violation", got)
	}
	if o := classify(got); o.disposition != reject {
		t.Fatalf("classified as %v, want %v", o.disposition, reject)
	}
}

// Opt-in and committed. Loadout reads filter by member and character, so each
// character reads its own and a foreign or new one reads as empty (FS-50MTX
// R12, R22).
func TestGetLoadout_ByCharacter(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), db, nil, nil, nil, everyCharacterOwned{})

	owner, a, b := uuid.New(), uuid.New(), uuid.New()
	swordA := seedHeld(t, ctx, db, owner, a)
	wearAs(t, ctx, db, owner, a, swordA)
	swordB := seedHeld(t, ctx, db, owner, b)
	wearAs(t, ctx, db, owner, b, swordB)
	stranger, theirs := uuid.New(), uuid.New()
	wearAs(t, ctx, db, stranger, theirs, seedHeld(t, ctx, db, stranger, theirs))

	t.Run("two characters read separately", func(t *testing.T) {
		for character, want := range map[uuid.UUID]uuid.UUID{a: swordA, b: swordB} {
			loadout, err := svc.GetLoadout(ctx, owner, &GetLoadoutRequest{MemberId: owner, CharacterId: character})
			if err != nil {
				t.Fatalf("GetLoadout: %v", err)
			}
			if loadout.WeaponId == nil || *loadout.WeaponId != want {
				t.Errorf("GetLoadout of %s: weapon = %v, want %s", character, loadout.WeaponId, want)
			}

			worn, err := svc.GetLoadoutWithItems(ctx, owner, &GetLoadoutRequest{MemberId: owner, CharacterId: character})
			if err != nil {
				t.Fatalf("GetLoadoutWithItems: %v", err)
			}
			if worn.Weapon == nil || worn.Weapon.ID != want {
				t.Fatalf("GetLoadoutWithItems of %s: weapon = %+v, want %s", character, worn.Weapon, want)
			}
			if worn.Weapon.CharacterID == nil || *worn.Weapon.CharacterID != character {
				t.Errorf("worn weapon's holder = %v, want %s", worn.Weapon.CharacterID, character)
			}
		}
	})

	empties := []struct {
		name      string
		character uuid.UUID
	}{
		{"a new character reads an empty loadout", uuid.New()},
		{"another member's character reads an empty loadout", theirs},
	}
	for _, tt := range empties {
		t.Run(tt.name, func(t *testing.T) {
			loadout, err := svc.GetLoadout(ctx, owner, &GetLoadoutRequest{MemberId: owner, CharacterId: tt.character})
			if err != nil {
				t.Fatalf("GetLoadout: %v", err)
			}
			if loadout.Id != nil || loadout.WeaponId != nil {
				t.Errorf("GetLoadout = %+v, want empty", loadout)
			}

			worn, err := svc.GetLoadoutWithItems(ctx, owner, &GetLoadoutRequest{MemberId: owner, CharacterId: tt.character})
			if err != nil {
				t.Fatalf("GetLoadoutWithItems: %v", err)
			}
			if *worn != (LoadoutWithItems{}) {
				t.Errorf("GetLoadoutWithItems = %+v, want empty", worn)
			}
		})
	}
}

// Opt-in and committed. The instance list is a character's held instances plus
// the account's stash, or the stash alone with no character; what another
// character holds is never returned (FS-50MTX R23, R24).
func TestListItemInstances_ByCharacter(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)

	owner, a, b := uuid.New(), uuid.New(), uuid.New()
	heldByA := seedHeld(t, ctx, db, owner, a)
	wornByA := seedHeld(t, ctx, db, owner, a)
	wearAs(t, ctx, db, owner, a, wornByA)
	heldByB := seedHeld(t, ctx, db, owner, b)
	stashed := seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)
	strangersStash := seedAt(t, ctx, db, uuid.New(), "AVAILABLE", LocationStash)

	tests := []struct {
		name      string
		character *uuid.UUID
		want      []uuid.UUID
	}{
		{"a character gets what it holds, worn or not, and the stash", &a, []uuid.UUID{heldByA, wornByA, stashed}},
		{"the other character gets its own and the same stash", &b, []uuid.UUID{heldByB, stashed}},
		{"a character holding nothing gets the stash", ptrTo(uuid.New()), []uuid.UUID{stashed}},
		{"no character gets the stash only", nil, []uuid.UUID{stashed}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: tt.character})
			if err != nil {
				t.Fatalf("list: %v", err)
			}

			got := make([]uuid.UUID, 0, len(items))
			for _, item := range items {
				got = append(got, item.ID)
				if item.ID == strangersStash {
					t.Errorf("listed another member's item")
				}
				switch {
				case item.Location == LocationStash && item.CharacterID != nil:
					t.Errorf("stash item %s has holder %v", item.ID, *item.CharacterID)
				case item.Location == LocationBag && (tt.character == nil || item.CharacterID == nil || *item.CharacterID != *tt.character):
					t.Errorf("held item %s has holder %v, want %v", item.ID, item.CharacterID, tt.character)
				}
			}
			if len(got) != len(tt.want) {
				t.Fatalf("listed %v, want %v", got, tt.want)
			}
			for _, id := range tt.want {
				if !containsID(got, id) {
					t.Errorf("listed %v, missing %s", got, id)
				}
			}
		})
	}
}

func ptrTo[T any](v T) *T { return &v }

// seedAt seeds an instance for owner with status, kept at location: a bag item
// is held by owner's testCharacter.
func seedAt(t *testing.T, ctx context.Context, db *sqlx.DB, owner uuid.UUID, status, location string) uuid.UUID {
	t.Helper()
	id := uuid.New()
	seedItemInstance(t, ctx, db, id, owner, status, time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))
	var holder *uuid.UUID
	if location == LocationBag {
		character := testCharacter(owner)
		holder = &character
	}
	if _, err := db.ExecContext(ctx, `UPDATE item_instances SET location = $2, character_id = $3 WHERE id = $1`, id, location, holder); err != nil {
		t.Fatalf("seed location: %v", err)
	}
	return id
}

// wear puts id in the weapon slot of owner's testCharacter.
func wear(t *testing.T, ctx context.Context, db *sqlx.DB, owner, id uuid.UUID) {
	t.Helper()
	if _, err := db.ExecContext(ctx, `INSERT INTO player_loadouts (member_id, character_id, weapon_instance_id) VALUES ($1, $2, $3)`, owner, testCharacter(owner), id); err != nil {
		t.Fatalf("wear: %v", err)
	}
	t.Cleanup(func() { _, _ = db.ExecContext(ctx, `DELETE FROM player_loadouts WHERE member_id = $1`, owner) })
}

func locationOf(t *testing.T, ctx context.Context, db *sqlx.DB, id uuid.UUID) (status, location string) {
	t.Helper()
	var row struct {
		Status   string `db:"status"`
		Location string `db:"location"`
	}
	if err := db.GetContext(ctx, &row, `SELECT status, location FROM item_instances WHERE id = $1`, id); err != nil {
		t.Fatalf("read back %s: %v", id, err)
	}
	return row.Status, row.Location
}

// Opt-in and committed like TestFreezeItem. The move's SQL against a real
// schema: the next list reads where it went (and back), a worn item is worn,
// a foreign item reads as absent, counts exclude worn items and include listed
// ones, and the write refuses anything not AVAILABLE (FS-VPD8Y R4, R10, R12).
func TestMoveItemInstance_AgainstTheSchema(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	svc := NewService(repo, db, nil, nil, nil, everyCharacterOwned{})

	t.Run("moves to the stash and back, and the list reads it", func(t *testing.T) {
		owner := uuid.New()
		id := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)

		for _, to := range []string{LocationStash, LocationBag} {
			got, err := svc.MoveItemInstance(ctx, owner, &MoveItemInstanceRequest{ItemInstanceID: id, Location: to, CharacterID: testCharacter(owner)})
			if err != nil || got != to {
				t.Fatalf("move to %s = %q, %v", to, got, err)
			}
			items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
			if err != nil || len(items) != 1 || items[0].Location != to {
				t.Fatalf("list after move to %s = %+v, %v", to, items, err)
			}
		}
	})

	t.Run("placement reads worn, and nothing for someone else's item", func(t *testing.T) {
		owner := uuid.New()
		worn := seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)
		wear(t, ctx, db, owner, worn)

		err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
			p, err := repo.ItemPlacementTx(ctx, tx, owner, worn)
			if err != nil || p == nil || !p.Worn {
				t.Errorf("own worn item placement = %+v, %v; want worn", p, err)
			}
			p, err = repo.ItemPlacementTx(ctx, tx, uuid.New(), worn)
			if err != nil || p != nil {
				t.Errorf("foreign placement = %+v, %v; want nil, nil", p, err)
			}
			return nil
		})
		if err != nil {
			t.Fatalf("tx: %v", err)
		}
	})

	t.Run("counts exclude worn and include listed", func(t *testing.T) {
		owner := uuid.New()
		seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
		seedAt(t, ctx, db, owner, "LISTED", LocationBag)
		seedAt(t, ctx, db, owner, "PENDING_SETTLEMENT", LocationBag)
		wear(t, ctx, db, owner, seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag))
		seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)
		seedAt(t, ctx, db, uuid.New(), "AVAILABLE", LocationBag) // someone else's

		err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
			if n, err := repo.CountUnwornAtTx(ctx, tx, owner, LocationBag); err != nil || n != 3 {
				t.Errorf("bag count = %d, %v; want 3", n, err)
			}
			if n, err := repo.CountUnwornAtTx(ctx, tx, owner, LocationStash); err != nil || n != 1 {
				t.Errorf("stash count = %d, %v; want 1", n, err)
			}
			return nil
		})
		if err != nil {
			t.Fatalf("tx: %v", err)
		}
	})

	t.Run("the write refuses anything not available, and someone else's", func(t *testing.T) {
		owner := uuid.New()
		for _, status := range []string{"LISTED", "PENDING_SETTLEMENT", "AVAILABLE"} {
			id := seedAt(t, ctx, db, owner, status, LocationBag)
			who := owner
			if status == "AVAILABLE" {
				who = uuid.New()
			}
			err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
				moved, err := repo.MoveItemInstanceTx(ctx, tx, who, testCharacter(who), id, LocationStash)
				if err != nil || moved {
					t.Errorf("%s by %v: moved = %v, %v; want false", status, who, moved, err)
				}
				return nil
			})
			if err != nil {
				t.Fatalf("tx: %v", err)
			}
			if _, loc := locationOf(t, ctx, db, id); loc != LocationBag {
				t.Errorf("%s location = %q, want it left in the bag", status, loc)
			}
		}
	})
}

// Opt-in and committed. Two concurrent moves into a bag at 29 leave it at 30:
// the account lock serialises them, so the second counts 30 and is refused
// (FS-VPD8Y R11).
func TestMoveItemInstance_ConcurrentMovesIntoABagAt29(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), db, nil, nil, nil, everyCharacterOwned{})

	owner := uuid.New()
	for range BagCapacity - 1 {
		seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
	}
	stashed := []uuid.UUID{
		seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash),
		seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash),
	}

	errs := make(chan error, len(stashed))
	start := make(chan struct{})
	for _, id := range stashed {
		go func() {
			<-start
			_, err := svc.MoveItemInstance(ctx, owner, &MoveItemInstanceRequest{ItemInstanceID: id, Location: LocationBag, CharacterID: testCharacter(owner)})
			errs <- err
		}()
	}
	close(start)

	var ok, full int
	for range stashed {
		err := <-errs
		var refusal *errcode.Refusal
		switch {
		case err == nil:
			ok++
		case errors.As(err, &refusal) && refusal.Code == errcode.BagFull:
			full++
		default:
			t.Errorf("unexpected error: %v", err)
		}
	}
	if ok != 1 || full != 1 {
		t.Errorf("moved %d, refused BAG_FULL %d; want 1 and 1", ok, full)
	}

	var bag int
	if err := db.GetContext(ctx, &bag, `SELECT COUNT(*) FROM item_instances WHERE owner_member_id = $1 AND location = 'BAG'`, owner); err != nil {
		t.Fatalf("count: %v", err)
	}
	if bag != BagCapacity {
		t.Errorf("bag = %d, want %d", bag, BagCapacity)
	}
}

// reservingRepo reserves the item for a listing, committed on its own
// connection, after the move has read the item as AVAILABLE and before it
// writes: the race a listing can win, since listing never takes the account
// lock.
type reservingRepo struct {
	*repository
	db     *sqlx.DB
	seller uuid.UUID
	itemID uuid.UUID
}

func (r *reservingRepo) CountUnwornAtTx(ctx context.Context, tx *sqlx.Tx, member uuid.UUID, location string) (int, error) {
	err := commonutils.ExecTx(ctx, r.db, nil, func(listing *sqlx.Tx) error {
		_, err := r.ReserveItemTx(ctx, listing, r.seller, r.itemID, uuid.New(), time.Now())
		return err
	})
	if err != nil {
		return 0, fmt.Errorf("reserve mid-move: %w", err)
	}
	return r.repository.CountUnwornAtTx(ctx, tx, member, location)
}

// Opt-in and committed. A move racing a listing never leaves a LISTED item
// with a changed location: the listing wins, the move answers
// ITEM_NOT_AVAILABLE (FS-VPD8Y R10, §Edge States).
func TestMoveItemInstance_LosingARaceToAListing(t *testing.T) {
	ctx, db := catalogueDB(t)

	owner := uuid.New()
	id := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
	repo := &reservingRepo{repository: NewRepository(db), db: db, seller: owner, itemID: id}

	_, err := NewService(repo, db, nil, nil, nil, everyCharacterOwned{}).MoveItemInstance(ctx, owner, &MoveItemInstanceRequest{ItemInstanceID: id, Location: LocationStash, CharacterID: testCharacter(owner)})

	var refusal *errcode.Refusal
	if !errors.As(err, &refusal) || refusal.Code != errcode.ItemNotAvailable {
		t.Fatalf("err = %v, want ITEM_NOT_AVAILABLE", err)
	}
	if status, loc := locationOf(t, ctx, db, id); status != "LISTED" || loc != LocationBag {
		t.Errorf("status, location = %q, %q; want LISTED, %q", status, loc, LocationBag)
	}
}

// bagOf counts owner's unworn bag items, as a loadout write counts them.
func bagOf(t *testing.T, ctx context.Context, db *sqlx.DB, owner uuid.UUID) int {
	t.Helper()
	var n int
	err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
		var err error
		n, err = NewRepository(db).CountUnwornAtTx(ctx, tx, owner, LocationBag)
		return err
	})
	if err != nil {
		t.Fatalf("count bag: %v", err)
	}
	return n
}

// weaponOf reads the instance in owner's weapon slot, nil when empty.
func weaponOf(t *testing.T, ctx context.Context, db *sqlx.DB, owner uuid.UUID) *uuid.UUID {
	t.Helper()
	loadout, err := NewRepository(db).GetLoadout(ctx, &GetLoadoutRequest{MemberId: owner, CharacterId: testCharacter(owner)})
	if err != nil {
		t.Fatalf("read loadout: %v", err)
	}
	return loadout.WeaponId
}

// Opt-in and committed like TestMoveItemInstance_AgainstTheSchema. A loadout
// write against a real schema: unequip and swap send the slot's instance to
// the bag; a write that would grow a bag at or over 30 is refused and changes
// nothing; a bag-item swap at 30 leaves 30 and an equip into an empty slot at
// 30 leaves 29; a bag over 30 keeps every item (FS-VPD8Y R16-R18, R5).
func TestUpdateLoadout_AgainstTheSchema(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	svc := NewService(repo, db, nil, nil, nil, everyCharacterOwned{})

	// account seeds an owner with bag unworn bag items and one stashed item
	// worn in the weapon slot (wear removes the loadout row first on cleanup).
	account := func(t *testing.T, bag int) (owner, worn uuid.UUID, bagItems []uuid.UUID) {
		t.Helper()
		owner = uuid.New()
		for range bag {
			bagItems = append(bagItems, seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag))
		}
		worn = seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)
		wear(t, ctx, db, owner, worn)
		return owner, worn, bagItems
	}
	update := func(owner uuid.UUID, equip *uuid.UUID) error {
		return svc.UpdateLoadout(ctx, owner, &UpdateLoadoutRequest{MemberId: owner, CharacterId: testCharacter(owner), Slot: "weapon", ItemInstanceId: equip})
	}
	wantBagFull := func(t *testing.T, err error) {
		t.Helper()
		var refusal *errcode.Refusal
		if !errors.As(err, &refusal) || refusal.Code != errcode.BagFull {
			t.Fatalf("err = %v, want BAG_FULL", err)
		}
	}

	t.Run("unequip sends the item to the bag and the next list shows it", func(t *testing.T) {
		owner, worn, _ := account(t, 0)

		if err := update(owner, nil); err != nil {
			t.Fatalf("unequip: %v", err)
		}
		if got := weaponOf(t, ctx, db, owner); got != nil {
			t.Errorf("weapon slot = %v, want empty", *got)
		}
		items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
		if err != nil || len(items) != 1 || items[0].ID != worn || items[0].Location != LocationBag {
			t.Fatalf("list after unequip = %+v, %v; want the item in the bag", items, err)
		}
	})

	t.Run("a swap sends the displaced item to the bag", func(t *testing.T) {
		owner, worn, _ := account(t, 0)
		stashed := seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)

		if err := update(owner, &stashed); err != nil {
			t.Fatalf("swap: %v", err)
		}
		if got := weaponOf(t, ctx, db, owner); got == nil || *got != stashed {
			t.Errorf("weapon slot = %v, want %v", got, stashed)
		}
		if _, loc := locationOf(t, ctx, db, worn); loc != LocationBag {
			t.Errorf("displaced location = %q, want %q", loc, LocationBag)
		}
	})

	t.Run("unequip into a bag of 30 is refused and changes nothing", func(t *testing.T) {
		owner, worn, _ := account(t, BagCapacity)

		wantBagFull(t, update(owner, nil))
		if got := weaponOf(t, ctx, db, owner); got == nil || *got != worn {
			t.Errorf("weapon slot = %v, want still %v", got, worn)
		}
		if _, loc := locationOf(t, ctx, db, worn); loc != LocationStash {
			t.Errorf("worn item location = %q, want unchanged %q", loc, LocationStash)
		}
		if n := bagOf(t, ctx, db, owner); n != BagCapacity {
			t.Errorf("bag = %d, want %d", n, BagCapacity)
		}
	})

	t.Run("a bag-item swap at 30 succeeds and leaves 30", func(t *testing.T) {
		owner, worn, bag := account(t, BagCapacity)

		if err := update(owner, &bag[0]); err != nil {
			t.Fatalf("swap: %v", err)
		}
		if _, loc := locationOf(t, ctx, db, worn); loc != LocationBag {
			t.Errorf("displaced location = %q, want %q", loc, LocationBag)
		}
		if n := bagOf(t, ctx, db, owner); n != BagCapacity {
			t.Errorf("bag = %d, want %d", n, BagCapacity)
		}
	})

	t.Run("an equip into an empty slot at 30 leaves 29", func(t *testing.T) {
		owner := uuid.New()
		var bag []uuid.UUID
		for range BagCapacity {
			bag = append(bag, seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag))
		}
		// registered after the seeds, so it runs before their deletes
		t.Cleanup(func() { _, _ = db.ExecContext(ctx, `DELETE FROM player_loadouts WHERE member_id = $1`, owner) })

		if err := update(owner, &bag[0]); err != nil {
			t.Fatalf("equip: %v", err)
		}
		if n := bagOf(t, ctx, db, owner); n != BagCapacity-1 {
			t.Errorf("bag = %d, want %d", n, BagCapacity-1)
		}
	})

	t.Run("a bag over 30 keeps every item", func(t *testing.T) {
		owner, worn, _ := account(t, BagCapacity+3)

		wantBagFull(t, update(owner, nil))
		if n := bagOf(t, ctx, db, owner); n != BagCapacity+3 {
			t.Errorf("bag = %d, want %d", n, BagCapacity+3)
		}
		items, err := repo.ListItemInstances(ctx, &ListItemInstancesRequest{MemberId: owner, CharacterId: ptrTo(testCharacter(owner))})
		if err != nil || len(items) != BagCapacity+4 {
			t.Fatalf("list = %d items, %v; want %d", len(items), err, BagCapacity+4)
		}
		if got := weaponOf(t, ctx, db, owner); got == nil || *got != worn {
			t.Errorf("weapon slot = %v, want still %v", got, worn)
		}
	})
}

// Opt-in and committed like TestUpdateLoadout_AgainstTheSchema. Equipping an
// instance in a run, listed or pending settlement is refused with
// ITEM_NOT_AVAILABLE and changes neither the slot nor the instance; clearing a
// slot is not checked (FS-18Z5F R32).
func TestUpdateLoadout_RefusesAnItemNotAvailable_AgainstTheSchema(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), db, nil, nil, nil, everyCharacterOwned{})
	update := func(owner uuid.UUID, equip *uuid.UUID) error {
		return svc.UpdateLoadout(ctx, owner, &UpdateLoadoutRequest{MemberId: owner, CharacterId: testCharacter(owner), Slot: "weapon", ItemInstanceId: equip})
	}

	seeds := map[string]func(owner uuid.UUID) uuid.UUID{
		"in a run": func(owner uuid.UUID) uuid.UUID { return seedInRun(t, ctx, db, owner, LocationBag, uuid.New()) },
		"listed":   func(owner uuid.UUID) uuid.UUID { return seedAt(t, ctx, db, owner, "LISTED", LocationBag) },
		"pending settlement": func(owner uuid.UUID) uuid.UUID {
			return seedAt(t, ctx, db, owner, "PENDING_SETTLEMENT", LocationBag)
		},
	}
	for name, seed := range seeds {
		t.Run(name+" is refused and changes nothing", func(t *testing.T) {
			owner := uuid.New()
			worn := seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash)
			wear(t, ctx, db, owner, worn)
			item := seed(owner)
			before := runStateOf(t, ctx, db, item)

			err := update(owner, &item)

			var refusal *errcode.Refusal
			if !errors.As(err, &refusal) || refusal.Code != errcode.ItemNotAvailable {
				t.Fatalf("err = %v, want ITEM_NOT_AVAILABLE", err)
			}
			if got := weaponOf(t, ctx, db, owner); got == nil || *got != worn {
				t.Errorf("weapon slot = %v, want still %v", got, worn)
			}
			if _, loc := locationOf(t, ctx, db, worn); loc != LocationStash {
				t.Errorf("worn item location = %q, want unchanged %q", loc, LocationStash)
			}
			if after := runStateOf(t, ctx, db, item); !after.same(before) {
				t.Errorf("item = %+v, want unchanged %+v", after, before)
			}
		})
	}

	t.Run("clearing a slot that holds an item in a run is not refused", func(t *testing.T) {
		owner := uuid.New()
		worn := seedInRun(t, ctx, db, owner, LocationBag, uuid.New())
		wear(t, ctx, db, owner, worn)

		if err := update(owner, nil); err != nil {
			t.Fatalf("unequip: %v", err)
		}
		if got := weaponOf(t, ctx, db, owner); got != nil {
			t.Errorf("weapon slot = %v, want empty", *got)
		}
	})
}

// lockProbeRepo, once the equip has read the instance, tries to reserve it for
// a listing on its own connection with a short lock timeout: the listing never
// takes the account lock, so only the row lock can hold it off.
type lockProbeRepo struct {
	*repository
	db         *sqlx.DB
	owner      uuid.UUID
	itemID     uuid.UUID
	reserveErr error
}

func (r *lockProbeRepo) UpsertLoadoutSlotTx(ctx context.Context, tx *sqlx.Tx, req *UpdateLoadoutRequest) error {
	r.reserveErr = commonutils.ExecTx(ctx, r.db, nil, func(listing *sqlx.Tx) error {
		if _, err := listing.ExecContext(ctx, `SET LOCAL lock_timeout = '200ms'`); err != nil {
			return err
		}
		_, err := r.ReserveItemTx(ctx, listing, r.owner, r.itemID, uuid.New(), time.Now())
		return err
	})
	return r.repository.UpsertLoadoutSlotTx(ctx, tx, req)
}

// Opt-in and committed. The equip holds the instance's row from its status
// read to its commit, so a listing racing it waits rather than reserving an
// item that is being worn (FS-18Z5F R32, §Edge States "Concurrent equip and
// checkout").
func TestUpdateLoadout_HoldsTheEquippedRow(t *testing.T) {
	ctx, db := catalogueDB(t)

	owner := uuid.New()
	item := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
	t.Cleanup(func() { _, _ = db.ExecContext(ctx, `DELETE FROM player_loadouts WHERE member_id = $1`, owner) })
	repo := &lockProbeRepo{repository: NewRepository(db), db: db, owner: owner, itemID: item}

	err := NewService(repo, db, nil, nil, nil, everyCharacterOwned{}).UpdateLoadout(ctx, owner,
		&UpdateLoadoutRequest{MemberId: owner, CharacterId: testCharacter(owner), Slot: "weapon", ItemInstanceId: &item})
	if err != nil {
		t.Fatalf("equip: %v", err)
	}

	var pqErr *pq.Error
	if !errors.As(repo.reserveErr, &pqErr) || pqErr.Code != "55P03" {
		t.Errorf("reserve during the equip = %v, want a lock timeout (55P03)", repo.reserveErr)
	}
	if got := weaponOf(t, ctx, db, owner); got == nil || *got != item {
		t.Errorf("weapon slot = %v, want %v", got, item)
	}
	if status, _ := locationOf(t, ctx, db, item); status != "AVAILABLE" {
		t.Errorf("status = %q, want AVAILABLE", status)
	}
}

// Opt-in and committed. Every marketplace write on an item needs it AVAILABLE,
// LISTED or PENDING_SETTLEMENT, so each one leaves an IN_RUN item exactly as it
// was, even when the item still carries the listing id of a listing cancelled
// before the run (FS-18Z5F R34).
func TestMarketplaceWrites_LeaveAnInRunItemAlone(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)

	writes := []struct {
		name string
		// write reports an error when the marketplace write claims success
		write func(owner, item, listing uuid.UUID) error
	}{
		{"ReserveItem", func(owner, item, _ uuid.UUID) error {
			err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
				_, err := repo.ReserveItemTx(ctx, tx, owner, item, uuid.New(), time.Now())
				return err
			})
			if !errors.Is(err, ErrItemNotReservable) {
				return fmt.Errorf("reserve = %v, want ErrItemNotReservable", err)
			}
			return nil
		}},
		{"CancelReservation", func(_, item, listing uuid.UUID) error {
			if ok, err := repo.CancelReservation(ctx, item, listing); ok || err != nil {
				return fmt.Errorf("cancel = %v, %v; want false, nil", ok, err)
			}
			return nil
		}},
		{"ConfirmReservation", func(_, item, listing uuid.UUID) error {
			if ok, err := repo.ConfirmReservation(ctx, item, listing); ok || err != nil {
				return fmt.Errorf("confirm = %v, %v; want false, nil", ok, err)
			}
			return nil
		}},
		{"FreezeItem", func(owner, item, listing uuid.UUID) error {
			if ok, err := repo.FreezeItem(ctx, item, owner, listing); ok || err != nil {
				return fmt.Errorf("freeze = %v, %v; want false, nil", ok, err)
			}
			return nil
		}},
		{"ReturnItem", func(_, item, listing uuid.UUID) error {
			// zero rows on an item still carrying the listing id reads as corrupted
			if err := repo.ReturnItem(ctx, item, listing); !errors.Is(err, ErrItemCorrupted) {
				return fmt.Errorf("return = %v, want ErrItemCorrupted", err)
			}
			return nil
		}},
		{"UnfreezeItem", func(owner, item, listing uuid.UUID) error {
			// zero rows is success by design: the rollback must end
			return repo.UnfreezeItem(ctx, item, owner, listing)
		}},
		{"TransferItem", func(_, item, listing uuid.UUID) error {
			if ok, err := repo.TransferItem(ctx, item, uuid.New(), listing); ok || err != nil {
				return fmt.Errorf("transfer = %v, %v; want false, nil", ok, err)
			}
			return nil
		}},
	}

	for _, w := range writes {
		t.Run(w.name, func(t *testing.T) {
			owner, listing, run := uuid.New(), uuid.New(), uuid.New()
			item := uuid.New()
			seedItemInstanceForListing(t, ctx, db, item, owner, "AVAILABLE", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), &listing)
			if _, err := db.ExecContext(ctx, `UPDATE item_instances SET status = 'IN_RUN', run_id = $2 WHERE id = $1`, item, run); err != nil {
				t.Fatalf("seed in run: %v", err)
			}
			t.Cleanup(func() { _, _ = db.ExecContext(ctx, `DELETE FROM item_transfers WHERE listing_id = $1`, listing) })
			before := runStateOf(t, ctx, db, item)

			if err := w.write(owner, item, listing); err != nil {
				t.Error(err)
			}

			if after := runStateOf(t, ctx, db, item); !after.same(before) || !after.inRun(run) {
				t.Errorf("item = %+v, want unchanged %+v", after, before)
			}
			var transfers int
			if err := db.GetContext(ctx, &transfers, `SELECT COUNT(*) FROM item_transfers WHERE listing_id = $1`, listing); err != nil || transfers != 0 {
				t.Errorf("transfer records = %d, %v; want none", transfers, err)
			}
		})
	}
}

// Nothing consumed issues no query: the nil transaction is never touched
// (FS-P9G8R R20).
func TestDeleteConsumedItemInstancesTx_EmptyList_NoQuery(t *testing.T) {
	deleted, err := NewRepository(nil).DeleteConsumedItemInstancesTx(context.Background(), nil, uuid.New(), uuid.New(), nil)

	if err != nil || deleted != 0 {
		t.Fatalf("got (%d, %v), want (0, nil)", deleted, err)
	}
}

// seedTxPotions stores one potion instance per owner inside tx, on a template
// seeded in tx, checked out IN_RUN under runID, and returns their ids in the
// owners' order.
func seedTxPotions(t *testing.T, ctx context.Context, tx *sqlx.Tx, runID uuid.UUID, owners ...uuid.UUID) []uuid.UUID {
	t.Helper()
	var rarityID uuid.UUID
	if err := tx.GetContext(ctx, &rarityID, `SELECT id FROM item_rarities ORDER BY sort_order LIMIT 1`); err != nil {
		t.Fatalf("rarity: %v", err)
	}
	consumableID, templateID := uuid.New(), uuid.New()
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO consumables (id, rarity_id, healing_amount) VALUES ($1, $2, 10)`,
		consumableID, rarityID); err != nil {
		t.Fatalf("consumable: %v", err)
	}
	if _, err := tx.ExecContext(ctx,
		`INSERT INTO item_templates (id, item_name, rarity_id, item_type, item_id, required_level) VALUES ($1, 'Lesser Heal Potion', $2, 'consumable', $3, 1)`,
		templateID, rarityID, consumableID); err != nil {
		t.Fatalf("template: %v", err)
	}

	healing := 10
	instances := make([]*ItemInstance, 0, len(owners))
	ids := make([]uuid.UUID, 0, len(owners))
	for _, owner := range owners {
		id := uuid.New()
		ids = append(ids, id)
		instances = append(instances, &ItemInstance{
			ID: id, TemplateID: templateID, OwnerMemberID: owner, Source: "extracted", Status: "AVAILABLE", Location: LocationStash,
			ItemType: "consumable", Name: "Lesser Heal Potion", RarityID: &rarityID, HealingAmount: &healing,
		})
	}
	if err := NewRepository(nil).InsertItemInstancesAtTx(ctx, tx, instances, LocationStash); err != nil {
		t.Fatalf("seed potions: %v", err)
	}
	if _, err := tx.ExecContext(ctx,
		`UPDATE item_instances SET status = 'IN_RUN', run_id = $2 WHERE id = ANY($1)`,
		pq.Array(ids), runID); err != nil {
		t.Fatalf("check out potions: %v", err)
	}
	return ids
}

// existingItemIDs reads which of ids still have a row, as seen by tx.
func existingItemIDs(t *testing.T, ctx context.Context, tx *sqlx.Tx, ids ...uuid.UUID) map[uuid.UUID]bool {
	t.Helper()
	var found []uuid.UUID
	if err := tx.SelectContext(ctx, &found, `SELECT id FROM item_instances WHERE id = ANY($1)`, pq.Array(ids)); err != nil {
		t.Fatalf("read back: %v", err)
	}
	exists := make(map[uuid.UUID]bool, len(found))
	for _, id := range found {
		exists[id] = true
	}
	return exists
}

// Opt-in: runs only with ITEMS_TEST_DSN pointing at a migrated items DB; all in
// one rolled-back transaction. The delete is owner-scoped, run-fenced and
// idempotent: it removes the member's listed instances in this run only; an
// id already gone, owned by another member, or reclaimed by a later run
// matches nothing; and it rolls back with its transaction (FS-P9G8R R17, R20;
// FS-18Z5F *Merge overlap*).
func TestDeleteConsumedItemInstancesTx_OwnerScopedRunFencedAndIdempotent(t *testing.T) {
	ctx, db := catalogueDB(t)
	tx, err := db.BeginTxx(ctx, nil)
	if err != nil {
		t.Fatalf("begin: %v", err)
	}
	defer func() { _ = tx.Rollback() }()

	member, other, runA, runB := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	potions := seedTxPotions(t, ctx, tx, runA, member, member, member, other)
	drunk1, drunk2, kept, foreign := potions[0], potions[1], potions[2], potions[3]
	reclaimed := seedTxPotions(t, ctx, tx, runB, member)[0]
	gone := uuid.New()
	repo := NewRepository(db)

	// a failed transaction takes the delete back with it
	if _, err := tx.ExecContext(ctx, `SAVEPOINT before_delete`); err != nil {
		t.Fatalf("savepoint: %v", err)
	}
	if _, err := repo.DeleteConsumedItemInstancesTx(ctx, tx, member, runA, []uuid.UUID{drunk1}); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if _, err := tx.ExecContext(ctx, `ROLLBACK TO SAVEPOINT before_delete`); err != nil {
		t.Fatalf("rollback to savepoint: %v", err)
	}
	if !existingItemIDs(t, ctx, tx, drunk1)[drunk1] {
		t.Fatalf("a rolled-back delete removed %s", drunk1)
	}

	deleted, err := repo.DeleteConsumedItemInstancesTx(ctx, tx, member, runA, []uuid.UUID{drunk1, drunk2, foreign, reclaimed, gone})
	if err != nil {
		t.Fatalf("delete: %v", err)
	}
	if deleted != 2 {
		t.Fatalf("deleted %d rows, want the member's 2 in run A", deleted)
	}
	exists := existingItemIDs(t, ctx, tx, drunk1, drunk2, kept, foreign, reclaimed)
	if exists[drunk1] || exists[drunk2] {
		t.Errorf("consumed instances still stored: %v", exists)
	}
	if !exists[kept] || !exists[foreign] || !exists[reclaimed] {
		t.Errorf("deleted an instance not consumed by the member in run A: %v", exists)
	}

	again, err := repo.DeleteConsumedItemInstancesTx(ctx, tx, member, runA, []uuid.UUID{drunk1, drunk2})
	if err != nil || again != 0 {
		t.Fatalf("second delete got (%d, %v), want (0, nil)", again, err)
	}
}

// markReservedAgo backdates an item's reservation on the database clock, the
// clock the reconciler measures with.
func markReservedAgo(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID, ago time.Duration) {
	t.Helper()
	if _, err := db.ExecContext(ctx,
		`UPDATE item_instances SET reserved_at = NOW() - make_interval(secs => $2) WHERE id = $1`,
		itemID, ago.Seconds()); err != nil {
		t.Fatalf("backdate reservation: %v", err)
	}
}

type reservationRow struct {
	Status     string     `db:"status"`
	ListingID  *uuid.UUID `db:"listing_id"`
	ReservedAt *time.Time `db:"reserved_at"`
}

func reservationOf(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID) reservationRow {
	t.Helper()
	var row reservationRow
	if err := db.GetContext(ctx, &row, `SELECT status, listing_id, reserved_at FROM item_instances WHERE id = $1`, itemID); err != nil {
		t.Fatalf("read reservation: %v", err)
	}
	return row
}

// Opt-in and committed. ReserveItemTx stamps reserved_at from the database clock,
// the same clock ListStaleReserved measures against, so the 10-minute age is
// never skewed by a Go process's clock or time zone.
func TestReserveItemTx_StampsReservedAtOnTheDatabaseClock(t *testing.T) {
	ctx, db := catalogueDB(t)
	seller, itemID := uuid.New(), uuid.New()
	seedItemInstanceForListing(t, ctx, db, itemID, seller, "AVAILABLE", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), nil)

	err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
		_, err := NewRepository(db).ReserveItemTx(ctx, tx, seller, itemID, uuid.New(), time.Now())
		return err
	})
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}

	var age float64
	if err := db.GetContext(ctx, &age, `SELECT EXTRACT(EPOCH FROM NOW() - reserved_at) FROM item_instances WHERE id = $1`, itemID); err != nil {
		t.Fatalf("read age: %v", err)
	}
	if age < 0 || age > 60 {
		t.Errorf("reservation age = %.0fs on the database clock, want just now", age)
	}
}

// Opt-in and committed. Only a LISTED reservation older than the age, still
// waiting for its listing (reserved_at set), is stale; it comes back with the
// listing it was made for. Every page is read, so rows other tests committed
// cannot push the seeded ones out of view.
func TestListStaleReserved_OnlyReservationsOlderThanTheAge(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), nil, nil, nil, nil, everyCharacterOwned{})
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	seed := func(status string, reservedAgo time.Duration, confirmed bool) StaleReservation {
		r := StaleReservation{ItemID: uuid.New(), ListingID: uuid.New()}
		seedItemInstanceForListing(t, ctx, db, r.ItemID, uuid.New(), status, earlier, &r.ListingID)
		markReservedAgo(t, ctx, db, r.ItemID, reservedAgo)
		if confirmed {
			if _, err := db.ExecContext(ctx, `UPDATE item_instances SET reserved_at = NULL WHERE id = $1`, r.ItemID); err != nil {
				t.Fatalf("confirm seed: %v", err)
			}
		}
		return r
	}
	stale := seed("LISTED", 11*time.Minute, false)
	fresh := seed("LISTED", 9*time.Minute, false)
	confirmed := seed("LISTED", 30*time.Minute, true)
	notListed := seed("AVAILABLE", 30*time.Minute, false)

	found := map[uuid.UUID]StaleReservation{}
	for _, r := range allStaleReserved(t, ctx, svc) {
		found[r.ItemID] = r
	}
	if r, ok := found[stale.ItemID]; !ok || r.ListingID != stale.ListingID {
		t.Errorf("stale reservation = %v, %v; want %v", r, ok, stale)
	}
	for name, r := range map[string]StaleReservation{"younger than the age": fresh, "already confirmed": confirmed, "not listed": notListed} {
		if _, ok := found[r.ItemID]; ok {
			t.Errorf("%s reservation %s came back stale", name, r.ItemID)
		}
	}
}

// Opt-in and committed. Stale reservations page by keyset on (reserved_at, id)
// (FS-9BJCP Req 1, 2): a page is at most 100 whatever the limit asked, next is
// set only when another row follows, and a run of reservations sharing one
// reserved_at, longer than a page, is split across pages with none skipped or
// repeated.
func TestListStaleReserved_PagesByReservedAtAndID(t *testing.T) {
	ctx, db := catalogueDB(t)
	svc := NewService(NewRepository(db), nil, nil, nil, nil, everyCharacterOwned{})
	// older than any reservation other tests stamp from NOW(), so these lead
	tied := time.Date(1999, 1, 1, 0, 0, 0, 0, time.UTC)
	before := tied.Add(-time.Hour)

	// each row is committed; seedItem's own t.Cleanup deletes it (instance,
	// template, weapon), so none of the 1999 rows outlives the test
	seed := func(reservedAt time.Time) uuid.UUID {
		itemID, listingID := uuid.New(), uuid.New()
		seedItemInstanceForListing(t, ctx, db, itemID, uuid.New(), "LISTED", tied, &listingID)
		markReservedAt(t, ctx, db, itemID, reservedAt)
		return itemID
	}
	first := seed(before)
	seeded := map[uuid.UUID]bool{first: true}
	for range 101 {
		seeded[seed(tied)] = true
	}

	for _, limit := range []int{0, 500} {
		page, err := svc.ListStaleReserved(ctx, 10*time.Minute, nil, limit)
		if err != nil {
			t.Fatalf("limit %d: %v", limit, err)
		}
		if len(page.Reservations) != 100 {
			t.Fatalf("limit %d: page of %d, want 100", limit, len(page.Reservations))
		}
		if page.Next == nil {
			t.Fatalf("limit %d: no next with rows still behind the page", limit)
		}
	}

	seen := map[uuid.UUID]int{}
	var prev *StaleReservation
	for _, r := range allStaleReserved(t, ctx, svc) {
		if seeded[r.ItemID] && r.ItemID != first && seen[first] == 0 {
			t.Fatalf("tied reservation %s came before the older %s", r.ItemID, first)
		}
		seen[r.ItemID]++
		if prev != nil && (r.ReservedAt.Before(prev.ReservedAt) || (r.ReservedAt.Equal(prev.ReservedAt) && r.ItemID.String() <= prev.ItemID.String())) {
			t.Fatalf("%s (%s) came after %s (%s): not ordered by (reserved_at, id)", r.ItemID, r.ReservedAt, prev.ItemID, prev.ReservedAt)
		}
		r := r
		prev = &r
	}
	for id := range seeded {
		if seen[id] != 1 {
			t.Errorf("seeded reservation %s seen %d times, want once", id, seen[id])
		}
	}
}

// allStaleReserved reads every page of stale reservations older than 10
// minutes, failing on a page that answers no progress.
func allStaleReserved(t *testing.T, ctx context.Context, svc *service) []StaleReservation {
	t.Helper()
	var all []StaleReservation
	var after *cursor.ReservedAt
	for pages := 0; ; pages++ {
		if pages > 10000 {
			t.Fatal("paging never ended")
		}
		page, err := svc.ListStaleReserved(ctx, 10*time.Minute, after, 0)
		if err != nil {
			t.Fatalf("ListStaleReserved: %v", err)
		}
		all = append(all, page.Reservations...)
		if page.Next == nil {
			if len(page.Reservations) > 100 {
				t.Fatalf("last page of %d, want at most 100", len(page.Reservations))
			}
			return all
		}
		if after != nil && *page.Next == *after {
			t.Fatal("next equals the position sent: no progress")
		}
		after = page.Next
	}
}

func markReservedAt(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID, at time.Time) {
	t.Helper()
	if _, err := db.ExecContext(ctx, `UPDATE item_instances SET reserved_at = $2 WHERE id = $1`, itemID, at); err != nil {
		t.Fatalf("stamp reservation: %v", err)
	}
}

// Opt-in and committed. The reservation writes act only on the reservation for
// the named listing of a LISTED item. Cancel takes only a waiting one
// (reserved_at set) and gives the item back AVAILABLE with no listing; confirm
// takes a waiting or an already confirmed one and keeps it LISTED, so it stops
// being asked about again (FS-04ZB6 Req 1, 3). Release takes only a confirmed
// one (reserved_at NULL) and gives the item back AVAILABLE with no listing
// (Req 4). A miss changes nothing.
func TestReservationReconcileWrites(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	earlier := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

	type write func(itemID, listingID uuid.UUID) (bool, error)
	cancel := func(itemID, listingID uuid.UUID) (bool, error) { return repo.CancelReservation(ctx, itemID, listingID) }
	confirm := func(itemID, listingID uuid.UUID) (bool, error) {
		return repo.ConfirmReservation(ctx, itemID, listingID)
	}
	release := func(itemID, listingID uuid.UUID) (bool, error) {
		return repo.ReleaseConfirmedReservation(ctx, itemID, listingID)
	}

	tests := []struct {
		name         string
		write        write
		status       string // the seeded status; LISTED when empty
		otherListing bool
		confirmed    bool
		wantOK       bool
		wantStatus   string
		wantListing  bool
		wantReserved bool
	}{
		{name: "cancel a waiting reservation", write: cancel, wantOK: true, wantStatus: "AVAILABLE"},
		{name: "cancel names another listing", write: cancel, otherListing: true, wantStatus: "LISTED", wantListing: true, wantReserved: true},
		{name: "cancel an already confirmed reservation", write: cancel, confirmed: true, wantStatus: "LISTED", wantListing: true},
		{name: "confirm a waiting reservation", write: confirm, wantOK: true, wantStatus: "LISTED", wantListing: true},
		{name: "confirm names another listing", write: confirm, otherListing: true, wantStatus: "LISTED", wantListing: true, wantReserved: true},
		{name: "confirm an already confirmed reservation", write: confirm, confirmed: true, wantOK: true, wantStatus: "LISTED", wantListing: true},
		{name: "confirm an AVAILABLE item", write: confirm, status: "AVAILABLE", wantStatus: "AVAILABLE", wantListing: true, wantReserved: true},
		{name: "confirm a PENDING_SETTLEMENT item", write: confirm, status: "PENDING_SETTLEMENT", wantStatus: "PENDING_SETTLEMENT", wantListing: true, wantReserved: true},
		{name: "release a confirmed reservation", write: release, confirmed: true, wantOK: true, wantStatus: "AVAILABLE"},
		{name: "release a waiting reservation", write: release, wantStatus: "LISTED", wantListing: true, wantReserved: true},
		{name: "release names another listing", write: release, confirmed: true, otherListing: true, wantStatus: "LISTED", wantListing: true},
		{name: "release a PENDING_SETTLEMENT item", write: release, status: "PENDING_SETTLEMENT", confirmed: true, wantStatus: "PENDING_SETTLEMENT", wantListing: true},
		{name: "release an AVAILABLE item", write: release, status: "AVAILABLE", confirmed: true, wantStatus: "AVAILABLE", wantListing: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			status := tt.status
			if status == "" {
				status = "LISTED"
			}
			itemID, listingID := uuid.New(), uuid.New()
			seedItemInstanceForListing(t, ctx, db, itemID, uuid.New(), status, earlier, &listingID)
			markReservedAgo(t, ctx, db, itemID, 11*time.Minute)
			if tt.confirmed {
				if _, err := db.ExecContext(ctx, `UPDATE item_instances SET reserved_at = NULL WHERE id = $1`, itemID); err != nil {
					t.Fatalf("confirm seed: %v", err)
				}
			}
			named := listingID
			if tt.otherListing {
				named = uuid.New()
			}

			ok, err := tt.write(itemID, named)

			if err != nil || ok != tt.wantOK {
				t.Fatalf("write = %v, %v; want %v, nil", ok, err, tt.wantOK)
			}
			row := reservationOf(t, ctx, db, itemID)
			if row.Status != tt.wantStatus {
				t.Errorf("status = %q, want %q", row.Status, tt.wantStatus)
			}
			if hasListing := row.ListingID != nil && *row.ListingID == listingID; hasListing != tt.wantListing || (!tt.wantListing && row.ListingID != nil) {
				t.Errorf("listing_id = %v, want kept = %v", row.ListingID, tt.wantListing)
			}
			if (row.ReservedAt != nil) != tt.wantReserved {
				t.Errorf("reserved_at = %v, want set = %v", row.ReservedAt, tt.wantReserved)
			}
		})
	}
}

// backdateUpdatedAt sets itemID's updated_at to at. The BEFORE UPDATE trigger
// stamps updated_at on every UPDATE, so it is switched off for this one write,
// inside a transaction no other session sees it disabled in.
func backdateUpdatedAt(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID, at time.Time) {
	t.Helper()
	err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
		if _, err := tx.ExecContext(ctx, `ALTER TABLE item_instances DISABLE TRIGGER item_instances_updated_at`); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE item_instances SET updated_at = $2 WHERE id = $1`, itemID, at); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `ALTER TABLE item_instances ENABLE TRIGGER item_instances_updated_at`)
		return err
	})
	if err != nil {
		t.Fatalf("backdate updated_at: %v", err)
	}
}

// updatedAgo is how long ago itemID's updated_at was, on the database clock.
func updatedAgo(t *testing.T, ctx context.Context, db *sqlx.DB, itemID uuid.UUID) time.Duration {
	t.Helper()
	var secs float64
	if err := db.GetContext(ctx, &secs, `SELECT EXTRACT(EPOCH FROM NOW() - updated_at) FROM item_instances WHERE id = $1`, itemID); err != nil {
		t.Fatalf("read updated_at age: %v", err)
	}
	return time.Duration(secs * float64(time.Second))
}

// Opt-in and committed. Confirm is idempotent (FS-04ZB6 Req 1): a redelivered
// event confirms again and is told it matched. It stamps updated_at, the age the
// confirmed-reservation backstop reads (Req 13). Once confirmed, cancel can never
// take the item back (Req 3).
func TestConfirmReservation_RepeatsAndThenFencesCancel(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	itemID, listingID := uuid.New(), uuid.New()
	seedItemInstanceForListing(t, ctx, db, itemID, uuid.New(), "LISTED", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), &listingID)
	markReservedAgo(t, ctx, db, itemID, 11*time.Minute)
	backdateUpdatedAt(t, ctx, db, itemID, time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC))

	for _, attempt := range []string{"first", "repeated"} {
		ok, err := repo.ConfirmReservation(ctx, itemID, listingID)
		if err != nil || !ok {
			t.Fatalf("%s confirm = %v, %v; want true, nil", attempt, ok, err)
		}
		row := reservationOf(t, ctx, db, itemID)
		if row.Status != "LISTED" || row.ListingID == nil || *row.ListingID != listingID || row.ReservedAt != nil {
			t.Errorf("%s confirm left %+v, want LISTED under %s with reserved_at NULL", attempt, row, listingID)
		}
		if age := updatedAgo(t, ctx, db, itemID); age < 0 || age > time.Minute {
			t.Errorf("%s confirm: updated_at %s ago, want stamped just now", attempt, age)
		}
	}

	ok, err := repo.CancelReservation(ctx, itemID, listingID)
	if err != nil || ok {
		t.Fatalf("cancel after confirm = %v, %v; want false, nil", ok, err)
	}
	if row := reservationOf(t, ctx, db, itemID); row.Status != "LISTED" || row.ListingID == nil || *row.ListingID != listingID {
		t.Errorf("cancel after confirm left %+v, want still LISTED under %s", row, listingID)
	}
}

// Opt-in and committed. Once the reconciler has cancelled a waiting reservation,
// a late confirm for it misses and the item stays with its seller (FS-04ZB6
// Edge States, "late event after cancel").
func TestConfirmReservation_AfterCancelMisses(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	itemID, listingID := uuid.New(), uuid.New()
	seedItemInstanceForListing(t, ctx, db, itemID, uuid.New(), "LISTED", time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC), &listingID)
	markReservedAgo(t, ctx, db, itemID, 11*time.Minute)

	if ok, err := repo.CancelReservation(ctx, itemID, listingID); err != nil || !ok {
		t.Fatalf("cancel = %v, %v; want true, nil", ok, err)
	}
	ok, err := repo.ConfirmReservation(ctx, itemID, listingID)
	if err != nil || ok {
		t.Fatalf("confirm after cancel = %v, %v; want false, nil", ok, err)
	}
	if row := reservationOf(t, ctx, db, itemID); row.Status != "AVAILABLE" || row.ListingID != nil {
		t.Errorf("confirm after cancel left %+v, want AVAILABLE with no listing", row)
	}
}

// Opt-in and committed. ListConfirmedReservations returns only confirmed
// reservations (LISTED, listing set, reserved_at NULL) whose confirmation is
// older than the age on the database clock, ordered by (updated_at, id), and
// pages by keyset without skipping or repeating one, ties on updated_at
// included (FS-04ZB6 Req 5).
func TestListConfirmedReservations_FiltersOrdersAndPages(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	at := func(hour int) time.Time { return time.Date(1999, 1, 1, hour, 0, 0, 0, time.UTC) }

	seed := func(status string, updatedAt time.Time, withListing bool) ConfirmedReservation {
		r := ConfirmedReservation{ItemID: uuid.New(), ListingID: uuid.New(), UpdatedAt: updatedAt}
		listing := &r.ListingID
		if !withListing {
			listing = nil
		}
		seedItemInstanceForListing(t, ctx, db, r.ItemID, uuid.New(), status, updatedAt, listing)
		return r
	}

	// two share one updated_at, so only the id orders them
	first := seed("LISTED", at(1), true)
	tieA, tieB := seed("LISTED", at(2), true), seed("LISTED", at(2), true)
	if tieB.ItemID.String() < tieA.ItemID.String() {
		tieA, tieB = tieB, tieA
	}
	last := seed("LISTED", at(3), true)
	want := []ConfirmedReservation{first, tieA, tieB, last}

	waiting := seed("LISTED", at(1), true)
	markReservedAgo(t, ctx, db, waiting.ItemID, 11*time.Minute)
	backdateUpdatedAt(t, ctx, db, waiting.ItemID, at(1))
	fresh := seed("LISTED", at(1), true)
	if ok, err := repo.ConfirmReservation(ctx, fresh.ItemID, fresh.ListingID); err != nil || !ok {
		t.Fatalf("confirm fresh = %v, %v", ok, err)
	}
	excluded := map[string]ConfirmedReservation{
		"waiting":            waiting,
		"confirmed just now": fresh,
		"available":          seed("AVAILABLE", at(1), true),
		"pending settlement": seed("PENDING_SETTLEMENT", at(1), true),
		"no listing":         seed("LISTED", at(1), false),
	}

	seeded := map[uuid.UUID]bool{}
	for _, r := range want {
		seeded[r.ItemID] = true
	}
	var got []ConfirmedReservation
	seen := map[uuid.UUID]bool{}
	var after *cursor.UpdatedAt
	var prev *ConfirmedReservation
	for pages := 0; ; pages++ {
		if pages > 10000 {
			t.Fatal("paging never ended")
		}
		page, err := repo.ListConfirmedReservations(ctx, 10*time.Minute, after, 2)
		if err != nil {
			t.Fatalf("ListConfirmedReservations: %v", err)
		}
		if len(page) > 2 {
			t.Fatalf("page of %d, want at most the limit 2", len(page))
		}
		for _, r := range page {
			if seen[r.ItemID] {
				t.Fatalf("%s came back on two pages", r.ItemID)
			}
			seen[r.ItemID] = true
			if prev != nil && (r.UpdatedAt.Before(prev.UpdatedAt) || (r.UpdatedAt.Equal(prev.UpdatedAt) && r.ItemID.String() < prev.ItemID.String())) {
				t.Fatalf("%s (%s) came after %s (%s): not ordered by (updated_at, id)", r.ItemID, r.UpdatedAt, prev.ItemID, prev.UpdatedAt)
			}
			r := r
			prev = &r
			if seeded[r.ItemID] {
				got = append(got, r)
			}
		}
		if len(page) < 2 {
			break
		}
		lastRow := page[len(page)-1]
		after = &cursor.UpdatedAt{ID: lastRow.ItemID, UpdatedAt: lastRow.UpdatedAt}
	}

	if len(got) != len(want) {
		t.Fatalf("got %d of the seeded confirmed reservations, want %d: %+v", len(got), len(want), got)
	}
	for i := range want {
		if got[i].ItemID != want[i].ItemID || got[i].ListingID != want[i].ListingID || !got[i].UpdatedAt.Equal(want[i].UpdatedAt) {
			t.Errorf("position %d = %+v, want %+v", i, got[i], want[i])
		}
	}
	for name, r := range excluded {
		if seen[r.ItemID] {
			t.Errorf("%s item %s came back as a confirmed reservation", name, r.ItemID)
		}
	}
}

// exists reports whether item_instances still has id.
func exists(t *testing.T, ctx context.Context, db *sqlx.DB, id uuid.UUID) bool {
	t.Helper()
	var n int
	if err := db.GetContext(ctx, &n, `SELECT COUNT(*) FROM item_instances WHERE id = $1`, id); err != nil {
		t.Fatalf("count %s: %v", id, err)
	}
	return n == 1
}

// Opt-in and committed like TestMoveItemInstance_AgainstTheSchema. The
// destroy's SQL against a real schema (FS-DQ0VV R26, R27): the caller's
// character's AVAILABLE bag item goes, the whole row, and names its template
// and rarity; anything else matches nothing, reads ErrNotFound and stays; the
// loadout is untouched; through the service, a worn item is refused and stays.
func TestDestroyItemInstance_AgainstTheSchema(t *testing.T) {
	ctx, db := catalogueDB(t)
	repo := NewRepository(db)
	svc := NewService(repo, db, nil, nil, nil, everyCharacterOwned{})

	deleteAs := func(owner, character, id uuid.UUID) (DestroyedItem, error) {
		var got DestroyedItem
		err := commonutils.ExecTx(ctx, db, nil, func(tx *sqlx.Tx) error {
			var err error
			got, err = repo.DeleteBagItemTx(ctx, tx, owner, character, id)
			return err
		})
		return got, err
	}

	t.Run("an available bag item goes, the loadout stays, and a second delete is not found", func(t *testing.T) {
		owner := uuid.New()
		id := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
		worn := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
		wear(t, ctx, db, owner, worn)
		var template uuid.UUID
		var rarity string
		if err := db.GetContext(ctx, &template, `SELECT template_id FROM item_instances WHERE id = $1`, id); err != nil {
			t.Fatalf("template: %v", err)
		}
		if err := db.GetContext(ctx, &rarity, `SELECT r.rarity_code FROM item_instances ii JOIN item_rarities r ON r.id = ii.rarity_id WHERE ii.id = $1`, id); err != nil {
			t.Fatalf("rarity: %v", err)
		}

		got, err := deleteAs(owner, testCharacter(owner), id)
		if err != nil {
			t.Fatalf("delete: %v", err)
		}
		if got.TemplateID != template || got.Rarity != rarity {
			t.Errorf("destroyed = %+v, want {%v %s}", got, template, rarity)
		}
		if exists(t, ctx, db, id) {
			t.Errorf("the row is still there")
		}
		var weapon *uuid.UUID
		if err := db.GetContext(ctx, &weapon, `SELECT weapon_instance_id FROM player_loadouts WHERE member_id = $1`, owner); err != nil || weapon == nil || *weapon != worn {
			t.Errorf("loadout weapon = %v, %v; want the worn item untouched", weapon, err)
		}

		if _, err := deleteAs(owner, testCharacter(owner), id); !errors.Is(err, commonconstants.ErrNotFound) {
			t.Errorf("second delete err = %v, want ErrNotFound", err)
		}
	})

	t.Run("anything else matches nothing and stays", func(t *testing.T) {
		owner := uuid.New()
		inRun := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
		if _, err := db.ExecContext(ctx, `UPDATE item_instances SET status = 'IN_RUN', run_id = $2 WHERE id = $1`, inRun, uuid.New()); err != nil {
			t.Fatalf("check out: %v", err)
		}
		tests := []struct {
			name      string
			id        uuid.UUID
			who, char uuid.UUID
		}{
			{"a stash item", seedAt(t, ctx, db, owner, "AVAILABLE", LocationStash), owner, testCharacter(owner)},
			{"another member's item", seedAt(t, ctx, db, uuid.New(), "AVAILABLE", LocationBag), owner, testCharacter(owner)},
			{"an item another character holds", seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag), owner, uuid.New()},
			{"a listed item", seedAt(t, ctx, db, owner, "LISTED", LocationBag), owner, testCharacter(owner)},
			{"a pending settlement item", seedAt(t, ctx, db, owner, "PENDING_SETTLEMENT", LocationBag), owner, testCharacter(owner)},
			{"an item in a run", inRun, owner, testCharacter(owner)},
		}
		for _, tt := range tests {
			t.Run(tt.name, func(t *testing.T) {
				if _, err := deleteAs(tt.who, tt.char, tt.id); !errors.Is(err, commonconstants.ErrNotFound) {
					t.Errorf("err = %v, want ErrNotFound", err)
				}
				if !exists(t, ctx, db, tt.id) {
					t.Errorf("the row was deleted")
				}
			})
		}
		if _, err := deleteAs(owner, testCharacter(owner), uuid.New()); !errors.Is(err, commonconstants.ErrNotFound) {
			t.Errorf("missing id err = %v, want ErrNotFound", err)
		}
	})

	t.Run("through the service a worn item is refused and stays", func(t *testing.T) {
		owner := uuid.New()
		id := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)
		wear(t, ctx, db, owner, id)

		err := svc.DestroyItemInstance(ctx, owner, &DestroyItemInstanceRequest{ItemInstanceID: id, CharacterID: testCharacter(owner)})

		var refusal *errcode.Refusal
		if !errors.As(err, &refusal) || refusal.Code != errcode.ItemWorn {
			t.Fatalf("err = %v, want ITEM_WORN", err)
		}
		if !exists(t, ctx, db, id) {
			t.Errorf("a worn item was deleted")
		}
	})

	t.Run("through the service an available bag item goes", func(t *testing.T) {
		owner := uuid.New()
		id := seedAt(t, ctx, db, owner, "AVAILABLE", LocationBag)

		if err := svc.DestroyItemInstance(ctx, owner, &DestroyItemInstanceRequest{ItemInstanceID: id, CharacterID: testCharacter(owner)}); err != nil {
			t.Fatalf("destroy: %v", err)
		}
		if exists(t, ctx, db, id) {
			t.Errorf("the row is still there")
		}
	})
}
