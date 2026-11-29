package game

import (
	"errors"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
)

/*
	Container kinds: a chest spawn point holds a chest, or a sack at SackShare,
	and each placed kind rolls its own row on its first open through one roll
	shape, the plunder roll: the row's item count, each item split by type as
	every container splits (FS-1D6BX §Requirements 3–6, D1; FS-KX24C §A R2–R4).
	Past its roll a sack is a chest in every respect. A hidden cache names its
	own kind and rolls its own row, as a sack does (FS-0CQS4 §C R12).
*/

// containerRollFor is the kind's roll; a kind without one rolls as a chest
// (FS-1D6BX D2).
func containerRollFor(kind components.ContainerKind) ContainerRoll {
	if roll, ok := ContainerRolls[kind]; ok {
		return roll
	}
	return ContainerRolls[components.ContainerKindChest]
}

// spawnedContainerKind is what one chest spawn point holds: one draw against
// SackShare, a sack on a hit, else a chest (FS-1D6BX §Requirements 3). Fields'
// clearing points and the floor of buildings draw it; a Spire room that rolled
// a container holds a sack with no draw (FS-KX24C §D R17).
func spawnedContainerKind(r lootRand) components.ContainerKind {
	if r.Float64() < SackShare {
		return components.ContainerKindSack
	}
	return components.ContainerKindChest
}

// containerKindGuardedTreasure is what a guarded treasure-room chest rolls as.
// Roll-only: it is never stored on a ContainerComponent and never reaches the
// wire, where the chest stays a chest. With no ContainerRolls row it rolls a
// chest's odds (FS-1D6BX D2). FS-M8CSE §G R35.
const containerKindGuardedTreasure components.ContainerKind = "guarded_treasure_chest"

// containerKindBetterChest is what a better chest rolls as: the reward chest's
// row, a rarity step up. A hidden room's, the pilgrims' and a challenge
// room's chest are all one. Roll-only, as containerKindGuardedTreasure is: on
// the wire the chest stays a chest. FS-5FZ4J §F R39; FS-KX24C §A R2.
const containerKindBetterChest components.ContainerKind = "better_chest"

// containerKindOf is the kind the container rolls as: what it names, a chest
// when it names none, a better chest as containerKindBetterChest, and a chest
// marked at the build as guarded in a treasure room rolls as
// containerKindGuardedTreasure.
func containerKindOf(container *ecs.Entity) components.ContainerKind {
	kind := components.ContainerKindChest
	if cc, ok := container.GetComponent(ecs.ComponentTypeContainer); ok {
		if c, ok := cc.(*components.ContainerComponent); ok && c.Kind != "" {
			kind = c.Kind
		}
		if c, ok := cc.(*components.ContainerComponent); ok && c.Better {
			return containerKindBetterChest
		}
	}
	if kind == components.ContainerKindChest && inGuardedTreasureRoom(container) {
		return containerKindGuardedTreasure
	}
	return kind
}

// inGuardedTreasureRoom is whether the container was marked at the build as
// standing in a treasure room that had guards placed.
func inGuardedTreasureRoom(container *ecs.Entity) bool {
	gc, ok := container.GetComponent(ecs.ComponentTypeGuarded)
	return ok && gc.(*components.GuardedComponent).TreasureRoom
}

/**
* rollContainer is a placed Spire container's plunder for the drop given, by
* its kind's row: its items (rollContainerItems), then its gold and gem on the
* floor it stands on. FS-KX24C §A R1–R4, R6–R7, R10.
*
* Draws, in order, from r: rollContainerItems', then rollCurrency's. r must be
* set: a Session built as a literal has no chestRand, and a roll on it would
* panic.
**/
func (s *Session) rollContainer(r lootRand, kind components.ContainerKind, drop lootDrop) (Plunder, error) {
	plunder, err := s.rollContainerItems(r, kind, drop)
	if err != nil {
		return Plunder{}, err
	}
	// its gold amount takes the party bonus, counted at the open; its item
	// count, potion and gem chances never do (FS-KX24C §C R14)
	plunder.Gold, plunder.Gem = rollCurrency(r, containerRollFor(kind).Currency,
		floorDepth(s.EntityManager.GetAllEntities()), s.partyBonus())
	return plunder, nil
}

/**
* rollContainerItems is a container's plunder without its currency, a field's
* whole roll: the item count from the kind's row's weights, then each item
* split by type and rolled for the drop a rarity step up by the row's steps,
* then the row's potion bucket, which no step reaches. FS-KX24C §A R3, R5,
* §F R22.
*
* Draws, in order, from r: the item count, when the row has more than one
* outcome, then each item's type draw, then rollPotionBucket's.
**/
func (s *Session) rollContainerItems(r lootRand, kind components.ContainerKind, drop lootDrop) (Plunder, error) {
	roll := containerRollFor(kind)
	n := pickItemCount(r, roll.ItemCounts)
	if n > 0 && s.itemPool.count() <= 0 {
		return Plunder{}, errors.New("item pool was empty")
	}
	drop.RaritySteps += roll.RaritySteps
	items := s.rollItemsBucket(r, n, roll.TypeSplit, drop)
	return Plunder{Items: append(items, s.rollPotionBucket(r, roll.PotionChance)...)}, nil
}
