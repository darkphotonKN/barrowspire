package game

import (
	"fmt"
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-JKGJF §B R8-R12, R15; §C R16-R19; §D R21. I-JKGJF-1.

// roomTrial is an unstarted room trial built the way the server builds a run:
// the run-level entity, then the one delver seated, then the floor. Its
// settlements and the progress applied to seats are recorded.
func roomTrial(t *testing.T, opts ...sessionOption) (*Session, uuid.UUID, *settlementsEmitter, *progressRecorder) {
	t.Helper()

	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, RunBounds(), append([]sessionOption{withRoomTrial()}, opts...)...)
	emitter := &settlementsEmitter{}
	closer := &progressRecorder{homeReturner: homeReturner{run: s}}
	s.eventEmitter = emitter
	s.sessionCloser = closer
	s.sender = &recordingSender{}
	s.endSessionCh = make(chan bool, 64)

	s.InitialSystems()
	playerID := uuid.New()
	s.AddPlayer(playerID, types.CharacterInPlay{ID: uuid.New(), Name: "Ravek", Class: "warrior", Level: 20}, "")
	s.InitialMapObjects(nil)
	return s, playerID, emitter, closer
}

// The trial never settles: an escape or a death takes no settlement, and the
// run's end applies no progress and publishes no match.ended, yet still sends
// the delver home. R16, R19.
func TestRoomTrial_NeverSettles(t *testing.T) {
	ends := map[string]func(t *testing.T, s *Session, playerID uuid.UUID){
		"escape": func(_ *testing.T, s *Session, playerID uuid.UUID) { s.handlePlayerEscape(playerID) },
		"death":  func(t *testing.T, s *Session, playerID uuid.UUID) { kill(t, delverEntity(t, s, playerID)) },
	}
	for name, end := range ends {
		t.Run(name, func(t *testing.T) {
			s, playerID, emitter, closer := roomTrial(t)

			end(t, s, playerID)
			tick(s)
			require.Len(t, s.endSessionCh, 1, "the trial has resolved")
			<-s.endSessionCh
			s.endSession()

			assert.Empty(t, emitter.settlements, "no settlement")
			assert.Empty(t, emitter.ends, "no match.ended")
			assert.Empty(t, closer.applied, "no progress applied")
			assert.Empty(t, s.GetPlayerIDs(), "the delver went home")
		})
	}

	t.Run("removed in play", func(t *testing.T) {
		s, playerID, emitter, closer := roomTrial(t)

		s.RemovePlayer(playerID.String())

		assert.Empty(t, emitter.settlements, "no settlement")
		assert.Empty(t, closer.applied, "no progress applied")
		assert.NotContains(t, s.GetPlayerIDs(), playerID, "their body is gone")
	})
}

// The trial's delver wears their worn gear, read as a non-run world reads it,
// and nothing is checked out: a run that never settles would never release
// it. R18.
func TestRoomTrial_SeatReadsTheWornGear_NeverChecksOut(t *testing.T) {
	client := &credentialRecordingClient{}
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, client, RunBounds(), withRoomTrial())

	entityID := s.AddPlayer(uuid.New(), types.CharacterInPlay{Name: "Wren", Class: "warrior", Level: 20}, "member-token")

	assert.Empty(t, client.calls("CheckOutRunGear"), "nothing is checked out")
	assert.Len(t, client.calls("GetLoadoutWithItems"), 1, "the worn loadout is read")
	assert.Len(t, wornIDs(t, s, entityID), 1, "the delver wears its weapon")
}

// The trial's floor 1, of a height-2 run, is the real generator's layout: a
// run world with a nav grid holding only its shell walls, the delver and their
// gear, its stairs, the escape door, in the start room, unlocked, its mystery
// chambers and what they hold, and the kinds. No monsters, no seal or gate,
// no traps, fountain, merchant, encounter, containers, tome or altar plan.
// R8, R11, R12; §Change: Every variant in the trial, R27, R30, R40.
func TestRoomTrial_FloorOneOfWallsStairsAndAnUnlockedDoorInTheStartRoom(t *testing.T) {
	s, _, _, _ := roomTrial(t)

	assert.Equal(t, types.WorldTypeRun, s.WorldType())
	require.NotNil(t, s.dungeon, "a dungeon floor, not the fallback")
	assert.NotNil(t, s.navGrid)
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	require.True(t, ok)
	assert.Equal(t, 1, floor.Depth)
	assert.Equal(t, 2, floor.Count, "height 2")
	_, tomeRun := s.tomePlan()
	assert.False(t, tomeRun, "no tome plan")

	// the stairs are pinned by climbTrial; a gate would be a barrier
	none := []ecs.ComponentType{
		ecs.ComponentTypeEnemy, ecs.ComponentTypeSeal, ecs.ComponentTypeSealPiece,
		ecs.ComponentTypeTrap, ecs.ComponentTypeFountain, ecs.ComponentTypeMerchant, ecs.ComponentTypeEncounterNPC,
		ecs.ComponentTypeContainer, ecs.ComponentTypeTome, ecs.ComponentTypeAltar, ecs.ComponentTypeHallowedAltar,
		ecs.ComponentTypeSwitch, ecs.ComponentTypeBarrier, ecs.ComponentTypeDoor, ecs.ComponentTypeCage,
	}
	for _, entity := range s.EntityManager.GetAllEntities() {
		if isSecretShortcut(entity) || isTrialChallenge(s, entity) || isDaisPiece(s, entity) || slices.Contains(hiddenCaches(s), entity) ||
			isTrialChamberPiece(s, entity) ||
			isTrapQuartersTrap(s, entity) || entity.HasComponent(ecs.ComponentTypeMerchant) ||
			entity.HasComponent(ecs.ComponentTypeEncounterNPC) || entity.HasComponent(ecs.ComponentTypeCage) {
			continue // a kind's, pinned by its own test
		}
		for _, kind := range none {
			assert.False(t, entity.HasComponent(kind), "the trial lays no %s", kind)
		}
	}
	assertTrialDoorInTheStartRoom(t, s)
}

// isTrialChamberPiece is whether e is a mystery wall or stands in one of the
// floor's mystery chambers (R40).
func isTrialChamberPiece(s *Session, e *ecs.Entity) bool {
	if systems.IsMysteryWall(e) {
		return true
	}
	tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return false
	}
	at := tc.(*components.TransformComponent)
	return s.dungeon.isChamberRegion(s.dungeon.regionAt(at.X, at.Y))
}

// assertTrialDoorInTheStartRoom is that the floor standing holds one escape
// door in its start room, the trial's door home, unlocked; any other stands
// in the floor's owed chamber (the run's escape door, R40). It returns the
// door home.
func assertTrialDoorInTheStartRoom(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	d := s.dungeon
	owed, owes := owedChamberIn(d.layout)
	var home []*ecs.Entity
	for _, door := range entitiesWith(s, ecs.ComponentTypeEscapeDoor) {
		at := transformOf(t, door)
		switch region := d.regionAt(at.X, at.Y); {
		case region == d.roomRegion(d.layout.Roles.Start):
			home = append(home, door)
		default:
			assert.True(t, owes && region == owed.Region, "any other escape door is the run's, in the owed chamber")
		}
	}
	require.Len(t, home, 1, "one escape door in the start room")
	lc, _ := home[0].GetComponent(ecs.ComponentTypeLockable)
	assert.False(t, lc.(*components.LockableComponents).IsLocked, "the door home is unlocked")
	return home[0]
}

// climbTrial stands the delver at floor 1's one stairs, in its layout's
// stairs room, and climbs: no seal holds them, so the gathered party climbs at
// once, and the loop builds floor 2. R27, R29; Edge States: climbing.
func climbTrial(t *testing.T, s *Session, playerID uuid.UUID) {
	t.Helper()
	stairs := entityIDsWith(s, ecs.ComponentTypeStairs)
	require.Len(t, stairs, 1, "floor 1 has stairs")
	e, _ := s.EntityManager.GetEntity(stairs[0])
	at := transformOf(t, e)
	assert.Equal(t, s.dungeon.layout.Roles.Stairs, s.dungeon.roomAt(at.X, at.Y), "in the layout's stairs room")
	assert.False(t, s.sealHolds(), "no seal holds the climb")

	require.NoError(t, interactWith(t, s, playerID, e))
	s.applyRequestedFloorChange()
	require.Equal(t, 2, currentFloor(t, s).Depth, "the party climbed at once")
}

// Floor 2 is the trial's top, built by the trial's own build from its row:
// no stairs up, its stairs down at its arrival point, the start room, through
// FS-2A6D8's builder, no monsters, and its own unlocked door in its start
// room. Floor 1 has no way down. R27, R29, R30, R42.
func TestRoomTrial_ClimbsToFloorTwo_TheTopWithItsOwnDoorHome(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	first := s.dungeon
	assert.Empty(t, stairsOf(s, components.StairsDown), "floor 1 has no way down")

	climbTrial(t, s, playerID)

	require.NotNil(t, s.dungeon, "floor 2 is a dungeon floor")
	assert.NotSame(t, first, s.dungeon, "a floor of its own")
	assert.True(t, s.isTopFloor(2), "floor 2 is the top")
	assert.Empty(t, stairsOf(s, components.StairsUp), "no stairs up")
	down := stairsOf(s, components.StairsDown)
	require.Len(t, down, 1, "floor 2 has its way down")
	at := transformOf(t, down[0])
	assert.Equal(t, s.dungeon.layout.Roles.Start, s.dungeon.roomAt(at.X, at.Y), "at its arrival point, the start room")
	assertStairsClearOfTheFloor(t, s)
	assert.Empty(t, monstersInWorld(s.EntityManager), "no monsters")
	assertTrialDoorInTheStartRoom(t, s)
}

// isTrialChallenge is whether e is a chest or a portcullis of one of the
// trial's challenge rooms.
func isTrialChallenge(s *Session, e *ecs.Entity) bool {
	return slices.ContainsFunc(s.dungeon.challenges, func(c *challengePlan) bool {
		return c.state != nil && (e.ID == c.state.Chest || e.ID == c.state.Portcullis)
	})
}

// Two trials built from the real generator stand on the same two floors: the
// same rooms, walls and roles on each. R10, R15; §Change: Every variant in the
// trial, R28.
func TestRoomTrial_EveryTrialIsTheSameTwoFloors(t *testing.T) {
	first, firstID, _, _ := roomTrial(t)
	second, secondID, _, _ := roomTrial(t)
	sameFloor := func(depth int) {
		require.NotNil(t, first.dungeon)
		require.NotNil(t, second.dungeon)
		assert.Equal(t, first.dungeon.layout.Rooms, second.dungeon.layout.Rooms, "floor %d's rooms", depth)
		assert.Equal(t, first.dungeon.layout.Walls, second.dungeon.layout.Walls, "floor %d's walls", depth)
		assert.Equal(t, first.dungeon.layout.Roles, second.dungeon.layout.Roles, "floor %d's roles", depth)
	}

	sameFloor(1)
	climbTrial(t, first, firstID)
	climbTrial(t, second, secondID)
	sameFloor(2)
}

// Stepping through either floor's door home is an escape that settles
// nothing: the trial resolves with no settlement, no match.ended and no
// progress, and the delver goes home. R16, R30.
func TestRoomTrial_ThroughEitherFloorsDoor_SettlesNothing(t *testing.T) {
	for _, depth := range []int{1, 2} {
		t.Run(fmt.Sprintf("floor %d", depth), func(t *testing.T) {
			s, playerID, emitter, closer := roomTrial(t)
			if depth == 2 {
				climbTrial(t, s, playerID)
			}
			door := assertTrialDoorInTheStartRoom(t, s)

			standAtFixture(t, delverEntity(t, s, playerID), door)
			require.NoError(t, s.handleInteract(playerID, door.ID))
			tick(s)
			require.Len(t, s.endSessionCh, 1, "the trial has resolved")
			<-s.endSessionCh
			s.endSession()

			assert.Empty(t, emitter.settlements, "no settlement")
			assert.Empty(t, emitter.ends, "no match.ended")
			assert.Empty(t, closer.applied, "no progress applied")
			assert.Empty(t, s.GetPlayerIDs(), "the delver went home")
		})
	}
}

// Each floor's build sets its monster pool at the seated level and its depth,
// as the Spire's population would, for what its kinds raise; no monster
// stands after either build. §Change: Every variant in the trial, R31.
func TestRoomTrial_EachFloorsBuildSetsItsPool_NoMonsterStands(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	assertPool := func(depth int) {
		s.mu.RLock()
		pool := s.floorPool
		s.mu.RUnlock()
		assert.NotEmpty(t, pool.Members, "floor %d's pool is set", depth)
		assert.Equal(t, tierOf(floorBaseLevel(roomTrialLevel, depth)), pool.LevelTier, "at the seated level and floor %d", depth)
		assert.Empty(t, monstersInWorld(s.EntityManager), "no monster stands on floor %d", depth)
	}

	assertPool(1)
	s.setFloorPool(floorPool{}) // floor 2's must come from its own build
	climbTrial(t, s, playerID)
	assertPool(2)
}

// A generator that fails leaves a floor of buildings with no monsters, so the
// developer can still walk out: its door home, unlocked, and the switch the
// trial's escape plan owes floor 1, both in the open. FS-JKGJF Edge States;
// FS-36KZS §A R8.
func TestRoomTrial_GeneratorFails_AFloorOfBuildingsWithNoMonsters(t *testing.T) {
	gen := &scriptedGenerator{}
	s, _, _, _ := roomTrial(t, func(s *Session) { s.generateDungeon = gen.generate })

	assert.Equal(t, 1, gen.calls, "the fixed seed is tried once")
	assert.Nil(t, s.dungeon, "a floor of buildings")
	assert.Empty(t, monstersInWorld(s.EntityManager), "no monsters")
	doors := entityIDsWith(s, ecs.ComponentTypeEscapeDoor)
	require.Len(t, doors, 1, "a way out")
	door, _ := s.EntityManager.GetEntity(doors[0])
	lc, _ := door.GetComponent(ecs.ComponentTypeLockable)
	assert.False(t, lc.(*components.LockableComponents).IsLocked, "the door home, unlocked")
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeSwitch), 1, "the switch floor 1 owes")
	assert.Empty(t, barriersOfKind(s, components.BarrierMysteryWall), "no mystery wall")

	// floor 2 of buildings still has its way down, beside the party (R42;
	// FS-2A6D8 §D R20)
	require.NoError(t, s.stepFloor(components.StairsUp))
	require.Nil(t, s.dungeon, "floor 2 is a floor of buildings too")
	assert.Len(t, stairsOf(s, components.StairsDown), 1, "floor 2 has its way down")
}

// The trial's hub gate stands at (400, 720), its arrival at (400, 620), and
// is not in hubGates. Its range overlaps no other gate's, the other dev gates'
// included; its arrival is outside every gate's range, and the other dev
// gates' arrivals outside its range; and both stand clear of every wall, NPC
// and resident's quarter. The client's hubKeepOut.test.ts holds the arrival
// and its walk to the gate off every prop and fence. FS-JKGJF §A R2.
func TestRoomTrialHubGate_StandsClearOfEverything(t *testing.T) {
	hub := builtHub()
	hub.AddDevTestRoomGate()
	hub.AddEndgameRunGate()
	hub.AddRoomTrialGate()

	gate := roomTrialHubGate
	assert.Equal(t, [2]float64{400, 720}, [2]float64{gate.X, gate.Y})
	x, y, ok := hub.GateArrival(components.GateDestinationDevRoomTrial)
	require.True(t, ok)
	assert.Equal(t, [2]float64{400, 620}, [2]float64{x, y})
	for _, g := range hubGates {
		assert.NotEqual(t, components.GateDestinationDevRoomTrial, g.Destination, "kept out of hubGates")
	}

	others := append(append([]hubGate{}, hubGates...), devTestRoomHubGate, endgameRunHubGate)
	for _, other := range others {
		assert.GreaterOrEqual(t, math.Hypot(gate.X-other.X, gate.Y-other.Y), 2*constants.GateRange,
			"its range overlaps the %s gate's", other.Destination)
	}
	for _, g := range append(others, gate) {
		assert.Greater(t, math.Hypot(gate.Arrival.X-g.X, gate.Arrival.Y-g.Y), constants.GateRange,
			"its arrival is in the %s gate's range", g.Destination)
	}
	for _, other := range []hubGate{devTestRoomHubGate, endgameRunHubGate} {
		assert.Greater(t, math.Hypot(other.Arrival.X-gate.X, other.Arrival.Y-gate.Y), constants.GateRange,
			"the %s gate's arrival is in its range", other.Destination)
	}

	points := map[string][2]float64{"gate": {gate.X, gate.Y}, "arrival": {gate.Arrival.X, gate.Arrival.Y}}
	for what, at := range points {
		for _, wall := range everyHubWall(t) {
			assert.Greater(t, wall.distanceTo(at[0], at[1]), constants.PlayerRadius, "the %s touches the wall at %+v", what, wall)
		}
		for _, foot := range footprints(hubWalls(t)) {
			assert.False(t, foot.contains(at[0], at[1]), "the %s is inside the building at %+v", what, foot)
		}
		for _, npc := range npcsIn(hub) {
			assert.Greater(t, math.Hypot(npc.At.X-at[0], npc.At.Y-at[1]), constants.GateRange, "the %s is beside %s", what, npc.Name)
		}
		for _, resident := range hubResidents {
			r := resident.Region
			quarter := box{X: r.X, Y: r.Y, W: r.W, H: r.H}
			assert.Greater(t, quarter.distanceTo(at[0], at[1]), constants.GateRange, "the %s is in %s's quarter", what, resident.Name)
		}
	}
}

// FS-JKGJF §B R13, R22. I-JKGJF-8.

// The trial lays exactly one secret shortcut, through FS-0CQS4's builder, shut
// and undetected over the passage its layout carved; its two rooms are the
// generator's pick, neither the start room, and the shortcut claims both so
// no later kind takes them.
func TestRoomTrial_LaysOneSecretShortcut(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	require.NotNil(t, d.layout.Shortcut, "the fixed layout carves a secret shortcut")

	shortcuts := barriersOfKind(s, components.BarrierSecretShortcut)
	require.Len(t, shortcuts, 1, "exactly one secret shortcut")
	assert.Equal(t, passageOf(d), doorCellsOf(shortcuts[0]), "over the layout's passage")
	assert.False(t, detected(shortcuts[0]), "laid undetected")
	for _, room := range d.shortcutRooms() {
		assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
		assert.Equal(t, contentClaimed, d.contents[room], "room %d is the shortcut's", room)
	}
}

// The trial's secret shortcut works as on a Spire floor: a delver at a mouth
// finds it, searches it, and the search opens the passage to walking. R13.
func TestRoomTrial_SecretShortcutFoundSearchedAndOpened(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	shortcut := barriersOfKind(s, components.BarrierSecretShortcut)[0]
	mouth := d.layout.Shortcut.Mouths[0]

	standOnCell(t, delverEntity(t, s, playerID), components.Cell{X: mouth.X, Y: mouth.Y})
	tick(s)
	require.True(t, detected(shortcut), "a delver at a mouth finds it")
	require.NoError(t, s.handleInteract(playerID, shortcut.ID))
	ticks(s, searchTicks)

	assert.True(t, barrierOpen(shortcut), "the search opens it")
	for _, c := range passageOf(d) {
		assert.True(t, s.navGrid.Walkable(c.X, c.Y), "open, the passage is ground")
	}
}

// FS-JKGJF §B R13, R14, R22. I-JKGJF-3.

// The trial lays exactly one locked reliquary, through FS-9TR4A's builder: a
// locked better chest in a room of its own and its key in another, neither
// the start room nor the secret shortcut's, which still stands. The chest's
// room is the challenge's and the key's room is claimed, so no later kind
// takes them.
func TestRoomTrial_LaysOneLockedReliquary(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	reliquary := d.challengePlanOf(components.ChallengeReliquary)
	require.NotNil(t, reliquary, "the fixed layout fits a locked reliquary")

	chest := theReliquary(t, s) // exactly one
	assert.True(t, containerOf(t, chest).Locked, "locked")
	assert.True(t, containerOf(t, chest).Better, "a better chest")
	key, _ := challengePiece(t, s, components.ChallengePieceReliquaryKey)

	room, keyRoom := reliquary.room, reliquary.helper
	at, keyAt := transformOf(t, chest), transformOf(t, key)
	assert.Equal(t, room, d.roomAt(at.X, at.Y), "the chest stands in the reliquary's room")
	assert.Equal(t, keyRoom, d.roomAt(keyAt.X, keyAt.Y), "the key lies in its key room")
	for _, r := range []int{room, keyRoom} {
		assert.NotEqual(t, d.layout.Roles.Start, r, "not the start room")
		assert.NotContains(t, d.shortcutRooms(), r, "not a room of the shortcut's")
	}
	assert.Equal(t, contentRole, d.contents[room], "the reliquary's room is the challenge's")
	assert.Equal(t, contentClaimed, d.contents[keyRoom], "its key room is claimed")
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
}

// The trial's reliquary works as on a Spire floor: its one delver forces it
// open with no key, and its ambush wakes, the only monsters the trial raises:
// a pack of the floor's pool, levelled to the seated delver, hunting the
// forcer. R11, R13, Edge States.
func TestRoomTrial_ReliquaryForced_WakesItsAmbushOfTheFloorsPool(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	body := delverEntity(t, s, playerID)
	chest := theReliquary(t, s)
	require.Empty(t, monstersInWorld(s.EntityManager), "no monsters at build")

	forcing(t, s, playerID, body, chest)
	advanceTimedOpensFor(s, ReliquaryForceDuration+0.1)

	openable, _ := chest.GetComponent(ecs.ComponentTypeOpenable)
	assert.True(t, openable.(*components.OpenableComponent).HasBeenOpened, "forced open")
	pack := monstersInWorld(s.EntityManager)
	require.GreaterOrEqual(t, len(pack), AmbushSizeMin, "its ambush woke")
	assert.LessOrEqual(t, len(pack), AmbushSizeMax)
	s.mu.RLock()
	pool := s.floorPool.archetypes()
	s.mu.RUnlock()
	for _, m := range pack {
		mc, _ := m.GetComponent(ecs.ComponentTypeEnemy)
		monster := mc.(*components.MonsterComponent)
		assert.Contains(t, pool, monster.Archetype, "of the floor's pool")
		assert.InDelta(t, 20, monster.Level, MonsterLevelSpread, "levelled to the seated delver")
		assert.Equal(t, body.ID, monster.LastAttacker, "hunting the forcer")
	}
}

// FS-JKGJF §B R13, R14, R22. I-JKGJF-4.

// The trial lays exactly one portcullis vault, through FS-9TR4A's builder: a
// better chest in a spare dead end shut by a portcullis over its barrier
// cells, and a winch in another room, neither the start room nor a room any
// other kind took, each of which still stands. The vault's room is the
// challenge's, and the trial claims the winch room so no later kind takes it.
func TestRoomTrial_LaysOnePortcullisVault(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	vault := d.challengePlanOf(components.ChallengeVault)
	require.NotNil(t, vault, "the fixed layout fits a portcullis vault")

	state := challengeOfKind(t, s, components.ChallengeVault) // exactly one
	chest := theVaultChest(t, s)
	assert.True(t, containerOf(t, chest).Better, "a better chest")
	barrier, pc := portcullisOf(t, s) // exactly one
	assert.Equal(t, state.Portcullis, barrier.ID)
	assert.False(t, barrierOpen(barrier), "shut from the build")
	spare, ok := d.spareRoom(vault.room)
	require.True(t, ok, "the vault is a spare dead end")
	assert.ElementsMatch(t, cellsOf(spare.Barrier), doorCellsOf(barrier), "over its barrier cells")
	winch, _ := theWinch(t, s)
	assert.Equal(t, winch.ID, pc.Winch)

	at, winchAt := transformOf(t, chest), transformOf(t, winch)
	assert.Equal(t, vault.room, d.roomAt(at.X, at.Y), "the chest stands in the vault")
	assert.Equal(t, vault.helper, d.roomAt(winchAt.X, winchAt.Y), "the winch stands in its room")
	reliquary := d.challengePlanOf(components.ChallengeReliquary)
	require.NotNil(t, reliquary, "the reliquary still stands")
	others := append([]int{reliquary.room, reliquary.helper}, d.shortcutRooms()...)
	for _, find := range append(hiddenCaches(s), trialWallClue(t, s)) {
		at := transformOf(t, find)
		others = append(others, d.roomAt(at.X, at.Y))
	}
	for _, room := range []int{vault.room, vault.helper} {
		assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
		assert.NotContains(t, others, room, "not a room another kind took")
	}
	assert.Equal(t, contentRole, d.contents[vault.room], "the vault's room is the challenge's")
	assert.Equal(t, contentClaimed, d.contents[vault.helper], "its winch room is the trial's claim")
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
	assert.Len(t, hiddenCaches(s), 1, "the hidden cache still stands")
}

// The reliquary, the vault and the dais stand on the one floor at once, three
// plans on its challenge record, each on rooms of its own, and every
// challenge lookup finds all three: each is a challenge room and nothing else
// is, the reliquary's key still answers, and the reliquary's forcing ambush
// keeps out of every one. FS-9TR4A R11, R12, R15; FS-JKGJF R13.
func TestRoomTrial_TheReliquaryTheVaultAndTheDaisAtOnce_TheLookupsFindAll(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	reliquary, vault, dais := d.challengePlanOf(components.ChallengeReliquary), d.challengePlanOf(components.ChallengeVault), d.challengePlanOf(components.ChallengeDais)
	require.NotNil(t, reliquary)
	require.NotNil(t, vault)
	require.NotNil(t, dais)

	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeChallenge), 3, "three challenges")
	held := []int{reliquary.room, reliquary.helper, vault.room, vault.helper, dais.room}
	assert.Len(t, held, len(uniqueRooms(held)), "each on rooms of its own: %v", held)
	for room := range d.layout.Rooms {
		want := room == reliquary.room || room == vault.room || room == dais.room
		assert.Equal(t, want, d.isChallengeRoom(room), "room %d", room)
	}
	keyRoom, _, ok := d.reliquaryKey()
	require.True(t, ok, "the reliquary's key answers beside the others")
	assert.Equal(t, reliquary.helper, keyRoom)
	at := transformOf(t, theReliquary(t, s))
	ambush := d.ambushRooms(point{at.X, at.Y})
	for _, room := range []int{reliquary.room, vault.room, dais.room} {
		assert.NotContains(t, ambush, room, "no ambush in a challenge room")
	}
}

// uniqueRooms is rooms with each room once.
func uniqueRooms(rooms []int) []int {
	out := slices.Clone(rooms)
	slices.Sort(out)
	return slices.Compact(out)
}

// The trial's vault works as on a Spire floor: its solo delver pulls the
// winch and the portcullis opens for the solo window, then drops once it has
// run out with nobody inside; pulled again, the seated warrior's Heave lifts
// it mid-window for good, and no window drops it. FS-9TR4A R22-R24.
func TestRoomTrial_VaultWinchOpensItForTheWindow_HeaveLiftsItForGood(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	s.sender = &recordingSender{}
	body := delverEntity(t, s, playerID)
	winch, _ := theWinch(t, s)
	barrier, pc := portcullisOf(t, s)
	assertPortcullis(t, s, false, "from the build")

	pull(t, s, playerID, winch)
	farFrom(t, s, body)
	assert.InDelta(t, WinchWindowSolo, pc.WindowLeft, 1e-9, "the solo window")
	assertPortcullis(t, s, true, "pulled")
	passSeconds(s, WinchWindowSolo+0.1)
	assertPortcullis(t, s, false, "dropped after the window, nobody inside")

	pull(t, s, playerID, winch)
	besidePortcullis(t, s, body, barrier)
	require.NoError(t, s.castSkill(playerID, types.PlayerCastSkillPayload{SkillID: "heave", TargetID: barrier.ID.String()}))
	ticks(s, castTicks(2))

	assert.True(t, pc.Lifted, "lifted for good")
	assert.Zero(t, pc.WindowLeft, "its window stopped")
	passSeconds(s, WinchWindowSolo+1)
	assertPortcullis(t, s, true, "no window drops it")
}

// FS-JKGJF §B R13, R14, R22. I-JKGJF-5.

// trialDais is the trial's dais plan, its frame in the Chasm's frame and its
// chest.
func trialDais(t *testing.T, s *Session) (*challengePlan, chasmFrame, *ecs.Entity) {
	t.Helper()
	d := s.dungeon
	require.NotNil(t, d)
	dais := d.challengePlanOf(components.ChallengeDais)
	require.NotNil(t, dais, "the fixed layout fits a pit-ringed dais")
	spare, ok := d.spareRoom(dais.room)
	require.True(t, ok, "the dais is a spare dead end")
	state := challengeOfKind(t, s, components.ChallengeDais) // exactly one
	chest, ok := s.EntityManager.GetEntity(state.Chest)
	require.True(t, ok)
	return dais, chasmFrameOf(d.layout.Rooms[dais.room].Rect, spare.Barrier), chest
}

// isDaisPiece is whether e is one of the trial's dais's pits or ledge spikes:
// a pit barrier or a trap in its room.
func isDaisPiece(s *Session, e *ecs.Entity) bool {
	dais := s.dungeon.challengePlanOf(components.ChallengeDais)
	if dais == nil {
		return false
	}
	inRoom := func(c components.Cell) bool {
		at := s.dungeon.cellCentre(c)
		return s.dungeon.roomAt(at.x, at.y) == dais.room
	}
	if bc, ok := e.GetComponent(ecs.ComponentTypeBarrier); ok && bc.(*components.BarrierComponent).Kind == components.BarrierPit {
		return slices.ContainsFunc(doorCellsOf(e), inRoom)
	}
	if tc, ok := e.GetComponent(ecs.ComponentTypeTrap); ok {
		return inRoom(tc.(*components.TrapComponent).Cell)
	}
	return false
}

// The trial lays exactly one pit-ringed dais, through FS-9TR4A's builder: a
// better chest on the island of a plain spare dead end ringed by shut pits,
// in a room of its own, neither the start room nor a room any other kind
// took, each of which still stands. The dais's room is the challenge's.
func TestRoomTrial_LaysOnePitRingedDais(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	dais, f, chest := trialDais(t, s)

	assert.True(t, containerOf(t, chest).Better, "a better chest")
	at := transformOf(t, chest)
	assert.Equal(t, f.cell(f.wide/2, f.deep-3), d.cellOf(point{at.X, at.Y}), "on its island")
	assert.NotEmpty(t, shutPitCells(s), "ringed by shut pits")

	reliquary, vault := d.challengePlanOf(components.ChallengeReliquary), d.challengePlanOf(components.ChallengeVault)
	require.NotNil(t, reliquary, "the reliquary still stands")
	require.NotNil(t, vault, "the vault still stands")
	others := append([]int{reliquary.room, reliquary.helper, vault.room, vault.helper}, d.shortcutRooms()...)
	for _, find := range append(hiddenCaches(s), trialWallClue(t, s)) {
		at := transformOf(t, find)
		others = append(others, d.roomAt(at.X, at.Y))
	}
	assert.NotEqual(t, d.layout.Roles.Start, dais.room, "not the start room")
	assert.NotContains(t, others, dais.room, "not a room another kind took")
	assert.Equal(t, contentRole, d.contents[dais.room], "the dais's room is the challenge's")
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
	assert.Len(t, hiddenCaches(s), 1, "the hidden cache still stands")
}

// The trial's dais works as on a Spire floor: the seated warrior, with no
// page to cross it, walks the ledge over its spikes to the spur and opens the
// chest from beside it. FS-9TR4A R27, R28.
func TestRoomTrial_DaisLedgeWalkedToTheChest(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	_, f, chest := trialDais(t, s)
	delver := delverEntity(t, s, playerID)
	path := ledgePath(f, daisWalk(f, shutPitCells(s)))
	standOn(t, s, delver, path[0])

	took := walkCells(t, s, delver, path, 30*20)

	require.LessOrEqual(t, took, 30*20, "along the ledge to the spur")
	at := transformOf(t, delver)
	assert.Equal(t, path[len(path)-1], s.dungeon.cellOf(point{at.X, at.Y}), "on the spur")
	besideChest(t, delver, chest)
	reach(t, s, playerID, chest.ID)
	require.NotNil(t, timedOpenOf(delver), "the chest opens to them")
	passSeconds(s, TimedOpenDuration+0.2)
	assert.True(t, openable(t, chest).HasBeenOpened, "opened")
}

// FS-JKGJF §B R13, R14, R22. I-JKGJF-6.

// The trial lays exactly one hidden cache, through FS-0CQS4's builder: shut
// and undetected on a room cell beside rock, in a room of its own, neither
// the start room nor a room an earlier kind took, which still stand. The
// cache claims its room so no later kind takes it, and touches no challenge.
func TestRoomTrial_LaysOneHiddenCache(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)

	caches := hiddenCaches(s)
	require.Len(t, caches, 1, "exactly one hidden cache")
	cache := caches[0]
	assert.False(t, openable(t, cache).IsOpen, "shut")
	assert.False(t, detected(cache), "laid undetected")
	at := transformOf(t, cache)
	assert.True(t, besideRock(d, d.cellOf(point{at.X, at.Y})), "a loose stone in the wall")

	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotContains(t, d.shortcutRooms(), room, "not a room of the shortcut's")
	reliquary := d.challengePlanOf(components.ChallengeReliquary)
	require.NotNil(t, reliquary, "the reliquary still stands")
	assert.NotContains(t, []int{reliquary.room, reliquary.helper}, room, "not a room of the reliquary's")
	assert.Equal(t, contentClaimed, d.contents[room], "the cache's room is claimed")
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
}

// The trial's hidden cache works as on a Spire floor: the seated delver
// steps up to it and notices it, opens it like a sack, and its gold, held in
// it, is taken into their pouch, which the trial never banks. R13, R14.
func TestRoomTrial_HiddenCacheFoundOpenedIntoThePouch(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	caches := hiddenCaches(s)
	require.Len(t, caches, 1)
	cache := caches[0]
	body := delverEntity(t, s, playerID)

	at := transformOf(t, cache)
	standOnCell(t, body, d.cellOf(point{at.X, at.Y}))
	tick(s)
	require.True(t, detected(cache), "a warrior beside it notices it")
	require.NoError(t, s.handleInteract(playerID, cache.ID))
	ticks(s, timedOpenTicks()+1)

	assert.True(t, openable(t, cache).IsOpen, "opened like a sack")
	require.Zero(t, pouchOf(t, body).Gold, "the open takes nothing")
	require.NoError(t, s.takeCurrency(playerID, cache.ID, types.CurrencyPartGold))
	assert.Positive(t, pouchOf(t, body).Gold, "its gold is in the pouch")
}

// FS-JKGJF §B R13, R14, R22. I-JKGJF-7.

// trialWallClue is the trial's one wall clue.
func trialWallClue(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	clues := loreOfKind(s, components.LoreWallClue)
	require.Len(t, clues, 1, "exactly one wall clue")
	return clues[0]
}

// The trial lays exactly one wall clue, through FS-0CQS4's builder, last of
// its kinds: pointing at the reliquary's key where it lies (a floor's key is
// always a clue's first target), in a room of its own that the clue's rules
// accept, neither the start room nor a room an earlier kind took, which still
// stand. The clue claims its room so no later kind takes it.
func TestRoomTrial_LaysOneWallClueAtTheReliquarysKey(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)

	clue := trialWallClue(t, s)
	lore := clueOf(t, clue)
	keyRoom, keyAt, ok := d.reliquaryKey()
	require.True(t, ok, "the reliquary's key lies on the floor")
	assert.Equal(t, components.ClueReliquaryKey, lore.Points, "the key's clue")
	assert.Equal(t, components.Spot{X: keyAt.x, Y: keyAt.y}, lore.Target, "pointing at the key where it lies")

	at := transformOf(t, clue)
	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room")
	assert.True(t, eligibleClueRoom(d, room, keyRoom), "room %d is one the clue's rules accept", room)
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotContains(t, d.shortcutRooms(), room, "not a room of the shortcut's")
	for _, c := range d.challenges {
		assert.NotContains(t, []int{c.room, c.helper}, room, "not a room of the %s's", c.kind)
	}
	cache := transformOf(t, hiddenCaches(s)[0])
	assert.NotEqual(t, d.roomAt(cache.X, cache.Y), room, "not the hidden cache's room")
	assert.Equal(t, contentClaimed, d.contents[room], "the clue's room is claimed")

	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
	challengeOfKind(t, s, components.ChallengeReliquary) // the reliquary still stands
	assert.Len(t, hiddenCaches(s), 1, "the hidden cache still stands")
}

// The trial's wall clue works as on a Spire floor: the seated delver walks up
// to it, sees it with no detection, and reads the way to the reliquary's key.
// R13.
func TestRoomTrial_WallClueReadsTheWayToTheKey(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	clue := trialWallClue(t, s)
	_, keyAt, _ := d.reliquaryKey()
	at := transformOf(t, clue)

	standOnCell(t, delverEntity(t, s, playerID), d.cellOf(point{at.X, at.Y}))
	require.Len(t, wallCluesIn(runState(t, s, playerID)), 1, "sent with no detection")
	require.NoError(t, s.handleInteract(playerID, clue.ID))

	reply := lastReply(t, s.sender.(*recordingSender), playerID)
	assert.Equal(t, true, reply["success"])
	assert.Equal(t, ReasonWallClue, reply["reason"])
	assert.Equal(t, string(components.ClueReliquaryKey), reply["target"])
	x, y := towardOf(t, reply)
	wantX, wantY := towardTarget(point{at.X, at.Y}, keyAt)
	assert.InDelta(t, wantX, x, 0.01, "toward the key")
	assert.InDelta(t, wantY, y, 0.01, "toward the key")
}

// The trial's wall clue keeps off a room an earlier kind took, even the one
// its rules would pick first: with that room claimed, the row lays its clue
// in another free room and claims it. R13.
func TestRoomTrial_WallClueKeepsOffARoomAnEarlierKindTook(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	first := trialWallClue(t, s)
	at := transformOf(t, first)
	taken := d.roomAt(at.X, at.Y)
	s.EntityManager.RemoveEntity(first.ID)
	d.contents[taken] = contentClaimed // as an earlier kind would have

	require.True(t, s.layRoomTrialWallClue(d), "another free room fits it")

	at = transformOf(t, trialWallClue(t, s))
	room := d.roomAt(at.X, at.Y)
	assert.NotEqual(t, taken, room, "not the taken room")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.Equal(t, contentClaimed, d.contents[room], "the clue's room is claimed")
}

// FS-JKGJF §Change: Every variant in the trial, R29, R33, R34, R44. I-JKGJF-11.

// trialTrapQuarter is floor 1's one trap quarter: the one room planned to hold
// traps.
func trialTrapQuarter(t *testing.T, d *dungeonFloor) int {
	t.Helper()
	rooms := d.roomsHolding(contentTrap)
	require.Len(t, rooms, 1, "exactly one trap quarter")
	return rooms[0]
}

// isTrapQuartersTrap is whether e is a trap standing in floor 1's trap
// quarter.
func isTrapQuartersTrap(s *Session, e *ecs.Entity) bool {
	tc, ok := e.GetComponent(ecs.ComponentTypeTrap)
	if !ok {
		return false
	}
	at := s.dungeon.cellCentre(tc.(*components.TrapComponent).Cell)
	room := s.dungeon.roomAt(at.x, at.y)
	return room >= 0 && s.dungeon.content(room) == contentTrap
}

// Floor 1 holds one trap quarter: a room, not the start room, whose content is
// traps, laid by the traps' builder on that room's ground only, so every trap
// of the floor stands in it, as many as floor 1 holds, at the shipped spacing
// and of the shipped kinds. The dais's ledge plates are the dais's own
// pieces, as the Chasm's are a seal's, pinned by its own test. R34.
func TestRoomTrial_LaysOneTrapQuarter_EveryTrapInsideIt(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	room := trialTrapQuarter(t, d)
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")

	traps := slices.DeleteFunc(entitiesWith(s, ecs.ComponentTypeTrap), func(e *ecs.Entity) bool { return isDaisPiece(s, e) })
	require.Len(t, traps, trapCount(firstFloor), "floor 1's count of traps")
	var cells []components.Cell
	for _, trap := range traps {
		tc, _ := trap.GetComponent(ecs.ComponentTypeTrap)
		c := tc.(*components.TrapComponent)
		at := transformOf(t, trap)
		assert.Equal(t, room, d.roomAt(at.X, at.Y), "every trap inside the trap quarter")
		assert.Contains(t, components.TrapKinds, c.Kind, "a shipped kind")
		assert.True(t, trapSpaced(c.Cell, cells), "the shipped spacing")
		cells = append(cells, c.Cell)
	}
}

// The trap quarter's row reads the floor through its own view: laid again on
// a floor with the quarter freed and its traps taken up, it leaves the real
// floor's doorways as they were and every room's content but the quarter's
// own mark. R34, R44.
func TestRoomTrial_TrapQuarter_LeavesTheFloorsDoorwaysAndContents(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	quarter := trialTrapQuarter(t, d)
	for _, trap := range entitiesWith(s, ecs.ComponentTypeTrap) {
		if isTrapQuartersTrap(s, trap) {
			s.EntityManager.RemoveEntity(trap.ID)
		}
	}
	d.contents[quarter] = contentQuiet
	doorway, contents := slices.Clone(d.doorway), slices.Clone(d.contents)

	require.True(t, s.layRoomTrialTraps(d), "the quarter is laid again")

	assert.Equal(t, doorway, d.doorway, "the floor's doorways are unchanged")
	room := trialTrapQuarter(t, d)
	contents[room] = contentTrap
	assert.Equal(t, contents, d.contents, "only the quarter's own content mark changed")
}

// Floor 1 holds the wandering merchant in a room of his own, through his own
// builder: a respite room no other row holds, neither the start room nor the
// stairs room, with floor 1's stock, which holds no tome (the trial has no
// floor above floor 2 for an altar). Every earlier row still stands. R34.
func TestRoomTrial_LaysTheMerchantInARoomOfHisOwn(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	merchant, wares := theMerchant(t, s)
	require.Len(t, entitiesWith(s, ecs.ComponentTypeMerchant), 1, "one merchant")
	r, ok := d.respiteAt(respiteMerchant)
	require.True(t, ok, "his respite room is planned")

	at := transformOf(t, merchant)
	room := d.roomAt(at.X, at.Y)
	assert.Equal(t, r.room, room, "in his respite room")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotEqual(t, d.layout.Roles.Stairs, room, "not the stairs room")
	assert.Equal(t, contentRole, d.contents[room], "a room of his own")
	assert.NotContains(t, d.shortcutRooms(), room, "not a room of the shortcut's")
	for _, c := range d.challenges {
		assert.NotContains(t, []int{c.room, c.helper}, room, "not a room of the %s's", c.kind)
	}
	assert.NotEqual(t, trialTrapQuarter(t, d), room, "not the trap quarter")

	assert.Nil(t, wares.Ware(components.WareTomeOfFilth), "no tome on floor 1 of two")
	for _, kind := range []components.ChallengeKind{components.ChallengeReliquary, components.ChallengeVault, components.ChallengeDais} {
		assert.NotNil(t, d.challengePlanOf(kind), "the %s still stands", kind)
	}
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
	assert.Len(t, hiddenCaches(s), 1, "the hidden cache still stands")
	assert.Len(t, loreOfKind(s, components.LoreWallClue), 1, "the wall clue still stands")
}

// The merchant's row passes over a room with no spot for him: with the room
// he took held whole, the row is laid again and stands him in the next room
// that fits, in a room of his own; the held room stays free. R34.
func TestRoomTrial_MerchantRoomWithNoSpot_TheNextRoomHoldsHim(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	first, _ := theMerchant(t, s)
	r, _ := d.respiteAt(respiteMerchant)
	held := r.room
	s.EntityManager.RemoveEntity(first.ID)
	d.respites = slices.DeleteFunc(d.respites, func(r respite) bool { return r.kind == respiteMerchant })
	d.contents[held] = contentQuiet
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, d.rectArea(d.layout.Rooms[held].Rect))

	require.True(t, s.layRoomTrialMerchant(d), "another room fits him")

	merchant, _ := theMerchant(t, s)
	at := transformOf(t, merchant)
	room := d.roomAt(at.X, at.Y)
	assert.NotEqual(t, held, room, "not the room with no spot")
	r, _ = d.respiteAt(respiteMerchant)
	assert.Equal(t, r.room, room, "in his respite room")
	assert.Equal(t, contentRole, d.contents[room], "a room of his own")
	assert.Equal(t, contentQuiet, d.contents[held], "the held room stays free")
}

// trialMerchantStocked is floor 1's merchant stood again where he was
// planned, after his full catalogue is stocked, and the delver beside him.
func trialMerchantStocked(t *testing.T, s *Session, playerID uuid.UUID) (*ecs.Entity, *components.MerchantComponent) {
	t.Helper()
	first, _ := theMerchant(t, s)
	s.EntityManager.RemoveEntity(first.ID)
	stockMerchantCatalogue(s)
	s.layMerchant(firstFloor, s.dungeon)
	merchant, wares := theMerchant(t, s)
	standAtFixture(t, delverEntity(t, s, playerID), merchant)
	return merchant, wares
}

// The trial has no wallet, so its merchant's buys are paid from the pouch
// alone: a buy the pouch covers is granted on the tick, one it does not is
// refused wallet_unavailable with nothing taken; neither reaches a wallet.
// R32, R34; Edge States "A buy the pouch does not cover".
func TestRoomTrial_MerchantBuy_PaidFromThePouchOrRefusedWalletUnavailable(t *testing.T) {
	cases := []struct {
		name  string
		pouch int
		reply map[string]interface{}
		left  int
		stock int
	}{
		{"the pouch covers it", 100, map[string]interface{}{"success": true, "ware": "greater_health_potion"}, 100 - int(MerchantGreaterPotionPrice), MerchantGreaterPotionStock - 1},
		{"the pouch falls short", 50, map[string]interface{}{"reason": RefusalWalletUnavailable}, 50, MerchantGreaterPotionStock},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s, playerID, _, _ := roomTrial(t)
			require.False(t, s.PaysFromWallet(), "a trial run has no wallet")
			merchant, wares := trialMerchantStocked(t, s, playerID)
			body := delverEntity(t, s, playerID)
			fillPouch(body, components.RunCurrency{Gold: tc.pouch})

			s.buy(playerID, merchant.ID, components.WareGreaterHealthPotion)

			var replies []map[string]interface{}
			for _, m := range s.sender.(*recordingSender).to(playerID) {
				if m.Action == string(constants.ActionBuy) {
					replies = append(replies, m.Payload)
				}
			}
			require.Len(t, replies, 1, "answered on the tick")
			for k, v := range tc.reply {
				assert.Equal(t, v, replies[0][k], k)
			}
			assert.Equal(t, tc.left, pouchOf(t, body).Gold)
			assert.Equal(t, tc.stock, wares.Ware(components.WareGreaterHealthPotion).Left)
			assert.False(t, s.purchases.pending(playerID), "nothing in flight to a wallet")
		})
	}
}

// FS-JKGJF §Change: Every variant in the trial, R37, R38, R44. I-JKGJF-12.

// trialEncounterKinds is the three encounter kinds floor 1 holds (R37).
var trialEncounterKinds = []components.EncounterKind{
	components.EncounterLostPilgrims, components.EncounterCaptives, components.EncounterCutthroats,
}

// trialEncounter is floor 1's encounter entity of kind and its component.
func trialEncounter(t *testing.T, s *Session, kind components.EncounterKind) (*ecs.Entity, *components.EncounterComponent) {
	t.Helper()
	e, ec, ok := s.floorEncounterOf(kind)
	require.True(t, ok, "the %s stand", kind)
	return e, ec
}

// Floor 1 holds the three encounters at once, each through its own kind's
// plan and lay, each in a room of its own: neither the start room nor a room
// any other row holds, which the encounter claims. Every earlier row still
// stands. R33, R37, R44.
func TestRoomTrial_FloorOneHoldsTheThreeEncounters_EachInARoomOfItsOwn(t *testing.T) {
	s, _, _, _ := roomTrial(t)
	d := s.dungeon
	require.NotNil(t, d)
	require.Len(t, d.encounters, len(trialEncounterKinds), "three encounters")
	require.Len(t, entityIDsWith(s, ecs.ComponentTypeEncounter), len(trialEncounterKinds), "all three stand")

	others := slices.Clone(d.shortcutRooms())
	for _, c := range d.challenges {
		others = append(others, c.room, c.helper)
	}
	merchant, _ := d.respiteAt(respiteMerchant)
	others = append(others, merchant.room, trialTrapQuarter(t, d))
	var rooms []int
	for _, kind := range trialEncounterKinds {
		plan := d.encounterOf(kind)
		require.NotNil(t, plan, "the %s are planned", kind)
		_, ec := trialEncounter(t, s, kind)
		assert.Equal(t, plan.room, ec.Room, "the %s stand where planned", kind)
		assert.NotEqual(t, d.layout.Roles.Start, plan.room, "the %s: not the start room", kind)
		assert.Equal(t, contentClaimed, d.contents[plan.room], "the %s: a room of their own", kind)
		assert.NotContains(t, others, plan.room, "the %s: no other row's room", kind)
		for _, id := range ec.NPCs {
			npc, _ := s.EntityManager.GetEntity(id)
			at := transformOf(t, npc)
			assert.Equal(t, plan.room, d.roomAt(at.X, at.Y), "the %s: each NPC in their room", kind)
		}
		rooms = append(rooms, plan.room)
	}
	assert.Len(t, uniqueRooms(rooms), len(trialEncounterKinds), "each in a room of its own")

	for _, kind := range []components.ChallengeKind{components.ChallengeReliquary, components.ChallengeVault, components.ChallengeDais} {
		assert.NotNil(t, d.challengePlanOf(kind), "the %s still stands", kind)
	}
	assert.Len(t, barriersOfKind(s, components.BarrierSecretShortcut), 1, "the shortcut still stands")
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeMerchant), 1, "the merchant still stands")
	assert.Len(t, hiddenCaches(s), 1, "the hidden cache still stands")
	assert.Len(t, loreOfKind(s, components.LoreWallClue), 1, "the wall clue still stands")
}

// Each of floor 1's encounters is found by its own lookups, the others
// standing beside it: a talk to a pilgrim starts their plea and its wave
// comes from the floor's pool; the Captives' key lies on its planned spot,
// no elite standing to carry it, and taken it opens their cage, freeing them;
// a talk to a cutthroat starts their parley and they can be hired. R31, R37.
func TestRoomTrial_FloorOnesEncounters_EachFoundByItsLookups(t *testing.T) {
	t.Run("lost pilgrims", func(t *testing.T) {
		s, playerID, _, _ := roomTrial(t)
		body := delverEntity(t, s, playerID)
		encounter, ec := trialEncounter(t, s, components.EncounterLostPilgrims)
		pilgrim, _ := s.EntityManager.GetEntity(ec.NPCs[0])

		talkTo(t, s, playerID, body, pilgrim)
		assert.Equal(t, components.LinePilgrimPlea, npcOf(t, pilgrim).Line, "the pilgrim pleads")
		farFrom(t, s, body)
		ticks(s, seconds(PilgrimWaveDelay)+1)
		wc, _ := encounter.GetComponent(ecs.ComponentTypePilgrimWave)
		wave := wc.(*components.PilgrimWaveComponent)
		require.True(t, wave.Pleaded, "their plea started")
		require.NotEmpty(t, wave.Wave, "their wave came")
		s.mu.RLock()
		pool := s.floorPool.archetypes()
		s.mu.RUnlock()
		for _, id := range wave.Wave {
			m, ok := s.EntityManager.GetEntity(id)
			require.True(t, ok)
			assert.Contains(t, pool, monsterOf(m).Archetype, "of the floor's pool")
		}
	})
	t.Run("captives", func(t *testing.T) {
		s, playerID, _, _ := roomTrial(t)
		body := delverEntity(t, s, playerID)
		encounter, _ := trialEncounter(t, s, components.EncounterCaptives)
		cc, _ := encounter.GetComponent(ecs.ComponentTypeCaptives)
		captives := cc.(*components.CaptivesComponent)
		assert.Equal(t, uuid.Nil, captives.Carrier, "no elite carries the key")
		key := onlyEntity(t, s, ecs.ComponentTypeCageKey)
		at := transformOf(t, key)
		assert.Equal(t, s.dungeon.encounterOf(components.EncounterCaptives).key.at, point{at.X, at.Y}, "on its planned spot")

		standAtFixture(t, body, key)
		require.NoError(t, s.handleInteract(playerID, key.ID))
		require.True(t, captives.KeyCarried, "the key is carried")
		cage := onlyEntity(t, s, ecs.ComponentTypeCage)
		standAtFixture(t, body, cage)
		require.NoError(t, s.handleInteract(playerID, cage.ID))
		cg, _ := cage.GetComponent(ecs.ComponentTypeCage)
		assert.True(t, cg.(*components.CageComponent).Open, "the key opens their cage")
		assert.Equal(t, CaptiveCount, s.livingAllies(), "the captives are freed")
	})
	t.Run("cutthroats", func(t *testing.T) {
		s, playerID, _, _ := roomTrial(t)
		body := delverEntity(t, s, playerID)
		encounter, ec := trialEncounter(t, s, components.EncounterCutthroats)
		speaker, _ := s.EntityManager.GetEntity(ec.NPCs[0])
		cc, _ := encounter.GetComponent(ecs.ComponentTypeCutthroats)
		cutthroats := cc.(*components.CutthroatsComponent)

		talkTo(t, s, playerID, body, speaker)
		assert.Equal(t, components.LineCutthroatGreet, npcOf(t, speaker).Line, "the cutthroat greets")
		assert.True(t, cutthroats.Parleyed, "their parley started")
		require.NoError(t, s.Hire(speaker.ID, playerID))
		assert.True(t, cutthroats.Hired, "they are hired")
		assert.Equal(t, CutthroatCount, s.livingAllies())
	})
}

// A Mercenary's Take a Contract places the trial's one contract on floor 1,
// the floor with stairs, its mark spawning in a far room; on floor 2, the
// top, it is refused as on any top floor, nothing taken. R38.
func TestRoomTrial_TakeAContract_AMarkOnFloorOne_RefusedOnFloorTwo(t *testing.T) {
	t.Run("floor 1", func(t *testing.T) {
		s, playerID, _, _ := roomTrial(t)
		require.NoError(t, s.TakeContract(playerID))
		mark := theMark(t, s)
		at := transformOf(t, mark)
		room := s.dungeon.roomAt(at.X, at.Y)
		require.GreaterOrEqual(t, room, 0, "in a room")
		assert.True(t, s.dungeon.markRoomOpen(room), "not the start, stairs, a hidden or a respite room")
	})
	t.Run("floor 2", func(t *testing.T) {
		s, playerID, _ := trialFloorTwo(t)
		assert.ErrorIs(t, s.TakeContract(playerID), ErrContractNoStairs)
		assert.Empty(t, contractMarks(s), "no mark")
		_, taken := s.contract()
		assert.False(t, taken, "nothing taken")
	})
}

// FS-JKGJF §Change: Every variant in the trial, R29, R33, R36, R44. I-JKGJF-13.

// trialFloorTwo is a room trial climbed to floor 2, its top.
func trialFloorTwo(t *testing.T) (*Session, uuid.UUID, *dungeonFloor) {
	t.Helper()
	s, playerID, _, _ := roomTrial(t)
	climbTrial(t, s, playerID)
	require.NotNil(t, s.dungeon, "floor 2 is a dungeon floor")
	return s, playerID, s.dungeon
}

// trialSecretDoor is the secret door over floor 2's hidden room that holds
// use, and that room.
func trialSecretDoor(t *testing.T, s *Session, use hiddenUse) (*ecs.Entity, levelgen.BarredRoom) {
	t.Helper()
	h, ok := s.dungeon.hiddenRoomOf(use)
	require.True(t, ok, "a hidden room holds the %s", use)
	corner := components.Cell{X: h.Barrier.X, Y: h.Barrier.Y}
	for _, door := range barriersOfKind(s, components.BarrierSecretDoor) {
		if slices.Contains(doorCellsOf(door), corner) {
			return door, h
		}
	}
	require.Fail(t, "no secret door over the hidden room", "use %s", use)
	return nil, h
}

// trialHiddenChest is the better chest standing in room.
func trialHiddenChest(t *testing.T, s *Session, room int) *ecs.Entity {
	t.Helper()
	var chests []*ecs.Entity
	for _, e := range entitiesWith(s, ecs.ComponentTypeContainer) {
		at := transformOf(t, e)
		if s.dungeon.roomAt(at.X, at.Y) == room {
			chests = append(chests, e)
		}
	}
	require.Len(t, chests, 1, "one chest in the hidden room")
	cc, _ := chests[0].GetComponent(ecs.ComponentTypeContainer)
	require.True(t, cc.(*components.ContainerComponent).Better, "the hidden room's better chest")
	return chests[0]
}

// Floor 2 asks for two hidden rooms, the chest's and the stair key's, and
// lays both through the hidden rooms' own lay: two secret doors, shut and
// undetected; behind the chest's, a better chest concealed by it; the stair
// key's room left for the seals' row. Neither is the start room, and each is
// a role room no later row takes. R33, R36.
func TestRoomTrial_FloorTwoLaysTheSecretDoorAndItsHiddenRoom_TheChestBehindIt(t *testing.T) {
	s, _, d := trialFloorTwo(t)

	require.Len(t, d.layout.Hidden, 2, "two hidden rooms")
	assert.Equal(t, []hiddenUse{hiddenChest, hiddenStairKey}, d.hidden, "the chest's and the stair key's")
	doors := barriersOfKind(s, components.BarrierSecretDoor)
	require.Len(t, doors, 2, "a secret door over each")
	for _, door := range doors {
		assert.False(t, barrierOpen(door), "shut")
		assert.False(t, detected(door), "laid undetected")
	}
	for _, h := range d.layout.Hidden {
		assert.NotEqual(t, d.layout.Roles.Start, h.Room, "not the start room")
		assert.Equal(t, contentRole, d.contents[h.Room], "room %d is the hidden room's own", h.Room)
	}

	door, h := trialSecretDoor(t, s, hiddenChest)
	chest := trialHiddenChest(t, s, h.Room)
	assert.Equal(t, door.ID, concealedBy(chest), "concealed by its door")
}

// Floor 2's secret door works as on a Spire floor: a delver beside it finds
// it, searches it, and the search opens it on its hidden room, whose chest is
// sent from then. R36.
func TestRoomTrial_FloorTwosSecretDoorSearched_OpensOnItsChest(t *testing.T) {
	s, playerID, _ := trialFloorTwo(t)
	door, h := trialSecretDoor(t, s, hiddenChest)
	chest := trialHiddenChest(t, s, h.Room)
	listed := func() bool {
		return slices.ContainsFunc(runState(t, s, playerID).Containers, func(c *types.ContainerState) bool { return c.EntityID == chest.ID })
	}
	require.False(t, listed(), "nothing on the wire names the room")

	k := &keyRun{s: s, sender: s.sender.(*recordingSender), delvers: []uuid.UUID{playerID}, hidden: h, door: door}
	k.search(t, playerID)
	ticks(s, searchTicks)

	assert.True(t, barrierOpen(door), "the search opens it")
	assert.True(t, listed(), "its chest is sent once it opens")
}

// Floor 2 holds the healing fountain in a room of its own, through its own
// builder: its respite room, neither the start room, the stairs room nor a
// hidden room, its pool fixed from the delver at the build; and it heals as
// shipped, a delver at half health beside it gaining 4% of their max over a
// second. R36.
func TestRoomTrial_FloorTwoLaysTheFountainInARoomOfItsOwn_ItHeals(t *testing.T) {
	s, playerID, d := trialFloorTwo(t)
	fountain, fc, ok := fountainOf(s)
	require.True(t, ok, "floor 2 holds a fountain")
	require.Len(t, entitiesWith(s, ecs.ComponentTypeFountain), 1, "one fountain")
	r, ok := d.respiteAt(respiteFountain)
	require.True(t, ok, "its respite room is planned")
	assert.Positive(t, fc.Pool, "its pool is set from the delver")

	at := transformOf(t, fountain)
	room := d.roomAt(at.X, at.Y)
	assert.Equal(t, r.room, room, "in its respite room")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotEqual(t, d.layout.Roles.Stairs, room, "not the stairs room")
	assert.False(t, d.isHidden(room), "not a hidden room")
	assert.Equal(t, contentRole, d.contents[room], "a room of its own")

	// one tick, so the delver's gear counts toward their max
	tick(s)
	delver := delverEntity(t, s, playerID)
	body := transformOf(t, delver)
	body.X, body.Y = at.X+constants.PlayerRadius+5, at.Y
	health := healthComponentOf(delver)
	health.CurrentHealth = health.MaxHealth / 2
	before := health.CurrentHealth
	ticks(s, 30)
	assert.InDelta(t, before+health.MaxHealth*4/100, health.CurrentHealth, 1, "it heals as shipped")
}

// Floor 2 holds the hallowed altar in the open, through its own builder,
// with no run plan: in a quarter of its own, neither the start room, the
// stairs room, a hidden room nor the fountain's; and praying at it blesses
// as shipped, the altar spent after. R36.
func TestRoomTrial_FloorTwoLaysTheHallowedAltarInTheOpen_PrayingBlesses(t *testing.T) {
	s, playerID, d := trialFloorTwo(t)
	_, planned := s.hallowedAltarPlan()
	assert.False(t, planned, "no hallowed altar plan")
	altar := onlyEntity(t, s, ecs.ComponentTypeHallowedAltar)
	assert.False(t, altar.HasComponent(ecs.ComponentTypeConcealed), "in the open")

	at := transformOf(t, altar)
	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotEqual(t, d.layout.Roles.Stairs, room, "not the stairs room")
	assert.False(t, d.isHidden(room), "not a hidden room")
	assert.False(t, d.isRespite(room), "not the fountain's room")
	assert.Equal(t, contentClaimed, d.contents[room], "a quarter of its own")

	tick(s)
	// on open ground: beside a wall, the push out of it would cancel the prayer
	standBeside(t, s, delverEntity(t, s, playerID), altar, constants.DefaultInteractableRange/2)
	require.NoError(t, s.handleInteract(playerID, altar.ID))
	ticks(s, int(PrayDuration*30)+2)
	assert.True(t, systems.Blessed(delverEntity(t, s, playerID)), "the prayer blesses")
	assert.True(t, hallowedAltarPrayed(altar), "the altar is spent")
}

// The hallowed altar's row passes over a room with no spot for it: with the
// room it took held whole, the row is laid again and stands it in the next
// room that fits, which it claims; the held room stays free. R36.
func TestRoomTrial_HallowedAltarRoomWithNoSpot_TheNextRoomHoldsIt(t *testing.T) {
	s, _, d := trialFloorTwo(t)
	first := onlyEntity(t, s, ecs.ComponentTypeHallowedAltar)
	at := transformOf(t, first)
	held := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, held, 0, "the first altar is in a room")
	s.EntityManager.RemoveEntity(first.ID)
	d.contents[held] = contentQuiet
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, d.rectArea(d.layout.Rooms[held].Rect))

	require.True(t, s.layRoomTrialHallowedAltar(d), "another room fits it")

	altar := onlyEntity(t, s, ecs.ComponentTypeHallowedAltar)
	at = transformOf(t, altar)
	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room")
	assert.NotEqual(t, held, room, "not the room with no spot")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotEqual(t, d.layout.Roles.Stairs, room, "not the stairs room")
	assert.False(t, d.isHidden(room), "not a hidden room")
	assert.False(t, d.isRespite(room), "not the fountain's room")
	assert.Equal(t, contentClaimed, d.contents[room], "a quarter of its own")
	assert.Equal(t, contentQuiet, d.contents[held], "the held room stays free")
}

// trialSealKinds is the five seal kinds floor 2 holds, one seal each (R35).
var trialSealKinds = []components.SealKind{
	components.SealLeverOrder, components.SealWeightedPlates, components.SealHiddenKey,
	components.SealChasm, components.SealBraziers,
}

// trialSeals is floor 2's seals, by kind.
func trialSeals(t *testing.T, s *Session) map[components.SealKind]*ecs.Entity {
	t.Helper()
	seals := map[components.SealKind]*ecs.Entity{}
	for _, e := range entitiesWith(s, ecs.ComponentTypeSeal) {
		seals[sealComponentOf(e).Kind] = e
	}
	return seals
}

// trialSealRooms is the rooms seal's pieces, and the lore pieces telling it,
// stand in, each once.
func trialSealRooms(t *testing.T, s *Session, seal *ecs.Entity) []int {
	t.Helper()
	var rooms []int
	for _, e := range s.EntityManager.GetAllEntities() {
		pc, piece := e.GetComponent(ecs.ComponentTypeSealPiece)
		lc, lore := e.GetComponent(ecs.ComponentTypeLorePiece)
		if (piece && pc.(*components.SealPieceComponent).Seal == seal.ID) || (lore && lc.(*components.LorePieceComponent).Tells == seal.ID) {
			at := transformOf(t, e)
			rooms = append(rooms, s.dungeon.roomAt(at.X, at.Y))
		}
	}
	return uniqueRooms(rooms)
}

// Floor 2 holds the five seals at once, one of each kind, none chained: each
// a chain of one with every piece standing from the build. They stand where
// their kinds put them, each in quarters of its own and none in the start
// room: the levers and their mural, the plates' room and the three braziers
// in rooms no other seal shares and no later row takes; the stair key in its
// hidden room, concealed by its secret door; the Chasm dug across the stairs
// room with its bridge lever there; the gate at that room's doorway, shut.
// R33, R35.
func TestRoomTrial_FloorTwoHoldsTheFiveSealsAtOnce_NoneChained(t *testing.T) {
	s, _, d := trialFloorTwo(t)
	seals := trialSeals(t, s)
	require.Len(t, entitiesWith(s, ecs.ComponentTypeSeal), len(trialSealKinds), "five seals")

	taken := map[int]components.SealKind{}
	for _, kind := range trialSealKinds {
		seal, ok := seals[kind]
		require.True(t, ok, "a %s seal", kind)
		sc := sealComponentOf(seal)
		assert.Equal(t, 1, sc.Stage, "%s: a chain of one, no later stage waiting", kind)
		assert.False(t, sc.Broken, "%s stands", kind)
		rooms := trialSealRooms(t, s, seal)
		require.NotEmpty(t, rooms, "%s's pieces stand from the build", kind)
		for _, room := range rooms {
			require.GreaterOrEqual(t, room, 0, "%s's pieces stand in rooms", kind)
			assert.NotEqual(t, d.layout.Roles.Start, room, "%s: not the start room", kind)
			if other, held := taken[room]; held {
				assert.Failf(t, "two seals share a room", "room %d holds %s and %s", room, other, kind)
			}
			taken[room] = kind
			assert.NotEqual(t, contentQuiet, d.contents[room], "%s's room %d is no later row's", kind, room)
		}
	}
	assert.Len(t, piecesOfKind(s, components.SealPieceLever), LeverCountLow, "the levers")
	assert.Len(t, entitiesWith(s, ecs.ComponentTypeLorePiece), 1, "their mural")
	assert.Len(t, piecesOfKind(s, components.SealPiecePlate), PlateCountLow, "the plates")
	assert.Len(t, piecesOfKind(s, components.SealPieceBlock), PlateCountLow, "a block each")
	assert.Len(t, piecesOfKind(s, components.SealPieceBrazier), BrazierCount, "the braziers")

	key, ok := stairKeyOf(s)
	require.True(t, ok, "the stair key lies")
	door, h := trialSecretDoor(t, s, hiddenStairKey)
	keyAt := transformOf(t, key)
	assert.Equal(t, h.Room, d.roomAt(keyAt.X, keyAt.Y), "in the stair key's hidden room")
	assert.Equal(t, door.ID, concealedBy(key), "concealed by its secret door")

	require.NotNil(t, d.chasm, "the Chasm is dug")
	assert.NotEmpty(t, barriersOfKind(s, components.BarrierPit), "its pits laid")
	bridge := piecesOfKind(s, components.SealPieceBridgeLever)
	require.Len(t, bridge, 1, "its bridge lever")
	bridgeAt := transformOf(t, bridge[0])
	assert.Equal(t, d.layout.Roles.Stairs, d.roomAt(bridgeAt.X, bridgeAt.Y), "across the stairs room")

	gate := gateOf(t, s)
	assert.Equal(t, cellsOf(d.layout.Stairs.Barrier), doorCellsOf(gate), "at the stairs room's doorway")
	assert.False(t, barrierOpen(gate), "shut while its seals stand")
	assert.Empty(t, stairsOf(s, components.StairsUp), "gating no stairs")
}

// sealPieceIDs is every seal piece of the floor, by entity id.
func sealPieceIDs(s *Session) []uuid.UUID {
	return entityIDsWith(s, ecs.ComponentTypeSealPiece)
}

// A seal's rooms are each held once, however many of its pieces stand in
// one: the levers and their mural in one room hold that room's area once,
// and the room is claimed. R35.
func TestRoomTrial_SealRoomsHeldOnceEach(t *testing.T) {
	s, _, d := trialFloorTwo(t)
	room := -1
	for r := range d.layout.Rooms {
		if d.contents[r] == contentQuiet {
			room = r
			break
		}
	}
	require.GreaterOrEqual(t, room, 0, "a quiet room on floor 2")
	c := d.roomCentre(room)
	plan := sealPlan{kind: components.SealLeverOrder, pieces: []plannedPiece{
		{kind: components.SealPieceLever, at: c},
		{kind: components.SealPieceLever, at: point{c.x + 1, c.y}},
		{lore: components.LoreMural, at: point{c.x, c.y + 1}},
	}}
	held := len(s.objectOccupiedPlaceAreas)

	s.claimRoomTrialSealRooms(d, plan)

	assert.Len(t, s.objectOccupiedPlaceAreas, held+1, "the room's area held once")
	assert.Equal(t, contentClaimed, d.contents[room], "the room is claimed")
}

// Each of floor 2's seals breaks by its own working, through the interact
// path and the tick as on a Spire floor, with one delver but for the
// plates, held by two bodies; breaking it breaks no other seal and lays no
// piece of any seal: none waits on another. R35; Edge States: a two-body seal
// with one delver is laid anyway.
func TestRoomTrial_FloorTwosSealsEachBreakByTheirOwnWorking_LayingNoOther(t *testing.T) {
	work := map[components.SealKind]func(t *testing.T, s *Session, playerID uuid.UUID){
		components.SealLeverOrder: func(t *testing.T, s *Session, playerID uuid.UUID) {
			for _, lever := range leversInTurn(t, s) {
				pull(t, s, playerID, lever)
			}
		},
		components.SealWeightedPlates: func(t *testing.T, s *Session, playerID uuid.UUID) {
			plates := piecesOfKind(s, components.SealPiecePlate)
			secondID := uuid.New()
			s.AddPlayer(secondID, types.CharacterInPlay{Name: "Second", Class: "warrior"}, "")
			standOn(t, s, delverEntity(t, s, playerID), pieceOf(plates[0]).Cell)
			standOn(t, s, delverEntity(t, s, secondID), pieceOf(plates[1]).Cell)
			tick(s)
		},
		components.SealHiddenKey: func(t *testing.T, s *Session, playerID uuid.UUID) {
			door, h := trialSecretDoor(t, s, hiddenStairKey)
			k := &keyRun{s: s, sender: s.sender.(*recordingSender), delvers: []uuid.UUID{playerID}, hidden: h, door: door}
			k.search(t, playerID)
			ticks(s, searchTicks)
			key, ok := stairKeyOf(s)
			require.True(t, ok, "the key lies")
			keyAt := transformOf(t, key)
			body := transformOf(t, delverEntity(t, s, playerID))
			body.X, body.Y = keyAt.X+20, keyAt.Y
			require.NoError(t, s.handleInteract(playerID, key.ID))
			body.X, body.Y, _, _ = gateApproach(s)
			require.NoError(t, s.handleInteract(playerID, gateOf(t, s).ID))
		},
		components.SealChasm: func(t *testing.T, s *Session, playerID uuid.UUID) {
			pull(t, s, playerID, piecesOfKind(s, components.SealPieceBridgeLever)[0])
		},
		components.SealBraziers: func(t *testing.T, s *Session, playerID uuid.UUID) {
			for _, brazier := range piecesOfKind(s, components.SealPieceBrazier) {
				pull(t, s, playerID, brazier)
			}
		},
	}
	for _, kind := range trialSealKinds {
		t.Run(string(kind), func(t *testing.T) {
			s, playerID, _ := trialFloorTwo(t)
			seals := trialSeals(t, s)
			others := slices.DeleteFunc(sealPieceIDs(s), func(id uuid.UUID) bool {
				piece, _ := s.EntityManager.GetEntity(id)
				return pieceOf(piece).Seal == seals[kind].ID
			})

			work[kind](t, s, playerID)

			assert.True(t, sealComponentOf(seals[kind]).Broken, "%s breaks by its own working", kind)
			for other, seal := range seals {
				if other != kind {
					assert.False(t, sealComponentOf(seal).Broken, "%s still stands", other)
				}
			}
			for _, id := range sealPieceIDs(s) {
				piece, _ := s.EntityManager.GetEntity(id)
				if pieceOf(piece).Seal != seals[kind].ID {
					assert.Contains(t, others, id, "no other seal's piece is laid")
				}
			}
			assert.False(t, barrierOpen(gateOf(t, s)), "the other gate-holding seals keep the gate shut")
		})
	}
}

// The gate stays shut while any gate-holding seal stands and opens on the
// tick the last one breaks, on an empty stairs room; the Chasm, holding no
// gate, stands until its bridge lever lowers its lane. R35; FS-5FZ4J §B R13;
// Edge States: every seal on floor 2 broken.
func TestRoomTrial_FloorTwosGateOpensWithItsLastGateHolder_TheBridgeLowersItsLane(t *testing.T) {
	s, playerID, _ := trialFloorTwo(t)
	seals := trialSeals(t, s)
	gate := gateOf(t, s)

	for _, kind := range []components.SealKind{components.SealLeverOrder, components.SealWeightedPlates, components.SealHiddenKey, components.SealBraziers} {
		require.False(t, barrierOpen(gate), "shut while %s stands", kind)
		s.breakSeal(seals[kind])
	}
	assert.True(t, barrierOpen(gate), "open on the tick the last gate-holding seal breaks")
	for _, c := range doorCellsOf(gate) {
		assert.True(t, s.navGrid.Walkable(c.X, c.Y), "monster paths pass it")
	}

	lane := s.chasmLane()
	require.NotNil(t, lane, "the bridge's lane")
	assert.False(t, sealComponentOf(seals[components.SealChasm]).Broken, "the Chasm stands")
	assert.False(t, barrierOpen(lane), "its lane is pit")
	pull(t, s, playerID, piecesOfKind(s, components.SealPieceBridgeLever)[0])
	assert.True(t, sealComponentOf(seals[components.SealChasm]).Broken, "the bridge breaks it")
	assert.True(t, barrierOpen(lane), "the bridge lowers its lane")
	assert.False(t, s.sealHolds(), "every seal broken")
	assert.Empty(t, stairsOf(s, components.StairsUp), "the stairs room holds no stairs")
}

// FS-JKGJF §Change: Every variant in the trial, R30, R33, R40, R44. I-JKGJF-15.

// The trial's escape plan is fixed, with no draw: the escape door on floor 2,
// the switch on floor 1, unpulled. R40; FS-36KZS §A R1.
func TestRoomTrial_EscapePlanIsTheDoorOnFloorTwoTheSwitchOnFloorOne(t *testing.T) {
	s, _, _, _ := roomTrial(t)

	plan, ok := s.escapePlan()
	require.True(t, ok, "the trial sets its escape plan")
	assert.Equal(t, components.EscapePlanComponent{DoorFloor: 2, SwitchFloor: 1}, *plan)
}

// Each floor holds its owed mystery chamber and a reward chamber, through
// FS-36KZS's builders forced on, each behind a shut mystery wall that
// conceals what stands in it, on its back-row middle cell, hosted by a room
// that is neither the start room nor the stairs room: floor 1 the switch and
// a better chest, floor 2 the escape door, locked until the pull, and the
// merchant. Each earlier row is pinned by its own test. R33, R40.
func TestRoomTrial_EachFloorHoldsItsOwedAndRewardChambers_BehindMysteryWalls(t *testing.T) {
	floors := []struct {
		depth        int
		owed, reward ecs.ComponentType
	}{
		{1, ecs.ComponentTypeSwitch, ecs.ComponentTypeContainer},
		{2, ecs.ComponentTypeEscapeDoor, ecs.ComponentTypeMerchant},
	}
	s, playerID, _, _ := roomTrial(t)
	for _, floor := range floors {
		if floor.depth == 2 {
			climbTrial(t, s, playerID)
		}
		d := s.dungeon
		require.NotNil(t, d, "floor %d is a dungeon floor", floor.depth)
		owed, ok := owedChamberIn(d.layout)
		require.True(t, ok, "floor %d: its owed chamber", floor.depth)
		reward, ok := rewardChamberIn(d.layout)
		require.True(t, ok, "floor %d: its reward chamber", floor.depth)
		assert.Len(t, barriersOfKind(s, components.BarrierMysteryWall), 2, "floor %d: a mystery wall each", floor.depth)

		for _, c := range []struct {
			ch   levelgen.Chamber
			kind ecs.ComponentType
		}{{owed, floor.owed}, {reward, floor.reward}} {
			assert.NotContains(t, []int{d.layout.Roles.Start, d.layout.Roles.Stairs}, c.ch.Host,
				"floor %d: the %s's chamber is off neither the start nor the stairs room", floor.depth, c.kind)
			inside := standingIn(s, d, c.ch.Region)
			require.Len(t, inside, 1, "floor %d: the %s alone in its chamber", floor.depth, c.kind)
			e := inside[0]
			assert.True(t, e.HasComponent(c.kind), "floor %d: the chamber holds the %s", floor.depth, c.kind)
			at := transformOf(t, e)
			assert.True(t, onBackRowMiddle(d, c.ch, point{at.X, at.Y}), "floor %d: the %s on the back-row middle cell", floor.depth, c.kind)
			wall := mysteryWallOver(t, s, c.ch)
			assert.False(t, barrierOpen(wall), "floor %d: the %s's wall stands shut", floor.depth, c.kind)
			assert.Equal(t, wall.ID, concealedBy(e), "floor %d: the %s concealed by its wall", floor.depth, c.kind)
		}
		if floor.depth == 1 {
			chest := standingIn(s, d, reward.Region)[0]
			assert.True(t, containerOf(t, chest).Better, "the reward chest is a better chest")
		} else {
			door := standingIn(s, d, owed.Region)[0]
			assert.True(t, escapeDoorLocked(t, door), "the run's escape door is locked until the pull")
		}
	}
}

// trialEscapeDoor is the run's escape door on the trial's floor 2, in its
// owed chamber.
func trialEscapeDoor(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	owed, ok := owedChamberIn(s.dungeon.layout)
	require.True(t, ok, "floor 2's owed chamber")
	inside := standingIn(s, s.dungeon, owed.Region)
	require.Len(t, inside, 1, "the escape door alone in its chamber")
	return inside[0]
}

// Pulling floor 1's switch, behind its opened wall, then climbing: floor 2's
// escape door is unlocked, and stepping through it is an escape that settles
// nothing. Without the pull it stays locked. Either floor's door home stays
// unlocked before and after the pull, and no switch changes it. R30, R40;
// FS-36KZS §A R5-R6.
func TestRoomTrial_PullFloorOnesSwitch_FloorTwosDoorUnlocked_ThroughItSettlesNothing(t *testing.T) {
	t.Run("pulled", func(t *testing.T) {
		s, playerID, emitter, closer := roomTrial(t)
		home := assertTrialDoorInTheStartRoom(t, s)
		openMysteryWalls(s)
		require.NoError(t, interactWith(t, s, playerID, onlyEntity(t, s, ecs.ComponentTypeSwitch)))
		plan, _ := s.escapePlan()
		assert.True(t, plan.Pulled, "the plan is pulled")
		assert.False(t, escapeDoorLocked(t, home), "floor 1's door home stays unlocked after the pull")

		climbTrial(t, s, playerID)
		assertTrialDoorInTheStartRoom(t, s)
		door := trialEscapeDoor(t, s)
		assert.False(t, escapeDoorLocked(t, door), "floor 2's escape door, built after the pull, is unlocked")

		openMysteryWalls(s)
		require.NoError(t, interactWith(t, s, playerID, door))
		tick(s)
		require.Len(t, s.endSessionCh, 1, "the trial has resolved")
		<-s.endSessionCh
		s.endSession()
		assert.Empty(t, emitter.settlements, "no settlement")
		assert.Empty(t, emitter.ends, "no match.ended")
		assert.Empty(t, closer.applied, "no progress applied")
	})

	t.Run("not pulled", func(t *testing.T) {
		s, playerID, _, _ := roomTrial(t)
		climbTrial(t, s, playerID)
		assertTrialDoorInTheStartRoom(t, s)
		door := trialEscapeDoor(t, s)
		openMysteryWalls(s)
		assert.Error(t, interactWith(t, s, playerID, door), "locked: the switch below is unpulled")
	})
}

// FS-JKGJF §Change: Every variant in the trial, R33, R41, R44. I-JKGJF-16.

// Floor 2 holds one Altar of Transferring Light, through FS-544VP's builder
// forced on: in an ordinary room of its own, neither the start room, the
// stairs room, a hidden room nor a respite's, off a mystery chamber, and so
// far from every merchant that no delver stands in reach of both (the wares
// and the altar's pick would open at once). Floor 1 holds none. R33, R41.
func TestRoomTrial_FloorTwoHoldsTheAltarOfTransferringLight_OutOfAMerchantsReach(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	assert.Empty(t, entitiesWith(s, ecs.ComponentTypeTransferAltar), "floor 1 holds none")

	climbTrial(t, s, playerID)
	d := s.dungeon
	altar := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
	at := transformOf(t, altar)
	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room, so off every mystery chamber")
	assert.NotEqual(t, d.layout.Roles.Start, room, "not the start room")
	assert.NotEqual(t, d.layout.Roles.Stairs, room, "not the stairs room")
	assert.False(t, d.isHidden(room), "not a hidden room")
	assert.False(t, d.isRespite(room), "not a respite's room")
	assert.Equal(t, contentClaimed, d.contents[room], "a quarter of its own")

	merchants := entitiesWith(s, ecs.ComponentTypeMerchant)
	require.NotEmpty(t, merchants, "floor 2's reward chamber holds the merchant")
	for _, m := range merchants {
		mat := transformOf(t, m)
		assert.Greater(t, math.Hypot(at.X-mat.X, at.Y-mat.Y), 2*constants.DefaultInteractableRange,
			"no spot is in reach of both the altar and a merchant")
	}
}

// The altar's row passes over a room a merchant stands near: with a merchant
// stood in the room it took, the row is laid again and stands it in another
// room, out of every merchant's reach, which it claims. R41.
func TestRoomTrial_TransferAltarRoomBesideAMerchant_AnotherRoomHoldsIt(t *testing.T) {
	s, _, d := trialFloorTwo(t)
	first := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
	at := transformOf(t, first)
	held := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, held, 0, "the first altar is in a room")
	s.EntityManager.RemoveEntity(first.ID)
	d.contents[held] = contentQuiet
	CreateMerchantEntity(s.EntityManager, at.X, at.Y, nil)

	require.True(t, s.layRoomTrialTransferAltar(d), "another room fits it")

	altar := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
	at = transformOf(t, altar)
	room := d.roomAt(at.X, at.Y)
	require.GreaterOrEqual(t, room, 0, "in a room")
	assert.NotEqual(t, held, room, "not the merchant's room")
	assert.Equal(t, contentClaimed, d.contents[room], "a quarter of its own")
	for _, m := range entitiesWith(s, ecs.ComponentTypeMerchant) {
		mat := transformOf(t, m)
		assert.Greater(t, math.Hypot(at.X-mat.X, at.Y-mat.Y), 2*constants.DefaultInteractableRange,
			"out of every merchant's reach")
	}
}

// A room is near a merchant when he stands within two interact reaches of
// its rectangle, measured to its nearest edge or corner, the boundary
// included: a merchant outside the room still makes it near. R41.
func TestNearAMerchant_WithinTwoReachesOfTheRoomsRect(t *testing.T) {
	room := PlaceArea{X: 100, Y: 100, W: 200, H: 100}
	reach := 2 * constants.DefaultInteractableRange
	corner := reach / math.Sqrt2
	tests := []struct {
		name string
		at   point
		want bool
	}{
		{"inside the room", point{200, 150}, true},
		{"just inside two reaches of the east edge", point{300 + reach - 1, 150}, true},
		{"at two reaches of the west edge", point{100 - reach, 150}, true},
		{"just past two reaches of the east edge", point{300 + reach + 1, 150}, false},
		{"just past two reaches of the north edge", point{200, 100 - reach - 1}, false},
		{"just inside two reaches of the south-east corner", point{300 + corner - 1, 200 + corner - 1}, true},
		{"just past two reaches of the south-east corner", point{300 + corner + 1, 200 + corner + 1}, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			assert.Equal(t, tt.want, nearAMerchant(room, []point{tt.at}))
		})
	}
	assert.False(t, nearAMerchant(room, nil), "no merchant, no room near one")
}

// An offering at floor 2's altar works as shipped: the find leaves the bag,
// the body holds the sent-home record and a second offering is refused
// already_sent. Then every way out of the trial, an escape through the door
// home, a death or a removal in play (a forfeit), settles nothing: no
// settlement, so no sent-home item reaches the stash, no match.ended and no
// progress. R16, R41.
func TestRoomTrial_OfferingAtFloorTwosAltar_SentHome_NothingSettles(t *testing.T) {
	ends := map[string]func(t *testing.T, s *Session, playerID uuid.UUID){
		"escape": func(_ *testing.T, s *Session, playerID uuid.UUID) { s.handlePlayerEscape(playerID) },
		"death":  func(t *testing.T, s *Session, playerID uuid.UUID) { kill(t, delverEntity(t, s, playerID)) },
		"forfeit": func(_ *testing.T, s *Session, playerID uuid.UUID) {
			s.RemovePlayer(playerID.String())
		},
	}
	for name, end := range ends {
		t.Run(name, func(t *testing.T) {
			s, playerID, emitter, closer := roomTrial(t)
			climbTrial(t, s, playerID)
			sender := s.sender.(*recordingSender)
			altar := onlyEntity(t, s, ecs.ComponentTypeTransferAltar)
			tick(s)
			body := delverEntity(t, s, playerID)
			standBeside(t, s, body, altar, constants.DefaultInteractableRange/2)
			sent := carried(t, s, body.ID, runFind("Barrow Blade"))
			kept := carried(t, s, body.ID, runFind("Barrow Dagger"))

			require.NoError(t, offer(s, playerID, altar, sent))
			ticks(s, int(OfferingDuration*30)+2)
			assert.NotContains(t, inventory(t, s, body.ID).ItemIDs, sent, "the find left the bag")
			record := sentHomeOf(body)
			require.NotNil(t, record, "the use is spent")
			require.Len(t, record.Items, 1)
			assert.Equal(t, "Barrow Blade", record.Items[0].Name)

			require.NoError(t, offer(s, playerID, altar, kept))
			assert.Equal(t, RefusalAlreadySent, lastReply(t, sender, playerID)["reason"], "a second is refused")
			assert.Contains(t, inventory(t, s, body.ID).ItemIDs, kept, "the second find stays")

			end(t, s, playerID)
			if name != "forfeit" {
				tick(s)
				require.Len(t, s.endSessionCh, 1, "the trial has resolved")
				<-s.endSessionCh
				s.endSession()
			}
			assert.Empty(t, emitter.settlements, "no settlement, so no stash write")
			assert.Empty(t, emitter.ends, "no match.ended")
			assert.Empty(t, closer.applied, "no progress applied")
		})
	}
}

// FS-JKGJF §Change: Every variant in the trial, R30, R42; FS-2A6D8 R25.
// I-JKGJF-17.

// descendTrial stands the delver at floor 2's stairs down and takes them: the
// gathered party goes down to floor 1, kept. R42.
func descendTrial(t *testing.T, s *Session, playerID uuid.UUID) {
	t.Helper()
	down := stairsOf(s, components.StairsDown)
	require.Len(t, down, 1, "floor 2's stairs down")
	require.NoError(t, interactWith(t, s, playerID, down[0]))
	s.applyRequestedFloorChange()
	require.Equal(t, 1, currentFloor(t, s).Depth, "the party went down")
}

// floorEntityIDs is the floor's own entities, the delvers, what they carry
// and the run-level entity left out.
func floorEntityIDs(s *Session) []uuid.UUID {
	entities := s.EntityManager.GetAllEntities()
	persistent := persistentEntityIDs(entities)
	var ids []uuid.UUID
	for _, e := range entities {
		if !persistent[e.ID] {
			ids = append(ids, e.ID)
		}
	}
	return ids
}

// trialRewardChest is floor 1's reward chamber chest, its wall opened.
func trialRewardChest(t *testing.T, s *Session) *ecs.Entity {
	t.Helper()
	reward, ok := rewardChamberIn(s.dungeon.layout)
	require.True(t, ok, "floor 1's reward chamber")
	openMysteryWalls(s)
	inside := standingIn(s, s.dungeon, reward.Region)
	require.Len(t, inside, 1, "the chest alone in its chamber")
	return inside[0]
}

// The trial's floors are kept as any run's: a chest opened on floor 1 is
// still open after a climb and the stairs down, the same floor with nothing
// new standing, never rebuilt or rerolled; climbing again finds floor 2 as
// left. A new trial is fresh on both floors. R15, R42. The trial hires no
// ally here: allies staying behind and being there on return (Edge States)
// is FS-2A6D8's, covered by its floor store tests.
func TestRoomTrial_StairsDownRestoreFloorOneAsLeft_ClimbingAgainFloorTwo(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	firstDungeon := s.dungeon
	chest := trialRewardChest(t, s)
	standAtFixture(t, delverEntity(t, s, playerID), chest)
	require.NoError(t, openThrough(t, s, playerID, chest.ID))
	require.True(t, openable(t, chest).HasBeenOpened, "the chest is opened")
	floorOne := floorEntityIDs(s)

	climbTrial(t, s, playerID)
	secondDungeon := s.dungeon
	floorTwo := floorEntityIDs(s)

	descendTrial(t, s, playerID)
	assert.Same(t, firstDungeon, s.dungeon, "floor 1 restored, not rebuilt")
	assert.ElementsMatch(t, floorOne, floorEntityIDs(s), "floor 1 as left: nothing new stands")
	back, ok := s.EntityManager.GetEntity(chest.ID)
	require.True(t, ok, "the same chest")
	assert.True(t, openable(t, back).HasBeenOpened, "still opened")

	climbTrial(t, s, playerID)
	assert.Same(t, secondDungeon, s.dungeon, "floor 2 restored, not rebuilt")
	assert.ElementsMatch(t, floorTwo, floorEntityIDs(s), "floor 2 as left")

	t.Run("a new trial is fresh on both floors", func(t *testing.T) {
		fresh, freshID, _, _ := roomTrial(t)
		assert.Empty(t, fresh.keptFloors, "nothing kept")
		assert.False(t, openable(t, trialRewardChest(t, fresh)).HasBeenOpened, "floor 1's chest shut")
		climbTrial(t, fresh, freshID)
		assert.NotSame(t, secondDungeon, fresh.dungeon, "floor 2 built afresh")
		assert.NotContains(t, floorEntityIDs(fresh), floorTwo[0], "none of the last trial's floor 2")
	})
}

// Before the pull, down to floor 1 and back up: each floor's restore sets the
// run's escape door's lock from the plan, but neither floor's door home,
// which no plan or switch locks; floor 2's run escape door is still locked.
// R30, R40, R42; FS-36KZS §A R6.
func TestRoomTrial_DownAndBackBeforeThePull_DoorsHomeUnlocked_TheRunsDoorLocked(t *testing.T) {
	s, playerID, _, _ := roomTrial(t)
	climbTrial(t, s, playerID)

	descendTrial(t, s, playerID)
	assertTrialDoorInTheStartRoom(t, s)

	climbTrial(t, s, playerID)
	assertTrialDoorInTheStartRoom(t, s)
	assert.True(t, escapeDoorLocked(t, trialEscapeDoor(t, s)), "the run's escape door is locked until the pull")
}
