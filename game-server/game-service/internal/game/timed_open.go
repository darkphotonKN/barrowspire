package game

import (
	"fmt"
	"log/slog"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* Timed container opening (FS-MQYEX, owner, playtest 2026-11-11): in a run a
* shut chest or sack no longer opens on the reach. The reach starts the
* delver's timed open, the tick counts it, and when its time has passed the
* container opens exactly as an open always has. A drop pile, an open
* container, and every container in the hub and the fields open as before.
**/

// TimedOpenDuration is the seconds of simulation time a run's shut chest or
// sack takes to open. FS-MQYEX's named tunable (D15).
const TimedOpenDuration = 1.5

/**
* opensThroughTimedOpen is whether a reach for the target starts a timed open
* rather than opening it: a shut chest or sack in a run (FS-MQYEX
* §Requirements 1). A drop pile is never shut, and the hub and the fields have
* no timed opens.
**/
func (s *Session) opensThroughTimedOpen(target *ecs.Entity) bool {
	if s.worldType != types.WorldTypeRun || !target.HasComponent(ecs.ComponentTypeContainer) {
		return false
	}
	oc, ok := target.GetComponent(ecs.ComponentTypeOpenable)
	return ok && !oc.(*components.OpenableComponent).IsOpen
}

/**
* openContainer opens the container, the one way a container opens: it shows
* open and never closes, and on its first open its plunder is rolled once for
* its kind (FS-3QHQZ §Requirements 19, FS-1D6BX §Requirements 4, FS-KX24C §A
* R1). The plunder's items become its item list; its gold and gem go to the
* currency seam with the container, which holds them for a take (FS-KX24C §E
* R19–R20, FS-T60CR §B R8). Opening takes nothing. An empty roll still leaves
* it opened. A drop pile is laid opened, so it rolls nothing here.
**/
func (s *Session) openContainer(container *ecs.Entity, openable *components.OpenableComponent) error {
	// only open, never close (chest stays open once opened)
	openable.IsOpen = true

	if openable.HasBeenOpened {
		return nil
	}
	openable.HasBeenOpened = true

	// roll the plunder on first open: the Spire's roll for the container's
	// kind, or a field's derived from it
	plunder, err := s.rollChest(containerKindOf(container))
	if err != nil {
		return fmt.Errorf("failed to generate container items: %w", err)
	}

	itemIDsComponent, hasItemIDs := container.GetComponent(ecs.ComponentTypeItemIDList)
	if !hasItemIDs {
		slog.Error("Failed to retrieve container entity itemIDs component", "targetEntityID", container.ID)
		return fmt.Errorf("Error when attempting to retrieve container entity itemIDs component with entityID %s", container.ID)
	}

	// relate the container with the newly generated items
	itemIDsComponent.(*components.ItemIDListComponent).ItemIDs = plunder.Items

	from := plunderSource{ContainerID: container.ID}
	if tc, ok := container.GetComponent(ecs.ComponentTypeTransform); ok {
		at := tc.(*components.TransformComponent)
		from.X, from.Y = at.X, at.Y
	}
	s.holdRunCurrency(plunder, from)
	return nil
}

/**
* advanceTimedOpens is a run's timed opens on its tick, after the tick's
* movement and combat: one its delver moved, was hit, attacked or left reach
* of is cancelled, the rest count the tick, and one whose time has passed does
* what its target kind says: opens its container, opens the secret door it
* searched, ends a prayer at the hallowed altar, forces a locked reliquary
* open, opens the mystery wall it shifted, or sends an offering's find home
* (FS-MQYEX §Requirements 4–10, 28; FS-5FZ4J §F R38, §G R43; FS-9TR4A §B
* R17; FS-36KZS §C R20; FS-544VP §B R14). attackers is the bodies whose
* attack or cast went off in the tick's combat. The first to finish on a
* target completes it, once, for every delver who was working it: the
* others' timed opens end on the same tick (§Requirements 16–17); an offering
* is each delver's own and ends no other (FS-544VP §B R13). Nothing
* is sent, for a cancel either: the next state shows the target open, or no
* timed open.
**/
func (s *Session) advanceTimedOpens(deltaTime float64, entities []*ecs.Entity, attackers []uuid.UUID) {
	for _, done := range systems.NewTimedOpenSystem(s.EntityManager).Update(deltaTime, entities, attackers) {
		target, ok := s.EntityManager.GetEntity(done.TargetID)
		if !ok {
			continue
		}
		switch done.TargetKind {
		case components.TimedTargetSearch:
			s.openSecretDoor(target)
		case components.TimedTargetShift:
			s.openMysteryWall(target)
		case components.TimedTargetPray:
			s.completePrayer(target)
		case components.TimedTargetForce:
			s.completeForce(target, done.DelverEntityID)
		case components.TimedTargetOffer:
			s.completeOffering(done.DelverEntityID, target, done.ItemID)
		default:
			s.completeTimedContainerOpen(target, done.DelverEntityID)
		}
	}
}

// completeTimedContainerOpen opens the container a timed open finished on; a
// dais chest's items then land at a far opener's feet.
func (s *Session) completeTimedContainerOpen(container *ecs.Entity, delverID uuid.UUID) {
	oc, ok := container.GetComponent(ecs.ComponentTypeOpenable)
	if !ok {
		return
	}
	if err := s.openContainer(container, oc.(*components.OpenableComponent)); err != nil {
		slog.Error("Failed to open a container at the end of its timed open",
			"container_entity_id", container.ID,
			"delver_entity_id", delverID,
			"error", err)
		return
	}
	// a dais chest opened from afar empties at its opener's feet, its held
	// currency with its items (FS-9TR4A §D R30)
	s.pileFarDaisChest(container, delverID)
}
