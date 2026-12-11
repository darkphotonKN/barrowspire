package types

import (
	"errors"
	"fmt"
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

/**
* Manages all message types for websocket connections.
**/

type Message struct {
	Action  string                 `json:"action"`
	Payload map[string]interface{} `json:"payload"`
	Error   *string                `json:"error,omitempty"`
}

/**
* Provides the abstraction for clients to interface with the websocket connections.
**/

type ClientPackage struct {
	Message Message
	Conn    *websocket.Conn

	// LoadoutChecked marks a message the message hub sent back to itself once
	// the sender's gear was read off its loop. Only the hub sets it; a client's
	// message is decoded into Message alone, so a client can never set it.
	LoadoutChecked bool
	PlayerID       uuid.UUID
}

type ProjectileState struct {
	EntityID       uuid.UUID `json:"entity_id"`
	ProjectileType string    `json:"projectile_type"`
	Position       Position  `json:"position"`
	Velocity       Velocity  `json:"velocity"`
}

// TrailState is a burning trail as the client draws it: the path dashed, from
// one end to the other, burning HalfWidth px either side, for Remaining more
// seconds. FS-4R9M9 §Requirements 56.
type TrailState struct {
	EntityID  uuid.UUID `json:"entity_id"`
	From      Position  `json:"from"`
	To        Position  `json:"to"`
	HalfWidth float64   `json:"half_width"`
	Remaining float64   `json:"remaining"`
}

// WorldType names which kind of world a session runs. The client is told which
// one it is in; it never infers it from the shape of a broadcast.
// Vocabulary: game-service/CONTEXT.md.
type WorldType string

const (
	// WorldTypeHub is the shared, long-lived world players occupy between runs.
	WorldTypeHub WorldType = "hub"
	// WorldTypeRun is a short-lived world built for one match.
	WorldTypeRun WorldType = "run"
	// WorldTypeField is a long-lived world shared like the hub, with no queue:
	// one channel of each field per pod, entered by a world switch from the hub
	// and never ended. FS-X2F2H §Requirements 1.
	WorldTypeField WorldType = "field"
)

// represents entire game state that client receives
type ClientGameState struct {
	SessionID     uuid.UUID           `json:"session_id"`
	WorldType     WorldType           `json:"world_type"`
	CurrentPlayer *CurrentPlayerState `json:"current_player"` // The recipient's player state
	OtherPlayers  []OtherPlayerState  `json:"other_players"`  // All other players
	Items         []uuid.UUID         `json:"items"`          // TODO: update with item entity converted into struct format
	Doors         []*DoorState        `json:"doors"`
	// Walls are the hub's, in every state. A run's travel in its floor map and
	// a field's in its world_entered, and the key is absent, hence the
	// pointer. FS-KE075 §F R34; FS-JMQ16 §G R30d, R30e.
	Walls        *[]*WallState      `json:"walls,omitempty"`
	Containers   []*ContainerState  `json:"containers"`
	EscapeDoor   []*EscapeDoorState `json:"escape_doors"`
	Equipment    *EquipmentState    `json:"equipment"`
	Switch       []*SwitchState     `json:"switches"`
	NPCs         []*NPCState        `json:"npcs"`
	Projectiles  []*ProjectileState `json:"projectiles"`
	EscapedCount int                `json:"escaped_count"`
	// Floor is a run's; the hub has no floors and omits it. The run's height
	// stays on the server. FS-F6F88 §Requirements 26, FS-M8CSE §A R5.
	Floor int `json:"floor,omitempty"`
	// Stairs are a run's, every tick, an empty list on the top floor; the hub
	// has none and omits the key, hence the pointer. FS-F6F88 §Requirements 27.
	Stairs *[]*StairsState `json:"stairs,omitempty"`
	// StairsDown are a run's, every tick: the way down to the kept floor
	// below, an empty list on a floor with none (the run's first); the hub
	// and a field omit the key, hence the pointer. Stairs stays the way up
	// only, so its empty list still marks the top floor. FS-2A6D8 §F R34.
	StairsDown *[]*StairsState `json:"stairs_down,omitempty"`
	// FloorChange is a run's floor-change count, one more at every floor
	// change up or down, by which the client tells a floor change from a late
	// frame; the hub has no floors and omits it. FS-2A6D8 §F R35.
	FloorChange int `json:"floor_change,omitempty"`
	// WayOut is the top floor's way out once its boss has fallen, sent whole
	// to every recipient, the dead and escaped included; absent before it
	// opens and anywhere else. Never folded into escape_doors. FS-R82P4 §D R17.
	WayOut *WayOutState `json:"way_out,omitempty"`
	// Monsters are a run's, every one each tick, corpses included; the hub has
	// none and omits the key. FS-77AB6 §Requirements 32.
	Monsters []*MonsterState `json:"monsters,omitempty"`
	// Trails are a run's live burning trails; with none burning, and always in
	// the hub, the key is absent. FS-4R9M9 §Requirements 56.
	Trails []*TrailState `json:"trails,omitempty"`
	// Gates are the hub's; a run has none and omits the key. FS-0XMCP
	// §Requirements 6.
	Gates []*GateState `json:"gates,omitempty"`
	// Tome is a tome run's tome while it lies on the current floor, cut by
	// distance as containers are; Altar is the altar on its floor, sent whole;
	// TomeCarried is set while the party carries the tome unburned. All are
	// absent anywhere else. FS-3103M §E R14.
	Tome        *TomeState  `json:"tome,omitempty"`
	Altar       *AltarState `json:"altar,omitempty"`
	TomeCarried bool        `json:"tome_carried,omitempty"`
	// BookEffects are a run's book effects on the floor (witchlights), cut
	// by distance on a dungeon floor; absent when none. FS-X2CMM §F R34.
	BookEffects []*BookEffectState `json:"book_effects,omitempty"`
	// Seal, SealPieces and Barriers are a sealed floor's, sent whole every
	// tick; absent in the hub, a field, on the top floor and on a floor of
	// buildings, which have none. FS-5FZ4J §I R46.
	Seal       *SealState        `json:"seal,omitempty"`
	SealPieces []*SealPieceState `json:"seal_pieces,omitempty"`
	Barriers   []*BarrierState   `json:"barriers,omitempty"`
	// Traps are a dungeon floor's detected traps, sent whole to every
	// member; an undetected one is sent to no one. FS-5FZ4J §D R30, §I R46.
	Traps []*TrapState `json:"traps,omitempty"`
	// Fountain is the floor's healing fountain and HallowedAltar the hallowed
	// altar on its floor once reachable, both sent whole; absent where there
	// is none. FS-5FZ4J §I R46.
	Fountain      *FountainState      `json:"fountain,omitempty"`
	HallowedAltar *HallowedAltarState `json:"hallowed_altar,omitempty"`
	// TransferAltar is the floor's Altar of Transferring Light, sent whole;
	// absent where there is none. FS-544VP §D R22.
	TransferAltar *TransferAltarState `json:"transfer_altar,omitempty"`
	// Merchant is the floor's wandering merchant and his wares, sent whole;
	// absent where there is none. FS-9JV5K §A R4.
	Merchant *MerchantState `json:"merchant,omitempty"`
	// EncounterNPCs are a run floor's encounter NPCs, cut by interest as
	// monsters are; absent in the hub, a field and on a floor without one.
	// FS-4EC7Z §F R22.
	EncounterNPCs []*EncounterNPCState `json:"encounter_npcs,omitempty"`
	// Cages are a run floor's Captives' cage, EncounterKeys its cage key while
	// it lies, both sent whole; CageKeyCarried is set while the party carries
	// the key. All absent where there are none. FS-4EC7Z §F R23.
	Cages          []*CageState         `json:"cages,omitempty"`
	EncounterKeys  []*EncounterKeyState `json:"encounter_keys,omitempty"`
	CageKeyCarried bool                 `json:"cage_key_carried,omitempty"`
	// ReliquaryKeyCarried is set while the party carries the floor's
	// reliquary key, absent otherwise; the key itself rides seal_pieces while
	// it lies. FS-9TR4A §E R32, R34.
	ReliquaryKeyCarried bool `json:"reliquary_key_carried,omitempty"`
	// DormantProps are a field's dormant slots' props, cut by nearness as
	// containers are; absent in the hub, a run and a field with none.
	// FS-THHST §E′ R23.
	DormantProps []*DormantPropState `json:"dormant_props,omitempty"`
}

// DormantPropState is a dormant slot's prop on the wire: its entity, its kind
// (`sarcophagus`), where it stands and whether its monster still lies in it.
// FS-THHST §E′ R23.
type DormantPropState struct {
	EntityID uuid.UUID `json:"entity_id"`
	Prop     string    `json:"prop"`
	Position Position  `json:"position"`
	Occupied bool      `json:"occupied"`
}

// CurrentPlayerState is the recipient's own player state: what every player
// shows, plus what only its owner is told. Another player carries a resource
// only for a recipient in their party (OtherPlayerState). FS-8AY7S
// §Requirements 17–18.
// A mercenary's parry fields sit inline beside the resource; for anyone else
// the embedded pointer is nil and the keys are absent. FS-MAMHR §Requirements 28.
type CurrentPlayerState struct {
	*PlayerState
	Resource *ResourceState `json:"resource,omitempty"`
	*ParryState
	// TimedOpen is the recipient's own timed open on a run's shut container;
	// absent when they have none. Nobody else is told it. FS-MQYEX
	// §Requirements 18–19.
	TimedOpen *TimedOpenState `json:"timed_open,omitempty"`
	// Contract is the delve's contract when the recipient took it; absent
	// for everyone else and when none was taken. FS-4EC7Z §F R25.
	Contract *ContractState `json:"contract,omitempty"`
	// AbilityCooldown is the recipient's right-click ability's cooldown, a
	// mercenary's the whiff lockout; absent only for a delver with no ability.
	// Never on another player. FS-Q18Q3 §A R1–R2, R6.
	AbilityCooldown *CooldownState `json:"ability_cooldown,omitempty"`
	// TreeAbilityCooldown is the recipient's tree ability's cooldown, a
	// mercenary's the cut's slot; absent while they do not hold it. Never on
	// another player. FS-Q18Q3 §A R4, R6.
	TreeAbilityCooldown *CooldownState `json:"tree_ability_cooldown,omitempty"`
	// RollCooldown is the recipient's roll cooldown, present only while it
	// runs. Never on another player. FS-7P736 §A R12.
	RollCooldown *CooldownState `json:"roll_cooldown,omitempty"`
	// PassiveState is the recipient's passive tree: the ranks their body holds
	// and the points they have left, in every world. Never on another player.
	// FS-8RZ51 §E R23.
	*PassiveState
	// RunCurrency is the recipient's pouch gold and gems, on every run state,
	// zeros present; absent in the hub and the fields. Never on another
	// player. FS-T60CR §A R2.
	RunCurrency *CurrencyState `json:"run_currency,omitempty"`
}

/**
* CurrencyPlunder is one recipient's currency_plunder: the taker's username,
* the recipient's own gold share (0 when they got none), the gem the source
* held ("diamond" or "fulgurite", the key absent when it held none), and
* whether the recipient is the taker. FS-T60CR §B R11.
**/
type CurrencyPlunder struct {
	Taker string
	Gold  int
	Gem   string
	Yours bool
}

// Payload is the message's payload as it goes on the wire.
func (p CurrencyPlunder) Payload() map[string]interface{} {
	payload := map[string]interface{}{"taker": p.Taker, "gold": p.Gold, "yours": p.Yours}
	if p.Gem != "" {
		payload["gem"] = p.Gem
	}
	return payload
}

// CurrencyState is a delver's run currency as its owner is told it: pouch
// gold and the gems carried, each 0 or more. FS-T60CR §A R1–R2.
type CurrencyState struct {
	Gold      int `json:"gold"`
	Diamonds  int `json:"diamonds"`
	Fulgurite int `json:"fulgurite"`
}

// PassiveState is a delver's passive tree as its owner is told it: Ranks by
// node id, nodes at rank 1 or more, {} when none; Points unspent from the
// body's current level, so a level-up in a run raises it at once. FS-8RZ51 R7,
// R23.
type PassiveState struct {
	Ranks  passivetree.Ranks `json:"passive_ranks"`
	Points int               `json:"passive_points"`
	// ResetPrice is what the Confessor asks to unlearn the whole tree, in
	// whole gold, worked out from Ranks, the ranks beside it in this frame:
	// in the HUB world alone, where a reset can happen; absent in a field and
	// a run. FS-8RZ51 §Change: A reset at the Confessor U23; §Change: Reset
	// price by points spent P5.
	ResetPrice *int64 `json:"passive_reset_price,omitempty"`
}

// OtherPlayerState is another player as one recipient is told them: what every
// player shows, never their bag or worn gear (FS-KE075 §I R51, ADR-0064),
// plus, when they are in the recipient's party, their class resource and a
// mercenary's parry fields, as their own HUD gets them. For anyone else both
// are nil and the JSON is the bare PublicPlayerState's.
// FS-CH21F §Requirements 1–4.
type OtherPlayerState struct {
	*PublicPlayerState
	Resource *ResourceState `json:"resource,omitempty"`
	*ParryState
}

type BackendGameState struct {
	SessionID uuid.UUID
	WorldType WorldType
	Players   map[uuid.UUID]*PlayerState
	// LeftBehind holds dead delvers whose body stayed on a floor the party has
	// left: each still sees their own state, nobody else sees the body
	LeftBehind map[uuid.UUID]*PlayerState
	// Escaped holds delvers who escaped the run: each still sees their own
	// state until the run ends, nobody else sees them
	Escaped map[uuid.UUID]*PlayerState
	// Resources is each delver's class resource, kept beside their state and
	// attached only to the frame their own client is sent
	Resources map[uuid.UUID]*ResourceState
	// Parries is each mercenary's parry stance, attached like Resources
	Parries map[uuid.UUID]*ParryState
	// TimedOpens is each delver's timed open, attached only to the frame
	// their own client is sent
	TimedOpens map[uuid.UUID]*TimedOpenState
	// AbilityCooldowns is each delver's right-click cooldown, attached only to
	// the frame their own client is sent
	AbilityCooldowns map[uuid.UUID]*CooldownState
	// TreeAbilityCooldowns is each delver's held tree ability's cooldown,
	// attached only to the frame their own client is sent
	TreeAbilityCooldowns map[uuid.UUID]*CooldownState
	// RollCooldowns is each delver's running roll cooldown, attached only to
	// the frame their own client is sent (FS-7P736 §A R12)
	RollCooldowns map[uuid.UUID]*CooldownState
	// Passives is each delver's passive tree, attached only to the frame their
	// own client is sent
	Passives map[uuid.UUID]*PassiveState
	// RunCurrencies is each delver's run currency in a run, attached only to
	// the frame their own client is sent; empty in the hub and the fields
	RunCurrencies map[uuid.UUID]*CurrencyState
	// PartyOf is the pod's party membership snapshot (player id → party id) as
	// this broadcast read it, once for all its recipients. Published immutable:
	// shared, never written. FS-CH21F §Requirements 5–6.
	PartyOf      map[uuid.UUID]uuid.UUID
	Items        []uuid.UUID
	Doors        []*DoorState
	Walls        []*WallState
	Containers   []*ContainerState
	EscapeDoor   []*EscapeDoorState
	Equipment    *EquipmentState
	Switch       []*SwitchState
	NPCs         []*NPCState
	Projectiles  []*ProjectileState
	EscapedCount int
	Floor        int
	Stairs       []*StairsState
	// StairsDown and FloorChange are a run's (FS-2A6D8 §F R34-R35)
	StairsDown  []*StairsState
	FloorChange int
	Monsters    []*MonsterState
	Trails      []*TrailState
	Gates       []*GateState
	// WayOut is the top floor's way out once open (FS-R82P4 §D R17)
	WayOut *WayOutState
	// Tome, Altar and TomeCarried are a tome run's (FS-3103M §E R14)
	Tome        *TomeState
	Altar       *AltarState
	TomeCarried bool
	// BookEffects are the floor's book effects (FS-X2CMM §F R34)
	BookEffects []*BookEffectState
	// Seal, SealPieces and Barriers are a sealed floor's (FS-5FZ4J §I R46)
	Seal       *SealState
	SealPieces []*SealPieceState
	Barriers   []*BarrierState
	// Traps are a dungeon floor's detected traps (FS-5FZ4J §I R46)
	Traps []*TrapState
	// Fountain and HallowedAltar are a floor's respites (FS-5FZ4J §I R46)
	Fountain      *FountainState
	HallowedAltar *HallowedAltarState
	// TransferAltar is the floor's Altar of Transferring Light (FS-544VP §D R22)
	TransferAltar *TransferAltarState
	// Merchant is the floor's wandering merchant (FS-9JV5K §A R4)
	Merchant *MerchantState
	// EncounterNPCs are the floor's encounter NPCs (FS-4EC7Z §F R22)
	EncounterNPCs []*EncounterNPCState
	// Cages, EncounterKeys and CageKeyCarried are the floor's Captives' cage
	// and key (FS-4EC7Z §F R23)
	Cages          []*CageState
	EncounterKeys  []*EncounterKeyState
	CageKeyCarried bool
	// ReliquaryKeyCarried is whether the party carries the floor's reliquary
	// key (FS-9TR4A §E R34)
	ReliquaryKeyCarried bool
	// DormantProps are a field's dormant slots' props (FS-THHST §E′ R23)
	DormantProps []*DormantPropState
	// Contract is the delve's contract and ContractTaker the member who took
	// it, told to them alone; nil before one is taken (FS-4EC7Z §F R25)
	Contract      *ContractState
	ContractTaker uuid.UUID
	// CellSize is the edge of the cell grid the floor is built on, from its
	// FloorComponent: above 0 on a dungeon floor, whose monsters and
	// containers are cut per recipient by distance. FS-KE075 §G R36.
	CellSize float64
	// InPlay is where each living, in-play delver's body stands: the interest
	// centres a dungeon floor's cut is measured from. FS-KE075 §G R37.
	InPlay map[uuid.UUID]Position
}

// ErrInvalidPayload marks a client payload that cannot be parsed. The payload
// arrives as map[string]interface{} straight off the socket, so every field read
// is a type assertion on client-controlled data.
var ErrInvalidPayload = errors.New("invalid payload")

// requireString reads a required string field. It never panics: a missing key
// yields a nil interface, and the single-value assertion form would take the
// process down with it.
func (m *Message) requireString(key string) (string, error) {
	value, ok := m.Payload[key].(string)
	if !ok {
		return "", fmt.Errorf("field %q is missing or not a string: %w", key, ErrInvalidPayload)
	}
	return value, nil
}

// optionalCurrencyPart reads an interact's optional currency field: absent
// is no take, and anything but "gold" or "gem" is refused.
func (m *Message) optionalCurrencyPart() (CurrencyPart, error) {
	raw, sent := m.Payload["currency"]
	if !sent {
		return "", nil
	}
	part, _ := raw.(string)
	if CurrencyPart(part) != CurrencyPartGold && CurrencyPart(part) != CurrencyPartGem {
		return "", fmt.Errorf("field \"currency\" is %v, neither gold nor gem: %w", raw, ErrInvalidPayload)
	}
	return CurrencyPart(part), nil
}

// optionalUUID reads an optional id field: absent is uuid.Nil, and anything
// but an id is refused.
func (m *Message) optionalUUID(key string) (uuid.UUID, error) {
	raw, sent := m.Payload[key]
	if !sent {
		return uuid.Nil, nil
	}
	text, _ := raw.(string)
	id, err := uuid.Parse(text)
	if err != nil {
		return uuid.Nil, fmt.Errorf("field %q is %v, not an id: %w", key, raw, ErrInvalidPayload)
	}
	return id, nil
}

// requireBool reads a required true-or-false field.
func (m *Message) requireBool(key string) (bool, error) {
	value, ok := m.Payload[key].(bool)
	if !ok {
		return false, fmt.Errorf("field %q is missing or not a boolean: %w", key, ErrInvalidPayload)
	}
	return value, nil
}

// requireFloat reads a required number field. JSON numbers decode to float64.
func (m *Message) requireFloat(key string) (float64, error) {
	value, ok := m.Payload[key].(float64)
	if !ok {
		return 0, fmt.Errorf("field %q is missing or not a number: %w", key, ErrInvalidPayload)
	}
	return value, nil
}

// ParsePayload reads an in-world action's own fields. It reads neither who
// sent it nor which world it is for: the server routes on the player's own
// CurrentGameSessionId (FS-29KSH §Requirements 16) and acts for the player the
// message hub stamped on the package (R37). A player_id a client still sends is
// never read (R38).
func (m *Message) ParsePayload() (interface{}, error) {
	action := constants.Action(m.Action)

	switch action {
	case constants.ActionMove:
		vx, err := m.requireFloat("vx")
		if err != nil {
			return nil, fmt.Errorf("parsing move payload: %w", err)
		}
		vy, err := m.requireFloat("vy")
		if err != nil {
			return nil, fmt.Errorf("parsing move payload: %w", err)
		}

		parsedPayload := PlayerSessionMovePayload{
			Vx: vx,
			Vy: vy,
		}

		slog.Debug("payload of action move", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionInteract:
		entityID, err := m.requireString("entity_id")
		if err != nil {
			return nil, fmt.Errorf("parsing interact payload: %w", err)
		}

		// a take of the container's held gold or gem names it (FS-T60CR §B R8)
		currency, err := m.optionalCurrencyPart()
		if err != nil {
			return nil, fmt.Errorf("parsing interact payload: %w", err)
		}

		// an offering at the Altar of Transferring Light names the item sent
		// home (FS-544VP §B R10)
		itemID, err := m.optionalUUID("item_id")
		if err != nil {
			return nil, fmt.Errorf("parsing interact payload: %w", err)
		}

		parsedPayload := PlayerSessionInteractPayload{
			EntityID: entityID,
			Currency: currency,
			ItemID:   itemID,
		}

		slog.Debug("payload of action interact", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionAttack:
		enemyEntityID, err := m.requireString("enemy_entity_id")
		if err != nil {
			return nil, fmt.Errorf("parsing attack payload: %w", err)
		}

		parsedPayload := PlayerSectionAttackPayload{
			EnemyEntityID: enemyEntityID,
		}

		slog.Debug("payload of action attack", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionEquip, constants.ActionUnequip:
		itemEntityID, err := m.requireString("item_entity_id")
		if err != nil {
			return nil, fmt.Errorf("parsing equip / unequip payload: %w", err)
		}

		parsedPayload := PlayerEquipPayload{
			ItemEntityID: itemEntityID,
		}

		slog.Debug("payload of action equip / unequip", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionUseItem:
		// FS-9JV5K §D R17: the bag item to use
		itemEntityID, err := m.requireString("item_entity_id")
		if err != nil {
			return nil, fmt.Errorf("parsing use_item payload: %w", err)
		}

		parsedPayload := PlayerUseItemPayload{
			ItemEntityID: itemEntityID,
		}

		slog.Debug("payload of action use_item", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionDestroyItem:
		// FS-DQ0VV §E R32: the bag item to destroy
		itemEntityID, err := m.requireString("item_entity_id")
		if err != nil {
			return nil, fmt.Errorf("parsing destroy_item payload: %w", err)
		}

		parsedPayload := PlayerDestroyItemPayload{
			ItemEntityID: itemEntityID,
		}

		slog.Debug("payload of action destroy_item", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionBuy:
		// FS-9JV5K §B R5: the merchant and the ware
		merchantID, err := m.requireString("merchant_id")
		if err != nil {
			return nil, fmt.Errorf("parsing buy payload: %w", err)
		}
		ware, err := m.requireString("ware")
		if err != nil {
			return nil, fmt.Errorf("parsing buy payload: %w", err)
		}

		return PlayerBuyPayload{MerchantID: merchantID, Ware: ware}, nil

	case constants.ActionCastSkill:
		// Skill fields stay optional, as they were before: SkillSystem is a stub
		// and nothing consumes them yet.
		skillID, _ := m.Payload["skill_id"].(string)
		targetX, _ := m.Payload["target_x"].(float64)
		targetY, _ := m.Payload["target_y"].(float64)
		// a page aimed at an ally or an interactable names it (FS-X2CMM §C R13)
		targetID, _ := m.Payload["target_id"].(string)

		parsedPayload := PlayerCastSkillPayload{
			SkillID:  skillID,
			TargetX:  targetX,
			TargetY:  targetY,
			TargetID: targetID,
		}

		slog.Debug("payload of action cast_skill", "payload", parsedPayload)

		return parsedPayload, nil

	case constants.ActionRoll:
		// FS-7P736 §A R2: the heading alone. A missing one reads as zero and
		// is refused on the tick, silently (R6), so a roll is never answered.
		dirX, _ := m.Payload["dir_x"].(float64)
		dirY, _ := m.Payload["dir_y"].(float64)
		return PlayerRollPayload{DirX: dirX, DirY: dirY}, nil
	case constants.ActionTalkToNPC:
		// FS-VHYYH §B R14: the NPC id alone; a report naming none is dropped
		npcID, err := m.requireString("npc_id")
		if err != nil {
			return nil, fmt.Errorf("parsing talk_to_npc payload: %w", err)
		}
		return PlayerTalkToNPCPayload{NPCID: npcID}, nil
	case constants.ActionNPCConversation:
		// FS-29KSH § Change: A resident stops while a player talks to them,
		// R42: the NPC id and open or closed, nothing else
		npcID, err := m.requireString("npc_id")
		if err != nil {
			return nil, fmt.Errorf("parsing npc_conversation payload: %w", err)
		}
		if npcID == "" || len(npcID) > MaxNPCIDLength {
			return nil, fmt.Errorf("parsing npc_conversation payload: npc_id is empty or longer than %d: %w", MaxNPCIDLength, ErrInvalidPayload)
		}
		open, err := m.requireBool("open")
		if err != nil {
			return nil, fmt.Errorf("parsing npc_conversation payload: %w", err)
		}
		return PlayerNPCConversationPayload{NPCID: npcID, Open: open}, nil
	default:
		return nil, fmt.Errorf("no matching action %q: %w", m.Action, ErrInvalidPayload)
	}
}

/**
* Payloads for players in ongoing games. None names its sender: that is the
* package's PlayerID, stamped by the message hub (ADR-0079).
**/
type PlayerSessionMovePayload struct {
	Vx float64 `json:"vx"`
	Vy float64 `json:"vy"`
}

type PlayerSessionInteractPayload struct {
	EntityID string `json:"entity_id"`
	// Currency, when set, makes the interact a take of that part of the
	// container's held currency in place of its open (FS-T60CR §B R8).
	Currency CurrencyPart `json:"currency,omitempty"`
	// ItemID, when set, is the bag item an interact on the Altar of
	// Transferring Light offers to send home (FS-544VP §B R10); uuid.Nil
	// names none.
	ItemID uuid.UUID `json:"item_id,omitzero"`
}

// CurrencyPart is which of a container's held currency a take takes: its gold
// or its one gem, each taken by its own click. FS-T60CR §B R8.
type CurrencyPart string

const (
	CurrencyPartGold CurrencyPart = "gold"
	CurrencyPartGem  CurrencyPart = "gem"
)

type PlayerSectionAttackPayload struct {
	EnemyEntityID string `json:"enemy_entity_id"`
}

type PlayerEquipPayload struct {
	ItemEntityID string `json:"item_entity_id"`
}

// PlayerBuyPayload names the merchant bought from and the ware. FS-9JV5K §B R5.
type PlayerBuyPayload struct {
	MerchantID string `json:"merchant_id"`
	Ware       string `json:"ware"`
}

// PlayerUseItemPayload names the bag item to use. FS-9JV5K §D R17.
type PlayerUseItemPayload struct {
	ItemEntityID string `json:"item_entity_id"`
}

// PlayerDestroyItemPayload names the bag item to destroy. FS-DQ0VV §E R32.
type PlayerDestroyItemPayload struct {
	ItemEntityID string `json:"item_entity_id"`
}

// PlayerRollPayload is a roll's heading, as the client chose it; the server
// normalises it. FS-7P736 §A R2.
type PlayerRollPayload struct {
	DirX float64 `json:"dir_x"`
	DirY float64 `json:"dir_y"`
}

// PlayerTalkToNPCPayload is a report that the player opened the dialogue of
// the NPC with this NPC id (FS-VHYYH §B R14).
type PlayerTalkToNPCPayload struct {
	NPCID string `json:"npc_id"`
}

// MaxNPCIDLength is the longest NPC id a client message may name. Every NPC
// id is a short literal in the map data; a longer one names nobody.
const MaxNPCIDLength = 64

// PlayerNPCConversationPayload is the player saying that the dialogue card of
// the NPC with this NPC id opened (Open) or closed. FS-29KSH § Change: A
// resident stops while a player talks to them, R42.
type PlayerNPCConversationPayload struct {
	NPCID string `json:"npc_id"`
	Open  bool   `json:"open"`
}

type PlayerCastSkillPayload struct {
	SkillID string  `json:"skill_id"`
	TargetX float64 `json:"target_x"`
	TargetY float64 `json:"target_y"`
	// TargetID is the entity an ally or interactable page is aimed at, by its
	// entity id; an ally may be named by its player id ("id") instead, the
	// caster's own for self. Empty for every other cast. FS-X2CMM §C R13,
	// R15, §F R35.
	TargetID string `json:"target_id,omitempty"`
}
