package game

import (
	"cmp"
	"log/slog"
	"math"
	"slices"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// partySpacing is the distance between neighbouring delvers in the party's
// formation: a body's width and a small gap, so no two overlap.
const partySpacing = 2*constants.PlayerRadius + 10

// partyPlacementAttempts is how many random spots the party tries before the
// placement falls back to scanning the floor.
const partyPlacementAttempts = 100

/**
* gatherParty sets the floor's party down together: one random spawn point on
* open ground, every living, non-escaped delver in a tight formation around it.
* There is no party system yet, so everyone in the run is the party.
*
* It runs on every floor, the first included, after the floor's layout and
* before its monsters, so the monsters spawn clear of where the party stands.
* The spot keeps clear of every occupied area of the floor, as the stairs do,
* and like the stairs it never fails: random spots first, then a scan of the
* floor for the first free one, then the middle of a full floor. The spot is
* drawn from the session's spawn source, so a seeded run places its party, and
* the monsters kept clear of it, the same way every time. Once the party
* stands, its formation is taken ground, so nothing placed after it lands on a
* delver.
*
* expected is how many matched players are not seated yet (FS-K2HKP R18). The
* formation is sized for the seated and the expected together; the seated take
* the first spots, and the rest are kept as arrival slots for the expected to
* take as they are seated (takeArrivalSlotLocked). Only the first floor has
* any expected; on every other floor this is 0 and the formation is exactly
* the seated party's.
*
* It returns the area the formation stands in, false when there is no one to
* set down.
**/
func (s *Session) gatherParty(expected int) (PlaceArea, bool) {
	if s.worldType != types.WorldTypeRun {
		return PlaceArea{}, false
	}

	// FS-K2HKP R18: spots an earlier floor kept for arrivals are on ground that
	// is gone; this floor keeps its own, or none
	s.clearArrivalSlots()

	party := livingParty(s.EntityManager.GetAllEntities())

	// FS-K2HKP R18: the formation is sized for the whole matched party, so a
	// handoff player arriving later stands with the rest, not at a random spot
	size := len(party) + expected
	if size == 0 {
		return PlaceArea{}, false
	}

	w, h := formationSize(size)
	area := s.partyArea(w, h)
	slots := standInFormation(party, area, size)

	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, area)

	// FS-K2HKP R18: what the seated did not take waits for the handoff players
	if expected > 0 {
		s.mu.Lock()
		s.arrivalSlots = slots[len(party):]
		s.mu.Unlock()
	}
	return area, true
}

/**
* standPartyBeside sets the living party down on a kept floor coming back to
* it, beside the stairs it came by: the floor's stairs leading direction, its
* stairs up coming down and its stairs down coming up (FS-2A6D8 §C R16). The
* formation stands as near them as free walkable ground allows, clear of the
* walls, of the stairs' footprint and of everything else standing on the floor;
* on a dungeon floor in the stairs' own room. A kept monster is never moved to
* make room (§C R17).
*
* Unlike gatherParty it holds no ground: the floor was placed once, at its
* build, and a return adds no occupied area, however many round trips there are.
**/
func (s *Session) standPartyBeside(direction components.StairsDirection) {
	// FS-K2HKP R18: arrivals only ever wait on the first floor's first build
	s.clearArrivalSlots()

	entities := s.EntityManager.GetAllEntities()
	party := livingParty(entities)
	if len(party) == 0 {
		return
	}
	w, h := formationSize(len(party))

	stairs, ok := stairsLeading(entities, direction)
	if !ok {
		// a floor always has the stairs it was left by
		slog.Error("Party set down off its stairs: the kept floor has none that way",
			"sessionID", s.ID, "direction", direction)
		standInFormation(party, s.partyArea(w, h), len(party))
		return
	}
	tc, _ := stairs.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	standInFormation(party, s.arrivalArea(entities, point{at.X, at.Y}, w, h), len(party))
}

/**
* arrivalArea is the w by h area nearest to the stairs at at that the party's
* formation may stand in on the floor as it stands: clear of everything a
* monster keeps off (the stairs, fixtures, walls, buildings) and of the
* floor's traps. On a dungeon floor it lies wholly on walkable cells of the
* stairs' room, so every slot in it is a body's radius clear of the walls.
* A room with no free spot gets the formation on its centre, loudly, as a
* full floor of buildings gets it on its middle.
**/
func (s *Session) arrivalArea(entities []*ecs.Entity, at point, w, h float64) PlaceArea {
	keepOut := mapKeepOut(entities)
	if s.dungeon != nil {
		keepOut = append(keepOut, trapAreas(entities, s.dungeon.layout.CellSize)...)
	}
	free := func(area PlaceArea) bool {
		return !slices.ContainsFunc(keepOut, func(taken PlaceArea) bool { return overlapping(area, taken) })
	}

	if d := s.dungeon; d != nil {
		if room := d.roomAt(at.x, at.y); room >= 0 {
			region := d.roomRegion(room)
			fits := func(area PlaceArea) bool {
				return d.stands(area, region, onDoorways) && s.groundOpen(d, area) && free(area)
			}
			if area, ok := nearestFit(at, w, h, d.rectArea(d.layout.Rooms[room].Rect), fits); ok {
				return area
			}
			slog.Error("Party forced onto its arrival room's centre: no free spot", "sessionID", s.ID)
			centre := d.roomCentre(room)
			return centredArea(centre.x, centre.y, w/2, h/2)
		}
	}

	if area, ok := nearestFit(at, w, h, PlaceArea{W: s.mapWidth, H: s.mapHeight}, free); ok {
		return area
	}
	slog.Error("Party forced into the middle of the floor: no free spot by its stairs", "sessionID", s.ID)
	return PlaceArea{X: (s.mapWidth - w) / 2, Y: (s.mapHeight - h) / 2, W: w, H: h}
}

// groundOpen is whether every cell area overlaps is walkable on the floor's
// grid as it stands: no pit, shut barrier or rock under it.
func (s *Session) groundOpen(d *dungeonFloor, area PlaceArea) bool {
	if s.navGrid == nil {
		return true
	}
	cell := d.layout.CellSize
	c0, r0 := int(math.Floor(area.X/cell)), int(math.Floor(area.Y/cell))
	c1, r1 := int(math.Ceil((area.X+area.W)/cell))-1, int(math.Ceil((area.Y+area.H)/cell))-1
	for y := r0; y <= r1; y++ {
		for x := c0; x <= c1; x++ {
			if !s.navGrid.Walkable(x, y) {
				return false
			}
		}
	}
	return true
}

/**
* nearestFit is the w by h area nearest to from that fits accepts, lying
* wholly within bounds: its centre on a lattice of half a party spacing laid
* from from, tried nearest first, so the area stands as close as the ground
* allows. False when none fits.
**/
func nearestFit(from point, w, h float64, bounds PlaceArea, fits func(PlaceArea) bool) (PlaceArea, bool) {
	const step = partySpacing / 2
	type candidate struct {
		area     PlaceArea
		distance float64
	}

	var candidates []candidate
	i0, i1 := math.Ceil((bounds.X+w/2-from.x)/step), math.Floor((bounds.X+bounds.W-w/2-from.x)/step)
	j0, j1 := math.Ceil((bounds.Y+h/2-from.y)/step), math.Floor((bounds.Y+bounds.H-h/2-from.y)/step)
	for j := j0; j <= j1; j++ {
		for i := i0; i <= i1; i++ {
			x, y := from.x+i*step, from.y+j*step
			candidates = append(candidates, candidate{centredArea(x, y, w/2, h/2), math.Hypot(x-from.x, y-from.y)})
		}
	}
	slices.SortStableFunc(candidates, func(a, b candidate) int { return cmp.Compare(a.distance, b.distance) })

	for _, c := range candidates {
		if fits(c.area) {
			return c.area, true
		}
	}
	return PlaceArea{}, false
}

// overlapping is whether two areas share any ground.
func overlapping(a, b PlaceArea) bool {
	return a.X < b.X+b.W && a.X+a.W > b.X && a.Y < b.Y+b.H && a.Y+a.H > b.Y
}

// formationSize is the w by h a formation of size delvers takes up: as square
// as it goes, a party spacing a delver.
func formationSize(size int) (w, h float64) {
	cols := formationCols(size)
	rows := (size + cols - 1) / cols
	return float64(cols) * partySpacing, float64(rows) * partySpacing
}

func formationCols(size int) int { return int(math.Ceil(math.Sqrt(float64(size)))) }

// standInFormation is the formation's size slots in area, row by row, each
// inset half a spacing; the party stands on the first of them.
func standInFormation(party []*components.TransformComponent, area PlaceArea, size int) []point {
	cols := formationCols(size)
	slots := make([]point, size)
	for i := range slots {
		slots[i] = point{
			x: area.X + partySpacing/2 + float64(i%cols)*partySpacing,
			y: area.Y + partySpacing/2 + float64(i/cols)*partySpacing,
		}
	}
	for i, transform := range party {
		transform.X, transform.Y = slots[i].x, slots[i].y
	}
	return slots
}

// clearArrivalSlots drops the spots kept for arrivals: they lie on ground of
// the floor the party left (FS-K2HKP R18).
func (s *Session) clearArrivalSlots() {
	s.mu.Lock()
	s.arrivalSlots = nil
	s.mu.Unlock()
}

/**
* takeArrivalSlotLocked is where a handoff player being seated stands: the
* next free spot in the first floor's formation, which it takes, so the next
* arrival gets another (FS-K2HKP R18, R22). ok is false when none is left,
* after a floor change or when every kept spot is taken, and the caller falls
* back to spawnPoint.
*
* Callers hold the world's lock. The seat checks the member is expected and
* creates their body under it, and the spot is taken in that same step, so two
* arrivals seated at once cannot be handed the same spot.
**/
func (s *Session) takeArrivalSlotLocked() (x, y float64, ok bool) {
	if len(s.arrivalSlots) == 0 {
		return 0, 0, false
	}

	slot := s.arrivalSlots[0]
	s.arrivalSlots = s.arrivalSlots[1:]

	return slot.x, slot.y, true
}

// arrivalSlotPositions is a copy of the spots still kept for arrivals, for the
// monsters to keep clear of as they do of the seated (FS-K2HKP R18).
func (s *Session) arrivalSlotPositions() []point {
	s.mu.Lock()
	defer s.mu.Unlock()

	return slices.Clone(s.arrivalSlots)
}

// partyArea finds the w by h area the party's formation stands in: the start
// room on a dungeon floor, open ground clear of the buildings otherwise.
func (s *Session) partyArea(w, h float64) PlaceArea {
	if s.dungeon != nil {
		return s.dungeonPartyArea(s.dungeon, w, h)
	}

	for range partyPlacementAttempts {
		area := PlaceArea{X: s.spawnRand.Float64() * (s.mapWidth - w), Y: s.spawnRand.Float64() * (s.mapHeight - h), W: w, H: h}
		if !s.IsAreaOccupied(area) {
			return area
		}
	}

	for y := 0.0; y+h <= s.mapHeight; y += partySpacing / 2 {
		for x := 0.0; x+w <= s.mapWidth; x += partySpacing / 2 {
			area := PlaceArea{X: x, Y: y, W: w, H: h}
			if !s.IsAreaOccupied(area) {
				slog.Warn("Party placed by scan: random placement exhausted", "sessionID", s.ID)
				return area
			}
		}
	}

	slog.Error("Party forced into the middle of the floor: no free spot", "sessionID", s.ID)
	return PlaceArea{X: (s.mapWidth - w) / 2, Y: (s.mapHeight - h) / 2, W: w, H: h}
}

// inPlayBody is a body in play: whose it is and where it stands.
type inPlayBody struct {
	id        uuid.UUID
	transform *components.TransformComponent
}

/**
* inPlayBodies is every body that stands in this world: not escaped, not left
* behind, not fallen. It is the one rule for who is in play, for a run's
* party formation and its monsters' keep-clear (livingParty, inPlayPositions)
* and a field's spawn points, camps and dormant slots alike.
**/
func inPlayBodies(entities []*ecs.Entity) []inPlayBody {
	var bodies []inPlayBody
	for _, entity := range entities {
		if !systems.InPlay(entity) {
			continue
		}
		if tc, ok := entity.GetComponent(ecs.ComponentTypeTransform); ok {
			bodies = append(bodies, inPlayBody{id: entity.ID, transform: tc.(*components.TransformComponent)})
		}
	}
	return bodies
}

// livingParty is where every delver who stands on this floor is, by the one
// rule for who is in play (inPlayBodies).
func livingParty(entities []*ecs.Entity) []*components.TransformComponent {
	var party []*components.TransformComponent
	for _, body := range inPlayBodies(entities) {
		party = append(party, body.transform)
	}
	return party
}
