package game

import (
	"fmt"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-36KZS §A R2-R4: the door's floor is drawn from the floor above the
// run's first (floor 2 at the least) to the top, the switch's from the first
// floor to the floor below the door's; every pair in range turns up over
// many seeds and none outside it; a run whose first floor is its top has
// none.
func TestRollEscapePlan_DoorAboveTheSwitch_EveryPairInRange(t *testing.T) {
	tests := []struct {
		name          string
		first, height int
	}{
		{"the minimum height", firstFloor, 3},
		{"a tall Spire", firstFloor, 8},
		{"the endgame test run, from floor 6", 6, 10},
		{"a run beginning one below its top", 9, 10},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rng := seededSpawns(uint64(tt.height*100 + tt.first))
			seen := map[[2]int]int{}
			for range 4000 {
				door, sw, ok := rollEscapePlan(rng, tt.first, tt.height)
				require.True(t, ok)
				require.GreaterOrEqual(t, door, max(2, tt.first+1), "the door never on floor 1 or the first floor")
				require.LessOrEqual(t, door, tt.height)
				require.GreaterOrEqual(t, sw, tt.first, "the switch never below the first floor")
				require.Less(t, sw, door, "the switch below the door")
				seen[[2]int{door, sw}]++
			}
			for door := max(2, tt.first+1); door <= tt.height; door++ {
				for sw := tt.first; sw < door; sw++ {
					assert.Positive(t, seen[[2]int{door, sw}], "door %d, switch %d never drawn", door, sw)
				}
			}
		})
	}
	t.Run("a run whose first floor is its top has none", func(t *testing.T) {
		_, _, ok := rollEscapePlan(seededSpawns(1), 10, 10)
		assert.False(t, ok)
	})
}

// FS-36KZS §A R1, R4: the plan is drawn with the run's height, on the
// run-level entity; the endgame test run's from its first floor up. The room
// trial's is fixed, with no draw (FS-JKGJF's dev_room_trial_test.go pins it).
func TestInitialSystems_RollsTheEscapePlan(t *testing.T) {
	t.Run("a Spire run", func(t *testing.T) {
		for seed := uint64(1); seed <= 20; seed++ {
			s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, RunBounds())
			s.spawnRand = seededSpawns(seed)
			s.InitialSystems()
			plan, ok := s.escapePlan()
			require.True(t, ok, "seed %d: every Spire run has one", seed)
			height := currentFloor(t, s).Count
			assert.GreaterOrEqual(t, plan.DoorFloor, 2, "seed %d", seed)
			assert.LessOrEqual(t, plan.DoorFloor, height, "seed %d", seed)
			assert.GreaterOrEqual(t, plan.SwitchFloor, firstFloor, "seed %d", seed)
			assert.Less(t, plan.SwitchFloor, plan.DoorFloor, "seed %d", seed)
			assert.False(t, plan.Pulled, "seed %d", seed)
		}
	})
	t.Run("the endgame test run, from its first floor", func(t *testing.T) {
		s, _ := endgameRun(t, 30)
		plan, ok := s.escapePlan()
		require.True(t, ok)
		assert.GreaterOrEqual(t, plan.SwitchFloor, endgameRunPlan.FirstFloor)
		assert.Greater(t, plan.DoorFloor, plan.SwitchFloor)
		assert.LessOrEqual(t, plan.DoorFloor, endgameRunPlan.Height)
	})
}

// escapeRun is a seeded run of one delver, three floors high, whose escape
// plan puts the door on door and the switch on sw, set before floor 1 is
// built, with no monster on floor 1.
func escapeRun(t *testing.T, seed uint64, door, sw int, opts ...sessionOption) (*Session, uuid.UUID) {
	t.Helper()
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, RunBounds(), opts...)
	s.spawnRand = seededSpawns(seed)
	s.endSessionCh = make(chan bool, 4)
	s.sender = &recordingSender{}
	s.InitialSystems()
	fixSpireHeight(t, s)
	s.setEscapePlan(door, sw)
	playerID := uuid.New()
	s.AddPlayer(playerID, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, "")
	s.InitialMapObjects(nil)
	clearMonsters(s)
	return s, playerID
}

// climbTo steps the party up, or down, to depth, every floor between built
// or restored, with no monster on the floor it arrives on.
func climbTo(t *testing.T, s *Session, depth int) {
	t.Helper()
	for currentFloor(t, s).Depth < depth {
		require.NoError(t, s.stepFloor(components.StairsUp))
		clearMonsters(s)
	}
	for currentFloor(t, s).Depth > depth {
		require.NoError(t, s.stepFloor(components.StairsDown))
		clearMonsters(s)
	}
}

// openMysteryWalls opens every mystery wall on the floor in play, as a
// finished shift does.
func openMysteryWalls(s *Session) {
	for _, wall := range barriersOfKind(s, components.BarrierMysteryWall) {
		s.openMysteryWall(wall)
	}
}

// interactWith stands the delver at e and interacts with it, the delver's
// interaction cooldown released first.
func interactWith(t *testing.T, s *Session, playerID uuid.UUID, e *ecs.Entity) error {
	t.Helper()
	s.mu.Lock()
	s.playerInteractedCache = map[uuid.UUID]bool{}
	s.mu.Unlock()
	standAtFixture(t, delverEntity(t, s, playerID), e)
	return s.handleInteract(playerID, e.ID)
}

func escapeDoorLocked(t *testing.T, door *ecs.Entity) bool {
	t.Helper()
	lc, ok := door.GetComponent(ecs.ComponentTypeLockable)
	require.True(t, ok)
	return lc.(*components.LockableComponents).IsLocked
}

// FS-36KZS §D R26-R27, §A R6: on a climb to the top, only the door's floor
// lays an escape door, locked, and only the switch's floor a switch, each on
// its owed chamber's back-row middle cell, hidden by the chamber's mystery
// wall; no floor lays both, and every other floor neither.
func TestEscapePlan_OnlyItsFloorsLayTheDoorAndSwitch_InTheirOwedChambers(t *testing.T) {
	for _, plan := range [][2]int{{2, 1}, {3, 1}, {3, 2}} {
		for seed := uint64(1); seed <= 4; seed++ {
			t.Run(fmt.Sprintf("door %d switch %d seed %d", plan[0], plan[1], seed), func(t *testing.T) {
				s, _ := escapeRun(t, seed, plan[0], plan[1])
				for depth := firstFloor; depth <= testSpireHeight; depth++ {
					climbTo(t, s, depth)
					require.NotNil(t, s.dungeon, "floor %d is a dungeon", depth)
					doors := entityIDsWith(s, ecs.ComponentTypeEscapeDoor)
					switches := entityIDsWith(s, ecs.ComponentTypeSwitch)
					var owed ecs.ComponentType
					switch depth {
					case plan[0]:
						owed = ecs.ComponentTypeEscapeDoor
						require.Len(t, doors, 1, "floor %d: the door's floor", depth)
						assert.Empty(t, switches, "floor %d: never both", depth)
					case plan[1]:
						owed = ecs.ComponentTypeSwitch
						require.Len(t, switches, 1, "floor %d: the switch's floor", depth)
						assert.Empty(t, doors, "floor %d: never both", depth)
					default:
						assert.Empty(t, doors, "floor %d", depth)
						assert.Empty(t, switches, "floor %d", depth)
						continue
					}
					ch, ok := owedChamberIn(s.dungeon.layout)
					require.True(t, ok, "floor %d asked for its owed chamber", depth)
					e := onlyEntity(t, s, owed)
					at := transformOf(t, e)
					assert.Equal(t, s.dungeon.cellCentre(chamberBack(ch)), point{at.X, at.Y},
						"floor %d: on the owed chamber's back-row middle cell", depth)
					cc, concealed := e.GetComponent(ecs.ComponentTypeConcealed)
					require.True(t, concealed, "floor %d: hidden until its wall opens", depth)
					wall, ok := s.EntityManager.GetEntity(cc.(*components.ConcealedComponent).By)
					require.True(t, ok)
					bc, _ := wall.GetComponent(ecs.ComponentTypeBarrier)
					assert.Equal(t, components.BarrierMysteryWall, bc.(*components.BarrierComponent).Kind, "floor %d: by its chamber's mystery wall", depth)
					if owed == ecs.ComponentTypeEscapeDoor {
						assert.True(t, escapeDoorLocked(t, e), "floor %d: locked until the pull", depth)
					}
				}
			})
		}
	}
}

// FS-36KZS §A R3, R5-R6, §D R28: one climb solves it. Pulling the switch
// marks the plan pulled, and a second pull is refused; the door's floor,
// built after the pull, lays its door unlocked, and the door lets the delver
// out.
func TestEscapePlan_PullTheSwitch_ClimbAndEscape(t *testing.T) {
	s, wren := escapeRun(t, 3, 3, 2)
	climbTo(t, s, 2)
	openMysteryWalls(s)
	lever := onlyEntity(t, s, ecs.ComponentTypeSwitch)

	require.NoError(t, interactWith(t, s, wren, lever))
	plan, _ := s.escapePlan()
	assert.True(t, plan.Pulled, "the plan is pulled")
	assert.Error(t, interactWith(t, s, wren, lever), "a second pull is refused")

	climbTo(t, s, 3)
	door := onlyEntity(t, s, ecs.ComponentTypeEscapeDoor)
	assert.False(t, escapeDoorLocked(t, door), "a door floor built after the pull lays its door unlocked")
	openMysteryWalls(s)
	require.NoError(t, interactWith(t, s, wren, door))
	pc, _ := delverEntity(t, s, wren).GetComponent(ecs.ComponentTypePlayer)
	assert.True(t, pc.(*components.PlayerComponent).Escape, "the delver escaped")
}

// FS-36KZS §A R6, Edge States "The door's floor is reached first", FS-2A6D8
// §C: a party that climbs past an unfound switch finds the door locked, goes
// back down, pulls it and climbs again to find the same door, kept with its
// floor, unlocked on arrival before its first state; a locked escape door
// refuses door_locked, and the arrival function itself unlocks a built door
// floor after a pull.
func TestEscapePlan_KeptDoorFloor_UnlockedOnReturnAfterThePull(t *testing.T) {
	s, wren := escapeRun(t, 5, 2, 1)
	climbTo(t, s, 2)
	door := onlyEntity(t, s, ecs.ComponentTypeEscapeDoor)
	openMysteryWalls(s)
	require.Error(t, interactWith(t, s, wren, door), "locked: the switch is below")
	require.True(t, escapeDoorLocked(t, door))

	climbTo(t, s, 1)
	openMysteryWalls(s)
	require.NoError(t, interactWith(t, s, wren, onlyEntity(t, s, ecs.ComponentTypeSwitch)))
	assert.True(t, escapeDoorLocked(t, door), "the door floor is kept, out of play: nothing reaches it yet")

	climbTo(t, s, 2)
	back := onlyEntity(t, s, ecs.ComponentTypeEscapeDoor)
	assert.Equal(t, door.ID, back.ID, "the same door, kept with its floor")
	assert.False(t, escapeDoorLocked(t, back), "unlocked on arrival")
	require.NoError(t, interactWith(t, s, wren, back))

	t.Run("the arrival function sets a built door floor's lock from the plan", func(t *testing.T) {
		s, _ := escapeRun(t, 5, 2, 1)
		climbTo(t, s, 2)
		door := onlyEntity(t, s, ecs.ComponentTypeEscapeDoor)
		plan, _ := s.escapePlan()
		plan.Pulled = true
		s.lockEscapeDoorFromPlan()
		assert.False(t, escapeDoorLocked(t, door))
	})
}

// FS-36KZS §A R8: a floor of buildings lays the escape door only on the
// door's floor, locked by the plan, and the switch only on the switch's
// floor, in the open; neither elsewhere, and no mystery wall anywhere.
func TestEscapePlan_FloorOfBuildings_LaysOnlyWhatItOwes(t *testing.T) {
	s, _ := escapeRun(t, 2, 2, 1, func(s *Session) { failGeneration(s) })
	for depth := firstFloor; depth <= testSpireHeight; depth++ {
		climbTo(t, s, depth)
		require.Nil(t, s.dungeon, "floor %d is a floor of buildings", depth)
		doors := entityIDsWith(s, ecs.ComponentTypeEscapeDoor)
		switches := entityIDsWith(s, ecs.ComponentTypeSwitch)
		assert.Empty(t, barriersOfKind(s, components.BarrierMysteryWall), "floor %d: no mystery wall", depth)
		switch depth {
		case 2:
			require.Len(t, doors, 1, "floor 2: the door's floor")
			assert.Empty(t, switches)
			assert.True(t, escapeDoorLocked(t, onlyEntity(t, s, ecs.ComponentTypeEscapeDoor)), "locked by the plan")
		case 1:
			assert.Len(t, switches, 1, "floor 1: the switch's floor")
			assert.Empty(t, doors)
		default:
			assert.Empty(t, doors, "floor %d", depth)
			assert.Empty(t, switches, "floor %d", depth)
		}
	}
}
