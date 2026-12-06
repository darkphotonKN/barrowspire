package game

import (
	"errors"
	"fmt"
	"log/slog"
	"math"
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
* The pit-ringed dais (FS-9TR4A §D): a reward chest on a one-cell island in a
* pit that fills a spare dead end, read in the Chasm's frame (chasmFrameOf):
* across (u) along its doorway wall, deep (v) from it. The apron, row v = 0,
* stays walkable; a ledge one cell wide runs from it down a side wall, along
* the far wall and up a spur onto the island, a spike plate on every other
* ledge cell; every other cell is shut pit. The way for anyone is the ledge
* (R28); Levitate crosses the pits (R29); Far Hand opens the chest from the
* apron, its items landing at the mage's feet (R30).
**/

// daisGround is where a dais lies in its room, in cells: what its lay
// stands.
type daisGround struct {
	frame chasmFrame
	// island is the chest's one cell, (c, D-3)
	island components.Cell
	// ledge is the walkable way from the apron to the island, in walk
	// order: the side wall, the far wall, then the spur
	ledge []components.Cell
	// pits are every other cell deeper than the apron, rect by rect
	pits []levelgen.CellRect
}

// errDaisShape is a room the dais cannot be laid in: not a plain rectangle,
// too small, or with its island out of Far Hand's reach of the apron (R4).
var errDaisShape = errors.New("the room cannot take a dais")

/**
* daisShape is dais's room in the Chasm's frame when the dais fits it (R4,
* R27): a plain rectangle (ShapeRectangle), its barrier one cell thick so its
* doorway wall is known, at least DaisMinWideCells along that wall and
* DaisMinDeepCells deep from it, the island within Far Hand's reach of the
* apron's cell straight in front of it. It draws nothing.
**/
func (d *dungeonFloor) daisShape(dais levelgen.BarredRoom) (chasmFrame, error) {
	if dais.Room < 0 || dais.Room >= len(d.layout.Rooms) {
		return chasmFrame{}, fmt.Errorf("%w: room %d is none of the floor's %d", errDaisShape, dais.Room, len(d.layout.Rooms))
	}
	room := d.layout.Rooms[dais.Room]
	b := dais.Barrier
	switch {
	case room.Shape != levelgen.ShapeRectangle:
		return chasmFrame{}, fmt.Errorf("%w: room %d is %s", errDaisShape, dais.Room, room.Shape)
	case b.W*b.H <= 1 || (b.W != 1 && b.H != 1):
		return chasmFrame{}, fmt.Errorf("%w: room %d's barrier %+v names no doorway wall", errDaisShape, dais.Room, b)
	}
	f := chasmFrameOf(room.Rect, b)
	if f.wide < DaisMinWideCells || f.deep < DaisMinDeepCells {
		return chasmFrame{}, fmt.Errorf("%w: room %d is %d wide and %d deep, under %d by %d",
			errDaisShape, dais.Room, f.wide, f.deep, DaisMinWideCells, DaisMinDeepCells)
	}
	c := f.wide / 2
	island, apron := d.cellCentre(f.cell(c, f.deep-3)), d.cellCentre(f.cell(c, 0))
	if reach := farHandReachCells() * d.layout.CellSize; math.Hypot(island.x-apron.x, island.y-apron.y) > reach {
		return chasmFrame{}, fmt.Errorf("%w: room %d's island is beyond Far Hand's reach of its apron", errDaisShape, dais.Room)
	}
	return f, nil
}

// farHandReachCells is Far Hand's range in cells, the reach the dais's island
// keeps from its apron (R4, R27).
func farHandReachCells() float64 {
	page, _ := systems.BookPageOf(string(components.PageFarHand))
	return page.RangeCells
}

// daisFits picks the dais's room (R4): the first spare dead end, in room
// order, that is an ordinary room the dais's shape fits and that hosts no
// mystery chamber, whose wall the pits would cut off (FS-36KZS §C R24). It
// draws nothing. False when none does.
func (d *dungeonFloor) daisFits() (levelgen.BarredRoom, bool) {
	ordinary := d.ordinaryRooms()
	for _, spare := range d.layout.Spare {
		if !slices.Contains(ordinary, spare.Room) || d.hostsChamber(spare.Room) {
			continue
		}
		if _, err := d.daisShape(spare); err == nil {
			return spare, true
		}
	}
	return levelgen.BarredRoom{}, false
}

/**
* daisGroundOf is the dais in f with its ledge down the side wall at u =
* ledgeAt, 0 or W-1 (R27): the island (c, D-3), c = W/2; the ledge from
* (ledgeAt, 1) to (ledgeAt, D-1), along the far wall to (c, D-1), then the
* spur (c, D-2); and every other cell with v >= 1 pit, as rects, each row's
* runs merged with the row before's where they match.
**/
func daisGroundOf(f chasmFrame, ledgeAt int) daisGround {
	c, deep := f.wide/2, f.deep
	g := daisGround{frame: f, island: f.cell(c, deep-3)}
	for v := 1; v < deep; v++ {
		g.ledge = append(g.ledge, f.cell(ledgeAt, v))
	}
	step := 1
	if c < ledgeAt {
		step = -1
	}
	for u := ledgeAt + step; u != c+step; u += step {
		g.ledge = append(g.ledge, f.cell(u, deep-1))
	}
	g.ledge = append(g.ledge, f.cell(c, deep-2))

	walkable := func(u, v int) bool {
		cell := f.cell(u, v)
		return cell == g.island || slices.Contains(g.ledge, cell)
	}
	type run struct{ u, du, v, dv int }
	var open, done []run
	for v := 1; v < deep; v++ {
		var row []run
		for u := 0; u < f.wide; u++ {
			if walkable(u, v) {
				continue
			}
			if n := len(row); n > 0 && row[n-1].u+row[n-1].du == u {
				row[n-1].du++
				continue
			}
			row = append(row, run{u: u, du: 1, v: v, dv: 1})
		}
		var next []run
		for _, r := range row {
			if i := slices.IndexFunc(open, func(o run) bool { return o.u == r.u && o.du == r.du }); i >= 0 {
				open[i].dv++
				next = append(next, open[i])
				open = slices.Delete(open, i, i+1)
				continue
			}
			next = append(next, r)
		}
		done = append(done, open...)
		open = next
	}
	for _, r := range append(done, open...) {
		g.pits = append(g.pits, f.rect(r.u, r.v, r.du, r.dv))
	}
	return g
}

/**
* layDais lays a pit-ringed dais in dais's room (R9, R27): its pits as shut
* pit barriers, its ledge's spike plates (traps like any, armed and
* undetected, on top of the floor's count) on every other ledge cell from the
* first, a better chest on the island, laid by layBetterChest so it rolls the
* reward chest's row (R10), and the challenge's floor entity. The room's
* ground is held through the occupied-area check, so nothing laid after
* stands in it. The ledge's side is drawn from a stream of the layout's seed
* and the room, so it needs no floor draw, no stream state and no room
* contents plan. On a room the dais does not fit, an island already held, or a
* floor that already holds a dais or a challenge in its room (R11), it lays
* nothing and errors.
**/
func (s *Session) layDais(d *dungeonFloor, dais levelgen.BarredRoom) error {
	f, err := d.daisShape(dais)
	if err != nil {
		return err
	}
	if err := d.challengeFree(components.ChallengeDais, dais.Room); err != nil {
		return err
	}
	rng := rand.New(rand.NewPCG(d.layout.Seed^challengeSpotStream, uint64(dais.Room)))
	ledgeAt := 0
	if rng.IntN(2) == 1 {
		ledgeAt = f.wide - 1
	}
	g := daisGroundOf(f, ledgeAt)
	chestAt := d.cellCentre(g.island)
	rw, rh := constants.ContainerWidthRadius+containerPadding, constants.ContainerHeightRadius+containerPadding
	if !s.isFree(centredArea(chestAt.x, chestAt.y, rw, rh)) {
		return fmt.Errorf("the dais's island in room %d is already held", dais.Room)
	}
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, d.rectArea(d.layout.Rooms[dais.Room].Rect))

	for _, pit := range g.pits {
		s.layBarrier(d, components.BarrierPit, pit)
	}
	for i := 0; i < len(g.ledge); i += 2 {
		at := d.cellCentre(g.ledge[i])
		CreateTrapEntity(s.EntityManager, TrapConfig{Kind: components.TrapSpikePlate, Cell: g.ledge[i], X: at.x, Y: at.y})
	}
	chest := s.layBetterChest(chestAt)
	state := &components.ChallengeComponent{Kind: components.ChallengeDais, Chest: chest.ID}
	s.EntityManager.CreateEntity().AddComponent(state)

	d.recordChallenge(&challengePlan{
		kind:          components.ChallengeDais,
		challengeSite: challengeSite{room: dais.Room, helper: -1},
		state:         state,
	})
	// a floor already planned, the room trial's, reads the dais as the
	// challenge's room from now on
	if d.contents != nil {
		d.contents[dais.Room] = contentRole
	}
	slog.Debug("Pit-ringed dais laid", "sessionID", s.ID, "room", dais.Room, "ledge", ledgeAt)
	return nil
}

/**
* pileFarDaisChest is a dais chest's open completed for opener (R30): when
* opener's body centre stands beyond interact reach of the chest, Far Hand's
* open from the apron, its rolled items and its held currency move into a new
* drop pile at opener's feet, for a take there (FS-T60CR §B R8), and the chest
* stands open and empty. Any other chest, or a dais chest opened from beside
* it, keeps its items and its currency.
**/
func (s *Session) pileFarDaisChest(chest *ecs.Entity, openerID uuid.UUID) {
	challenge, ok := s.challengeOfChest(chest.ID)
	if !ok || challenge.Kind != components.ChallengeDais {
		return
	}
	opener, ok := s.EntityManager.GetEntity(openerID)
	if !ok {
		return
	}
	oc, okOpener := opener.GetComponent(ecs.ComponentTypeTransform)
	cc, okChest := chest.GetComponent(ecs.ComponentTypeTransform)
	lc, okList := chest.GetComponent(ecs.ComponentTypeItemIDList)
	kc, okHeld := chest.GetComponent(ecs.ComponentTypeContainer)
	if !okOpener || !okChest || !okList || !okHeld {
		return
	}
	at, from, list := oc.(*components.TransformComponent), cc.(*components.TransformComponent), lc.(*components.ItemIDListComponent)
	held := &kc.(*components.ContainerComponent).Held
	if s.calcWithinDistance(at.X, at.Y, from.X, from.Y) || (len(list.ItemIDs) == 0 && held.IsZero()) {
		return
	}
	pile := CreateDropPileEntity(s.EntityManager, at.X, at.Y, slices.Clone(list.ItemIDs))
	if pc, ok := pile.GetComponent(ecs.ComponentTypeContainer); ok {
		pc.(*components.ContainerComponent).Held = *held
		*held = components.RunCurrency{}
	}
	list.ItemIDs = nil
	slog.Debug("Dais chest emptied at its far opener's feet", "sessionID", s.ID, "opener_entity_id", openerID)
}
