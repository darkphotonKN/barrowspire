package game

import (
	"log/slog"
	"math/rand/v2"

	"github.com/darkphotonKN/barrowspire-server/common/progression"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/messaging"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

/*
	The room trial (FS-JKGJF): a dev-only Spire run of one, behind the dev test
	room's guard, on one fixed floor. Its layout is the real generator's for
	one seed and one parameter set; on it stand only its shell walls, an
	unlocked escape door in the start room, and one quarter of each kind the
	kinds table names. No monsters, no seals, no room contents. It never
	settles: the record keeps everything it had (§C R16). A session that is
	not a trial behaves exactly as before (§D R21).
*/

// roomTrialParams is the trial's one parameter set: floor 1's, with a fixed
// room count and a grid sized to it, no hidden room and no escape door role
// (the trial lays its own door in the start room, R12). It asks for the
// secret shortcut the kinds table lays, so the generator picks its two rooms
// and carves its passage as on a Spire floor (R13). Changing it or
// roomTrialSeed is `Tunes FS-JKGJF` (R10).
var roomTrialParams = func() levelgen.DungeonParams {
	p := levelgen.DungeonFloor1Params
	p.Rooms = levelgen.IntRange{Min: 16, Max: 16}
	p.Cols, p.Rows = 56, 38
	p.HiddenRooms = 0
	p.EscapeDoor = false
	p.SecretShortcut = true
	return p
}()

// roomTrialSeed is the seed the trial's layout is generated from, so every
// trial is the same floor (R10): one whose layout carves a secret shortcut
// between two rooms that are neither the start room nor another role's, and
// holds a spare dead end for the vault and another, plain, for the dais, so
// every row of the kinds table fits.
const roomTrialSeed uint64 = 20261096

// roomTrialHeight is the trial's height: one floor, floor 1, which is its top,
// so it has no stairs (R9).
const roomTrialHeight = 1

// roomTrialLevel is the level the trial seats its delver at, the cap (§C R17),
// so the level its floor's pool is drawn at.
const roomTrialLevel = int(progression.MaxLevel)

// trialKind is one row of the kinds table: a kind laid in its own quarter of
// the trial's floor by its own builder, forced on. lay reports false when the
// kind found no room that fits it; the trial then plays on without it.
type trialKind struct {
	name string
	lay  func(s *Session, d *dungeonFloor) bool
}

// roomTrialKinds is the kinds table, laid in order after the escape door
// (R13). Each kind's slice adds its row: the three challenge rooms of
// FS-9TR4A and the three hidden finds of FS-0CQS4.
var roomTrialKinds = []trialKind{
	{name: "secret_shortcut", lay: (*Session).layRoomTrialShortcut},
	{name: "locked_reliquary", lay: (*Session).layRoomTrialReliquary},
	{name: "portcullis_vault", lay: (*Session).layRoomTrialVault},
	{name: "pit_ringed_dais", lay: (*Session).layRoomTrialDais},
	{name: "hidden_cache", lay: (*Session).layRoomTrialHiddenCache},
	// laid last, when every target stands (FS-0CQS4 R22): a later row goes
	// above it
	{name: "wall_clue", lay: (*Session).layRoomTrialWallClue},
}

// withRoomTrial marks the session a room trial.
func withRoomTrial() sessionOption {
	return func(s *Session) { s.roomTrial = true }
}

// NewRoomTrial is NewSession for the room trial: a run world marked a trial.
// Its signature is NewSession's, so the server builds either the same way
// (R8).
func NewRoomTrial(sessionCloser SessionCloser, sender *messaging.MessageSender, serializer StateSerializer, em *ecs.EntityManager, eventEmitter EventEmitter, itemsClient grpcitems.ItemsClient, bounds WorldBounds) *Session {
	s := newSession(sessionCloser, sender, serializer, em, eventEmitter, itemsClient, bounds, withRoomTrial())

	go s.Start()

	return s
}

/**
* buildRoomTrialFloor is the trial's floor build, in place of the Spire's
* generate-and-lay (R11): the fixed layout, its shell walls, the escape door,
* the kinds, then the party set down and the floor map published. No monster
* population. A generation that fails leaves a floor of buildings, with no
* kinds and no monsters (FS-JKGJF Edge States).
**/
func (s *Session) buildRoomTrialFloor(depth int, expected []types.CharacterInPlay) {
	layout, err := s.generateDungeon(roomTrialParams, roomTrialSeed)
	if err != nil {
		slog.Error("Room trial floor not generated: a floor of buildings in its place",
			"sessionID", s.ID, "seed", roomTrialSeed, "error", err)
		s.setFloorLayout(depth, nil)
		s.layBuildings(depth)
	} else {
		d := newDungeonFloor(layout)
		s.setFloorLayout(depth, d)
		s.layRoomTrial(d)
	}

	s.gatherParty(len(expected))
	s.publishFloorMap(depth)
}

// layRoomTrial lays the trial's floor out: its shell walls, its escape door,
// then each kind of the table in order. A kind that finds no fitting room is
// skipped with a warning, and the trial plays on (FS-JKGJF Edge States).
func (s *Session) layRoomTrial(d *dungeonFloor) {
	for _, wall := range d.layout.Walls {
		CreateWallEntity(s.EntityManager, WallConfig{X: wall.X, Y: wall.Y, Width: wall.W, Height: wall.H}, uuid.Nil)
	}
	s.layRoomTrialDoor(d)
	d.planRoomTrialContents()

	for _, kind := range roomTrialKinds {
		if !kind.lay(s, d) {
			slog.Warn("Room trial kind not laid: no room of the fixed layout fits it",
				"sessionID", s.ID, "kind", kind.name, "seed", roomTrialSeed)
		}
	}
}

// planRoomTrialContents gives the trial's rooms their contents: nothing rolled.
// A role room keeps its role and every other room is quiet until a kind
// claims it, so the floor map and the kinds read planned contents.
func (d *dungeonFloor) planRoomTrialContents() {
	d.contents = make([]roomContent, len(d.layout.Rooms))
	for room := range d.layout.Rooms {
		d.contents[room] = contentQuiet
		if d.isRoleRoom(room) {
			d.contents[room] = contentRole
		}
	}
}

// layRoomTrialShortcut stands the layout's secret shortcut through FS-0CQS4's
// builder, shut, and claims its two rooms. False when the layout carved none,
// or either room is the start room or another's (R13).
func (s *Session) layRoomTrialShortcut(d *dungeonFloor) bool {
	if d.layout.Shortcut == nil {
		return false
	}
	rooms := d.shortcutRooms()
	for _, room := range rooms {
		if room == d.layout.Roles.Start || d.contents[room] != contentQuiet {
			return false
		}
	}
	s.laySecretShortcut(cellsOfShortcut(*d.layout.Shortcut), d.layout.CellSize)
	for _, room := range rooms {
		d.contents[room] = contentClaimed
	}
	return true
}

/**
* layRoomTrialReliquary lays a locked reliquary through FS-9TR4A's builder: its
* own fit picks its two rooms on the challenge draw's stream, as a Spire floor
* 1 does, and its lay stands it and marks them the challenge's. Its forcing
* ambush is drawn from the floor's pool, which the Spire's population sets and
* the trial does not run, so the trial sets it as that population would, at
* the seated level (Edge States). False when no two rooms fit, or a room has
* no spot for it (R13, R22).
**/
func (s *Session) layRoomTrialReliquary(d *dungeonFloor) bool {
	rng := rand.New(rand.NewPCG(d.layout.Seed^challengeStream, uint64(firstFloor)))
	room, keyRoom, ok := d.reliquaryFits(rng)
	if !ok {
		return false
	}
	if err := s.layReliquary(d, room, keyRoom); err != nil {
		slog.Debug("Room trial reliquary not laid", "sessionID", s.ID, "error", err)
		return false
	}
	s.setFloorPool(s.floorPoolFor(roomTrialLevel, firstFloor))
	return true
}

/**
* layRoomTrialVault lays a portcullis vault through FS-9TR4A's builder: its own
* fit picks the spare dead end and the winch room, as a Spire floor's does,
* among ordinary rooms, so none an earlier kind took (a room no longer quiet
* is refused here too), and its lay stands it and marks the vault the
* challenge's, a second plan on the floor's record beside the reliquary's
* (FS-9TR4A R11). The winch room, an ordinary room on a Spire floor, is
* claimed here so no later kind takes it: each kind keeps rooms of its own.
* It draws nothing and wakes no ambush, so it needs no floor pool. False when
* no spare dead end fits, or a spot is missing (R13, R22).
**/
func (s *Session) layRoomTrialVault(d *dungeonFloor) bool {
	vault, winchRoom, ok := s.vaultFits(d)
	if !ok || d.contents[vault.Room] != contentQuiet || d.contents[winchRoom] != contentQuiet {
		return false
	}
	if err := s.layVault(d, vault, winchRoom); err != nil {
		slog.Debug("Room trial vault not laid", "sessionID", s.ID, "error", err)
		return false
	}
	d.contents[winchRoom] = contentClaimed
	return true
}

/**
* layRoomTrialDais lays a pit-ringed dais through FS-9TR4A's builder: its own
* fit picks a plain spare dead end with its island in Far Hand's reach, as a
* Spire floor's does, among ordinary rooms, so none an earlier kind took (a
* room no longer quiet is refused here too), and its lay stands it and marks
* its room the challenge's, a third plan on the floor's record (FS-9TR4A R11).
* It has no helper room, draws nothing from the floor and wakes no ambush, so
* it needs no floor pool. False when no spare dead end fits, or its island is
* held (R13, R22).
**/
func (s *Session) layRoomTrialDais(d *dungeonFloor) bool {
	dais, ok := d.daisFits()
	if !ok || d.contents[dais.Room] != contentQuiet {
		return false
	}
	if err := s.layDais(d, dais); err != nil {
		slog.Debug("Room trial dais not laid", "sessionID", s.ID, "error", err)
		return false
	}
	return true
}

/**
* layRoomTrialHiddenCache lays one hidden cache through FS-0CQS4's builder:
* its own fit rules (hiddenCacheRooms, hiddenCacheSpot) pick the room and the
* spot on the hidden caches' stream, as a Spire floor 1 does, kept to the
* rooms no earlier kind took, and the cache claims its room so no later kind
* takes it. One, with no count drawn; it touches no challenge. False when no
* free room holds a spot for it (R13, R22).
**/
func (s *Session) layRoomTrialHiddenCache(d *dungeonFloor) bool {
	rng := rand.New(rand.NewPCG(d.layout.Seed, uint64(firstFloor)|hiddenCacheStream<<32))
	rooms := d.hiddenCacheRooms()
	shuffle(rng, rooms)
	traps := trapCells(s.EntityManager.GetAllEntities())
	for _, room := range rooms {
		if d.contents[room] != contentQuiet {
			continue
		}
		if at, ok := s.hiddenCacheSpot(rng, d, room, traps); ok {
			s.layHiddenCache(at)
			d.contents[room] = contentClaimed
			return true
		}
	}
	return false
}

/**
* layRoomTrialWallClue lays one wall clue through FS-0CQS4's builder: its own
* rules pick the target (the reliquary's key ahead of the hidden cache), the
* room nearest it and the spot, on the wall clues' stream, as a Spire floor 1
* does, kept to the rooms no earlier kind took, and the clue claims its room
* so no later kind takes it. One, with no count drawn. False when no target
* has a free room with a spot for it (R13, R22).
**/
func (s *Session) layRoomTrialWallClue(d *dungeonFloor) bool {
	rooms := s.layWallCluesUpTo(firstFloor, d, 1, func(room int) bool { return d.contents[room] == contentQuiet })
	for _, room := range rooms {
		d.contents[room] = contentClaimed
	}
	return len(rooms) == 1
}

// layRoomTrialDoor stands the escape door in the start room, unlocked, with no
// switch: the way home from the start (R12).
func (s *Session) layRoomTrialDoor(d *dungeonFloor) {
	at, ok := s.placeFixture(d, d.layout.Roles.Start, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	if !ok {
		slog.Error("Room trial has no escape door: its start room has no spot off its doorways",
			"sessionID", s.ID, "seed", roomTrialSeed)
		return
	}
	door := CreateEscapeDoorEntity(s.EntityManager, EscapeConfig{X: at.x, Y: at.y})
	if lc, ok := door.GetComponent(ecs.ComponentTypeLockable); ok {
		lc.(*components.LockableComponents).IsLocked = false
	}

	// the escape handler reads these from the message goroutine
	s.mu.Lock()
	s.exitDoorEntityID = door.ID
	s.switchEntityIDs = nil
	s.mu.Unlock()
}

// roomTrialHubGate is deliberately not in hubGates, as the other dev gates are
// not: 240 px east of the endgame run's, on its row. Its arrival is north of
// it, between the Forest trail and the gate, so the endgame run's walk stays
// clear and a returning player lands and walks off the south-west yard's hay
// cart and fence, west of the market stall. South of the dev test room's the
// chapel's roof is drawn over the ground; here it stands off the chapel's
// screen columns (FS-JKGJF §A R2; the client's hubCover.test.ts and
// hubKeepOut.test.ts hold it).
var roomTrialHubGate = hubGate{
	Destination: components.GateDestinationDevRoomTrial,
	X:           400,
	Y:           720,
	Arrival:     &components.GateArrival{X: 400, Y: 620},
}

// AddRoomTrialGate stands the trial's gate in the hub. Called once at boot,
// only when the dev test room is on, before anyone can connect (R1, R2).
func (s *Session) AddRoomTrialGate() {
	s.indexGate(CreateGateEntity(s.EntityManager, roomTrialHubGate))
}
