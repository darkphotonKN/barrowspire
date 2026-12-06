package game

import (
	"math"
	"slices"
	"sync"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// stairsFootprint is the area the stairs take up, centred on their position.
func stairsFootprint(t *testing.T, stairs *ecs.Entity) PlaceArea {
	t.Helper()
	tc, ok := stairs.GetComponent(ecs.ComponentTypeTransform)
	require.True(t, ok, "stairs stand somewhere")
	at := tc.(*components.TransformComponent)
	return PlaceArea{
		X: at.X - constants.StairsWidthRadius,
		Y: at.Y - constants.StairsHeightRadius,
		W: 2 * constants.StairsWidthRadius,
		H: 2 * constants.StairsHeightRadius,
	}
}

func overlaps(a, b PlaceArea) bool {
	return a.X < b.X+b.W && a.X+a.W > b.X && a.Y < b.Y+b.H && a.Y+a.H > b.Y
}

// stairsOf is every one of the floor's stairs that lead direction.
func stairsOf(s *Session, direction components.StairsDirection) []*ecs.Entity {
	var stairs []*ecs.Entity
	for _, e := range s.EntityManager.GetAllEntities() {
		if sc, ok := e.GetComponent(ecs.ComponentTypeStairs); ok && sc.(*components.StairsComponent).Direction == direction {
			stairs = append(stairs, e)
		}
	}
	return stairs
}

// assertStairsClearOfTheFloor checks each of the floor's stairs overlaps no
// building, chest, escape door, switch or the other stairs.
func assertStairsClearOfTheFloor(t *testing.T, s *Session) {
	t.Helper()
	all := s.EntityManager.GetAllEntities()
	for _, stairs := range all {
		if !stairs.HasComponent(ecs.ComponentTypeStairs) {
			continue
		}
		others := slices.DeleteFunc(slices.Clone(all), func(e *ecs.Entity) bool { return e == stairs })
		footprint := stairsFootprint(t, stairs)
		for _, area := range mapKeepOut(others) {
			assert.False(t, overlaps(footprint, area), "stairs %+v overlap %+v", footprint, area)
		}
	}
}

// Every floor but the top has one stairs up and every floor above the first
// one stairs down, each clear of everything else on the floor; on a dungeon
// floor the stairs down stand in the start room. FS-F6F88 §Requirements 6, 7;
// FS-2A6D8 §D R20-R21.
func TestBuildFloor_StairsUpBelowTheTopAndDownAboveTheFirst(t *testing.T) {
	for run := 0; run < 30; run++ {
		p := newParty(t, &countingItemsClient{})
		s := p.s

		for depth := 1; depth <= testSpireHeight; depth++ {
			if depth > 1 {
				require.NoError(t, s.stepFloor(components.StairsUp))
			}
			up, down := stairsOf(s, components.StairsUp), stairsOf(s, components.StairsDown)
			if depth < testSpireHeight {
				assert.Len(t, up, 1, "floor %d has its way up", depth)
			} else {
				assert.Empty(t, up, "the top floor has no way up")
			}
			if depth == firstFloor {
				assert.Empty(t, down, "the first floor has no way down")
			} else if assert.Len(t, down, 1, "floor %d has its way down", depth) && s.dungeon != nil {
				at := transformOf(t, down[0])
				assert.Equal(t, s.dungeon.layout.Roles.Start, s.dungeon.roomAt(at.X, at.Y), "floor %d: in the start room", depth)
			}
			assertStairsClearOfTheFloor(t, s)
		}
	}
}

// A non-top floor never lacks stairs: when random placement runs out they go to
// a free spot found by scanning the floor, and onto a full floor regardless.
// FS-F6F88 §Requirements 7; §Edge States "Placement exhausted".
func TestCreateStairs_PlacementExhausted_StillPlaces(t *testing.T) {
	// a 120x120 hole in the bottom-right corner, everything else taken
	const holeW, holeH = 120.0, 120.0
	hole := PlaceArea{X: constants.MapWidth - holeW, Y: constants.MapHeight - holeH, W: holeW, H: holeH}

	tests := []struct {
		name     string
		occupied []PlaceArea
		inHole   bool
	}{
		{
			name: "only a corner of the floor is free",
			occupied: []PlaceArea{
				{X: 0, Y: 0, W: constants.MapWidth, H: constants.MapHeight - holeH},
				{X: 0, Y: constants.MapHeight - holeH, W: constants.MapWidth - holeW, H: holeH},
			},
			inHole: true,
		},
		{
			name:     "the whole floor is taken",
			occupied: []PlaceArea{{X: 0, Y: 0, W: constants.MapWidth, H: constants.MapHeight}},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			// a floor of buildings, where the stairs are placed by the
			// occupied-area scan (a dungeon floor's go in their room, FS-KE075 §B R14)
			s := newRun(t, &countingItemsClient{})
			failGeneration(s)
			require.NoError(t, s.stepFloor(components.StairsUp))
			for _, id := range entityIDsWith(s, ecs.ComponentTypeStairs) {
				s.EntityManager.RemoveEntity(id)
			}
			s.objectOccupiedPlaceAreas = tt.occupied

			s.CreateStairs()

			ids := entityIDsWith(s, ecs.ComponentTypeStairs)
			require.Len(t, ids, 1, "the floor has its stairs")
			stairs, _ := s.EntityManager.GetEntity(ids[0])
			footprint := stairsFootprint(t, stairs)
			assert.GreaterOrEqual(t, footprint.X, 0.0)
			assert.GreaterOrEqual(t, footprint.Y, 0.0)
			assert.LessOrEqual(t, footprint.X+footprint.W, constants.MapWidth)
			assert.LessOrEqual(t, footprint.Y+footprint.H, constants.MapHeight)
			if tt.inHole {
				for _, area := range tt.occupied {
					assert.False(t, overlaps(footprint, area), "stairs placed on an occupied area")
				}
				assert.True(t, overlaps(footprint, hole))
			}
		})
	}
}

// recordingSender keeps every message sent to a single player.
type recordingSender struct {
	mu   sync.Mutex
	sent map[uuid.UUID][]types.Message
}

func (r *recordingSender) SendMessageToPlayer(playerID uuid.UUID, message types.Message) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.sent == nil {
		r.sent = map[uuid.UUID][]types.Message{}
	}
	r.sent[playerID] = append(r.sent[playerID], message)
	return nil
}

func (r *recordingSender) BroadcastToPlayerList(_ []uuid.UUID, _ types.Message) error { return nil }
func (r *recordingSender) SendStateToPlayer(_ uuid.UUID, _ *types.ClientGameState) error {
	return nil
}
func (r *recordingSender) BroadcastStateToPlayerList(_ []uuid.UUID, _ *types.ClientGameState) error {
	return nil
}

func (r *recordingSender) to(playerID uuid.UUID) []types.Message {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]types.Message(nil), r.sent[playerID]...)
}

// climb is a run with three living delvers, nobody yet near the stairs.
type climb struct {
	s       *Session
	sender  *recordingSender
	delvers []uuid.UUID // player ids
}

// Its floor's seals are broken (FS-5FZ4J §B R11), so the stairs answer the
// climb; newSealedClimb keeps them.
func newClimb(t *testing.T) *climb {
	t.Helper()
	c := newSealedClimb(t)
	breakSeals(t, c.s)
	return c
}

// newSealedClimb is a climb whose floor's seals still hold.
func newSealedClimb(t *testing.T, opts ...sessionOption) *climb {
	t.Helper()
	s := newRun(t, &countingItemsClient{}, opts...)
	sender := &recordingSender{}
	s.sender = sender
	c := &climb{s: s, sender: sender}
	for _, name := range []string{"Wren", "Kaelen", "Odo"} {
		playerID := uuid.New()
		s.AddPlayer(playerID, types.CharacterInPlay{Name: name, Class: "warrior"}, "")
		c.delvers = append(c.delvers, playerID)
		c.standFarAway(t, playerID)
	}
	return c
}

// stairs is the floor's way up.
func (c *climb) stairs(t *testing.T) *ecs.Entity {
	t.Helper()
	up := stairsOf(c.s, components.StairsUp)
	require.Len(t, up, 1, "this floor has stairs up")
	return up[0]
}

// stairsDown is the floor's way down.
func (c *climb) stairsDown(t *testing.T) *ecs.Entity {
	t.Helper()
	down := stairsOf(c.s, components.StairsDown)
	require.Len(t, down, 1, "this floor has stairs down")
	return down[0]
}

// standBeside puts a delver well inside the given stairs' interact range.
func (c *climb) standBeside(t *testing.T, playerID uuid.UUID, stairs *ecs.Entity) {
	t.Helper()
	at := transformOf(t, stairs)
	c.moveTo(t, playerID, at.X+constants.DefaultInteractableRange/2, at.Y)
}

// take gathers the whole party at the given stairs and takes them: the floor
// change the loop then applies.
func (c *climb) take(t *testing.T, stairs *ecs.Entity) {
	t.Helper()
	for _, playerID := range c.delvers {
		c.standBeside(t, playerID, stairs)
	}
	require.NoError(t, c.s.handleInteract(c.delvers[0], stairs.ID))
	c.s.applyRequestedFloorChange()
}

// climbTo climbs from floor 1 to depth by the stairs up, breaking each
// floor's seals on the way.
func (c *climb) climbTo(t *testing.T, depth int) {
	t.Helper()
	for currentFloor(t, c.s).Depth < depth {
		breakSeals(t, c.s)
		c.take(t, c.stairs(t))
	}
	require.Equal(t, depth, currentFloor(t, c.s).Depth)
}

func (c *climb) moveTo(t *testing.T, playerID uuid.UUID, x, y float64) {
	t.Helper()
	tc, _ := delverEntity(t, c.s, playerID).GetComponent(ecs.ComponentTypeTransform)
	transform := tc.(*components.TransformComponent)
	transform.X, transform.Y = x, y
}

// standAtStairs puts a delver well inside the stairs' interact range.
func (c *climb) standAtStairs(t *testing.T, playerID uuid.UUID) {
	t.Helper()
	tc, _ := c.stairs(t).GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	c.moveTo(t, playerID, at.X+constants.DefaultInteractableRange/2, at.Y)
}

// standFarAway puts a delver on the far side of the floor from the stairs.
func (c *climb) standFarAway(t *testing.T, playerID uuid.UUID) {
	t.Helper()
	tc, _ := c.stairs(t).GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	x, y := constants.PlayerRadius, constants.PlayerRadius
	if at.X < constants.MapWidth/2 {
		x = constants.MapWidth - constants.PlayerRadius
	}
	if at.Y < constants.MapHeight/2 {
		y = constants.MapHeight - constants.PlayerRadius
	}
	c.moveTo(t, playerID, x, y)
}

func (c *climb) interactWithStairs(t *testing.T, playerID uuid.UUID) error {
	t.Helper()
	return c.s.handleInteract(playerID, c.stairs(t).ID)
}

func (c *climb) lastMessage(t *testing.T, playerID uuid.UUID) types.Message {
	t.Helper()
	sent := c.sender.to(playerID)
	require.NotEmpty(t, sent, "the delver was told something")
	return sent[len(sent)-1]
}

// The party climbs together: with one delver still away the stairs refuse and
// say how many are missing; once everyone has gathered, the party goes up.
// FS-F6F88 §Requirements 18, 21, 22.
func TestStairs_ClimbsOnlyOnceThePartyHasGathered(t *testing.T) {
	c := newClimb(t)
	wren, kaelen, odo := c.delvers[0], c.delvers[1], c.delvers[2]
	c.standAtStairs(t, wren)
	c.standAtStairs(t, kaelen)
	stairsBefore := c.stairs(t).ID

	err := c.interactWithStairs(t, wren)

	assert.ErrorIs(t, err, ErrPartyNotGathered)
	assert.Equal(t, types.Message{
		Action: string(constants.ActionInteract),
		Payload: map[string]interface{}{
			"success": false,
			"message": "the party has not gathered at the stairs",
			"reason":  "party_not_gathered",
			"missing": 1,
		},
	}, c.lastMessage(t, wren))
	c.s.applyRequestedFloorChange()
	assert.Equal(t, 1, currentFloor(t, c.s).Depth, "nothing changes")
	assert.Equal(t, stairsBefore, c.stairs(t).ID, "nothing changes")

	c.standAtStairs(t, odo)
	require.NoError(t, c.interactWithStairs(t, wren))
	assert.Equal(t, 1, currentFloor(t, c.s).Depth, "the climb waits for the loop")

	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth)
	_, oldStairsStand := c.s.EntityManager.GetEntity(stairsBefore)
	assert.False(t, oldStairsStand, "a fresh floor")
}

// An interacting delver who is out of range gets the existing refusal, whoever
// else is gathered. FS-F6F88 §Requirements 17.
func TestStairs_InteractorOutOfRange_IsTooFarAway(t *testing.T) {
	c := newClimb(t)
	wren := c.delvers[0]

	err := c.interactWithStairs(t, wren)

	assert.ErrorIs(t, err, ErrOutOfRange)
	assert.Equal(t, "too far away to interact", c.lastMessage(t, wren).Payload["message"])
	assert.Equal(t, RefusalTooFar, c.lastMessage(t, wren).Payload["reason"], "FS-310T5 §F R28")
	c.s.applyRequestedFloorChange()
	assert.Equal(t, 1, currentFloor(t, c.s).Depth)
}

// Dead and escaped delvers never hold the party back; a lone survivor climbs
// alone. FS-F6F88 §Requirements 19; §Edge States "A delver dies at the stairs".
func TestStairs_DeadAndEscapedDelversNeverBlock(t *testing.T) {
	die := func(t *testing.T, c *climb, playerID uuid.UUID) {
		hc, _ := delverEntity(t, c.s, playerID).GetComponent(ecs.ComponentTypeHealth)
		hc.(*components.HealthComponent).CurrentHealth = 0
		hc.(*components.HealthComponent).IsEliminated = true
	}
	escape := func(t *testing.T, c *climb, playerID uuid.UUID) {
		pc, _ := delverEntity(t, c.s, playerID).GetComponent(ecs.ComponentTypePlayer)
		pc.(*components.PlayerComponent).Escape = true
	}

	tests := []struct {
		name    string
		absent  []func(*testing.T, *climb, uuid.UUID)
		climber int
	}{
		{"one away has fallen", []func(*testing.T, *climb, uuid.UUID){die}, 2},
		{"one away has escaped", []func(*testing.T, *climb, uuid.UUID){escape}, 2},
		{"the lone survivor", []func(*testing.T, *climb, uuid.UUID){die, escape}, 1},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			c := newClimb(t)
			// the absent are the last delvers, far from the stairs
			for i, leave := range tt.absent {
				leave(t, c, c.delvers[len(c.delvers)-1-i])
			}
			for _, playerID := range c.delvers[:tt.climber] {
				c.standAtStairs(t, playerID)
			}

			require.NoError(t, c.interactWithStairs(t, c.delvers[0]))
			c.s.applyRequestedFloorChange()

			assert.Equal(t, 2, currentFloor(t, c.s).Depth)
		})
	}
}

// However many delvers take the stairs at once, the party climbs one floor. A
// request that names stairs a climb has already cleared is dropped.
// FS-F6F88 §Requirements 21; §Edge States "Two delvers interact in the same tick".
func TestStairs_SimultaneousInteractions_ClimbOnce(t *testing.T) {
	c := newClimb(t)
	for _, playerID := range c.delvers {
		c.standAtStairs(t, playerID)
	}
	stairsID := c.stairs(t).ID

	var wg sync.WaitGroup
	for _, playerID := range c.delvers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = c.s.handleInteract(playerID, stairsID)
		}()
	}
	wg.Wait()
	// the same delvers again, in turn, before the loop gets to it
	for _, playerID := range c.delvers {
		_ = c.s.handleInteract(playerID, stairsID)
	}

	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth)

	// one who passed the gather check before the climb, and asked after it
	c.s.requestFloorChange(stairsID)
	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth, "a request for cleared stairs is not a second climb")

	// a stale frame still aiming at the old stairs
	assert.ErrorIs(t, c.s.handleInteract(c.delvers[0], stairsID), ErrEntityNotFound)
	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth)
}

// The stairs keep no cooldown after a refusal: the party gathers and the next
// interaction climbs, at once.
func TestStairs_RefusalDoesNotLockTheStairs(t *testing.T) {
	c := newClimb(t)
	c.standAtStairs(t, c.delvers[0])

	require.ErrorIs(t, c.interactWithStairs(t, c.delvers[0]), ErrPartyNotGathered)

	for _, playerID := range c.delvers {
		c.standAtStairs(t, playerID)
	}
	require.NoError(t, c.interactWithStairs(t, c.delvers[0]))
	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth)
}

// The party climbs to the top without the run ending. FS-F6F88 §Requirements
// 24; escaping on the run's one door floor is escape_plan_test.go's (FS-36KZS
// §H R41).
func TestStairs_ClimbingNeverEndsTheRun(t *testing.T) {
	c := newClimb(t)
	s := c.s
	s.endSessionCh = make(chan bool, 1)

	for depth := 1; depth < testSpireHeight; depth++ {
		breakSeals(t, s)
		for _, playerID := range c.delvers {
			c.standAtStairs(t, playerID)
		}
		require.NoError(t, c.interactWithStairs(t, c.delvers[0]))
		s.applyRequestedFloorChange()
		s.step(1.0/float64(constants.GameFrameRate), s.EntityManager.GetAllEntities())

		require.Equal(t, depth+1, currentFloor(t, s).Depth)
		assert.Empty(t, s.endSessionCh, "a climb never ends the run")
	}
	assert.Empty(t, stairsUpIDs(s), "no way up from the top")
}

// Monsters keep off the stairs: the stairs are part of what a monster may not
// stand on. FS-F6F88 §Requirements 7, with FS-77AB6 §Requirements 22.
func TestMapKeepOut_CoversTheStairs(t *testing.T) {
	em := ecs.NewEntityManager()
	CreateStairsEntity(em, StairsConfig{X: 500, Y: 400})

	covered := false
	for _, area := range mapKeepOut(em.GetAllEntities()) {
		if area.overlapsBody(500, 400, constants.PlayerRadius) {
			covered = true
		}
	}
	assert.True(t, covered, "a monster may not start on the stairs")
}

// besideStairs is how far from the stairs it came by an arrived delver may
// stand: the formation next to the stairs' footprint, not across the room.
const besideStairs = 4 * partySpacing

// assertStandsBeside checks the living party stands beside stairs: each
// delver near them, clear of their footprint, and on a dungeon floor on
// walkable cells of the stairs' own room, no body in a wall. FS-2A6D8 §C R16.
func assertStandsBeside(t *testing.T, c *climb, stairs *ecs.Entity) {
	t.Helper()
	at := transformOf(t, stairs)
	footprint := stairsFootprint(t, stairs)
	for _, playerID := range c.delvers {
		body := transformOf(t, delverEntity(t, c.s, playerID))
		assert.LessOrEqual(t, math.Hypot(body.X-at.X, body.Y-at.Y), besideStairs, "a delver stands beside the stairs")
		assert.False(t, footprint.overlapsBody(body.X, body.Y, constants.PlayerRadius), "a delver stands on the stairs")
		if d := c.s.dungeon; d != nil {
			area := centredArea(body.X, body.Y, constants.PlayerRadius, constants.PlayerRadius)
			assert.True(t, d.stands(area, d.regionAt(at.X, at.Y), onDoorways), "a delver stands in the stairs' room, clear of its walls")
			assert.True(t, c.s.navGrid.Walkable(int(body.X/d.layout.CellSize), int(body.Y/d.layout.CellSize)), "on walkable ground")
		}
	}
}

// From floor 3 the gathered party takes the stairs down and stands on floor 2
// beside its stairs up. FS-2A6D8 §C R16, §D R23; AC "gathered, the party
// stands in formation beside the floor below's stairs up".
func TestStairsDown_TakesTheGatheredPartyDownBesideTheStairsUp(t *testing.T) {
	c := newClimb(t)
	c.climbTo(t, 3)

	c.take(t, c.stairsDown(t))

	assert.Equal(t, 2, currentFloor(t, c.s).Depth)
	assertStandsBeside(t, c, c.stairs(t))
}

// The stairs down keep the stairs up's rules: a delver away from them refuses
// the party with how many are missing, and an interactor out of their range
// is too far away. FS-2A6D8 §D R23; FS-F6F88 §Requirements 17-22.
func TestStairsDown_RefusesAnUngatheredPartyAndAnInteractorOutOfRange(t *testing.T) {
	c := newClimb(t)
	c.climbTo(t, 2)
	wren, kaelen, odo := c.delvers[0], c.delvers[1], c.delvers[2]
	down := c.stairsDown(t)
	c.standBeside(t, wren, down)
	c.standBeside(t, kaelen, down)
	c.standBeside(t, odo, c.stairs(t))

	assert.ErrorIs(t, c.s.handleInteract(wren, down.ID), ErrPartyNotGathered)
	assert.Equal(t, "party_not_gathered", c.lastMessage(t, wren).Payload["reason"])
	assert.Equal(t, 1, c.lastMessage(t, wren).Payload["missing"])

	assert.ErrorIs(t, c.s.handleInteract(odo, down.ID), ErrOutOfRange)
	assert.Equal(t, RefusalTooFar, c.lastMessage(t, odo).Payload["reason"])

	c.s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, c.s).Depth, "nothing changes")
}

// A floor's unbroken seal holds only its way up: the stairs down still take
// the gathered party down. FS-2A6D8 §D R24; FS-5FZ4J §B R12.
func TestStairsDown_TheSealNeverHoldsThem(t *testing.T) {
	c := newSealedClimb(t)
	breakSeals(t, c.s)
	c.take(t, c.stairs(t))
	require.Equal(t, 2, currentFloor(t, c.s).Depth)
	require.True(t, c.s.sealHolds(), "floor 2's seal holds")

	c.take(t, c.stairsDown(t))

	assert.Equal(t, 1, currentFloor(t, c.s).Depth)
}

// Two delvers taking the stairs up and the stairs down on the same tick move
// the party once: the first change applied leaves the other's stairs on a
// kept floor, and its request is dropped. FS-2A6D8 §B R9; Edge States "Two
// delvers press the stairs down and the stairs up on the same tick".
func TestStairs_UpAndDownOnTheSameTick_MoveThePartyOnce(t *testing.T) {
	c := newClimb(t)
	c.climbTo(t, 2)
	up, down := c.stairs(t), c.stairsDown(t)
	changes := currentFloor(t, c.s).FloorChange

	c.s.requestFloorChange(up.ID)
	c.s.requestFloorChange(down.ID)
	c.s.applyRequestedFloorChange()

	assert.Equal(t, changes+1, currentFloor(t, c.s).FloorChange, "one floor change")
	assert.Contains(t, []int{1, 3}, currentFloor(t, c.s).Depth)

	// whichever was second, asked again, names stairs on the kept floor 2
	c.s.requestFloorChange(up.ID)
	c.s.requestFloorChange(down.ID)
	c.s.applyRequestedFloorChange()
	assert.Equal(t, changes+1, currentFloor(t, c.s).FloorChange, "no second change")
}

// On a floor of buildings the stairs down stand beside the party's formation,
// clear of the floor, and the party comes back to the floor beside the stairs
// it came by either way. FS-2A6D8 §C R16, §D R20; Edge States "A floor of
// buildings (generation failed)".
func TestStairsDown_OnAFloorOfBuildings(t *testing.T) {
	c := newClimb(t)
	failGeneration(c.s)
	c.climbTo(t, 2)
	require.Nil(t, c.s.dungeon, "a floor of buildings")

	assertStandsBeside(t, c, c.stairsDown(t))
	assertStairsClearOfTheFloor(t, c.s)

	c.take(t, c.stairs(t))
	c.take(t, c.stairsDown(t))
	require.Equal(t, 2, currentFloor(t, c.s).Depth)
	assertStandsBeside(t, c, c.stairs(t))

	c.take(t, c.stairsDown(t))
	c.take(t, c.stairs(t))
	require.Equal(t, 2, currentFloor(t, c.s).Depth)
	assertStandsBeside(t, c, c.stairsDown(t))
}

// stairsUpIDs lists the floor's way up: one below the top floor, none on it.
func stairsUpIDs(s *Session) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, e := range stairsOf(s, components.StairsUp) {
		ids = append(ids, e.ID)
	}
	return ids
}

// onlyFixture is the one fixture of componentType on the floor; for stairs,
// the way up, which the fixtures' room roles place (the stairs down stand in
// the start room).
func onlyFixture(t *testing.T, s *Session, componentType ecs.ComponentType) *ecs.Entity {
	t.Helper()
	if componentType != ecs.ComponentTypeStairs {
		return onlyEntity(t, s, componentType)
	}
	up := stairsOf(s, components.StairsUp)
	require.Len(t, up, 1)
	return up[0]
}
