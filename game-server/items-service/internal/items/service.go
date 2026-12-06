package items

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"time"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	commonbroker "github.com/darkphotonKN/barrowspire-server/common/broker"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	commonoutbox "github.com/darkphotonKN/barrowspire-server/common/outbox"
	commonutils "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/common/utils/cursor"
	"github.com/darkphotonKN/barrowspire-server/items-service/internal/types"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"google.golang.org/protobuf/proto"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type service struct {
	repo            Repository
	db              *sqlx.DB
	publishCh       commonbroker.Publisher
	outboxPublisher commonoutbox.OutboxPublisher
	inbox           Inbox
	characters      CharacterOwnership
	// withTx runs fn in one transaction on db, committing when fn succeeds.
	withTx func(ctx context.Context, fn func(tx *sqlx.Tx) error) error
}

func NewService(repo Repository, db *sqlx.DB, publishCh commonbroker.Publisher, outboxPublisher commonoutbox.OutboxPublisher, inbox Inbox, characters CharacterOwnership) *service {
	return &service{
		repo:            repo,
		db:              db,
		publishCh:       publishCh,
		outboxPublisher: outboxPublisher,
		inbox:           inbox,
		characters:      characters,
		withTx: func(ctx context.Context, fn func(tx *sqlx.Tx) error) error {
			return commonutils.ExecTx(ctx, db, nil, fn)
		},
	}
}

// Inbox records which events the service has already applied. The mark is
// written in the caller's transaction, so it commits or rolls back with the
// event's own writes.
type Inbox interface {
	MarkEventProcessed(ctx context.Context, tx *sqlx.Tx, eventID uuid.UUID, eventType string) (bool, error)
}

var (
	// errCharacterNotFound: a write named a character that is not one of the
	// caller's live ones. A 404, so another member's character is not disclosed.
	errCharacterNotFound = fmt.Errorf("character not found: %w", commonconstants.ErrNotFound)
	// errCharacterCheckUnavailable: character-service could not answer, so the
	// write is refused. Its own sentinel, because ErrTransient also marks a
	// database fault and only this one may read as character-service being down.
	errCharacterCheckUnavailable = errors.New("character service unavailable")
)

// CharacterOwnership answers whether a character is one of a member's live
// characters. False means foreign, deleted or unknown; an error means the
// question could not be answered, which is never a yes (FS-50MTX R10, R11).
type CharacterOwnership interface {
	OwnsCharacter(ctx context.Context, member, character uuid.UUID) (bool, error)
}

type Repository interface {
	// ItemType operations
	CreateItemType(ctx context.Context, itemType *ItemType) error
	GetItemTypeByID(ctx context.Context, id uuid.UUID) (*ItemType, error)
	GetItemTypeByCode(ctx context.Context, code string) (*ItemType, error)
	ListItemTypes(ctx context.Context) ([]*ItemType, error)

	// ItemRarity operations
	CreateItemRarity(ctx context.Context, rarity *ItemRarity) error
	GetItemRarityByID(ctx context.Context, id uuid.UUID) (*ItemRarity, error)
	GetItemRarityByCode(ctx context.Context, code string) (*ItemRarity, error)
	ListItemRarities(ctx context.Context) ([]*ItemRarity, error)

	// Weapon operations
	CreateWeapon(ctx context.Context, weapon *Weapon) error
	GetWeaponByID(ctx context.Context, id uuid.UUID) (*Weapon, error)
	ListWeapons(ctx context.Context) ([]*Weapon, error)

	// Weapon operations with item template (JOIN queries)
	GetWeaponWithTemplateByID(ctx context.Context, id uuid.UUID) (*WeaponWithTemplate, error)
	ListWeaponsWithTemplate(ctx context.Context) ([]*WeaponWithTemplate, error)

	// Armor operations with item template (JOIN queries)
	ListArmorsWithTemplate(ctx context.Context) ([]*ArmorWithTemplate, error)

	// Consumable operations with item template (JOIN queries)
	ListConsumablesWithTemplate(ctx context.Context) ([]*ConsumableWithTemplate, error)

	// Armor operations
	CreateArmor(ctx context.Context, armor *Armor) error
	GetArmorByID(ctx context.Context, id uuid.UUID) (*Armor, error)
	ListArmors(ctx context.Context) ([]*Armor, error)

	// Consumable operations
	CreateConsumable(ctx context.Context, consumable *Consumable) error
	GetConsumableByID(ctx context.Context, id uuid.UUID) (*Consumable, error)
	ListConsumables(ctx context.Context) ([]*Consumable, error)

	// ItemTemplate operations
	CreateItemTemplate(ctx context.Context, template *ItemTemplate) error
	GetItemTemplateByID(ctx context.Context, id uuid.UUID) (*ItemTemplate, error)
	GetItemTemplateByCode(ctx context.Context, code string) (*ItemTemplate, error)
	ListItemTemplates(ctx context.Context) ([]*ItemTemplate, error)
	ListItemTemplateAggregates(ctx context.Context) ([]*ItemTemplateAggregate, error)

	// Transaction aware create methods (for CreateComplete* flows)
	CreateWeaponTx(ctx context.Context, tx *sqlx.Tx, weapon *Weapon) error
	CreateArmorTx(ctx context.Context, tx *sqlx.Tx, armor *Armor) error
	CreateConsumableTx(ctx context.Context, tx *sqlx.Tx, consumable *Consumable) error
	CreateItemTemplateTx(ctx context.Context, tx *sqlx.Tx, template *ItemTemplate) error

	GetLoadout(ctx context.Context, req *GetLoadoutRequest) (*Loadout, error)
	GetItemInstanceByID(ctx context.Context, id uuid.UUID) (*ItemInstance, error)
	ListItemInstances(ctx context.Context, req *ListItemInstancesRequest) ([]*ItemInstance, error)
	LoadoutSlotTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID, slot string) (*uuid.UUID, error)
	UpsertLoadoutSlotTx(ctx context.Context, tx *sqlx.Tx, req *UpdateLoadoutRequest) error
	UpsertPlayerLoadoutTx(ctx context.Context, tx *sqlx.Tx, req *UpsertPlayerLoadoutRequest) error
	UpsertItemInstanceTx(ctx context.Context, tx *sqlx.Tx, instance *ItemInstance) error
	DeleteConsumedItemInstancesTx(ctx context.Context, tx *sqlx.Tx, memberID, runID uuid.UUID, ids []uuid.UUID) (int64, error)

	// bag and stash (FS-VPD8Y)
	LockAccountTx(ctx context.Context, tx *sqlx.Tx, member uuid.UUID) error
	ItemPlacementTx(ctx context.Context, tx *sqlx.Tx, owner, itemID uuid.UUID) (*ItemPlacement, error)
	LockItemPlacementTx(ctx context.Context, tx *sqlx.Tx, owner, itemID uuid.UUID) (*ItemPlacement, error)
	CountUnwornAtTx(ctx context.Context, tx *sqlx.Tx, member uuid.UUID, location string) (int, error)
	CountUnwornInBagTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID) (int, error)
	MoveItemInstanceTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID, location string) (bool, error)
	HoldInBagTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID) error
	DeleteBagItemTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID) (DestroyedItem, error)

	// run gear checkout (FS-18Z5F)
	LoadoutTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID) (*Loadout, error)
	CheckOutRunGearTx(ctx context.Context, tx *sqlx.Tx, member, character, runID uuid.UUID) ([]*ItemInstance, error)

	// run settlement (FS-18Z5F §F)
	RunItemOwnersTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID) ([]uuid.UUID, error)
	ApplyRunItemsTx(ctx context.Context, tx *sqlx.Tx, member, runID uuid.UUID, items []*ItemInstance) ([]uuid.UUID, error)
	ReleaseRunTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID) (int64, error)
	ReleaseRunMembersTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID, members []uuid.UUID) (int64, error)
	ReleaseRunExceptTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID, settled []uuid.UUID) (int64, error)

	// marketplace
	CountListedTx(ctx context.Context, tx *sqlx.Tx, seller uuid.UUID) (int, error)
	ReserveItemTx(ctx context.Context, tx *sqlx.Tx, sellerID, itemID, listingID uuid.UUID, updatedAt time.Time) (*ItemInstance, error)
	ListStaleReserved(ctx context.Context, olderThan time.Duration, after *cursor.ReservedAt, limit int) ([]StaleReservation, error)
	CancelReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ConfirmReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ReleaseConfirmedReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ListConfirmedReservations(ctx context.Context, olderThan time.Duration, after *cursor.UpdatedAt, limit int) ([]ConfirmedReservation, error)
	FreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) (bool, error)
	TransferItem(ctx context.Context, itemID, buyerID, listingID uuid.UUID) (bool, error)
	UnfreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) error

	// public item facts, for listing pages
	GetItemSummaries(ctx context.Context, ids []uuid.UUID) ([]*ItemSummary, error)
	ReturnItem(ctx context.Context, id, listingID uuid.UUID) error

	// item grants and snapshots (FS-1GZGD)
	InsertItemGrantTx(ctx context.Context, tx *sqlx.Tx, grant *ItemGrant) (bool, error)
	ItemGrantTx(ctx context.Context, tx *sqlx.Tx, grantID string) (*ItemGrant, error)
	TemplateItemTypesTx(ctx context.Context, tx *sqlx.Tx, ids []uuid.UUID) (map[uuid.UUID]string, error)
	RarityIDsTx(ctx context.Context, tx *sqlx.Tx) (map[string]uuid.UUID, error)
	InsertItemInstancesAtTx(ctx context.Context, tx *sqlx.Tx, items []*ItemInstance, location string) error
	TemplateFacts(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*TemplateFacts, error)
	InstanceSnapshots(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*ItemSnapshot, error)
}

func (s *service) CreateItemInstance(createItemInstanceReq *ItemInstance) (*ItemInstance, error) {
	return nil, nil
}

func (s *service) CreatePlayerLoadout(createPlayerLoadoutReq *PlayerLoadout) error {
	return nil
}

// ProcessItemsExtracted settles a run (or field visit) from its extraction, in
// one transaction opened by marking the event in the inbox, so an event is
// applied exactly once: a failure rolls the mark back with the loot, and a
// redelivery of an applied event writes nothing and returns
// ErrAlreadyProcessed (FS-BVM9H Req 3, 6, 7, 10). The run id is the event's
// session id, a run's session id or a field visit's id alike (FS-18Z5F R26).
//
// Every account the settlement may write is locked first, in member-id order,
// so it serializes with checkouts and loadout writes, which take the same lock
// before their rows. Each member's items and loadout are stored through the
// run fence, then each member's consumed items are deleted (FS-P9G8R R17-R19),
// then every instance still IN_RUN under the run is released (R27-R29), or
// only the event's members' when it is partial (FS-GV8WN R12). Nothing else
// is deleted (R30).
//
// An item that cannot be stored on its own (no template, bad affix) is skipped
// with a warning; any other failure is returned, transient or not, for the
// consumer to settle (FS-4R9M9 R49, R50).
func (s *service) ProcessItemsExtracted(ctx context.Context, eventID uuid.UUID, eventType string, req *pb.ItemsExtractedEvent) error {
	runID, err := uuid.Parse(req.GetSessionId())
	if err != nil {
		return fmt.Errorf("store items extracted %s: run id %q: %w: %w", eventID, req.GetSessionId(), commonconstants.ErrUUIDCouldNotBeParsed, err)
	}
	members, err := extractedMembers(req)
	if err != nil {
		return fmt.Errorf("store items extracted %s: %w", eventID, err)
	}
	characters, err := extractedCharacters(req, members)
	if err != nil {
		return fmt.Errorf("store items extracted %s: %w", eventID, err)
	}
	consumed, err := extractedConsumed(req, members)
	if err != nil {
		return fmt.Errorf("store items extracted %s: %w", eventID, err)
	}
	settled, err := settledMembers(req)
	if err != nil {
		return fmt.Errorf("store items extracted %s: %w", eventID, err)
	}
	scope := s.newSettlementScope(runID, req.GetPartial(), members, settled)

	var writeErr error
	err = s.withTx(ctx, func(tx *sqlx.Tx) error {
		isNew, err := s.inbox.MarkEventProcessed(ctx, tx, eventID, eventType)
		if err != nil {
			writeErr = fmt.Errorf("mark event processed: %w", err)
			return writeErr
		}
		if !isNew {
			writeErr = commonconstants.ErrAlreadyProcessed
			return writeErr
		}
		writeErr = s.settleRun(ctx, tx, scope, members, characters, consumed, req.GetPlayerItems())
		return writeErr
	})
	switch {
	case err == nil:
		return nil
	case writeErr == nil:
		// no write failed, the transaction around them did (begin or commit):
		// the store, not the event, is at fault
		return fmt.Errorf("transaction for items extracted %s: %w: %w", eventID, commonconstants.ErrTransient, err)
	default:
		return fmt.Errorf("store items extracted %s: %w", eventID, err)
	}
}

// ApplySettlement applies one run settlement at once, through the same
// ProcessItemsExtracted the items.extracted consumer calls and marked under the
// same event type, so whichever path comes second finds the other's mark and
// applies nothing (FS-GV8WN R11, ADR-0040 §3).
func (s *service) ApplySettlement(ctx context.Context, eventID uuid.UUID, req *pb.ItemsExtractedEvent) error {
	return s.ProcessItemsExtracted(ctx, eventID, commonconstants.ItemsExtracted, req)
}

// extractedMembers parses each player's member id, in event order.
func extractedMembers(req *pb.ItemsExtractedEvent) ([]uuid.UUID, error) {
	members := make([]uuid.UUID, 0, len(req.GetPlayerItems()))
	for _, playerItems := range req.GetPlayerItems() {
		member, err := uuid.Parse(playerItems.GetMemberId())
		if err != nil {
			return nil, fmt.Errorf("member id %q: %w: %w", playerItems.GetMemberId(), commonconstants.ErrUUIDCouldNotBeParsed, err)
		}
		members = append(members, member)
	}
	return members, nil
}

// extractedCharacters parses each player's character id, in event order,
// uuid.Nil for an event that names none, the zero id included: one written
// before FS-50MTX, or a player with no character in play (R32). A value that
// is not a UUID is a producer bug and fails the event as malformed before any
// write, as a member id does.
func extractedCharacters(req *pb.ItemsExtractedEvent, members []uuid.UUID) ([]uuid.UUID, error) {
	characters := make([]uuid.UUID, 0, len(req.GetPlayerItems()))
	for i, playerItems := range req.GetPlayerItems() {
		raw := playerItems.GetCharacterId()
		if raw == "" {
			characters = append(characters, uuid.Nil)
			continue
		}
		character, err := uuid.Parse(raw)
		if err != nil {
			return nil, fmt.Errorf("character id %q of member %s: %w: %w", raw, members[i], commonconstants.ErrUUIDCouldNotBeParsed, err)
		}
		characters = append(characters, character)
	}
	return characters, nil
}

// settledMembers parses the members a whole-run event says were already
// settled. One that is not a UUID is a producer bug and fails the event as
// malformed before any write (FS-GV8WN R14, D3).
func settledMembers(req *pb.ItemsExtractedEvent) ([]uuid.UUID, error) {
	settled := make([]uuid.UUID, 0, len(req.GetSettledMemberIds()))
	for _, raw := range req.GetSettledMemberIds() {
		member, err := uuid.Parse(raw)
		if err != nil {
			return nil, fmt.Errorf("settled member id %q: %w: %w", raw, commonconstants.ErrUUIDCouldNotBeParsed, err)
		}
		settled = append(settled, member)
	}
	return settled, nil
}

// extractedConsumed parses each player's consumed item ids, in event order. One
// that is not a UUID is a producer bug and fails the event as malformed before
// any write (FS-P9G8R R21).
func extractedConsumed(req *pb.ItemsExtractedEvent, members []uuid.UUID) ([][]uuid.UUID, error) {
	consumed := make([][]uuid.UUID, 0, len(req.GetPlayerItems()))
	for i, playerItems := range req.GetPlayerItems() {
		ids := make([]uuid.UUID, 0, len(playerItems.GetConsumedItemIds()))
		for _, raw := range playerItems.GetConsumedItemIds() {
			id, err := uuid.Parse(raw)
			if err != nil {
				return nil, fmt.Errorf("consumed item id %q of member %s: %w: %w", raw, members[i], commonconstants.ErrUUIDCouldNotBeParsed, err)
			}
			ids = append(ids, id)
		}
		consumed = append(consumed, ids)
	}
	return consumed, nil
}

// settlementScope is how much of its run one settlement covers, resolved once
// from the event: the accounts it locks and the IN_RUN instances it releases.
type settlementScope struct {
	runID   uuid.UUID
	partial bool // logged only
	// accounts is every account the settlement may write, unordered and
	// possibly repeated
	accounts func(ctx context.Context, tx *sqlx.Tx) ([]uuid.UUID, error)
	// release makes the covered IN_RUN instances AVAILABLE again and reports
	// how many it released
	release func(ctx context.Context, tx *sqlx.Tx) (int64, error)
}

// newSettlementScope resolves what a settlement of members in the run runID
// covers. A full one writes its members and the owners of instances still
// IN_RUN under the run, who are released even when absent from the event
// (FS-18Z5F R29), and releases the whole run (R27-R29). A partial one writes
// only its members, so it locks and releases only theirs, leaving the rest of
// the run checked out (FS-GV8WN R6, R12). A full one naming members already
// settled releases the run without their instances: their own partial events
// release those, and may still be on their way (R14, D3).
func (s *service) newSettlementScope(runID uuid.UUID, partial bool, members, settled []uuid.UUID) settlementScope {
	if partial {
		return settlementScope{
			runID:   runID,
			partial: true,
			accounts: func(context.Context, *sqlx.Tx) ([]uuid.UUID, error) {
				return members, nil
			},
			release: func(ctx context.Context, tx *sqlx.Tx) (int64, error) {
				released, err := s.repo.ReleaseRunMembersTx(ctx, tx, runID, members)
				if err != nil {
					return 0, fmt.Errorf("release members of run %s: %w", runID, err)
				}
				return released, nil
			},
		}
	}

	return settlementScope{
		runID: runID,
		accounts: func(ctx context.Context, tx *sqlx.Tx) ([]uuid.UUID, error) {
			owners, err := s.repo.RunItemOwnersTx(ctx, tx, runID)
			if err != nil {
				return nil, fmt.Errorf("read owners of run %s: %w", runID, err)
			}
			return append(slices.Clone(members), owners...), nil
		},
		release: func(ctx context.Context, tx *sqlx.Tx) (int64, error) {
			if len(settled) > 0 {
				released, err := s.repo.ReleaseRunExceptTx(ctx, tx, runID, settled)
				if err != nil {
					return 0, fmt.Errorf("release run %s except its settled members: %w", runID, err)
				}
				return released, nil
			}
			released, err := s.repo.ReleaseRunTx(ctx, tx, runID)
			if err != nil {
				return 0, fmt.Errorf("release run %s: %w", runID, err)
			}
			return released, nil
		},
	}
}

// settleRun locks, stores every member, deletes what they used up and
// releases what scope covers of its run. members[i], characters[i] and
// consumed[i] are players[i]'s member id, character and consumed item ids.
func (s *service) settleRun(ctx context.Context, tx *sqlx.Tx, scope settlementScope, members, characters []uuid.UUID, consumed [][]uuid.UUID, players []*pb.PlayerItems) error {
	runID := scope.runID
	accounts, err := scope.accounts(ctx, tx)
	if err != nil {
		return err
	}
	if err := s.lockAccounts(ctx, tx, accounts); err != nil {
		return err
	}
	for i, playerItems := range players {
		if err := s.storeExtractedPlayerItems(ctx, tx, runID, members[i], characters[i], playerItems); err != nil {
			return err
		}
	}

	// consumed items are deleted after every member is stored, so a loadout
	// slot still pointing at one is nulled by its foreign key, and before the
	// release, so a consumed IN_RUN item is deleted, not released first
	// (FS-P9G8R R18; FS-18Z5F §Merge overlap)
	for i, ids := range consumed {
		if err := s.deleteConsumedItems(ctx, tx, runID, members[i], ids); err != nil {
			return err
		}
	}

	released, err := scope.release(ctx, tx)
	if err != nil {
		return err
	}
	slog.Info("run settled", "run_id", runID, "partial", scope.partial, "members", len(members), "released", released)
	return nil
}

// deleteConsumedItems removes the member's items used up in the run runID.
// Nothing consumed makes no call, so an event from an older producer applies
// as before (FS-P9G8R R20).
func (s *service) deleteConsumedItems(ctx context.Context, tx *sqlx.Tx, runID, memberID uuid.UUID, ids []uuid.UUID) error {
	if len(ids) == 0 {
		return nil
	}

	deleted, err := s.repo.DeleteConsumedItemInstancesTx(ctx, tx, memberID, runID, ids)
	if err != nil {
		return fmt.Errorf("delete consumed items of member %s: %w", memberID, err)
	}
	slog.Debug("deleted consumed items",
		"member_id", memberID,
		"run_id", runID,
		"consumed", len(ids),
		"deleted", deleted,
	)

	// fewer rows than ids: a later checkout reclaimed some from the run fence
	// first, so the member keeps them (FS-GV8WN R26, ADR-0040)
	if missed := int64(len(ids)) - deleted; missed > 0 {
		slog.Warn("consumed items no longer under the run fence, not deleted",
			"member_id", memberID,
			"run_id", runID,
			"consumed_item_ids", ids,
			"deleted", deleted,
		)
		consumedDeleteMisses.Add(float64(missed))
	}
	return nil
}

// lockAccounts takes the account lock of every account a settlement may
// write. Once each, in member-id order, so two settlements sharing members
// cannot deadlock on each other. accounts itself is left as it was.
func (s *service) lockAccounts(ctx context.Context, tx *sqlx.Tx, accounts []uuid.UUID) error {
	sorted := slices.Clone(accounts)
	slices.SortFunc(sorted, func(a, b uuid.UUID) int { return bytes.Compare(a[:], b[:]) })
	for _, member := range slices.Compact(sorted) {
		if err := s.repo.LockAccountTx(ctx, tx, member); err != nil {
			return fmt.Errorf("lock account %s: %w", member, err)
		}
	}
	return nil
}

// storeExtractedPlayerItems stores one member's extraction from the run runID
// (FS-18Z5F R27, R28). Finds are inserted. Brought-in items are applied only
// while the run still owns them. Both come home to character's bag, worn or not
// (FS-50MTX R31). The loadout is written as worn out, for that character,
// unless the run never knew it (loadout unknown) or the fence skipped any
// brought-in item: a later checkout owns the member's gear, so this loadout is
// stale. An event with no character (uuid.Nil) has nowhere to hold anything: its
// finds and applied items go to the stash and no loadout is written (R32).
// Items sent home from inside the run always go to the stash (FS-544VP R18).
func (s *service) storeExtractedPlayerItems(ctx context.Context, tx *sqlx.Tx, runID, memberID, character uuid.UUID, playerItems *pb.PlayerItems) error {
	slog.Debug("single player iterated from req.PlayerItems",
		"member_id", memberID,
		"equipment", playerItems.GetEquipment(),
		"inventory", playerItems.GetInventory(),
	)

	// convert inventory and equipment into item instances
	invItemInstances, err := s.MapProtoItemToItemInstances(memberID, playerItems.GetInventory())
	if err != nil {
		return fmt.Errorf("map inventory of member %s: %w", memberID, err)
	}

	equipItemInstances, upsertParams, err := s.MapProtoEquipmentToItemInstances(memberID, character, playerItems.GetEquipment())
	if err != nil {
		return fmt.Errorf("map equipment of member %s: %w", memberID, err)
	}

	items := append(equipItemInstances, invItemInstances...)
	location, holder := settledHome(character)
	for _, item := range items {
		item.Location, item.CharacterID = location, holder
	}
	finds, carried := splitFinds(items, broughtInIDs(playerItems))

	if err := s.repo.InsertItemInstancesAtTx(ctx, tx, finds, location); err != nil {
		return fmt.Errorf("insert finds of member %s: %w", memberID, err)
	}
	if err := s.storeSentHome(ctx, tx, memberID, playerItems.GetSentHome()); err != nil {
		return err
	}

	applied, err := s.repo.ApplyRunItemsTx(ctx, tx, memberID, runID, carried)
	if err != nil {
		return fmt.Errorf("apply brought-in items of member %s: %w", memberID, err)
	}
	skipped := skippedItems(carried, applied)
	for _, id := range skipped {
		slog.Info("brought-in item no longer in this run, skipped",
			"member_id", memberID, "run_id", runID, "item_id", id,
		)
	}

	if holder == nil {
		slog.Warn("settlement event names no character, items left in the stash and no loadout written",
			"member_id", memberID,
			"run_id", runID,
			"finds", len(finds),
			"brought_in_applied", len(applied),
		)
		return nil
	}

	// the run never read their stored loadout, so its empty slots are not an
	// empty loadout: what they wore out is kept as items, the loadout untouched
	if playerItems.GetLoadoutUnknown() {
		slog.Warn("loadout was unknown in the run, leaving the stored loadout as it is",
			"member_id", memberID,
			"finds", len(finds),
			"brought_in_applied", len(applied),
		)
		return nil
	}
	if len(skipped) > 0 {
		slog.Info("a later checkout owns this member's gear, leaving the stored loadout as it is",
			"member_id", memberID, "run_id", runID, "skipped", len(skipped),
		)
		return nil
	}

	if err := s.repo.UpsertPlayerLoadoutTx(ctx, tx, upsertParams); err != nil {
		return fmt.Errorf("upsert loadout of member %s: %w", memberID, err)
	}
	return nil
}

// storeSentHome inserts each item the member sent home from inside the run as
// a new instance in their stash, with no holder (FS-544VP R18). It runs before
// any of the settlement's early returns, so the item lands whatever else the
// event says, and is never refused for a full stash: a settlement grows a
// stash past its cap (R19, FS-VPD8Y R5). An entry carrying an instance id names
// an owned item and is skipped, so no second copy of it is inserted (R20).
// Nothing sent makes no call.
func (s *service) storeSentHome(ctx context.Context, tx *sqlx.Tx, memberID uuid.UUID, sentHome []*pb.Item) error {
	protos := make([]*pb.Item, 0, len(sentHome))
	for _, protoItem := range sentHome {
		if protoItem.GetInstanceId() != "" {
			slog.Warn("sent-home item carries an instance id, skipped",
				"member_id", memberID,
				"instance_id", protoItem.GetInstanceId(),
			)
			continue
		}
		protos = append(protos, protoItem)
	}
	if len(protos) == 0 {
		return nil
	}

	sent, err := s.MapProtoItemToItemInstances(memberID, protos)
	if err != nil {
		return fmt.Errorf("map sent-home items of member %s: %w", memberID, err)
	}
	for _, item := range sent {
		item.Location, item.CharacterID = LocationStash, nil
	}
	if err := s.repo.InsertItemInstancesAtTx(ctx, tx, sent, LocationStash); err != nil {
		return fmt.Errorf("insert sent-home items of member %s: %w", memberID, err)
	}
	slog.Debug("stored sent-home items in the stash", "member_id", memberID, "sent_home", len(sent))
	return nil
}

// settledHome is where a settlement for character sends a member's items: its
// bag, held by it, or the stash with no holder when the event named none
// (FS-50MTX R31, R32).
func settledHome(character uuid.UUID) (string, *uuid.UUID) {
	if character == uuid.Nil {
		return LocationStash, nil
	}
	return LocationBag, &character
}

// broughtInIDs are the instance ids an extraction carries: the items the
// member brought into the run. A find has none. A malformed id is not one
// either; the mappers fail or skip that item.
func broughtInIDs(playerItems *pb.PlayerItems) map[uuid.UUID]bool {
	equipment := playerItems.GetEquipment()
	protos := append([]*pb.Item{
		equipment.GetWeapon(), equipment.GetHead(), equipment.GetChest(),
		equipment.GetGloves(), equipment.GetLegs(),
		equipment.GetRing_1(), equipment.GetRing_2(),
		equipment.GetConsumable_1(), equipment.GetConsumable_2(), equipment.GetConsumable_3(),
	}, playerItems.GetInventory()...)

	ids := make(map[uuid.UUID]bool)
	for _, protoItem := range protos {
		if id, err := uuid.Parse(protoItem.GetInstanceId()); err == nil {
			ids[id] = true
		}
	}
	return ids
}

// splitFinds separates the items found in the run from those brought into it.
func splitFinds(items []*ItemInstance, broughtIn map[uuid.UUID]bool) (finds, carried []*ItemInstance) {
	for _, item := range items {
		if broughtIn[item.ID] {
			carried = append(carried, item)
		} else {
			finds = append(finds, item)
		}
	}
	return finds, carried
}

// skippedItems are the ids of carried the fence did not apply.
func skippedItems(carried []*ItemInstance, applied []uuid.UUID) []uuid.UUID {
	var skipped []uuid.UUID
	for _, item := range carried {
		if !slices.Contains(applied, item.ID) {
			skipped = append(skipped, item.ID)
		}
	}
	return skipped
}

/**
* Converts the equipped items, equipment, extracted from items.extracted event into ItemInstance entities for
* updating the item instance table and formatted into PlayerLoadout for updating player_loadouts table.
* Nil equipment means nothing equipped: the proto getters are nil-safe.
**/
func (s *service) MapProtoEquipmentToItemInstances(memberID, characterID uuid.UUID, equipmentProto *pb.Equipment) ([]*ItemInstance, *UpsertPlayerLoadoutRequest, error) {
	// holds both existing ids and new ids
	playerLoadoutParam := &UpsertPlayerLoadoutRequest{
		MemberID:    memberID,
		CharacterID: characterID,
	}

	itemInstances := make([]*ItemInstance, 0)

	// convert each item invidually to maintain mapping
	chestInstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetChest())
	if err == nil {
		// update
		playerLoadoutParam.ChestInstanceID = &chestInstanceItem.ID
		itemInstances = append(itemInstances, chestInstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert chest item to instanceItem.",
			"error", err,
		)
	}

	weaponInstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetWeapon())

	if err == nil {
		playerLoadoutParam.WeaponInstanceID = &weaponInstanceItem.ID
		itemInstances = append(itemInstances, weaponInstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert weapon item to instanceItem.",
			"error", err,
		)
	}

	headInstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetHead())
	if err == nil {
		playerLoadoutParam.HeadInstanceID = &headInstanceItem.ID
		itemInstances = append(itemInstances, headInstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert head item to instanceItem.",
			"error", err,
		)
	}

	glovesInstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetGloves())
	if err == nil {
		playerLoadoutParam.GlovesInstanceID = &glovesInstanceItem.ID
		itemInstances = append(itemInstances, glovesInstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert gloves item to instanceItem.",
			"error", err,
		)
	}

	legsInstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetLegs())
	if err == nil {
		playerLoadoutParam.LegsInstanceID = &legsInstanceItem.ID
		itemInstances = append(itemInstances, legsInstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert legs item to instanceItem.",
			"error", err,
		)
	}

	ring1InstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetRing_1())
	if err == nil {
		playerLoadoutParam.Ring1InstanceID = &ring1InstanceItem.ID
		itemInstances = append(itemInstances, ring1InstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert ring_1 item to instanceItem.",
			"error", err,
		)
	}

	ring2InstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetRing_2())
	if err == nil {
		playerLoadoutParam.Ring2InstanceID = &ring2InstanceItem.ID
		itemInstances = append(itemInstances, ring2InstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert ring_2 item to instanceItem.",
			"error", err,
		)
	}

	consumable1InstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetConsumable_1())
	if err == nil {
		playerLoadoutParam.Consumable1ID = &consumable1InstanceItem.ID
		itemInstances = append(itemInstances, consumable1InstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert consumable_1 item to instanceItem.",
			"error", err,
		)
	}

	consumable2InstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetConsumable_2())
	if err == nil {
		playerLoadoutParam.Consumable2ID = &consumable2InstanceItem.ID
		itemInstances = append(itemInstances, consumable2InstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert consumable_2 item to instanceItem.",
			"error", err,
		)
	}

	consumable3InstanceItem, err := s.ConvertSingleProtoItemtoItemInstance(memberID, equipmentProto.GetConsumable_3())
	if err == nil {
		playerLoadoutParam.Consumable3ID = &consumable3InstanceItem.ID
		itemInstances = append(itemInstances, consumable3InstanceItem)
	} else {
		if errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed) {
			return nil, nil, err
		}
		slog.Warn("Couldn't convert consumable_3 item to instanceItem.",
			"error", err,
		)
	}

	slog.Debug("Completed building playerloadoutParam and itemInstances",
		"item_instances", itemInstances,
		"player_loadout_param", playerLoadoutParam,
	)

	return itemInstances, playerLoadoutParam, nil
}

// ConvertSingleProtoItemtoItemInstance maps one extracted item to the row the
// member now owns. An item found in the run (no instance id) gets a new id; a
// brought-in item keeps its own, and the run-fenced update keeps its stored
// owner, source and roll (FS-4R9M9 R20, R53, FS-18Z5F R27). An item without a
// template cannot be stored and is refused.
func (s *service) ConvertSingleProtoItemtoItemInstance(memberID uuid.UUID, protoItem *pb.Item) (*ItemInstance, error) {
	if protoItem == nil {
		slog.Debug("Nothing to convert, protoItem was nil")
		return nil, fmt.Errorf("nil pb.Item cant be converted into ItemInstance.")
	}

	templateID, err := uuid.Parse(protoItem.TemplateId)
	if err != nil {
		return nil, fmt.Errorf("extracted item %q has no usable template_id %q: %w", protoItem.Name, protoItem.TemplateId, err)
	}

	var itemId uuid.UUID
	if protoItem.InstanceId == "" {
		itemId = uuid.New()
	} else {
		itemId, err = uuid.Parse(protoItem.InstanceId)
		if err != nil {
			slog.Error("error parsing protoItem's instanceID",
				"instance_id", protoItem.InstanceId,
			)
			return nil, commonconstants.ErrUUIDCouldNotBeParsed
		}
	}

	description := protoItem.Description

	// empty rarity_id = no rarity (NULL); a malformed one keeps the item, NULL rarity
	var rarityID *uuid.UUID
	if protoItem.RarityId != "" {
		if parsed, err := uuid.Parse(protoItem.RarityId); err == nil {
			rarityID = &parsed
		} else {
			slog.Warn("malformed rarity_id on extracted item, storing NULL rarity",
				"rarity_id", protoItem.RarityId,
			)
		}
	}

	item := &ItemInstance{
		ID:            itemId,
		TemplateID:    templateID,
		OwnerMemberID: memberID,
		Source:        "extracted",
		Status:        "AVAILABLE",
		ItemType:      protoItem.ItemType,
		Name:          protoItem.Name,
		RarityID:      rarityID,
		Description:   &description,
		ItemLevel:     max(int(protoItem.ItemLevel), 1),
		RequiredLevel: max(int(protoItem.RequiredLevel), 0),
		Affixes:       wellFormedAffixes(itemId, protoItem.Affixes),
	}
	setTypedStats(item, protoItem)

	return item, nil
}

// setTypedStats stores only the stat columns of the item's own type; every
// other stat stays NULL, so a weapon never carries a 0 defense or healing. A
// ring has no base stats (FS-4R9M9 R5). Only armor has a slot, as
// item_instances_armor_slot_check demands.
func setTypedStats(item *ItemInstance, protoItem *pb.Item) {
	switch protoItem.ItemType {
	case "weapon":
		attackPower, criticalRate, weaponType := int(protoItem.AttackPower), protoItem.CriticalRate, protoItem.WeaponType
		item.AttackPower, item.CriticalRate, item.WeaponType = &attackPower, &criticalRate, &weaponType
	case "armor":
		defenseRating, magicResistance := int(protoItem.DefenseRating), int(protoItem.MagicResistance)
		item.DefenseRating, item.MagicResistance = &defenseRating, &magicResistance
		if protoItem.ArmorSlot != "" {
			armorSlot := protoItem.ArmorSlot
			item.ArmorSlot = &armorSlot
		}
	case "consumable":
		healingAmount, manaAmount, buffDuration := int(protoItem.HealingAmount), int(protoItem.ManaAmount), int(protoItem.BuffDuration)
		item.HealingAmount, item.ManaAmount, item.BuffDuration = &healingAmount, &manaAmount, &buffDuration
	}
}

// wellFormedAffixes keeps an extracted item's well-formed affixes in order and
// drops any malformed entry with a warning, so a bad producer value never costs
// the delver the item (FS-4R9M9 R50).
func wellFormedAffixes(itemID uuid.UUID, in []*pb.ItemAffix) Affixes {
	out := make(Affixes, 0, len(in))
	for _, raw := range in {
		if raw == nil {
			slog.Warn("dropping nil affix on extracted item", "item_id", itemID)
			continue
		}
		affix := Affix{Stat: raw.Stat, Tier: int(raw.Tier), Value: int(raw.Value)}
		if !affix.wellFormed() {
			slog.Warn("dropping malformed affix on extracted item",
				"item_id", itemID, "stat", affix.Stat, "tier", affix.Tier, "value", affix.Value,
			)
			continue
		}
		out = append(out, affix)
	}
	return out
}

/**
* Converts the non equipped slice of items extracted from items.extracted event into ItemInstance entities for
* updating the item instance table.
**/
func (s *service) MapProtoItemToItemInstances(memberID uuid.UUID, itemsProto []*pb.Item) ([]*ItemInstance, error) {
	// no items from user
	if len(itemsProto) == 0 {
		slog.Error("No itemProtos to map to ItemInstances.")
		return []*ItemInstance{}, nil
	}

	// items exist, update

	itemInstances := make([]*ItemInstance, 0)

	for _, protoItem := range itemsProto {
		item, err := s.ConvertSingleProtoItemtoItemInstance(memberID, protoItem)
		if err != nil {
			slog.Warn("item couldnt be mapped into ItemInstance",
				"proto_item_instance_id", protoItem.GetInstanceId(),
				"error", err,
			)
			continue
		}

		itemInstances = append(itemInstances, item)
	}

	return itemInstances, nil
}

// sem := make(chan struct{}, 3) // max 3 concurrent
//
// for _, player := range players {
//     sem <- struct{}{} // acquire slot
//     go func(p Player) {
//         defer func() { <-sem }() // release slot
//         tx, _ := db.BeginTx(ctx, nil)
//         // batch update
//         tx.Commit()
//     }(player)
// }

func (s *service) CreateItemType(ctx context.Context, req *CreateItemTypeRequest) (*ItemType, error) {
	itemType := &ItemType{
		TypeCode:    req.TypeCode,
		Name:        req.Name,
		Description: req.Description,
		IsActive:    true,
		SortOrder:   req.SortOrder,
	}

	if err := s.repo.CreateItemType(ctx, itemType); err != nil {
		return nil, err
	}

	return itemType, nil
}

func (s *service) GetItemType(ctx context.Context, id uuid.UUID) (*ItemType, error) {
	return s.repo.GetItemTypeByID(ctx, id)
}

func (s *service) GetItemTypeByCode(ctx context.Context, code string) (*ItemType, error) {
	return s.repo.GetItemTypeByCode(ctx, code)
}

func (s *service) ListItemTypes(ctx context.Context) ([]*ItemType, error) {
	return s.repo.ListItemTypes(ctx)
}

// ==========================================
// ItemRarity Service Methods
// ==========================================

func (s *service) CreateItemRarity(ctx context.Context, req *CreateItemRarityRequest) (*ItemRarity, error) {
	rarity := &ItemRarity{
		RarityCode:         req.RarityCode,
		RarityName:         req.RarityName,
		ColorHex:           req.ColorHex,
		DropRateMultiplier: req.DropRateMultiplier,
		SortOrder:          req.SortOrder,
	}

	if err := s.repo.CreateItemRarity(ctx, rarity); err != nil {
		return nil, err
	}

	return rarity, nil
}

func (s *service) GetItemRarity(ctx context.Context, id uuid.UUID) (*ItemRarity, error) {
	return s.repo.GetItemRarityByID(ctx, id)
}

func (s *service) GetItemRarityByCode(ctx context.Context, code string) (*ItemRarity, error) {
	return s.repo.GetItemRarityByCode(ctx, code)
}

func (s *service) ListItemRarities(ctx context.Context) ([]*ItemRarity, error) {
	return s.repo.ListItemRarities(ctx)
}

// ==========================================
// Weapon Service Methods
// ==========================================

func (s *service) CreateWeapon(ctx context.Context, req *CreateWeaponRequest) (*Weapon, error) {
	weapon := &Weapon{
		RarityID:     req.RarityID,
		AttackPower:  req.AttackPower,
		CriticalRate: req.CriticalRate,
		WeaponType:   req.WeaponType,
		Description:  req.Description,
	}

	if err := s.repo.CreateWeapon(ctx, weapon); err != nil {
		return nil, err
	}

	// Note: No notification sent here.
	// Notifications are sent when CreateItemTemplate is called (either directly or via CreateCompleteWeapon)

	return weapon, nil
}

func (s *service) GetWeapon(ctx context.Context, id uuid.UUID) (*Weapon, error) {
	return s.repo.GetWeaponByID(ctx, id)
}

func (s *service) ListWeapons(ctx context.Context) ([]*Weapon, error) {
	return s.repo.ListWeapons(ctx)
}

// ==========================================
// Armor Service Methods
// ==========================================

func (s *service) CreateArmor(ctx context.Context, req *CreateArmorRequest) (*Armor, error) {
	armor := &Armor{
		RarityID:        req.RarityID,
		DefenseRating:   req.DefenseRating,
		MagicResistance: req.MagicResistance,
		ArmorSlot:       req.ArmorSlot,
		Description:     req.Description,
	}

	if err := s.repo.CreateArmor(ctx, armor); err != nil {
		return nil, err
	}

	return armor, nil
}

func (s *service) GetArmor(ctx context.Context, id uuid.UUID) (*Armor, error) {
	return s.repo.GetArmorByID(ctx, id)
}

func (s *service) ListArmors(ctx context.Context) ([]*Armor, error) {
	return s.repo.ListArmors(ctx)
}

// ==========================================
// Consumable Service Methods
// ==========================================

func (s *service) CreateConsumable(ctx context.Context, req *CreateConsumableRequest) (*Consumable, error) {
	consumable := &Consumable{
		RarityID:      req.RarityID,
		HealingAmount: req.HealingAmount,
		ManaAmount:    req.ManaAmount,
		BuffDuration:  req.BuffDuration,
		MaxStackSize:  req.MaxStackSize,
		Description:   req.Description,
	}

	if err := s.repo.CreateConsumable(ctx, consumable); err != nil {
		return nil, err
	}

	return consumable, nil
}

func (s *service) GetConsumable(ctx context.Context, id uuid.UUID) (*Consumable, error) {
	return s.repo.GetConsumableByID(ctx, id)
}

func (s *service) ListConsumables(ctx context.Context) ([]*Consumable, error) {
	return s.repo.ListConsumables(ctx)
}

// ==========================================
// ItemTemplate Service Methods
// ==========================================

func (s *service) CreateItemTemplate(ctx context.Context, req *CreateItemTemplateRequest) (*ItemTemplate, error) {
	// Validate rarity exists
	if _, err := s.repo.GetItemRarityByID(ctx, req.RarityID); err != nil {
		return nil, fmt.Errorf("invalid rarity_id: %w", err)
	}

	// Set defaults
	requiredLevel := 1
	if req.RequiredLevel != nil {
		requiredLevel = *req.RequiredLevel
	}

	template := &ItemTemplate{
		ItemName:      req.ItemName,
		RarityID:      req.RarityID,
		ItemType:      req.ItemType,
		ItemID:        req.ItemID,
		IconURL:       req.IconURL,
		RequiredLevel: requiredLevel,
	}

	if err := s.repo.CreateItemTemplate(ctx, template); err != nil {
		return nil, err
	}

	// Send message to RabbitMQ
	protoData, err := proto.Marshal(&pb.ItemCreatedEvent{
		UserId:   req.UserId,
		Name:     req.ItemName,
		ItemType: req.ItemType,
	})

	if err != nil {
		slog.Error("Error publishing game match end event", "error", err)
		return nil, err
	}
	slog.Info("CreateItemTemplate PublishWithContext")
	if err := s.publishCh.PublishWithContext(ctx, commonconstants.ItemEventsExchange, commonconstants.ItemCreated, commonbroker.Message{
		ContentType:  "application/protobuf",
		Body:         protoData,
		DeliveryMode: commonbroker.Persistent,
	}); err != nil {
		slog.Info("CreateItemTemplate error")
		return nil, err
	}

	return template, nil
}

func (s *service) GetItemTemplate(ctx context.Context, id uuid.UUID) (*ItemTemplate, error) {
	return s.repo.GetItemTemplateByID(ctx, id)
}

func (s *service) GetItemTemplateByCode(ctx context.Context, code string) (*ItemTemplate, error) {
	return s.repo.GetItemTemplateByCode(ctx, code)
}

func (s *service) ListItemTemplateAggregates(ctx context.Context) ([]*ItemTemplateAggregate, error) {
	return s.repo.ListItemTemplateAggregates(ctx)
}

// ==========================================
// Weapon with Template Service Methods
// ==========================================

func (s *service) GetWeaponWithTemplateByID(ctx context.Context, id uuid.UUID) (*WeaponWithTemplate, error) {
	return s.repo.GetWeaponWithTemplateByID(ctx, id)
}

func (s *service) ListWeaponsWithTemplate(ctx context.Context) ([]*WeaponWithTemplate, error) {
	return s.repo.ListWeaponsWithTemplate(ctx)
}

func (s *service) ListArmorsWithTemplate(ctx context.Context) ([]*ArmorWithTemplate, error) {
	return s.repo.ListArmorsWithTemplate(ctx)
}

func (s *service) ListConsumablesWithTemplate(ctx context.Context) ([]*ConsumableWithTemplate, error) {
	return s.repo.ListConsumablesWithTemplate(ctx)
}

// ==========================================
// Complete Item Creation Methods
// (Creates both specific item + template, sends notification)
// ==========================================

func (s *service) CreateCompleteWeapon(ctx context.Context, req *CreateCompleteWeaponRequest) (*WeaponWithTemplate, error) {
	if _, err := s.repo.GetItemRarityByID(ctx, req.RarityID); err != nil {
		return nil, fmt.Errorf("invalid rarity_id: %w", err)
	}

	var weapon Weapon
	var template ItemTemplate

	requiredLevel := resolveTemplateDefaults(req.RequiredLevel)

	err := commonutils.ExecTx(ctx, s.db, nil, func(tx *sqlx.Tx) error {
		w := &Weapon{
			RarityID:     req.RarityID,
			AttackPower:  req.AttackPower,
			CriticalRate: req.CriticalRate,
			WeaponType:   req.WeaponType,
			Description:  req.Description,
		}
		if err := s.repo.CreateWeaponTx(ctx, tx, w); err != nil {
			return err
		}
		weapon = *w

		t := &ItemTemplate{
			ItemName:      req.ItemName,
			RarityID:      req.RarityID,
			ItemType:      "weapon",
			ItemID:        weapon.ID,
			IconURL:       req.IconURL,
			RequiredLevel: requiredLevel,
		}
		if err := s.repo.CreateItemTemplateTx(ctx, tx, t); err != nil {
			return err
		}
		template = *t

		return nil
	})

	if err != nil {
		slog.Error("Failed to create complete weapon", "error", err)
		return nil, err
	}

	s.publishItemCreatedEvent(ctx, req.UserId, req.ItemName, "weapon")

	return &WeaponWithTemplate{
		ID:             weapon.ID,
		RarityID:       weapon.RarityID,
		AttackPower:    weapon.AttackPower,
		CriticalRate:   weapon.CriticalRate,
		WeaponType:     weapon.WeaponType,
		Description:    weapon.Description,
		CreatedAt:      weapon.CreatedAt,
		UpdatedAt:      weapon.UpdatedAt,
		ItemTemplateID: template.ID,
		ItemName:       template.ItemName,
		IconURL:        template.IconURL,
		RequiredLevel:  template.RequiredLevel,
	}, nil
}

func (s *service) CreateCompleteArmor(ctx context.Context, req *CreateCompleteArmorRequest) (*ArmorWithTemplate, error) {
	if _, err := s.repo.GetItemRarityByID(ctx, req.RarityID); err != nil {
		return nil, fmt.Errorf("invalid rarity_id: %w", err)
	}

	var armor Armor
	var template ItemTemplate

	requiredLevel := resolveTemplateDefaults(req.RequiredLevel)

	err := commonutils.ExecTx(ctx, s.db, nil, func(tx *sqlx.Tx) error {
		a := &Armor{
			RarityID:        req.RarityID,
			DefenseRating:   req.DefenseRating,
			MagicResistance: req.MagicResistance,
			ArmorSlot:       req.ArmorSlot,
			Description:     req.Description,
		}
		if err := s.repo.CreateArmorTx(ctx, tx, a); err != nil {
			return err
		}
		armor = *a

		t := &ItemTemplate{
			ItemName:      req.ItemName,
			RarityID:      req.RarityID,
			ItemType:      "armor",
			ItemID:        armor.ID,
			IconURL:       req.IconURL,
			RequiredLevel: requiredLevel,
		}
		if err := s.repo.CreateItemTemplateTx(ctx, tx, t); err != nil {
			return err
		}
		template = *t

		return nil
	})

	if err != nil {
		slog.Error("Failed to create complete armor", "error", err)
		return nil, err
	}

	s.publishItemCreatedEvent(ctx, req.UserId, req.ItemName, "armor")

	return &ArmorWithTemplate{
		ID:              armor.ID,
		RarityID:        armor.RarityID,
		DefenseRating:   armor.DefenseRating,
		MagicResistance: armor.MagicResistance,
		ArmorSlot:       armor.ArmorSlot,
		Description:     armor.Description,
		CreatedAt:       armor.CreatedAt,
		UpdatedAt:       armor.UpdatedAt,
		ItemTemplateID:  template.ID,
		ItemName:        template.ItemName,
		IconURL:         template.IconURL,
		RequiredLevel:   template.RequiredLevel,
	}, nil
}

func (s *service) CreateCompleteConsumable(ctx context.Context, req *CreateCompleteConsumableRequest) (*ConsumableWithTemplate, error) {
	if _, err := s.repo.GetItemRarityByID(ctx, req.RarityID); err != nil {
		return nil, fmt.Errorf("invalid rarity_id: %w", err)
	}

	var consumable Consumable
	var template ItemTemplate

	requiredLevel := resolveTemplateDefaults(req.RequiredLevel)

	err := commonutils.ExecTx(ctx, s.db, nil, func(tx *sqlx.Tx) error {
		c := &Consumable{
			RarityID:      req.RarityID,
			HealingAmount: req.HealingAmount,
			ManaAmount:    req.ManaAmount,
			BuffDuration:  req.BuffDuration,
			MaxStackSize:  req.MaxStackSize,
			Description:   req.Description,
		}
		if err := s.repo.CreateConsumableTx(ctx, tx, c); err != nil {
			return err
		}
		consumable = *c

		t := &ItemTemplate{
			ItemName:      req.ItemName,
			RarityID:      req.RarityID,
			ItemType:      "consumable",
			ItemID:        consumable.ID,
			IconURL:       req.IconURL,
			RequiredLevel: requiredLevel,
		}
		if err := s.repo.CreateItemTemplateTx(ctx, tx, t); err != nil {
			return err
		}
		template = *t

		return nil
	})

	if err != nil {
		slog.Error("Failed to create complete consumable", "error", err)
		return nil, err
	}

	s.publishItemCreatedEvent(ctx, req.UserId, req.ItemName, "consumable")

	return &ConsumableWithTemplate{
		ID:             consumable.ID,
		RarityID:       consumable.RarityID,
		HealingAmount:  consumable.HealingAmount,
		ManaAmount:     consumable.ManaAmount,
		BuffDuration:   consumable.BuffDuration,
		MaxStackSize:   consumable.MaxStackSize,
		Description:    consumable.Description,
		CreatedAt:      consumable.CreatedAt,
		UpdatedAt:      consumable.UpdatedAt,
		ItemTemplateID: template.ID,
		ItemName:       template.ItemName,
		IconURL:        template.IconURL,
		RequiredLevel:  template.RequiredLevel,
	}, nil
}

// resolveTemplateDefaults applies defaults for optional template fields
func resolveTemplateDefaults(reqLevel *int) int {
	requiredLevel := 1
	if reqLevel != nil {
		requiredLevel = *reqLevel
	}
	return requiredLevel
}

// publishItemCreatedEvent sends an item creation event to RabbitMQ (fire-and-forget, outside tx)
func (s *service) publishItemCreatedEvent(ctx context.Context, userId, itemName, itemType string) {
	protoData, err := proto.Marshal(&pb.ItemCreatedEvent{
		UserId:   userId,
		Name:     itemName,
		ItemType: itemType,
	})
	if err != nil {
		slog.Error("Failed to marshal item created event", "error", err)
		return
	}

	if err := s.publishCh.PublishWithContext(ctx, commonconstants.ItemEventsExchange, commonconstants.ItemCreated, commonbroker.Message{
		ContentType:  "application/protobuf",
		Body:         protoData,
		DeliveryMode: commonbroker.Persistent,
	}); err != nil {
		slog.Error("Failed to publish item created event", "error", err)
	}
}

// ensureOwner refuses a caller acting on another member's stash or loadout with
// ErrForbidden; every such service method checks it before any repository
// access (FS-4R9M9 R53).
func ensureOwner(caller, member uuid.UUID, action string) error {
	if caller != member {
		return fmt.Errorf("%s of member %s by %s: %w", action, member, caller, commonconstants.ErrForbidden)
	}
	return nil
}

// GetLoadout returns the loadout req.CharacterId wears, and only to its member;
// a character that is not theirs reads as empty, so no character-service call is
// needed (FS-50MTX R12, R22).
func (h *service) GetLoadout(ctx context.Context, caller uuid.UUID, req *GetLoadoutRequest) (*Loadout, error) {
	if err := ensureOwner(caller, req.MemberId, "loadout read"); err != nil {
		return nil, err
	}
	return h.repo.GetLoadout(ctx, req)
}

// GetLoadoutWithItems returns the gear req.CharacterId wears, and only to its
// member: a caller asking for anyone else's loadout gets ErrForbidden before any
// read (FS-4R9M9 R53). A character that is not theirs reads as empty (FS-50MTX
// R12).
func (h *service) GetLoadoutWithItems(ctx context.Context, caller uuid.UUID, req *GetLoadoutRequest) (*LoadoutWithItems, error) {
	if err := ensureOwner(caller, req.MemberId, "loadout read"); err != nil {
		return nil, err
	}

	loadout, err := h.repo.GetLoadout(ctx, req)
	if err != nil {
		return nil, err
	}

	result := &LoadoutWithItems{}

	// Each worn slot reads its instance. A read error fails the whole read: a
	// caller seeing that slot as empty would settle it to NULL and wipe the
	// item. An instance that no longer exists (the repository's nil, nil)
	// stays an empty slot, so one deleted item never locks a player out.
	for _, slot := range loadoutSlots(loadout, result) {
		if slot.id == nil {
			continue
		}
		item, err := h.repo.GetItemInstanceByID(ctx, *slot.id)
		if err != nil {
			return nil, fmt.Errorf("read worn instance %s: %w", *slot.id, err)
		}
		*slot.dest = item
	}

	return result, nil
}

// CheckOutRunGear checks req.CharacterID's worn and bag instances out into the
// run req.RunID, and only for that member: a caller checking out anyone else's
// gear gets ErrForbidden before any write (FS-18Z5F R6). Under the member's
// account lock, so it serializes with moves and loadout writes, the character's
// loadout row is read and locked and the repository moves the gear to IN_RUN
// under the run id, reclaiming any of the member's still IN_RUN under another
// (R7, R9, FS-50MTX R25, R26). What it returns is seated: worn instances in
// their slots, the rest as the bag, in the order the repository gives it (R11).
func (s *service) CheckOutRunGear(ctx context.Context, caller uuid.UUID, req *CheckOutRunGearRequest) (*RunGear, error) {
	if err := ensureOwner(caller, req.MemberID, "run gear checkout"); err != nil {
		return nil, err
	}

	var gear *RunGear
	err := s.withTx(ctx, func(tx *sqlx.Tx) error {
		if err := s.repo.LockAccountTx(ctx, tx, req.MemberID); err != nil {
			return err
		}
		loadout, err := s.repo.LoadoutTx(ctx, tx, req.MemberID, req.CharacterID)
		if err != nil {
			return err
		}
		checkedOut, err := s.repo.CheckOutRunGearTx(ctx, tx, req.MemberID, req.CharacterID, req.RunID)
		if err != nil {
			return err
		}
		gear = seatRunGear(loadout, checkedOut)
		return nil
	})
	if err != nil {
		return nil, fmt.Errorf("check out run gear of member %s for run %s: %w", req.MemberID, req.RunID, err)
	}
	return gear, nil
}

// seatRunGear puts each checked-out instance the loadout names into its slot
// and keeps the rest, in order, as the bag. A slot whose instance was not
// checked out stays empty.
func seatRunGear(loadout *Loadout, checkedOut []*ItemInstance) *RunGear {
	byID := make(map[uuid.UUID]*ItemInstance, len(checkedOut))
	for _, item := range checkedOut {
		byID[item.ID] = item
	}

	gear := &RunGear{Loadout: &LoadoutWithItems{}, Bag: []*ItemInstance{}}
	worn := make(map[uuid.UUID]bool)
	for _, slot := range loadoutSlots(loadout, gear.Loadout) {
		if slot.id == nil {
			continue
		}
		if item, ok := byID[*slot.id]; ok {
			*slot.dest = item
			worn[item.ID] = true
		}
	}
	for _, item := range checkedOut {
		if !worn[item.ID] {
			gear.Bag = append(gear.Bag, item)
		}
	}
	return gear
}

// loadoutSlot pairs a loadout slot's instance id with where its instance goes.
type loadoutSlot struct {
	id   *uuid.UUID
	dest **ItemInstance
}

// loadoutSlots lists every slot of loadout against its place in result.
func loadoutSlots(loadout *Loadout, result *LoadoutWithItems) []loadoutSlot {
	return []loadoutSlot{
		{loadout.WeaponId, &result.Weapon},
		{loadout.HeadId, &result.Head},
		{loadout.ChestId, &result.Chest},
		{loadout.GlovesId, &result.Gloves},
		{loadout.LegsId, &result.Legs},
		{loadout.Ring1Id, &result.Ring1},
		{loadout.Ring2Id, &result.Ring2},
		{loadout.Consumable1Id, &result.Consumable1},
		{loadout.Consumable2Id, &result.Consumable2},
		{loadout.Consumable3Id, &result.Consumable3},
	}
}

// ListItemInstances returns the stash req.MemberId owns, plus what
// req.CharacterId holds when one is named, and only to that member (FS-50MTX R23).
func (h *service) ListItemInstances(ctx context.Context, caller uuid.UUID, req *ListItemInstancesRequest) ([]*ItemInstance, error) {
	if err := ensureOwner(caller, req.MemberId, "stash read"); err != nil {
		return nil, err
	}
	return h.repo.ListItemInstances(ctx, req)
}

// ensureCharacterOwned refuses a write naming a character that is not one of
// member's live ones, or when character-service cannot say (FS-50MTX R10, R11).
// Callers run it before their transaction: a network call never holds the
// account lock.
func (s *service) ensureCharacterOwned(ctx context.Context, member, character uuid.UUID) error {
	owned, err := s.characters.OwnsCharacter(ctx, member, character)
	if err != nil {
		return fmt.Errorf("check character %s of member %s: %w: %w", character, member, errCharacterCheckUnavailable, err)
	}
	if !owned {
		return fmt.Errorf("character %s of member %s: %w", character, member, errCharacterNotFound)
	}
	return nil
}

// UpdateLoadout changes a slot of req.CharacterId's loadout, and only for its
// member, once character-service has confirmed the character is the caller's.
// Under the caller's account lock (FS-VPD8Y R11), the slot's previous
// instance goes to the character's bag in the same transaction, on an unequip
// (R17) and on a swap (R16), and the equipped instance is claimed for the
// character, held in its bag (FS-50MTX R14). An instance absent, someone else's
// or held by another character answers ErrNotFound, before its status is looked
// at (R15). Equipping one that is not AVAILABLE (in a run, listed or pending
// settlement) is refused with ITEM_NOT_AVAILABLE, its row locked so a concurrent
// checkout or listing serializes behind the write (FS-18Z5F R32); clearing a
// slot is not checked. A write that would grow a bag already at or over its cap
// is refused with BAG_FULL and writes nothing (R18), measured against this
// character: an unequip, or a swap whose equipped item was not an unworn bag
// item. A bag-item swap is net zero and an equip into an empty slot shrinks the
// bag, so both always pass; equipping from the stash is not refused for that
// (R19).
func (h *service) UpdateLoadout(ctx context.Context, caller uuid.UUID, req *UpdateLoadoutRequest) error {
	if err := ensureOwner(caller, req.MemberId, "loadout update"); err != nil {
		return err
	}
	if err := h.ensureCharacterOwned(ctx, caller, req.CharacterId); err != nil {
		return err
	}

	return h.withTx(ctx, func(tx *sqlx.Tx) error {
		if err := h.repo.LockAccountTx(ctx, tx, caller); err != nil {
			return err
		}

		displaced, err := h.repo.LoadoutSlotTx(ctx, tx, caller, req.CharacterId, req.Slot)
		if err != nil {
			return err
		}

		var placement *ItemPlacement
		if req.ItemInstanceId != nil {
			placement, err = h.repo.LockItemPlacementTx(ctx, tx, caller, *req.ItemInstanceId)
			if err != nil {
				return err
			}
			switch {
			case placement == nil, placement.heldByAnother(req.CharacterId):
				return fmt.Errorf("equip item %s on %s: %w", *req.ItemInstanceId, req.CharacterId, commonconstants.ErrNotFound)
			case placement.Status != itemStatusAvailable:
				return errcode.Refuse(errcode.ItemNotAvailable)
			}
		}

		if displaced != nil && req.ItemInstanceId != nil && *displaced == *req.ItemInstanceId {
			displaced = nil // re-equipping what the slot holds moves nothing
		}

		if displaced != nil && equipGrowsBag(placement) {
			count, err := h.repo.CountUnwornInBagTx(ctx, tx, caller, req.CharacterId)
			if err != nil {
				return err
			}
			if count >= BagCapacity {
				return errcode.Refuse(errcode.BagFull)
			}
		}

		if err := h.repo.UpsertLoadoutSlotTx(ctx, tx, req); err != nil {
			return err
		}
		if req.ItemInstanceId != nil {
			if err := h.repo.HoldInBagTx(ctx, tx, caller, req.CharacterId, *req.ItemInstanceId); err != nil {
				return err
			}
		}
		if displaced == nil {
			return nil
		}
		return h.repo.HoldInBagTx(ctx, tx, caller, req.CharacterId, *displaced)
	})
}

// equipGrowsBag reports whether sending a slot's instance to the bag, while
// equipping the instance at placement in its place, leaves the bag one bigger:
// always on an unequip (nil), and on a swap unless the equipped instance comes
// out of the bag itself.
func equipGrowsBag(placement *ItemPlacement) bool {
	fromBag := placement != nil && !placement.Worn && placement.Location == LocationBag
	return !fromBag
}

// locationCaps is each location's cap and the refusal that names it
// (FS-VPD8Y R4, R10.5). The bag's is per character, the stash's per account
// (FS-50MTX R5).
var locationCaps = map[string]struct {
	capacity int
	full     errcode.Code
}{
	LocationBag:   {BagCapacity, errcode.BagFull},
	LocationStash: {StashCapacity, errcode.StashFull},
}

// MoveItemInstance moves one of the caller's instances between bag and stash
// and returns where it is kept afterwards (FS-VPD8Y R10), once character-service
// has confirmed the character is the caller's (FS-50MTX R10). Under the caller's
// account lock (R11), the first failing check answers: not the caller's or held
// by another character → ErrNotFound (FS-50MTX R20); worn → ITEM_WORN; not
// AVAILABLE → ITEM_NOT_AVAILABLE; already there → success with nothing written;
// destination at or over its cap → BAG_FULL / STASH_FULL. The write sets the
// holder with the location (R19) and is conditional on owner and status, so a
// listing that reserves the item first turns the move into ITEM_NOT_AVAILABLE,
// never a moved listed item.
func (s *service) MoveItemInstance(ctx context.Context, caller uuid.UUID, req *MoveItemInstanceRequest) (string, error) {
	limit, ok := locationCaps[req.Location]
	if !ok {
		return "", fmt.Errorf("move item %s to %q: %w", req.ItemInstanceID, req.Location, commonconstants.ErrInvalidInput)
	}
	if err := s.ensureCharacterOwned(ctx, caller, req.CharacterID); err != nil {
		return "", err
	}

	var location string
	err := s.withTx(ctx, func(tx *sqlx.Tx) error {
		if err := s.repo.LockAccountTx(ctx, tx, caller); err != nil {
			return err
		}

		placement, err := s.repo.ItemPlacementTx(ctx, tx, caller, req.ItemInstanceID)
		if err != nil {
			return err
		}
		switch {
		case placement == nil, placement.heldByAnother(req.CharacterID):
			return fmt.Errorf("move item %s for %s: %w", req.ItemInstanceID, caller, commonconstants.ErrNotFound)
		case placement.Worn:
			return errcode.Refuse(errcode.ItemWorn)
		case placement.Status != itemStatusAvailable:
			return errcode.Refuse(errcode.ItemNotAvailable)
		case placement.Location == req.Location:
			location = placement.Location
			return nil
		}

		count, err := s.countAtDestination(ctx, tx, caller, req)
		if err != nil {
			return err
		}
		if count >= limit.capacity {
			return errcode.Refuse(limit.full)
		}

		moved, err := s.repo.MoveItemInstanceTx(ctx, tx, caller, req.CharacterID, req.ItemInstanceID, req.Location)
		if err != nil {
			return err
		}
		if !moved {
			return errcode.Refuse(errcode.ItemNotAvailable)
		}
		location = req.Location
		return nil
	})
	if err != nil {
		return "", err
	}
	return location, nil
}

// DestroyItemInstance deletes one of the caller's bag items for good (FS-DQ0VV
// R26), once character-service has confirmed the character is the caller's.
// Under the caller's account lock, the lock every loadout, move and listing
// write takes, the first failing check answers: not the caller's, not in the
// bag or held by another character → ErrNotFound; worn → ITEM_WORN; not
// AVAILABLE → ITEM_NOT_AVAILABLE. The delete is a hard one and conditional on
// the same facts, so one that matches nothing (a second destroy) is
// ErrNotFound. Nothing is published; one log line names what went (R27).
func (s *service) DestroyItemInstance(ctx context.Context, caller uuid.UUID, req *DestroyItemInstanceRequest) error {
	if err := s.ensureCharacterOwned(ctx, caller, req.CharacterID); err != nil {
		return err
	}

	var destroyed DestroyedItem
	err := s.withTx(ctx, func(tx *sqlx.Tx) error {
		if err := s.repo.LockAccountTx(ctx, tx, caller); err != nil {
			return err
		}

		placement, err := s.repo.ItemPlacementTx(ctx, tx, caller, req.ItemInstanceID)
		if err != nil {
			return err
		}
		switch {
		case placement == nil, placement.Location != LocationBag, placement.heldByAnother(req.CharacterID):
			return fmt.Errorf("destroy item %s for %s: %w", req.ItemInstanceID, caller, commonconstants.ErrNotFound)
		case placement.Worn:
			return errcode.Refuse(errcode.ItemWorn)
		case placement.Status != itemStatusAvailable:
			return errcode.Refuse(errcode.ItemNotAvailable)
		}

		destroyed, err = s.repo.DeleteBagItemTx(ctx, tx, caller, req.CharacterID, req.ItemInstanceID)
		return err
	})
	if err != nil {
		return err
	}

	slog.Info("item destroyed",
		"member", caller,
		"character", req.CharacterID,
		"item_instance_id", req.ItemInstanceID,
		"template_id", destroyed.TemplateID,
		"rarity", destroyed.Rarity,
	)
	return nil
}

// countAtDestination counts what a move's destination cap measures: the
// character's bag, or the account's stash (FS-50MTX R5).
func (s *service) countAtDestination(ctx context.Context, tx *sqlx.Tx, caller uuid.UUID, req *MoveItemInstanceRequest) (int, error) {
	if req.Location == LocationBag {
		return s.repo.CountUnwornInBagTx(ctx, tx, caller, req.CharacterID)
	}
	return s.repo.CountUnwornAtTx(ctx, tx, caller, req.Location)
}

// ReserveItem moves one of the seller's instances AVAILABLE → LISTED for a new
// listing and puts ItemReserved in the outbox, in one transaction. Under the
// seller's account lock, the lock an equip takes, so the two are ordered
// (FS-HBXZN R3), the first failing check answers: not the seller's →
// ErrNotFound; not AVAILABLE → ITEM_NOT_AVAILABLE; worn → ITEM_WORN (R4); not
// in the stash → ITEM_NOT_IN_STASH, since only stash items can be listed
// (FS-3R77D R2, R4; ADR-0065); the seller already at the listed-item cap →
// LISTING_LIMIT_REACHED (FS-XEDFF R5, R8). The count runs under the same
// lock, so two reserves cannot both pass at one under the cap, and a
// reservation not yet a listing counts (R6). The reserve stays conditional on
// AVAILABLE only: every write that moves an AVAILABLE instance takes the same
// account lock, so the location read cannot go stale (FS-3R77D R5). A reserve
// that matches no row is ITEM_NOT_AVAILABLE too. A refusal writes nothing.
//
// buyoutPrice is marketplace's term, not items': it is forwarded onto the event
// unread, nil when the seller set none (FS-9XKS6).
func (s *service) ReserveItem(ctx context.Context, sellerID, itemID uuid.UUID, startPrice int64, buyoutPrice *int64, endsAt time.Time) (*ItemInstance, error) {
	updateAt := time.Now()
	// the listing is born with this ID: it rides ItemReserved to marketplace and
	// fences every later write for this listing (FS-NXP1W Req 24a)
	listingID := uuid.New()
	var itemInstance *ItemInstance
	err := s.withTx(ctx, func(tx *sqlx.Tx) error {
		if err := s.repo.LockAccountTx(ctx, tx, sellerID); err != nil {
			return err
		}

		placement, err := s.repo.ItemPlacementTx(ctx, tx, sellerID, itemID)
		if err != nil {
			return err
		}
		switch {
		case placement == nil:
			return fmt.Errorf("reserve item %s for %s: %w", itemID, sellerID, commonconstants.ErrNotFound)
		case placement.Status != itemStatusAvailable:
			return errcode.Refuse(errcode.ItemNotAvailable)
		case placement.Worn:
			return errcode.Refuse(errcode.ItemWorn)
		case placement.Location != LocationStash:
			return errcode.Refuse(errcode.ItemNotInStash)
		}

		listed, err := s.repo.CountListedTx(ctx, tx, sellerID)
		if err != nil {
			return fmt.Errorf("reserve item %s: %w", itemID, err)
		}
		if listed >= MaxListedItems {
			return errcode.Refuse(errcode.ListingLimitReached)
		}

		result, err := s.repo.ReserveItemTx(ctx, tx, sellerID, itemID, listingID, updateAt)
		if errors.Is(err, ErrItemNotReservable) {
			return errcode.Refuse(errcode.ItemNotAvailable)
		}
		if err != nil {
			return fmt.Errorf("reserve item %s: %w", itemID, err)
		}
		itemInstance = result

		return s.PublishItemReservedComplete(ctx, tx, itemInstance, sellerID, startPrice, buyoutPrice, endsAt)
	})
	if err != nil {
		return nil, err
	}
	return itemInstance, nil
}

func (s *service) PublishItemReservedComplete(ctx context.Context, tx *sqlx.Tx, data *ItemInstance, sellerID uuid.UUID, startPrice int64, buyoutPrice *int64, endsAt time.Time) error {
	slog.Debug("service publishItemReservedComplete")

	// proto marshal
	protoData, err := s.formattedItemInstanceData(data, sellerID, startPrice, buyoutPrice, endsAt)

	if err != nil {
		slog.Error("Error formatting item reserved event", "error", err)
		return err
	}

	err = s.outboxPublisher.CreateOutboxTx(ctx, tx, commonoutbox.OutboxParams{
		RoutingKey: commonconstants.ItemReserved,
		Exchange:   commonconstants.ItemEventsExchange,
		Payload:    protoData.ItemReservedEvent,
	})

	if err != nil {
		slog.Error("List item Outbox error", "error", err)
		return err
	}

	slog.Debug("Successfully created outbox item list event",
		"event_name", commonconstants.ItemReserved,
	)
	return nil
}

/**
* Formats item instance data.
**/
func (s *service) formattedItemInstanceData(itemInstance *ItemInstance, sellerID uuid.UUID, startPrice int64, buyoutPrice *int64, endsAt time.Time) (*types.FormattedItemInstanceData, error) {

	var rarityIDStr *string
	if itemInstance.RarityID != nil {
		s := itemInstance.RarityID.String()
		rarityIDStr = &s
	}

	// format data for marshalling as protobuf
	itemInstanceData := &pb.ItemInstance{
		Id:            itemInstance.ID.String(),
		TemplateId:    itemInstance.TemplateID.String(),
		OwnerMemberId: itemInstance.OwnerMemberID.String(),
		Source:        itemInstance.Source,
		ItemType:      itemInstance.ItemType,
		Name:          itemInstance.Name,
		RarityId:      rarityIDStr,

		// Weapon stats
		AttackPower:  int32Ptr(itemInstance.AttackPower),
		CriticalRate: itemInstance.CriticalRate,
		WeaponType:   itemInstance.WeaponType,

		// Armor stats
		DefenseRating:   int32Ptr(itemInstance.DefenseRating),
		MagicResistance: int32Ptr(itemInstance.MagicResistance),
		ArmorSlot:       itemInstance.ArmorSlot,

		// Consumable stats
		HealingAmount: int32Ptr(itemInstance.HealingAmount),
		ManaAmount:    int32Ptr(itemInstance.ManaAmount),
		BuffDuration:  int32Ptr(itemInstance.BuffDuration),

		Durability:  int32Ptr(itemInstance.Durability),
		Description: itemInstance.Description,
		Status:      itemInstance.Status,
	}
	// generate eventId for idemptotency deduplication
	eventId := uuid.NewString()

	var listingIDStr string
	if itemInstance.ListingID != nil {
		listingIDStr = itemInstance.ListingID.String()
	}

	itemReservedEvent := pb.ItemReservedEvent{
		Id:           itemInstance.ID.String(),
		EventId:      eventId,
		SellerId:     sellerID.String(),
		StartPrice:   startPrice,
		BuyoutPrice:  buyoutPrice,
		EndsAt:       timestamppb.New(endsAt),
		ItemInstance: itemInstanceData,
		ListingId:    listingIDStr,
	}

	slog.Debug("itemReservedEvent in formattedItemInstanceData before marshalling into protobuf item_reserved_event",
		"event_id", itemReservedEvent.EventId,
		"item_id", itemReservedEvent.Id,
		"listing_id", itemReservedEvent.ListingId,
		"item_name", itemReservedEvent.ItemInstance.Name,
		"status", itemReservedEvent.ItemInstance.Status,
	)

	ItemReservedProtoData, itemReservedErr := proto.Marshal(&itemReservedEvent)

	if itemReservedErr != nil {
		slog.Error("could not marshal item listed event to itemListedEvent proto",
			"id", itemInstance.ID,
			"error", itemReservedErr,
		)
	}
	data := &types.FormattedItemInstanceData{
		ItemReservedEvent: ItemReservedProtoData,
	}

	return data, nil
}

// maxStaleReservedPage caps one page of ListStaleReserved (FS-9BJCP Req 1).
const maxStaleReservedPage = 100

// ListStaleReserved reads one page of reservations older than olderThan still
// waiting for their listing, after the position after (nil: from the oldest). A
// missing, non-positive or larger limit is the cap. Next is set only while more
// follow: one row past the page is read to know (FS-9BJCP Req 2).
func (s *service) ListStaleReserved(ctx context.Context, olderThan time.Duration, after *cursor.ReservedAt, limit int) (*StaleReservationPage, error) {
	if limit <= 0 || limit > maxStaleReservedPage {
		limit = maxStaleReservedPage
	}

	rows, err := s.repo.ListStaleReserved(ctx, olderThan, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("list stale reserved: %w", err)
	}

	page := &StaleReservationPage{Reservations: rows}
	if len(rows) > limit {
		page.Reservations = rows[:limit]
		last := page.Reservations[limit-1]
		page.Next = &cursor.ReservedAt{ID: last.ItemID, ReservedAt: last.ReservedAt}
	}
	return page, nil
}

func (s *service) CancelReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	ok, err := s.repo.CancelReservation(ctx, itemID, listingID)
	if err != nil {
		return false, fmt.Errorf("cancel reservation: %w", err)
	}
	return ok, nil
}

func (s *service) ConfirmReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	ok, err := s.repo.ConfirmReservation(ctx, itemID, listingID)
	if err != nil {
		return false, fmt.Errorf("confirm reservation: %w", err)
	}
	return ok, nil
}

func (s *service) ReleaseConfirmedReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	ok, err := s.repo.ReleaseConfirmedReservation(ctx, itemID, listingID)
	if err != nil {
		return false, fmt.Errorf("release confirmed reservation: %w", err)
	}
	return ok, nil
}

// maxConfirmedReservationsPage caps one page of ListConfirmedReservations
// (FS-04ZB6 Req 5).
const maxConfirmedReservationsPage = 100

// ListConfirmedReservations reads one page of confirmed reservations older than
// olderThan, after the position after (nil: from the oldest). A missing,
// non-positive or larger limit is the cap. Next is set only while more follow:
// one row past the page is read to know.
func (s *service) ListConfirmedReservations(ctx context.Context, olderThan time.Duration, after *cursor.UpdatedAt, limit int) (*ConfirmedReservationPage, error) {
	if limit <= 0 || limit > maxConfirmedReservationsPage {
		limit = maxConfirmedReservationsPage
	}

	rows, err := s.repo.ListConfirmedReservations(ctx, olderThan, after, limit+1)
	if err != nil {
		return nil, fmt.Errorf("list confirmed reservations: %w", err)
	}

	page := &ConfirmedReservationPage{Reservations: rows}
	if len(rows) > limit {
		page.Reservations = rows[:limit]
		last := page.Reservations[limit-1]
		page.Next = &cursor.UpdatedAt{ID: last.ItemID, UpdatedAt: last.UpdatedAt}
	}
	return page, nil
}

// GetItemSummaries answers the public facts of the given instances; an unknown
// id is omitted rather than an error, since a listing page asks for whatever
// its listings name.
func (s *service) GetItemSummaries(ctx context.Context, ids []uuid.UUID) ([]*ItemSummary, error) {
	summaries, err := s.repo.GetItemSummaries(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("get item summaries: %w", err)
	}
	return summaries, nil
}

// FreezeItem is settlement step 0b. Frozen, or already frozen for this seller and
// listing, is success; anything else is ErrItemNotFreezable, which the settlement
// treats as final rather than retrying.
//
// uuid.Nil for listingID is a 0b recorded before the input carried one; the
// repository falls back to the unscoped guard for it.
func (s *service) FreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) error {
	if listingID == uuid.Nil {
		slog.WarnContext(ctx, "freeze item without a listing, falling back to the unscoped guard",
			"item_id", itemID, "seller_id", sellerID)
	}

	frozen, err := s.repo.FreezeItem(ctx, itemID, sellerID, listingID)
	if err != nil {
		return fmt.Errorf("freeze item %v: %w", itemID, err)
	}

	if !frozen {
		return fmt.Errorf("freeze item %v for seller %v listing %v: %w", itemID, sellerID, listingID, ErrItemNotFreezable)
	}

	return nil
}

// UnfreezeItem is the pre-pivot rollback (FS-NXP1W Req 12): the item goes back
// to its seller. Every row the write does not match is success in the repository,
// so the only error here is the database failing, which Temporal retries.
func (s *service) UnfreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) error {
	if err := s.repo.UnfreezeItem(ctx, itemID, sellerID, listingID); err != nil {
		return fmt.Errorf("unfreeze item %v for listing %v: %w", itemID, listingID, err)
	}

	return nil
}

func (s *service) ReturnItem(ctx context.Context, id, listingID uuid.UUID) error {
	return s.repo.ReturnItem(ctx, id, listingID)
}

func (s *service) TransferItem(ctx context.Context, itemID, buyerID, listingID uuid.UUID) error {

	transferred, err := s.repo.TransferItem(ctx, itemID, buyerID, listingID)
	if err != nil {
		return fmt.Errorf("transfer item %v: %w", itemID, err)
	}

	if !transferred {
		return fmt.Errorf("transfer item %v for buyer %v: %w", itemID, buyerID, ErrItemNotTransfer)
	}

	return nil
}
