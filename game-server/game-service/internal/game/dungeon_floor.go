package game

import (
	"fmt"
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/navigation"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
)

/**
* A dungeon floor is a run floor built from the dungeon generator: rooms joined
* by corridors on a grid of cells (FS-KE075 §B, ADR-0061). Its shell walls are
* entities from the generator's rects, its party stands in the start room, its
* stairs in their own far room, the escape door or switch it owes in its owed
* mystery chamber (FS-36KZS §D), its containers one per room, and every body
* on it is placed by drawing walkable cells of the region it belongs in
* (ADR-0061 Decision 8), never by testing "outside every keep-out rect",
* which fails where almost every point is rock.
*
* Room roles stay on the server: the floor map carries the regions, never which
* room is which (FS-KE075 §B R12).
**/

// dungeonParams is the generator's parameter set for a run floor built as a
// dungeon. Every Spire floor is one, on floor 1's set (FS-M8CSE §C R12-13), and
// a sealed one: its stairs in a dead end (FS-5FZ4J §A). The escape door and
// switch hold no room: the floor build asks for an owed chamber on the escape
// plan's floors (FS-36KZS §B R13, R17). A floor that needs its own set is a
// new parameter set here (ADR-0061 Decision 2). A floor of buildings is now
// only what a failed generation leaves.
func dungeonParams() (levelgen.DungeonParams, bool) {
	return levelgen.DungeonFloor1Params, true
}

// dungeonGenerator is the dungeon generator the floor build calls. A session
// holds levelgen.GenerateDungeon; a test injects one that fails, to reach the
// fallback (FS-KE075 §B R17).
type dungeonGenerator func(p levelgen.DungeonParams, seed uint64) (levelgen.DungeonLayout, error)

// dungeonGenerations is how many seeds a dungeon floor is tried with before
// the build falls back to a floor of buildings: the drawn seed, then a fresh
// one (FS-KE075 §B R17). Each runs the generator's own retries.
const dungeonGenerations = 2

// dungeonPlacementAttempts is how many points one placement draws on a
// dungeon floor before it gives up on that region.
const dungeonPlacementAttempts = 200

// fixtureSearchStep is the lattice, in px, a fixture's room is searched on
// when its random draws all miss: finer than the least slack a fixture has in
// one cell, the stairs' 68 px footprint in an 80 px cell leaving 12 px.
const fixtureSearchStep = 10.0

// containerPadding is the ground a container, switch, escape door or stairs
// keeps clear around its footprint, as a floor of buildings keeps for its
// chest and stairs.
const containerPadding = 10.0

// dungeonFloor is one dungeon floor's layout as the floor build and the
// placements read it: the generator's output, plus each cell's region and
// whether it is a doorway, and where its seals stand. It is built once per
// floor, its seals found before it is published, and never written after, so
// any goroutine may read it. One exception: the population, later in the same
// build and under its buildMu, may turn a rolled quiet room's contents to
// monsters (holdTotal); no write comes after the floor map is first
// published, so a later re-publish (a secret door opened) reads them final.
type dungeonFloor struct {
	layout levelgen.DungeonLayout
	// region is each cell's region id, row by row; 0 is rock.
	region []int
	// doorway marks a room's cells 4-adjacent to a corridor, a secret
	// shortcut's mouths (FS-0CQS4 §E R24) and the cells before a mystery
	// chamber's wall row (FS-36KZS §C R24).
	doorway []bool
	// hidden is what each of the layout's hidden rooms holds, by its place
	// in layout.Hidden, as the floor drew it (FS-5FZ4J §F R35, R39)
	hidden []hiddenUse
	// seals are the floor's seals in chain order, where their pieces stand:
	// a later stage's pieces are laid when the stage before it breaks
	// (FS-5FZ4J §B R9)
	seals []sealPlan
	// chasm is where a Chasm lies in the stairs room, nil with none (§E R33)
	chasm *chasmGround
	// respites are the floor's respite rooms and where their fixtures stand,
	// held while it is planned (§G R40)
	respites []respite
	// encounters are the floor's encounters, each its kind, its room and its
	// NPCs' spots: one at most on a Spire floor, one of each of three kinds on
	// the room trial's floor 1 (FS-4EC7Z §A R1-R2; FS-JKGJF §Change: Every
	// variant in the trial, R37)
	encounters []*encounterPlan
	// challenges are the floor's challenge rooms, each its kind and rooms: one
	// at most on a Spire floor, one of each kind in the room trial (FS-9TR4A
	// §A R1-R3, R11)
	challenges []*challengePlan
	// contents is what each room holds, by room index, given once the seals,
	// respites and encounter are planned (FS-KE075 §Change: Room variety R77)
	contents []roomContent
	// reward is what the floor's reward chamber holds, by its roll; none
	// when the floor rolled none or its generator found no room for one
	// (FS-36KZS §E R30-R31)
	reward rewardUse
}

func newDungeonFloor(layout levelgen.DungeonLayout) *dungeonFloor {
	d := &dungeonFloor{
		layout:  layout,
		region:  layout.Grid(),
		doorway: make([]bool, layout.Cols*layout.Rows),
	}
	for _, room := range layout.Rooms {
		for _, c := range room.Doorways {
			d.doorway[c.Y*layout.Cols+c.X] = true
		}
	}
	// a secret shortcut's mouths are kept clear as a doorway is, so nothing
	// laid stops the passage once it opens (FS-0CQS4 §E R24)
	if sc := layout.Shortcut; sc != nil {
		for _, c := range sc.Mouths {
			d.doorway[c.Y*layout.Cols+c.X] = true
		}
	}
	// so are the host room's cells before a mystery chamber's wall row, so
	// nothing laid blocks the wall (FS-36KZS §C R24)
	for _, ch := range layout.Chambers {
		for _, c := range chamberFront(ch) {
			d.doorway[c.Y*layout.Cols+c.X] = true
		}
	}
	return d
}

/**
* generateDungeonFloor draws the floor's seed, generates its layout and finds
* where what it owes (FS-36KZS §D R26), its stairs and seals stand, trying a fresh seed if the
* first is exhausted or leaves a fixture no spot (FS-KE075 §B R14, R17). nil
* when both seeds fail: the floor is then built of buildings so the run still
* plays (ADR-0061 Decision 13, FS-M8CSE §C R15). Nothing is laid yet; a seed
* that fails leaves nothing behind.
**/
func (s *Session) generateDungeonFloor(depth, arriving int) (*dungeonFloor, dungeonFixtures) {
	params, isDungeon := dungeonParams()
	if !isDungeon {
		return nil, dungeonFixtures{}
	}
	// the floor's seals and hidden rooms are drawn once, before its layout,
	// for the delvers alive at its build, the members still arriving among
	// them: the generator is asked for as many hidden rooms as were drawn
	// (FS-5FZ4J §F R35, §B R10)
	alive := s.delversInPlay() + arriving
	// the hallowed altar, standing hidden on this floor, asks for one more
	// hidden room (FS-5FZ4J §G R42)
	draw := s.drawFloor(depth, alive, s.hiddenAltarUses(depth)...)
	params.HiddenRooms = len(draw.hidden)
	params.SecretShortcut = draw.shortcut
	// the escape plan's floors ask for the chamber the escape door or switch
	// stands in (FS-36KZS §B R13)
	params.OwedChamber = s.owedAt(depth) != owedNone

	for try := range dungeonGenerations {
		// drawn from the session's spawn source, so a seeded run builds the
		// same floor every time; logged, so a floor can be reproduced (§A R9)
		seed := uint64(s.spawnRand.IntN(math.MaxInt))
		layout, err := s.generateDungeon(params, seed)
		if err != nil {
			slog.Error("Dungeon floor not generated",
				"sessionID", s.ID, "floor", depth, "seed", seed, "try", try+1, "error", err)
			continue
		}
		if draw.chasmMisfits(layout, s.tuning.forcedSealKind != "") {
			// a stairs room too small for its drawn Chasm: the Chasm is drawn
			// again (FS-5FZ4J §E R33); a Hidden Key in its place asks for its
			// key's room, on a layout of the same seed
			draw = s.redrawChasm(alive, draw)
			if len(draw.hidden) != params.HiddenRooms {
				params.HiddenRooms = len(draw.hidden)
				if layout, err = s.generateDungeon(params, seed); err != nil {
					slog.Error("Dungeon floor not generated",
						"sessionID", s.ID, "floor", depth, "seed", seed, "try", try+1, "error", err)
					continue
				}
			}
		}
		if draw.shortcut && layout.Shortcut == nil {
			slog.Debug("Dungeon floor asked for a secret shortcut has no candidate",
				"sessionID", s.ID, "floor", depth, "seed", seed)
		}
		d := newDungeonFloor(layout)
		d.hidden = draw.hidden
		fixtures, err := s.placeFixtures(depth, d, draw.seals)
		if err != nil {
			// the next seed's floor is placed on empty ground again
			s.objectOccupiedPlaceAreas = nil
			slog.Error("Dungeon floor not laid",
				"sessionID", s.ID, "floor", depth, "seed", seed, "try", try+1, "error", err)
			continue
		}
		// the fountain's room is held after the seals', so it is none of
		// theirs (FS-5FZ4J §G R40, §H R45)
		if draw.fountain {
			s.planRespite(d, respiteFountain, constants.ContainerWidthRadius, constants.ContainerHeightRadius, nil)
		}
		// the merchant's after the fountain's, in a room of its own (FS-9JV5K §A R1)
		if draw.merchant {
			s.planRespite(d, respiteMerchant, constants.ContainerWidthRadius, constants.ContainerHeightRadius, nil)
		}
		// the encounter's after the respites', in a room none of theirs
		// (FS-4EC7Z §A R1-R2)
		if kind, ok := encounterFor(s.spawnRand, depth, s.isTopFloor(depth), s.tuning); ok {
			s.planEncounter(d, kind, nil)
		}
		// the challenge room's after the encounter's, in rooms none of the
		// above hold (FS-9TR4A §A R3)
		s.planChallenge(d, depth)
		// what every other room holds, the claims above made (FS-KE075
		// §Change: Room variety R77)
		d.planContents(depth)
		// the reward chamber last, onto the floor as planned, its roll the
		// seed's and the depth's, no draw of the spawn source: nothing
		// planned above moves (FS-36KZS §E R31-R32)
		s.addRewardChamber(d, params, depth, rewardChamberFor(seed, depth, s.isTopFloor(depth), draw.merchant, s.tuning))
		slog.Debug("Dungeon floor generated",
			"sessionID", s.ID, "floor", depth, "seed", seed, "attempt", layout.Attempt, "rooms", len(layout.Rooms))
		return d, fixtures
	}

	slog.Error("Dungeon floor fell back to a floor of buildings: this floor is a small one",
		"sessionID", s.ID, "floor", depth, "tries", dungeonGenerations)
	return nil, dungeonFixtures{}
}

// dungeonFixtures is where a dungeon floor's owed escape door or switch,
// stairs and seals stand, found before anything is laid. stairs and seals are
// unset on the top floor, owedAt where the floor owes nothing (owedNone).
type dungeonFixtures struct {
	stairs point
	// owed is what the floor owes by the escape plan, standing at owedAt in
	// its owed chamber (FS-36KZS §D R26-R27)
	owed   owedUse
	owedAt point
	// stairsDown is the way down, in the start room, set only on a floor
	// above the run's first (hasStairsDown, FS-2A6D8 §D R20)
	stairsDown    point
	hasStairsDown bool
	// seals are the floor's seals, in chain order (FS-5FZ4J §B R9)
	seals []sealPlan
}

// isTopFloor is whether depth is the floor the run's Spire height names (FS-M8CSE
// §A Requirement 4). Without a run-level entity nothing is the top.
func (s *Session) isTopFloor(depth int) bool {
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	return ok && depth == floor.Count
}

// hasStairs is whether the floor at depth has a way up: every floor but the
// top, and floor 1 is never the top (FS-F6F88 §Requirements 7).
func (s *Session) hasStairs(depth int) bool { return !s.isTopFloor(depth) }

// placeFixtures finds the spot of what the floor owes, the escape door or the
// switch, on its owed chamber's back-row middle cell (FS-36KZS §D R27), and
// the stairs' in their room, each through the occupied-area check; a floor
// that owes nothing places neither. A floor with stairs is sealed by seals,
// its drawn kinds: their pieces are found last (FS-5FZ4J §A R1, §H R45). An error when a room has none: the layout
// cannot be laid (FS-KE075 §B R14).
func (s *Session) placeFixtures(depth int, d *dungeonFloor, seals []components.SealKind) (dungeonFixtures, error) {
	f := dungeonFixtures{owed: s.owedAt(depth)}
	if f.owed != owedNone {
		ch, ok := owedChamberIn(d.layout)
		if !ok {
			return f, fmt.Errorf("the floor owes the escape door or switch but has no owed chamber")
		}
		rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
		if f.owedAt, ok = s.chamberSpot(d, ch, rw, rh); !ok {
			return f, fmt.Errorf("the owed chamber off room %d has no spot", ch.Host)
		}
		s.holdFixture(f.owedAt, rw, rh)
	}
	if s.hasStairs(depth) {
		var err error
		if f.stairs, err = s.placeStairs(d, seals); err != nil {
			return f, err
		}
		if f.seals, err = s.planSeals(depth, d, seals); err != nil {
			return f, err
		}
		d.seals = f.seals
	}
	// the stairs down, in the start room, before the party's formation
	// (FS-2A6D8 §D R20); never a reason to drop the seed
	if f.hasStairsDown = s.hasStairsDown(depth); f.hasStairsDown {
		f.stairsDown = s.placeStairsDown(d, depth)
	}
	return f, nil
}

// placeStairs finds the stairs' spot in their room; past the chasm when a
// seal of the floor is a Chasm, which is found first (FS-5FZ4J §E R33).
func (s *Session) placeStairs(d *dungeonFloor, seals []components.SealKind) (point, error) {
	room := d.layout.Roles.Stairs
	if !slices.Contains(seals, components.SealChasm) {
		at, ok := s.placeFixture(d, room, constants.StairsWidthRadius, constants.StairsHeightRadius)
		if !ok {
			return at, fmt.Errorf("the stairs' room %d has no spot off its doorways", room)
		}
		return at, nil
	}
	var err error
	if d.chasm, err = s.digChasm(d); err != nil {
		return point{}, err
	}
	at, ok := s.placeOnStairsSide(d, d.chasm, constants.StairsWidthRadius, constants.StairsHeightRadius)
	if !ok {
		return at, fmt.Errorf("the stairs' room %d has no spot past its chasm", room)
	}
	return at, nil
}

// layDungeon lays a dungeon floor out: its shell walls, then the escape door
// or switch it owes (FS-36KZS §D R27), the stairs up, the stairs down (above
// the run's first floor, FS-2A6D8 §D R20), and the gate and seal pieces of a
// sealed floor where they were found, its secret doors and hidden rooms'
// contents, its secret shortcut, its fountain, its challenge room (FS-9TR4A),
// its reward chamber's contents (FS-36KZS §E R30), its mystery walls (§C
// R18), then its containers, the tome and altars, its traps, its hidden caches and,
// last, its wall clues. The party and the monsters come after, as on every
// floor (FS-5FZ4J §H R45, FS-0CQS4 §A R3, §D R22).
func (s *Session) layDungeon(depth int, d *dungeonFloor, fixtures dungeonFixtures) {
	// the shell walls belong to no building: a floor map carries them with no
	// house (FS-KE075 §F R31); a wall's top-left is its position, as WallState's
	for _, wall := range d.layout.Walls {
		CreateWallEntity(s.EntityManager, WallConfig{X: wall.X, Y: wall.Y, Width: wall.W, Height: wall.H}, uuid.Nil)
	}

	// the escape door, its lock the plan's, or the switch, in the owed
	// chamber, for the mystery wall laid below to conceal (FS-36KZS §D R27)
	s.layOwed(fixtures.owed, fixtures.owedAt)

	if s.hasStairs(depth) {
		CreateStairsEntity(s.EntityManager, StairsConfig{X: fixtures.stairs.x, Y: fixtures.stairs.y})
	}
	if fixtures.hasStairsDown {
		CreateStairsEntity(s.EntityManager, StairsConfig{X: fixtures.stairsDown.x, Y: fixtures.stairsDown.y, Direction: components.StairsDown})
	}
	s.laySeals(d, fixtures.seals)
	s.layHiddenRooms(d)
	// the secret shortcut over its passage, shut (FS-0CQS4 §E R27, §H R45)
	if sc := d.layout.Shortcut; sc != nil {
		s.laySecretShortcut(cellsOfShortcut(*sc), d.layout.CellSize)
	}
	// the fountain and the merchant, before the containers (FS-5FZ4J §H R45)
	s.layFountain(d)
	s.layMerchant(depth, d)
	// the encounter's NPCs, in a room the containers keep out of (FS-4EC7Z §A R2)
	s.layEncounter(d)
	// the challenge room's chest and pieces, in rooms the containers keep out
	// of (FS-9TR4A §A R3)
	s.layChallenge(d)
	// the reward chamber's merchant or better chest, in its chamber, for the
	// mystery wall laid next to conceal (FS-36KZS §E R30)
	s.layRewardChamber(depth, d)
	// the mystery walls over their chambers, after anything laid in a chamber
	// and before the containers (FS-36KZS §C R18, R21)
	s.layMysteryWalls(d)

	s.layDungeonContainers(d)

	// a tome run's tome or altar, and the hallowed altar when it stands in
	// the open, after the containers (FS-3103M §C R8-R9, FS-5FZ4J §G R42)
	s.layTomeAndAltar(depth, d)
	s.layHallowedAltar(depth, d)
	// the Altar of Transferring Light, on its own stream (FS-544VP §A R6)
	s.layTransferAltar(depth, d)

	// the traps, last of the ground (FS-5FZ4J §H R45), then the hidden
	// caches in the rooms' walls (FS-0CQS4 §A R3)
	s.layTraps(depth, d)
	s.layHiddenCaches(depth, d)
	// the wall clues last, when every target they point at stands (FS-0CQS4
	// §D R22)
	s.layWallClues(depth, d)
}

/**
* placeFixture finds a spot for one of the floor's fixed objects, of half-size
* (rw, rh), in room: on walkable cells of the room, off its doorways, clear of
* what is already placed, through the occupied-area check, and holds it
* (FS-KE075 §B R14). A room whose random draws all miss is searched whole; false
* when even that finds no spot, since a fixture forced onto a doorway or over
* another would break R14.
**/
func (s *Session) placeFixture(d *dungeonFloor, room int, rw, rh float64) (point, bool) {
	at, ok := s.fixtureSpot(d, s.spawnRand, room, rw, rh)
	if ok {
		s.holdFixture(at, rw, rh)
	}
	return at, ok
}

// fixtureSpot is where placeFixture would stand a fixture of half-size (rw,
// rh) in room, its draws from rng, holding nothing.
func (s *Session) fixtureSpot(d *dungeonFloor, rng populationRand, room int, rw, rh float64) (point, bool) {
	region := d.roomRegion(room)
	rw, rh = rw+containerPadding, rh+containerPadding
	need := footing{doorways: offDoorways, free: s.isFree}
	x, y, ok := d.spot(rng, region, rw, rh, need)
	if !ok {
		x, y, ok = d.search(region, rw, rh, need)
	}
	return point{x, y}, ok
}

// holdFixture holds a fixture of half-size (rw, rh) at at, its padding round
// it, as placeFixture does.
func (s *Session) holdFixture(at point, rw, rh float64) {
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, centredArea(at.x, at.y, rw+containerPadding, rh+containerPadding))
}

/**
* layDungeonContainers places the floor's containers (FS-KE075 §B R15, as
* §Change: Room variety R81 has it): a chest in the treasure room, then a sack
* in each room that rolled a container, with no draw against SackShare. A
* Spire chest stands only in a reward place: the treasure room here, and the
* better chests laid elsewhere (FS-KX24C §D R16–R18). A room with no free spot
* is passed over, and logged.
**/
func (s *Session) layDungeonContainers(d *dungeonFloor) {
	for _, room := range d.layout.Roles.Treasure {
		s.placeDungeonContainer(d, room, components.ContainerKindChest)
	}
	for room := range d.layout.Rooms {
		if d.content(room) == contentContainer {
			s.placeDungeonContainer(d, room, components.ContainerKindSack)
		}
	}
}

// placeDungeonContainer stands one container of kind in room, as placeFixture
// stands a fixture, but reports a room with no free spot instead of forcing it.
func (s *Session) placeDungeonContainer(d *dungeonFloor, room int, kind components.ContainerKind) bool {
	rw, rh := constants.ContainerWidthRadius+containerPadding, constants.ContainerHeightRadius+containerPadding
	x, y, ok := d.spot(s.spawnRand, d.roomRegion(room), rw, rh, footing{doorways: offDoorways, free: s.isFree})
	if !ok {
		slog.Warn("Container skipped: its room has no free spot", "sessionID", s.ID, "room", room)
		return false
	}
	s.AddContainer(x, y, kind)
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, centredArea(x, y, rw, rh))
	return true
}

// wallCells is room's floor cells 4-adjacent to rock, off its doorways, row
// by row: where something set in a room's wall stands, a hidden cache
// (FS-0CQS4 §A R2) or a wall clue (§D).
func (d *dungeonFloor) wallCells(room int) []components.Cell {
	var cells []components.Cell
	d.eachRoomCell(room, func(i int) {
		x, y := i%d.layout.Cols, i/d.layout.Cols
		if !d.onFloor(room, x, y) || d.doorway[i] {
			return
		}
		if !d.onRock(x+1, y) && !d.onRock(x-1, y) && !d.onRock(x, y+1) && !d.onRock(x, y-1) {
			return
		}
		cells = append(cells, components.Cell{X: x, Y: y})
	})
	return cells
}

// onRock is whether cell (x, y) is rock: region 0, or off the grid.
func (d *dungeonFloor) onRock(x, y int) bool {
	l := d.layout
	return x < 0 || y < 0 || x >= l.Cols || y >= l.Rows || d.region[y*l.Cols+x] == 0
}

// isFree is whether area overlaps nothing the floor build has placed yet.
func (s *Session) isFree(area PlaceArea) bool { return !s.IsAreaOccupied(area) }

// shuffle puts xs in a random order drawn from rng (Fisher–Yates).
func shuffle[T any](rng populationRand, xs []T) {
	for i := len(xs) - 1; i > 0; i-- {
		j := rng.IntN(i + 1)
		xs[i], xs[j] = xs[j], xs[i]
	}
}

// roomRegion is room's region id: room i is region i+1 (levelgen.DungeonLayout).
func (d *dungeonFloor) roomRegion(room int) int { return d.layout.Rooms[room].Region }

// roomCentre is the centre of room in px.
func (d *dungeonFloor) roomCentre(room int) point {
	r, cell := d.layout.Rooms[room].Rect, d.layout.CellSize
	return point{x: (float64(r.X) + float64(r.W)/2) * cell, y: (float64(r.Y) + float64(r.H)/2) * cell}
}

// regionCells is the cell rects region id covers.
func (d *dungeonFloor) regionCells(region int) []levelgen.CellRect {
	return d.layout.Regions[region-1].Cells
}

// doorwayRule says whether a placed area may overlap a room's doorway cells.
type doorwayRule int

const (
	// onDoorways lets it: the party in its start room
	onDoorways doorwayRule = iota
	// offDoorways keeps it off them: fixtures, containers and monsters
	// (FS-KE075 §B R14, §C R20)
	offDoorways
)

// footing is what a placed area must meet beyond standing on its region: its
// doorway rule, and free, when set, accepting it.
type footing struct {
	doorways doorwayRule
	free     func(PlaceArea) bool
}

// fits is whether an area of half-size (rw, rh) centred on (x, y) stands on
// region and meets need.
func (d *dungeonFloor) fits(x, y float64, region int, rw, rh float64, need footing) bool {
	area := centredArea(x, y, rw, rh)
	return d.stands(area, region, need.doorways) && (need.free == nil || need.free(area))
}

/**
* spot draws a point in region where an area of half-size (rw, rh) centred on
* it stands and meets need, a bounded number of times. The centre is drawn
* uniformly over the region's cells: positive sampling, the point always on
* the ground it is meant for (FS-KE075 §B R16).
**/
func (d *dungeonFloor) spot(rng populationRand, region int, rw, rh float64, need footing) (x, y float64, ok bool) {
	for range dungeonPlacementAttempts {
		x, y = d.draw(rng, region)
		if d.fits(x, y, region, rw, rh, need) {
			return x, y, true
		}
	}
	return 0, 0, false
}

/**
* search walks region's cell rects, row by row on a fixtureSearchStep lattice,
* for the first point where an area of half-size (rw, rh) stands and meets
* need: the whole room looked over when its random draws all missed
* (FS-KE075 §B R14). Deterministic, and only ever a fallback.
**/
func (d *dungeonFloor) search(region int, rw, rh float64, need footing) (x, y float64, ok bool) {
	cell := d.layout.CellSize
	for _, r := range d.regionCells(region) {
		left, top := float64(r.X)*cell+rw, float64(r.Y)*cell+rh
		right, bottom := float64(r.X+r.W)*cell-rw, float64(r.Y+r.H)*cell-rh
		for row := 0; top+float64(row)*fixtureSearchStep <= bottom; row++ {
			y := top + float64(row)*fixtureSearchStep
			for col := 0; left+float64(col)*fixtureSearchStep <= right; col++ {
				if x := left + float64(col)*fixtureSearchStep; d.fits(x, y, region, rw, rh, need) {
					return x, y, true
				}
			}
		}
	}
	return 0, 0, false
}

// draw is a point drawn uniformly over region's cells.
func (d *dungeonFloor) draw(rng populationRand, region int) (x, y float64) {
	rects := d.regionCells(region)
	total := 0
	for _, r := range rects {
		total += r.W * r.H
	}
	n := rng.IntN(total)
	for _, r := range rects {
		if n < r.W*r.H {
			cx, cy := r.X+n%r.W, r.Y+n/r.W
			cell := d.layout.CellSize
			return (float64(cx) + rng.Float64()) * cell, (float64(cy) + rng.Float64()) * cell
		}
		n -= r.W * r.H
	}
	// unreachable: n is drawn below the region's cell count
	first := rects[0]
	return (float64(first.X) + 0.5) * d.layout.CellSize, (float64(first.Y) + 0.5) * d.layout.CellSize
}

/**
* stands reports whether area lies wholly on cells of region: every cell it
* overlaps is walkable and in region, and, under offDoorways, none is a doorway.
* A body centred in the area is then inset from every wall by its half-size,
* diagonal corners included (FS-KE075 §B R16).
**/
func (d *dungeonFloor) stands(area PlaceArea, region int, doorways doorwayRule) bool {
	cell := d.layout.CellSize
	c0, r0 := int(math.Floor(area.X/cell)), int(math.Floor(area.Y/cell))
	c1, r1 := int(math.Ceil((area.X+area.W)/cell))-1, int(math.Ceil((area.Y+area.H)/cell))-1
	if c0 < 0 || r0 < 0 || c1 >= d.layout.Cols || r1 >= d.layout.Rows {
		return false
	}
	for y := r0; y <= r1; y++ {
		for x := c0; x <= c1; x++ {
			c := y*d.layout.Cols + x
			if d.region[c] != region || (doorways == offDoorways && d.doorway[c]) {
				return false
			}
		}
	}
	return true
}

// navGrid is the floor's walkable cells as a navigation grid, for the monster
// AI (FS-KE075 §D R21). A new grid each call: its searches write the grid's own
// scratch, and the floor itself is read by any goroutine.
func (d *dungeonFloor) navGrid() *navigation.Grid {
	walkable := make([]bool, len(d.region))
	for c, region := range d.region {
		walkable[c] = region != 0
	}
	return navigation.NewGrid(d.layout.Cols, d.layout.Rows, d.layout.CellSize, walkable)
}

// regionAt is the region of the cell holding (x, y), 0 on rock or off the grid.
func (d *dungeonFloor) regionAt(x, y float64) int {
	cell := d.layout.CellSize
	cx, cy := int(math.Floor(x/cell)), int(math.Floor(y/cell))
	if cx < 0 || cy < 0 || cx >= d.layout.Cols || cy >= d.layout.Rows {
		return 0
	}
	return d.region[cy*d.layout.Cols+cx]
}

// roomAt is the room whose region holds (x, y), -1 in a corridor, on rock or
// off the grid.
func (d *dungeonFloor) roomAt(x, y float64) int {
	region := d.regionAt(x, y)
	for i, room := range d.layout.Rooms {
		if room.Region == region {
			return i
		}
	}
	return -1
}

// startSpot is where one body stands in the start room: on its walkable cells,
// inset from its walls by a body's radius, with nothing else checked. The
// seat's fallback for an arrival with no kept slot (spawnPoint).
func (d *dungeonFloor) startSpot(rng populationRand) (x, y float64) {
	r := constants.PlayerRadius
	start := d.layout.Roles.Start
	if x, y, ok := d.spot(rng, d.roomRegion(start), r, r, footing{doorways: onDoorways}); ok {
		return x, y
	}
	centre := d.roomCentre(start)
	return centre.x, centre.y
}

// dungeonPartyArea is the w by h area the party's formation stands in on a dungeon
// floor: wholly on the start room's cells and clear of what is placed, so
// every slot in it, inset by half a spacing, is in the start room a body's
// radius clear of its walls (FS-KE075 §B R13). A start room is at least 5x5
// cells, far more than a party needs; a room with no free spot gets the
// formation on its centre, loudly.
func (s *Session) dungeonPartyArea(d *dungeonFloor, w, h float64) PlaceArea {
	start := d.layout.Roles.Start
	if x, y, ok := d.spot(s.spawnRand, d.roomRegion(start), w/2, h/2, footing{doorways: onDoorways, free: s.isFree}); ok {
		return centredArea(x, y, w/2, h/2)
	}
	slog.Error("Party forced onto the start room's centre: no free spot", "sessionID", s.ID)
	centre := d.roomCentre(start)
	return centredArea(centre.x, centre.y, w/2, h/2)
}
