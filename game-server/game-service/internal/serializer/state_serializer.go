package serializer

import (
	"context"
	"math"
	"slices"
	"sync"

	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/common/progression"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* The state serializer struct is in charge of serializing all complex game
* state in the form of entity and components into client consumable state.
**/
type StateSerializer struct {
	em               *ecs.EntityManager
	parties          PartyMembership
	backendStatePool *sync.Pool
	// a reset's price for the ranks held; nil is passivetree.ResetPrice
	resetPrice func(held passivetree.Ranks) int64
}

/**
* PricingResets has the serializer tell a HUB world delver the reset's price
* from price, the function the server checks a reset with, for the body's
* ranks (systems.PassiveRanks), the ranks the same frame sends, so the price
* on the wire is the price checked. Unset, it is passivetree.ResetPrice. Set
* before the world serializes its first frame. FS-8RZ51 §Change: A reset at
* the Confessor U23; §Change: Reset price by points spent P4, P5.
**/
func (s *StateSerializer) PricingResets(price func(held passivetree.Ranks) int64) *StateSerializer {
	s.resetPrice = price
	return s
}

// resetPriceOf is the reset's price for held, from the function given, or
// passivetree.ResetPrice.
func (s *StateSerializer) resetPriceOf(held passivetree.Ranks) int64 {
	if s.resetPrice == nil {
		return passivetree.ResetPrice(held)
	}
	return s.resetPrice(held)
}

// PartyMembership is the pod's party membership as last published: which
// party each player is in, player id → party id. The map handed back is never
// written by anyone, so a world's goroutine may read it while the hub's loop
// publishes the next one; nil means no one is in a party. FS-CH21F §Requirements 5–6.
type PartyMembership interface {
	Snapshot() map[uuid.UUID]uuid.UUID
}

// NewStateSerializer builds a world's serializer. parties tells it who is in
// whose party, so a recipient's teammates carry their resource; nil, no one is.
func NewStateSerializer(em *ecs.EntityManager, parties PartyMembership) *StateSerializer {
	return &StateSerializer{em: em, parties: parties, backendStatePool: &sync.Pool{
		New: func() interface{} {
			return &types.BackendGameState{
				Players:              make(map[uuid.UUID]*types.PlayerState),
				LeftBehind:           make(map[uuid.UUID]*types.PlayerState),
				Escaped:              make(map[uuid.UUID]*types.PlayerState),
				Resources:            make(map[uuid.UUID]*types.ResourceState),
				Parries:              make(map[uuid.UUID]*types.ParryState),
				TimedOpens:           make(map[uuid.UUID]*types.TimedOpenState),
				AbilityCooldowns:     make(map[uuid.UUID]*types.CooldownState),
				TreeAbilityCooldowns: make(map[uuid.UUID]*types.CooldownState),
				RollCooldowns:        make(map[uuid.UUID]*types.CooldownState),
				Passives:             make(map[uuid.UUID]*types.PassiveState),
				RunCurrencies:        make(map[uuid.UUID]*types.CurrencyState),
				InPlay:               make(map[uuid.UUID]types.Position),
				Items:                make([]uuid.UUID, 0),
				Doors:                make([]*types.DoorState, 0),
				Walls:                make([]*types.WallState, 0),
				Containers:           make([]*types.ContainerState, 0),
				EscapeDoor:           make([]*types.EscapeDoorState, 0),
				Switch:               make([]*types.SwitchState, 0),
				Stairs:               make([]*types.StairsState, 0),
				StairsDown:           make([]*types.StairsState, 0),
				Monsters:             make([]*types.MonsterState, 0),
			}
		},
	}}
}

func (s *StateSerializer) SerializeBackendState(ctx context.Context, sessionID uuid.UUID, worldType types.WorldType, entities []*ecs.Entity) (*types.BackendGameState, error) {
	backendState := s.backendStatePool.Get().(*types.BackendGameState)
	s.RestBackendStatePool(backendState)
	backendState.SessionID = sessionID
	backendState.WorldType = worldType
	// read once, so every recipient of this broadcast sees one version
	if s.parties != nil {
		backendState.PartyOf = s.parties.Snapshot()
	}

	// a tome run's plan, on the run-level entity (FS-3103M §B R7)
	var plan *components.TomePlanComponent
	// a sealed floor's seals (FS-5FZ4J §I R46)
	var seals []*components.SealComponent

	for _, entity := range entities {
		// what the party has not seen, and what a shut secret door hides,
		// is sent to no one (FS-5FZ4J §F R37-R38, §D R30)
		if unseen(entity) {
			continue
		}

		// --- Floor (run-level entity; a hub has none) ---
		if fc, hasFloor := entity.GetComponent(ecs.ComponentTypeFloor); hasFloor {
			floor := fc.(*components.FloorComponent)
			backendState.Floor = floor.Depth
			backendState.FloorChange = floor.FloorChange
			backendState.CellSize = floor.CellSize
		}
		if pc, hasPlan := entity.GetComponent(ecs.ComponentTypeTomePlan); hasPlan {
			plan = pc.(*components.TomePlanComponent)
		}
		// the delve's contract, on the run-level entity (FS-4EC7Z §F R25)
		if cc, hasContract := entity.GetComponent(ecs.ComponentTypeContract); hasContract {
			contract := cc.(*components.ContractComponent)
			backendState.Contract = &types.ContractState{State: string(contract.State), Heading: contract.Heading}
			backendState.ContractTaker = contract.Taker
		}

		// --- A sealed floor's seals, pieces and barriers (FS-5FZ4J §I R46) ---
		if sc, isSeal := entity.GetComponent(ecs.ComponentTypeSeal); isSeal {
			seals = append(seals, sc.(*components.SealComponent))
			continue
		}
		if pc, isPiece := entity.GetComponent(ecs.ComponentTypeSealPiece); isPiece {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				backendState.SealPieces = append(backendState.SealPieces, sealPieceState(entity.ID, pc.(*components.SealPieceComponent), tc.(*components.TransformComponent)))
			}
			continue
		}
		// a lore piece, a mural or a shrine, rides with the seal's pieces
		// though it is none of them (FS-5FZ4J §I R46)
		if lc, isLore := entity.GetComponent(ecs.ComponentTypeLorePiece); isLore {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				backendState.SealPieces = append(backendState.SealPieces, lorePieceState(entity.ID, lc.(*components.LorePieceComponent), tc.(*components.TransformComponent)))
			}
			continue
		}
		// a field's dormant slot's prop, occupied or not (FS-THHST §E′ R23)
		if dc, isProp := entity.GetComponent(ecs.ComponentTypeDormantProp); isProp {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				backendState.DormantProps = append(backendState.DormantProps, dormantPropState(entity.ID, dc.(*components.DormantPropComponent), tc.(*components.TransformComponent)))
			}
			continue
		}
		// a challenge room's pieces ride with the seal's too, and the party
		// carrying its key is the floor's (FS-9TR4A §E R32, R34)
		if pc, isPiece := entity.GetComponent(ecs.ComponentTypeChallengePiece); isPiece {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				backendState.SealPieces = append(backendState.SealPieces, challengePieceState(entity.ID, pc.(*components.ChallengePieceComponent), tc.(*components.TransformComponent)))
			}
			continue
		}
		if cc, isChallenge := entity.GetComponent(ecs.ComponentTypeChallenge); isChallenge {
			challenge := cc.(*components.ChallengeComponent)
			backendState.ReliquaryKeyCarried = backendState.ReliquaryKeyCarried ||
				(challenge.Kind == components.ChallengeReliquary && challenge.KeyCarried)
			continue
		}
		if bc, isBarrier := entity.GetComponent(ecs.ComponentTypeBarrier); isBarrier {
			backendState.Barriers = append(backendState.Barriers, barrierState(entity, bc.(*components.BarrierComponent)))
			continue
		}
		if tc, isTrap := entity.GetComponent(ecs.ComponentTypeTrap); isTrap {
			backendState.Traps = append(backendState.Traps, trapState(entity, tc.(*components.TrapComponent)))
			continue
		}

		// --- A floor's respites (FS-5FZ4J §I R46); a hidden altar is unseen
		// until its room opens ---
		if fc, isFountain := entity.GetComponent(ecs.ComponentTypeFountain); isFountain {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				at := tc.(*components.TransformComponent)
				backendState.Fountain = &types.FountainState{
					EntityID: entity.ID,
					Position: &types.Position{X: at.X, Y: at.Y},
					Dry:      fc.(*components.FountainComponent).Dry,
				}
			}
			continue
		}
		if hc, isHallowed := entity.GetComponent(ecs.ComponentTypeHallowedAltar); isHallowed {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				at := tc.(*components.TransformComponent)
				backendState.HallowedAltar = &types.HallowedAltarState{
					EntityID: entity.ID,
					Position: &types.Position{X: at.X, Y: at.Y},
					Prayed:   hc.(*components.HallowedAltarComponent).Prayed,
				}
			}
			continue
		}
		// --- The Altar of Transferring Light (FS-544VP §D R22) ---
		if entity.HasComponent(ecs.ComponentTypeTransferAltar) {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				at := tc.(*components.TransformComponent)
				backendState.TransferAltar = &types.TransferAltarState{
					EntityID: entity.ID,
					Position: &types.Position{X: at.X, Y: at.Y},
				}
			}
			continue
		}

		// --- The wandering merchant and his wares (FS-9JV5K §A R4) ---
		if mc, isMerchant := entity.GetComponent(ecs.ComponentTypeMerchant); isMerchant {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				backendState.Merchant = merchantState(entity.ID, mc.(*components.MerchantComponent), tc.(*components.TransformComponent))
			}
			continue
		}

		// --- The Captives' cage, its key and whether the party carries it
		// (FS-4EC7Z §F R23) ---
		if cc, isCaptives := entity.GetComponent(ecs.ComponentTypeCaptives); isCaptives {
			backendState.CageKeyCarried = backendState.CageKeyCarried || cc.(*components.CaptivesComponent).KeyCarried
			continue
		}
		if cc, isCage := entity.GetComponent(ecs.ComponentTypeCage); isCage {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				at := tc.(*components.TransformComponent)
				backendState.Cages = append(backendState.Cages, &types.CageState{
					EntityID: entity.ID,
					Position: types.Position{X: at.X, Y: at.Y},
					Open:     cc.(*components.CageComponent).Open,
				})
			}
			continue
		}
		if entity.HasComponent(ecs.ComponentTypeCageKey) {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				at := tc.(*components.TransformComponent)
				backendState.EncounterKeys = append(backendState.EncounterKeys, &types.EncounterKeyState{
					EntityID: entity.ID,
					Position: types.Position{X: at.X, Y: at.Y},
				})
			}
			continue
		}

		// --- A floor's encounter NPCs (FS-4EC7Z §F R22) ---
		if nc, isNPC := entity.GetComponent(ecs.ComponentTypeEncounterNPC); isNPC {
			backendState.EncounterNPCs = append(backendState.EncounterNPCs, encounterNPCState(entity, nc.(*components.EncounterNPCComponent)))
			continue
		}

		// --- Player ---
		pc, isPlayer := entity.GetComponent(ecs.ComponentTypePlayer)

		if isPlayer {
			// -- get all player components --
			player := pc.(*components.PlayerComponent)
			tc, _ := entity.GetComponent(ecs.ComponentTypeTransform)
			transform := tc.(*components.TransformComponent)
			vc, _ := entity.GetComponent(ecs.ComponentTypeVelocity)
			velocity := vc.(*components.VelocityComponent)
			// get player's inventory
			inventory := []*types.ItemState{}
			itemIDListC, _ := entity.GetComponent(ecs.ComponentTypeItemIDList)
			itemIDList := itemIDListC.(*components.ItemIDListComponent)

			equipmentC, ok := entity.GetComponent(ecs.ComponentTypeEquipment)
			equipmentState := &types.EquipmentState{}
			if ok {
				equipment, _ := equipmentC.(*components.EquipmentComponent)

				loadoutEntityIDs := map[string]*uuid.UUID{
					"Weapon":      equipment.WeaponSlot,
					"Head":        equipment.HeadSlot,
					"Chest":       equipment.ChestSlot,
					"Legs":        equipment.LegsSlot,
					"Gloves":      equipment.GlovesSlot,
					"Ring1":       equipment.Ring1Slot,
					"Ring2":       equipment.Ring2Slot,
					"Consumable1": equipment.Consumable1,
					"Consumable2": equipment.Consumable2,
					"Consumable3": equipment.Consumable3,
				}

				loadouts := map[string]*types.ItemState{}

				for key, loadoutID := range loadoutEntityIDs {
					if loadoutID == nil {
						continue
					}
					itemEntity, exists := s.em.GetEntity(*loadoutID)
					if !exists {
						continue
					}
					itemC, ok := itemEntity.GetComponent(ecs.ComponentTypeItem)
					if !ok {
						continue
					}
					item := itemC.(*components.ItemComponent)

					itemState := s.getItemState(item.TemplateID, *loadoutID, item)
					itemState.Quantity = 1
					loadouts[key] = itemState

				}
				equipmentState = &types.EquipmentState{
					Weapon:      loadouts["Weapon"],
					Head:        loadouts["Head"],
					Chest:       loadouts["Chest"],
					Gloves:      loadouts["Gloves"],
					Legs:        loadouts["Legs"],
					Ring1:       loadouts["Ring1"],
					Ring2:       loadouts["Ring2"],
					Consumable1: loadouts["Consumable1"],
					Consumable2: loadouts["Consumable2"],
					Consumable3: loadouts["Consumable3"],
				}

			}

			for _, itemID := range itemIDList.ItemIDs {
				itemEntity, exists := s.em.GetEntity(itemID)
				if exists {
					itemC, _ := itemEntity.GetComponent(ecs.ComponentTypeItem)
					item := itemC.(*components.ItemComponent)

					itemState := s.getItemState(item.TemplateID, itemID, item)

					inventory = append(inventory, itemState)
				}
			}
			curHP, maxHP := 100, 100
			if healthC, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
				h := healthC.(*components.HealthComponent)
				curHP = h.CurrentHealth
				maxHP = h.MaxHealth
			}

			if resource := resourceState(entity); resource != nil {
				backendState.Resources[player.MemberID] = resource
			}
			if parry := parryState(entity); parry != nil {
				backendState.Parries[player.MemberID] = parry
			}
			if timedOpen := timedOpenState(entity); timedOpen != nil {
				backendState.TimedOpens[player.MemberID] = timedOpen
			}
			if cooldown := cooldownState(systems.AbilityCooldown(entity)); cooldown != nil {
				backendState.AbilityCooldowns[player.MemberID] = cooldown
			}
			if cooldown := cooldownState(systems.TreeAbilityCooldown(entity)); cooldown != nil {
				backendState.TreeAbilityCooldowns[player.MemberID] = cooldown
			}
			// the roll cooldown only while it runs (FS-7P736 §A R12)
			if cooldown, running := systems.RollCooldown(entity); running {
				backendState.RollCooldowns[player.MemberID] = &types.CooldownState{Remaining: cooldown.Remaining, Total: cooldown.Total}
			}

			level, experience := systems.Level(entity), int64(0)
			if statsC, ok := entity.GetComponent(ecs.ComponentTypeStats); ok {
				experience = int64(statsC.(*components.StatsComponent).Experience)
			}
			backendState.Passives[player.MemberID] = s.passiveState(entity, level, worldType)
			// run currency is a run's alone (FS-T60CR §A R2)
			if worldType == types.WorldTypeRun {
				backendState.RunCurrencies[player.MemberID] = runCurrencyState(entity)
			}

			playerState := &types.PlayerState{
				PublicPlayerState: types.PublicPlayerState{
					ID:       player.MemberID,
					EntityID: entity.ID,
					Username: player.Username,
					Class:    player.Class,
					Position: &types.Position{
						X: transform.X,
						Y: transform.Y,
					},
					Direction: &types.PlayerDirection{
						VX:    velocity.VX,
						VY:    velocity.VY,
						Speed: velocity.Speed,
					},
					Escape:         player.Escape,
					CurrentHealth:  curHP,
					MaxHealth:      maxHP,
					Level:          level,
					Experience:     experience,
					LevelFloor:     progression.LevelFloor(int32(level)),
					Specialization: systems.Specialization(entity),
				},
				Inventory: inventory,
				Equipment: equipmentState,
			}
			setBook(playerState, entity, worldType)
			if next, ok := progression.NextLevelAt(int32(level)); ok {
				playerState.NextLevelAt = &next
			}
			// a delver's poison, public (FS-5FZ4J §I R47)
			if left, poisoned := systems.PoisonedFor(entity); poisoned {
				playerState.PoisonedFor = left
			}
			// and their Blessing (FS-5FZ4J §I R47)
			playerState.Blessed = systems.Blessed(entity)
			// and whether they have sent a find home (FS-544VP §D R22)
			playerState.SentHome = entity.HasComponent(ecs.ComponentTypeSentHome)
			// and their Contract Settled (FS-4EC7Z §F R25)
			playerState.ContractSettled = systems.ContractSettled(entity)
			// and their roll in flight, public (FS-7P736 §A R12)
			if dirX, dirY, rolling := systems.RollHeading(entity); rolling {
				playerState.Roll = &types.RollState{DirX: dirX, DirY: dirY}
			}
			// and the character's race, gender and appearance, public; none
			// of the three without a race (FS-KHVYR §E R23)
			if player.Race != "" {
				appearance := player.Appearance
				playerState.Race, playerState.Gender, playerState.Appearance = player.Race, player.Gender, &appearance
			}

			// a body in play is a centre of interest (FS-KE075 §G R37)
			if systems.InPlay(entity) {
				backendState.InPlay[player.MemberID] = types.Position{X: transform.X, Y: transform.Y}
			}

			switch {
			// an escaped delver has left the barrow, so only they see
			// themselves until the run ends (FS-QPDKN §Requirements 24)
			case player.Escape:
				backendState.EscapedCount++
				backendState.Escaped[player.MemberID] = playerState
			// a dead delver left on another floor is not on this one, so only
			// they see themselves (FS-F6F88 §Requirements 15)
			case player.LeftBehind:
				backendState.LeftBehind[player.MemberID] = playerState
			default:
				backendState.Players[player.MemberID] = playerState
			}
		}

		// --- Interactables ---

		// -- Doors --
		doorC, isDoor := entity.GetComponent(ecs.ComponentTypeDoor)
		if isDoor {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			if hasTransform {
				transform := tc.(*components.TransformComponent)
				door := doorC.(*components.DoorComponent)

				isOpen := false
				openableC, hasOpenable := entity.GetComponent(ecs.ComponentTypeOpenable)
				if hasOpenable {
					openable := openableC.(*components.OpenableComponent)
					isOpen = openable.IsOpen
				}

				doorState := &types.DoorState{
					EntityID: entity.ID,
					Position: &types.Position{
						X: transform.X,
						Y: transform.Y,
					},
					Width:  door.Width,
					Height: door.Height,
					IsOpen: isOpen,
				}
				backendState.Doors = append(backendState.Doors, doorState)
			}
		}

		// -- Escape Doors --
		_, isEscapeDoor := entity.GetComponent(ecs.ComponentTypeEscapeDoor)
		if isEscapeDoor {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			if !hasTransform {
				continue
			}
			transform := tc.(*components.TransformComponent)

			isOpen := false
			openableC, hasOpenable := entity.GetComponent(ecs.ComponentTypeOpenable)
			if hasOpenable {
				openable := openableC.(*components.OpenableComponent)
				isOpen = openable.IsOpen
			}

			isLocked := true
			lockableC, hasLockable := entity.GetComponent(ecs.ComponentTypeLockable)
			if hasLockable {
				lockable := lockableC.(*components.LockableComponents)
				isLocked = lockable.IsLocked
			}

			escapeDoorState := &types.EscapeDoorState{
				EntityID: entity.ID,
				Position: &types.Position{
					X: transform.X,
					Y: transform.Y,
				},
				IsOpen:   isOpen,
				IsLocked: isLocked,
			}
			backendState.EscapeDoor = append(backendState.EscapeDoor, escapeDoorState)
		}

		// -- Switches --
		switchComp, isSwitch := entity.GetComponent(ecs.ComponentTypeSwitch)
		if isSwitch {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			if !hasTransform {
				continue
			}
			transform := tc.(*components.TransformComponent)
			switchComponent := switchComp.(*components.SwitchComponent)

			switchState := &types.SwitchState{
				EntityID: entity.ID,
				Position: &types.Position{
					X: transform.X,
					Y: transform.Y,
				},
				SwitchID:    switchComponent.SwitchID,
				IsActivated: switchComponent.IsActivated,
			}
			backendState.Switch = append(backendState.Switch, switchState)
		}

		// -- Stairs (a run's: up below the top floor, down above the first) --
		if sc, isStairs := entity.GetComponent(ecs.ComponentTypeStairs); isStairs {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				transform := tc.(*components.TransformComponent)
				stairs := &types.StairsState{
					EntityID: entity.ID,
					Position: &types.Position{X: transform.X, Y: transform.Y},
				}
				if sc.(*components.StairsComponent).Direction == components.StairsDown {
					backendState.StairsDown = append(backendState.StairsDown, stairs)
				} else {
					backendState.Stairs = append(backendState.Stairs, stairs)
				}
			}
			continue
		}

		// -- The way out at the top floor's fallen boss (FS-R82P4 §D R17) --
		if entity.HasComponent(ecs.ComponentTypeWayOut) {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				transform := tc.(*components.TransformComponent)
				backendState.WayOut = &types.WayOutState{
					EntityID: entity.ID,
					Position: &types.Position{X: transform.X, Y: transform.Y},
				}
			}
			continue
		}

		// -- The tome and the altar (a tome run's, FS-3103M §E R14) --
		if entity.HasComponent(ecs.ComponentTypeTome) {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				transform := tc.(*components.TransformComponent)
				backendState.Tome = &types.TomeState{
					EntityID: entity.ID,
					Position: &types.Position{X: transform.X, Y: transform.Y},
				}
			}
			continue
		}
		if entity.HasComponent(ecs.ComponentTypeAltar) {
			if tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform); hasTransform {
				transform := tc.(*components.TransformComponent)
				backendState.Altar = &types.AltarState{
					EntityID: entity.ID,
					Position: &types.Position{X: transform.X, Y: transform.Y},
				}
			}
			continue
		}

		// -- Gates (the hub's; a run has none) --
		if gc, isGate := entity.GetComponent(ecs.ComponentTypeGate); isGate {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			ic, hasRange := entity.GetComponent(ecs.ComponentTypeInteractable)
			if hasTransform && hasRange {
				transform := tc.(*components.TransformComponent)
				backendState.Gates = append(backendState.Gates, &types.GateState{
					EntityID:    entity.ID,
					Destination: string(gc.(*components.GateComponent).Destination),
					Position:    &types.Position{X: transform.X, Y: transform.Y},
					Range:       ic.(*components.InteractableComponent).Range,
				})
			}
			continue
		}

		// -- Monsters (a run's; the hub never holds one) --
		if mc, isMonster := entity.GetComponent(ecs.ComponentTypeEnemy); isMonster {
			backendState.Monsters = append(backendState.Monsters, monsterState(entity, mc.(*components.MonsterComponent)))
			continue
		}

		// -- NPCs --
		npcComp, isNPC := entity.GetComponent(ecs.ComponentTypeNPC)
		if isNPC {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			if !hasTransform {
				continue
			}
			transform := tc.(*components.TransformComponent)
			npc := npcComp.(*components.NPCComponent)

			state := &types.NPCState{
				EntityID:   entity.ID,
				NPCID:      npc.ID,
				Name:       npc.Name,
				Function:   string(npc.Function),
				Appearance: npc.Appearance,
				Position:   &types.Position{X: transform.X, Y: transform.Y},
			}
			// a listening resident turned to their talker (FS-29KSH §
			// Change: A resident stops while a player talks to them, R47)
			if npc.Listening && (npc.FacingX != 0 || npc.FacingY != 0) {
				state.Facing = &types.Position{X: npc.FacingX, Y: npc.FacingY}
			}
			backendState.NPCs = append(backendState.NPCs, state)
		}

		// -- Burning trails (a run's; the hub never lays one) --
		if tc, isTrail := entity.GetComponent(ecs.ComponentTypeBurningTrail); isTrail {
			trail := tc.(*components.BurningTrailComponent)
			backendState.Trails = append(backendState.Trails, &types.TrailState{
				EntityID:  entity.ID,
				From:      types.Position{X: trail.FromX, Y: trail.FromY},
				To:        types.Position{X: trail.ToX, Y: trail.ToY},
				HalfWidth: trail.HalfWidth,
				Remaining: trail.Remaining,
			})
		}

		// -- Book effects (a run's or a field's witchlights; FS-X2CMM §F R34) --
		if effect, ok := bookEffectState(entity); ok {
			backendState.BookEffects = append(backendState.BookEffects, effect)
		}

		// -- Projectiles --
		projComp, isProj := entity.GetComponent(ecs.ComponentTypeProjectile)
		if isProj {
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			vc, hasVelocity := entity.GetComponent(ecs.ComponentTypeVelocity)
			if hasTransform && hasVelocity {
				transform := tc.(*components.TransformComponent)
				velocity := vc.(*components.VelocityComponent)
				projComponent := projComp.(*components.ProjectileComponent)

				projState := &types.ProjectileState{
					EntityID:       entity.ID,
					ProjectileType: projComponent.ProjectileType,
					Position: types.Position{
						X: transform.X,
						Y: transform.Y,
					},
					Velocity: types.Velocity{
						Vx: velocity.VX,
						Vy: velocity.VY,
					},
				}
				backendState.Projectiles = append(backendState.Projectiles, projState)
			}
		}

		// -- Containers --
		containerComp, isContainer := entity.GetComponent(ecs.ComponentTypeContainer)
		if isContainer {
			container := containerComp.(*components.ContainerComponent)
			tc, _ := entity.GetComponent(ecs.ComponentTypeTransform)
			transform := tc.(*components.TransformComponent)

			isOpen := false
			openableC, hasOpenable := entity.GetComponent(ecs.ComponentTypeOpenable)
			if hasOpenable {
				openable := openableC.(*components.OpenableComponent)
				isOpen = openable.IsOpen
			}

			items := make([]*types.ItemState, 0)
			itemIDListComp, hasItemIDList := entity.GetComponent(ecs.ComponentTypeItemIDList)
			if hasItemIDList {
				itemIDList := itemIDListComp.(*components.ItemIDListComponent)
				for _, itemID := range itemIDList.ItemIDs {
					itemEntity, exists := s.em.GetEntity(itemID)
					if exists {
						itemComp, hasItem := itemEntity.GetComponent(ecs.ComponentTypeItem)
						if hasItem {
							item := itemComp.(*components.ItemComponent)

							itemState := s.getItemState(item.TemplateID, itemID, item)

							items = append(items, itemState)
						}
					}
				}
			}

			kind := container.Kind
			if kind == "" {
				kind = components.ContainerKindChest
			}

			containerState := &types.ContainerState{
				ContainerID: container.ContainerID,
				EntityID:    entity.ID,
				Kind:        string(kind),
				Position: &types.Position{
					X: transform.X,
					Y: transform.Y,
				},
				IsOpen:    isOpen,
				Items:     items,
				Locked:    container.Locked,
				Currency:  heldCurrency(isOpen, container.Held),
				Personal:  container.Personal,
				OwnCopyOf: container.OwnCopyOf,
			}
			if container.ReservedFor != uuid.Nil {
				containerState.ReservedFor = container.ReservedFor.String()
			}
			backendState.Containers = append(backendState.Containers, containerState)
		}

		// --- Walls ---
		// only the hub's walls ride its state: a run's are its floor map's
		// (FS-KE075 §F R34), a field's its world_entered's (FS-JMQ16 §G R30e)
		wallComp, isWall := entity.GetComponent(ecs.ComponentTypeWall)
		if isWall && worldType == types.WorldTypeHub {
			wall := wallComp.(*components.WallComponent)
			tc, hasTransform := entity.GetComponent(ecs.ComponentTypeTransform)
			if hasTransform {
				transform := tc.(*components.TransformComponent)
				wallState := &types.WallState{
					HouseID:  wall.HouseID,
					EntityID: entity.ID,
					Position: &types.Position{
						X: transform.X,
						Y: transform.Y,
					},
					Width:  wall.Width,
					Height: wall.Height,
				}
				backendState.Walls = append(backendState.Walls, wallState)
			}
		}

		// --- Items ---
		// itemComp, hasItem := entity.GetComponent(ecs.ComponentTypeItem)
		//
		// if hasItem {
		// 	item := itemComp.(*components.ItemComponent)
		//
		// }
	}

	// whether the altar is burned is the run's plan's, read once the whole
	// world has been walked (FS-3103M §B R7)
	if plan != nil {
		if backendState.Altar != nil {
			backendState.Altar.Burned = plan.Burned
		}
		backendState.TomeCarried = plan.Carried && !plan.Burned
	}
	backendState.Seal = sealState(seals)

	return backendState, nil
}

// heldCurrency is an open container's held run currency for the wire: nil
// when it holds none, or is shut. FS-T60CR §F R29a.
func heldCurrency(isOpen bool, held components.RunCurrency) *types.ContainerCurrency {
	if !isOpen || held.IsZero() {
		return nil
	}
	sent := &types.ContainerCurrency{Gold: held.Gold}
	switch {
	case held.Diamonds > 0:
		sent.Gem = "diamond"
	case held.Fulgurite > 0:
		sent.Gem = "fulgurite"
	}
	return sent
}

// unseen is whether entity is kept off the wire: undetected, or concealed in
// a hidden room whose secret door is shut. FS-5FZ4J §F R37-R39, §D R30.
func unseen(entity *ecs.Entity) bool {
	if entity.HasComponent(ecs.ComponentTypeConcealed) {
		return true
	}
	dc, detectable := entity.GetComponent(ecs.ComponentTypeDetectable)
	return detectable && !dc.(*components.DetectableComponent).Detected
}

// sealState is the floor's seal on the wire: the first unbroken seal's kind
// and stage, the last one's once every one is broken; nil with no seal.
// FS-5FZ4J §I R46, R48.
func sealState(seals []*components.SealComponent) *types.SealState {
	if len(seals) == 0 {
		return nil
	}
	ordered := slices.SortedFunc(slices.Values(seals), func(a, b *components.SealComponent) int { return a.Stage - b.Stage })
	current := ordered[len(ordered)-1]
	if i := slices.IndexFunc(ordered, func(sc *components.SealComponent) bool { return !sc.Broken }); i >= 0 {
		current = ordered[i]
	}
	state := &types.SealState{
		Kind:       string(current.Kind),
		Stage:      current.Stage,
		Stages:     len(ordered),
		Broken:     !slices.ContainsFunc(ordered, func(sc *components.SealComponent) bool { return !sc.Broken }),
		KeyCarried: slices.ContainsFunc(ordered, func(sc *components.SealComponent) bool { return sc.KeyCarried && !sc.Broken }),
	}
	// a Braziers window runs on the current seal alone (§E R34)
	if !current.Broken && current.WindowLeft > 0 {
		state.WindowEndsIn = current.WindowLeft
	}
	return state
}

// sealPieceState is one seal piece on the wire. FS-5FZ4J §I R46.
func sealPieceState(id uuid.UUID, piece *components.SealPieceComponent, at *components.TransformComponent) *types.SealPieceState {
	return &types.SealPieceState{
		EntityID: id,
		Kind:     string(piece.Kind),
		Position: &types.Position{X: at.X, Y: at.Y},
		Cell:     types.CellState{X: piece.Cell.X, Y: piece.Cell.Y},
		Glyph:    piece.Glyph,
		Active:   piece.Active,
	}
}

// challengePieceState is one challenge piece on the wire, as a seal piece of
// its kind, no glyph: a winch active while its portcullis stands open.
// FS-9TR4A §E R32.
func challengePieceState(id uuid.UUID, piece *components.ChallengePieceComponent, at *components.TransformComponent) *types.SealPieceState {
	return &types.SealPieceState{
		EntityID: id,
		Kind:     string(piece.Kind),
		Position: &types.Position{X: at.X, Y: at.Y},
		Cell:     types.CellState{X: piece.Cell.X, Y: piece.Cell.Y},
		Active:   piece.Active,
	}
}

// dormantPropState is a dormant slot's prop on the wire (FS-THHST §E′ R23).
func dormantPropState(id uuid.UUID, prop *components.DormantPropComponent, at *components.TransformComponent) *types.DormantPropState {
	return &types.DormantPropState{
		EntityID: id,
		Prop:     string(prop.Prop),
		Position: types.Position{X: at.X, Y: at.Y},
		Occupied: prop.Occupied,
	}
}

// lorePieceState is one lore piece on the wire, as a seal piece of its kind:
// never active, no glyph; a field lore object's key, none on the others.
// FS-5FZ4J §I R46, FS-6J5F3 §A R3.
func lorePieceState(id uuid.UUID, lore *components.LorePieceComponent, at *components.TransformComponent) *types.SealPieceState {
	return &types.SealPieceState{
		EntityID: id,
		Kind:     string(lore.Kind),
		Position: &types.Position{X: at.X, Y: at.Y},
		Cell:     types.CellState{X: lore.Cell.X, Y: lore.Cell.Y},
		Key:      lore.Key,
	}
}

// trapState is one detected trap on the wire: revealed as its Detectable says
// (a book page's reveal, FS-X2CMM §J R49), a gas vent's last puff once it has
// puffed. FS-5FZ4J §I R46, R48.
func trapState(entity *ecs.Entity, trap *components.TrapComponent) *types.TrapState {
	state := &types.TrapState{
		EntityID: entity.ID,
		Kind:     string(trap.Kind),
		Cell:     types.CellState{X: trap.Cell.X, Y: trap.Cell.Y},
		Armed:    trap.Armed,
	}
	if dc, ok := entity.GetComponent(ecs.ComponentTypeDetectable); ok {
		state.Revealed = dc.(*components.DetectableComponent).Revealed
	}
	if trap.Puffed {
		puffedAt := trap.PuffedAt
		state.PuffedAt = &puffedAt
	}
	return state
}

// barrierState is one barrier on the wire, open as its Openable says,
// revealed as its Detectable says, and a portcullis's closes_in while its
// winch window runs. FS-5FZ4J §I R46, FS-4EC7Z §F R28, FS-9TR4A §E R33.
func barrierState(entity *ecs.Entity, barrier *components.BarrierComponent) *types.BarrierState {
	cells := make([]types.CellState, len(barrier.Cells))
	for i, c := range barrier.Cells {
		cells[i] = types.CellState{X: c.X, Y: c.Y}
	}
	open := false
	if oc, ok := entity.GetComponent(ecs.ComponentTypeOpenable); ok {
		open = oc.(*components.OpenableComponent).IsOpen
	}
	revealed := false
	if dc, ok := entity.GetComponent(ecs.ComponentTypeDetectable); ok {
		revealed = dc.(*components.DetectableComponent).Revealed
	}
	state := &types.BarrierState{EntityID: entity.ID, Kind: string(barrier.Kind), Cells: cells, Open: open, Revealed: revealed}
	if pc, ok := entity.GetComponent(ecs.ComponentTypePortcullis); ok {
		if p := pc.(*components.PortcullisComponent); open && !p.Lifted && p.WindowLeft > 0 {
			state.ClosesIn = p.WindowLeft
		}
	}
	return state
}

func (s *StateSerializer) FormatStateToClientState(backendState *types.BackendGameState, playerID uuid.UUID) *types.ClientGameState {
	playerCap := len(backendState.Players) - 1
	if playerCap < 0 {
		playerCap = 0
	}

	// the shared PlayerState is wrapped, never written: a teammate's resource
	// is added for this recipient's frame alone. FS-CH21F §Requirements 1–4.
	// Only its shown part is wrapped, so another player's bag and worn gear are
	// never sent; the part lives in this tick's PlayerState, made afresh by
	// SerializeBackendState, never in the pool's lists. FS-KE075 §I R51, R53,
	// ADR-0064
	party, grouped := backendState.PartyOf[playerID]
	otherPlayers := make([]types.OtherPlayerState, 0, playerCap)
	for id, playerState := range backendState.Players {
		if id == playerID {
			continue
		}
		other := types.OtherPlayerState{PublicPlayerState: &playerState.PublicPlayerState}
		if grouped && backendState.PartyOf[id] == party {
			other.Resource = backendState.Resources[id]
			other.ParryState = backendState.Parries[id]
		}
		otherPlayers = append(otherPlayers, other)
	}

	ownState, present := backendState.Players[playerID]
	if !present {
		ownState, present = backendState.LeftBehind[playerID]
	}
	if !present {
		ownState = backendState.Escaped[playerID]
	}
	// the shared PlayerState is wrapped, never written: the resource is the
	// recipient's alone. FS-8AY7S §Requirements 17–18
	var currentPlayer *types.CurrentPlayerState
	if ownState != nil {
		currentPlayer = &types.CurrentPlayerState{
			PlayerState:         ownState,
			Resource:            backendState.Resources[playerID],
			ParryState:          backendState.Parries[playerID],
			TimedOpen:           backendState.TimedOpens[playerID],
			AbilityCooldown:     backendState.AbilityCooldowns[playerID],
			TreeAbilityCooldown: backendState.TreeAbilityCooldowns[playerID],
			RollCooldown:        backendState.RollCooldowns[playerID],
			PassiveState:        backendState.Passives[playerID],
			RunCurrency:         backendState.RunCurrencies[playerID],
		}
		// the contract is its taker's alone (FS-4EC7Z §F R25)
		if backendState.Contract != nil && backendState.ContractTaker == playerID {
			currentPlayer.Contract = backendState.Contract
		}
	}

	state := &types.ClientGameState{
		SessionID:     backendState.SessionID,
		WorldType:     backendState.WorldType,
		Items:         backendState.Items,
		Doors:         backendState.Doors,
		Containers:    backendState.Containers,
		CurrentPlayer: currentPlayer,
		OtherPlayers:  otherPlayers,
		EscapeDoor:    backendState.EscapeDoor,
		WayOut:        backendState.WayOut,
		Equipment:     backendState.Equipment,
		Switch:        backendState.Switch,
		NPCs:          backendState.NPCs,
		Projectiles:   backendState.Projectiles,
		EscapedCount:  backendState.EscapedCount,
		Floor:         backendState.Floor,
		FloorChange:   backendState.FloorChange,
		Monsters:      backendState.Monsters,
		Trails:        backendState.Trails,
		Gates:         backendState.Gates,
		Tome:          backendState.Tome,
		Altar:         backendState.Altar,
		TomeCarried:   backendState.TomeCarried,
		BookEffects:   backendState.BookEffects,
		// a sealed floor's landmarks, sent whole (FS-5FZ4J §I R46)
		Seal:       backendState.Seal,
		SealPieces: backendState.SealPieces,
		Barriers:   backendState.Barriers,
		Traps:      backendState.Traps,
		// a floor's respites, sent whole (FS-5FZ4J §I R46)
		Fountain:      backendState.Fountain,
		HallowedAltar: backendState.HallowedAltar,
		// the Altar of Transferring Light, sent whole (FS-544VP §D R22)
		TransferAltar: backendState.TransferAltar,
		// the floor's merchant, sent whole (FS-9JV5K §A R4)
		Merchant: backendState.Merchant,
		// the floor's encounter NPCs, cut below as monsters are (FS-4EC7Z §F R22)
		EncounterNPCs: backendState.EncounterNPCs,
		// the Captives' cage and key, sent whole (FS-4EC7Z §F R23)
		Cages:          backendState.Cages,
		EncounterKeys:  backendState.EncounterKeys,
		CageKeyCarried: backendState.CageKeyCarried,
		// the party carrying the reliquary's key (FS-9TR4A §E R34)
		ReliquaryKeyCarried: backendState.ReliquaryKeyCarried,
		// a field's dormant props, cut below as containers are (FS-THHST §E′ R23)
		DormantProps: backendState.DormantProps,
	}

	// on a dungeon floor and in a field each recipient is sent only what lies
	// near it; with no one in play nothing is cut. A floor of buildings and the
	// hub are never cut.
	switch {
	case backendState.WorldType == types.WorldTypeRun && backendState.CellSize > 0:
		if centres := interestCentres(backendState, playerID); len(centres) > 0 {
			cutRunToInterest(state, backendState, centres)
		}
	case backendState.WorldType == types.WorldTypeField:
		if centres := interestCentres(backendState, playerID); len(centres) > 0 {
			cutFieldToInterest(state, backendState, centres)
		}
	}

	// a personal container is the recipient's own: their copy in its place,
	// nobody else's copy ever (FS-RSRDG §Change: Tomb loot 2026-12-06 TL3)
	state.Containers = ownView(state.Containers, playerID)

	// the hub says where its walls are, an empty list when none; a run and a
	// field leave the key out (FS-JMQ16 §G R30e). The slice header is copied,
	// as the stairs' is.
	if backendState.WorldType == types.WorldTypeHub {
		walls := backendState.Walls
		state.Walls = &walls
	}

	// a run always says where its stairs are, up and down, even when there
	// are none
	if backendState.WorldType == types.WorldTypeRun {
		state.Stairs = stairsList(backendState.Stairs)
		state.StairsDown = stairsList(backendState.StairsDown)
	}

	return state
}

// stairsList is a run's stairs for the wire: never nil, so the key is sent as
// an empty list when the floor has none. The slice header is copied.
func stairsList(stairs []*types.StairsState) *[]*types.StairsState {
	if stairs == nil {
		stairs = []*types.StairsState{}
	}
	return &stairs
}

func (s *StateSerializer) RestBackendStatePool(state *types.BackendGameState) {
	for k := range state.Players {
		delete(state.Players, k)
	}
	for k := range state.LeftBehind {
		delete(state.LeftBehind, k)
	}
	for k := range state.Escaped {
		delete(state.Escaped, k)
	}
	for k := range state.Resources {
		delete(state.Resources, k)
	}
	for k := range state.Parries {
		delete(state.Parries, k)
	}
	for k := range state.TimedOpens {
		delete(state.TimedOpens, k)
	}
	for k := range state.AbilityCooldowns {
		delete(state.AbilityCooldowns, k)
	}
	for k := range state.TreeAbilityCooldowns {
		delete(state.TreeAbilityCooldowns, k)
	}
	for k := range state.RollCooldowns {
		delete(state.RollCooldowns, k)
	}
	for k := range state.Passives {
		delete(state.Passives, k)
	}
	for k := range state.RunCurrencies {
		delete(state.RunCurrencies, k)
	}
	// the published snapshot is shared, so it is let go, never cleared
	state.PartyOf = nil
	for k := range state.InPlay {
		delete(state.InPlay, k)
	}
	// the lists are what a sent frame holds until its writer encodes it, so
	// each is let go and started afresh, never refilled in place (FS-QG1HR D2
	// race B, FS-KE075 §G R38)
	state.Items = fresh(state.Items)
	state.Doors = fresh(state.Doors)
	state.Walls = fresh(state.Walls)
	state.Containers = fresh(state.Containers)
	state.EscapeDoor = fresh(state.EscapeDoor)
	state.Switch = fresh(state.Switch)
	state.NPCs = fresh(state.NPCs)
	state.Projectiles = fresh(state.Projectiles)
	state.SessionID = uuid.Nil
	state.EscapedCount = 0
	state.Floor = 0
	state.CellSize = 0
	state.Stairs = fresh(state.Stairs)
	state.StairsDown = fresh(state.StairsDown)
	state.FloorChange = 0
	state.WayOut = nil
	state.Monsters = fresh(state.Monsters)
	state.Trails = fresh(state.Trails)
	state.BookEffects = fresh(state.BookEffects)
	state.Gates = fresh(state.Gates)
	// a sent frame keeps its own pointers; the next tick makes new ones
	state.Tome = nil
	state.Altar = nil
	state.TomeCarried = false
	state.Seal = nil
	state.SealPieces = fresh(state.SealPieces)
	state.Barriers = fresh(state.Barriers)
	state.Traps = fresh(state.Traps)
	state.Fountain = nil
	state.HallowedAltar = nil
	state.TransferAltar = nil
	state.Merchant = nil
	state.EncounterNPCs = fresh(state.EncounterNPCs)
	state.Cages = fresh(state.Cages)
	state.EncounterKeys = fresh(state.EncounterKeys)
	state.CageKeyCarried = false
	state.ReliquaryKeyCarried = false
	state.DormantProps = fresh(state.DormantProps)
	state.Contract = nil
	state.ContractTaker = uuid.Nil
}

/**
* ownView is the containers as the recipient is sent them: every other
* member's own copy of a personal container left out, and the shut personal
* container left out where the recipient has their own copy of it. A list
* holding no copy is handed back as it is; otherwise a new list, never sharing
* memory with containers. FS-RSRDG §Change: Tomb loot 2026-12-06 TL3, TL5.
**/
func ownView(containers []*types.ContainerState, playerID uuid.UUID) []*types.ContainerState {
	var mine map[string]bool
	copies := false
	for _, c := range containers {
		if c.OwnCopyOf == uuid.Nil {
			continue
		}
		copies = true
		if c.OwnCopyOf == playerID {
			if mine == nil {
				mine = map[string]bool{}
			}
			mine[c.Personal] = true
		}
	}
	if !copies {
		return containers
	}
	kept := make([]*types.ContainerState, 0, len(containers))
	for _, c := range containers {
		if c.OwnCopyOf != uuid.Nil && c.OwnCopyOf != playerID {
			continue
		}
		if c.OwnCopyOf == uuid.Nil && c.Personal != "" && mine[c.Personal] {
			continue
		}
		kept = append(kept, c)
	}
	return kept
}

// fresh is an empty list on new memory as large as the old, or nil if it was
// nil, so an empty list encodes as it did before the reset.
func fresh[T any](list []T) []T {
	if list == nil {
		return nil
	}
	return make([]T, 0, cap(list))
}

// interestRadius is how far from an interest centre, in world px, a dungeon
// floor's or a field's cut entities are still sent. FS-KE075 §G R36; FS-JMQ16
// §G R27 (the same radius in a field, D14).
const interestRadius = 1600.0

// interestCentres are where a recipient's interest is measured from: its own
// body while in play, else every body in play, so a spectator is sent what the
// teammates are. None when no one is in play: then nothing is cut.
// FS-KE075 §G R37.
func interestCentres(backendState *types.BackendGameState, playerID uuid.UUID) []types.Position {
	if own, inPlay := backendState.InPlay[playerID]; inPlay {
		return []types.Position{own}
	}
	centres := make([]types.Position, 0, len(backendState.InPlay))
	for _, at := range backendState.InPlay {
		centres = append(centres, at)
	}
	return centres
}

// cutRunToInterest leaves out of a dungeon floor's state the monsters,
// encounter NPCs, containers, book effects and hidden tome standing beyond the
// interest radius of every centre. FS-KE075 §G, ADR-0060 Decisions 4 and 6.
func cutRunToInterest(state *types.ClientGameState, backendState *types.BackendGameState, centres []types.Position) {
	state.Monsters = nearAny(backendState.Monsters, centres, monsterAt)
	state.EncounterNPCs = nearAny(backendState.EncounterNPCs, centres, encounterNPCAt)
	state.Containers = nearAny(backendState.Containers, centres, containerAt)
	state.BookEffects = nearAny(backendState.BookEffects, centres, bookEffectAt)
	// the tome is hidden: cut as a container is (FS-3103M §E R14)
	if state.Tome != nil && !isNearAny(*state.Tome.Position, centres) {
		state.Tome = nil
	}
}

// cutFieldToInterest leaves out of a field's state the monsters, containers,
// NPCs (residents among them), lore objects, dormant props and book effects
// standing beyond the interest radius of every centre. Players and gates are
// never cut. FS-JMQ16 §G R27, R29, D14, D23; FS-THHST §E′ R23; a field's book
// effects as a run's are (ADR-0118).
func cutFieldToInterest(state *types.ClientGameState, backendState *types.BackendGameState, centres []types.Position) {
	state.Monsters = nearAny(backendState.Monsters, centres, monsterAt)
	state.BookEffects = nearAny(backendState.BookEffects, centres, bookEffectAt)
	state.Containers = nearAny(backendState.Containers, centres, containerAt)
	state.NPCs = nearAny(backendState.NPCs, centres, npcAt)
	state.SealPieces = nearAny(backendState.SealPieces, centres, sealPieceAt)
	state.DormantProps = nearAny(backendState.DormantProps, centres, dormantPropAt)
}

// nearAny is a new list of those in list standing within the interest radius
// of any centre, in their order. It never shares memory with list.
func nearAny[T any](list []T, centres []types.Position, at func(T) types.Position) []T {
	kept := make([]T, 0, len(list))
	for _, entity := range list {
		if isNearAny(at(entity), centres) {
			kept = append(kept, entity)
		}
	}
	return kept
}

// isNearAny is whether p lies within the interest radius of any centre.
func isNearAny(p types.Position, centres []types.Position) bool {
	for _, c := range centres {
		if math.Hypot(p.X-c.X, p.Y-c.Y) <= interestRadius {
			return true
		}
	}
	return false
}

func monsterAt(m *types.MonsterState) types.Position { return m.Position }

func encounterNPCAt(n *types.EncounterNPCState) types.Position { return n.Position }

func containerAt(c *types.ContainerState) types.Position { return *c.Position }

func npcAt(n *types.NPCState) types.Position { return *n.Position }

func sealPieceAt(p *types.SealPieceState) types.Position { return *p.Position }

func dormantPropAt(p *types.DormantPropState) types.Position { return p.Position }

// resourceState is a delver's class resource as its owner is told it, its
// ability priced in that pool at what a cast costs them, a kicker's lowering
// taken in, and its tree ability too while held; nil when the delver carries
// none. FS-8AY7S §Requirements 17; FS-Q18Q3 §A R5; FS-8RZ51 R29.
func resourceState(entity *ecs.Entity) *types.ResourceState {
	rc, ok := entity.GetComponent(ecs.ComponentTypeResource)
	if !ok {
		return nil
	}
	pool := rc.(*components.ResourceComponent)

	state := &types.ResourceState{Kind: string(pool.Kind), Current: pool.Current, Max: pool.Max}
	if ac, ok := entity.GetComponent(ecs.ComponentTypeAbility); ok {
		state.AbilityCost = systems.CastCost(entity, ac.(*components.AbilityComponent).Kind)
	}
	if kind, held := systems.HeldTreeAbility(entity); held {
		cost := systems.TreeAbilityCost(kind)
		state.TreeAbilityCost = &cost
	}
	return state
}

// cooldownState is one of a delver's cooldowns as its owner is told it, read
// straight from a systems cooldown read: nil when ok is false (no ability for
// the right-click's, the tree ability not held for its). FS-Q18Q3 §A R1–R4.
func cooldownState(remaining, total float64, ok bool) *types.CooldownState {
	if !ok {
		return nil
	}
	return &types.CooldownState{Remaining: remaining, Total: total}
}

// passiveState is a delver's passive tree as its owner is told it, the points
// from their level now, and in the HUB world the reset's price for the ranks
// in this same frame, from the price function the reset is checked with. The
// ranks are the body's own map, never written in place
// (components.PassiveRanksComponent), so the frame shares it. FS-8RZ51 R23;
// §Change: A reset at the Confessor U23; §Change: Reset price by points spent
// P5.
func (s *StateSerializer) passiveState(entity *ecs.Entity, level int, worldType types.WorldType) *types.PassiveState {
	ranks := systems.PassiveRanks(entity)
	state := &types.PassiveState{Ranks: ranks, Points: passivetree.Unspent(int32(level), ranks)}
	if worldType == types.WorldTypeHub {
		price := s.resetPriceOf(ranks)
		state.ResetPrice = &price
	}
	return state
}

// runCurrencyState is a delver's run currency as their body holds it, zeros
// when it holds none yet. FS-T60CR §A R1–R2.
func runCurrencyState(entity *ecs.Entity) *types.CurrencyState {
	rc, ok := entity.GetComponent(ecs.ComponentTypeRunCurrency)
	if !ok {
		return &types.CurrencyState{}
	}
	counts := rc.(*components.RunCurrencyComponent).Counts()
	return &types.CurrencyState{Gold: counts.Gold, Diamonds: counts.Diamonds, Fulgurite: counts.Fulgurite}
}

// parryState is a mercenary's parry stance as its owner is told it; nil for
// anyone without one. FS-MAMHR §Requirements 28.
func parryState(entity *ecs.Entity) *types.ParryState {
	pc, ok := entity.GetComponent(ecs.ComponentTypeParry)
	if !ok {
		return nil
	}
	stance := pc.(*components.ParryComponent)
	return &types.ParryState{ParryOpen: stance.Open, ParryLockout: stance.LockoutRemaining, Parries: stance.Parries}
}

// timedOpenState is a delver's timed open as its owner is told it; nil for
// anyone without one. FS-MQYEX §Requirements 18.
func timedOpenState(entity *ecs.Entity) *types.TimedOpenState {
	oc, ok := entity.GetComponent(ecs.ComponentTypeTimedOpen)
	if !ok {
		return nil
	}
	open := oc.(*components.TimedOpenComponent)
	return &types.TimedOpenState{EntityID: open.TargetID, TargetKind: string(open.TargetKind), Elapsed: open.Elapsed, Duration: open.Duration}
}

// monsterState is a monster as the client draws it. One at no health lies dead,
// whatever it was last doing.
func monsterState(entity *ecs.Entity, monster *components.MonsterComponent) *types.MonsterState {
	state := &types.MonsterState{
		EntityID:  entity.ID,
		Archetype: string(monster.Archetype),
		Look:      monster.Look,
		Name:      monster.Name,
		Level:     monster.Level,
		Elite:     monster.Elite,
		Boss:      monster.Boss,
		Facing:    types.Position{X: monster.FacingX, Y: monster.FacingY},
		Action:    string(monster.Action),
		Ability:   pendingAbilityState(monster),
	}

	if tc, ok := entity.GetComponent(ecs.ComponentTypeTransform); ok {
		transform := tc.(*components.TransformComponent)
		state.Position = types.Position{X: transform.X, Y: transform.Y}
	}

	if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
		health := hc.(*components.HealthComponent)
		state.CurrentHealth = health.CurrentHealth
		state.MaxHealth = health.MaxHealth
		if health.CurrentHealth <= 0 {
			state.Action = string(components.MonsterActionDead)
		}
	}

	return state
}

// encounterNPCState is one encounter NPC on the wire: dead once its health
// is 0, its line and line_at once it has said one, its hirer for an ally.
// FS-4EC7Z §F R22.
func encounterNPCState(entity *ecs.Entity, npc *components.EncounterNPCComponent) *types.EncounterNPCState {
	state := &types.EncounterNPCState{
		EntityID: entity.ID,
		Kind:     string(npc.Kind),
		Look:     npc.Look,
		Facing:   types.Position{X: npc.FacingX, Y: npc.FacingY},
		Stance:   string(npc.Stance),
		Action:   string(npc.Action),
	}
	if tc, ok := entity.GetComponent(ecs.ComponentTypeTransform); ok {
		at := tc.(*components.TransformComponent)
		state.Position = types.Position{X: at.X, Y: at.Y}
	}
	if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok {
		health := hc.(*components.HealthComponent)
		state.Health, state.MaxHealth = health.CurrentHealth, health.MaxHealth
		if health.CurrentHealth <= 0 {
			state.Action = string(components.EncounterActionDead)
		}
	}
	if npc.Line != "" {
		state.Line = string(npc.Line)
		lineAt := npc.LineAt
		state.LineAt = &lineAt
	}
	if npc.HirerID != uuid.Nil {
		hirer := npc.HirerID
		state.HirerID = &hirer
	}
	return state
}

// pendingAbilityState is a monster's ability while it winds one up, nil while
// it does not: an area's or cone's centre, radius and angle, or for a shot its
// kind and time left only. FS-C8VM7 §B R17.
func pendingAbilityState(monster *components.MonsterComponent) *types.MonsterAbilityState {
	pending := monster.AbilityPending
	if pending.Remaining <= 0 {
		return nil
	}
	ability := monster.Ability
	state := &types.MonsterAbilityState{Kind: string(ability.Kind), Remaining: pending.Remaining}
	if ability.Shape != components.AbilityShots {
		state.X, state.Y = pending.X, pending.Y
		state.Radius, state.Arc = ability.Radius, ability.Arc
	}
	return state
}

func (s *StateSerializer) PutBackendState(state *types.BackendGameState) {
	s.backendStatePool.Put(state)
}

// grab the item
// getItemState is an item as the client is shown it, whatever its type: its
// stats (zero ones are left off the wire), the level it requires and its roll.
// FS-BDA7X §Requirements 30, FS-4R9M9 §Requirements 54.
func (s *StateSerializer) getItemState(itemID uuid.UUID, entityID uuid.UUID, item *components.ItemComponent) *types.ItemState {
	return ItemStateOf(itemID, entityID, item)
}

// ItemStateOf is an item as the WS item shape carries it: its stats (zero ones
// left off the wire), the level it requires and its roll. The one conversion,
// for world state and settlement records alike.
func ItemStateOf(itemID uuid.UUID, entityID uuid.UUID, item *components.ItemComponent) *types.ItemState {
	return &types.ItemState{
		ItemID:          itemID,
		EntityID:        entityID,
		Name:            item.Name,
		ItemType:        item.ItemType,
		AttackPower:     int32(item.AttackPower),
		CriticalRate:    float32(item.CriticalRate),
		WeaponType:      item.WeaponType,
		DefenseRating:   int32(item.DefenseRating),
		MagicResistance: int32(item.MagicResistance),
		ArmorSlot:       item.ArmorSlot,
		HealingAmount:   int32(item.HealingAmount),
		ManaAmount:      int32(item.ManaAmount),
		Description:     item.Description,
		RequiredLevel:   item.RequiredLevel,
		Rarity:          item.RarityCode,
		ItemLevel:       item.ItemLevel,
		Affixes:         item.Affixes,
		UniqueEffect:    item.UniqueEffectText,
		Unsafe:          item.Unsafe,
	}
}

// merchantState is the merchant on the wire: where he stands and every ware,
// each on new memory, so a sent frame never shares the tick's stock.
// FS-9JV5K §A R4.
func merchantState(id uuid.UUID, merchant *components.MerchantComponent, at *components.TransformComponent) *types.MerchantState {
	wares := make([]*types.MerchantWareState, 0, len(merchant.Wares))
	for _, w := range merchant.Wares {
		ware := &types.MerchantWareState{Ware: string(w.Kind), Price: w.Price, Left: w.Left}
		if w.Item != nil {
			ware.Item = &types.MerchantWareItem{
				Name:          w.Item.Name,
				ItemType:      w.Item.ItemType,
				Rarity:        w.Item.RarityCode,
				HealingAmount: w.Item.HealingAmount,
				ManaAmount:    w.Item.ManaAmount,
			}
		}
		wares = append(wares, ware)
	}
	return &types.MerchantState{EntityID: id, Position: &types.Position{X: at.X, Y: at.Y}, Wares: wares}
}
