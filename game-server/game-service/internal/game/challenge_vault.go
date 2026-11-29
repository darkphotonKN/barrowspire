package game

import (
	"errors"
	"fmt"
	"log/slog"
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

/**
* The portcullis vault (FS-9TR4A §C): a reward chest in a spare dead end, shut
* off by a portcullis over the dead end's barrier cells. A winch in a nearby
* ordinary room opens it for a window, sized by who is in play at the pull,
* and once the window has run out it drops on the first tick no delver stands
* in the vault and no body over its cells, so nobody is ever shut in. Heave
* lifts it for good. The way for anyone is the winch and a walk (R26).
**/

// vaultFits picks the vault's rooms (R4, R20): the first spare dead end, in
// room order, that is an ordinary room and has a winch room: of the other
// ordinary rooms, nearest first by walk from its barrier, the first whose
// winch spot is WinchWalkMinCells..WinchWalkMaxCells by walk from the
// nearest barrier cell, the vault holding a spot for its chest. It draws
// nothing. False when no spare dead end has one.
func (s *Session) vaultFits(d *dungeonFloor) (vault levelgen.BarredRoom, winchRoom int, ok bool) {
	ordinary := d.ordinaryRooms()
	for _, spare := range d.layout.Spare {
		if !slices.Contains(ordinary, spare.Room) {
			continue
		}
		field := d.barrierWalk(spare)
		rooms := slices.DeleteFunc(slices.Clone(ordinary), func(room int) bool {
			return room == spare.Room || d.roomWalk(field, room) < 0
		})
		slices.SortStableFunc(rooms, func(a, b int) int { return d.roomWalk(field, a) - d.roomWalk(field, b) })
		for _, room := range rooms {
			if _, _, err := s.vaultSpots(d, spare, room); err == nil {
				return spare, room, true
			}
		}
	}
	return levelgen.BarredRoom{}, 0, false
}

// spareRoom is the layout's spare dead end of room; false when room is none.
func (d *dungeonFloor) spareRoom(room int) (levelgen.BarredRoom, bool) {
	i := slices.IndexFunc(d.layout.Spare, func(b levelgen.BarredRoom) bool { return b.Room == room })
	if i < 0 {
		return levelgen.BarredRoom{}, false
	}
	return d.layout.Spare[i], true
}

// barrierWalk is the 4-neighbour walk in cells over d's layout from the
// nearest of vault's barrier cells, -1 where unreachable.
func (d *dungeonFloor) barrierWalk(vault levelgen.BarredRoom) []int {
	var field []int
	for _, c := range cellsOf(vault.Barrier) {
		dist := d.walkFrom(c)
		if field == nil {
			field = dist
			continue
		}
		for i, w := range dist {
			if w >= 0 && (field[i] < 0 || w < field[i]) {
				field[i] = w
			}
		}
	}
	return field
}

// vaultSpots is where vault's chest and winchRoom's winch stand, drawn from a
// stream of the layout's seed and the rooms given, holding nothing: the winch
// at a fixture spot whose walk to the barrier lies in the band (R20), the
// chest at a fixture spot in the vault (R21). An error names what is missing.
func (s *Session) vaultSpots(d *dungeonFloor, vault levelgen.BarredRoom, winchRoom int) (chestAt, winchAt point, err error) {
	rng := rand.New(rand.NewPCG(d.layout.Seed^challengeSpotStream, uint64(vault.Room)<<32|uint64(winchRoom)))
	rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
	winchAt, ok := s.fixtureSpot(d, rng, winchRoom, rw, rh)
	if !ok {
		return point{}, point{}, fmt.Errorf("the winch's room %d has no spot off its doorways", winchRoom)
	}
	c := d.cellOf(winchAt)
	if walk := d.barrierWalk(vault)[c.Y*d.layout.Cols+c.X]; walk < WinchWalkMinCells || walk > WinchWalkMaxCells {
		return point{}, point{}, fmt.Errorf("the winch in room %d is %d cells from the portcullis, out of %d..%d",
			winchRoom, walk, WinchWalkMinCells, WinchWalkMaxCells)
	}
	chestAt, ok = s.fixtureSpot(d, rng, vault.Room, rw, rh)
	if !ok {
		return point{}, point{}, fmt.Errorf("the vault's room %d has no spot off its doorways", vault.Room)
	}
	return chestAt, winchAt, nil
}

/**
* layVault lays a portcullis vault (R9, R20-R21): a better chest, laid by
* layBetterChest so it rolls the reward chest's row (R10), at a fixture spot in
* vault's room; a shut portcullis over vault's barrier cells; a winch at a
* fixture spot in winchRoom, within the walk band of it, its spot held so
* nothing laid after stands on it; and the challenge's floor entity. The
* winch room stays an ordinary room (amended 2026-11-29). It needs no floor draw, no stream state and no room contents
* plan. On a missing spot, a winch out of the band, or a floor that already
* holds a vault or a challenge in either room (R11), it lays nothing and
* errors.
**/
func (s *Session) layVault(d *dungeonFloor, vault levelgen.BarredRoom, winchRoom int) error {
	rooms := len(d.layout.Rooms)
	switch {
	case vault.Room == winchRoom || vault.Room < 0 || winchRoom < 0 || vault.Room >= rooms || winchRoom >= rooms:
		return fmt.Errorf("a vault needs two rooms of the floor's %d, given %d and %d", rooms, vault.Room, winchRoom)
	case vault.Barrier.W*vault.Barrier.H <= 0:
		return fmt.Errorf("the vault's room %d has no barrier cells", vault.Room)
	}
	if err := d.challengeFree(components.ChallengeVault, vault.Room, winchRoom); err != nil {
		return err
	}
	chestAt, winchAt, err := s.vaultSpots(d, vault, winchRoom)
	if err != nil {
		return err
	}
	rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
	s.holdFixture(chestAt, rw, rh)
	s.holdFixture(winchAt, rw, rh)

	chest := s.layBetterChest(chestAt)
	barrier := s.layBarrier(d, components.BarrierPortcullis, vault.Barrier)
	state := &components.ChallengeComponent{Kind: components.ChallengeVault, Chest: chest.ID, Portcullis: barrier.ID}
	challenge := s.EntityManager.CreateEntity()
	challenge.AddComponent(state)
	winch := s.EntityManager.CreateEntity()
	winch.AddComponent(&components.ChallengePieceComponent{Kind: components.ChallengePieceWinch, Challenge: challenge.ID, Cell: d.cellOf(winchAt)})
	winch.AddComponent(components.NewTransformComponent(winchAt.x, winchAt.y))
	winch.AddComponent(components.NewInteractableComponent(constants.DefaultInteractableRange))
	barrier.AddComponent(&components.PortcullisComponent{Room: vault.Room, Winch: winch.ID})

	d.recordChallenge(&challengePlan{
		kind:          components.ChallengeVault,
		challengeSite: challengeSite{room: vault.Room, helper: winchRoom},
		state:         state,
	})
	// a floor already planned, the room trial's, reads the vault as the
	// challenge's room from now on; the winch room keeps what it holds
	if d.contents != nil {
		d.contents[vault.Room] = contentRole
	}
	slog.Debug("Portcullis vault laid", "sessionID", s.ID, "room", vault.Room, "winch_room", winchRoom)
	return nil
}

// ErrPortcullisOpen refuses lifting a portcullis already open with no window
// running: lifted for good by an earlier Heave, or held open after its window
// ran out until the way is clear. FS-9TR4A §C R24.
var ErrPortcullisOpen = errors.New("the portcullis is already open")

// The portcullis's reasons: an interact on a shut one is refused
// portcullis_shut (§C R25), and a Heave on one already open portcullis_open
// (§C R24, §E R37).
const (
	RefusalPortcullisShut = "portcullis_shut"
	RefusalPortcullisOpen = "portcullis_open"
)

// winchWindow is the window a pull starts with inPlay delvers in play:
// WinchWindowSolo for one, else WinchWindow (§C R22).
func winchWindow(inPlay int) float64 {
	if inPlay == 1 {
		return WinchWindowSolo
	}
	return WinchWindow
}

// portcullisState is e's portcullis state; false when e is no portcullis.
func portcullisState(e *ecs.Entity) (*components.PortcullisComponent, bool) {
	pc, ok := e.GetComponent(ecs.ComponentTypePortcullis)
	if !ok {
		return nil, false
	}
	return pc.(*components.PortcullisComponent), true
}

/**
* pullWinch answers a pull of the winch in reach (R22): it opens its
* portcullis and starts its window, sized by who is in play now; a pull while
* one runs, or while the portcullis is held after one, starts it afresh. A
* portcullis Heave lifted for good has no window to start. It wakes nothing.
**/
func (s *Session) pullWinch(playerID uuid.UUID, winch *ecs.Entity, piece *components.ChallengePieceComponent) error {
	challenge, ok := s.challengeState(piece.Challenge)
	if !ok {
		return fmt.Errorf("winch %s names no challenge", winch.ID)
	}
	barrier, ok := s.EntityManager.GetEntity(challenge.Portcullis)
	if !ok {
		return fmt.Errorf("winch %s's portcullis is gone", winch.ID)
	}
	pc, ok := portcullisState(barrier)
	if !ok {
		return fmt.Errorf("winch %s's portcullis %s is no portcullis", winch.ID, barrier.ID)
	}
	if pc.Lifted {
		return nil
	}
	pc.WindowLeft = winchWindow(s.delversInPlay())
	s.standPortcullis(barrier, pc, true)
	slog.Debug("Winch pulled", "sessionID", s.ID, "player_id", playerID, "seconds", pc.WindowLeft)
	return nil
}

// standPortcullis opens or shuts the portcullis barrier, its grid cells and
// its winch's active with it, which shows it open whatever opened it (§E R32).
func (s *Session) standPortcullis(barrier *ecs.Entity, pc *components.PortcullisComponent, open bool) {
	if open {
		s.openBarrier(barrier)
	} else {
		s.closeBarrier(barrier)
	}
	if winch, ok := s.EntityManager.GetEntity(pc.Winch); ok {
		if cp, ok := winch.GetComponent(ecs.ComponentTypeChallengePiece); ok {
			cp.(*components.ChallengePieceComponent).Active = open
		}
	}
}

/**
* watchPortcullises runs every winch window down by the tick (R22-R23). Once a
* window has run out, its portcullis shuts on the first tick no delver in play
* stands in its vault room and no body (delver, ally, hound, monster) stands
* over its cells: until then it holds, so nobody is shut in and it never drops
* on a body. One lifted for good never shuts.
**/
func (s *Session) watchPortcullises(dt float64, entities []*ecs.Entity) {
	d := s.dungeon
	if d == nil {
		return
	}
	for _, e := range entities {
		pc, ok := portcullisState(e)
		if !ok || pc.Lifted || !barrierOpen(e) {
			continue
		}
		if pc.WindowLeft > 0 {
			if pc.WindowLeft -= dt; pc.WindowLeft > 0 {
				continue
			}
			pc.WindowLeft = 0
		}
		if s.vaultHeld(d, e, pc, entities) {
			continue
		}
		s.standPortcullis(e, pc, false)
		slog.Debug("Portcullis dropped", "sessionID", s.ID, "room", pc.Room)
	}
}

// vaultHeld is whether the open portcullis must hold: a delver in play stands
// in its vault room, or a body over its cells (R23).
func (s *Session) vaultHeld(d *dungeonFloor, barrier *ecs.Entity, pc *components.PortcullisComponent, entities []*ecs.Entity) bool {
	for _, e := range entities {
		if systems.BodyKindOf(e) != systems.BodyDelver {
			continue
		}
		if tc, ok := e.GetComponent(ecs.ComponentTypeTransform); ok {
			if at := tc.(*components.TransformComponent); d.roomAt(at.X, at.Y) == pc.Room {
				return true
			}
		}
	}
	bc, _ := barrier.GetComponent(ecs.ComponentTypeBarrier)
	for _, c := range bc.(*components.BarrierComponent).Cells {
		if systems.BodyOverlapsCell(c, d.layout.CellSize, entities) {
			return true
		}
	}
	return false
}

// reachPortcullis answers an interact on a portcullis in reach (R25): a shut
// one will not lift by hand, portcullis_shut; an open one is refused as an
// open secret door is, door_open.
func (s *Session) reachPortcullis(playerID uuid.UUID, barrier *ecs.Entity) error {
	if barrierOpen(barrier) {
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the portcullis stands open", RefusalDoorOpen, nil)
		return nil
	}
	s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the portcullis will not lift by hand", RefusalPortcullisShut, nil)
	return nil
}

/**
* LiftPortcullis is the lift entry point, the server side of Heave on a
* portcullis (R24): it opens the portcullis portcullisID for the floor's life
* for lifter, a member id. Any window stops and none drops it again. Refused,
* the portcullis as it was: ErrEntityNotFound for no portcullis (the gate, a
* secret door and a pit are none), ErrPortcullisOpen for one open with no
* window running, lifted for good already or held after its window. It checks
* no reach: the page that calls it does. Call it on the tick, as every world
* change is made.
**/
func (s *Session) LiftPortcullis(portcullisID, lifter uuid.UUID) error {
	barrier, ok := s.EntityManager.GetEntity(portcullisID)
	if !ok {
		return ErrEntityNotFound
	}
	pc, ok := portcullisState(barrier)
	if !ok {
		return ErrEntityNotFound
	}
	if pc.Lifted || (barrierOpen(barrier) && pc.WindowLeft <= 0) {
		return ErrPortcullisOpen
	}
	pc.Lifted, pc.WindowLeft = true, 0
	s.standPortcullis(barrier, pc, true)
	slog.Info("Portcullis lifted for good", "sessionID", s.ID, "lifter", lifter)
	return nil
}
