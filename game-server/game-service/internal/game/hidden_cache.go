package game

import (
	"log/slog"
	"math/rand/v2"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
)

/**
* Hidden caches (FS-0CQS4 §A-§C). A hidden cache is a loose stone in a room's
* wall holding a little gold, sometimes a potion, rarely a diamond: a
* container of its own kind, sent to nobody until the party detects it, the
* archers and mercenaries sensing it from much farther than anyone else. It
* opens like a sack and rolls its own row on its first open.
**/

// HiddenCacheCount is how many hidden caches a floor lays: uniform in
// [Min, Max]. FS-0CQS4 §A R1.
type HiddenCacheCount struct {
	Min, Max int
}

// HiddenCachesFloor1 is floor 1's count, HiddenCachesDeeper every floor
// above's: the first floor teaches the find, later ones pay a little more.
// FS-0CQS4 §A R1.
var (
	HiddenCachesFloor1 = HiddenCacheCount{Min: 1, Max: 2}
	HiddenCachesDeeper = HiddenCacheCount{Min: 1, Max: 3}
)

// hiddenCacheStream sets the hidden caches' draws apart from the traps' on
// the same layout seed and depth.
const hiddenCacheStream = 0x0c954

// How near, in cells, a delver's body centre comes to a hidden cache to
// detect it: an archer or a mercenary, and every other class. FS-0CQS4 §B R6.
const (
	HiddenCacheSenseCells  = 5.0
	HiddenCacheNoticeCells = 1.0
)

// hiddenCacheSensers are the classes that sense a hidden cache from
// HiddenCacheSenseCells. FS-0CQS4 §B R6.
var hiddenCacheSensers = []string{"archer", "mercenary"}

// hiddenCacheSensing is a hidden cache's sensing on a floor of cellSize px
// cells, as the DetectionSystem reads it.
func hiddenCacheSensing(cellSize float64) systems.Sensing {
	return systems.Sensing{
		Classes: hiddenCacheSensers,
		Reach:   HiddenCacheSenseCells * cellSize,
		Notice:  HiddenCacheNoticeCells * cellSize,
	}
}

/**
* layHiddenCache stands one shut hidden cache at at, a world point: a
* container of its own kind with a sensed DetectableComponent on its spot,
* colliding with nothing, held in the occupied areas, rolled on its first
* open (FS-0CQS4 §A R4, §B R6, §C R12, §H R45). It reads no dungeon floor, so
* a floor built another way (the dev room trial's) lays one through it too.
**/
func (s *Session) layHiddenCache(at point) *ecs.Entity {
	cache, _ := s.EntityManager.GetEntity(s.AddContainer(at.x, at.y, components.ContainerKindHiddenCache))
	cache.AddComponent(&components.DetectableComponent{Spots: []components.Spot{{X: at.x, Y: at.y}}, Sensed: true})
	s.holdFixture(at, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	return cache
}

/**
* layHiddenCaches lays the dungeon floor at depth's hidden caches, after its
* traps (FS-0CQS4 §A R1-R3): a count drawn from the floor's range, then one in
* each of as many rooms, drawn in turn, as hold a fitting spot. A spot is the
* centre of a room cell beside rock, off the doorways, on no trap and clear of
* what the build has held (hiddenCacheSpot). Never the start, the stairs, a
* hidden or a challenge room, nor the reliquary's key room. A floor short of
* fitting rooms lays fewer.
*
* The draws come from a source seeded by the floor's layout seed and depth,
* apart from the traps' and the session's spawn source, so every other draw of
* the floor build keeps its seeded value.
**/
func (s *Session) layHiddenCaches(depth int, d *dungeonFloor) {
	count := HiddenCachesDeeper
	if depth == firstFloor {
		count = HiddenCachesFloor1
	}
	rng := rand.New(rand.NewPCG(d.layout.Seed, uint64(depth)|hiddenCacheStream<<32))
	want := count.Min + rng.IntN(count.Max-count.Min+1)

	rooms := d.hiddenCacheRooms()
	shuffle(rng, rooms)
	traps := trapCells(s.EntityManager.GetAllEntities())
	laid := 0
	for _, room := range rooms {
		if laid >= want {
			break
		}
		if at, ok := s.hiddenCacheSpot(rng, d, room, traps); ok {
			s.layHiddenCache(at)
			laid++
		}
	}
	if laid < want {
		slog.Debug("Floor short of rooms for its hidden caches", "sessionID", s.ID, "floor", depth, "want", want, "laid", laid)
	}
}

// hiddenCacheRooms is the rooms a hidden cache may stand in: every room but
// the start, the stairs, a hidden and a challenge room, and the reliquary's
// key room. FS-0CQS4 §A R2.
func (d *dungeonFloor) hiddenCacheRooms() []int {
	var rooms []int
	roles := d.layout.Roles
	for room := range d.layout.Rooms {
		if room == roles.Start || room == roles.Stairs || d.isHidden(room) || d.isChallengeRoom(room) || d.isReliquaryKeyRoom(room) {
			continue
		}
		rooms = append(rooms, room)
	}
	return rooms
}

// isReliquaryKeyRoom is whether room is where the floor's reliquary key was
// laid (FS-9TR4A §B R15): a claimed room, kept clear of hidden caches.
func (d *dungeonFloor) isReliquaryKeyRoom(room int) bool {
	c := d.challengePlanOf(components.ChallengeReliquary)
	return c != nil && c.helper == room
}

// hiddenCacheSpot is a hidden cache's spot in room, its cells tried in an
// order drawn from rng: the centre of a wall cell (wallCells) holding no trap
// where a container's footprint stands clear of what is held. False when
// none fits.
func (s *Session) hiddenCacheSpot(rng populationRand, d *dungeonFloor, room int, traps map[components.Cell]bool) (point, bool) {
	cells := d.wallCells(room)
	shuffle(rng, cells)
	rw, rh := constants.ContainerWidthRadius+containerPadding, constants.ContainerHeightRadius+containerPadding
	need := footing{doorways: offDoorways, free: s.isFree}
	for _, c := range cells {
		at := d.cellCentre(c)
		if !traps[c] && d.fits(at.x, at.y, d.roomRegion(room), rw, rh, need) {
			return at, true
		}
	}
	return point{}, false
}

// trapCells is the cells the floor's traps lie on.
func trapCells(entities []*ecs.Entity) map[components.Cell]bool {
	cells := map[components.Cell]bool{}
	for _, e := range entities {
		if tc, ok := e.GetComponent(ecs.ComponentTypeTrap); ok {
			cells[tc.(*components.TrapComponent).Cell] = true
		}
	}
	return cells
}
