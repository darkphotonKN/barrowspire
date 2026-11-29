package game

import (
	"math"
	"slices"
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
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

// The trial is one floor, floor 1 of a height-1 run, on the real generator's
// layout: a run world with a nav grid holding only its shell walls, the
// delver and their gear, the escape door, in the start room, unlocked,
// with no switch, and the kinds. No stairs, no monsters, no seals, traps, fountain,
// merchant, encounter, containers, tome or altar plan. R8, R9, R11, R12.
func TestRoomTrial_OneFloorOfWallsAndAnUnlockedDoorInTheStartRoom(t *testing.T) {
	s, _, _, _ := roomTrial(t)

	assert.Equal(t, types.WorldTypeRun, s.WorldType())
	require.NotNil(t, s.dungeon, "a dungeon floor, not the fallback")
	assert.NotNil(t, s.navGrid)
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	require.True(t, ok)
	assert.Equal(t, 1, floor.Depth)
	assert.Equal(t, 1, floor.Count, "height 1")
	_, tomeRun := s.tomePlan()
	assert.False(t, tomeRun, "no tome plan")

	none := []ecs.ComponentType{
		ecs.ComponentTypeStairs, ecs.ComponentTypeEnemy, ecs.ComponentTypeSeal, ecs.ComponentTypeSealPiece,
		ecs.ComponentTypeTrap, ecs.ComponentTypeFountain, ecs.ComponentTypeMerchant, ecs.ComponentTypeEncounterNPC,
		ecs.ComponentTypeContainer, ecs.ComponentTypeTome, ecs.ComponentTypeAltar, ecs.ComponentTypeHallowedAltar,
		ecs.ComponentTypeSwitch, ecs.ComponentTypeBarrier, ecs.ComponentTypeDoor, ecs.ComponentTypeCage,
	}
	var doors []*ecs.Entity
	for _, entity := range s.EntityManager.GetAllEntities() {
		if isSecretShortcut(entity) || isTrialChallenge(s, entity) || isDaisPiece(s, entity) || slices.Contains(hiddenCaches(s), entity) {
			continue // a kind's, pinned by its own test
		}
		for _, kind := range none {
			assert.False(t, entity.HasComponent(kind), "the trial lays no %s", kind)
		}
		if entity.HasComponent(ecs.ComponentTypeEscapeDoor) {
			doors = append(doors, entity)
		}
	}

	require.Len(t, doors, 1, "one escape door")
	door := doors[0]
	lc, _ := door.GetComponent(ecs.ComponentTypeLockable)
	assert.False(t, lc.(*components.LockableComponents).IsLocked, "unlocked from the start")
	tc, _ := door.GetComponent(ecs.ComponentTypeTransform)
	at := tc.(*components.TransformComponent)
	assert.Equal(t, s.dungeon.roomRegion(s.dungeon.layout.Roles.Start), s.dungeon.regionAt(at.X, at.Y), "in the start room")
	assert.Equal(t, door.ID, s.exitDoorEntityID)
	assert.Empty(t, s.switchEntityIDs, "no switch")
}

// isTrialChallenge is whether e is a chest or a portcullis of one of the
// trial's challenge rooms.
func isTrialChallenge(s *Session, e *ecs.Entity) bool {
	return slices.ContainsFunc(s.dungeon.challenges, func(c *challengePlan) bool {
		return c.state != nil && (e.ID == c.state.Chest || e.ID == c.state.Portcullis)
	})
}

// Two trials built from the real generator stand on the same floor: the same
// rooms, walls and start room. R10, R15.
func TestRoomTrial_EveryTrialIsTheSameFloor(t *testing.T) {
	first, _, _, _ := roomTrial(t)
	second, _, _, _ := roomTrial(t)

	require.NotNil(t, first.dungeon)
	require.NotNil(t, second.dungeon)
	assert.Equal(t, first.dungeon.layout.Rooms, second.dungeon.layout.Rooms)
	assert.Equal(t, first.dungeon.layout.Walls, second.dungeon.layout.Walls)
	assert.Equal(t, first.dungeon.layout.Roles, second.dungeon.layout.Roles)
}

// A generator that fails leaves a floor of buildings with no monsters, so the
// developer can still walk out. FS-JKGJF Edge States.
func TestRoomTrial_GeneratorFails_AFloorOfBuildingsWithNoMonsters(t *testing.T) {
	gen := &scriptedGenerator{}
	s, _, _, _ := roomTrial(t, func(s *Session) { s.generateDungeon = gen.generate })

	assert.Equal(t, 1, gen.calls, "the fixed seed is tried once")
	assert.Nil(t, s.dungeon, "a floor of buildings")
	for _, entity := range s.EntityManager.GetAllEntities() {
		assert.False(t, entity.HasComponent(ecs.ComponentTypeEnemy), "no monsters")
		assert.False(t, entity.HasComponent(ecs.ComponentTypeStairs), "no stairs")
	}
	assert.NotEqual(t, uuid.Nil, s.exitDoorEntityID, "a way out")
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
