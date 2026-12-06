package game

import (
	"log/slog"
	"math"
	"math/rand/v2"
	"slices"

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
	The room trial (FS-JKGJF): a dev-only Spire run, behind the dev test room's
	guard, on two fixed floors. Each floor's layout is the real generator's for
	its own seed and parameter set; on it stand only its shell walls, its owed
	and reward mystery chambers and what they hold, an unlocked escape door in
	the start room, floor 1's stairs, and one quarter of each kind its row of
	the floors table names. No monsters, no room contents. It never settles:
	the record keeps everything it had (§C R16). A session that is not a
	trial behaves exactly as before (§D R21).
*/

// roomTrialHeight is the trial's height: floor 1, with stairs, and floor 2,
// its top, with none (§Change: Every variant in the trial, R27).
const roomTrialHeight = 2

// The trial's escape plan, fixed, with no draw: the run's escape door on
// floor 2, its switch below on floor 1 (§Change: Every variant in the trial,
// R40; FS-36KZS §A R1).
const (
	roomTrialDoorFloor   = 2
	roomTrialSwitchFloor = firstFloor
)

// roomTrialFloor is one floor's row of the floors table: the seed its layout
// is generated from, so every trial builds the same floor, its parameter set,
// what each of its hidden rooms holds, in the order the layout gives them,
// what its reward chamber holds, with no roll, and the kinds laid on it in
// order after its escape door (R28, R29, R40).
type roomTrialFloor struct {
	seed   uint64
	params levelgen.DungeonParams
	hidden []hiddenUse
	reward rewardUse
	kinds  []trialKind
}

// roomTrialFloors is the floors table, floor 1 first. Each floor's parameter
// set is floor 1's, with a fixed room count and a grid sized to it and a
// hidden room for each use its row names. Both ask for an owed mystery
// chamber, the switch's on floor 1 and the escape door's on floor 2 by the
// trial's escape plan, and a reward chamber, the better chest's on floor 1
// and the merchant's on floor 2 (R40); the trial's own door home stands in
// the start room apart from them (R30). Floor 1's asks for the secret shortcut its
// kinds lay, so the generator picks its two rooms and carves its passage as on
// a Spire floor (R13); floor 2's for two hidden rooms, the chest's behind the
// corridor secret door and the stair key's (R35, R36). Both hold more rooms
// than their rows need, on a grid grown to match, so the later rows of §G
// fit. Each seed is one whose layout fits every row of its floor. Changing a
// seed or a set is `Tunes FS-JKGJF` (R28).
var roomTrialFloors = [roomTrialHeight]roomTrialFloor{
	{
		// a shortcut between two rooms that are neither the start room nor
		// another role's, a spare dead end for the vault and another, plain,
		// for the dais once the merchant's room is held ahead of them, with
		// the stairs laid in the stairs room (retuned for I-JKGJF-11)
		seed:   20261295,
		params: roomTrialParams(24, 68, 46, true, 0),
		reward: rewardChest,
		kinds:  roomTrialFloorOneKinds,
	},
	{
		// a stairs room the Chasm fits across (ChasmCapable), beside the two
		// hidden rooms and a room of its own for each seal's pieces
		// (retuned for I-JKGJF-14)
		seed:   20261221,
		params: roomTrialParams(24, 68, 46, false, len(roomTrialFloorTwoHidden)),
		hidden: roomTrialFloorTwoHidden,
		reward: rewardMerchant,
		kinds:  roomTrialFloorTwoKinds,
	},
}

// roomTrialFloorTwoHidden is what floor 2's hidden rooms hold: the hidden
// room's better chest, behind the corridor secret door, and the Hidden Key
// seal's key room, its key laid with the seals (R35, R36).
var roomTrialFloorTwoHidden = []hiddenUse{hiddenChest, hiddenStairKey}

// roomTrialParams is a trial floor's parameter set: rooms rooms on a cols x
// rows grid, asking for a secret shortcut or not, for hidden rooms of them
// barred behind secret doors, and for the owed chamber and a reward chamber
// FS-36KZS's generator carves (R40): each trial floor owes the escape door or
// its switch.
func roomTrialParams(rooms, cols, rows int, shortcut bool, hidden int) levelgen.DungeonParams {
	p := levelgen.DungeonFloor1Params
	p.Rooms = levelgen.IntRange{Min: rooms, Max: rooms}
	p.Cols, p.Rows = cols, rows
	p.HiddenRooms = hidden
	p.SecretShortcut = shortcut
	p.OwedChamber, p.RewardChamber = true, true
	return p
}

// roomTrialFloorAt is the floors table's row for depth.
func roomTrialFloorAt(depth int) roomTrialFloor {
	return roomTrialFloors[depth-firstFloor]
}

// roomTrialLevel is the level the trial seats its delver at, the cap (§C R17),
// so the level its floor's pool is drawn at.
const roomTrialLevel = int(progression.MaxLevel)

// trialKind is one kind of a floor's row: a kind laid in its own quarter of
// the trial's floor by its own builder, forced on. lay reports false when the
// kind found no room that fits it; the trial then plays on without it.
type trialKind struct {
	name string
	lay  func(s *Session, d *dungeonFloor) bool
}

// roomTrialFloorOneKinds is floor 1's kinds, laid in order after the escape
// door and the stairs (R13, R29): the three challenge rooms of FS-9TR4A, the
// three hidden finds of FS-0CQS4, the wandering merchant of FS-9JV5K, the
// three encounters of FS-4EC7Z (R37) and a trap quarter of FS-5FZ4J (R34).
// Each kind's slice adds its row.
var roomTrialFloorOneKinds = []trialKind{
	{name: "secret_shortcut", lay: (*Session).layRoomTrialShortcut},
	// a respite before the challenges, as a Spire floor's build plans its
	// merchant ahead of its challenge (FS-9JV5K §A R1, FS-9TR4A §A R3)
	{name: "wandering_merchant", lay: (*Session).layRoomTrialMerchant},
	{name: "locked_reliquary", lay: (*Session).layRoomTrialReliquary},
	{name: "portcullis_vault", lay: (*Session).layRoomTrialVault},
	{name: "pit_ringed_dais", lay: (*Session).layRoomTrialDais},
	// the encounters after the challenges, before the traps (FS-5FZ4J §H
	// R45): their own plan draws their rooms, where the challenges' rows pick
	// theirs in room order, so a draw ahead of them could move the vault onto
	// the dais's dead end; the rooms each takes stay its own either way
	{name: "lost_pilgrims", lay: roomTrialEncounter(components.EncounterLostPilgrims)},
	{name: "captives", lay: roomTrialEncounter(components.EncounterCaptives)},
	{name: "cutthroats", lay: roomTrialEncounter(components.EncounterCutthroats)},
	// the traps last of the ground, before the hidden caches (FS-5FZ4J §H
	// R45)
	{name: "trap_quarter", lay: (*Session).layRoomTrialTraps},
	{name: "hidden_cache", lay: (*Session).layRoomTrialHiddenCache},
	// laid last, when every target stands (FS-0CQS4 R22): a later row goes
	// above it
	{name: "wall_clue", lay: (*Session).layRoomTrialWallClue},
}

// roomTrialFloorTwoKinds is floor 2's kinds, laid in order after the escape
// door, as a Spire floor lays them (R29): the five seals of FS-5FZ4J §B-§E,
// the gate and their pieces ahead of the hidden rooms (R35), then the hidden
// rooms of §F, the corridor secret door's among them, then the healing
// fountain and the hallowed altar of §G (R36), then FS-544VP's Altar of
// Transferring Light (R41). Each kind's slice adds its row.
var roomTrialFloorTwoKinds = []trialKind{
	// the plates first of the seals: they need a whole room no piece stands
	// in yet; the Chasm last, as a Spire floor chains it only second
	{name: "weighted_plates", lay: roomTrialSeal(components.SealWeightedPlates)},
	{name: "lever_order", lay: roomTrialSeal(components.SealLeverOrder)},
	{name: "braziers", lay: roomTrialSeal(components.SealBraziers)},
	{name: "hidden_key", lay: roomTrialSeal(components.SealHiddenKey)},
	{name: "chasm", lay: roomTrialSeal(components.SealChasm)},
	{name: "hidden_rooms", lay: (*Session).layRoomTrialHiddenRooms},
	{name: "healing_fountain", lay: (*Session).layRoomTrialFountain},
	// in the open, after the respites, as a Spire floor lays it after its
	// containers (FS-5FZ4J §H R45)
	{name: "hallowed_altar", lay: (*Session).layRoomTrialHallowedAltar},
	// after the hallowed altar, as a Spire floor lays it (FS-544VP §A R6)
	{name: "transfer_altar", lay: (*Session).layRoomTrialTransferAltar},
}

// withRoomTrial marks the session a room trial, its floor build reading the
// Altar of Transferring Light's chance as 1: floor 2, the only floor above the
// first, holds it, forced on (R41).
func withRoomTrial() sessionOption {
	return func(s *Session) {
		s.roomTrial = true
		s.tuning.transferAltarFloorChance = 1
	}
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
* buildRoomTrialFloor is the trial's build of the floor at depth, the first
* and the one climbed to, in place of the Spire's generate-and-lay (R11, R29):
* the floor's monster pool, its fixed layout, its shell walls, its mystery
* chambers, the escape door, its stairs below the top, its row's kinds, then
* the party set down and the floor map published. No monster population: the pool, set at the seated
* level and the depth as the Spire's population would, is only for what a
* kind raises itself (R31). A generation that fails leaves a floor of
* buildings, with no kinds and no monsters (FS-JKGJF Edge States).
**/
func (s *Session) buildRoomTrialFloor(depth int, expected []types.CharacterInPlay) {
	floor := roomTrialFloorAt(depth)
	s.setFloorPool(s.floorPoolFor(roomTrialLevel, depth))

	layout, err := s.generateDungeon(floor.params, floor.seed)
	if err != nil {
		slog.Error("Room trial floor not generated: a floor of buildings in its place",
			"sessionID", s.ID, "floor", depth, "seed", floor.seed, "error", err)
		s.setFloorLayout(depth, nil)
		// the floor of buildings lays what the trial's escape plan owes it in
		// the open (FS-36KZS §A R8); its own way home stands in the open after,
		// unlocked (R30)
		s.layBuildings(depth)
		s.standRoomTrialDoor(s.openGroundSpot())
	} else {
		d := newDungeonFloor(layout)
		d.hidden = floor.hidden
		d.reward = floor.reward
		s.setFloorLayout(depth, d)
		s.layRoomTrial(depth, d, floor)
	}

	formation, gathered := s.gatherParty(len(expected))
	// a floor of buildings stands its stairs down beside the formation; a
	// dungeon floor's stood with its layout (FS-2A6D8 §D R20)
	if err != nil && s.hasStairsDown(depth) {
		s.placeStairsDownBeside(formation, gathered)
	}
	s.publishFloorMap(depth)
}

// layRoomTrial lays a trial floor out: its shell walls, its mystery
// chambers, its escape door, its stairs below the top, then each kind of its
// row in order. A kind that finds no fitting room is skipped with a warning,
// and the trial plays on (FS-JKGJF Edge States).
func (s *Session) layRoomTrial(depth int, d *dungeonFloor, floor roomTrialFloor) {
	for _, wall := range d.layout.Walls {
		CreateWallEntity(s.EntityManager, WallConfig{X: wall.X, Y: wall.Y, Width: wall.W, Height: wall.H}, uuid.Nil)
	}
	// the chambers, then the door home, marked so the plan's lock, set as the
	// owed escape door is laid and on every restore, never reaches it (R30)
	s.layRoomTrialChambers(depth, d)
	s.layRoomTrialDoor(d, floor.seed)
	if s.hasStairs(depth) {
		s.layRoomTrialStairs(d, floor.seed)
	}
	// floor 2's stairs down at its arrival point, through FS-2A6D8's builder,
	// before any kind or the party's formation (R42; FS-2A6D8 §D R20, R25)
	if s.hasStairsDown(depth) {
		at := s.placeStairsDown(d, depth)
		CreateStairsEntity(s.EntityManager, StairsConfig{X: at.x, Y: at.y, Direction: components.StairsDown})
	}
	d.planRoomTrialContents()

	for _, kind := range floor.kinds {
		if !kind.lay(s, d) {
			slog.Warn("Room trial kind not laid: no room of the fixed layout fits it",
				"sessionID", s.ID, "floor", depth, "kind", kind.name, "seed", floor.seed)
		}
	}
}

/**
* layRoomTrialChambers lays the floor's mystery chambers through FS-36KZS's
* builders, forced on, with no roll (R40): what the trial's escape plan owes
* the floor, the switch or the escape door, its lock the plan's, on its owed
* chamber's back-row middle cell (layOwed); what its reward chamber holds,
* the better chest or the merchant with his stock (layRewardChamber); then
* the mystery walls over both, concealing what they hold (layMysteryWalls).
* Each is held through the occupied-area check, so no later row stands
* there, and the chambers' fronts are kept clear as doorways are
* (newDungeonFloor). A chamber the layout lacks, or one with no spot, lays
* nothing and the trial plays on.
**/
func (s *Session) layRoomTrialChambers(depth int, d *dungeonFloor) {
	if ch, ok := owedChamberIn(d.layout); ok {
		rw, rh := constants.ContainerWidthRadius, constants.ContainerHeightRadius
		if at, ok := s.chamberSpot(d, ch, rw, rh); ok {
			s.holdFixture(at, rw, rh)
			s.layOwed(s.owedAt(depth), at)
		} else {
			slog.Warn("Room trial kind not laid: the owed chamber has no spot",
				"sessionID", s.ID, "floor", depth, "host", ch.Host)
		}
	}
	s.layRewardChamber(depth, d)
	s.layMysteryWalls(d)
}

// layRoomTrialStairs stands the floor's stairs in its layout's stairs room,
// as a Spire floor's are, with no seal and so no gate: a gathered party
// climbs them at once (R27).
func (s *Session) layRoomTrialStairs(d *dungeonFloor, seed uint64) {
	at, err := s.placeStairs(d, nil)
	if err != nil {
		slog.Error("Room trial floor has no stairs", "sessionID", s.ID, "seed", seed, "error", err)
		return
	}
	CreateStairsEntity(s.EntityManager, StairsConfig{X: at.x, Y: at.y})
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
* planRoomTrialRespite holds a respite room for kind in a room of its own:
* the first room, in room order, that no earlier kind took and that allowed
* lets, which the respites' own rule takes (planRespite: not the start, the
* stairs, a hidden room or another respite's) with a spot for its fixture. A
* room with no spot is passed over for the next. The room is picked in order,
* not drawn, so the rows after it take the rooms they take in every trial. A
* respite room is a role room, so no later kind takes it. False when no room
* holds it.
**/
func (s *Session) planRoomTrialRespite(d *dungeonFloor, kind respiteKind, allowed func(room int) bool) bool {
	for room := range d.layout.Rooms {
		if d.contents[room] != contentQuiet || !allowed(room) {
			continue
		}
		only := func(r int) bool { return r == room }
		if s.planRespite(d, kind, constants.ContainerWidthRadius, constants.ContainerHeightRadius, only) {
			d.contents[room] = contentRole
			return true
		}
	}
	return false
}

/**
* layRoomTrialMerchant stands the wandering merchant through FS-9JV5K's
* builder, in a room of his own: his respite room, picked in order among the
* respite rooms that are no spare dead end (the
* vault and the dais need those), and laid there with floor 1's stock
* (layMerchant). Floor 1 of two offers no tome, there being no floor above
* floor 2 for its altar; his buys are paid from the pouch alone, the trial
* having no wallet (R32). False when no such room holds a spot for him
* (§Change: Every variant in the trial, R34).
**/
func (s *Session) layRoomTrialMerchant(d *dungeonFloor) bool {
	notSpare := func(room int) bool {
		_, spare := d.spareRoom(room)
		return !spare
	}
	if !s.planRoomTrialRespite(d, respiteMerchant, notSpare) {
		return false
	}
	s.layMerchant(firstFloor, d)
	return true
}

/**
* layRoomTrialFountain stands the healing fountain through FS-5FZ4J's
* builder, in a room of its own: its respite room, picked in order, and the
* fountain laid there with its pool fixed from the delvers in play at the
* build (layFountain). False when no free room holds a spot for it (R36).
**/
func (s *Session) layRoomTrialFountain(d *dungeonFloor) bool {
	everyRoom := func(int) bool { return true }
	if !s.planRoomTrialRespite(d, respiteFountain, everyRoom) {
		return false
	}
	s.layFountain(d)
	return true
}

// roomTrialEncounter is the row of one encounter of kind on floor 1 (R37).
func roomTrialEncounter(kind components.EncounterKind) func(s *Session, d *dungeonFloor) bool {
	return func(s *Session, d *dungeonFloor) bool { return s.layRoomTrialEncounter(d, kind) }
}

/**
* layRoomTrialEncounter lays one encounter of kind on floor 1 through
* FS-4EC7Z's builder, forced on (R37): the kind's own plan draws its room, and
* what it plans with it (the Captives' key), from the rooms no earlier row
* took, adding it to the floor's encounters beside any other kind; its lay
* stands it there, and both rooms are claimed so no later row takes them. No
* elite stands in the trial to carry the Captives' key, so it lies on its
* planned spot, the shipped fallback (handCageKey). Its wave, call or ambush
* draws from the floor's pool, which the floor's build sets (R31). False when
* no free room fits it.
**/
func (s *Session) layRoomTrialEncounter(d *dungeonFloor, kind components.EncounterKind) bool {
	free := func(room int) bool { return d.contents[room] == contentQuiet }
	if !s.planEncounter(d, kind, free) {
		return false
	}
	plan := d.encounterOf(kind)
	d.contents[plan.room] = contentClaimed
	if key := plan.key.at; key != (point{}) {
		d.contents[d.roomAt(key.x, key.y)] = contentClaimed
	}
	s.layEncounterPlan(plan)
	if kind == components.EncounterCaptives {
		s.handCageKey()
	}
	return true
}

/**
* layRoomTrialReliquary lays a locked reliquary through FS-9TR4A's builder: its
* own fit picks its two rooms on the challenge draw's stream, as a Spire floor
* 1 does, and its lay stands it and marks them the challenge's. Its forcing
* ambush is drawn from the floor's pool, which the floor's build sets (R31).
* False when no two rooms fit, or a room has no spot for it (R13, R22).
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
* layRoomTrialTraps lays one trap quarter through FS-5FZ4J's builder: a room
* whose content is traps, the quiet room other than the start room that holds
* the most trap ground, and the traps' own lay (layTraps) run on that room's
* ground alone, so their count, kinds and spacing are a Spire floor 1's
* (FS-KE075 §Change: Room variety R80). The floor's plan marks the room
* traps, so no later kind takes it. False when no quiet room has trap ground
* (§Change: Every variant in the trial, R34, R44).
**/
func (s *Session) layRoomTrialTraps(d *dungeonFloor) bool {
	quarter, most := -1, 0
	for room := range d.layout.Rooms {
		if room == d.layout.Roles.Start || d.contents[room] != contentQuiet {
			continue
		}
		off, on := s.trapGround(trapQuarterView(d, room))
		if n := len(off) + len(on); n > most {
			quarter, most = room, n
		}
	}
	if quarter < 0 {
		return false
	}
	d.contents[quarter] = contentTrap
	s.layTraps(firstFloor, trapQuarterView(d, quarter))
	return true
}

/**
* trapQuarterView is d as the traps' lay sees it with room its trap quarter:
* room planned to hold traps, and every cell off room held as a doorway is,
* which no trap lies on, so the trap ground is room's alone. The view shares
* d's layout and regions, so the walk from the start to the stairs room's
* gate, and the lay's half off it, are judged as on d.
**/
func trapQuarterView(d *dungeonFloor, room int) *dungeonFloor {
	view := *d
	view.contents = slices.Clone(d.contents)
	view.contents[room] = contentTrap
	view.doorway = slices.Clone(d.doorway)
	region := d.roomRegion(room)
	for i, r := range d.region {
		if r != region {
			view.doorway[i] = true
		}
	}
	return &view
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

/**
* layRoomTrialHiddenRooms stands the floor's hidden rooms through FS-5FZ4J's
* lay (layHiddenRooms): each one's secret door, shut and undetected, over the
* corridor the generator barred, and what it holds, the better chest in the
* chest's room; the stair key's room holds nothing until its seal's row lays
* the key. A hidden room is a role room, so no later kind takes it. False
* when the layout barred no room for the chest (R36).
**/
func (s *Session) layRoomTrialHiddenRooms(d *dungeonFloor) bool {
	if _, ok := d.hiddenRoomOf(hiddenChest); !ok {
		return false
	}
	s.layHiddenRooms(d)
	return true
}

// roomTrialSeal is the row of one seal of kind on floor 2 (R35).
func roomTrialSeal(kind components.SealKind) func(s *Session, d *dungeonFloor) bool {
	return func(s *Session, d *dungeonFloor) bool { return s.layRoomTrialSeal(d, kind) }
}

/**
* layRoomTrialSeal lays one seal of kind on floor 2 through FS-5FZ4J's
* builder, forced on and standalone (R35): the kind's own plan finds its
* pieces where it puts them on a Spire floor, and they all stand from the
* build, the seal a chain of one (stage 1), so breaking it lays nothing and
* wakes only its own ambush. A Chasm is dug across the stairs room first and
* its pits and spike plates laid with it; a gate-holding kind lays the gate at
* that room's doorway if no seal laid it yet, opened by the framework on the
* tick the last gate-holding seal breaks (§B R13). The seal is added to the
* floor's seals, so the respites, the encounter and the population keep off
* its rooms, and its rooms are claimed (claimRoomTrialSealRooms). False when
* the kind's plan finds no room for it.
**/
func (s *Session) layRoomTrialSeal(d *dungeonFloor, kind components.SealKind) bool {
	if kind == components.SealChasm {
		chasm, err := s.digChasm(d)
		if err != nil {
			slog.Debug("Room trial Chasm not dug", "sessionID", s.ID, "error", err)
			return false
		}
		d.chasm = chasm
	}
	plans, err := s.planSeals(roomTrialHeight, d, []components.SealKind{kind})
	if err != nil {
		slog.Debug("Room trial seal not planned", "sessionID", s.ID, "kind", kind, "error", err)
		if kind == components.SealChasm {
			d.chasm = nil
		}
		return false
	}
	if holdsGate(kind) && !s.gateLaid() {
		s.layBarrier(d, components.BarrierGate, d.layout.Stairs.Barrier)
	}
	seal := CreateSealEntity(s.EntityManager, kind, 1)
	s.layPieces(d, seal.ID, plans[0].pieces)
	if kind == components.SealChasm {
		s.layChasm(d)
	}
	d.seals = append(d.seals, plans[0])
	s.claimRoomTrialSealRooms(d, plans[0])
	return true
}

// gateLaid is whether the floor's stairs room gate stands.
func (s *Session) gateLaid() bool {
	return slices.ContainsFunc(s.EntityManager.GetAllEntities(), func(e *ecs.Entity) bool {
		bc, ok := e.GetComponent(ecs.ComponentTypeBarrier)
		return ok && bc.(*components.BarrierComponent).Kind == components.BarrierGate
	})
}

/**
* claimRoomTrialSealRooms holds every room a piece of plan stands in, its lore
* pieces' included, whole through the occupied-area check, so no other seal's
* plan stands a piece in it: each seal in quarters of its own (R35). Each room
* is held once, however many pieces stand in it. A role room a piece may
* stand in (a treasure room, as on a Spire floor) keeps its role; a quiet one
* is claimed, so no later row takes it.
**/
func (s *Session) claimRoomTrialSealRooms(d *dungeonFloor, plan sealPlan) {
	held := map[int]bool{}
	for _, piece := range plan.pieces {
		room := d.roomAt(piece.at.x, piece.at.y)
		if room < 0 || held[room] {
			continue
		}
		held[room] = true
		if d.contents[room] == contentQuiet {
			d.contents[room] = contentClaimed
		}
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, d.roomArea(room))
	}
}

/**
* layRoomTrialHallowedAltar stands the hallowed altar in the open through
* FS-5FZ4J's builder, with no run plan: the first room, in room order, that no
* earlier kind took and is not the stairs room, which the run objects' own
* rule takes (placeRunObject: not the start, a hidden room or a respite's)
* with a spot for it, and claims that room so no later kind takes it. A room
* with no spot is passed over for the next: the rooms are tried in order, and
* the spot within a room is the builder's. False when no free room holds a
* spot for it (R36).
**/
func (s *Session) layRoomTrialHallowedAltar(d *dungeonFloor) bool {
	// placeRunObject calls create only when it places, and at most once
	laid := false
	create := func(em *ecs.EntityManager, x, y float64) *ecs.Entity {
		laid = true
		return CreateHallowedAltarEntity(em, x, y)
	}
	for room := range d.layout.Rooms {
		if d.contents[room] != contentQuiet || room == d.layout.Roles.Stairs {
			continue
		}
		s.placeRunObject(d, "hallowed altar", func(r int) bool { return r == room }, create)
		if laid {
			d.contents[room] = contentClaimed
			return true
		}
	}
	return false
}

/**
* layRoomTrialTransferAltar stands the Altar of Transferring Light on floor 2
* through FS-544VP's builder (layTransferAltar), its chance 1 in the trial
* (withRoomTrial): in a quiet room no earlier kind took, by the builder's own
* draw, room and spot, and claims that room so no later kind takes it. The
* builder sees every room that comes within two reaches of a merchant as taken,
* so no delver stands in reach of both, where the wares and the altar's pick
* would open at once: on a Spire floor no merchant stands in a room the altar
* may take. It is shown that on a shallow copy of the floor with its own
* contents, which is right only while the builder reads the floor and writes
* nothing to it: a write would land on the copy, or on what the copy shares.
* False when no room holds a spot for it (R41).
**/
func (s *Session) layRoomTrialTransferAltar(d *dungeonFloor) bool {
	merchants := s.merchantSpots()
	view := *d
	view.contents = slices.Clone(d.contents)
	for room := range d.layout.Rooms {
		if nearAMerchant(d.roomArea(room), merchants) {
			view.contents[room] = contentRole
		}
	}
	s.layTransferAltar(roomTrialHeight, &view)

	for _, e := range s.EntityManager.GetAllEntities() {
		if !e.HasComponent(ecs.ComponentTypeTransferAltar) {
			continue
		}
		tc, _ := e.GetComponent(ecs.ComponentTypeTransform)
		at := tc.(*components.TransformComponent)
		d.contents[d.roomAt(at.X, at.Y)] = contentClaimed
		return true
	}
	return false
}

// merchantSpots is where every merchant on the floor stands.
func (s *Session) merchantSpots() []point {
	var spots []point
	for _, e := range s.EntityManager.GetAllEntities() {
		if !e.HasComponent(ecs.ComponentTypeMerchant) {
			continue
		}
		if tc, ok := e.GetComponent(ecs.ComponentTypeTransform); ok {
			at := tc.(*components.TransformComponent)
			spots = append(spots, point{at.X, at.Y})
		}
	}
	return spots
}

// nearAMerchant is whether area comes within two interact reaches of a
// merchant at one of merchants, measured to area's nearest edge or corner: a
// spot in it may be in reach of both him and what stands there.
func nearAMerchant(area PlaceArea, merchants []point) bool {
	reach := 2 * constants.DefaultInteractableRange
	return slices.ContainsFunc(merchants, func(at point) bool {
		dx := max(area.X-at.x, 0, at.x-(area.X+area.W))
		dy := max(area.Y-at.y, 0, at.y-(area.Y+area.H))
		return math.Hypot(dx, dy) <= reach
	})
}

// layRoomTrialDoor stands a floor's escape door in its start room, unlocked,
// with no switch: the way home from the start of every floor (R12, R30).
func (s *Session) layRoomTrialDoor(d *dungeonFloor, seed uint64) {
	at, ok := s.placeFixture(d, d.layout.Roles.Start, constants.ContainerWidthRadius, constants.ContainerHeightRadius)
	if !ok {
		slog.Error("Room trial floor has no escape door: its start room has no spot off its doorways",
			"sessionID", s.ID, "seed", seed)
		return
	}
	s.standRoomTrialDoor(at)
}

// standRoomTrialDoor stands the trial's door home at at, unlocked and marked
// home, so no escape plan or switch changes its lock (R30).
func (s *Session) standRoomTrialDoor(at point) {
	door := CreateEscapeDoorEntity(s.EntityManager, EscapeConfig{X: at.x, Y: at.y})
	if dc, ok := door.GetComponent(ecs.ComponentTypeEscapeDoor); ok {
		dc.(*components.EscapeDoorComponent).Home = true
	}
	if lc, ok := door.GetComponent(ecs.ComponentTypeLockable); ok {
		lc.(*components.LockableComponents).IsLocked = false
	}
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
