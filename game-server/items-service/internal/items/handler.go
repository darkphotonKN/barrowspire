package items

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"time"

	authpb "github.com/darkphotonKN/barrowspire-server/common/api/proto/auth"
	pbevents "github.com/darkphotonKN/barrowspire-server/common/api/proto/events"
	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	commonauth "github.com/darkphotonKN/barrowspire-server/common/auth"
	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commontypes "github.com/darkphotonKN/barrowspire-server/common/constants/types"
	"github.com/darkphotonKN/barrowspire-server/common/errcode"
	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/common/utils/cursor"
	"github.com/darkphotonKN/barrowspire-server/items-service/grpc/auth"
	"github.com/google/uuid"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
	"google.golang.org/protobuf/types/known/emptypb"
	"google.golang.org/protobuf/types/known/timestamppb"
)

type Handler struct {
	pb.UnimplementedItemsServiceServer
	service    Service
	authClient auth.AuthClient
}

func NewHandler(service Service, authClient auth.AuthClient) *Handler {
	return &Handler{
		service:    service,
		authClient: authClient,
	}
}

type Service interface {
	// ItemType operations
	CreateItemType(ctx context.Context, req *CreateItemTypeRequest) (*ItemType, error)
	GetItemType(ctx context.Context, id uuid.UUID) (*ItemType, error)
	GetItemTypeByCode(ctx context.Context, code string) (*ItemType, error)
	ListItemTypes(ctx context.Context) ([]*ItemType, error)

	// ItemRarity operations
	CreateItemRarity(ctx context.Context, req *CreateItemRarityRequest) (*ItemRarity, error)
	GetItemRarity(ctx context.Context, id uuid.UUID) (*ItemRarity, error)
	GetItemRarityByCode(ctx context.Context, code string) (*ItemRarity, error)
	ListItemRarities(ctx context.Context) ([]*ItemRarity, error)

	// Weapon operations
	CreateWeapon(ctx context.Context, req *CreateWeaponRequest) (*Weapon, error)
	GetWeapon(ctx context.Context, id uuid.UUID) (*Weapon, error)
	ListWeapons(ctx context.Context) ([]*Weapon, error)

	// Armor operations
	CreateArmor(ctx context.Context, req *CreateArmorRequest) (*Armor, error)
	GetArmor(ctx context.Context, id uuid.UUID) (*Armor, error)
	ListArmors(ctx context.Context) ([]*Armor, error)

	// Consumable operations
	CreateConsumable(ctx context.Context, req *CreateConsumableRequest) (*Consumable, error)
	GetConsumable(ctx context.Context, id uuid.UUID) (*Consumable, error)
	ListConsumables(ctx context.Context) ([]*Consumable, error)

	// ItemTemplate operations
	CreateItemTemplate(ctx context.Context, req *CreateItemTemplateRequest) (*ItemTemplate, error)
	GetItemTemplate(ctx context.Context, id uuid.UUID) (*ItemTemplate, error)
	GetItemTemplateByCode(ctx context.Context, code string) (*ItemTemplate, error)
	ListItemTemplateAggregates(ctx context.Context) ([]*ItemTemplateAggregate, error)

	// Weapon operations with item template (JOIN queries)
	GetWeaponWithTemplateByID(ctx context.Context, id uuid.UUID) (*WeaponWithTemplate, error)
	ListWeaponsWithTemplate(ctx context.Context) ([]*WeaponWithTemplate, error)

	// Armor operations with item template (JOIN queries)
	ListArmorsWithTemplate(ctx context.Context) ([]*ArmorWithTemplate, error)

	// Consumable operations with item template (JOIN queries)
	ListConsumablesWithTemplate(ctx context.Context) ([]*ConsumableWithTemplate, error)

	// Complete item operations (creates both specific item + template in one transaction)
	CreateCompleteWeapon(ctx context.Context, req *CreateCompleteWeaponRequest) (*WeaponWithTemplate, error)
	CreateCompleteArmor(ctx context.Context, req *CreateCompleteArmorRequest) (*ArmorWithTemplate, error)
	CreateCompleteConsumable(ctx context.Context, req *CreateCompleteConsumableRequest) (*ConsumableWithTemplate, error)

	GetLoadout(ctx context.Context, caller uuid.UUID, req *GetLoadoutRequest) (*Loadout, error)
	GetLoadoutWithItems(ctx context.Context, caller uuid.UUID, req *GetLoadoutRequest) (*LoadoutWithItems, error)
	CheckOutRunGear(ctx context.Context, caller uuid.UUID, req *CheckOutRunGearRequest) (*RunGear, error)
	ApplySettlement(ctx context.Context, eventID uuid.UUID, req *pbevents.ItemsExtractedEvent) error
	ListItemInstances(ctx context.Context, caller uuid.UUID, req *ListItemInstancesRequest) ([]*ItemInstance, error)
	UpdateLoadout(ctx context.Context, caller uuid.UUID, req *UpdateLoadoutRequest) error
	MoveItemInstance(ctx context.Context, caller uuid.UUID, req *MoveItemInstanceRequest) (string, error)
	DestroyItemInstance(ctx context.Context, caller uuid.UUID, req *DestroyItemInstanceRequest) error

	// marketplace
	ReserveItem(ctx context.Context, seller, itemID uuid.UUID, startPrice int64, buyoutPrice *int64, endsAt time.Time) (*ItemInstance, error)
	ListStaleReserved(ctx context.Context, olderThan time.Duration, after *cursor.ReservedAt, limit int) (*StaleReservationPage, error)
	CancelReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ConfirmReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ReleaseConfirmedReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error)
	ListConfirmedReservations(ctx context.Context, olderThan time.Duration, after *cursor.UpdatedAt, limit int) (*ConfirmedReservationPage, error)

	// public item facts, for listing pages
	GetItemSummaries(ctx context.Context, ids []uuid.UUID) ([]*ItemSummary, error)

	// item snapshots and grants (FS-1GZGD)
	ResolveItemSnapshots(ctx context.Context, templates []TemplateSnapshotRequest, instanceIDs []uuid.UUID) (*SnapshotResolution, error)
	GrantItems(ctx context.Context, member uuid.UUID, grantID string, lines []GrantLine) (*GrantResult, error)
	// a keyed grant into a character's bag (FS-VHYYH R40)
	GrantItemsToBag(ctx context.Context, member, character uuid.UUID, grantID string, lines []GrantLine) (*GrantResult, error)
}

// checkAdminPermission checks if the user has admin permission
func (h *Handler) checkAdminPermission(ctx context.Context, userID string) error {
	member, err := h.authClient.GetMember(ctx, &authpb.GetMemberRequest{Id: userID})
	if err != nil {
		return status.Errorf(codes.Internal, "failed to get member info: %v", err)
	}

	// Convert string role to enum for comparison
	memberRole := stringToRole(member.Role)
	if memberRole != commontypes.Role_ROLE_ADMIN {
		return status.Error(codes.PermissionDenied, "admin permission required")
	}

	return nil
}

// stringToRole converts database role string to Role enum
func stringToRole(roleStr string) commontypes.Role {
	switch strings.ToLower(roleStr) {
	case "player":
		return commontypes.Role_ROLE_PLAYER
	case "admin":
		return commontypes.Role_ROLE_ADMIN
	default:
		return commontypes.Role_ROLE_UNSPECIFIED
	}
}

// ListItemTemplates retrieves all item templates as aggregates (gRPC endpoint)
func (h *Handler) ListItemTemplates(ctx context.Context, _ *emptypb.Empty) (*pb.ListItemTemplatesResponse, error) {
	items, err := h.service.ListItemTemplateAggregates(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list item templates: %v", err)
	}

	pbItems := make([]*pb.ItemTemplate, len(items))
	for i, item := range items {
		var iconURL, weaponType, armorSlot, description string
		if item.IconURL != nil {
			iconURL = *item.IconURL
		}
		if item.WeaponType != nil {
			weaponType = *item.WeaponType
		}
		if item.ArmorSlot != nil {
			armorSlot = *item.ArmorSlot
		}
		if item.Description != nil {
			description = *item.Description
		}

		var attackPower, defenseRating, magicResistance int32
		var criticalRate float32
		var healingAmount, manaAmount, buffDuration, maxStackSize, healPercent int32
		if item.AttackPower != nil {
			attackPower = int32(*item.AttackPower)
		}
		if item.CriticalRate != nil {
			criticalRate = float32(*item.CriticalRate)
		}
		if item.DefenseRating != nil {
			defenseRating = int32(*item.DefenseRating)
		}
		if item.MagicResistance != nil {
			magicResistance = int32(*item.MagicResistance)
		}
		if item.HealingAmount != nil {
			healingAmount = int32(*item.HealingAmount)
		}
		if item.ManaAmount != nil {
			manaAmount = int32(*item.ManaAmount)
		}
		if item.BuffDuration != nil {
			buffDuration = int32(*item.BuffDuration)
		}
		if item.MaxStackSize != nil {
			maxStackSize = int32(*item.MaxStackSize)
		}
		if item.HealPercent != nil {
			healPercent = int32(*item.HealPercent)
		}

		pbItems[i] = &pb.ItemTemplate{
			Id:            item.ID.String(),
			ItemName:      item.ItemName,
			Rarity:        item.Rarity,
			ItemType:      item.ItemType,
			IconUrl:       iconURL,
			RequiredLevel: int32(item.RequiredLevel),
			CreatedAt:     timestamppb.New(item.CreatedAt),
			UpdatedAt:     timestamppb.New(item.UpdatedAt),

			AttackPower:     attackPower,
			CriticalRate:    criticalRate,
			WeaponType:      weaponType,
			DefenseRating:   defenseRating,
			MagicResistance: magicResistance,
			ArmorSlot:       armorSlot,
			HealingAmount:   healingAmount,
			ManaAmount:      manaAmount,
			BuffDuration:    buffDuration,
			MaxStackSize:    maxStackSize,
			HealPercent:     healPercent,
			Description:     description,
			MinItemLevel:    int32(item.MinItemLevel),
			Unique:          uniqueToProto(item),
		}
	}

	return &pb.ListItemTemplatesResponse{
		Items: pbItems,
	}, nil
}

// uniqueToProto is a unique template's unique row on the wire; nil for a
// template without one (FS-4R9M9 R8).
func uniqueToProto(item *ItemTemplateAggregate) *pb.UniqueItem {
	if item.UniqueEffectCode == nil {
		return nil
	}
	unique := &pb.UniqueItem{
		EffectCode:   *item.UniqueEffectCode,
		FixedAffixes: make([]*pb.AffixRange, 0, len(item.UniqueFixedAffixes)),
	}
	if item.UniqueEffectText != nil {
		unique.EffectText = *item.UniqueEffectText
	}
	for _, r := range item.UniqueFixedAffixes {
		unique.FixedAffixes = append(unique.FixedAffixes, &pb.AffixRange{Stat: r.Stat, Min: int32(r.Min), Max: int32(r.Max)})
	}
	return unique
}

// CreateWeapon creates a new weapon (gRPC endpoint)
func (h *Handler) CreateWeapon(ctx context.Context, req *pb.CreateWeaponRequest) (*pb.Weapon, error) {
	// Parse UUIDs
	rarityID, err := uuid.Parse(req.RarityId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid rarity_id: %v", err)
	}

	// Create weapon request
	critRate := float64(req.CriticalRate)
	createReq := &CreateWeaponRequest{
		RarityID:    rarityID,
		AttackPower: int(req.AttackPower),

		CriticalRate: &critRate,
		WeaponType:   &req.WeaponType,
		Description:  &req.Description,
	}

	// Call service
	weapon, err := h.service.CreateWeapon(ctx, createReq)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create weapon: %v", err)
	}

	// Convert to proto message
	var pbCritRate float32
	if weapon.CriticalRate != nil {
		pbCritRate = float32(*weapon.CriticalRate)
	}
	var pbWeaponType, pbDescription string
	if weapon.WeaponType != nil {
		pbWeaponType = *weapon.WeaponType
	}
	if weapon.Description != nil {
		pbDescription = *weapon.Description
	}

	return &pb.Weapon{
		Id: weapon.ID.String(),

		RarityId:    weapon.RarityID.String(),
		AttackPower: int32(weapon.AttackPower),

		CriticalRate: pbCritRate,
		WeaponType:   pbWeaponType,
		Description:  pbDescription,
		CreatedAt:    timestamppb.New(weapon.CreatedAt),
		UpdatedAt:    timestamppb.New(weapon.UpdatedAt),
	}, nil
}

// GetWeaponWithTemplateByID retrieves a weapon with its template information by ID (gRPC endpoint)
func (h *Handler) GetWeaponWithTemplateByID(ctx context.Context, req *pb.GetWeaponRequest) (*pb.WeaponDetail, error) {
	// Parse weapon ID
	weaponID, err := uuid.Parse(req.Id)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid weapon id: %v", err)
	}

	// Call service
	weapon, err := h.service.GetWeaponWithTemplateByID(ctx, weaponID)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get weapon: %v", err)
	}

	// Convert to proto message
	var critRate float32
	if weapon.CriticalRate != nil {
		critRate = float32(*weapon.CriticalRate)
	}
	var weaponType, description, iconURL string
	if weapon.WeaponType != nil {
		weaponType = *weapon.WeaponType
	}
	if weapon.Description != nil {
		description = *weapon.Description
	}
	if weapon.IconURL != nil {
		iconURL = *weapon.IconURL
	}

	return &pb.WeaponDetail{
		// Weapon fields
		Id:          weapon.ID.String(),
		RarityId:    weapon.RarityID.String(),
		AttackPower: int32(weapon.AttackPower),

		CriticalRate: critRate,
		WeaponType:   weaponType,
		Description:  description,

		// ItemTemplate fields

		ItemTemplateId: weapon.ItemTemplateID.String(),
		ItemName:       weapon.ItemName,
		IconUrl:        iconURL,
		RequiredLevel:  int32(weapon.RequiredLevel),

		CreatedAt: timestamppb.New(weapon.CreatedAt),
		UpdatedAt: timestamppb.New(weapon.UpdatedAt),
	}, nil
}

// ListWeaponsWithTemplate retrieves all weapons with their template information (gRPC endpoint)
func (h *Handler) ListWeaponsWithTemplate(ctx context.Context, _ *emptypb.Empty) (*pb.ListWeaponsResponse, error) {
	// Call service
	weapons, err := h.service.ListWeaponsWithTemplate(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list weapons: %v", err)
	}

	// Convert to proto messages
	pbWeapons := make([]*pb.WeaponDetail, len(weapons))
	for i, weapon := range weapons {
		// Convert pointer types
		var critRate float32
		if weapon.CriticalRate != nil {
			critRate = float32(*weapon.CriticalRate)
		}
		var weaponType, description, iconURL string
		if weapon.WeaponType != nil {
			weaponType = *weapon.WeaponType
		}
		if weapon.Description != nil {
			description = *weapon.Description
		}
		if weapon.IconURL != nil {
			iconURL = *weapon.IconURL
		}

		pbWeapons[i] = &pb.WeaponDetail{
			// Weapon fields
			Id:          weapon.ID.String(),
			RarityId:    weapon.RarityID.String(),
			AttackPower: int32(weapon.AttackPower),

			CriticalRate: critRate,
			WeaponType:   weaponType,
			Description:  description,

			// ItemTemplate fields

			ItemTemplateId: weapon.ItemTemplateID.String(),
			ItemName:       weapon.ItemName,
			IconUrl:        iconURL,
			RequiredLevel:  int32(weapon.RequiredLevel),

			CreatedAt: timestamppb.New(weapon.CreatedAt),
			UpdatedAt: timestamppb.New(weapon.UpdatedAt),
		}
	}

	return &pb.ListWeaponsResponse{
		Weapons: pbWeapons,
	}, nil
}

// ListArmorsWithTemplate retrieves all armors with their template information (gRPC endpoint)
func (h *Handler) ListArmorsWithTemplate(ctx context.Context, _ *emptypb.Empty) (*pb.ListArmorsResponse, error) {
	armors, err := h.service.ListArmorsWithTemplate(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list armors: %v", err)
	}

	pbArmors := make([]*pb.ArmorDetail, len(armors))
	for i, armor := range armors {
		var magicResistance int32
		if armor.MagicResistance != nil {
			magicResistance = int32(*armor.MagicResistance)
		}
		var armorSlot, description, iconURL string
		if armor.ArmorSlot != nil {
			armorSlot = *armor.ArmorSlot
		}
		if armor.Description != nil {
			description = *armor.Description
		}
		if armor.IconURL != nil {
			iconURL = *armor.IconURL
		}

		pbArmors[i] = &pb.ArmorDetail{
			Id:            armor.ID.String(),
			RarityId:      armor.RarityID.String(),
			DefenseRating: int32(armor.DefenseRating),

			MagicResistance: magicResistance,
			ArmorSlot:       armorSlot,
			Description:     description,

			ItemTemplateId: armor.ItemTemplateID.String(),
			ItemName:       armor.ItemName,
			IconUrl:        iconURL,
			RequiredLevel:  int32(armor.RequiredLevel),

			CreatedAt: timestamppb.New(armor.CreatedAt),
			UpdatedAt: timestamppb.New(armor.UpdatedAt),
		}
	}

	return &pb.ListArmorsResponse{
		Armors: pbArmors,
	}, nil
}

// ListConsumablesWithTemplate retrieves all consumables with their template information (gRPC endpoint)
func (h *Handler) ListConsumablesWithTemplate(ctx context.Context, _ *emptypb.Empty) (*pb.ListConsumablesResponse, error) {
	consumables, err := h.service.ListConsumablesWithTemplate(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list consumables: %v", err)
	}

	pbConsumables := make([]*pb.ConsumableDetail, len(consumables))
	for i, consumable := range consumables {
		var healingAmount, manaAmount, buffDuration int32
		if consumable.HealingAmount != nil {
			healingAmount = int32(*consumable.HealingAmount)
		}
		if consumable.ManaAmount != nil {
			manaAmount = int32(*consumable.ManaAmount)
		}
		if consumable.BuffDuration != nil {
			buffDuration = int32(*consumable.BuffDuration)
		}
		var description, iconURL string
		if consumable.Description != nil {
			description = *consumable.Description
		}
		if consumable.IconURL != nil {
			iconURL = *consumable.IconURL
		}

		pbConsumables[i] = &pb.ConsumableDetail{
			Id:            consumable.ID.String(),
			RarityId:      consumable.RarityID.String(),
			HealingAmount: healingAmount,
			ManaAmount:    manaAmount,
			BuffDuration:  buffDuration,
			MaxStackSize:  int32(consumable.MaxStackSize),
			Description:   description,

			ItemTemplateId: consumable.ItemTemplateID.String(),
			ItemName:       consumable.ItemName,
			IconUrl:        iconURL,
			RequiredLevel:  int32(consumable.RequiredLevel),

			CreatedAt: timestamppb.New(consumable.CreatedAt),
			UpdatedAt: timestamppb.New(consumable.UpdatedAt),
		}
	}

	return &pb.ListConsumablesResponse{
		Consumables: pbConsumables,
	}, nil
}

// CreateItemTemplate creates a new item template (gRPC endpoint)
// This will also send an event to RabbitMQ for notification-service
func (h *Handler) CreateItemTemplate(ctx context.Context, req *pb.CreateItemTemplateRequest) (*pb.ItemTemplate, error) {

	err := h.checkAdminPermission(ctx, req.UserId)
	if err != nil {
		slog.Error("role is not Admin", "err", err)
		return nil, err
	}
	// Parse UUIDs
	rarityID, err := uuid.Parse(req.RarityId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid rarity_id: %v", err)
	}

	// Parse item_id if provided
	var itemID uuid.UUID
	if req.ItemId != "" {
		itemID, err = uuid.Parse(req.ItemId)
		if err != nil {
			return nil, status.Errorf(codes.InvalidArgument, "invalid item_id: %v", err)
		}
	}

	// Build service request with optional fields
	createReq := &CreateItemTemplateRequest{
		UserId:   req.UserId,
		ItemName: req.ItemName,
		RarityID: rarityID,
		ItemType: req.ItemType,
		ItemID:   itemID,
	}

	// Handle optional fields
	if req.IconUrl != nil {
		createReq.IconURL = req.IconUrl
	}
	if req.RequiredLevel != nil {
		reqLevel := int(*req.RequiredLevel)
		createReq.RequiredLevel = &reqLevel
	}

	// Call service (will send RabbitMQ event)
	template, err := h.service.CreateItemTemplate(ctx, createReq)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create item template: %v", err)
	}

	// Convert to proto message
	var iconURL string
	if template.IconURL != nil {
		iconURL = *template.IconURL
	}

	return &pb.ItemTemplate{
		Id:            template.ID.String(),
		ItemName:      template.ItemName,
		Rarity:        template.RarityID.String(),
		ItemType:      template.ItemType,
		IconUrl:       iconURL,
		RequiredLevel: int32(template.RequiredLevel),
		CreatedAt:     timestamppb.New(template.CreatedAt),
		UpdatedAt:     timestamppb.New(template.UpdatedAt),
	}, nil
}

// CreateCompleteWeapon creates a complete weapon (weapon + template) in one operation
// This will automatically send an event to RabbitMQ for notification-service
func (h *Handler) CreateCompleteWeapon(ctx context.Context, req *pb.CreateCompleteWeaponRequest) (*pb.WeaponDetail, error) {
	// Check admin permission
	if err := h.checkAdminPermission(ctx, req.UserId); err != nil {
		slog.Error("role is not Admin", "err", err)
		return nil, err
	}

	// Parse UUIDs
	rarityID, err := uuid.Parse(req.RarityId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid rarity_id: %v", err)
	}

	// Build service request
	critRate := float64(req.CriticalRate)
	createReq := &CreateCompleteWeaponRequest{
		UserId:      req.UserId,
		ItemName:    req.ItemName,
		RarityID:    rarityID,
		AttackPower: int(req.AttackPower),

		CriticalRate: &critRate,
		WeaponType:   &req.WeaponType,
		Description:  &req.Description,
	}

	// Handle optional template fields
	if req.IconUrl != nil {
		createReq.IconURL = req.IconUrl
	}
	if req.RequiredLevel != nil {
		reqLevel := int(*req.RequiredLevel)
		createReq.RequiredLevel = &reqLevel
	}

	// Call service (will create weapon, create template, send RabbitMQ event)
	weaponWithTemplate, err := h.service.CreateCompleteWeapon(ctx, createReq)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create complete weapon: %v", err)
	}

	// Convert to proto message
	var critRatePb float32
	if weaponWithTemplate.CriticalRate != nil {
		critRatePb = float32(*weaponWithTemplate.CriticalRate)
	}
	var weaponType, description, iconURL string
	if weaponWithTemplate.WeaponType != nil {
		weaponType = *weaponWithTemplate.WeaponType
	}
	if weaponWithTemplate.Description != nil {
		description = *weaponWithTemplate.Description
	}
	if weaponWithTemplate.IconURL != nil {
		iconURL = *weaponWithTemplate.IconURL
	}

	return &pb.WeaponDetail{
		// Weapon fields
		Id:          weaponWithTemplate.ID.String(),
		RarityId:    weaponWithTemplate.RarityID.String(),
		AttackPower: int32(weaponWithTemplate.AttackPower),

		CriticalRate: critRatePb,
		WeaponType:   weaponType,
		Description:  description,

		// ItemTemplate fields

		ItemTemplateId: weaponWithTemplate.ItemTemplateID.String(),
		ItemName:       weaponWithTemplate.ItemName,
		IconUrl:        iconURL,
		RequiredLevel:  int32(weaponWithTemplate.RequiredLevel),

		CreatedAt: timestamppb.New(weaponWithTemplate.CreatedAt),
		UpdatedAt: timestamppb.New(weaponWithTemplate.UpdatedAt),
	}, nil
}

// CreateCompleteArmor creates a complete armor (armor + template) in one operation
func (h *Handler) CreateCompleteArmor(ctx context.Context, req *pb.CreateCompleteArmorRequest) (*pb.ArmorDetail, error) {
	// Check admin permission
	if err := h.checkAdminPermission(ctx, req.UserId); err != nil {
		slog.Error("role is not Admin", "err", err)
		return nil, err
	}

	// Parse UUIDs
	rarityID, err := uuid.Parse(req.RarityId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid rarity_id: %v", err)
	}

	// Build service request
	magicRes := int(req.MagicResistance)
	createReq := &CreateCompleteArmorRequest{
		UserId:        req.UserId,
		ItemName:      req.ItemName,
		RarityID:      rarityID,
		DefenseRating: int(req.DefenseRating),

		MagicResistance: &magicRes,
		ArmorSlot:       &req.ArmorSlot,
		Description:     &req.Description,
	}

	// Handle optional template fields
	if req.IconUrl != nil {
		createReq.IconURL = req.IconUrl
	}
	if req.RequiredLevel != nil {
		reqLevel := int(*req.RequiredLevel)
		createReq.RequiredLevel = &reqLevel
	}

	// Call service
	armorWithTemplate, err := h.service.CreateCompleteArmor(ctx, createReq)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create complete armor: %v", err)
	}

	// Convert to proto message
	var magicResPb int32
	if armorWithTemplate.MagicResistance != nil {
		magicResPb = int32(*armorWithTemplate.MagicResistance)
	}
	var armorSlot, description, iconURL string
	if armorWithTemplate.ArmorSlot != nil {
		armorSlot = *armorWithTemplate.ArmorSlot
	}
	if armorWithTemplate.Description != nil {
		description = *armorWithTemplate.Description
	}
	if armorWithTemplate.IconURL != nil {
		iconURL = *armorWithTemplate.IconURL
	}

	return &pb.ArmorDetail{
		Id:            armorWithTemplate.ID.String(),
		RarityId:      armorWithTemplate.RarityID.String(),
		DefenseRating: int32(armorWithTemplate.DefenseRating),

		MagicResistance: magicResPb,
		ArmorSlot:       armorSlot,
		Description:     description,

		ItemTemplateId: armorWithTemplate.ItemTemplateID.String(),
		ItemName:       armorWithTemplate.ItemName,
		IconUrl:        iconURL,
		RequiredLevel:  int32(armorWithTemplate.RequiredLevel),

		CreatedAt: timestamppb.New(armorWithTemplate.CreatedAt),
		UpdatedAt: timestamppb.New(armorWithTemplate.UpdatedAt),
	}, nil
}

// CreateCompleteConsumable creates a complete consumable (consumable + template) in one operation
func (h *Handler) CreateCompleteConsumable(ctx context.Context, req *pb.CreateCompleteConsumableRequest) (*pb.ConsumableDetail, error) {
	// Check admin permission
	if err := h.checkAdminPermission(ctx, req.UserId); err != nil {
		slog.Error("role is not Admin", "err", err)
		return nil, err
	}

	// Parse UUIDs
	rarityID, err := uuid.Parse(req.RarityId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid rarity_id: %v", err)
	}

	// Build service request
	healingAmt := int(req.HealingAmount)
	manaAmt := int(req.ManaAmount)
	buffDur := int(req.BuffDuration)
	createReq := &CreateCompleteConsumableRequest{
		UserId:        req.UserId,
		ItemName:      req.ItemName,
		RarityID:      rarityID,
		HealingAmount: &healingAmt,
		ManaAmount:    &manaAmt,
		BuffDuration:  &buffDur,
		MaxStackSize:  int(req.MaxStackSize),
		Description:   &req.Description,
	}

	// Handle optional template fields
	if req.IconUrl != nil {
		createReq.IconURL = req.IconUrl
	}
	if req.RequiredLevel != nil {
		reqLevel := int(*req.RequiredLevel)
		createReq.RequiredLevel = &reqLevel
	}

	// Call service
	consumableWithTemplate, err := h.service.CreateCompleteConsumable(ctx, createReq)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to create complete consumable: %v", err)
	}

	// Convert to proto message
	var healingAmtPb, manaAmtPb, buffDurPb int32
	if consumableWithTemplate.HealingAmount != nil {
		healingAmtPb = int32(*consumableWithTemplate.HealingAmount)
	}
	if consumableWithTemplate.ManaAmount != nil {
		manaAmtPb = int32(*consumableWithTemplate.ManaAmount)
	}
	if consumableWithTemplate.BuffDuration != nil {
		buffDurPb = int32(*consumableWithTemplate.BuffDuration)
	}
	var description, iconURL string
	if consumableWithTemplate.Description != nil {
		description = *consumableWithTemplate.Description
	}
	if consumableWithTemplate.IconURL != nil {
		iconURL = *consumableWithTemplate.IconURL
	}

	return &pb.ConsumableDetail{
		Id:            consumableWithTemplate.ID.String(),
		RarityId:      consumableWithTemplate.RarityID.String(),
		HealingAmount: healingAmtPb,
		ManaAmount:    manaAmtPb,
		BuffDuration:  buffDurPb,
		MaxStackSize:  int32(consumableWithTemplate.MaxStackSize),
		Description:   description,

		ItemTemplateId: consumableWithTemplate.ItemTemplateID.String(),
		ItemName:       consumableWithTemplate.ItemName,
		IconUrl:        iconURL,
		RequiredLevel:  int32(consumableWithTemplate.RequiredLevel),

		CreatedAt: timestamppb.New(consumableWithTemplate.CreatedAt),
		UpdatedAt: timestamppb.New(consumableWithTemplate.UpdatedAt),
	}, nil
}

// ListItemTypes returns all item types (gRPC endpoint)
func (h *Handler) ListItemTypes(ctx context.Context, req *emptypb.Empty) (*pb.ListItemTypesResponse, error) {
	// Call service to get all item types
	itemTypes, err := h.service.ListItemTypes(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list item types: %v", err)
	}

	// Convert to protobuf
	pbItemTypes := make([]*pb.ItemType, 0, len(itemTypes))
	for _, itemType := range itemTypes {
		var description string
		if itemType.Description != nil {
			description = *itemType.Description
		}

		pbItemTypes = append(pbItemTypes, &pb.ItemType{
			Id:          itemType.ID.String(),
			Name:        itemType.Name,
			Description: description,
			CreatedAt:   timestamppb.New(itemType.CreatedAt),
			UpdatedAt:   timestamppb.New(itemType.UpdatedAt),
		})
	}

	return &pb.ListItemTypesResponse{
		ItemTypes: pbItemTypes,
	}, nil
}

// ListItemRarities returns all item rarities (gRPC endpoint)
func (h *Handler) ListItemRarities(ctx context.Context, req *emptypb.Empty) (*pb.ListItemRaritiesResponse, error) {
	// Call service to get all item rarities
	rarities, err := h.service.ListItemRarities(ctx)
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list item rarities: %v", err)
	}

	// Convert to protobuf
	pbRarities := make([]*pb.ItemRarity, 0, len(rarities))
	for _, rarity := range rarities {
		pbRarities = append(pbRarities, &pb.ItemRarity{
			Id:                 rarity.ID.String(),
			Name:               rarity.RarityName,
			Description:        "", // ItemRarity doesn't have a description field in DB
			CreatedAt:          timestamppb.New(rarity.CreatedAt),
			UpdatedAt:          timestamppb.New(rarity.UpdatedAt),
			RarityCode:         rarity.RarityCode,
			DropRateMultiplier: rarity.DropRateMultiplier,
		})
	}

	return &pb.ListItemRaritiesResponse{
		ItemRarities: pbRarities,
	}, nil
}

// refuseForeignMember turns the service's ownership refusal into PermissionDenied
// and logs the attempt once; any other error passes through for the caller to
// map (FS-4R9M9 R53).
func refuseForeignMember(err error, method string, caller uuid.UUID, member string) error {
	if !errors.Is(err, commonconstants.ErrForbidden) {
		return nil
	}
	slog.Warn("refused access to another member's items", "method", method, "caller", caller, "requested_member", member)
	return status.Error(codes.PermissionDenied, "permission denied")
}

// refuseCharacterCheck answers a write that failed its character check, nil
// for any other outcome. A foreign, deleted or unknown character is NotFound,
// never PermissionDenied, so ownership is not disclosed; character-service not
// answering is Unavailable, the 503 the gateway surfaces (FS-50MTX R10, R11).
func refuseCharacterCheck(err error, method string, caller uuid.UUID) error {
	switch {
	case errors.Is(err, errCharacterNotFound):
		return status.Error(codes.NotFound, "character not found")
	case errors.Is(err, errCharacterCheckUnavailable):
		slog.Error("character check failed", "method", method, "caller", caller, "error", err)
		return status.Error(codes.Unavailable, "character service unavailable")
	}
	return nil
}

func (h *Handler) GetLoadout(ctx context.Context, req *pb.GetLoadoutRequest) (*pb.GetLoadoutResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	MemberId, err := uuid.Parse(req.MemberId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid user_id: %v", err)
	}
	characterId, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	payload := &GetLoadoutRequest{
		MemberId:    MemberId,
		CharacterId: characterId,
	}

	loadout, err := h.service.GetLoadout(ctx, caller, payload)
	if denied := refuseForeignMember(err, "GetLoadout", caller, req.MemberId); denied != nil {
		return nil, denied
	}
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get loadout: %v", err)
	}

	return &pb.GetLoadoutResponse{
		Id:            commonhelpers.UuidPtrToString(loadout.Id),
		MemberId:      commonhelpers.UuidPtrToString(loadout.MemberId),
		WeaponId:      commonhelpers.UuidPtrToString(loadout.WeaponId),
		HeadId:        commonhelpers.UuidPtrToString(loadout.HeadId),
		ChestId:       commonhelpers.UuidPtrToString(loadout.ChestId),
		GlovesId:      commonhelpers.UuidPtrToString(loadout.GlovesId),
		LegsId:        commonhelpers.UuidPtrToString(loadout.LegsId),
		Ring1Id:       commonhelpers.UuidPtrToString(loadout.Ring1Id),
		Ring2Id:       commonhelpers.UuidPtrToString(loadout.Ring2Id),
		Consumable1Id: commonhelpers.UuidPtrToString(loadout.Consumable1Id),
		Consumable2Id: commonhelpers.UuidPtrToString(loadout.Consumable2Id),
		Consumable3Id: commonhelpers.UuidPtrToString(loadout.Consumable3Id),
		CreatedAt:     timestamppb.New(loadout.CreatedAt),
		UpdatedAt:     timestamppb.New(loadout.UpdatedAt),
	}, nil
}

func (h *Handler) GetLoadoutWithItems(ctx context.Context, req *pb.GetLoadoutWithItemsRequest) (*pb.GetLoadoutWithItemsResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	memberId, err := uuid.Parse(req.MemberId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid member_id: %v", err)
	}

	characterId, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}

	payload := &GetLoadoutRequest{
		MemberId:    memberId,
		CharacterId: characterId,
	}

	loadout, err := h.service.GetLoadoutWithItems(ctx, caller, payload)
	if denied := refuseForeignMember(err, "GetLoadoutWithItems", caller, req.MemberId); denied != nil {
		return nil, denied
	}
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to get loadout with items: %v", err)
	}

	return loadoutWithItemsToProto(loadout), nil
}

// loadoutWithItemsToProto maps worn instances onto their slots; an empty slot
// is absent.
func loadoutWithItemsToProto(loadout *LoadoutWithItems) *pb.GetLoadoutWithItemsResponse {
	return &pb.GetLoadoutWithItemsResponse{
		Weapon:       itemInstanceToProto(loadout.Weapon),
		Head:         itemInstanceToProto(loadout.Head),
		Chest:        itemInstanceToProto(loadout.Chest),
		Gloves:       itemInstanceToProto(loadout.Gloves),
		Legs:         itemInstanceToProto(loadout.Legs),
		Ring_1:       itemInstanceToProto(loadout.Ring1),
		Ring_2:       itemInstanceToProto(loadout.Ring2),
		Consumable_1: itemInstanceToProto(loadout.Consumable1),
		Consumable_2: itemInstanceToProto(loadout.Consumable2),
		Consumable_3: itemInstanceToProto(loadout.Consumable3),
	}
}

// CheckOutRunGear checks one character's worn and bag items out into a run or
// field world at seating (FS-18Z5F R5-R11, FS-50MTX R25). Outcomes per §API surface: a
// malformed or missing id → InvalidArgument; another member's gear →
// PermissionDenied, nothing written (R6); the store down → Unavailable;
// anything else → Internal.
func (h *Handler) CheckOutRunGear(ctx context.Context, req *pb.CheckOutRunGearRequest) (*pb.CheckOutRunGearResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	memberID, err := uuid.Parse(req.GetMemberId())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid member_id")
	}
	runID, err := uuid.Parse(req.GetRunId())
	if err != nil || runID == uuid.Nil {
		return nil, status.Error(codes.InvalidArgument, "invalid run_id")
	}
	// no ownership check stands behind a checkout (FS-50MTX R27), so the nil
	// uuid is refused here rather than read as an unknown character
	characterID, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}
	if characterID == uuid.Nil {
		return nil, status.Error(codes.InvalidArgument, "invalid character_id")
	}

	gear, err := h.service.CheckOutRunGear(ctx, caller, &CheckOutRunGearRequest{MemberID: memberID, CharacterID: characterID, RunID: runID})
	if denied := refuseForeignMember(err, "CheckOutRunGear", caller, req.GetMemberId()); denied != nil {
		return nil, denied
	}
	switch {
	case errors.Is(err, commonconstants.ErrTransient):
		slog.Error("check out run gear: store unavailable", "member_id", memberID, "run_id", runID, "error", err)
		return nil, status.Error(codes.Unavailable, "items store unavailable")
	case err != nil:
		slog.Error("check out run gear failed", "member_id", memberID, "run_id", runID, "error", err)
		return nil, status.Error(codes.Internal, "failed to check out run gear")
	}

	bag := make([]*pb.ItemInstance, 0, len(gear.Bag))
	for _, item := range gear.Bag {
		bag = append(bag, itemInstanceToProto(item))
	}
	return &pb.CheckOutRunGearResponse{
		Loadout: loadoutWithItemsToProto(gear.Loadout),
		Bag:     bag,
	}, nil
}

// ApplySettlement applies one run settlement at once, through the same path
// the items.extracted consumer applies it: same inbox, same transaction
// (FS-GV8WN R11, ADR-0040 §3). event_id is the settlement's outbox row id, the
// MessageId its async copy carries, so a repeat call or the copy applied first
// is ErrAlreadyProcessed and answers success. game-service calls it, not a
// player: there is no caller to check. Outcomes: a malformed id or payload →
// InvalidArgument; what the consumer would retry (the store down, a reference
// not there yet, an account lock held) → Unavailable; anything else →
// Internal.
func (h *Handler) ApplySettlement(ctx context.Context, req *pb.ApplySettlementRequest) (*pb.ApplySettlementResponse, error) {
	eventID, err := uuid.Parse(req.GetEventId())
	if err != nil || eventID == uuid.Nil {
		return nil, status.Error(codes.InvalidArgument, "invalid event_id")
	}

	err = h.service.ApplySettlement(ctx, eventID, req.GetEvent())
	switch {
	case err == nil:
	case errors.Is(err, commonconstants.ErrAlreadyProcessed):
		slog.Info("apply settlement: already applied", "event_id", eventID)
	// before the malformed cases: a foreign-key violation also matches
	// ErrConstraintViolation, but it is a reference that may not exist yet
	case isMissingReference(err):
		slog.Warn("apply settlement: reference not there yet", "event_id", eventID, "error", err)
		return nil, status.Error(codes.Unavailable, "settlement reference not there yet")
	case errors.Is(err, commonconstants.ErrLockUnavailable):
		slog.Warn("apply settlement: account lock held", "event_id", eventID, "error", err)
		return nil, status.Error(codes.Unavailable, "account busy")
	case errors.Is(err, commonconstants.ErrUUIDCouldNotBeParsed),
		errors.Is(err, commonconstants.ErrConstraintViolation),
		errors.Is(err, commonconstants.ErrInvalidInput):
		slog.Error("apply settlement: malformed settlement", "event_id", eventID, "error", err)
		return nil, status.Error(codes.InvalidArgument, "invalid settlement")
	case errors.Is(err, commonconstants.ErrTransient):
		slog.Error("apply settlement: store unavailable", "event_id", eventID, "error", err)
		return nil, status.Error(codes.Unavailable, "items store unavailable")
	default:
		slog.Error("apply settlement failed", "event_id", eventID, "error", err)
		return nil, status.Error(codes.Internal, "failed to apply settlement")
	}

	return &pb.ApplySettlementResponse{}, nil
}

func (h *Handler) ListItemInstances(ctx context.Context, req *pb.ListItemInstancesRequest) (*pb.ListItemInstancesResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	memberId, err := uuid.Parse(req.MemberId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid member_id: %v", err)
	}

	// optional: absent lists the stash only (FS-50MTX R23)
	var characterId *uuid.UUID
	if raw := req.GetCharacterId(); raw != "" {
		parsed, err := parseCharacterID(raw)
		if err != nil {
			return nil, err
		}
		characterId = &parsed
	}

	payload := &ListItemInstancesRequest{
		MemberId:    memberId,
		CharacterId: characterId,
	}

	items, err := h.service.ListItemInstances(ctx, caller, payload)
	if denied := refuseForeignMember(err, "ListItemInstances", caller, req.MemberId); denied != nil {
		return nil, denied
	}
	if err != nil {
		return nil, status.Errorf(codes.Internal, "failed to list item instances: %v", err)
	}

	pbItems := make([]*pb.ItemInstance, 0, len(items))
	for _, item := range items {
		pbItems = append(pbItems, itemInstanceToProto(item))
	}

	return &pb.ListItemInstancesResponse{
		Items: pbItems,
	}, nil
}

// itemInstanceToProto maps an owned item onto the wire; nil stays nil so an
// empty loadout slot is absent rather than a zero item. The stored location
// (BAG, STASH) goes out in the HTTP vocabulary, lowercase (FS-VPD8Y R14).
func itemInstanceToProto(item *ItemInstance) *pb.ItemInstance {
	if item == nil {
		return nil
	}
	pbItem := &pb.ItemInstance{
		Id:            item.ID.String(),
		TemplateId:    item.TemplateID.String(),
		OwnerMemberId: item.OwnerMemberID.String(),
		Source:        item.Source,
		ItemType:      item.ItemType,
		Name:          item.Name,
		RarityId:      commonhelpers.UuidPtrToString(item.RarityID),
		Status:        item.Status,
		Location:      strings.ToLower(item.Location),
		CharacterId:   commonhelpers.UuidPtrToString(item.CharacterID),
		RequiredLevel: int32(item.RequiredLevel),
		ItemLevel:     int32(item.ItemLevel),
		Affixes:       affixesToProto(item.Affixes),
	}
	if item.AttackPower != nil {
		pbItem.AttackPower = int32(*item.AttackPower)
	}
	if item.CriticalRate != nil {
		pbItem.CriticalRate = float32(*item.CriticalRate)
	}
	if item.WeaponType != nil {
		pbItem.WeaponType = *item.WeaponType
	}
	if item.DefenseRating != nil {
		pbItem.DefenseRating = int32(*item.DefenseRating)
	}
	if item.MagicResistance != nil {
		pbItem.MagicResistance = int32(*item.MagicResistance)
	}
	if item.ArmorSlot != nil {
		pbItem.ArmorSlot = *item.ArmorSlot
	}
	if item.HealingAmount != nil {
		pbItem.HealingAmount = int32(*item.HealingAmount)
	}
	if item.ManaAmount != nil {
		pbItem.ManaAmount = int32(*item.ManaAmount)
	}
	if item.BuffDuration != nil {
		pbItem.BuffDuration = int32(*item.BuffDuration)
	}
	if item.Description != nil {
		pbItem.Description = *item.Description
	}
	if item.UniqueEffectCode != nil {
		pbItem.UniqueEffectCode = *item.UniqueEffectCode
	}
	if item.UniqueEffectText != nil {
		pbItem.UniqueEffectText = *item.UniqueEffectText
	}
	return pbItem
}

// parseCharacterID reads a request's required character_id; a missing or
// malformed one is InvalidArgument (FS-50MTX). The nil uuid is well formed, so
// it parses and is an unknown character like any other: a read finds nothing
// held by it and a write is refused by its ownership check (R10, R12, R22).
func parseCharacterID(raw string) (uuid.UUID, error) {
	character, err := uuid.Parse(raw)
	if err != nil {
		return uuid.Nil, status.Error(codes.InvalidArgument, "invalid character_id")
	}
	return character, nil
}

func (h *Handler) UpdateLoadout(ctx context.Context, req *pb.UpdateLoadoutRequest) (*pb.UpdateLoadoutResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	memberId, err := uuid.Parse(req.MemberId)
	if err != nil {
		return nil, status.Errorf(codes.InvalidArgument, "invalid member_id: %v", err)
	}

	characterId, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}

	var itemInstanceId *uuid.UUID
	if req.ItemInstanceId != "" {
		parsed, err := uuid.Parse(req.ItemInstanceId)
		if err != nil {
			return nil, status.Errorf(codes.InvalidArgument, "invalid item_instance_id: %v", err)
		}
		itemInstanceId = &parsed
	}

	payload := &UpdateLoadoutRequest{
		MemberId:       memberId,
		CharacterId:    characterId,
		Slot:           req.Slot,
		ItemInstanceId: itemInstanceId,
	}

	err = h.service.UpdateLoadout(ctx, caller, payload)
	if denied := refuseForeignMember(err, "UpdateLoadout", caller, req.MemberId); denied != nil {
		return nil, denied
	}
	if refused := refuseCharacterCheck(err, "UpdateLoadout", caller); refused != nil {
		return nil, refused
	}
	// A domain refusal (BAG_FULL, FS-VPD8Y R18) carries its code as the
	// ErrorInfo reason (R13); any code the service refuses with passes through.
	var refusal *errcode.Refusal
	switch {
	case errors.As(err, &refusal):
		return nil, refusal.GRPCStatus().Err()
	case errors.Is(err, commonconstants.ErrNotFound):
		return nil, status.Error(codes.NotFound, "item instance not found")
	case err != nil:
		return nil, status.Errorf(codes.Internal, "failed to update loadout: %v", err)
	}

	return &pb.UpdateLoadoutResponse{
		Success: true,
	}, nil
}

// wireLocations maps the HTTP vocabulary to the stored location (FS-VPD8Y
// R14); anything else is not a location.
var wireLocations = map[string]string{
	"bag":   LocationBag,
	"stash": LocationStash,
}

// MoveItemInstance moves one of the caller's instances between bag and stash
// (FS-VPD8Y R10). The caller is the token's member only (R12). Outcomes per
// R13: not found → NotFound; a domain refusal → FailedPrecondition carrying
// its code as an ErrorInfo reason; a malformed id or unknown location →
// InvalidArgument; anything else → Internal.
func (h *Handler) MoveItemInstance(ctx context.Context, req *pb.MoveItemInstanceRequest) (*pb.MoveItemInstanceResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	itemID, err := uuid.Parse(req.GetItemInstanceId())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid item_instance_id")
	}
	location, ok := wireLocations[req.GetLocation()]
	if !ok {
		return nil, status.Error(codes.InvalidArgument, "location must be bag or stash")
	}

	characterID, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}

	got, err := h.service.MoveItemInstance(ctx, caller, &MoveItemInstanceRequest{ItemInstanceID: itemID, Location: location, CharacterID: characterID})
	if refused := refuseCharacterCheck(err, "MoveItemInstance", caller); refused != nil {
		return nil, refused
	}
	var refusal *errcode.Refusal
	switch {
	case errors.As(err, &refusal):
		return nil, refusal.GRPCStatus().Err()
	case errors.Is(err, commonconstants.ErrNotFound):
		return nil, status.Error(codes.NotFound, "item instance not found")
	case errors.Is(err, commonconstants.ErrInvalidInput):
		return nil, status.Error(codes.InvalidArgument, "invalid move")
	case err != nil:
		slog.Error("move item instance failed", "caller", caller, "item_instance_id", itemID, "error", err)
		return nil, status.Error(codes.Internal, "failed to move item instance")
	}

	return &pb.MoveItemInstanceResponse{Id: itemID.String(), Location: strings.ToLower(got)}, nil
}

// DestroyItemInstance deletes one of the caller's bag items for good
// (FS-DQ0VV R26). The caller is the token's member only. Outcomes as the
// move's: a character not the caller's → NotFound (refuseCharacterCheck); not
// found → NotFound; a domain refusal → FailedPrecondition carrying its code as
// an ErrorInfo reason; a malformed id → InvalidArgument; anything else →
// Internal.
func (h *Handler) DestroyItemInstance(ctx context.Context, req *pb.DestroyItemInstanceRequest) (*pb.DestroyItemInstanceResponse, error) {
	caller, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	itemID, err := uuid.Parse(req.GetItemInstanceId())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid item_instance_id")
	}
	characterID, err := parseCharacterID(req.GetCharacterId())
	if err != nil {
		return nil, err
	}

	err = h.service.DestroyItemInstance(ctx, caller, &DestroyItemInstanceRequest{ItemInstanceID: itemID, CharacterID: characterID})
	if refused := refuseCharacterCheck(err, "DestroyItemInstance", caller); refused != nil {
		return nil, refused
	}
	var refusal *errcode.Refusal
	switch {
	case errors.As(err, &refusal):
		return nil, refusal.GRPCStatus().Err()
	case errors.Is(err, commonconstants.ErrNotFound):
		return nil, status.Error(codes.NotFound, "item instance not found")
	case err != nil:
		slog.Error("destroy item instance failed", "caller", caller, "item_instance_id", itemID, "error", err)
		return nil, status.Error(codes.Internal, "failed to destroy item instance")
	}

	return &pb.DestroyItemInstanceResponse{}, nil
}

func int32Ptr(v *int) *int32 {
	if v == nil {
		return nil
	}
	i := int32(*v)
	return &i
}

func (h *Handler) ReserveItem(ctx context.Context, req *pb.ReserveItemRequest) (*pb.ReserveItemResponse, error) {

	// slog.Info("ReserveItem", "item id", req.ItemId)
	sellerId, ok := commonauth.MemberIDFromCtx(ctx)
	slog.Info("ReserveItem", "sellerid:", sellerId)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	itemID, err := uuid.Parse(req.ItemId)
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid item id")
	}

	item, err := h.service.ReserveItem(ctx, sellerId, itemID, req.StartPrice, req.BuyoutPrice, req.EndsAt.AsTime())
	var refusal *errcode.Refusal
	switch {
	case errors.As(err, &refusal):
		return nil, refusal.GRPCStatus().Err()
	case errors.Is(err, commonconstants.ErrNotFound):
		return nil, status.Error(codes.NotFound, "item instance not found")
	case err != nil:
		slog.Error("reserve item failed", "seller", sellerId, "item_id", itemID, "error", err)
		return nil, status.Error(codes.Internal, "failed to reserve item")
	}

	var rarityIDStr *string
	if item.RarityID != nil {
		s := item.RarityID.String()
		rarityIDStr = &s
	}

	return &pb.ReserveItemResponse{
		Id:          item.ID.String(),
		ItemType:    item.ItemType,
		Name:        item.Name,
		Description: item.Description,
		Status:      item.Status,

		RarityId: rarityIDStr,

		// Weapon stats
		AttackPower:  int32Ptr(item.AttackPower),
		CriticalRate: item.CriticalRate,
		WeaponType:   item.WeaponType,

		// Armor stats
		DefenseRating:   int32Ptr(item.DefenseRating),
		MagicResistance: int32Ptr(item.MagicResistance),
		ArmorSlot:       item.ArmorSlot,

		// Consumable stats
		HealingAmount: int32Ptr(item.HealingAmount),
		ManaAmount:    int32Ptr(item.ManaAmount),
		BuffDuration:  int32Ptr(item.BuffDuration),

		Durability: int32Ptr(item.Durability),
	}, nil
}

// ListStaleReserved answers one page of the reservations older than older_than
// that still wait for their listing (FS-9BJCP Req 1). A missing or non-positive
// age would make every reservation stale, a listing created a second ago
// included, so it is refused, as is a position that cannot be read (Req 4).
//
// The reservation methods take no caller: marketplace's background worker and
// its item.reserved consumer have no member token to forward (see publicMethods
// in common/auth).
func (h *Handler) ListStaleReserved(ctx context.Context, req *pb.ListStaleReservedRequest) (*pb.ListStaleReservedResponse, error) {
	olderThan := req.GetOlderThan()
	if olderThan == nil || olderThan.CheckValid() != nil || olderThan.AsDuration() <= 0 {
		return nil, status.Error(codes.InvalidArgument, "older_than must be a positive duration")
	}

	after, err := cursor.DecodeReservedAt(req.GetAfter())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "after is not a valid position")
	}

	page, err := h.service.ListStaleReserved(ctx, olderThan.AsDuration(), after, int(req.GetLimit()))
	if err != nil {
		slog.ErrorContext(ctx, "list stale reserved failed", "error", err)
		return nil, status.Error(codes.Internal, "list stale reserved failed")
	}

	reservations := make([]*pb.StaleReservation, 0, len(page.Reservations))
	for _, r := range page.Reservations {
		reservations = append(reservations, &pb.StaleReservation{
			ItemId:    r.ItemID.String(),
			ListingId: r.ListingID.String(),
		})
	}
	res := &pb.ListStaleReservedResponse{Reservations: reservations}
	if page.Next != nil {
		res.Next = page.Next.Encode()
	}
	return res, nil
}

// CancelReservation gives back an item whose listing was never created. Zero
// rows (already confirmed, or another listing's reservation) is success: there is
// nothing left for the reconciler to cancel.
func (h *Handler) CancelReservation(ctx context.Context, req *pb.CancelReservationRequest) (*pb.CancelReservationResponse, error) {
	itemID, listingID, err := reservationIDs(req.GetItemId(), req.GetListingId())
	if err != nil {
		return nil, err
	}
	if _, err := h.service.CancelReservation(ctx, itemID, listingID); err != nil {
		slog.ErrorContext(ctx, "cancel reservation failed", "item_id", itemID, "listing_id", listingID, "error", err)
		return nil, status.Error(codes.Internal, "cancel reservation failed")
	}
	return &pb.CancelReservationResponse{}, nil
}

// ConfirmReservation marks a reservation as matched by its listing and answers
// whether it matched: false means the item is no longer reserved for this
// listing (cancelled, relisted or past LISTED), which is an answer, not an error
// (FS-04ZB6 Req 2).
func (h *Handler) ConfirmReservation(ctx context.Context, req *pb.ConfirmReservationRequest) (*pb.ConfirmReservationResponse, error) {
	itemID, listingID, err := reservationIDs(req.GetItemId(), req.GetListingId())
	if err != nil {
		return nil, err
	}
	confirmed, err := h.service.ConfirmReservation(ctx, itemID, listingID)
	if err != nil {
		slog.ErrorContext(ctx, "confirm reservation failed", "item_id", itemID, "listing_id", listingID, "error", err)
		return nil, status.Error(codes.Internal, "confirm reservation failed")
	}
	return &pb.ConfirmReservationResponse{Confirmed: confirmed}, nil
}

// ReleaseConfirmedReservation gives back an item whose reservation was confirmed
// but whose listing will never exist, and answers whether it matched (FS-04ZB6
// Req 4).
func (h *Handler) ReleaseConfirmedReservation(ctx context.Context, req *pb.ReleaseConfirmedReservationRequest) (*pb.ReleaseConfirmedReservationResponse, error) {
	itemID, listingID, err := reservationIDs(req.GetItemId(), req.GetListingId())
	if err != nil {
		return nil, err
	}
	released, err := h.service.ReleaseConfirmedReservation(ctx, itemID, listingID)
	if err != nil {
		slog.ErrorContext(ctx, "release confirmed reservation failed", "item_id", itemID, "listing_id", listingID, "error", err)
		return nil, status.Error(codes.Internal, "release confirmed reservation failed")
	}
	return &pb.ReleaseConfirmedReservationResponse{Released: released}, nil
}

// ListConfirmedReservations answers one page of the reservations confirmed
// longer than older_than ago (FS-04ZB6 Req 5). A missing or non-positive age
// would list a reservation confirmed a second ago, whose listing may be about to
// be inserted, so it is refused, as is a position that cannot be read.
func (h *Handler) ListConfirmedReservations(ctx context.Context, req *pb.ListConfirmedReservationsRequest) (*pb.ListConfirmedReservationsResponse, error) {
	olderThan := req.GetOlderThan()
	if olderThan == nil || olderThan.CheckValid() != nil || olderThan.AsDuration() <= 0 {
		return nil, status.Error(codes.InvalidArgument, "older_than must be a positive duration")
	}
	after, err := cursor.DecodeUpdatedAt(req.GetAfter())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "after is not a valid position")
	}

	page, err := h.service.ListConfirmedReservations(ctx, olderThan.AsDuration(), after, int(req.GetLimit()))
	if err != nil {
		slog.ErrorContext(ctx, "list confirmed reservations failed", "error", err)
		return nil, status.Error(codes.Internal, "list confirmed reservations failed")
	}

	reservations := make([]*pb.ConfirmedReservation, 0, len(page.Reservations))
	for _, r := range page.Reservations {
		reservations = append(reservations, &pb.ConfirmedReservation{
			ItemId:    r.ItemID.String(),
			ListingId: r.ListingID.String(),
		})
	}
	res := &pb.ListConfirmedReservationsResponse{Reservations: reservations}
	if page.Next != nil {
		res.Next = page.Next.Encode()
	}
	return res, nil
}

// reservationIDs parses the two ids that name one reservation; both are
// required, or the write would not be fenced.
func reservationIDs(rawItemID, rawListingID string) (uuid.UUID, uuid.UUID, error) {
	itemID, err := uuid.Parse(rawItemID)
	if err != nil {
		return uuid.Nil, uuid.Nil, status.Error(codes.InvalidArgument, "item id invalid")
	}
	listingID, err := uuid.Parse(rawListingID)
	if err != nil {
		return uuid.Nil, uuid.Nil, status.Error(codes.InvalidArgument, "listing id invalid")
	}
	return itemID, listingID, nil
}

// maxSummaryIDs bounds one GetItemSummaries call: a listing page is at most 100
// rows, so a caller never needs more.
const maxSummaryIDs = 100

// GetItemSummaries answers what anyone may see of the named instances. Public
// (see publicMethods in common/auth): it reads no caller and returns no owner.
// Unknown ids are omitted, not an error.
func (h *Handler) GetItemSummaries(ctx context.Context, req *pb.GetItemSummariesRequest) (*pb.GetItemSummariesResponse, error) {
	if len(req.GetIds()) > maxSummaryIDs {
		return nil, status.Errorf(codes.InvalidArgument, "at most %d ids", maxSummaryIDs)
	}
	if len(req.GetIds()) == 0 {
		return &pb.GetItemSummariesResponse{}, nil
	}

	ids := make([]uuid.UUID, 0, len(req.GetIds()))
	for _, raw := range req.GetIds() {
		id, err := uuid.Parse(raw)
		if err != nil {
			return nil, status.Error(codes.InvalidArgument, "invalid item id")
		}
		ids = append(ids, id)
	}

	summaries, err := h.service.GetItemSummaries(ctx, ids)
	if err != nil {
		slog.ErrorContext(ctx, "get item summaries failed", "error", err)
		return nil, status.Error(codes.Internal, "get item summaries failed")
	}

	out := make([]*pb.ItemSummary, 0, len(summaries))
	for _, s := range summaries {
		out = append(out, toProtoItemSummary(s))
	}

	return &pb.GetItemSummariesResponse{Summaries: out}, nil
}

// toProtoItemSummary keeps absence as absence: a stat the item type lacks is
// left unset on the wire rather than sent as zero.
func toProtoItemSummary(s *ItemSummary) *pb.ItemSummary {
	return &pb.ItemSummary{
		Id:               s.ID.String(),
		Name:             s.Name,
		Description:      s.Description,
		ItemType:         s.ItemType,
		Rarity:           s.Rarity,
		WeaponType:       s.WeaponType,
		ArmorSlot:        s.ArmorSlot,
		AttackPower:      int32Ptr(s.AttackPower),
		CriticalRate:     s.CriticalRate,
		DefenseRating:    int32Ptr(s.DefenseRating),
		MagicResistance:  int32Ptr(s.MagicResistance),
		HealingAmount:    int32Ptr(s.HealingAmount),
		ManaAmount:       int32Ptr(s.ManaAmount),
		BuffDuration:     int32Ptr(s.BuffDuration),
		ItemLevel:        int32(s.ItemLevel),
		RequiredLevel:    int32(s.RequiredLevel),
		Affixes:          affixesToProto(s.Affixes),
		UniqueEffectText: s.UniqueEffectText,
	}
}

// affixesToProto keeps roll order; no affixes is an empty list on the wire.
func affixesToProto(affixes Affixes) []*pb.Affix {
	out := make([]*pb.Affix, 0, len(affixes))
	for _, a := range affixes {
		out = append(out, &pb.Affix{Stat: a.Stat, Tier: int32(a.Tier), Value: int32(a.Value)})
	}
	return out
}

// maxGrantIDLength bounds a grant id (FS-1GZGD S1). A grant's entries are
// bounded by the cap of where it mints: a stash grant's by the stash cap (a
// letter's slot count is at most that), a bag grant's by the bag cap.
const maxGrantIDLength = 200

// GrantItems mints the request's snapshots into the stash of the member in the
// forwarded token; the request names no member (FS-1GZGD D18). A repeat of a
// known grant id answers the first grant's ids, already_granted set. A full
// stash is the STASH_FULL refusal; an unmintable snapshot is InvalidArgument.
func (h *Handler) GrantItems(ctx context.Context, req *pb.GrantItemsRequest) (*pb.GrantItemsResponse, error) {
	member, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	grantID := req.GetGrantId()
	if err := validGrantID(grantID); err != nil {
		return nil, err
	}
	lines, err := grantLinesFromProto(req.GetItems(), StashCapacity, "stash")
	if err != nil {
		return nil, err
	}

	got, err := h.service.GrantItems(ctx, member, grantID, lines)
	if err != nil {
		return nil, grantStatus(ctx, err, "grant items", member, grantID)
	}
	if got.AlreadyGranted {
		slog.InfoContext(ctx, "grant items: already granted", "member_id", member, "grant_id", grantID)
	}
	return &pb.GrantItemsResponse{ItemIds: uuidStrings(got.ItemIDs), AlreadyGranted: got.AlreadyGranted}, nil
}

// GrantItemsToBag mints the request's snapshots into the bag of the request's
// character, which must be one of the forwarded token's member's (FS-VHYYH
// R40, ADR-0123); the request names no member. A repeat of a known grant id
// answers the first grant's ids, already_granted set. A full bag is the
// BAG_FULL refusal; a character not the member's is NotFound, as for every
// character write (FS-50MTX R10).
func (h *Handler) GrantItemsToBag(ctx context.Context, req *pb.GrantItemsToBagRequest) (*pb.GrantItemsToBagResponse, error) {
	member, ok := commonauth.MemberIDFromCtx(ctx)
	if !ok {
		return nil, status.Error(codes.Unauthenticated, "missing identity")
	}

	grantID := req.GetGrantId()
	if err := validGrantID(grantID); err != nil {
		return nil, err
	}
	character, err := uuid.Parse(req.GetCharacterId())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid character_id")
	}
	lines, err := grantLinesFromProto(req.GetItems(), BagCapacity, "bag")
	if err != nil {
		return nil, err
	}

	got, err := h.service.GrantItemsToBag(ctx, member, character, grantID, lines)
	if refused := refuseCharacterCheck(err, "GrantItemsToBag", member); refused != nil {
		return nil, refused
	}
	if err != nil {
		return nil, grantStatus(ctx, err, "grant items to bag", member, grantID)
	}
	if got.AlreadyGranted {
		slog.InfoContext(ctx, "grant items to bag: already granted", "member_id", member, "character_id", character, "grant_id", grantID)
	}
	return &pb.GrantItemsToBagResponse{ItemIds: uuidStrings(got.ItemIDs), AlreadyGranted: got.AlreadyGranted}, nil
}

// validGrantID refuses a grant id outside 1-maxGrantIDLength characters.
func validGrantID(grantID string) error {
	if grantID == "" || len(grantID) > maxGrantIDLength {
		return status.Errorf(codes.InvalidArgument, "grant_id must be 1-%d characters", maxGrantIDLength)
	}
	return nil
}

// grantLinesFromProto reads a grant's entries, bounded by the cap of the place
// it mints into: no entry, no entry count and no total slot count above it,
// since no grant larger than that place empty can ever mint. Each is refused
// before any id is made for it.
func grantLinesFromProto(items []*pb.GrantItem, capacity int, place string) ([]GrantLine, error) {
	if n := len(items); n == 0 || n > capacity {
		return nil, status.Errorf(codes.InvalidArgument, "1-%d items", capacity)
	}
	lines := make([]GrantLine, 0, len(items))
	slots := 0
	for _, item := range items {
		q := item.GetQuantity()
		if q < 1 || int(q) > capacity {
			return nil, status.Errorf(codes.InvalidArgument, "quantity must be 1-%d", capacity)
		}
		if slots += int(q); slots > capacity {
			return nil, status.Errorf(codes.InvalidArgument, "a grant takes at most %d %s slots", capacity, place)
		}
		snapshot, err := snapshotFromProto(item.GetSnapshot())
		if err != nil {
			return nil, err
		}
		lines = append(lines, GrantLine{Snapshot: snapshot, Quantity: int(q)})
	}
	return lines, nil
}

// grantStatus answers a grant that failed: a domain refusal (STASH_FULL,
// BAG_FULL) carries its code as the reason; an unmintable snapshot is
// InvalidArgument; a grant id of another member AlreadyExists; a store that
// could not answer Unavailable; anything else Internal.
func grantStatus(ctx context.Context, err error, op string, member uuid.UUID, grantID string) error {
	var refusal *errcode.Refusal
	switch {
	case errors.As(err, &refusal):
		return refusal.GRPCStatus().Err()
	case errors.Is(err, ErrSnapshotInvalid):
		slog.WarnContext(ctx, op+": snapshot cannot be minted", "member_id", member, "grant_id", grantID, "error", err)
		return status.Error(codes.InvalidArgument, "an item snapshot cannot be minted")
	case errors.Is(err, ErrGrantIDTaken):
		slog.WarnContext(ctx, op+": grant id of another member", "member_id", member, "grant_id", grantID)
		return status.Error(codes.AlreadyExists, "grant id already used")
	case errors.Is(err, commonconstants.ErrTransient):
		slog.ErrorContext(ctx, op+": store unavailable", "member_id", member, "grant_id", grantID, "error", err)
		return status.Error(codes.Unavailable, "items store unavailable")
	default:
		slog.ErrorContext(ctx, op+" failed", "member_id", member, "grant_id", grantID, "error", err)
		return status.Error(codes.Internal, "failed to grant items")
	}
}

// snapshotFromProto reads a wire snapshot as it is; whether it can be minted
// is the grant's to decide.
func snapshotFromProto(in *pb.ItemSnapshot) (*ItemSnapshot, error) {
	if in == nil {
		return nil, status.Error(codes.InvalidArgument, "item snapshot missing")
	}
	templateID, err := uuid.Parse(in.GetTemplateId())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid snapshot template_id")
	}
	affixes := make(Affixes, 0, len(in.GetAffixes()))
	for _, a := range in.GetAffixes() {
		affixes = append(affixes, Affix{Stat: a.GetStat(), Tier: int(a.GetTier()), Value: int(a.GetValue())})
	}
	return &ItemSnapshot{
		TemplateID:       templateID,
		Name:             in.GetName(),
		Description:      in.Description,
		ItemType:         in.GetItemType(),
		WeaponType:       in.WeaponType,
		ArmorSlot:        in.ArmorSlot,
		Rarity:           in.GetRarity(),
		AttackPower:      intPtr(in.AttackPower),
		CriticalRate:     in.CriticalRate,
		DefenseRating:    intPtr(in.DefenseRating),
		MagicResistance:  intPtr(in.MagicResistance),
		HealingAmount:    intPtr(in.HealingAmount),
		ManaAmount:       intPtr(in.ManaAmount),
		BuffDuration:     intPtr(in.BuffDuration),
		Durability:       intPtr(in.Durability),
		ItemLevel:        int(in.GetItemLevel()),
		RequiredLevel:    int(in.GetRequiredLevel()),
		Affixes:          affixes,
		UniqueEffectText: in.UniqueEffectText,
	}, nil
}

// snapshotToProto keeps absence as absence, as toProtoItemSummary does.
func snapshotToProto(s *ItemSnapshot) *pb.ItemSnapshot {
	return &pb.ItemSnapshot{
		TemplateId:       s.TemplateID.String(),
		Name:             s.Name,
		Description:      s.Description,
		ItemType:         s.ItemType,
		WeaponType:       s.WeaponType,
		ArmorSlot:        s.ArmorSlot,
		Rarity:           s.Rarity,
		AttackPower:      int32Ptr(s.AttackPower),
		CriticalRate:     s.CriticalRate,
		DefenseRating:    int32Ptr(s.DefenseRating),
		MagicResistance:  int32Ptr(s.MagicResistance),
		HealingAmount:    int32Ptr(s.HealingAmount),
		ManaAmount:       int32Ptr(s.ManaAmount),
		BuffDuration:     int32Ptr(s.BuffDuration),
		Durability:       int32Ptr(s.Durability),
		ItemLevel:        int32(s.ItemLevel),
		RequiredLevel:    int32(s.RequiredLevel),
		Affixes:          affixesToProto(s.Affixes),
		UniqueEffectText: s.UniqueEffectText,
	}
}

func intPtr(v *int32) *int {
	if v == nil {
		return nil
	}
	i := int(*v)
	return &i
}

// maxSnapshotIDs bounds each list of one ResolveItemSnapshots call: a letter
// holds at most 10 enclosures (FS-1GZGD S1), so a caller never needs more.
const maxSnapshotIDs = 100

// ResolveItemSnapshots answers item snapshots for templates and existing
// instances (FS-1GZGD R21). Tokenless (see publicMethods in common/auth): it
// reads no caller and answers no owner, status, location or listing. Results
// are index-aligned with the request; what did not resolve is named in the
// unknown and unrepresentable lists, not an error.
func (h *Handler) ResolveItemSnapshots(ctx context.Context, req *pb.ResolveItemSnapshotsRequest) (*pb.ResolveItemSnapshotsResponse, error) {
	if len(req.GetTemplates()) > maxSnapshotIDs || len(req.GetInstanceIds()) > maxSnapshotIDs {
		return nil, status.Errorf(codes.InvalidArgument, "at most %d templates and %d instance ids", maxSnapshotIDs, maxSnapshotIDs)
	}
	if len(req.GetTemplates())+len(req.GetInstanceIds()) == 0 {
		return &pb.ResolveItemSnapshotsResponse{}, nil
	}

	templates := make([]TemplateSnapshotRequest, 0, len(req.GetTemplates()))
	for _, t := range req.GetTemplates() {
		id, err := uuid.Parse(t.GetTemplateId())
		if err != nil {
			return nil, status.Error(codes.InvalidArgument, "invalid template_id")
		}
		templates = append(templates, TemplateSnapshotRequest{TemplateID: id, ItemLevel: intPtr(t.ItemLevel)})
	}
	instanceIDs, err := parseIDs(req.GetInstanceIds())
	if err != nil {
		return nil, status.Error(codes.InvalidArgument, "invalid instance id")
	}

	got, err := h.service.ResolveItemSnapshots(ctx, templates, instanceIDs)
	switch {
	case errors.Is(err, commonconstants.ErrTransient):
		slog.ErrorContext(ctx, "resolve item snapshots: store unavailable", "error", err)
		return nil, status.Error(codes.Unavailable, "items store unavailable")
	case err != nil:
		slog.ErrorContext(ctx, "resolve item snapshots failed", "error", err)
		return nil, status.Error(codes.Internal, "resolve item snapshots failed")
	}

	return &pb.ResolveItemSnapshotsResponse{
		Templates:          resolvedToProto(req.GetTemplates(), got.Templates, func(t *pb.TemplateSnapshotRequest) string { return t.GetTemplateId() }),
		Instances:          resolvedToProto(req.GetInstanceIds(), got.Instances, func(id string) string { return id }),
		UnknownTemplateIds: uuidStrings(got.UnknownTemplateIDs),
		UnknownInstanceIds: uuidStrings(got.UnknownInstanceIDs),
		UnrepresentableIds: uuidStrings(got.UnrepresentableIDs),
	}, nil
}

// resolvedToProto pairs each requested id with its snapshot, absent where it
// did not resolve.
func resolvedToProto[T any](requested []T, snapshots []*ItemSnapshot, idOf func(T) string) []*pb.ResolvedItemSnapshot {
	out := make([]*pb.ResolvedItemSnapshot, 0, len(requested))
	for i, r := range requested {
		resolved := &pb.ResolvedItemSnapshot{Id: idOf(r)}
		if i < len(snapshots) && snapshots[i] != nil {
			resolved.Snapshot = snapshotToProto(snapshots[i])
		}
		out = append(out, resolved)
	}
	return out
}

func parseIDs(raw []string) ([]uuid.UUID, error) {
	ids := make([]uuid.UUID, 0, len(raw))
	for _, r := range raw {
		id, err := uuid.Parse(r)
		if err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, nil
}
