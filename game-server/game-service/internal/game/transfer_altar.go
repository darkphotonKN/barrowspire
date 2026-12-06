package game

import (
	"log/slog"
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* The Altar of Transferring Light (FS-544VP §A): a small encounter that takes
* no slot. Some dungeon floors from 2 to the top hold one, standing in an
* ordinary room that keeps what it rolled, where a delver sends one unsafe find
* home. Its roll, room and spot are drawn on a stream of their own, so a floor
* with it plans every other roll as it would without it.
**/

// transferAltarStream is the altar's own draw stream, of the layout's seed
// and the depth, apart from the session's spawn source (R4).
const transferAltarStream = 0x5452414e // "TRAN"

/**
* layTransferAltar stands the floor at depth's Altar of Transferring Light,
* when it draws one (R3-R5): on a dungeon floor above the first, one generator
* of the layout's seed and depth draws transferAltarFloorChance, then the
* floor's quiet and container rooms in its own order, and the first with a
* free spot takes it, found as placeRunObject finds one and held. Those are
* ordinary rooms, rolled by planContents, so never a role or claimed room (the
* start, the stairs, a respite's, a hidden room, a challenge's); a room's spot
* is on its own region, so never in a mystery chamber, and off its doorways,
* a chamber's front among them. A floor with no free spot holds none, loudly.
* The floor build calls it after the hallowed altar and before the traps
* (R6).
*
* Not a monsters or a trap room: the traps and monsters laid after it keep off
* it by drawing again, which would move every one laid after them, and R4
* has the floor place everything else as it would without the altar. A quiet
* room draws nothing after it; a container room's sack is already laid. For
* the same reason it keeps off every wall spot of its room, where a hidden
* cache or a wall clue, laid after it, may stand. What is left: a floor short
* of its monster minimum tops up into quiet and container rooms too, and a
* top-up drawn onto the altar draws again, so on about one floor in a hundred
* the monsters after it stand elsewhere.
**/
func (s *Session) layTransferAltar(depth int, d *dungeonFloor) {
	if depth <= firstFloor {
		return
	}
	rng := rand.New(rand.NewPCG(d.layout.Seed^transferAltarStream, uint64(depth)))
	if rng.Float64() >= s.tuning.transferAltarFloorChance {
		return
	}

	rooms := append(d.roomsHolding(contentQuiet), d.roomsHolding(contentContainer)...)
	shuffle(rng, rooms)

	rw := constants.ContainerWidthRadius + containerPadding
	rh := constants.ContainerHeightRadius + containerPadding
	for _, room := range rooms {
		wallSpots := d.wallSpots(room, rw, rh)
		need := footing{doorways: offDoorways, free: func(area PlaceArea) bool {
			return s.isFree(area) && !slices.ContainsFunc(wallSpots, func(w PlaceArea) bool { return overlapping(area, w) })
		}}
		x, y, ok := d.spot(rng, d.roomRegion(room), rw, rh, need)
		if !ok {
			continue
		}
		CreateTransferAltarEntity(s.EntityManager, x, y)
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, centredArea(x, y, rw, rh))
		return
	}
	slog.Warn("Altar of Transferring Light skipped: no quiet or container room on its floor has a free spot", "sessionID", s.ID, "floor", depth)
}

// wallSpots is the footprint, of half-size (rw, rh), a hidden cache or a wall
// clue would take on each of room's wall cells (hiddenCacheSpot).
func (d *dungeonFloor) wallSpots(room int, rw, rh float64) []PlaceArea {
	cells := d.wallCells(room)
	spots := make([]PlaceArea, len(cells))
	for i, c := range cells {
		at := d.cellCentre(c)
		spots[i] = centredArea(at.x, at.y, rw, rh)
	}
	return spots
}

// CreateTransferAltarEntity stands the Altar of Transferring Light at (x, y),
// offered at by interact in reach. FS-544VP §A R1.
func CreateTransferAltarEntity(em *ecs.EntityManager, x, y float64) *ecs.Entity {
	entity := em.CreateEntity()
	entity.AddComponent(&components.TransferAltarComponent{})
	entity.AddComponent(components.NewTransformComponent(x, y))
	entity.AddComponent(components.NewInteractableComponent(constants.DefaultInteractableRange))
	return entity
}

/**
* Sending a find home (FS-544VP §B): an interact on the altar names one unsafe
* find in the delver's own bag, and a 2 s offering later the item leaves the
* bag and the world, a copy kept on the body in the sent-home record until the
* delver settles. One sending per delver per run, across every altar; the
* altar is never spent.
**/

// OfferingDuration is the seconds an offering takes: the prayer's (R12).
const OfferingDuration = PrayDuration

// The interact refusals at the Altar of Transferring Light. FS-544VP §B R11,
// §D R23.
const (
	// RefusalAlreadySent is an offering by a delver who has sent a find home
	// this run
	RefusalAlreadySent = "already_sent"
	// RefusalNotSendable is an offering naming no item, or one that is not
	// an unsafe find in the delver's own bag
	RefusalNotSendable = "not_sendable"
)

/**
* reachTransferAltar answers a delver's interact on the Altar of Transferring
* Light naming the bag item itemID, after the in-play check every interact
* has: out of reach is refused as every reach is, a delver who has sent a find
* home is refused already_sent, and an item that may not be sent (none named,
* not in their bag, worn, safe, or no item at all) not_sendable, nothing
* changed. Else their offering starts, an OfferingDuration timed interact on
* the FS-MQYEX rules. FS-544VP §B R8-R12.
**/
func (s *Session) reachTransferAltar(playerID uuid.UUID, delver *ecs.Entity, body *components.TransformComponent, altar *ecs.Entity, itemID uuid.UUID) error {
	if err := s.inReachOf(playerID, body, altar); err != nil {
		return err
	}
	if sentHome(delver) {
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the light has carried something of yours already", RefusalAlreadySent, nil)
		return nil
	}
	if _, _, ok := s.sendable(delver, itemID); !ok {
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the light will not carry that", RefusalNotSendable, nil)
		return nil
	}
	systems.NewTimedOpenSystem(s.EntityManager).StartOffering(delver, altar.ID, itemID, OfferingDuration)
	return nil
}

/**
* completeOffering is an offering's end, on the tick its timed interact
* completes: the item is checked again, and if the delver has sent nothing and
* it is still an unsafe find in their bag, it leaves the bag and the world and
* a copy of it, as it would extract, goes into the body's sent-home record,
* which spends their sending. One that no longer qualifies (equipped,
* destroyed, drunk) sends nothing and spends nothing. Under the world's lock,
* so a settlement taken on another goroutine sees the item in the bag or in
* the record, never in both or neither. FS-544VP §B R14.
**/
func (s *Session) completeOffering(delverID uuid.UUID, altar *ecs.Entity, itemID uuid.UUID) {
	s.mu.Lock()
	defer s.mu.Unlock()

	delver, ok := s.EntityManager.GetEntity(delverID)
	if !ok || sentHome(delver) {
		return
	}
	item, bag, ok := s.sendable(delver, itemID)
	if !ok {
		return
	}
	s.EntityManager.RemoveEntity(itemID)
	// a fresh slice: a snapshot may still hold the old one
	bag.ItemIDs = slices.DeleteFunc(slices.Clone(bag.ItemIDs), func(id uuid.UUID) bool { return id == itemID })
	delver.AddComponent(&components.SentHomeComponent{Items: []types.ExtractedItem{*extractedItemFrom(item)}})

	var memberID uuid.UUID
	if pc, ok := delver.GetComponent(ecs.ComponentTypePlayer); ok {
		memberID = pc.(*components.PlayerComponent).MemberID
	}
	slog.Info("Find sent home at the Altar of Transferring Light",
		"sessionID", s.ID, "memberID", memberID, "templateID", item.TemplateID, "altarID", altar.ID)
}

// sentHome is whether the delver has sent a find home this run: their body
// holds the sent-home record (R9).
func sentHome(delver *ecs.Entity) bool {
	return delver.HasComponent(ecs.ComponentTypeSentHome)
}

// sendable is the item itemID and the delver's bag holding it, when it may be
// sent home: an item entity in the delver's own bag, never a worn slot, an
// unsafe find with no item_instances row. False for uuid.Nil and anything
// else. FS-544VP §B R8.
func (s *Session) sendable(delver *ecs.Entity, itemID uuid.UUID) (*components.ItemComponent, *components.ItemIDListComponent, bool) {
	bag, ok := bagOf(delver)
	if !ok || itemID == uuid.Nil || !slices.Contains(bag.ItemIDs, itemID) {
		return nil, nil, false
	}
	entity, ok := s.EntityManager.GetEntity(itemID)
	if !ok {
		return nil, nil, false
	}
	ic, ok := entity.GetComponent(ecs.ComponentTypeItem)
	if !ok {
		return nil, nil, false
	}
	item := ic.(*components.ItemComponent)
	if !item.Unsafe || item.InstanceID != nil {
		return nil, nil, false
	}
	return item, bag, true
}
