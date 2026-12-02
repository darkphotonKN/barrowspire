package items

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	commonconstants "github.com/darkphotonKN/barrowspire-server/common/constants"
	commonhelpers "github.com/darkphotonKN/barrowspire-server/common/utils"
	"github.com/darkphotonKN/barrowspire-server/common/utils/cursor"
	"github.com/google/uuid"
	"github.com/jmoiron/sqlx"
	"github.com/lib/pq"
	"go.opentelemetry.io/otel/attribute"
	"go.opentelemetry.io/otel/trace"
)

var ErrItemNotReservable = errors.New("item not reservable")

// ErrItemNotFreezable is settlement step 0b's semantic impossibility: the item is
// no longer the seller's, or no longer on sale. Retrying cannot change either.
var ErrItemNotFreezable = errors.New("item not freezable")

var ErrItemNotTransfer = errors.New("item not transfer")

type repository struct {
	DB *sqlx.DB
}

func NewRepository(db *sqlx.DB) *repository {
	return &repository{
		DB: db,
	}
}

// foreignKeyViolation is Postgres's SQLSTATE for a foreign-key violation.
const foreignKeyViolation = "23503"

// wrapDBErr is the repo boundary translation point: it delegates to the shared
// WrapDBErr helper, which converts infrastructure errors into domain sentinels
// and wraps anything else with the repo name + operation for context. A
// foreign-key violation keeps its *pq.Error alongside the sentinel, so the
// items.extracted consumer can retry a reference that is not there yet instead
// of dead-lettering it as malformed.
func wrapDBErr(op string, err error) error {
	wrapped := commonhelpers.WrapDBErr("items repo", op, err)
	var pqErr *pq.Error
	if errors.As(err, &pqErr) && pqErr.Code == foreignKeyViolation {
		return fmt.Errorf("items repo: %s: %w: %w", op, wrapped, pqErr)
	}
	return wrapped
}

func (r *repository) CreateItemType(ctx context.Context, itemType *ItemType) error {
	itemType.ID = uuid.New()

	query := `
		INSERT INTO item_types (
			id, type_code, name, description, is_active, sort_order
		) VALUES (
			:id, :type_code, :name, :description, :is_active, :sort_order
		)`

	_, err := r.DB.NamedExecContext(ctx, query, itemType)
	if err != nil {
		return wrapDBErr("create item type", err)
	}

	return nil
}

func (r *repository) GetItemTypeByID(ctx context.Context, id uuid.UUID) (*ItemType, error) {
	var itemType ItemType

	query := `SELECT * FROM item_types WHERE id = $1`

	err := r.DB.GetContext(ctx, &itemType, query, id)
	if err != nil {
		return nil, wrapDBErr("get item type", err)
	}

	return &itemType, nil
}

func (r *repository) GetItemTypeByCode(ctx context.Context, code string) (*ItemType, error) {
	var itemType ItemType

	query := `SELECT * FROM item_types WHERE type_code = $1`

	err := r.DB.GetContext(ctx, &itemType, query, code)
	if err != nil {
		return nil, wrapDBErr("get item type by code", err)
	}

	return &itemType, nil
}

func (r *repository) ListItemTypes(ctx context.Context) ([]*ItemType, error) {
	var itemTypes []*ItemType

	query := `SELECT * FROM item_types WHERE is_active = true ORDER BY sort_order ASC`

	err := r.DB.SelectContext(ctx, &itemTypes, query)
	if err != nil {
		return nil, wrapDBErr("list item types", err)
	}

	return itemTypes, nil
}

// ==========================================
// ItemRarity Repository Methods
// ==========================================

func (r *repository) CreateItemRarity(ctx context.Context, rarity *ItemRarity) error {
	rarity.ID = uuid.New()

	query := `
		INSERT INTO item_rarities (
			id, rarity_code, rarity_name, color_hex,
			drop_rate_multiplier, sort_order
		) VALUES (
			:id, :rarity_code, :rarity_name, :color_hex,
			:drop_rate_multiplier, :sort_order
		)`

	_, err := r.DB.NamedExecContext(ctx, query, rarity)
	if err != nil {
		return wrapDBErr("create item rarity", err)
	}

	return nil
}

func (r *repository) GetItemRarityByID(ctx context.Context, id uuid.UUID) (*ItemRarity, error) {
	var rarity ItemRarity

	query := `SELECT * FROM item_rarities WHERE id = $1`

	err := r.DB.GetContext(ctx, &rarity, query, id)
	if err != nil {
		return nil, wrapDBErr("get item rarity", err)
	}

	return &rarity, nil
}

func (r *repository) GetItemRarityByCode(ctx context.Context, code string) (*ItemRarity, error) {
	var rarity ItemRarity

	query := `SELECT * FROM item_rarities WHERE rarity_code = $1`

	err := r.DB.GetContext(ctx, &rarity, query, code)
	if err != nil {
		return nil, wrapDBErr("get item rarity by code", err)
	}

	return &rarity, nil
}

func (r *repository) ListItemRarities(ctx context.Context) ([]*ItemRarity, error) {
	var rarities []*ItemRarity

	query := `SELECT * FROM item_rarities ORDER BY sort_order ASC`

	err := r.DB.SelectContext(ctx, &rarities, query)
	if err != nil {
		return nil, wrapDBErr("list item rarities", err)
	}

	return rarities, nil
}

// ==========================================
// Weapon Repository Methods
// ==========================================

func (r *repository) CreateWeapon(ctx context.Context, weapon *Weapon) error {

	weapon.ID = uuid.New()

	query := `
		INSERT INTO weapons (
			id, rarity_id, attack_power,
			critical_rate, weapon_type, description
		) VALUES (
			:id, :rarity_id, :attack_power,
			:critical_rate, :weapon_type, :description
		)`

	_, err := r.DB.NamedExecContext(ctx, query, weapon)
	if err != nil {
		return wrapDBErr("create weapon", err)
	}

	return nil
}

func (r *repository) GetWeaponByID(ctx context.Context, id uuid.UUID) (*Weapon, error) {
	var weapon Weapon

	query := `SELECT * FROM weapons WHERE id = $1`

	err := r.DB.GetContext(ctx, &weapon, query, id)
	if err != nil {
		return nil, wrapDBErr("get weapon", err)
	}

	return &weapon, nil
}

func (r *repository) ListWeapons(ctx context.Context) ([]*Weapon, error) {
	var weapons []*Weapon

	query := `SELECT * FROM weapons ORDER BY created_at DESC`

	err := r.DB.SelectContext(ctx, &weapons, query)
	if err != nil {
		return nil, wrapDBErr("list weapons", err)
	}

	return weapons, nil
}

// ==========================================
// Armor Repository Methods
// ==========================================

func (r *repository) CreateArmor(ctx context.Context, armor *Armor) error {
	armor.ID = uuid.New()

	query := `
		INSERT INTO armors (
			id, rarity_id, defense_rating,
			magic_resistance, armor_slot, description
		) VALUES (
			:id, :rarity_id, :defense_rating,
			:magic_resistance, :armor_slot, :description
		)`

	_, err := r.DB.NamedExecContext(ctx, query, armor)
	if err != nil {
		return wrapDBErr("create armor", err)
	}

	return nil
}

func (r *repository) GetArmorByID(ctx context.Context, id uuid.UUID) (*Armor, error) {
	var armor Armor

	query := `SELECT * FROM armors WHERE id = $1`

	err := r.DB.GetContext(ctx, &armor, query, id)
	if err != nil {
		return nil, wrapDBErr("get armor", err)
	}

	return &armor, nil
}

func (r *repository) ListArmors(ctx context.Context) ([]*Armor, error) {
	var armors []*Armor

	query := `SELECT * FROM armors ORDER BY created_at DESC`

	err := r.DB.SelectContext(ctx, &armors, query)
	if err != nil {
		return nil, wrapDBErr("list armors", err)
	}

	return armors, nil
}

// ==========================================
// Consumable Repository Methods
// ==========================================

func (r *repository) CreateConsumable(ctx context.Context, consumable *Consumable) error {
	consumable.ID = uuid.New()

	query := `
		INSERT INTO consumables (
			id, rarity_id, healing_amount, mana_amount,
			buff_duration, max_stack_size, description
		) VALUES (
			:id, :rarity_id, :healing_amount, :mana_amount,
			:buff_duration, :max_stack_size, :description
		)`

	_, err := r.DB.NamedExecContext(ctx, query, consumable)
	if err != nil {
		return wrapDBErr("create consumable", err)
	}

	return nil
}

func (r *repository) GetConsumableByID(ctx context.Context, id uuid.UUID) (*Consumable, error) {
	var consumable Consumable

	query := `SELECT * FROM consumables WHERE id = $1`

	err := r.DB.GetContext(ctx, &consumable, query, id)
	if err != nil {
		return nil, wrapDBErr("get consumable", err)
	}

	return &consumable, nil
}

func (r *repository) ListConsumables(ctx context.Context) ([]*Consumable, error) {
	var consumables []*Consumable

	query := `SELECT * FROM consumables ORDER BY created_at DESC`

	err := r.DB.SelectContext(ctx, &consumables, query)
	if err != nil {
		return nil, wrapDBErr("list consumables", err)
	}

	return consumables, nil
}

// ==========================================
// ItemTemplate Repository Methods
// ==========================================

func (r *repository) CreateItemTemplate(ctx context.Context, template *ItemTemplate) error {
	template.ID = uuid.New()

	query := `
		INSERT INTO item_templates (
			id, item_name, rarity_id, item_type, item_id,
			icon_url, required_level
		) VALUES (
			:id, :item_name, :rarity_id, :item_type, :item_id,
			:icon_url, :required_level
		)`

	_, err := r.DB.NamedExecContext(ctx, query, template)
	if err != nil {
		return wrapDBErr("create item template", err)
	}

	return nil
}

func (r *repository) GetItemTemplateByID(ctx context.Context, id uuid.UUID) (*ItemTemplate, error) {
	ctx, span := itemRepositoryTracer.Start(ctx, "Repo.GetItemTemplateByID", trace.WithAttributes(
		attribute.String("item.id", id.String()),
	))

	defer span.End()
	var template ItemTemplate

	query := `SELECT * FROM item_templates WHERE id = $1`

	err := r.DB.GetContext(ctx, &template, query, id)
	if err != nil {
		return nil, wrapDBErr("get item template", err)
	}
	slog.Info("Debug GetItemTemplateByID")
	return &template, nil
}

func (r *repository) ListItemTemplates(ctx context.Context) ([]*ItemTemplate, error) {
	var templates []*ItemTemplate

	query := `SELECT id, item_name, rarity_id, item_type, item_id, icon_url,
	           required_level, min_item_level,
	           created_at, created_by, updated_at, updated_by
	           FROM item_templates ORDER BY created_at DESC`

	err := r.DB.SelectContext(ctx, &templates, query)
	if err != nil {
		return nil, wrapDBErr("list item templates", err)
	}

	return templates, nil
}

func (r *repository) GetItemTemplateByCode(ctx context.Context, code string) (*ItemTemplate, error) {
	// This method is deprecated as item_code no longer exists
	// Return nil for now, to be removed in future refactor
	return nil, fmt.Errorf("GetItemTemplateByCode is deprecated: item_code column no longer exists")
}

func (r *repository) ListItemTemplateAggregates(ctx context.Context) ([]*ItemTemplateAggregate, error) {

	query := `
SELECT
    it.id,
    it.item_name,
    it.item_type,
    it.icon_url,
    it.required_level,
    r.rarity_name AS rarity,
    w.attack_power,
    w.critical_rate,
    w.weapon_type,
    a.defense_rating,
    a.magic_resistance,
    a.armor_slot,
    c.healing_amount,
    c.mana_amount,
    c.buff_duration,
    c.max_stack_size,
    c.heal_percent,
    COALESCE(w.description, a.description, c.description, rg.description) AS description,
    it.min_item_level,
    u.effect_code AS unique_effect_code,
    u.effect_text AS unique_effect_text,
    u.fixed_affixes AS unique_fixed_affixes,
    it.created_at,
    it.created_by,
    it.updated_at,
    it.updated_by
FROM item_templates AS it
LEFT JOIN weapons AS w
    ON w.id = it.item_id AND it.item_type = 'weapon'
LEFT JOIN armors AS a
    ON a.id = it.item_id AND it.item_type = 'armor'
LEFT JOIN consumables AS c
    ON c.id = it.item_id AND it.item_type = 'consumable'
LEFT JOIN rings AS rg
    ON rg.id = it.item_id AND it.item_type = 'ring'
LEFT JOIN unique_items AS u
    ON u.template_id = it.id
LEFT JOIN item_rarities AS r
    ON r.id = it.rarity_id
	`

	var items []*ItemTemplateAggregate

	err := r.DB.SelectContext(ctx, &items, query)

	if err != nil {
		return nil, wrapDBErr("list item template aggregates", err)
	}

	return items, nil
}

func (r *repository) GetWeaponWithTemplateByID(ctx context.Context, id uuid.UUID) (*WeaponWithTemplate, error) {
	var weapon WeaponWithTemplate

	query := `
		SELECT w.id, w.rarity_id, w.attack_power,
		       w.critical_rate, w.weapon_type, w.description, w.created_at, w.updated_at,
		       t.id AS item_template_id, t.item_name, t.icon_url,
		       t.required_level
		FROM weapons w
		JOIN item_templates t ON t.item_id = w.id AND t.item_type = 'weapon'
		WHERE w.id = $1`

	err := r.DB.GetContext(ctx, &weapon, query, id)
	if err != nil {
		return nil, wrapDBErr("get weapon with template", err)
	}

	return &weapon, nil
}

// ListArmorsWithTemplate retrieves all armors with their item template information
func (r *repository) ListArmorsWithTemplate(ctx context.Context) ([]*ArmorWithTemplate, error) {
	ctx, span := itemRepositoryTracer.Start(ctx, "Repo.ListArmorsWithTemplate")
	defer span.End()

	var armors []*ArmorWithTemplate

	query := `
		SELECT a.id, a.rarity_id, a.defense_rating,
		       a.magic_resistance, a.armor_slot, a.description, a.created_at, a.updated_at,
		       t.id AS item_template_id, t.item_name, t.icon_url,
		       t.required_level
		FROM armors a
		JOIN item_templates t ON t.item_id = a.id AND t.item_type = 'armor'
		ORDER BY a.created_at DESC`

	err := r.DB.SelectContext(ctx, &armors, query)
	if err != nil {
		return nil, wrapDBErr("list armors with template", err)
	}

	return armors, nil
}

// ListConsumablesWithTemplate retrieves all consumables with their item template information
func (r *repository) ListConsumablesWithTemplate(ctx context.Context) ([]*ConsumableWithTemplate, error) {
	ctx, span := itemRepositoryTracer.Start(ctx, "Repo.ListConsumablesWithTemplate")
	defer span.End()

	var consumables []*ConsumableWithTemplate

	query := `
		SELECT c.id, c.rarity_id, c.healing_amount, c.mana_amount,
		       c.buff_duration, c.max_stack_size, c.description, c.created_at, c.updated_at,
		       t.id AS item_template_id, t.item_name, t.icon_url,
		       t.required_level
		FROM consumables c
		JOIN item_templates t ON t.item_id = c.id AND t.item_type = 'consumable'
		ORDER BY c.created_at DESC`

	err := r.DB.SelectContext(ctx, &consumables, query)
	if err != nil {
		return nil, wrapDBErr("list consumables with template", err)
	}

	return consumables, nil
}

// ListWeaponsWithTemplate retrieves all weapons with their item template information
func (r *repository) ListWeaponsWithTemplate(ctx context.Context) ([]*WeaponWithTemplate, error) {
	ctx, span := itemRepositoryTracer.Start(ctx, "Repo.ListWeaponsWithTemplate")
	defer span.End()

	var weapons []*WeaponWithTemplate

	query := `
		SELECT w.id, w.rarity_id, w.attack_power,
		       w.critical_rate, w.weapon_type, w.description, w.created_at, w.updated_at,
		       t.id AS item_template_id, t.item_name, t.icon_url,
		       t.required_level
		FROM weapons w
		JOIN item_templates t ON t.item_id = w.id AND t.item_type = 'weapon'
		ORDER BY w.created_at DESC`

	err := r.DB.SelectContext(ctx, &weapons, query)
	if err != nil {
		return nil, wrapDBErr("list weapons with template", err)
	}

	return weapons, nil
}

// ==========================================
// Transaction-aware Create Methods
// ==========================================

func (r *repository) CreateWeaponTx(ctx context.Context, tx *sqlx.Tx, weapon *Weapon) error {
	weapon.ID = uuid.New()

	query := `
		INSERT INTO weapons (
			id, rarity_id, attack_power,
			critical_rate, weapon_type, description
		) VALUES (
			:id, :rarity_id, :attack_power,
			:critical_rate, :weapon_type, :description
		)`

	_, err := tx.NamedExecContext(ctx, query, weapon)
	if err != nil {
		return wrapDBErr("create weapon (tx)", err)
	}

	return nil
}

func (r *repository) CreateArmorTx(ctx context.Context, tx *sqlx.Tx, armor *Armor) error {
	armor.ID = uuid.New()

	query := `
		INSERT INTO armors (
			id, rarity_id, defense_rating,
			magic_resistance, armor_slot, description
		) VALUES (
			:id, :rarity_id, :defense_rating,
			:magic_resistance, :armor_slot, :description
		)`

	_, err := tx.NamedExecContext(ctx, query, armor)
	if err != nil {
		return wrapDBErr("create armor (tx)", err)
	}

	return nil
}

func (r *repository) CreateConsumableTx(ctx context.Context, tx *sqlx.Tx, consumable *Consumable) error {
	consumable.ID = uuid.New()

	query := `
		INSERT INTO consumables (
			id, rarity_id, healing_amount, mana_amount,
			buff_duration, max_stack_size, description
		) VALUES (
			:id, :rarity_id, :healing_amount, :mana_amount,
			:buff_duration, :max_stack_size, :description
		)`

	_, err := tx.NamedExecContext(ctx, query, consumable)
	if err != nil {
		return wrapDBErr("create consumable (tx)", err)
	}

	return nil
}

func (r *repository) CreateItemTemplateTx(ctx context.Context, tx *sqlx.Tx, template *ItemTemplate) error {
	template.ID = uuid.New()

	query := `
		INSERT INTO item_templates (
			id, item_name, rarity_id, item_type, item_id,
			icon_url, required_level
		) VALUES (
			:id, :item_name, :rarity_id, :item_type, :item_id,
			:icon_url, :required_level
		)`

	_, err := tx.NamedExecContext(ctx, query, template)
	if err != nil {
		return wrapDBErr("create item template (tx)", err)
	}

	return nil
}

func (r *repository) UpsertItemInstanceTx(ctx context.Context, tx *sqlx.Tx, instance *ItemInstance) error {
	if instance.ID == uuid.Nil {
		instance.ID = uuid.New()
	}

	query := `
		INSERT INTO item_instances (
			id, template_id, owner_member_id, source,
			item_type, name, rarity_id,
			attack_power, critical_rate, weapon_type,
			defense_rating, magic_resistance, armor_slot,
			healing_amount, mana_amount, buff_duration,
			durability, description,
			created_by, updated_by
		) VALUES (
			:id, :template_id, :owner_member_id, :source,
			:item_type, :name, :rarity_id,
			:attack_power, :critical_rate, :weapon_type,
			:defense_rating, :magic_resistance, :armor_slot,
			:healing_amount, :mana_amount, :buff_duration,
			:durability, :description,
			:created_by, :updated_by
		)
		ON CONFLICT (id) DO UPDATE SET
			template_id      = EXCLUDED.template_id,
			owner_member_id  = EXCLUDED.owner_member_id,
			source           = EXCLUDED.source,
			item_type        = EXCLUDED.item_type,
			name             = EXCLUDED.name,
			rarity_id        = EXCLUDED.rarity_id,
			attack_power     = EXCLUDED.attack_power,
			critical_rate    = EXCLUDED.critical_rate,
			weapon_type      = EXCLUDED.weapon_type,
			defense_rating   = EXCLUDED.defense_rating,
			magic_resistance = EXCLUDED.magic_resistance,
			armor_slot       = EXCLUDED.armor_slot,
			healing_amount   = EXCLUDED.healing_amount,
			mana_amount      = EXCLUDED.mana_amount,
			buff_duration    = EXCLUDED.buff_duration,
			durability       = EXCLUDED.durability,
			description      = EXCLUDED.description,
			updated_by       = EXCLUDED.updated_by`

	_, err := tx.NamedExecContext(ctx, query, instance)
	if err != nil {
		return wrapDBErr("upsert item instance (tx)", err)
	}

	return nil
}

// loadoutColumns are the player_loadouts columns Loadout maps. Explicit: the
// table has audit columns (created_by/updated_by) that Loadout does not map,
// so SELECT * would fail the sqlx scan with "missing destination name".
const loadoutColumns = `id, member_id,
	        weapon_instance_id, head_instance_id, chest_instance_id,
	        gloves_instance_id, legs_instance_id,
	        ring_1_instance_id, ring_2_instance_id,
	        consumable_1_id, consumable_2_id, consumable_3_id,
	        created_at, updated_at`

// GetLoadout reads req.CharacterId's loadout, filtered by member and character,
// so a character that is not req.MemberId's reads as empty, as does one with no
// row yet (FS-50MTX R12, R22).
func (r *repository) GetLoadout(ctx context.Context, req *GetLoadoutRequest) (*Loadout, error) {
	loadout := &Loadout{}

	query := `SELECT ` + loadoutColumns + ` FROM player_loadouts WHERE member_id = $1 AND character_id = $2`

	err := r.DB.GetContext(ctx, loadout, query, req.MemberId, req.CharacterId)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			// a fresh value: the failed scan left loadout's pointers at zero
			// UUIDs, which would read as worn items
			return &Loadout{}, nil
		}
		return nil, wrapDBErr("get loadout", err)
	}

	return loadout, nil
}

// instanceLevelColumns selects an instance's (aliased ii) item level, affixes
// and required level. The required level is the instance's own, else its
// template's (aliased t); item_templates.required_level is nullable with
// DEFAULT 1, so a NULL there reads as 1 (FS-BDA7X Req 30, FS-4R9M9 R48).
const instanceLevelColumns = `ii.item_level, ii.affixes,
	        COALESCE(ii.required_level, t.required_level, 1) AS required_level`

// uniqueEffectJoin joins the unique row (aliased u) of an instance's (aliased
// ii) template; every u column is NULL for a non-unique (FS-4R9M9 R51-52).
const uniqueEffectJoin = `LEFT JOIN unique_items AS u ON u.template_id = ii.template_id`

// instanceUniqueColumns are a unique instance's effect code and text, for
// the owner-facing reads. The public summary selects the text only.
const instanceUniqueColumns = `u.effect_code AS unique_effect_code, u.effect_text AS unique_effect_text`

func (r *repository) GetItemInstanceByID(ctx context.Context, id uuid.UUID) (*ItemInstance, error) {
	item := &ItemInstance{}

	query := `
	 SELECT ii.id, ii.template_id, ii.owner_member_id, ii.source, ii.item_type, ii.name, ii.rarity_id,
	        ii.attack_power, ii.critical_rate, ii.weapon_type, ii.defense_rating, ii.magic_resistance,
	        ii.armor_slot, ii.healing_amount, ii.mana_amount, ii.buff_duration,
	        ii.description, ii.location, ii.character_id, ii.acquired_at, ii.created_at, ii.updated_at,
	        ` + instanceLevelColumns + `,
	        ` + instanceUniqueColumns + `
	 FROM item_instances AS ii
	 JOIN item_templates AS t ON t.id = ii.template_id
	 ` + uniqueEffectJoin + `
	 WHERE ii.id = $1
	`

	err := r.DB.GetContext(ctx, item, query, id)
	if err != nil {
		if err == sql.ErrNoRows {
			return nil, nil
		}
		return nil, wrapDBErr("get item instance", err)
	}

	return item, nil
}

// ownedInstanceColumns are what the owner sees of an instance (aliased ii,
// its template t, its unique row u), status, location and holder included.
const ownedInstanceColumns = `ii.id, ii.template_id, ii.owner_member_id, ii.source, ii.item_type, ii.name, ii.rarity_id,
	        ii.attack_power, ii.critical_rate, ii.weapon_type, ii.defense_rating, ii.magic_resistance,
	        ii.armor_slot, ii.healing_amount, ii.mana_amount, ii.buff_duration,
	        ii.description, ii.status, ii.location, ii.character_id, ii.acquired_at, ii.created_at, ii.updated_at,
	        ` + instanceLevelColumns + `,
	        ` + instanceUniqueColumns

// ListItemInstances reads req.MemberId's stash, plus what req.CharacterId holds
// when one is named: a nil character is NULL, which matches no holder, so the
// stash is all that is left (FS-50MTX R23).
func (r *repository) ListItemInstances(ctx context.Context, req *ListItemInstancesRequest) ([]*ItemInstance, error) {
	items := []*ItemInstance{}

	query := `
	 SELECT ` + ownedInstanceColumns + `
	 FROM item_instances AS ii
	 JOIN item_templates AS t ON t.id = ii.template_id
	 ` + uniqueEffectJoin + `
	 WHERE ii.owner_member_id = $1
	 AND (ii.location = 'STASH' OR ii.character_id = $2)
	 ORDER BY ii.created_at DESC
	`

	err := r.DB.SelectContext(ctx, &items, query, req.MemberId, req.CharacterId)
	if err != nil {
		return nil, wrapDBErr("list item instances", err)
	}

	return items, nil
}

// loadoutSlotColumns maps a loadout slot name to its player_loadouts column.
// Only these names reach SQL: the column is formatted into the query.
var loadoutSlotColumns = map[string]string{
	"weapon":       "weapon_instance_id",
	"head":         "head_instance_id",
	"chest":        "chest_instance_id",
	"gloves":       "gloves_instance_id",
	"legs":         "legs_instance_id",
	"ring_1":       "ring_1_instance_id",
	"ring_2":       "ring_2_instance_id",
	"consumable_1": "consumable_1_id",
	"consumable_2": "consumable_2_id",
	"consumable_3": "consumable_3_id",
}

// LoadoutSlotTx reads the instance character wears in slot, nil when the slot
// is empty or character has no loadout yet. The row is locked for the rest of
// tx, so the slot cannot change between this read and the write that follows it.
func (r *repository) LoadoutSlotTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID, slot string) (*uuid.UUID, error) {
	column, ok := loadoutSlotColumns[slot]
	if !ok {
		return nil, fmt.Errorf("invalid slot: %s", slot)
	}

	query := fmt.Sprintf(`SELECT %s FROM player_loadouts WHERE member_id = $1 AND character_id = $2 FOR UPDATE`, column)

	var worn *uuid.UUID
	if err := tx.GetContext(ctx, &worn, query, member, character); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, wrapDBErr("read loadout slot", err)
	}
	return worn, nil
}

// UpsertLoadoutSlotTx writes one slot of req.CharacterId's loadout. The update
// arm is guarded on the member, so a character another account's row names
// matches nothing and reads as commonconstants.ErrNotFound (FS-50MTX R4, R10).
func (r *repository) UpsertLoadoutSlotTx(ctx context.Context, tx *sqlx.Tx, req *UpdateLoadoutRequest) error {
	column, ok := loadoutSlotColumns[req.Slot]
	if !ok {
		return fmt.Errorf("invalid slot: %s", req.Slot)
	}

	// Upsert: first-time equippers won't have a player_loadouts row yet,
	// so a plain UPDATE would silently affect 0 rows.
	query := fmt.Sprintf(`
	 INSERT INTO player_loadouts (member_id, character_id, %s)
	 VALUES ($1, $2, $3)
	 ON CONFLICT (character_id) DO UPDATE
	 SET %s = EXCLUDED.%s, updated_at = NOW()
	 WHERE player_loadouts.member_id = EXCLUDED.member_id
	`, column, column, column)

	res, err := tx.ExecContext(ctx, query, req.MemberId, req.CharacterId, req.ItemInstanceId)
	if err != nil {
		return wrapDBErr("update loadout (tx)", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("update loadout (tx), rows affected: %w", err)
	}
	if n == 0 {
		return fmt.Errorf("update loadout of character %s for %s: %w", req.CharacterId, req.MemberId, commonconstants.ErrNotFound)
	}

	return nil
}

// UpsertPlayerLoadoutTx writes the full loadout snapshot for a character. Nil
// slot pointers in req become NULL (slot cleared); non-nil values are set.
// updated_at is left to the BEFORE UPDATE trigger. The update arm is guarded on
// the member, so one account never overwrites another's row (FS-50MTX R4): a
// settlement naming such a character writes nothing and logs it, and never
// fails the event for it.
func (r *repository) UpsertPlayerLoadoutTx(ctx context.Context, tx *sqlx.Tx, req *UpsertPlayerLoadoutRequest) error {
	query := `
		INSERT INTO player_loadouts (
			member_id,
			character_id,
			weapon_instance_id,
			head_instance_id, chest_instance_id, legs_instance_id, gloves_instance_id,
			ring_1_instance_id, ring_2_instance_id,
			consumable_1_id, consumable_2_id, consumable_3_id
		) VALUES (
			:member_id,
			:character_id,
			:weapon_instance_id,
			:head_instance_id, :chest_instance_id, :legs_instance_id, :gloves_instance_id,
			:ring_1_instance_id, :ring_2_instance_id,
			:consumable_1_id, :consumable_2_id, :consumable_3_id
		)
		ON CONFLICT (character_id) DO UPDATE SET
			weapon_instance_id = EXCLUDED.weapon_instance_id,
			head_instance_id   = EXCLUDED.head_instance_id,
			chest_instance_id  = EXCLUDED.chest_instance_id,
			legs_instance_id   = EXCLUDED.legs_instance_id,
			gloves_instance_id = EXCLUDED.gloves_instance_id,
			ring_1_instance_id = EXCLUDED.ring_1_instance_id,
			ring_2_instance_id = EXCLUDED.ring_2_instance_id,
			consumable_1_id    = EXCLUDED.consumable_1_id,
			consumable_2_id    = EXCLUDED.consumable_2_id,
			consumable_3_id    = EXCLUDED.consumable_3_id
		WHERE player_loadouts.member_id = EXCLUDED.member_id`

	res, err := tx.NamedExecContext(ctx, query, req)
	if err != nil {
		return wrapDBErr("upsert player loadout (tx)", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("upsert player loadout (tx), rows affected: %w", err)
	}
	if n == 0 {
		slog.WarnContext(ctx, "loadout row belongs to another account, left as it is",
			"member_id", req.MemberID, "character_id", req.CharacterID)
	}

	return nil
}

// insertItemColumns are the item_instances columns InsertItemInstancesAtTx
// writes, in the order insertItemArgs supplies them.
var insertItemColumns = []string{
	"id", "template_id", "owner_member_id", "source",
	"item_type", "name", "rarity_id",
	"attack_power", "critical_rate", "weapon_type",
	"defense_rating", "magic_resistance", "armor_slot",
	"healing_amount", "mana_amount", "buff_duration",
	"durability", "description", "status", "location", "character_id",
	"item_level", "affixes", "required_level",
}

// insertItemArgs is one row's values for insertItemColumns. A RequiredLevel
// of 0 means the instance has no requirement of its own and stores NULL, so
// reads fall back to the template's (FS-4R9M9 R48-49). Every row goes to
// location, whatever the item says, held by the item's CharacterID: nil for
// the stash, a character for the bag (FS-50MTX R2).
func insertItemArgs(item *ItemInstance, location string) []any {
	var requiredLevel *int
	if item.RequiredLevel > 0 {
		requiredLevel = &item.RequiredLevel
	}
	return []any{
		item.ID, item.TemplateID, item.OwnerMemberID, item.Source,
		item.ItemType, item.Name, item.RarityID,
		item.AttackPower, item.CriticalRate, item.WeaponType,
		item.DefenseRating, item.MagicResistance, item.ArmorSlot,
		item.HealingAmount, item.ManaAmount, item.BuffDuration,
		item.Durability, item.Description, item.Status, location, item.CharacterID,
		max(item.ItemLevel, 1), item.Affixes, requiredLevel,
	}
}

// InsertItemInstancesAtTx inserts new instances at location in one statement:
// the finds of a run, or a grant. Insert only: an existing row is never the
// path here, so nothing the run fence skipped can be written through a conflict
// clause (FS-18Z5F R27); brought-in items go through ApplyRunItemsTx.
func (r *repository) InsertItemInstancesAtTx(ctx context.Context, tx *sqlx.Tx, items []*ItemInstance, location string) error {
	if len(items) == 0 {
		return nil
	}

	query, args := insertItemsQueryAt(items, location)
	if _, err := tx.ExecContext(ctx, query, args...); err != nil {
		return wrapDBErr("insert item instances (tx)", err)
	}

	return nil
}

// DeleteConsumedItemInstancesTx deletes the member's instances used up in the
// run runID and returns how many rows went. Owner-scoped and run-fenced: an id
// already gone, owned by another member, or no longer IN_RUN under runID (a
// later checkout reclaimed it) matches nothing and is not an error. An empty
// list issues no query (FS-P9G8R R17, R20; FS-18Z5F *Merge overlap*).
func (r *repository) DeleteConsumedItemInstancesTx(ctx context.Context, tx *sqlx.Tx, memberID, runID uuid.UUID, ids []uuid.UUID) (int64, error) {
	if len(ids) == 0 {
		return 0, nil
	}

	idStrings := make([]string, 0, len(ids))
	for _, id := range ids {
		idStrings = append(idStrings, id.String())
	}

	query := `
		DELETE FROM item_instances
		WHERE id = ANY($1::uuid[])
		AND owner_member_id = $2
		AND run_id = $3`

	result, err := tx.ExecContext(ctx, query, pq.Array(idStrings), memberID, runID)
	if err != nil {
		return 0, wrapDBErr("delete consumed item instances (tx)", err)
	}

	deleted, err := result.RowsAffected()
	if err != nil {
		return 0, wrapDBErr("delete consumed item instances (tx): rows affected", err)
	}

	return deleted, nil
}

// insertItemsQueryAt builds the multi-row insert at location and its
// arguments, giving any item without an id a new one. Placeholders are
// numbered from the column list, so they cannot drift from the arguments.
func insertItemsQueryAt(items []*ItemInstance, location string) (string, []any) {
	colsPerRow := len(insertItemColumns)

	var b strings.Builder
	b.WriteString("\n\t\tINSERT INTO item_instances (")
	b.WriteString(strings.Join(insertItemColumns, ", "))
	b.WriteString(") VALUES ")

	args := make([]any, 0, len(items)*colsPerRow)

	for i, item := range items {
		if item.ID == uuid.Nil {
			item.ID = uuid.New()
		}

		if i > 0 {
			b.WriteString(", ")
		}

		b.WriteString("(")
		for c := range colsPerRow {
			if c > 0 {
				b.WriteString(", ")
			}
			fmt.Fprintf(&b, "$%d", i*colsPerRow+c+1)
		}
		b.WriteString(")")

		args = append(args, insertItemArgs(item, location)...)
	}

	return b.String(), args
}

// applyRunItemQuery writes one brought-in item coming back out of a run, only
// while it is still member's and IN_RUN under that run ($1 id, $2 member, $3
// run): the run fence (FS-18Z5F R27, ADR-0032). Its owner, source, rarity and
// roll are fixed once and never written here (FS-4R9M9 R20, R53), whatever the
// event carries. Location ($18) and holder ($19) are written together, so the
// holder check holds for every row (FS-50MTX R2).
const applyRunItemQuery = `
		UPDATE item_instances
		SET
			template_id      = $4,
			item_type        = $5,
			name             = $6,
			attack_power     = $7,
			critical_rate    = $8,
			weapon_type      = $9,
			defense_rating   = $10,
			magic_resistance = $11,
			armor_slot       = $12,
			healing_amount   = $13,
			mana_amount      = $14,
			buff_duration    = $15,
			durability       = $16,
			description      = $17,
			location         = $18,
			character_id     = $19,
			status           = 'AVAILABLE',
			run_id           = NULL,
			updated_at       = NOW()
		WHERE id = $1
		AND owner_member_id = $2
		AND status = 'IN_RUN'
		AND run_id = $3
		RETURNING id`

// ApplyRunItemsTx writes member's brought-in items back from the run runID and
// returns the ids it wrote. An item is written only while the run still owns
// it (applyRunItemQuery); any other, re-tagged by a later checkout, already
// released, someone else's or unknown, is left exactly as it is and missing
// from the result (FS-18Z5F R27). Each item goes to its Location, held by its
// CharacterID, both written outright (FS-50MTX R31, R32).
func (r *repository) ApplyRunItemsTx(ctx context.Context, tx *sqlx.Tx, member, runID uuid.UUID, items []*ItemInstance) ([]uuid.UUID, error) {
	applied := make([]uuid.UUID, 0, len(items))
	for _, item := range items {
		var id uuid.UUID
		err := tx.GetContext(ctx, &id, applyRunItemQuery,
			item.ID, member, runID,
			item.TemplateID, item.ItemType, item.Name,
			item.AttackPower, item.CriticalRate, item.WeaponType,
			item.DefenseRating, item.MagicResistance, item.ArmorSlot,
			item.HealingAmount, item.ManaAmount, item.BuffDuration,
			item.Durability, item.Description, item.Location, item.CharacterID,
		)
		if errors.Is(err, sql.ErrNoRows) {
			continue
		}
		if err != nil {
			return nil, wrapDBErr("apply run item (tx)", err)
		}
		applied = append(applied, id)
	}
	return applied, nil
}

// RunItemOwnersTx lists the owners of every instance still IN_RUN under runID:
// settlement releases them all, members absent from its event included
// (FS-18Z5F R29), so it locks their accounts too.
func (r *repository) RunItemOwnersTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID) ([]uuid.UUID, error) {
	query := `
		SELECT DISTINCT owner_member_id
		FROM item_instances
		WHERE run_id = $1
	`

	owners := []uuid.UUID{}
	if err := tx.SelectContext(ctx, &owners, query, runID); err != nil {
		return nil, wrapDBErr("read run item owners (tx)", err)
	}
	return owners, nil
}

// ReleaseRunTx makes every instance still IN_RUN under runID AVAILABLE again,
// whoever owns it, with its run id cleared and its location unchanged, and
// returns how many it released (FS-18Z5F R29). Nothing is deleted (R30).
func (r *repository) ReleaseRunTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID) (int64, error) {
	query := `
		UPDATE item_instances
		SET status = 'AVAILABLE', run_id = NULL, updated_at = NOW()
		WHERE run_id = $1
		AND status = 'IN_RUN'
	`

	res, err := tx.ExecContext(ctx, query, runID)
	if err != nil {
		return 0, wrapDBErr("release run items (tx)", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return 0, fmt.Errorf("release run items, rows affected: %w", err)
	}
	return n, nil
}

// ReleaseRunMembersTx makes the instances of members still IN_RUN under runID
// AVAILABLE again, as ReleaseRunTx does for the whole run, and returns how
// many it released. Another member's instances under the run stay IN_RUN: a
// partial settlement settles only its members (FS-GV8WN R12).
func (r *repository) ReleaseRunMembersTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID, members []uuid.UUID) (int64, error) {
	if len(members) == 0 {
		return 0, nil
	}

	memberStrings := make([]string, 0, len(members))
	for _, member := range members {
		memberStrings = append(memberStrings, member.String())
	}

	query := `
		UPDATE item_instances
		SET status = 'AVAILABLE', run_id = NULL, updated_at = NOW()
		WHERE run_id = $1
		AND owner_member_id = ANY($2::uuid[])
		AND status = 'IN_RUN'
	`

	res, err := tx.ExecContext(ctx, query, runID, pq.Array(memberStrings))
	if err != nil {
		return 0, wrapDBErr("release run member items (tx)", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return 0, fmt.Errorf("release run member items, rows affected: %w", err)
	}
	return n, nil
}

// ReleaseRunExceptTx makes every instance still IN_RUN under runID AVAILABLE
// again, as ReleaseRunTx does, except those owned by settled: members already
// settled by their own partial events, which release their own instances
// (FS-GV8WN R14, D3). Nothing is deleted.
func (r *repository) ReleaseRunExceptTx(ctx context.Context, tx *sqlx.Tx, runID uuid.UUID, settled []uuid.UUID) (int64, error) {
	settledStrings := make([]string, 0, len(settled))
	for _, member := range settled {
		settledStrings = append(settledStrings, member.String())
	}

	query := `
		UPDATE item_instances
		SET status = 'AVAILABLE', run_id = NULL, updated_at = NOW()
		WHERE run_id = $1
		AND status = 'IN_RUN'
		AND NOT (owner_member_id = ANY($2::uuid[]))
	`

	res, err := tx.ExecContext(ctx, query, runID, pq.Array(settledStrings))
	if err != nil {
		return 0, wrapDBErr("release run items except settled members (tx)", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return 0, fmt.Errorf("release run items except settled members, rows affected: %w", err)
	}
	return n, nil
}

// ReserveItemTx stamps reserved_at with the database clock, the clock
// ListStaleReserved measures the reservation's age against.
func (r *repository) ReserveItemTx(ctx context.Context, tx *sqlx.Tx, sellerID, itemID, listingID uuid.UUID, updatedAt time.Time) (*ItemInstance, error) {
	query := `
		UPDATE item_instances
		SET status = 'LISTED',
			listing_id = :listing_id,
			updated_at = :updated_at,
			reserved_at = NOW()
		WHERE id = :id
		AND owner_member_id = :owner_member_id
		AND status = 'AVAILABLE'
		RETURNING
			id,
			template_id,
			owner_member_id,
			source,
			status,
			item_type,
			name,
			rarity_id,
			attack_power,
			critical_rate,
			weapon_type,
			defense_rating,
			magic_resistance,
			armor_slot,
			healing_amount,
			mana_amount,
			buff_duration,
			durability,
			description,
			acquired_at,
			created_at,
			updated_at,
			reserved_at,
			listing_id
	`

	args := ItemInstance{
		ID:            itemID,
		OwnerMemberID: sellerID,
		Status:        "LISTED",
		ListingID:     &listingID,
		UpdatedAt:     updatedAt,
	}

	slog.Info("ReserveItem args ", "ItemInstance", args)
	rows, err := tx.NamedQuery(query, args)
	if err != nil {
		return nil, fmt.Errorf("reserve item: %w", err)
	}
	defer rows.Close()

	if !rows.Next() {
		slog.Info("ReserveItem args ", "no row", 0)
		// 没有任何資料被更新：item 不存在  or 状态不是 AVAILABLE
		return nil, ErrItemNotReservable
	}

	var item ItemInstance
	slog.Info("db item", "item", item)
	if err := rows.StructScan(&item); err != nil {
		return nil, fmt.Errorf("reserve item scan: %w", err)
	}
	return &item, nil
}

// ListStaleReserved returns up to limit LISTED reservations still waiting for
// their listing (reserved_at set) that are older than olderThan, ordered by
// (reserved_at, id) and starting after the position after, or from the oldest
// when after is nil (FS-9BJCP Req 1, 3). The age is measured on the database
// clock, the clock ReserveItemTx stamped with.
func (r *repository) ListStaleReserved(ctx context.Context, olderThan time.Duration, after *cursor.ReservedAt, limit int) ([]StaleReservation, error) {
	var afterAt *time.Time
	afterID := uuid.Nil
	if after != nil {
		afterAt, afterID = &after.ReservedAt, after.ID
	}

	query := `
		SELECT id, listing_id, reserved_at
		FROM item_instances
		WHERE status = 'LISTED'
		  AND listing_id IS NOT NULL
		  AND reserved_at IS NOT NULL
		  AND reserved_at < NOW() - make_interval(secs => $1)
		  AND ($2::timestamptz IS NULL OR (reserved_at, id) > ($2::timestamptz, $3::uuid))
		ORDER BY reserved_at, id
		LIMIT $4
	`
	stale := []StaleReservation{}
	if err := r.DB.SelectContext(ctx, &stale, query, olderThan.Seconds(), afterAt, afterID, limit); err != nil {
		return nil, commonhelpers.WrapDBErr("item_instances", "ListStaleReserved", err)
	}

	return stale, nil
}

// ListConfirmedReservations returns up to limit confirmed reservations (LISTED,
// listing set, reserved_at NULL) confirmed longer than olderThan ago, ordered by
// (updated_at, id) and starting after the position after, or from the oldest
// when after is nil (FS-04ZB6 Req 5). The age is measured on the database clock,
// the clock ConfirmReservation stamped updated_at with.
func (r *repository) ListConfirmedReservations(ctx context.Context, olderThan time.Duration, after *cursor.UpdatedAt, limit int) ([]ConfirmedReservation, error) {
	var afterAt *time.Time
	afterID := uuid.Nil
	if after != nil {
		afterAt, afterID = &after.UpdatedAt, after.ID
	}

	query := `
		SELECT id, listing_id, updated_at
		FROM item_instances
		WHERE status = 'LISTED'
		  AND listing_id IS NOT NULL
		  AND reserved_at IS NULL
		  AND updated_at < NOW() - make_interval(secs => $1)
		  AND ($2::timestamptz IS NULL OR (updated_at, id) > ($2::timestamptz, $3::uuid))
		ORDER BY updated_at, id
		LIMIT $4
	`
	confirmed := []ConfirmedReservation{}
	if err := r.DB.SelectContext(ctx, &confirmed, query, olderThan.Seconds(), afterAt, afterID, limit); err != nil {
		return nil, commonhelpers.WrapDBErr("item_instances", "ListConfirmedReservations", err)
	}

	return confirmed, nil
}

// CancelReservation gives the item back AVAILABLE with no listing, but only the
// reservation for listingID, and only while it still waits for that listing: a
// reservation already confirmed is left alone. false means no such reservation.
func (r *repository) CancelReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	query := `
		UPDATE item_instances
		SET status = 'AVAILABLE',
			listing_id = NULL,
			reserved_at = NULL,
			updated_at = NOW()
		WHERE id = $1
		AND listing_id = $2
		AND status = 'LISTED'
		AND reserved_at IS NOT NULL
	`

	return r.writeReservation(ctx, "CancelReservation", query, itemID, listingID)
}

// ConfirmReservation records that the reservation for listingID has its listing,
// so ListStaleReserved stops returning it and CancelReservation can no longer
// take it. The item stays LISTED. It matches whether or not the reservation is
// already confirmed, so a redelivered confirm succeeds again (FS-04ZB6 Req 1);
// false means the item is not LISTED for listingID. updated_at is the
// confirmation's age, the one ListConfirmedReservations reads.
func (r *repository) ConfirmReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	query := `
		UPDATE item_instances
		SET reserved_at = NULL,
			updated_at = NOW()
		WHERE id = $1
		AND listing_id = $2
		AND status = 'LISTED'
	`

	return r.writeReservation(ctx, "ConfirmReservation", query, itemID, listingID)
}

// ReleaseConfirmedReservation gives the item back AVAILABLE with no listing, but
// only a confirmed reservation (reserved_at NULL) for listingID on a LISTED item:
// the compensation for a confirmed reservation whose listing will never exist
// (FS-04ZB6 Req 4). A waiting reservation is CancelReservation's, and an item
// past LISTED is settlement's. false means no such reservation.
func (r *repository) ReleaseConfirmedReservation(ctx context.Context, itemID, listingID uuid.UUID) (bool, error) {
	query := `
		UPDATE item_instances
		SET status = 'AVAILABLE',
			listing_id = NULL,
			updated_at = NOW()
		WHERE id = $1
		AND listing_id = $2
		AND status = 'LISTED'
		AND reserved_at IS NULL
	`

	return r.writeReservation(ctx, "ReleaseConfirmedReservation", query, itemID, listingID)
}

// writeReservation runs one reservation write, fenced on itemID and listingID
// ($1, $2), and reports whether it matched the item.
func (r *repository) writeReservation(ctx context.Context, op, query string, itemID, listingID uuid.UUID) (bool, error) {
	res, err := r.DB.ExecContext(ctx, query, itemID, listingID)
	if err != nil {
		return false, commonhelpers.WrapDBErr("item_instances", op, err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("%s, rows affected: %w", op, err)
	}
	return n > 0, nil
}

// GetItemSummaries reads the public facts of the given instances. An id with no
// instance is simply absent from the result.
func (r *repository) GetItemSummaries(ctx context.Context, ids []uuid.UUID) ([]*ItemSummary, error) {
	return selectItemSummaries(ctx, r.DB, ids)
}

// selectItemSummaries takes any querier so the round-trip test can run it inside
// a transaction it rolls back.
//
// The column list is the whole privacy rule: owner_member_id, source and
// reserved_at are never selected, so they cannot leak through a later mapping.
func selectItemSummaries(ctx context.Context, q sqlx.QueryerContext, ids []uuid.UUID) ([]*ItemSummary, error) {
	idStrings := make([]string, 0, len(ids))
	for _, id := range ids {
		idStrings = append(idStrings, id.String())
	}

	query := `
	 SELECT ii.id, ii.name, ii.description, ii.item_type,
	        COALESCE(r.rarity_code, '') AS rarity,
	        ii.weapon_type, ii.armor_slot,
	        ii.attack_power, ii.critical_rate,
	        ii.defense_rating, ii.magic_resistance,
	        ii.healing_amount, ii.mana_amount, ii.buff_duration,
	        ` + instanceLevelColumns + `,
	        u.effect_text AS unique_effect_text
	 FROM item_instances AS ii
	 JOIN item_templates AS t ON t.id = ii.template_id
	 ` + uniqueEffectJoin + `
	 LEFT JOIN item_rarities AS r ON r.id = ii.rarity_id
	 WHERE ii.id = ANY($1::uuid[])
	`

	summaries := []*ItemSummary{}
	if err := sqlx.SelectContext(ctx, q, &summaries, query, pq.Array(idStrings)); err != nil {
		return nil, wrapDBErr("get item summaries", err)
	}

	return summaries, nil
}

// FreezeItem is settlement step 0b (FS-NXP1W Req 26): LISTED -> PENDING_SETTLEMENT,
// conditional on the seller still owning the item and the item still being
// reserved for this listing (Req 24a). It reports false when the item is neither
// freezable nor already frozen for this seller and listing; the caller decides
// what that means.
//
// Only the LISTED row is written, so a retry on an already-frozen item changes
// nothing (updated_at is trigger-stamped on any UPDATE, even a no-op one). The
// already-frozen check is a separate statement on purpose: it takes a fresh
// snapshot after the write, so an overlapping attempt that froze the item first
// has committed by then and is seen, where a snapshot shared with the write would
// miss it.
func (r *repository) FreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) (bool, error) {
	// scoped to this listing (Req 24a), so a 0b retried after the seller relisted
	// the item leaves the new listing's reservation alone. uuid.Nil is a 0b
	// recorded before the input carried a listing: it goes in as NULL and keeps
	// the status-and-owner guard it was started under
	var scope *uuid.UUID
	if listingID != uuid.Nil {
		scope = &listingID
	}

	freeze := `
		UPDATE item_instances
		SET status = 'PENDING_SETTLEMENT'
		WHERE id = $1
		AND owner_member_id = $2
		AND ($3::uuid IS NULL OR listing_id = $3::uuid)
		AND status = 'LISTED'
	`

	res, err := r.DB.ExecContext(ctx, freeze, itemID, sellerID, scope)
	if err != nil {
		return false, wrapDBErr("freeze item", err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("freeze item, rows affected: %w", err)
	}
	if n > 0 {
		return true, nil
	}

	// already applied only if frozen for this seller and this listing; frozen for
	// another listing is a relist settling since, not this 0b catching up
	alreadyFrozen := `
		SELECT EXISTS (
			SELECT 1
			FROM item_instances
			WHERE id = $1
			AND owner_member_id = $2
			AND ($3::uuid IS NULL OR listing_id = $3::uuid)
			AND status = 'PENDING_SETTLEMENT'
		)
	`

	var frozen bool
	if err := r.DB.GetContext(ctx, &frozen, alreadyFrozen, itemID, sellerID, scope); err != nil {
		return false, wrapDBErr("freeze item, already frozen check", err)
	}

	return frozen, nil
}

// UnfreezeItem is items' share of the pre-pivot rollback (FS-NXP1W Req 12): the
// item goes back to its seller, AVAILABLE, listing_id cleared. One conditional
// write, scoped to this listing (Req 24a), so a retry after the seller relisted
// the item leaves the new listing's item alone.
//
// LISTED is matched as well as PENDING_SETTLEMENT: a rollback for a 0b that never
// froze the item still ends the listing, and its reservation with it.
//
// Zero rows is success, never an error. The rollback is retried without a cap, so
// it must end: an item this write does not match is already back with its seller,
// relisted, or no longer this settlement's to touch.
func (r *repository) UnfreezeItem(ctx context.Context, itemID, sellerID, listingID uuid.UUID) error {
	unfreeze := `
		UPDATE item_instances
		SET status = 'AVAILABLE',
			listing_id = NULL
		WHERE id = $1
		AND owner_member_id = $2
		AND listing_id = $3
		AND status IN ('PENDING_SETTLEMENT', 'LISTED')
	`

	res, err := r.DB.ExecContext(ctx, unfreeze, itemID, sellerID, listingID)
	if err != nil {
		return wrapDBErr("unfreeze item", err)
	}

	n, err := res.RowsAffected()
	if err != nil {
		return fmt.Errorf("unfreeze item, rows affected: %w", err)
	}
	if n > 0 {
		return nil
	}

	// Zero rows is still success, but one shape of it is an invariant breach rather
	// than a replay or a relist: the item is still reserved for this listing, yet
	// not the seller's or not in a status the rollback releases. Nothing else will
	// free it, so it must leave a trace.
	stuck := `
		SELECT EXISTS (
			SELECT 1
			FROM item_instances
			WHERE id = $1
			AND listing_id = $2
		)
	`

	var stillReserved bool
	if err := r.DB.GetContext(ctx, &stillReserved, stuck, itemID, listingID); err != nil {
		return wrapDBErr("unfreeze item, still reserved check", err)
	}
	if stillReserved {
		slog.WarnContext(ctx, "unfreeze left an item still reserved for its failed listing",
			"item_id", itemID, "seller_id", sellerID, "listing_id", listingID)
	}

	return nil
}

// NB1
var (
	ErrItemCorrupted = errors.New("item corrupted")
	ErrNoItemFound   = errors.New("item not found")
)

func (r *repository) ReturnItem(ctx context.Context, id, listingID uuid.UUID) error {
	query := `
		UPDATE item_instances 
		SET
			status = 'AVAILABLE',
			listing_id = NULL
		WHERE
		id = :id AND listing_id = :listing_id AND status = 'LISTED'
	`

	mappedArgs := map[string]interface{}{
		"id":         id,
		"listing_id": listingID,
	}
	res, err := r.DB.NamedExecContext(ctx, query, mappedArgs)

	if err != nil {
		return commonhelpers.WrapDBErr("items repo", "return item", err)
	}

	rows, err := res.RowsAffected()

	if err != nil {
		return fmt.Errorf("ReturnItem, rows affected: %w", err)
	}

	// rows affected either 0 or 1, whether or not something was updated

	if rows == 1 {
		// updated successfully
		return nil
	}

	// rows == 0 case
	// we need to query again for enough granularity of differentiating between different edge cases
	// grab the item in general
	query = `
		SELECT 
			listing_id
		FROM item_instances 
		WHERE id = $1
		`

	var item struct {
		ListingID *uuid.UUID `db:"listing_id"`
	}
	err = r.DB.GetContext(ctx, &item, query, id)

	switch {
	// item not found case, no item at all, so should fail
	case errors.Is(err, sql.ErrNoRows):
		return ErrNoItemFound

	// generic error, use helper
	case err != nil:
		return commonhelpers.WrapDBErr("items repo", "return item", err)

	// check for the corrupt case of item is still the same but status has changed already
	case item.ListingID != nil && *item.ListingID == listingID:
		return ErrItemCorrupted
	default:
		return nil
	}
}

var errNotTransferable = errors.New("item not transferable for this listing")

func (r *repository) TransferItem(ctx context.Context, itemID, buyerID, listingID uuid.UUID) (bool, error) {
	var transferred bool
	err := commonhelpers.ExecTx(ctx, r.DB, nil, func(tx *sqlx.Tx) error {
		// record and check
		transfer := `
			INSERT INTO item_transfers (listing_id, item_id, buyer_member_id) 
			VALUES (
				$1, $2, $3
			)
			ON CONFLICT(listing_id) DO NOTHING
		`
		res, err := tx.ExecContext(ctx, transfer, listingID, itemID, buyerID)
		if err != nil {
			return wrapDBErr("transfer item, record", err)
		}
		n, err := res.RowsAffected()
		if err != nil {
			return fmt.Errorf("transfer item, record rows affected: %w", err)
		}
		if n == 0 {
			transferred = true
			return nil
		}

		// a purchase lands in the buyer's stash, never the bag: the bag may be
		// full or the buyer in a run, and a purchase is never refused for space
		// (FS-VPD8Y R7), and a stash item has no holder (FS-50MTX R34)
		query := `
			UPDATE item_instances 
			SET 
				owner_member_id = $1,
				status = 'AVAILABLE',
				listing_id = NULL,
				location = 'STASH',
				character_id = NULL
			WHERE status = 'PENDING_SETTLEMENT'
			AND id = $2
			AND listing_id = $3
		`

		res, err = tx.ExecContext(ctx, query, buyerID, itemID, listingID)
		if err != nil {
			return wrapDBErr("transfer item, update", err)
		}
		n, err = res.RowsAffected()
		if err != nil {
			return fmt.Errorf("transfer item, update rows affected: %w", err)
		}
		if n == 0 {
			return errNotTransferable
		}

		transferred = true
		return nil
	})

	if errors.Is(err, errNotTransferable) {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	return transferred, nil
}

// wornByOwner is true when ii is in its owner's loadout: worn is the loadout
// table, never a location value (FS-VPD8Y R2). Needs ii aliased.
const wornByOwner = `EXISTS (
	SELECT 1 FROM player_loadouts AS pl
	WHERE pl.member_id = ii.owner_member_id
	AND ii.id IN (
		pl.weapon_instance_id, pl.head_instance_id, pl.chest_instance_id,
		pl.gloves_instance_id, pl.legs_instance_id,
		pl.ring_1_instance_id, pl.ring_2_instance_id,
		pl.consumable_1_id, pl.consumable_2_id, pl.consumable_3_id
	)
)`

// LockAccountTx takes member's per-account lock for the rest of tx: every
// write that counts the bag or stash takes it before counting, so two of them
// cannot both pass a cap (FS-VPD8Y R11). A transaction-scoped advisory lock,
// released at commit or rollback; the namespace keeps it apart from any other
// advisory lock on the database.
func (r *repository) LockAccountTx(ctx context.Context, tx *sqlx.Tx, member uuid.UUID) error {
	if _, err := tx.ExecContext(ctx,
		`SELECT pg_advisory_xact_lock(hashtextextended('items.account:' || $1::text, 0))`, member); err != nil {
		return wrapDBErr("lock account", err)
	}
	return nil
}

// placementQuery reads an instance's status, location, holder and whether it
// is worn, only if $2 owns it.
const placementQuery = `
		SELECT ii.status, ii.location, ii.character_id, ` + wornByOwner + ` AS worn
		FROM item_instances AS ii
		WHERE ii.id = $1
		AND ii.owner_member_id = $2
	`

// ItemPlacementTx reads what a move checks about itemID, only if owner owns
// it: nil, nil when there is no such instance or it is someone else's, so the
// two read the same (FS-VPD8Y R12).
func (r *repository) ItemPlacementTx(ctx context.Context, tx *sqlx.Tx, owner, itemID uuid.UUID) (*ItemPlacement, error) {
	return itemPlacementTx(ctx, tx, placementQuery, owner, itemID)
}

// LockItemPlacementTx reads what an equip checks about itemID, as
// ItemPlacementTx does, and keeps the row locked for the rest of tx: the equip
// writes the loadout, not the instance, so a listing's conditional reserve
// must wait for tx to see the status this read acted on (FS-18Z5F R32).
func (r *repository) LockItemPlacementTx(ctx context.Context, tx *sqlx.Tx, owner, itemID uuid.UUID) (*ItemPlacement, error) {
	return itemPlacementTx(ctx, tx, placementQuery+" FOR UPDATE OF ii", owner, itemID)
}

func itemPlacementTx(ctx context.Context, tx *sqlx.Tx, query string, owner, itemID uuid.UUID) (*ItemPlacement, error) {
	placement := &ItemPlacement{}
	if err := tx.GetContext(ctx, placement, query, itemID, owner); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		return nil, wrapDBErr("read item placement", err)
	}
	return placement, nil
}

// CountUnwornAtTx counts the instances member's account keeps at location and
// does not wear, whatever their status: a listed item still occupies its cell
// (FS-VPD8Y R4). The stash cap's count; the bag cap counts one character
// (CountUnwornInBagTx).
func (r *repository) CountUnwornAtTx(ctx context.Context, tx *sqlx.Tx, member uuid.UUID, location string) (int, error) {
	query := `
		SELECT COUNT(*)
		FROM item_instances AS ii
		WHERE ii.owner_member_id = $1
		AND ii.location = $2
		AND NOT ` + wornByOwner

	var count int
	if err := tx.GetContext(ctx, &count, query, member, location); err != nil {
		return 0, wrapDBErr("count unworn items", err)
	}
	return count, nil
}

// CountUnwornInBagTx counts the instances character holds in its bag and does
// not wear, whatever their status: the bag cap's count (FS-50MTX R5).
func (r *repository) CountUnwornInBagTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID) (int, error) {
	query := `
		SELECT COUNT(*)
		FROM item_instances AS ii
		WHERE ii.owner_member_id = $1
		AND ii.character_id = $2
		AND ii.location = 'BAG'
		AND NOT ` + wornByOwner

	var count int
	if err := tx.GetContext(ctx, &count, query, member, character); err != nil {
		return 0, wrapDBErr("count unworn bag items", err)
	}
	return count, nil
}

// DeleteBagItemTx hard-deletes itemID, only while owner owns it, character
// holds it in the bag and it is AVAILABLE, and returns its template and rarity
// code (FS-DQ0VV R26, R27). Zero rows is ErrNotFound: someone else's, gone, in
// the stash, held by another character or no longer AVAILABLE all read the
// same. The loadout slots' ON DELETE SET NULL is left to the schema.
func (r *repository) DeleteBagItemTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID) (DestroyedItem, error) {
	query := `
		WITH gone AS (
			DELETE FROM item_instances
			WHERE id = $1
			AND owner_member_id = $2
			AND character_id = $3
			AND location = 'BAG'
			AND status = 'AVAILABLE'
			RETURNING template_id, rarity_id
		)
		SELECT gone.template_id, COALESCE(r.rarity_code, '') AS rarity
		FROM gone
		LEFT JOIN item_rarities AS r ON r.id = gone.rarity_id
	`

	var destroyed DestroyedItem
	if err := tx.GetContext(ctx, &destroyed, query, itemID, owner, character); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return DestroyedItem{}, fmt.Errorf("delete bag item %s of %s: %w", itemID, owner, commonconstants.ErrNotFound)
		}
		return DestroyedItem{}, wrapDBErr("delete bag item", err)
	}
	return destroyed, nil
}

// CountListedTx counts seller's instances LISTED or PENDING_SETTLEMENT on tx,
// a reservation still waiting for its listing among them: what the listed-item
// cap counts (FS-XEDFF R5, R6).
func (r *repository) CountListedTx(ctx context.Context, tx *sqlx.Tx, seller uuid.UUID) (int, error) {
	query := `
		SELECT COUNT(*)
		FROM item_instances
		WHERE owner_member_id = $1
		AND status IN ('LISTED', 'PENDING_SETTLEMENT')
	`

	var count int
	if err := tx.GetContext(ctx, &count, query, seller); err != nil {
		return 0, wrapDBErr("count listed items", err)
	}
	return count, nil
}

// MoveItemInstanceTx sets itemID's location and holder in one statement, only
// while owner owns it and it is AVAILABLE: into the bag character holds it, into
// the stash nobody does (FS-50MTX R19). False when that no longer holds, so a
// listing that reserved it first is never moved (FS-VPD8Y R10).
func (r *repository) MoveItemInstanceTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID, location string) (bool, error) {
	var holder *uuid.UUID
	if location == LocationBag {
		holder = &character
	}

	query := `
		UPDATE item_instances
		SET location = $3, character_id = $4, updated_at = NOW()
		WHERE id = $1
		AND owner_member_id = $2
		AND status = 'AVAILABLE'
	`

	res, err := tx.ExecContext(ctx, query, itemID, owner, location, holder)
	if err != nil {
		return false, wrapDBErr("move item instance", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return false, fmt.Errorf("move item instance, rows affected: %w", err)
	}
	return n > 0, nil
}

// HoldInBagTx puts itemID in character's bag, while owner owns it, whatever its
// status: a loadout write claims what it equips and sends the slot's instance
// to the bag unconditionally (FS-VPD8Y R16, R17, FS-50MTX R14, R17), unlike a
// move (MoveItemInstanceTx).
func (r *repository) HoldInBagTx(ctx context.Context, tx *sqlx.Tx, owner, character, itemID uuid.UUID) error {
	query := `
		UPDATE item_instances
		SET location = 'BAG', character_id = $3, updated_at = NOW()
		WHERE id = $1
		AND owner_member_id = $2
	`

	if _, err := tx.ExecContext(ctx, query, itemID, owner, character); err != nil {
		return wrapDBErr("hold item in bag", err)
	}
	return nil
}

// LoadoutTx reads character's loadout and locks its row for the rest of tx, so
// a settlement writing the loadout waits for the checkout reading it; an empty
// loadout when character has no row yet (FS-18Z5F R7, R11, FS-50MTX R25).
func (r *repository) LoadoutTx(ctx context.Context, tx *sqlx.Tx, member, character uuid.UUID) (*Loadout, error) {
	query := `SELECT ` + loadoutColumns + ` FROM player_loadouts WHERE member_id = $1 AND character_id = $2 FOR UPDATE`

	loadout := &Loadout{}
	if err := tx.GetContext(ctx, loadout, query, member, character); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return &Loadout{}, nil
		}
		return nil, wrapDBErr("read loadout (tx)", err)
	}
	return loadout, nil
}

// runGear matches the instances (aliased ii) a run carries: what the character
// holds, worn or not, since a worn instance is always in its character's bag
// (FS-50MTX R3, R25). Needs member as $1 and the character as $3.
const runGear = `ii.owner_member_id = $1 AND ii.character_id = $3`

// CheckOutRunGearTx moves character's run gear into the run runID and returns
// what it now carries, newest first (FS-18Z5F R7-R11, ADR-0032, FS-50MTX R25).
// First every instance of member still IN_RUN under another run id is re-tagged
// to runID, whichever character holds it: a member is in one world at a time,
// so those are orphans of a run that never settled (R9, FS-50MTX R26). Then the
// worn and bag instances of character that are AVAILABLE move to IN_RUN under
// runID; a LISTED or PENDING_SETTLEMENT one stays home, and the stash is never
// touched (R8). Both writes are conditional on status, so a listing racing the
// checkout serializes on the row and one of them misses. The read returns
// exactly character's instances IN_RUN under runID, so a repeat call writes
// nothing and returns the same set (R10), and an orphan another character holds
// is not seated: it is released at this run's settlement. Neither write sets
// updated_at: the item_instances BEFORE UPDATE trigger stamps it.
func (r *repository) CheckOutRunGearTx(ctx context.Context, tx *sqlx.Tx, member, character, runID uuid.UUID) ([]*ItemInstance, error) {
	reclaim := `
		UPDATE item_instances
		SET run_id = $2
		WHERE owner_member_id = $1
		AND status = 'IN_RUN'
		AND run_id <> $2
	`
	if _, err := tx.ExecContext(ctx, reclaim, member, runID); err != nil {
		return nil, wrapDBErr("reclaim run gear (tx)", err)
	}

	checkout := `
		UPDATE item_instances AS ii
		SET status = 'IN_RUN', run_id = $2
		WHERE ` + runGear + `
		AND ii.status = 'AVAILABLE'
	`
	if _, err := tx.ExecContext(ctx, checkout, member, runID, character); err != nil {
		return nil, wrapDBErr("check out run gear (tx)", err)
	}

	read := `
	 SELECT ` + ownedInstanceColumns + `
	 FROM item_instances AS ii
	 JOIN item_templates AS t ON t.id = ii.template_id
	 ` + uniqueEffectJoin + `
	 WHERE ` + runGear + `
	 AND ii.run_id = $2
	 ORDER BY ii.created_at DESC
	`
	items := []*ItemInstance{}
	if err := tx.SelectContext(ctx, &items, read, member, runID, character); err != nil {
		return nil, wrapDBErr("read run gear (tx)", err)
	}
	return items, nil
}

// ============ Item grants and snapshots (FS-1GZGD) ============

// InsertItemGrantTx records grant, unless its grant id is already recorded:
// true when this call recorded it. The primary key decides, not a read: a
// concurrent insert of the same id waits for the other transaction and then
// records nothing if that one committed (FS-1GZGD R20).
func (r *repository) InsertItemGrantTx(ctx context.Context, tx *sqlx.Tx, grant *ItemGrant) (bool, error) {
	var recorded string
	err := tx.GetContext(ctx, &recorded, `
		INSERT INTO item_grants (grant_id, member_id, item_ids)
		VALUES ($1, $2, $3::uuid[])
		ON CONFLICT (grant_id) DO NOTHING
		RETURNING grant_id`, grant.GrantID, grant.MemberID, pq.Array(uuidStrings(grant.ItemIDs)))
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	if err != nil {
		return false, wrapDBErr("insert item grant (tx)", err)
	}
	return true, nil
}

// ItemGrantTx reads the grant recorded under grantID; nil, nil when there is
// none. A fresh statement, so it sees a grant another transaction committed
// after this one began.
func (r *repository) ItemGrantTx(ctx context.Context, tx *sqlx.Tx, grantID string) (*ItemGrant, error) {
	var row struct {
		GrantID  string         `db:"grant_id"`
		MemberID uuid.UUID      `db:"member_id"`
		ItemIDs  pq.StringArray `db:"item_ids"`
	}
	err := tx.GetContext(ctx, &row, `SELECT grant_id, member_id, item_ids FROM item_grants WHERE grant_id = $1`, grantID)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, wrapDBErr("read item grant (tx)", err)
	}

	grant := &ItemGrant{GrantID: row.GrantID, MemberID: row.MemberID, ItemIDs: make([]uuid.UUID, 0, len(row.ItemIDs))}
	for _, raw := range row.ItemIDs {
		id, err := uuid.Parse(raw)
		if err != nil {
			return nil, fmt.Errorf("read item grant (tx): item id %q: %w", raw, err)
		}
		grant.ItemIDs = append(grant.ItemIDs, id)
	}
	return grant, nil
}

// TemplateItemTypesTx answers the item type of each known template among ids;
// an unknown id is absent from the map.
func (r *repository) TemplateItemTypesTx(ctx context.Context, tx *sqlx.Tx, ids []uuid.UUID) (map[uuid.UUID]string, error) {
	var rows []struct {
		ID       uuid.UUID `db:"id"`
		ItemType string    `db:"item_type"`
	}
	if err := tx.SelectContext(ctx, &rows,
		`SELECT id, COALESCE(item_type, '') AS item_type FROM item_templates WHERE id = ANY($1::uuid[])`,
		pq.Array(uuidStrings(ids))); err != nil {
		return nil, wrapDBErr("read template item types (tx)", err)
	}

	types := make(map[uuid.UUID]string, len(rows))
	for _, row := range rows {
		types[row.ID] = row.ItemType
	}
	return types, nil
}

// RarityIDsTx answers every rarity tier's id by its code.
func (r *repository) RarityIDsTx(ctx context.Context, tx *sqlx.Tx) (map[string]uuid.UUID, error) {
	var rows []struct {
		ID   uuid.UUID `db:"id"`
		Code string    `db:"rarity_code"`
	}
	if err := tx.SelectContext(ctx, &rows, `SELECT id, rarity_code FROM item_rarities`); err != nil {
		return nil, wrapDBErr("read rarity ids (tx)", err)
	}

	ids := make(map[string]uuid.UUID, len(rows))
	for _, row := range rows {
		ids[row.Code] = row.ID
	}
	return ids, nil
}

// TemplateFacts answers the base item facts of each known template among ids,
// for a template snapshot: name, item type, base stats, description, required
// level, min_item_level and a unique's effect text. An unknown id is absent.
func (r *repository) TemplateFacts(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*TemplateFacts, error) {
	if len(ids) == 0 {
		return map[uuid.UUID]*TemplateFacts{}, nil
	}

	query := `
	 SELECT it.id, it.id AS template_id, it.item_name AS name, it.item_type,
	        w.weapon_type, a.armor_slot,
	        w.attack_power, w.critical_rate,
	        a.defense_rating, a.magic_resistance,
	        c.healing_amount, c.mana_amount, c.buff_duration,
	        COALESCE(w.description, a.description, c.description, rg.description) AS description,
	        COALESCE(it.required_level, 1) AS required_level,
	        it.min_item_level,
	        u.effect_text AS unique_effect_text
	 FROM item_templates AS it
	 LEFT JOIN weapons AS w ON w.id = it.item_id AND it.item_type = 'weapon'
	 LEFT JOIN armors AS a ON a.id = it.item_id AND it.item_type = 'armor'
	 LEFT JOIN consumables AS c ON c.id = it.item_id AND it.item_type = 'consumable'
	 LEFT JOIN rings AS rg ON rg.id = it.item_id AND it.item_type = 'ring'
	 LEFT JOIN unique_items AS u ON u.template_id = it.id
	 WHERE it.id = ANY($1::uuid[])
	`

	var rows []*TemplateFacts
	if err := r.DB.SelectContext(ctx, &rows, query, pq.Array(uuidStrings(ids))); err != nil {
		return nil, wrapDBErr("read template facts", err)
	}

	facts := make(map[uuid.UUID]*TemplateFacts, len(rows))
	for _, row := range rows {
		facts[row.ID] = row
	}
	return facts, nil
}

// InstanceSnapshots answers each known instance among ids as an item snapshot,
// a copy as it stands (FS-1GZGD A1): its template, own name, description,
// stats, rarity code, item level, derived required level, affixes and its
// template's unique effect text. The column list is the privacy rule, as for
// item summaries: no owner, source, status, location, listing or run is
// selected. Durability is the template's, so none. An unknown id is absent.
func (r *repository) InstanceSnapshots(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]*ItemSnapshot, error) {
	if len(ids) == 0 {
		return map[uuid.UUID]*ItemSnapshot{}, nil
	}

	query := `
	 SELECT ii.id, ii.template_id, ii.name, ii.description, ii.item_type,
	        ii.weapon_type, ii.armor_slot,
	        COALESCE(r.rarity_code, '') AS rarity,
	        ii.attack_power, ii.critical_rate,
	        ii.defense_rating, ii.magic_resistance,
	        ii.healing_amount, ii.mana_amount, ii.buff_duration,
	        ` + instanceLevelColumns + `,
	        u.effect_text AS unique_effect_text
	 FROM item_instances AS ii
	 JOIN item_templates AS t ON t.id = ii.template_id
	 ` + uniqueEffectJoin + `
	 LEFT JOIN item_rarities AS r ON r.id = ii.rarity_id
	 WHERE ii.id = ANY($1::uuid[])
	`

	var rows []struct {
		ID uuid.UUID `db:"id"`
		ItemSnapshot
	}
	if err := r.DB.SelectContext(ctx, &rows, query, pq.Array(uuidStrings(ids))); err != nil {
		return nil, wrapDBErr("read instance snapshots", err)
	}

	snapshots := make(map[uuid.UUID]*ItemSnapshot, len(rows))
	for i := range rows {
		snapshots[rows[i].ID] = &rows[i].ItemSnapshot
	}
	return snapshots, nil
}

func uuidStrings(ids []uuid.UUID) []string {
	out := make([]string, 0, len(ids))
	for _, id := range ids {
		out = append(out, id.String())
	}
	return out
}
