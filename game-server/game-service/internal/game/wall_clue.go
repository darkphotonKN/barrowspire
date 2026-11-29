package game

import (
	"cmp"
	"log/slog"
	"math"
	"math/rand/v2"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/**
* Wall clues (FS-0CQS4 §D). A wall clue is scratched marks on a room's wall
* that point the way to something hidden on the floor: a hidden room, a
* hidden cache or the reliquary's key. It is a lore piece, always sent, never
* detected or concealed, read on interact for a direction only. It always
* points at a real target, so reading one always pays.
**/

// WallCluesMax is the most wall clues a floor lays, one per target. FS-0CQS4
// §D R17.
const WallCluesMax = 2

// ReasonWallClue is a wall clue's read: its target kind and the way to it.
// FS-0CQS4 §D R20.
const ReasonWallClue = "wall_clue"

// wallClueStream sets the wall clues' draws apart from the hidden caches' and
// the traps' on the same layout seed and depth.
const wallClueStream = 0x0c1e

/**
* layWallClue stands one wall clue at at, a world point, pointing at target
* as kind: a lore piece sent with no detection, held in the occupied areas,
* read on interact (FS-0CQS4 §D R19-R20, §H R45). It reads no dungeon floor,
* so a floor built another way (the dev room trial's) lays one through it
* too; its cell is at's in the floor's cell grid.
**/
func (s *Session) layWallClue(at, target point, kind components.ClueTarget) *ecs.Entity {
	size := s.bookCellSize()
	clue := CreateLorePieceEntity(s.EntityManager, LorePieceConfig{
		Kind:   components.LoreWallClue,
		X:      at.x,
		Y:      at.y,
		Cell:   components.Cell{X: int(math.Floor(at.x / size)), Y: int(math.Floor(at.y / size))},
		Points: kind,
		Target: components.Spot{X: target.x, Y: target.y},
	})
	s.holdFixture(at, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	return clue
}

// readWallClue answers a read of a wall clue in reach: its target kind and the
// unit vector, in world axes, from the clue to its target, rounded to two
// places. It reads the same for the floor's life, its target found or not,
// and wakes nothing. FS-0CQS4 §D R20-R21.
func (s *Session) readWallClue(playerID uuid.UUID, piece *ecs.Entity, lore *components.LorePieceComponent) {
	tc, _ := piece.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	x, y := towardTarget(point{at.X, at.Y}, point{lore.Target.X, lore.Target.Y})
	if err := s.sender.SendMessageToPlayer(playerID, types.Message{
		Action: string(constants.ActionInteract),
		Payload: map[string]interface{}{
			"success": true,
			"reason":  ReasonWallClue,
			"target":  string(lore.Points),
			"toward":  map[string]float64{"x": x, "y": y},
		},
	}); err != nil {
		slog.Debug("Could not tell the reader the wall clue's way", "player_id", playerID, "error", err)
	}
}

// towardTarget is the unit vector from from to to, each axis rounded to two
// places; still when the two are one point.
func towardTarget(from, to point) (x, y float64) {
	dx, dy := to.x-from.x, to.y-from.y
	length := math.Hypot(dx, dy)
	if length == 0 {
		return 0, 0
	}
	return math.Round(dx/length*100) / 100, math.Round(dy/length*100) / 100
}

// wallClueTarget is one real target a wall clue may point at: its kind, its
// point and the room holding it (a hidden room's, for its secret door).
type wallClueTarget struct {
	kind components.ClueTarget
	at   point
	room int
}

/**
* wallClueTargets is every target on d's floor a wall clue may point at, in
* the order the floor's clues take them (FS-0CQS4 §D R16-R17): the
* reliquary's key first, where it lies, on a floor holding one; then each
* hidden room, at its secret door's first cell, and each hidden cache,
* shuffled by rng.
**/
func (s *Session) wallClueTargets(rng populationRand, d *dungeonFloor) []wallClueTarget {
	var targets []wallClueTarget
	if room, at, ok := d.reliquaryKey(); ok {
		targets = append(targets, wallClueTarget{kind: components.ClueReliquaryKey, at: at, room: room})
	}
	var drawn []wallClueTarget
	for _, h := range d.layout.Hidden {
		door := d.cellCentre(components.Cell{X: h.Barrier.X, Y: h.Barrier.Y})
		drawn = append(drawn, wallClueTarget{kind: components.ClueHiddenRoom, at: door, room: h.Room})
	}
	var caches []wallClueTarget
	for _, e := range s.EntityManager.GetAllEntities() {
		cc, ok := e.GetComponent(ecs.ComponentTypeContainer)
		if !ok || cc.(*components.ContainerComponent).Kind != components.ContainerKindHiddenCache {
			continue
		}
		tc, _ := e.GetComponent(ecs.ComponentTypeTransform)
		at := tc.(*components.TransformComponent)
		caches = append(caches, wallClueTarget{kind: components.ClueHiddenCache, at: point{at.X, at.Y}, room: d.roomAt(at.X, at.Y)})
	}
	// the entity manager lists in no fixed order: the spots give one, so a
	// seed lays the same clues every time
	slices.SortFunc(caches, func(a, b wallClueTarget) int {
		return cmp.Or(cmp.Compare(a.at.y, b.at.y), cmp.Compare(a.at.x, b.at.x))
	})
	drawn = append(drawn, caches...)
	shuffle(rng, drawn)
	return append(targets, drawn...)
}

/**
* layWallClues lays the dungeon floor at depth's wall clues, last of the
* build, when every target stands (FS-0CQS4 §D R17-R18, R22): the floor's
* targets in wallClueTargets' order, the reliquary's key ahead of the
* shuffled rest, then one clue each, up to WallCluesMax, in the eligible
* room nearest the target, on a spot by the hidden caches' rule (a wall cell
* off the doorways, on no trap, clear of what is held). A target with no
* eligible room, or whose room has no fitting spot, gets none. A floor with no
* target lays none.
*
* The draws come from a source seeded by the floor's layout seed and depth,
* apart from every other draw of the floor build.
**/
func (s *Session) layWallClues(depth int, d *dungeonFloor) {
	s.layWallCluesUpTo(depth, d, WallCluesMax, nil)
}

/**
* layWallCluesUpTo is layWallClues laying at most most clues, each only in a
* room free accepts on top of the clues' own eligibility (nil: any eligible
* room), and reporting the rooms they stand in. The dev room trial
* (FS-JKGJF R13) lays its one clue through it, kept off the rooms its other
* kinds took; a Spire floor's draws are layWallClues' unchanged.
**/
func (s *Session) layWallCluesUpTo(depth int, d *dungeonFloor, most int, free func(room int) bool) []int {
	rng := rand.New(rand.NewPCG(d.layout.Seed, uint64(depth)|wallClueStream<<32))
	targets := s.wallClueTargets(rng, d)
	if len(targets) == 0 {
		slog.Debug("Floor has nothing for a wall clue to point at", "sessionID", s.ID, "floor", depth)
		return nil
	}
	traps := trapCells(s.EntityManager.GetAllEntities())
	var laid []int
	for _, target := range targets {
		if len(laid) >= most {
			break
		}
		room, ok := d.nearestClueRoom(target, free)
		if !ok {
			slog.Debug("No room for a wall clue to stand in", "sessionID", s.ID, "floor", depth, "target", target.kind)
			continue
		}
		at, ok := s.hiddenCacheSpot(rng, d, room, traps)
		if !ok {
			slog.Debug("No wall spot for a wall clue", "sessionID", s.ID, "floor", depth, "room", room, "target", target.kind)
			continue
		}
		s.layWallClue(at, target.at, target.kind)
		laid = append(laid, room)
	}
	return laid
}

// nearestClueRoom is the eligible room whose centre cell is nearest target in
// a straight line: never a hidden, the stairs or a challenge room, nor the
// room holding the target, and one free accepts when free is set. False when
// no room is eligible. FS-0CQS4 §D R18.
func (d *dungeonFloor) nearestClueRoom(target wallClueTarget, free func(room int) bool) (int, bool) {
	best, bestDist := -1, math.Inf(1)
	for room := range d.layout.Rooms {
		if room == target.room || room == d.layout.Roles.Stairs || d.isHidden(room) || d.isChallengeRoom(room) {
			continue
		}
		if free != nil && !free(room) {
			continue
		}
		centre := d.cellCentre(d.cellOf(d.roomCentre(room)))
		if dist := math.Hypot(centre.x-target.at.x, centre.y-target.at.y); dist < bestDist {
			best, bestDist = room, dist
		}
	}
	return best, best >= 0
}
