package game

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"math"
	"math/rand/v2"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	pbitems "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	grpcitems "github.com/darkphotonKN/barrowspire-server/game-service/grpc/items"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components/metrics"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/facts"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/levelgen"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/messaging"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/navigation"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
)

// the session represents one game room with its own ECS world
type Session struct {
	ID                       uuid.UUID
	EntityManager            *ecs.EntityManager
	MessageCh                chan types.ClientPackage
	playerIDToEntitiesID     map[uuid.UUID]uuid.UUID
	playerEntityIDToPlayerID map[uuid.UUID]uuid.UUID
	mu                       sync.RWMutex
	// buildMu is held by each tick of the loop and by the first floor's build,
	// which runs on the server's goroutine while the loop already ticks: the
	// two never overlap, and whatever the build writes without mu (the map
	// size, the floor's cell size, every entity it places) is seen whole by
	// the next tick. Taken before mu, never while holding it (FS-KE075 §B R11,
	// R17).
	buildMu sync.Mutex

	stopChan  chan struct{}
	isRunning bool
	// closed latches once Shutdown has closed the world's channels. The tick
	// reads it before signalling, so nothing sends on a closed channel.
	closed bool

	// this world's identity: which kind it is and how big.
	worldType           types.WorldType
	mapWidth, mapHeight float64

	// a field channel's place and its layout, set once as it is built; nil for
	// the hub and a run. Guarded by mu. FS-X2F2H §Requirements 3.
	place       *FieldPlace
	fieldLayout FieldLayout
	// a field channel's spawn points, set once as it is built; nil for the hub
	// and a run. The pointer is guarded by mu, its contents are the tick's alone.
	// FS-X2F2H §Requirements 26–27.
	fieldPopulation *fieldPopulation
	// a field world's sleep while empty; nil for the hub and a run, which never
	// sleep. The tick's alone. FS-JMQ16 §F R23–R26.
	sleep *fieldSleep
	// the dev test room's chests and enemies; nil in every other world (FS-BDRTJ)
	devTestRoom *devTestRoomState
	// the endgame test run's fixed plan; nil in every other world. Set at
	// build, read-only after (FS-BDRTJ §Change: Endgame test run)
	endgame *endgamePlan
	// whether this run is a room trial: two fixed floors that never settle.
	// Set at build, read-only after (FS-JKGJF)
	roomTrial bool
	// a field channel's chest restock delay, its place's, cached as it is built
	// so the tick reads one number rather than the place; 0 never restocks.
	// Guarded by mu. FS-3QHQZ §Requirements 19.
	chestRestockDelay float64
	// a field channel's personal containers' names, set once as it is built;
	// nil in every other world. Guarded by mu. FS-RSRDG §Change: Tomb loot
	// 2026-12-06 TL2.
	personalNames []string
	// lootLockouts is the lockout store a personal container's open claims in,
	// each call on lootLockoutsCtx; set by the host as it builds a field, nil
	// elsewhere. Guarded by mu. ADR-0119.
	lootLockouts    LootLockouts
	lootLockoutsCtx context.Context
	// lootClaims are the personal containers' claims in flight, by member and
	// container, so a second click asks no second claim. The tick's alone.
	lootClaims map[lootClaim]struct{}
	// the journeys of the bodies in a field, by member: minted on entry from the
	// hub, carried in and out with the body across gates, ended exactly once by
	// whichever way out of the linked fields removes the body first. Guarded by
	// mu. FS-X2F2H R13, R49; FS-JMQ16 §C R14, R15.
	journeys map[uuid.UUID]FieldJourney

	// caching

	// [playerID] - interacted
	playerInteractedCache map[uuid.UUID]bool

	// [entityID] - interacted
	containerInteractedCache map[uuid.UUID]bool

	// where each player body stood after the last tick, by member, for the
	// at-gate query; published whole by the tick and read without mu, so a
	// seat holding mu never parks a reader (FS-0XMCP §Requirements 7)
	bodiesAt atomic.Pointer[map[uuid.UUID]bodyPosition]
	// where each NPC with an NPC id stood after the last tick, by NPC id, for
	// the talk-range query; published and read as bodiesAt is (FS-VHYYH §C
	// R21)
	npcsAt atomic.Pointer[map[string]npcPosition]

	// each player's open conversation with a wandering resident, the
	// resident standing while any is open; the loop's alone, touched only by
	// intents and the tick. conversationOrder counts opens, so the resident
	// turns to the latest; residentsListening is whether any resident stood
	// listening after the last tick. FS-29KSH § Change: A resident stops
	// while a player talks to them.
	conversations      []*npcConversation
	conversationOrder  uint64
	residentsListening bool

	// this world's gates by destination, indexed as the map is built
	gates gateIndex

	// elimination tracking: [memberID] the order they fell in, recorded by the
	// tick that eliminated them
	eliminations map[uuid.UUID]int

	// members who left this run early: their body stays for the run's end and
	// its settlement, but nothing is sent to them any more (FS-QPDKN R18, R21)
	departed map[uuid.UUID]struct{}
	// settled are the members whose settlement is written or under way: by
	// their own, the moment they resolved, or by the run's end. Each member is
	// settled once (FS-GV8WN §A R4).
	settled map[uuid.UUID]struct{}
	// startedAt is when the world's loop started: a settlement record's time
	// in the run counts from it (FS-GV8WN §G R19). Zero for a world never
	// started.
	startedAt time.Time

	// the current run floor's floor_map, published whole as each floor is
	// built and never written after; nil before a run's first floor and in
	// every other world (FS-KE075 §F, ADR-0060 Decision 1)
	floorMap atomic.Pointer[types.Message]

	// frames a member's writer could not take, counted rather than logged:
	// one slow client would otherwise log thirty lines a second (FS-QG1HR D2)
	droppedFrames atomic.Uint64

	// end session signal
	endSessionCh chan bool

	// TEST: testing only
	TestMessageSpy chan types.Message

	// item pool (session level, items are removed once assigned to a container)
	itemPool     lootPool
	lootRarities []lootRarity // empty: drops are unscaled with no rarity id (NULL)

	// dependency injections
	sessionCloser   SessionCloser
	sender          SessionSender
	stateSerializer StateSerializer
	eventEmitter    EventEmitter
	itemsClient     grpcitems.ItemsClient

	// whether delvers damage delvers here; fixed at world build (FS-77AB6 §12)
	playerDamage systems.PlayerDamage

	movementSystem  *systems.MovementSystem
	combatSystem    *systems.CombatSystem
	monsterAISystem *systems.MonsterAISystem
	// what every floor's monster AI rolls from (wander picks); injected, so a
	// test's roll holds across floor changes
	monsterRoll func() float64
	// the pick's one-off changes, run once as a raise makes a body a
	// specialization (FS-E1ZDG §B R8); injected, so a test can see it run
	specializationGained func(entity *ecs.Entity, spec string)
	monsterDeathSystem   *systems.MonsterDeathSystem
	skillSystem          *systems.SkillSystem

	// told of every kill record, in order, on the tick that made it
	killConsumers []KillConsumer

	// what each member's character has earned in this run, off the entities so
	// the removed are still reported (FS-BDA7X §Requirements 23)
	runExperience *RunExperience

	// escape
	escapeSuccess bool

	// objects occpied areas, check if placing objects at the same position
	objectOccupiedPlaceAreas []PlaceArea

	// keptFloors are the floors the party has left this run, frozen until it
	// returns (FS-2A6D8 §A). The tick's alone: only the floor change, between
	// ticks under buildMu, writes it; only the tick and the floor change read
	// it (a purchase's release finds its merchant there, §E R27).
	keptFloors keptFloors

	// client actions waiting for the tick: the message goroutine queues them and
	// the tick applies them, in arrival order, at the start of step. Nothing a
	// client sends touches the world from beside the tick (I-77AB6-11).
	intentsMu sync.Mutex
	intents   []func()

	// floor changes asked for and not yet applied, by the stairs each was
	// climbed from; the loop applies them between ticks (FS-F6F88 §Requirements 16)
	floorChangeRequests map[uuid.UUID]bool

	// what each floor's monsters are rolled from (FS-77AB6 §Requirements 22)
	spawnRand populationRand

	// what a container's empty roll (FS-1D6BX §Requirements 4) and a field
	// chest's item level and keep rolls (FS-3QHQZ §Requirements 19) are
	// drawn from
	chestRand lootRand

	// what each chest spawn point's sack-share draw is drawn from (FS-1D6BX
	// §Requirements 3)
	containerKindRand lootRand

	// FS-K2HKP R18: the first floor's formation spots kept for matched players
	// still on other pods. Each arrival takes one when seated
	// (takeArrivalSlotLocked); a later floor regroups everyone and clears what
	// is left. Guarded by mu.
	arrivalSlots []point

	// dungeon is the current run floor's dungeon layout: nil on a floor of
	// buildings and in every other world. Set by each floor build under mu and
	// never written in place; the seat reads it under mu (FS-KE075 §B).
	dungeon *dungeonFloor
	// floorPool is the current run floor's pool, the variants its standard
	// monsters come from (FS-C8VM7 §C R19). Set by each floor's population
	// under mu; the floor map reads it under mu (§G R40).
	floorPool floorPool
	// navGrid is the current dungeon floor's cell grid, the one its monster AI
	// paths over and its movement system's straight moves read, nil on a floor
	// of buildings and in every other world. Its cells change as a barrier
	// shuts or opens (FS-5FZ4J §D R22). The tick's alone, and the floor
	// build's, which holds buildMu as a tick does.
	navGrid *navigation.Grid
	// trapHits are hits a trap or a seal piece dealt this tick, waiting for
	// the combat: they land through the one damage path (FS-5FZ4J §C R16, §D
	// R26). The tick's alone.
	trapHits []systems.Impact
	// generateDungeon builds a dungeon floor's layout from its parameters and
	// seed: levelgen.GenerateDungeon, injected so a test can make it fail
	// (FS-KE075 §B R17).
	generateDungeon dungeonGenerator
	// tuning is this world's own floor-build tunables, defaultFloorTuning
	// unless a test overrides them (withTuning): never shared between worlds.
	tuning floorTuning

	// players waiting to connect via handoff
	// playerID - Player struct
	playersPendingConnection map[uuid.UUID]*types.Player

	// FS-K2HKP R25: when unclaimed seats are released, SeatReleaseAfter from
	// build. Fixed once built; only the tick reads it. seatsReleased latches
	// the release so it happens once, and is the tick's alone.
	seatDeadline  time.Time
	seatsReleased bool

	// wallet is what a run's purchases are paid from, set by the host as it
	// builds the run; nil in every other world and in a run built without
	// one. Guarded by mu. FS-9JV5K §B R7, ADR-0093.
	wallet WalletDebiter
	// walletCtx is what each debit's context is built on: the host's
	// lifetime context without its cancellation, so its values (tracing's)
	// carry and a shutdown never cuts a debit in flight. Guarded by mu.
	walletCtx context.Context
	// tokens are each seated member's latest bearer token, the one a
	// purchase's debit is made with (FS-9JV5K §B R8)
	tokens *memberTokens
	// purchases are the run's purchase counts and the purchases in flight
	// (FS-9JV5K §B R7)
	purchases *purchaseBook
	// purchaseRetry is how a purchase's debit is retried (R9); a test
	// shortens it
	purchaseRetry purchaseRetry
	// parties is who is in which party, read as a take's gold is split; nil
	// puts every delver in a party of one. Guarded by buildMu. FS-T60CR §B R9.
	parties PartyView
	// facts is the process's one fact outlet this world publishes to, set by
	// the host as it builds a run or a field; nil publishes nothing. Guarded
	// by buildMu, as the tick reads it. FS-VHYYH §B R10, ADR-0122.
	facts *facts.Outlet
}

// SeatReleaseAfter is how long a run keeps a seat for a matched player still
// connecting from another pod. FS-K2HKP §Requirements 25.
const SeatReleaseAfter = 15 * time.Second

// pub / sub manager for transporting event state between instances of sessions
//

// SessionCloser is what a session needs from its host as it ends: somewhere for
// its players to go, and removal from the registry. Both belong to end of life,
// and the order matters, a player moved after the world is gone has nowhere to
// be moved from.
//
// ApplyRunProgress hands over what the run did to each member's character in
// play, before anyone is sent home, so the HUB seats them at the run's result
// without waiting for character-service. FS-BDA7X §Requirements 24.
//
// SeatsReleased tells the host whose seats the run released, matched players
// who never arrived: they can no longer come back, so they have left the run.
// Called from the tick, so it must not wait on anything. The session knows
// nothing of what the host does with it. FS-988SM §Requirements 7.
type SessionCloser interface {
	// ApplyRunProgress keeps what a run did to members' characters on their
	// records. Called from the tick as each member settles (FS-GV8WN §A R3) and
	// as the run ends: it only updates records in memory under a short lock and
	// never waits on I/O.
	ApplyRunProgress(progress []types.RunProgress)
	ReturnPlayersToHub(sessionID uuid.UUID)
	CloseSession(sessionID uuid.UUID) error
	SeatsReleased(runID uuid.UUID, memberIDs []uuid.UUID)
}

type SessionSender interface {
	SendMessageToPlayer(playerID uuid.UUID, message types.Message) error
	BroadcastToPlayerList(players []uuid.UUID, msg types.Message) error
	SendStateToPlayer(playerID uuid.UUID, clientState *types.ClientGameState) error
	BroadcastStateToPlayerList(players []uuid.UUID, state *types.ClientGameState) error
}

type EventEmitter interface {
	PublishMatchComplete(ctx context.Context, data *types.RawMatchState)
	// PublishSettlement settles one player the moment they resolve, without
	// blocking: the tick calls it (FS-GV8WN §A). onConfirmed runs once the
	// settlement is applied in items-service (§G R20).
	PublishSettlement(ctx context.Context, settlement *types.RawSettlement, onConfirmed func())
}

type StateSerializer interface {
	PutBackendState(backendState *types.BackendGameState)
	SerializeBackendState(ctx context.Context, sessionID uuid.UUID, worldType types.WorldType, entities []*ecs.Entity) (*types.BackendGameState, error)
	FormatStateToClientState(backendState *types.BackendGameState, playerID uuid.UUID) *types.ClientGameState
}

// WorldBounds is a world's extent. It is fixed when the world is built, not a
// property of the systems that run inside it: a run's map and the hub are
// different sizes and both use the same MovementSystem.
type WorldBounds struct {
	Type          types.WorldType
	Width, Height float64
}

// RunBounds is the map an escape run is built on: its first floor's.
func RunBounds() WorldBounds {
	width, height := floorSize()
	return WorldBounds{Type: types.WorldTypeRun, Width: width, Height: height}
}

// floorSize is a run floor's map size, every floor's alike: a dungeon floor's
// grid (5 760 x 3 840), today's map on a floor of buildings (FS-KE075 §B Requirement
// 11). A dungeon floor that falls back to buildings is today's size instead
// (§B R17); the build sets that, not this.
func floorSize() (width, height float64) {
	if params, isDungeon := dungeonParams(); isDungeon {
		return float64(params.Cols) * params.CellSize, float64(params.Rows) * params.CellSize
	}
	return constants.MapWidth, constants.MapHeight
}

// setFloorSize makes the session's map the floor's. The tick hands it to the
// MovementSystem; nothing else of the session holds a size of its own.
//
// The first floor is built on the server's goroutine while the loop already
// runs, and the build's own placement reads the size without the lock. That
// is safe because the build holds buildMu, as every tick does: a fallback
// floor's smaller size (FS-KE075 §B R17) is written, read by the build and
// handed to the next tick without ever meeting a tick in flight. An unchanged
// size is still left alone.
func (s *Session) setFloorSize(width, height float64) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.mapWidth == width && s.mapHeight == height {
		return
	}
	s.mapWidth, s.mapHeight = width, height
}

// HubBounds is the hub world, larger than a run's map and larger than the
// client viewport, so it scrolls. FS-29KSH §Requirements 3.
func HubBounds() WorldBounds {
	return WorldBounds{Type: types.WorldTypeHub, Width: constants.HubMapWidth, Height: constants.HubMapHeight}
}

func NewSession(sessionCloser SessionCloser, sender *messaging.MessageSender, serializer StateSerializer, em *ecs.EntityManager, eventEmitter EventEmitter, itemsClient grpcitems.ItemsClient, bounds WorldBounds) *Session {
	s := newSession(sessionCloser, sender, serializer, em, eventEmitter, itemsClient, bounds)

	go s.Start()

	return s
}

// sessionOption replaces one of the dependencies newSession gives a world by
// default.
type sessionOption func(*Session)

// withMonsterRoll has every floor's monster AI roll from roll rather than the
// global source; each floor's AI is built from it, so it holds across floor
// changes.
func withMonsterRoll(roll func() float64) sessionOption {
	return func(s *Session) { s.monsterRoll = roll }
}

// withSpecializationGained runs gained in place of the pick's one-off changes.
func withSpecializationGained(gained func(entity *ecs.Entity, spec string)) sessionOption {
	return func(s *Session) { s.specializationGained = gained }
}

// withTuning has the world's floor build read its tunables as tune leaves
// them, from defaultFloorTuning: a test forces a seal kind or a respite on
// its own world, never on every world.
func withTuning(tune func(*floorTuning)) sessionOption {
	return func(s *Session) { tune(&s.tuning) }
}

// newSession builds a world without starting its loops, so a test can step its
// tick by hand. opts replace its default dependencies.
func newSession(sessionCloser SessionCloser, sender *messaging.MessageSender, serializer StateSerializer, em *ecs.EntityManager, eventEmitter EventEmitter, itemsClient grpcitems.ItemsClient, bounds WorldBounds, opts ...sessionOption) *Session {
	sessionId := uuid.New()
	playerDamage := systems.PlayerDamage(constants.RunPlayerDamage)
	runExperience := NewRunExperience()
	// clamped to this world's bounds; players pass through each other in the
	// hub and the fields, never in a run (FS-0XMCP §Requirements 26–29)
	movementSystem := &systems.MovementSystem{
		MapWidth:           bounds.Width,
		MapHeight:          bounds.Height,
		PlayersPassThrough: bounds.Type == types.WorldTypeHub || bounds.Type == types.WorldTypeField,
	}

	s := &Session{
		ID:            sessionId,
		EntityManager: em,
		// map [playerID] to entityID
		playerIDToEntitiesID:     make(map[uuid.UUID]uuid.UUID),
		playerEntityIDToPlayerID: make(map[uuid.UUID]uuid.UUID, constants.DefautMaxSessionPlayers),
		departed:                 make(map[uuid.UUID]struct{}),
		settled:                  make(map[uuid.UUID]struct{}),
		journeys:                 make(map[uuid.UUID]FieldJourney),
		MessageCh:                make(chan types.ClientPackage, 100),

		playerDamage:         playerDamage,
		movementSystem:       movementSystem,
		combatSystem:         systems.NewCombatSystem(em, rand.Float64, playerDamage, UniqueEffects),
		monsterRoll:          rand.Float64,
		specializationGained: gainedSpecialization,
		monsterDeathSystem:   systems.NewMonsterDeathSystem(em, MonsterCorpseLifetime),
		skillSystem:          systems.NewSkillSystem(),
		killConsumers:        []KillConsumer{NewKillLog(slog.Default())},
		runExperience:        runExperience,
		stopChan:             make(chan struct{}),
		isRunning:            false,

		worldType: bounds.Type,
		mapWidth:  bounds.Width,
		mapHeight: bounds.Height,

		playerInteractedCache:    make(map[uuid.UUID]bool, constants.DefautMaxSessionPlayers),
		containerInteractedCache: make(map[uuid.UUID]bool),

		eliminations: make(map[uuid.UUID]int),

		// one slot: the end is latched, so the tick sends at most once and
		// never blocks on it
		endSessionCh: make(chan bool, 1),

		sessionCloser:   sessionCloser,
		stateSerializer: serializer,
		eventEmitter:    eventEmitter,
		itemsClient:     itemsClient,

		// the same goroutine-safe global source loot rolls with
		spawnRand:         sharedLootRand{},
		generateDungeon:   levelgen.GenerateDungeon,
		tuning:            defaultFloorTuning(),
		chestRand:         sharedLootRand{},
		containerKindRand: sharedLootRand{},

		playersPendingConnection: make(map[uuid.UUID]*types.Player),
		seatDeadline:             time.Now().Add(SeatReleaseAfter),

		tokens:        newMemberTokens(),
		purchases:     newPurchaseBook(),
		purchaseRetry: defaultPurchaseRetry,
	}
	// a nil sender leaves the interface nil, so a send can tell there is none
	if sender != nil {
		s.sender = sender
	}
	for _, opt := range opts {
		opt(s)
	}
	// a Blink lands on the walk's own ground: its walls, doors, bounds and, on
	// a dungeon floor, its cells (FS-04EEA §D R19)
	s.combatSystem.Ground = s.movementSystem
	// no floor yet: the AI steers straight until a floor build hands it a grid
	s.monsterAISystem = newMonsterAI(s.monsterRoll, nil)
	// a run's kill awards the whole party; a field's, the killer alone
	// (FS-X2F2H §Requirements 30)
	// and drops from the Spire's own row, a field's from that row at its
	// place's factor (FS-X2F2H §Requirements 31)
	if bounds.Type == types.WorldTypeField {
		s.SubscribeKills(newFieldKillCredit(s))
		s.SubscribeKills(newFieldDrops(s, sharedLootRand{}))
		// and is stated as a fact to the killer alone (FS-VHYYH §B R12)
		s.SubscribeKills(newFieldKillFacts(s))
		// and a field sleeps while empty (FS-JMQ16 §F R23)
		s.sleep = newFieldSleep(time.Now)
	} else {
		s.SubscribeKills(NewKillExperience(em, runExperience))
		// and is stated as a fact to every delver in play (FS-VHYYH §B R12)
		s.SubscribeKills(newRunKillFacts(s))
		s.SubscribeKills(newMonsterDrops(s, sharedLootRand{}))
		// the top boss's fall opens the way out (FS-R82P4 §A R3)
		s.SubscribeKills(newWayOut(s))
	}
	s.SubscribeKills(newUniqueEffects(em))

	s.loadRaritiesAtBuild()
	s.loadItemPoolAtBuild()

	return s
}

// rarityLoadTimeout bounds the one rarity load a world makes as it is built.
const rarityLoadTimeout = 3 * time.Second

// itemPoolLoadTimeout bounds the one catalogue load a run or a field makes as
// it is built.
const itemPoolLoadTimeout = 3 * time.Second

// loadoutLoadTimeout bounds the loadout fetch made as a delver is seated, under
// the world's lock. I-77AB6-12.
const loadoutLoadTimeout = 3 * time.Second

/**
* loadRaritiesAtBuild loads the rarities a world labels loadouts and rolls drops
* with, once, before its loop can start: the tick reads lootRarities unlocked,
* so nothing writes it after. Unavailable, the world keeps none for its whole
* life and drops are unscaled (FS-4R9M9 §Requirements 22).
**/
func (s *Session) loadRaritiesAtBuild() {
	if s.itemsClient == nil {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), rarityLoadTimeout)
	defer cancel()
	s.lootRarities = s.loadLootRarities(ctx)
}

/**
* loadItemPoolAtBuild loads a run's or a field's item catalogue, once, as it is
* built: before its loop can start, since the tick reads itemPool unlocked, and
* before its roster is seated, since a stored potion takes its heal percent
* from the catalogue as it is brought in (FS-P9G8R §Change: Potion sizes S9).
* Every floor reuses it, so a floor change never calls the items service
* (FS-F6F88 §Requirements 14). The hub keeps none (FS-B0H2D §Requirements 9).
* Unavailable, the world keeps none: nothing drops and no stored potion is
* drinkable, which is logged, never fatal.
**/
func (s *Session) loadItemPoolAtBuild() {
	if s.itemsClient == nil || s.worldType == types.WorldTypeHub {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), itemPoolLoadTimeout)
	defer cancel()
	if err := s.InitializeItems(ctx); err != nil {
		slog.Error("World built without an item pool: nothing drops and no stored potion heals.",
			"session_id", s.ID, "world_type", s.worldType, "error", err)
	}
}

/**
* Handles all inner workings inside a single game session.
* NOTE: this method needs to be run inside a goroutine.
**/
func (s *Session) Start() {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.isRunning {
		return
	}

	s.isRunning = true
	s.startedAt = time.Now()

	// managing incoming client messages
	go s.manageClientMessages()

	// game loop processing
	go s.manageGameLoop()

	// end game processing
	go s.manageEndSession()
}

/**
* Manages all incoming messages between client and game session via the
* message hub.
**/
func (s *Session) manageClientMessages() {
	// TEST: testing only
	if s.TestMessageSpy != nil {
		for {
			select {
			case message := <-s.MessageCh:
				slog.Debug("Test message received", "message", message)

				// propogate to test
				s.TestMessageSpy <- message.Message
			case <-s.stopChan:
				return
			}
		}
	}
	// TEST: end testing

	for {
		select {
		case msg := <-s.MessageCh:
			if s.TestMessageSpy != nil {
				return
			}

			slog.Debug("Incoming message to game session",
				"sessionID", s.ID,
				"message", msg,
				"action", msg.Message.Action,
			)

			// Who acts is the connection's player, stamped on the package by the
			// message hub as it routed the message here; the payload names no one
			// and a player_id in it is never read. Every reply, a refusal
			// included, goes to that same player. FS-29KSH §Change: The acting
			// player is the connection's, R37–R39; ADR-0079.
			playerID := msg.PlayerID
			if playerID == uuid.Nil {
				slog.Warn("Dropping a message no player was stamped on", "sessionID", s.ID, "action", msg.Message.Action)
				continue
			}

			// parse payload based on message action
			parsedPayload, err := msg.Message.ParsePayload()

			switch constants.Action(msg.Message.Action) {
			case constants.ActionMove:
				if err != nil {
					slog.Error("Failed to parse payload - types don't match", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse move request")
					continue
				}

				movePayload := parsedPayload.(types.PlayerSessionMovePayload)

				slog.Debug("Parsed move payload", "payload", movePayload)

				s.queueIntent(func() {
					if err := s.handleMove(playerID, movePayload.Vx, movePayload.Vy); err != nil {
						slog.Debug("Move refused", "player_id", playerID, "error", err)
					}
				})

			case constants.ActionInteract:

				if err != nil {
					slog.Error("Failed to parse interact payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse interact request")
					continue
				}

				interactPayload := parsedPayload.(types.PlayerSessionInteractPayload)
				slog.Debug("Parsed interact payload", "payload", interactPayload)

				entityIDUUID, err := uuid.Parse(interactPayload.EntityID)

				if err != nil {
					slog.Error("Invalid EntityID from session payload", "entityID", interactPayload.EntityID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "invalid target object")
					continue
				}

				s.queueIntent(func() {
					if err := s.interactOrTake(playerID, entityIDUUID, interactPayload.Currency, interactPayload.ItemID); err != nil {
						if interactRefusedQuietly(err) {
							slog.Debug("Interact refused.",
								"player_id", playerID,
								"entity_id", entityIDUUID,
								"error", err,
							)
						} else {
							slog.Error("handleInteract failed to process on entity.",
								"player_id", playerID,
								"entity_id", entityIDUUID,
								"error", err)
						}
						if err := s.sender.SendMessageToPlayer(playerID, types.Message{}); err != nil {
							slog.Debug("Could not answer a refused action", "player_id", playerID, "error", err)
						}
					}
				})

			case constants.ActionAttack:

				if err != nil {
					slog.Error("Failed to parse loot payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse loot request")
					continue
				}
				attackPayload := parsedPayload.(types.PlayerSectionAttackPayload)
				slog.Debug("Parse attack payload",
					"attackPayload", attackPayload)

				enemyEntityID, err := uuid.Parse(attackPayload.EnemyEntityID)

				if err != nil {
					slog.Error("Invalid ContainerEntityID from session payload",
						"containerEntityID", attackPayload.EnemyEntityID,
						"playerID", playerID,
						"error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "invalid container target")
					continue
				}

				s.queueIntent(func() {
					if err := s.handleAttack(playerID, enemyEntityID); err != nil {
						if err := s.sender.SendMessageToPlayer(playerID, types.Message{}); err != nil {
							slog.Debug("Could not answer a refused action", "player_id", playerID, "error", err)
						}
					}
				})

			case constants.ActionCastSkill:
				slog.Debug("Action from client was cast_skill")

				if err != nil {
					slog.Error("Failed to parse cast_skill payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse cast_skill request")
					continue
				}
				skillPayload := parsedPayload.(types.PlayerCastSkillPayload)

				s.queueIntent(func() {
					if err := s.castSkill(playerID, skillPayload); err != nil {
						slog.Error("Failed to handle cast_skill", "error", err)
					}
				})

			case constants.ActionRoll:
				// A roll, judged on the tick and never answered. FS-7P736 §A R1–R2, R6.
				if err != nil {
					slog.Debug("Failed to parse roll payload", "player_id", playerID, "error", err)
					continue
				}
				rollPayload := parsedPayload.(types.PlayerRollPayload)

				s.queueIntent(func() { s.roll(playerID, rollPayload.DirX, rollPayload.DirY) })

			case constants.ActionTalkToNPC:
				// A talk report, judged on the tick and never answered, a
				// malformed one included. FS-VHYYH §B R14.
				if err != nil {
					slog.Debug("Talk report dropped: malformed payload", "player_id", playerID, "error", err)
					continue
				}
				talkPayload := parsedPayload.(types.PlayerTalkToNPCPayload)

				s.queueIntent(func() { s.reportTalk(playerID, talkPayload.NPCID) })

			case constants.ActionNPCConversation:
				// A dialogue card opened or closed on an NPC, judged on the
				// tick and never answered, a malformed one included. FS-29KSH
				// § Change: A resident stops while a player talks to them, R42.
				if err != nil {
					slog.Debug("Conversation message dropped: malformed payload", "player_id", playerID, "error", err)
					continue
				}
				conversation := parsedPayload.(types.PlayerNPCConversationPayload)

				s.queueIntent(func() {
					if conversation.Open {
						s.openConversation(playerID, conversation.NPCID)
					} else {
						s.closeConversation(playerID, conversation.NPCID)
					}
				})

			case constants.ActionUseItem:
				// A bag item used on the tick (an antidote). FS-9JV5K §D R17.
				if err != nil {
					slog.Debug("Failed to parse use_item payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse use_item request")
					continue
				}
				usePayload := parsedPayload.(types.PlayerUseItemPayload)

				// an id that is not an entity id is judged on the tick as
				// the nil id, in no one's bag: refused there as a valid id
				// is, or ignored quietly outside a run or out of play
				itemEntityID, err := uuid.Parse(usePayload.ItemEntityID)
				if err != nil {
					slog.Debug("use_item names no entity id", "player_id", playerID, "item_entity_id", usePayload.ItemEntityID)
					itemEntityID = uuid.Nil
				}

				s.queueIntent(func() { s.useItem(playerID, itemEntityID) })

			case constants.ActionDestroyItem:
				// A bag item destroyed on the tick. FS-DQ0VV §E R32.
				if err != nil {
					slog.Debug("Failed to parse destroy_item payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse destroy_item request")
					continue
				}
				destroyPayload := parsedPayload.(types.PlayerDestroyItemPayload)

				// an id that is not an entity id is judged on the tick as
				// the nil id, in no one's bag: refused item_not_found there
				itemEntityID, err := uuid.Parse(destroyPayload.ItemEntityID)
				if err != nil {
					slog.Debug("destroy_item names no entity id", "player_id", playerID, "item_entity_id", destroyPayload.ItemEntityID)
					itemEntityID = uuid.Nil
				}

				s.queueIntent(func() { s.destroyItem(playerID, itemEntityID) })

			case constants.ActionBuy:
				// A buy from the wandering merchant, judged on the tick.
				// FS-9JV5K §B R5.
				if err != nil {
					slog.Debug("Failed to parse buy payload", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse buy request")
					continue
				}
				buyPayload := parsedPayload.(types.PlayerBuyPayload)

				// an id that is not an entity id is judged on the tick as
				// the nil id, no merchant in reach: refused there as a valid
				// id is, or ignored quietly outside a run
				merchantID, err := uuid.Parse(buyPayload.MerchantID)
				if err != nil {
					slog.Debug("buy names no entity id", "player_id", playerID, "merchant_id", buyPayload.MerchantID)
					merchantID = uuid.Nil
				}
				ware := components.WareKind(buyPayload.Ware)

				s.queueIntent(func() { s.buy(playerID, merchantID, ware) })

			case constants.ActionEquip, constants.ActionUnequip:
				slog.Debug("Before parsing action equip / unequip message payload",
					"message_action", msg.Message.Action,
					"message_payload_raw", msg.Message.Payload,
				)

				if err != nil {
					slog.Error("Failed to parse payload - types don't match", "player_id", playerID, "error", err)
					s.sendErrorToPlayer(playerID, msg.Message.Action, "failed to parse move request")
					continue
				}

				playerEquipPayload, ok := parsedPayload.(types.PlayerEquipPayload)

				if !ok {
					slog.Error("Failed to assert payload to expected type.", "payload", parsedPayload, "expected_type", "types.PlayerEqupPayload")
					continue
				}

				slog.Debug("ParsedPayload of item to equip / unequip",
					"action", msg.Message.Action,
					"player_id", playerID,
					"session_id", s.ID,
					"item_entity_id", playerEquipPayload.ItemEntityID,
				)

				itemEntityID, err := uuid.Parse(playerEquipPayload.ItemEntityID)
				if err != nil {
					slog.Error("Invalid itemEntityID from session payload", "item_entity_id", playerEquipPayload.ItemEntityID, "error", err)
					continue
				}

				action := constants.Action(msg.Message.Action)
				s.queueIntent(func() {
					s.mu.RLock()
					playerEntityID, ok := s.playerIDToEntitiesID[playerID]
					s.mu.RUnlock()

					if !ok {
						slog.Error("respective playerEntityID couldnt be found for playerID", "player_id", playerID)
						return
					}

					err := s.handleEquip(action, playerEntityID, itemEntityID)

					// the player has been told; refusing an over-level item is not a fault
					if errors.Is(err, ErrBelowRequiredLevel) {
						slog.Debug("Equip refused below the item's required level.",
							"player_id", playerID,
							"item_entity_id", itemEntityID,
						)
						return
					}

					// the client pre-checks the bag; a stale one is refused quietly (FS-HRH2J R37)
					if errors.Is(err, ErrBagFull) {
						slog.Debug("Unequip refused into a full bag.",
							"player_id", playerID,
							"item_entity_id", itemEntityID,
						)
						return
					}

					if err != nil {
						slog.Error("Couldnt complete updating player equipment with handleEquip or handleUnquip actions.",
							"action", action,
							"player_id", playerID,
							"item_entity_id", itemEntityID,
							"error", err,
						)
					}
				})

			}

		case <-s.stopChan:
			slog.Info("Game session message handler stopped", "sessionID", s.ID)
			return
		}
	}
}

/**
* manages all the game update loops.
* runs system code to update state of game x times every second.
**/
func (s *Session) manageGameLoop() {
	ticker := time.NewTicker((1 * time.Second) / time.Duration(constants.GameFrameRate))
	defer ticker.Stop()

	// looked up once here, so each tick's observe is a few atomic adds
	tickObserver := metrics.TickObserver(string(s.worldType))

	for {
		select {
		// --- core game loop --
		case <-ticker.C:
			// NOTE: keep for tracking game loop performance
			tickStart := time.Now()

			// TEST: exclude game loop for tests
			if s.TestMessageSpy != nil {
				return
			}
			// TEST: END test block

			// FS-K2HKP R25–R26: seats nobody claimed in time are released, and a
			// run nobody reached is shut down, which ends this loop
			if s.releaseUnclaimedSeats(tickStart) {
				return
			}

			// a run's first floor is built on the server's goroutine while this
			// loop runs: the build and a tick hold this in turn, never together
			s.buildMu.Lock()
			entities, err := s.advanceTick(1.0 / float64(constants.GameFrameRate))
			s.buildMu.Unlock()
			if err != nil {
				slog.Error("Error broadcasting state", "error", err)
				continue
			}

			// NOTE: record metrics for tick duration (skip if not initialized)
			tickSeconds := time.Since(tickStart).Seconds()
			tickObserver.Observe(tickSeconds)
			if metrics.TickDuration != nil {
				metrics.TickDuration.Record(context.Background(), tickSeconds)
			}
			if metrics.EntityCount != nil {
				metrics.EntityCount.Record(context.Background(), int64(len(entities)))
			}

		case <-s.stopChan:
			slog.Info("Game session game loop stopped", "sessionID", s.ID)
			return
		}
	}
}

/**
* advanceTick is one tick of the loop, deltaTime seconds long, under buildMu:
* a requested floor change lands, the tick steps the world, and every member
* is sent the world as the step left it. The broadcast reads the world again
* rather than reuse the step's list, so what the step removed (a stair key
* taken, a block's seal laid over) is not sent once more and what it created
* (an ambush, a chained seal's pieces) is sent on its own tick. It returns
* the entities it sent.
*
* An empty field sleeps through the tick, stepping and sending nothing; the
* tick a body is back in it, it wakes with its timers caught up before the
* step, so the first state sent is the caught-up world (FS-JMQ16 §F R23–R25).
**/
func (s *Session) advanceTick(deltaTime float64) ([]*ecs.Entity, error) {
	if s.sleepsThisTick() {
		return nil, nil
	}

	// between ticks: a floor change lands before the tick reads the world
	s.applyRequestedFloorChange()

	// system update steps
	s.step(deltaTime, s.EntityManager.GetAllEntities())

	// broadcast state update to all players
	entities := s.EntityManager.GetAllEntities()
	return entities, s.broadcastFullState(entities)
}

// worldMoveBonus is this world's own move bonus for its delvers, percent: the
// town bonus in the hub, none in a run or a field (FS-TAGWA R16).
func (s *Session) worldMoveBonus() int {
	if s.worldType == types.WorldTypeHub {
		return constants.HubMoveSpeedBonusPercent
	}
	return 0
}

// step advances the simulation one tick. Damage happens in exactly one place on
// it: the CombatSystem, fed by the projectile impacts detected just before it.
//
// It must not be called holding s.mu: the client actions it applies first, and
// the end rule, take the lock themselves.
func (s *Session) step(deltaTime float64, entities []*ecs.Entity) {
	// a roll the last tick spent or stopped is over, and the roll cooldowns
	// count the tick down, before this tick's requests are judged: a delver
	// is untouchable on a roll's last tick, and may act, be hit and walk on
	// the next (FS-7P736 §A R5, R7–R8)
	systems.NewRollSystem().Update(deltaTime, entities)

	// what clients asked for since the last tick lands before anything reads
	// the world, on this goroutine alone
	s.applyIntents()

	// gear: what each delver wears counts from this tick, in every world, and
	// the hub walks its delvers the town bonus faster (FS-TAGWA R16)
	systems.NewGearSystem(s.EntityManager, GearCaps, UniqueEffects, Attributes).WithWorldMoveBonus(s.worldMoveBonus()).Update(deltaTime, entities)

	// drink cooldowns count down, the tick's drinks just applied included
	// (FS-P9G8R §Requirements 9)
	systems.NewPotionSystem(s.EntityManager).Update(deltaTime, entities)

	// book cooldowns and book states count down, the tick's casts included,
	// and a delver whose afloat ends over a pit is set down (FS-X2CMM §A R8, §J R51)
	systems.NewBookSystem(s.EntityManager).Update(deltaTime, entities, s.bookGround())

	// class resources regenerate toward this tick's maxima, before any cast
	// this tick is judged against them (FS-8AY7S §Requirements 5)
	systems.NewResourceSystem(BlessingRegenPercent).Update(deltaTime, entities)

	// a resident a player is talking to stands, the tick's opens and closes
	// just applied, and walks on once the last conversation ends (FS-29KSH §
	// Change: A resident stops while a player talks to them)
	s.holdListeners(deltaTime, entities)

	// residents amble; a run has none, so this is the hub's alone
	if s.worldType == types.WorldTypeHub {
		wanderSys := systems.NewWanderSystem()
		wanderSys.Update(deltaTime, entities)
	}

	// monster AI steers the monsters before anything moves; the hub holds no
	// monsters (FS-77AB6 §Requirements 27)
	if s.hasMonsters() {
		s.monsterAISystem.Update(deltaTime, entities)
	}

	// a run floor's hired allies follow and fight, steered as the monsters
	// are, before anything moves (FS-4EC7Z §C R9)
	if s.worldType == types.WorldTypeRun {
		if allies, ok := s.allyAI(); ok {
			allies.Update(deltaTime, entities)
		}
	}

	// movement, by the world's own rules, fixed as it was built, bounded to
	// the floor the world stands on now (FS-KE075 §B R11)
	s.mu.RLock()
	s.movementSystem.MapWidth, s.movementSystem.MapHeight = s.mapWidth, s.mapHeight
	s.mu.RUnlock()
	s.movementSystem.Update(deltaTime, entities)

	// a dungeon floor's stone blocks take the walk's pushes, the ones left
	// alone drift home, and they slide, over its grid; its plates weigh what
	// then stands on them (FS-5FZ4J §C R17-R19, §D R22)
	if s.worldType == types.WorldTypeRun && s.navGrid != nil {
		drift := systems.BlockDrift{After: BlockDriftAfter, ClearCells: BlockDriftClearCells}
		systems.NewStoneBlockSystem(s.navGrid, drift).Update(deltaTime, entities)
		s.watchSeals(deltaTime, entities)
		// a vault's winch window runs down, and its portcullis drops once
		// the way is clear (FS-9TR4A §C R22-R23)
		s.watchPortcullises(deltaTime, entities)
		// a trap a delver stepped onto fires, its hit queued for this tick's
		// combat (FS-5FZ4J §D R25-R28)
		s.springTraps(deltaTime, entities)
		// what a delver now stands near, a secret door, a trap or a hidden
		// cache their class senses, is seen by the party from this tick
		// (FS-5FZ4J §F R38, §D R30, FS-0CQS4 §B R6)
		systems.NewDetectionSystem(DetectionRadius, hiddenCacheSensing(s.bookCellSize())).Update(entities)
		// and what a witchlight or tracker's eye reaches is revealed, and a
		// hound bays at a shut secret door or a waiting ambush (FS-X2CMM §J R49)
		systems.NewBookRevealSystem(s.bookCellSize()).Update(deltaTime, entities)
	}
	// a field's book works too: a witchlight reveals what it reaches there and
	// a hound's bay clock runs, measured in the dungeon's cell, a field having
	// none of its own (ADR-0118)
	if s.worldType == types.WorldTypeField {
		systems.NewBookRevealSystem(s.bookCellSize()).Update(deltaTime, entities)
	}

	// projectile
	projectileSys := systems.NewProjectileSystem(s.EntityManager, s.playerDamage)
	impacts := projectileSys.Update(deltaTime, entities)
	// a trap's or a seal piece's hits land beside the projectiles', through the
	// one damage path (FS-5FZ4J §C R16, §D R26)
	impacts = append(impacts, s.takeTrapHits()...)

	// only a run has timed opens (FS-MQYEX §Requirements 1). They note the
	// health their delvers take into the combat, so a hit that costs any is
	// known after it (§Requirements 7)
	timedOpens := s.worldType == types.WorldTypeRun
	if timedOpens {
		systems.NewTimedOpenSystem(s.EntityManager).MarkHealth(entities)
	}

	// a book cast notes its caster's health too (FS-X2CMM §D R18)
	s.markCasts(entities)

	// combat
	kills := s.combatSystem.Update(deltaTime, entities, impacts)

	// timed opens count the tick, after its movement and combat and before a
	// kill's heal can hide the combat's hit: each is cancelled, its delver's
	// attack or cast gone off among the causes, or, its time passed, opens its
	// container (FS-MQYEX §Requirements 4–10, 28)
	if timedOpens {
		s.advanceTimedOpens(deltaTime, entities, s.combatSystem.Attackers())
	}
	// and book casts, by the same causes, or complete (FS-X2CMM §D R16–R18)
	s.advanceCasts(deltaTime, entities, s.combatSystem.Attackers())

	// a fountain heals, then poison takes its tick's health, both after the
	// timed opens have judged the tick's hits, so a heal hides none and
	// poison, being none, breaks no timed open; a delver poison brings to 0
	// is eliminated below as by any hit (FS-5FZ4J §G R41, §D R29)
	if s.worldType == types.WorldTypeRun {
		systems.NewFountainSystem(FountainRadius, FountainPercentPerSecond).Update(deltaTime, entities)
		systems.NewPoisonSystem(PoisonPercentPerSecond).Update(deltaTime, entities)
		// a floor's encounter: its NPCs' clocks and dead, and its kind's
		// plea, wave and reward, after the tick's hits (FS-4EC7Z §A-§B)
		s.advanceEncounters(deltaTime, entities)
	}

	// monster death: the slain lie dead from this tick; the hub holds no monsters
	if s.hasMonsters() {
		s.monsterDeathSystem.Update(deltaTime, entities)
		s.publishKills(kills)
		// a field's spawn points, piles, chests and the dev test room's
		// comebacks count the tick, as a waking field counts its sleep
		// (FS-JMQ16 §F R24)
		s.advanceFieldClocks(deltaTime, entities)
	}

	// interaction
	interactionSys := systems.InteractionSystem{}
	interactionSys.Update(entities)

	// elimination: a run records who fell; a field counts the death and stands
	// the fallen back up at its entrance (FS-X2F2H §Requirements 22–24)
	eliminationSys := systems.EliminationSystem{}
	fallen := eliminationSys.Update(deltaTime, entities, s.ID)
	if s.worldType == types.WorldTypeField {
		s.settleFieldDeaths(deltaTime, entities, fallen)
	} else {
		s.recordEliminations(fallen)
	}

	// the delve's contract: settled by its mark's kill, lost with its floor
	// or its taker, else its mark's call, flight and heal and the taker's
	// heading, after the tick's hits and deaths (FS-4EC7Z §E R18-R21)
	if s.worldType == types.WorldTypeRun {
		s.advanceContract(deltaTime, kills)
	}

	// rules
	s.applyEndRule(deltaTime, entities)

	// where everyone ended up, for anyone asking from beside the tick
	s.recordBodies(entities)
	if s.worldType != types.WorldTypeRun {
		s.recordNPCs(entities)
	}
}

// hasMonsters is whether this world ticks the monster systems: the one switch
// for them. A run and a field; never the hub (FS-X2F2H §Requirements 6).
func (s *Session) hasMonsters() bool {
	return s.worldType == types.WorldTypeRun || s.worldType == types.WorldTypeField
}

// queueIntent hands a client action to the tick, which applies it at the start
// of its next step. Safe from any goroutine.
//
// The action runs exactly as the handler would have run from the message
// goroutine, replies and refusals included, only on the tick: so what a client
// is told is unchanged, and it is told once the action has been applied.
func (s *Session) queueIntent(apply func()) {
	s.intentsMu.Lock()
	defer s.intentsMu.Unlock()

	s.intents = append(s.intents, apply)
}

// applyIntents applies every client action queued since the last tick, in the
// order they arrived. A world already shut down applies none: its players are
// on their way out of it, and a reply now would reach them somewhere else.
func (s *Session) applyIntents() {
	s.intentsMu.Lock()
	intents := s.intents
	s.intents = nil
	s.intentsMu.Unlock()

	if len(intents) == 0 {
		return
	}

	s.mu.RLock()
	closed := s.closed
	s.mu.RUnlock()
	if closed {
		return
	}

	// run the state updates, serialized
	for _, apply := range intents {
		apply()
	}
}

// applyEndRule runs the co-op end rule unless the world has been shut down.
// Disconnect cleanup shuts a run down without the rules, closing endSessionCh,
// and a tick already in flight must not then send on it: the panic would take
// every world in the process with it (ADR-0015). Shutdown closes under the
// write lock, so holding the read lock across the send keeps the two apart; the
// send cannot block, since the end is latched and the channel has room for it.
func (s *Session) applyEndRule(deltaTime float64, entities []*ecs.Entity) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if s.closed {
		return
	}

	rulesSys := systems.RulesSystem{}
	rulesSys.Update(deltaTime, entities, s.endSessionCh)
}

// KillConsumer is an in-process reader of a run's kill records (FS-77AB6
// §Requirements 29): experience (FS-BDA7X) and drops (FS-4R9M9) subscribe here.
// Each record reaches each consumer exactly once, synchronously, on the tick that
// made it and on the run's own loop, so a consumer may read and change the world
// without locking. It must not block.
type KillConsumer interface {
	ConsumeKill(record systems.KillRecord)
}

// SubscribeKills adds a consumer of this run's kill records. Subscribe while
// building the session, before its loop starts: the tick reads the list unlocked.
func (s *Session) SubscribeKills(consumer KillConsumer) {
	s.killConsumers = append(s.killConsumers, consumer)
}

// UseFacts has the world publish its facts to outlet, the process's one fact
// outlet (ADR-0122). The host sets it as it builds a run or a field; without
// one, the world publishes nothing. Set under buildMu, as the tick reads it.
func (s *Session) UseFacts(outlet *facts.Outlet) {
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	s.facts = outlet
}

// FactOutlet is the outlet the world publishes its facts to (UseFacts); nil
// for a world that publishes none.
func (s *Session) FactOutlet() *facts.Outlet {
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	return s.facts
}

// publishKills hands this tick's kill records to every consumer, in order.
func (s *Session) publishKills(kills []systems.KillRecord) {
	for _, record := range kills {
		for _, consumer := range s.killConsumers {
			consumer.ConsumeKill(record)
		}
	}
}

/**
* Tracks end game status sent over by the rules system.
**/

func (s *Session) manageEndSession() {
	for endSession := range s.endSessionCh {
		if endSession {
			s.endSession()
		}
	}
}

var Classes = map[string]ClassConfig{
	"warrior": {
		Stats:       components.StatsComponent{Strength: 8, Agility: 4, Intelligence: 2, Vitality: 9},
		Combat:      components.CombatComponent{Attack: 12, Defense: 10, AttackSpeed: 1.0, AttackRange: 1},
		Health:      components.HealthComponent{CurrentHealth: 150, MaxHealth: 150},
		Resource:    components.ResourceComponent{Kind: components.ResourceStamina, Current: 100, Max: 100, RegenPerSecond: 7},
		Ability:     components.AttackDash,
		TreeAbility: components.AttackEarthbreaker,
		Book:        warriorBook,
		Skills:      []components.SkillComponent{{SkillName: "slash", Level: 1}},
		Growth:      ClassGrowth{Strength: 2, Vitality: 2, MaxHealth: 12},
	},
	"mage": {
		Stats:       components.StatsComponent{Strength: 2, Agility: 3, Intelligence: 9, Vitality: 3},
		Combat:      components.CombatComponent{Attack: 15, Defense: 3, AttackSpeed: 0.8, AttackRange: 6},
		Health:      components.HealthComponent{CurrentHealth: 100, MaxHealth: 100},
		Resource:    components.ResourceComponent{Kind: components.ResourceMana, Current: 150, Max: 150, RegenPerSecond: 2},
		Ability:     components.AttackTripleFireball,
		TreeAbility: components.AttackBlink,
		Book:        mageBook,
		Skills:      []components.SkillComponent{{SkillName: "fireball", Level: 1}},
		Growth:      ClassGrowth{Intelligence: 3, MaxHealth: 6, MaxMana: 10},
	},
	"archer": {
		Stats:       components.StatsComponent{Strength: 4, Agility: 8, Intelligence: 3, Vitality: 5},
		Combat:      components.CombatComponent{Attack: 10, Defense: 5, AttackSpeed: 1.5, AttackRange: 8},
		Health:      components.HealthComponent{CurrentHealth: 100, MaxHealth: 100},
		Resource:    components.ResourceComponent{Kind: components.ResourceStamina, Current: 100, Max: 100, RegenPerSecond: 7},
		Ability:     components.AttackShadowShot,
		TreeAbility: components.AttackArrowRain,
		Book:        archerBook,
		Skills:      []components.SkillComponent{{SkillName: "power_shot", Level: 1}},
		Growth:      ClassGrowth{Agility: 3, MaxHealth: 8},
	},
	// FS-MAMHR §Requirements 2.
	"mercenary": {
		Stats:       components.StatsComponent{Strength: 7, Agility: 7, Intelligence: 2, Vitality: 7},
		Combat:      components.CombatComponent{Attack: 12, Defense: 7, AttackSpeed: 1.2, AttackRange: 1},
		Health:      components.HealthComponent{CurrentHealth: 130, MaxHealth: 130},
		Resource:    components.ResourceComponent{Kind: components.ResourceParryCharges, Max: 3},
		Ability:     components.AttackParry,
		TreeAbility: components.AttackSettleTheDebt,
		Book:        mercenaryBook,
		Skills:      []components.SkillComponent{{SkillName: "cut", Level: 1}},
		Growth:      ClassGrowth{Strength: 1, Agility: 2, MaxHealth: 10},
	},
}

// AddPlayer seats the member's character in play in this world, at its level.
// token is the member's own bearer token: their worn gear is loaded as them.
func (s *Session) AddPlayer(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken) uuid.UUID {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.addPlayerLocked(playerID, character, token)
}

/**
* AddPlayerAt seats the member's character in play at (x, y) rather than at the
* world's spawn: a player walking back into the hub from a field is set down at
* that field's gate (FS-X2F2H §Requirements 15). No door check: coming home is
* not arriving. A member already here keeps the body they have.
*
* The body is a new entity, built under the world's lock like any seat, so the
* tick's MovementSystem never sees a half-placed transform; AtGate counts it
* from the next tick on.
**/
func (s *Session) AddPlayerAt(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken, x, y float64) uuid.UUID {
	s.mu.Lock()
	defer s.mu.Unlock()

	if existing, alreadyHere := s.playerIDToEntitiesID[playerID]; alreadyHere {
		return existing
	}

	loadout, bag := s.seatGearLocked(playerID, character, token)
	s.holdToken(playerID, token)
	return s.buildBodyLocked(playerID, character, x, y, loadout, bag)
}

// addPlayerLocked is AddPlayer's body. Callers hold the world's lock, so that
// deciding whether to admit someone and admitting them cannot be split by
// another goroutine slipping between the two
func (s *Session) addPlayerLocked(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken) uuid.UUID {

	// Already here: there is nothing to build. The guard lives with the world
	// rather than with whoever is asking, because overwriting the mapping while
	// leaving the old entity in place gives one delver two bodies, invisible in
	// a run, which discards the whole world, and permanent in the hub, which
	// never does
	if existing, alreadyHere := s.playerIDToEntitiesID[playerID]; alreadyHere {
		return existing
	}

	spawnX, spawnY := s.spawnPoint()

	loadout, bag := s.seatGearLocked(playerID, character, token)
	s.holdToken(playerID, token)
	return s.buildBodyLocked(playerID, character, spawnX, spawnY, loadout, bag)
}

/**
* seatGearLocked loads what the member's character in play brings into this
* world (FS-50MTX R28). A run checks its worn and bag items out of items-service
* under its own session id, so nothing else can touch them while they are in
* play; any other world reads the worn loadout and seats no bag (FS-18Z5F §C
* R13). A nil loadout means it was not loaded: there is no client, or the call
* failed or timed out, and the delver is seated without equipment (R15).
**/
func (s *Session) seatGearLocked(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken) (*pbitems.GetLoadoutWithItemsResponse, []*pbitems.ItemInstance) {
	if s.itemsClient == nil {
		return nil, nil
	}

	// the call runs under the world's lock: a hanging items service must
	// never hold it, so past the deadline the delver is seated without a loadout
	ctx, cancel := context.WithTimeout(context.Background(), loadoutLoadTimeout)
	defer cancel()
	ctx = asMember(ctx, token)

	var (
		loadout *pbitems.GetLoadoutWithItemsResponse
		bag     []*pbitems.ItemInstance
		err     error
	)
	// a room trial reads the worn loadout and checks nothing out: it never
	// settles, so nothing would release it (FS-JKGJF §C R18)
	if s.worldType == types.WorldTypeRun && !s.roomTrial {
		var gear *pbitems.CheckOutRunGearResponse
		gear, err = s.itemsClient.CheckOutRunGear(ctx, &pbitems.CheckOutRunGearRequest{
			MemberId:    playerID.String(),
			RunId:       s.ID.String(),
			CharacterId: types.WireCharacterID(character.ID),
		})
		loadout, bag = gear.GetLoadout(), gear.GetBag()
	} else {
		loadout, err = s.itemsClient.GetLoadoutWithItems(ctx, &pbitems.GetLoadoutWithItemsRequest{
			MemberId:    playerID.String(),
			CharacterId: types.WireCharacterID(character.ID),
		})
	}

	switch {
	case errors.Is(err, context.DeadlineExceeded):
		slog.Warn("Loadout fetch timed out, player spawns with no equipment.",
			"member_id", playerID, "world_type", s.worldType, "timeout", loadoutLoadTimeout, "error", err)
		return nil, nil
	case err != nil || loadout == nil:
		slog.Error("Failed to get loadout, player spawns with no equipment.",
			"member_id", playerID, "world_type", s.worldType, "error", err)
		return nil, nil
	}
	return loadout, bag
}

/**
* buildBodyLocked creates the member's body at (x, y), as their character in
* play, wearing items: the one place a body is built, whichever way it was
* seated. An unknown class is seated as a mage. Seating is the loadout's level
* gate: an item above the character's level is brought in and carried, not
* worn (FS-BDA7X §Requirements 31). The bag follows those carried items, in
* the order given, uncapped (FS-18Z5F §C R17; FS-HRH2J R36). Nil items seats
* the body with no equipment. Callers hold the world's lock and have checked
* the member has no body here.
**/
func (s *Session) buildBodyLocked(playerID uuid.UUID, character types.CharacterInPlay, x, y float64, items *pbitems.GetLoadoutWithItemsResponse, bag []*pbitems.ItemInstance) uuid.UUID {
	className := character.Class
	classCfg, ok := Classes[className]
	if !ok {
		classCfg = Classes["mage"]
		className = "mage"
	}
	level := seatLevel(character.Level)

	carried := []uuid.UUID{}

	// add item entity and return its UUID pointer, or nil when it is carried instead
	rarities := s.lootRarities
	addSlotItem := func(item *pbitems.ItemInstance) *uuid.UUID {
		if item == nil {
			return nil
		}
		config := loadoutItemConfig(item, rarities, s.itemPool)
		id := s.AddItemWithUnLocked(config)
		if !canWear(config.RequiredLevel, level) {
			carried = append(carried, id)
			return nil
		}
		return &id
	}

	var loadout *components.EquipmentConfig
	if items != nil {
		loadout = &components.EquipmentConfig{
			WeaponSlot:  addSlotItem(items.Weapon),
			HeadSlot:    addSlotItem(items.Head),
			ChestSlot:   addSlotItem(items.Chest),
			GlovesSlot:  addSlotItem(items.Gloves),
			LegsSlot:    addSlotItem(items.Legs),
			Ring1Slot:   addSlotItem(items.Ring_1),
			Ring2Slot:   addSlotItem(items.Ring_2),
			Consumable1: addSlotItem(items.Consumable_1),
			Consumable2: addSlotItem(items.Consumable_2),
			Consumable3: addSlotItem(items.Consumable_3),
		}
	}
	for _, item := range bag {
		if item != nil {
			carried = append(carried, s.AddItemWithUnLocked(loadoutItemConfig(item, rarities, s.itemPool)))
		}
	}

	entity := CreatePlayerEntity(s.EntityManager, PlayerConfig{
		MemberID:     playerID,
		CharacterID:  character.ID,
		Level:        level,
		Experience:   character.Experience,
		PassiveRanks: character.PassiveRanks,
		Race:         character.Race,
		Gender:       character.Gender,
		Appearance:   character.Appearance,
		Username:     character.Name,
		X:            x,
		Y:            y,
		Class:        withRaceBonus(classAtLevel(classCfg, level), character.RaceBonus),
		ClassName:    className,
		ItemName:     "Health Potion",
		ItemQuantity: 3,

		ItemIDList:    carried,
		Escape:        false,
		PlayerLoadout: loadout,
		// no loadout here means it was never read, not that none is stored
		LoadoutUnknown: loadout == nil,
	})

	s.playerIDToEntitiesID[playerID] = entity.ID
	s.playerEntityIDToPlayerID[entity.ID] = playerID
	return entity.ID
}

// add player to pending connection map, when handed off by their own game servber instance (i.e. Pod)
// they will reconnect to host pod via the handoff and land in this map, waiting for connection
func (s *Session) AddPlayersToPendingConnection(players []*types.Player) {
	s.mu.Lock()
	defer s.mu.Unlock()

	for _, player := range players {
		s.playersPendingConnection[player.ID] = player
	}
}

// HandoffSeat is where a handoff connection for a member stands in a run.
type HandoffSeat int

const (
	// HandoffSeatNone: the run neither expects the member nor seats them
	HandoffSeatNone HandoffSeat = iota
	// HandoffSeatExpected: the member's seat waits for them
	HandoffSeatExpected
	// HandoffSeatTaken: the member already has a body here
	HandoffSeatTaken
)

/**
* HandoffSeatOf reads, under the lock, whether the member is expected here or
* already seated, so a handoff connection is decided before its gear is checked
* out: a stale or expired handoff must not re-tag live gear into a run that then
* refuses it (FS-18Z5F §C R13). SeatArrival checks again under its own lock.
*
* An expected member also gets the character they queued with, off the same
* pending entry SeatArrival seats from: the checkout runs before the seating and
* takes it from here (FS-50MTX R29). Any other seat has no character.
**/
func (s *Session) HandoffSeatOf(memberID uuid.UUID) (HandoffSeat, types.CharacterInPlay) {
	s.mu.RLock()
	defer s.mu.RUnlock()

	if _, seated := s.playerIDToEntitiesID[memberID]; seated {
		return HandoffSeatTaken, types.CharacterInPlay{}
	}
	if pending, expected := s.playersPendingConnection[memberID]; expected {
		return HandoffSeatExpected, pending.Character
	}
	return HandoffSeatNone, types.CharacterInPlay{}
}

// add a player connecting in from a handoff, "seat them", wearing and carrying
// the gear checked out for this run (FS-18Z5F §C R13)
// the method that holds the loc
func (s *Session) SeatArrival(player *types.Player, gear *pbitems.CheckOutRunGearResponse) (types.CharacterInPlay, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	return s.seatPlayerLocked(player, gear)
}

// private NON locked seating of a player thats connecting in from a handoff (another pod)
func (s *Session) seatPlayerLocked(player *types.Player, gear *pbitems.CheckOutRunGearResponse) (types.CharacterInPlay, error) {
	// check if part of the pending handoff players
	pending, ok := s.playersPendingConnection[player.ID]
	if !ok {
		return types.CharacterInPlay{}, fmt.Errorf("seat player %s: not expected: %w", player.ID, ErrNoSeat)
	}

	if _, alreadyHere := s.playerIDToEntitiesID[player.ID]; alreadyHere {
		return types.CharacterInPlay{}, fmt.Errorf("seat player %s: already seated: %w", player.ID, ErrNoSeat)
	}

	// the character is the one they queued with, carried by the match onto the
	// pending entry, never the one on the connecting player
	character := pending.Character

	// class should exist, but validate
	if character.Class == "" {
		slog.Error("character for player doesn't exist but made it to seatPlayerLocked", "player_id", player.ID)
		return types.CharacterInPlay{}, fmt.Errorf("seat player %s: no class: %w", player.ID, ErrCharacterNotSeatable)
	}

	if _, ok := Classes[character.Class]; !ok {
		slog.Error("class for player doesn't have a matching class made it to seatPlayerLocked", "player_id", player.ID)
		return types.CharacterInPlay{}, fmt.Errorf("seat player %s: unknown class %q: %w", player.ID, character.Class, ErrCharacterNotSeatable)
	}

	spawnX, spawnY, ok := s.takeArrivalSlotLocked()
	if !ok {
		spawnX, spawnY = s.spawnPoint()
	}

	// No loadout seats the player with no equipment, as a failed fetch does in
	// addPlayerLocked
	if gear.GetLoadout() == nil {
		slog.Warn("No loadout for handoff arrival, player spawns with no equipment.", "player_id", player.ID)
	}
	s.buildBodyLocked(player.ID, character, spawnX, spawnY, gear.GetLoadout(), gear.GetBag())
	s.holdToken(player.ID, player.Token)

	// remove them from the pending list
	delete(s.playersPendingConnection, player.ID)

	// returned so the host's record of the player holds the character seated,
	// which the return to the HUB reads
	return character, nil
}

/**
* releaseUnclaimedSeats releases, once now is past the seat deadline, every
* seat no handoff player claimed: they are no longer expected, so a later
* handoff connection for them is refused (FS-K2HKP R24–R25). A run nobody was
* seated in is then shut down the way a run its last delver left is: removed
* from the host and its loops stopped (R26). Reports whether it shut the run
* down. The hub expects nobody and never ends.
*
* The host is told whose seats were released, before an unreached run is
* removed from it (FS-988SM R7).
*
* Called from the tick, not holding mu: the pending set is read and changed
* under it, beside the connection goroutines seating arrivals, and Shutdown
* takes it itself.
**/
func (s *Session) releaseUnclaimedSeats(now time.Time) bool {
	if s.seatsReleased || now.Before(s.seatDeadline) {
		return false
	}
	s.seatsReleased = true

	if s.worldType != types.WorldTypeRun {
		return false
	}

	s.mu.Lock()
	released := make([]uuid.UUID, 0, len(s.playersPendingConnection))
	for memberID := range s.playersPendingConnection {
		released = append(released, memberID)
	}
	clear(s.playersPendingConnection)
	seated := len(s.playerIDToEntitiesID)
	s.mu.Unlock()

	if len(released) > 0 {
		slog.Info("Released unclaimed seats", "session_id", s.ID, "released", len(released), "seated", seated)
		s.sessionCloser.SeatsReleased(s.ID, released)
	}

	if seated > 0 {
		return false
	}

	slog.Info("Nobody reached the run before its seats were released, shutting down", "session_id", s.ID)

	if err := s.sessionCloser.CloseSession(s.ID); err != nil {
		slog.Warn("Could not remove an unreached run from the host", "session_id", s.ID, "error", err)
	}
	s.Shutdown()

	return true
}

// Ended reports whether the world has been shut down.
func (s *Session) Ended() bool {
	s.mu.RLock()
	defer s.mu.RUnlock()

	return s.closed
}

func (s *Session) RemovePlayer(userID string) {
	playerID, err := uuid.Parse(userID)
	if err != nil {
		slog.Error("RemovePlayer: Invalid userID", "userID", userID, "error", err)
		return
	}

	s.mu.Lock()
	// a run member removed while still unsettled (an in-play drop whose grace
	// ran out, a normal close in play) is settled as a death before their body
	// goes (FS-GV8WN §A R1–R2). While the tick runs, both happen on it: the
	// body is still in play, so the tick may be writing it (experience, a hit)
	// and must be the only reader. Until then they are still seated, so a run
	// emptied by this removal ends through its end rule, swept (R14).
	if s.needsSettlingLocked(playerID) && s.isRunning {
		s.mu.Unlock()
		s.queueIntent(func() {
			s.settleDeath(playerID)
			s.mu.Lock()
			defer s.mu.Unlock()
			s.removePlayerLocked(playerID)
		})
		return
	}
	defer s.mu.Unlock()

	// no tick runs, so nothing races the read
	settlement, record, settled := s.takeSettlementLocked(playerID, safeItems)
	s.removePlayerLocked(playerID)
	if settled {
		// handed off once the lock is released below
		defer s.handOff(settlement, record)
	}
}

// removePlayerLocked is RemovePlayer's body. Callers hold the world's lock.
func (s *Session) removePlayerLocked(playerID uuid.UUID) {
	// playerIDToEntitiesID is the one keyed by player; playerEntityIDToPlayerID
	// goes the other way. Reading the wrong one here meant this always missed
	// and returned, so nobody was ever removed from a world.
	entityID, exists := s.playerIDToEntitiesID[playerID]
	if !exists {
		slog.Warn("RemovePlayer: playerID not found in session", "playerID", playerID)
		return
	}
	s.EntityManager.RemoveEntity(entityID)
	// their own copies of personal containers go with them, with what they
	// still hold (FS-RSRDG §Change: Tomb loot 2026-12-06 TL8)
	s.dropOwnCopies(playerID)
	// their hound goes with them: it never follows a body out of its world
	// (FS-X2CMM §Change: Owner review 2026-12-06 OR4)
	systems.SendAwayHoundOf(s.EntityManager, entityID)

	delete(s.playerIDToEntitiesID, playerID)
	delete(s.playerEntityIDToPlayerID, entityID)
	s.tokens.forget(playerID)
	slog.Info("Removed player from session", "playerID", playerID, "sessionID", s.ID)
}

func (s *Session) AddDoor(x, y, width, height float64) uuid.UUID {
	doorConfig := DoorConfig{
		X:      x,
		Y:      y,
		Width:  width,
		Height: height,
	}

	entity := CreateDoorEntity(s.EntityManager, doorConfig)
	return entity.ID
}

func (s *Session) AddContainer(x, y float64, kind components.ContainerKind) uuid.UUID {
	s.mu.Lock()
	defer s.mu.Unlock()

	ContainerConfig := ContainerConfig{
		X:    x,
		Y:    y,
		Kind: kind,
	}
	itemIDList := make([]uuid.UUID, 0)

	entity := CreateContainerEntity(s.EntityManager, ContainerConfig, itemIDList)
	return entity.ID
}

func (s *Session) AddBuilding(bx, by, bw, bh, wallThickness, doorWidth float64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	houseID := uuid.New()
	doorOffset := (bw - doorWidth) / 2

	walls := []WallConfig{
		// 上牆
		{X: bx, Y: by, Width: bw, Height: wallThickness},
		// 左牆
		{X: bx, Y: by, Width: wallThickness, Height: bh},
		// 右牆
		{X: bx + bw - wallThickness, Y: by, Width: wallThickness, Height: bh},
		// 下左段
		{X: bx, Y: by + bh - wallThickness, Width: doorOffset, Height: wallThickness},
		// 下右段
		{X: bx + doorOffset + doorWidth, Y: by + bh - wallThickness, Width: doorOffset, Height: wallThickness},
	}

	for _, wallConfig := range walls {
		CreateWallEntity(s.EntityManager, wallConfig, houseID)
	}

	// 門（下牆缺口處，比牆壁薄）
	doorX := bx + doorOffset
	doorY := by + bh - wallThickness
	s.AddDoor(doorX, doorY, doorWidth, wallThickness)
}

// spawnPoint is where an arriving player is placed.
//
// The hub has a front door: everyone enters and returns to the same place, so
// the world has somewhere to gather (FS-29KSH §Requirements 22). In a run this
// is only where a delver waits while the floor is built: building a floor sets
// the whole party down together (gatherParty). A delver who joins a run whose
// floor already stands keeps this point until the next climb regroups them
// (a known gap). It stays inside the run's own map, not a hardcoded one, so a
// world of any size places players inside itself; on a dungeon floor, mostly
// rock, it is a walkable spot in the start room. Callers hold the world's lock.
func (s *Session) spawnPoint() (x, y float64) {
	if s.worldType == types.WorldTypeHub {
		return constants.HubSpawnX, constants.HubSpawnY
	}

	// a dungeon floor is mostly rock: an arrival with no kept slot stands on
	// the start room's walkable cells, as the party does (FS-KE075 §B R13, R16)
	if s.dungeon != nil {
		return s.dungeon.startSpot(sharedLootRand{})
	}

	return constants.PlayerRadius + rand.Float64()*(s.mapWidth-2*constants.PlayerRadius),
		constants.PlayerRadius + rand.Float64()*(s.mapHeight-2*constants.PlayerRadius)
}

// ErrWorldFull is returned when a world will hold no more.
var ErrWorldFull = errors.New("this world is full")

/**
* Admits a player, if the world has room for them.
*
* The capacity check and the admission happen under the world's own lock, in one
* step. Checking for room and then taking it separately lets a crowd reaching for
* the last place each see it free — and putting that check in a caller means the
* next caller has to remember it, which is how the no-double-body guard came to
* be missing from ReturnPlayersToHub.
*
* Only the hub has a door policy. A run's roster is matchmaking's decision, and
* a player coming home from one is not arriving, so ReturnPlayersToHub adds them
* directly rather than asking.
**/
func (s *Session) Admit(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken) error {
	return s.AdmitPast(playerID, character, token, 0)
}

// AdmitPast is Admit with the hub's cap raised by margin: a member joining their party's leader
// in this hub is let in up to one full party past it (FS-NCC9J R18, R20, amended).
func (s *Session) AdmitPast(playerID uuid.UUID, character types.CharacterInPlay, token types.BearerToken, margin int) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if seated, alreadyHere := s.seatedCharacterLocked(playerID); alreadyHere && seated != character.ID {
		// Another character: the HUB re-seats the member as it, a run keeps
		// the one it was entered with (FS-BDA7X §Requirements 5, 7)
		if s.worldType != types.WorldTypeHub {
			return fmt.Errorf("%w: %s", ErrCharacterSwitchMidRun, s.ID)
		}
		s.removePlayerLocked(playerID)
	}

	if _, alreadyHere := s.playerIDToEntitiesID[playerID]; !alreadyHere {
		if s.worldType == types.WorldTypeHub && len(s.playerIDToEntitiesID) >= constants.HubOccupancyCap+margin {
			return fmt.Errorf("%w: %s", ErrWorldFull, s.ID)
		}
	}

	s.addPlayerLocked(playerID, character, token)

	return nil
}

// seatedCharacterLocked is the id of the character the member's body here was
// seated as, and whether they have a body here at all. Callers hold the lock.
func (s *Session) seatedCharacterLocked(playerID uuid.UUID) (uuid.UUID, bool) {
	entityID, exists := s.playerIDToEntitiesID[playerID]
	if !exists {
		return uuid.Nil, false
	}

	entity, exists := s.EntityManager.GetEntity(entityID)
	if !exists {
		return uuid.Nil, true
	}
	pc, ok := entity.GetComponent(ecs.ComponentTypePlayer)
	if !ok {
		return uuid.Nil, true
	}

	return pc.(*components.PlayerComponent).CharacterID, true
}

/**
* RaisePassiveRanks raises the passive tree ranks the member's HUB world body
* holds to ranks, by the higher rank per node, so answers landing out of order
* never lower one, and recomputes the body's passive bonus from them at once
* (FS-8RZ51 R20, R27). Only the body of characterID is raised: a body seated as
* another character since the spend began keeps its own. A field or a run
* refuses: its body sees a spend from its next seating (R24, ADR-0082).
* Reports whether a body took them. The component is replaced, never written,
* so a frame already holding the old ranks stays whole. A raise that takes the
* body from no specialization to one is the pick: its one-off changes run,
* once, after the bonus (FS-E1ZDG §B R8).
**/
func (s *Session) RaisePassiveRanks(playerID, characterID uuid.UUID, ranks passivetree.Ranks) bool {
	if s.worldType != types.WorldTypeHub {
		return false
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	seatedAs, here := s.seatedCharacterLocked(playerID)
	if !here || seatedAs != characterID {
		return false
	}
	entity, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return false
	}
	before := systems.Specialization(entity)
	entity.AddComponent(components.NewPassiveRanksComponent(passivetree.Higher(systems.PassiveRanks(entity), ranks)))
	systems.ApplyPassiveBonus(entity)
	if spec := systems.Specialization(entity); before == "" && spec != "" {
		s.specializationGained(entity, spec)
	}
	return true
}

/**
* ReplacePassiveRanks sets the passive tree ranks the member's HUB world body
* holds to ranks, replacing them, never merging, and recomputes the body's
* passive bonus from them at once (FS-8RZ51 §Change: A reset at the Confessor
* U26): a reset takes ranks away, which a merge by the higher rank would keep.
* Every maximum the tree added falls with them, its current capped at the new
* maximum and never lowered further. Only the body of characterID is set, in
* the HUB world alone (R24). Reports whether a body took them. A body that
* stops being its specialization has the pick's one-off changes undone; one
* that becomes another has them run.
**/
func (s *Session) ReplacePassiveRanks(playerID, characterID uuid.UUID, ranks passivetree.Ranks) bool {
	if s.worldType != types.WorldTypeHub {
		return false
	}

	s.mu.Lock()
	defer s.mu.Unlock()

	seatedAs, here := s.seatedCharacterLocked(playerID)
	if !here || seatedAs != characterID {
		return false
	}
	entity, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return false
	}
	before := systems.Specialization(entity)
	entity.AddComponent(components.NewPassiveRanksComponent(maps.Clone(ranks)))
	systems.ApplyPassiveBonus(entity)
	if spec := systems.Specialization(entity); spec != before {
		if before != "" {
			lostSpecialization(entity, before)
		}
		if spec != "" {
			s.specializationGained(entity, spec)
		}
	}
	return true
}

/**
* SeatedTree is the passive ranks and the level of the member's body seated
* here as characterID, read together as the frame reads them
* (systems.PassiveRanks, systems.Level): the ranks are what the frame shows a
* reset's price for, the level is for the reset's log line alone. seated false
* when no body of that character is here. The ranks are the body's own map,
* never written in place. FS-8RZ51 §Change: Reset price by points spent P4.
**/
func (s *Session) SeatedTree(playerID, characterID uuid.UUID) (ranks passivetree.Ranks, level int, seated bool) {
	s.mu.Lock()
	defer s.mu.Unlock()

	seatedAs, here := s.seatedCharacterLocked(playerID)
	if !here || seatedAs != characterID {
		return nil, 0, false
	}
	entity, ok := s.EntityManager.GetEntity(s.playerIDToEntitiesID[playerID])
	if !ok {
		return nil, 0, false
	}
	return systems.PassiveRanks(entity), systems.Level(entity), true
}

// ErrSafeZone is returned when a world refuses combat.
var ErrSafeZone = errors.New("this world is a safe zone")

// combatAllowed refuses to record an attack intent in a world that does not
// permit one.
//
// The refusal sits here rather than in the systems because this is the only place
// an attack is armed: the CombatSystem, which the hub ticks exactly as a run
// does, resolves only the intents handleAttack and handleCastSkill record.
// Turning the action away is also more honest than accepting it and ignoring the
// intent afterwards. FS-29KSH §Requirements 6.
func (s *Session) combatAllowed() error {
	if s.worldType == types.WorldTypeHub {
		return fmt.Errorf("%w: %s", ErrSafeZone, s.ID)
	}

	return nil
}

// HasPlayer reports whether this world holds an entity for the player.
func (s *Session) HasPlayer(playerID uuid.UUID) bool {
	s.mu.RLock()
	defer s.mu.RUnlock()

	_, exists := s.playerIDToEntitiesID[playerID]

	return exists
}

// Resolved reports whether the member has a body here that is out of play:
// dead, escaped or left behind (FS-77AB6 §Requirements 17). A member with no
// body here is not resolved; they are simply not here.
func (s *Session) Resolved(playerID uuid.UUID) bool {
	s.mu.RLock()
	entityID, here := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()
	if !here {
		return false
	}
	entity, ok := s.EntityManager.GetEntity(entityID)
	return ok && !systems.InPlay(entity)
}

// Depart lets a resolved delver leave this run early, dead or escaped
// (FS-QPDKN §Requirements 13, 14, 18; FS-GV8WN §F R16). Each is settled the
// moment they resolved, so nothing is left to wait for. Their body stays and
// they are dropped from the run's recipients (R21). Refused while they are
// still in play.
func (s *Session) Depart(playerID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	if err := s.outOfPlayLocked(playerID); err != nil {
		return fmt.Errorf("depart %s: %w", playerID, err)
	}

	s.departed[playerID] = struct{}{}
	return nil
}

// outOfPlayLocked refuses a member with no body here, and one still in play;
// anyone else is resolved here (dead, escaped or left behind). Callers hold at
// least the read lock.
func (s *Session) outOfPlayLocked(playerID uuid.UUID) error {
	entityID, here := s.playerIDToEntitiesID[playerID]
	if !here {
		return ErrNotInThisWorld
	}
	entity, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return ErrNotInThisWorld
	}
	if systems.InPlay(entity) {
		return ErrStillInPlay
	}
	return nil
}

// Fall is a delver in play choosing to die where they stand (FS-9K8EZ
// §Requirements 10, 11). Their health goes to zero and nothing else happens
// here: the next tick's elimination, the end rule, end_game and the settlement
// treat it as the death it is. Refused for anyone already out of the delve.
func (s *Session) Fall(playerID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	entityID, here := s.playerIDToEntitiesID[playerID]
	if !here {
		return fmt.Errorf("fall %s: %w", playerID, ErrNotInThisWorld)
	}
	entity, ok := s.EntityManager.GetEntity(entityID)
	if !ok {
		return fmt.Errorf("fall %s: %w", playerID, ErrNotInThisWorld)
	}
	if !systems.InPlay(entity) {
		return fmt.Errorf("fall %s: %w", playerID, ErrAlreadyResolved)
	}

	hc, _ := entity.GetComponent(ecs.ComponentTypeHealth)
	health := *hc.(*components.HealthComponent)
	health.CurrentHealth = 0
	entity.AddComponent(&health)

	return nil
}

// recipientsLocked is who the run still speaks to: every member with a body
// here who has not left early. Callers hold at least the read lock.
func (s *Session) recipientsLocked() []uuid.UUID {
	recipients := make([]uuid.UUID, 0, len(s.playerIDToEntitiesID))
	for playerID := range s.playerIDToEntitiesID {
		if _, left := s.departed[playerID]; left {
			continue
		}
		recipients = append(recipients, playerID)
	}
	return recipients
}

// WorldType is the kind of world this session runs.
func (s *Session) WorldType() types.WorldType {
	return s.worldType
}

func (s *Session) AddEscape(x, y float64) uuid.UUID {
	s.mu.Lock()
	defer s.mu.Unlock()

	Config := EscapeConfig{
		X: x,
		Y: y,
	}
	entity := CreateEscapeDoorEntity(s.EntityManager, Config)
	return entity.ID
}

func (s *Session) Shutdown() {
	s.mu.Lock()

	if !s.isRunning {
		s.mu.Unlock()
		return
	}

	// a second Shutdown is a no-op: endSession is reachable from the rules and
	// from the last delver's disconnect cleanup (FS-QG1HR D5)
	s.isRunning = false
	s.closed = true

	// clean up channels
	close(s.stopChan)
	close(s.MessageCh)
	close(s.endSessionCh)

	s.mu.Unlock()

	// a paid purchase no tick will now apply is logged for support
	// (FS-9JV5K §B R11)
	s.purchases.close(s.ID)
}

/**
* GetPlayerIDs returns all player IDs in this session
**/
func (s *Session) GetPlayerIDs() []uuid.UUID {
	s.mu.RLock()
	defer s.mu.RUnlock()

	playerIDs := make([]uuid.UUID, 0, len(s.playerIDToEntitiesID))
	for playerID := range s.playerIDToEntitiesID {
		playerIDs = append(playerIDs, playerID)
	}
	return playerIDs
}

/**
* Broadcasts the current game state, after serialization, to all the players in the
* session. Each player receives a personalized view with their player state separated.
**/
func (s *Session) broadcastFullState(entities []*ecs.Entity) error {
	ctx := context.Background()
	backendState, err := s.stateSerializer.SerializeBackendState(ctx, s.ID, s.worldType, entities)
	if err != nil {
		slog.Error("Failed to serialize state", "error", err)
		return err
	}

	// The recipients are read under the lock and the serialization done outside
	// it: Admit, RemovePlayer and a run's return to the hub write this map on
	// other goroutines (FS-QG1HR D2, race A). A recipient's state shares no
	// memory the next tick's serialization writes (race B, closed in the
	// serializer's pool reset), and on a dungeon floor carries only what lies
	// within its interest (FS-KE075 §G).
	s.mu.RLock()
	recipients := s.recipientsLocked()
	s.mu.RUnlock()

	clientStates := make(map[uuid.UUID]*types.ClientGameState, len(recipients))
	for _, playerID := range recipients {
		clientStates[playerID] = s.stateSerializer.FormatStateToClientState(backendState, playerID)
	}

	s.stateSerializer.PutBackendState(backendState)

	for playerID, clientState := range clientStates {
		go func(pID uuid.UUID, cState *types.ClientGameState) {
			if err := s.sender.SendStateToPlayer(pID, cState); err != nil {
				s.droppedFrames.Add(1)
			}
		}(playerID, clientState)
	}

	return nil
}

/**
* --- State Updates Handlers ---
**/

/**
* updates the movement component transform based on the input provided
* by the client.
**/
func (s *Session) handleMove(playerID uuid.UUID, vx, vy float64) error {
	if err := s.delverInPlay(playerID); err != nil {
		return fmt.Errorf("move: %w", err)
	}

	s.mu.RLock()
	// get specific player entity
	playerEntityID, ok := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()

	if !ok {
		slog.Error("PlayerEntityID doesn't exist", "playerID", playerID)
		return fmt.Errorf("PlayerEntityID doesn't exist for playerID: %s", playerID)
	}

	playerEntity, ok := s.EntityManager.GetEntity(playerEntityID)

	if !ok {
		slog.Error("PlayerEntity doesn't exist", "playerEntityID", playerEntityID, "playerID", playerID)
		return fmt.Errorf("Player entity doesn't exist for id %s", playerID)
	}

	playerVelocityComponent, ok := playerEntity.GetComponent(ecs.ComponentTypeVelocity)

	if !ok {
		slog.Error("Player's Velocity Component doesn't exist", "entityID", playerEntity.ID)
		return fmt.Errorf("Players Velocity Component doesn't exist for entity ID: %s", playerEntity.ID)
	}

	component := playerVelocityComponent.(*components.VelocityComponent)

	// update velocity values
	component.VX, component.VY = unitIntent(vx, vy)

	return nil
}

// unitIntent is a move intent no longer than one, so no input walks faster
// than the delver's speed: two keys held (vx and vy of ±1 both) walk a
// diagonal at that speed, not √2 of it, and a longer intent is cut to length.
// A shorter one is kept as sent.
func unitIntent(vx, vy float64) (float64, float64) {
	length := math.Hypot(vx, vy)
	if length <= 1 {
		return vx, vy
	}
	return vx / length, vy / length
}

// interactRefusedQuietly is whether an interact's error is play, not a fault,
// and is logged quietly: a stale bag check refused into a full bag (FS-HRH2J
// R37), a guarded chest (FS-KE075 §J R60), a secret door the party has not
// detected (FS-5FZ4J §F R38), a talk to a dead encounter NPC (FS-4EC7Z §A
// R4), a take of currency already taken (FS-T60CR §B R8).
func interactRefusedQuietly(err error) bool {
	return errors.Is(err, ErrBagFull) || errors.Is(err, ErrContainerGuarded) || errors.Is(err, ErrUndetected) ||
		errors.Is(err, ErrEncounterNPCDead) || errors.Is(err, ErrCurrencyNotHeld) || errors.Is(err, ErrLootUnavailable) || errors.Is(err, ErrNotYourLoot)
}

// interactOrTake is an interact on the target: a take of the currency part it
// names from the container (FS-T60CR §B R8), or, naming none, the interact
// it always was, carrying the bag item it names for an offering at the Altar
// of Transferring Light (FS-544VP §B R10; uuid.Nil names none).
func (s *Session) interactOrTake(playerID, targetEntityID uuid.UUID, currency types.CurrencyPart, itemID uuid.UUID) error {
	if currency != "" {
		return s.takeCurrency(playerID, targetEntityID, currency)
	}
	return s.handleInteractNaming(playerID, targetEntityID, itemID)
}

/**
* handles player interacting with x object with target entity id.
**/
func (s *Session) handleInteract(playerID uuid.UUID, targetEntityID uuid.UUID) error {
	return s.handleInteractNaming(playerID, targetEntityID, uuid.Nil)
}

// handleInteractNaming is the delver's interact on the target, naming the bag
// item itemID an offering sends home (FS-544VP §B R10); every other target
// reads no item.
func (s *Session) handleInteractNaming(playerID, targetEntityID, itemID uuid.UUID) error {
	// a rolling delver's interact is dropped, unanswered (FS-7P736 §A R8)
	if s.rolling(playerID) {
		return nil
	}
	return s.interactFrom(playerID, targetEntityID, nil, itemID)
}

/**
* interactFrom is the delver's interact on the target with its reach measured
* from `from` in place of their body: Far Hand's, from a point beside the
* target (FS-X2CMM §J R50, class_book_far_hand.go). With from nil it is the
* delver's own interact, reached from where they stand. Everything else (the
* holds, the branch the target takes, a timed open's staying put) is the
* delver's as ever. itemID is the bag item an offering at the Altar of
* Transferring Light names (FS-544VP §B R10), uuid.Nil for none.
**/
func (s *Session) interactFrom(playerID uuid.UUID, targetEntityID uuid.UUID, from *components.TransformComponent, itemID uuid.UUID) error {
	if err := s.delverInPlay(playerID); err != nil {
		return fmt.Errorf("interact: %w", err)
	}

	targetEntity, hasEntity := s.EntityManager.GetEntity(targetEntityID)

	slog.Debug("Entity being interacted on in handleInteract.",
		"player_id", playerID,
		"target_entity_id", targetEntityID)

	if !hasEntity {
		slog.Error("Failed to retrieve target entity", "targetEntityID", targetEntityID)
		return ErrEntityNotFound
	}
	// what the party has not detected is no target, an E press's or Far
	// Hand's: the client has no id for it, and one sent anyway is not found
	// (FS-5FZ4J §F R38, FS-0CQS4 §B R10); nor is what a shut barrier
	// conceals (FS-36KZS §C R21)
	if !detected(targetEntity) || targetEntity.HasComponent(ecs.ComponentTypeConcealed) {
		return ErrUndetected
	}

	// an archer's draught is drunk, and gone (FS-X2CMM §E R27)
	if systems.IsDraught(targetEntity) {
		return s.drinkDraught(playerID, targetEntity)
	}

	// the way out escapes the delver; it takes no hold below, so several may
	// step through on one tick (FS-R82P4 §C R10, R15)
	if targetEntity.HasComponent(ecs.ComponentTypeWayOut) {
		return s.stepThroughWayOut(playerID, targetEntity, from)
	}

	// a reach for a run's shut chest or sack starts a timed open, and several
	// delvers may have one on the same container: it neither checks nor takes
	// the per-container hold below, or a second delver's reach would be
	// dropped without a reply (FS-MQYEX §Requirements 15)
	startsTimedOpen := s.opensThroughTimedOpen(targetEntity)

	// rate limiting cache
	exists := false
	if !startsTimedOpen {
		s.mu.Lock() // hold lock to prevent check then act races here
		// check
		_, exists = s.containerInteractedCache[targetEntityID]
		if exists {
			s.mu.Unlock()
			slog.Debug("Container entity still cached, not available for interaction", "targetEntityID", targetEntityID)
			return fmt.Errorf("container targeted entityID %s was still cached and not available to be interacted", targetEntityID)
		} else {
			// act
			s.containerInteractedCache[targetEntityID] = true
		}
		// release lock after act
		s.mu.Unlock()
	}

	// a refused interaction must never keep the target reserved, or one bad
	// click locks it for every delver for the rest of the run. Every exit
	// releases it here unless a successful branch handed the release off to its
	// own short cooldown timer (or to pickUpItem). The stairs keep no cooldown:
	// one climb is guaranteed by the floor change request, so they never hand off.
	// A reach that starts a timed open took no hold, and releases none.
	releaseHandedOff := false
	defer func() {
		if releaseHandedOff || startsTimedOpen {
			return
		}
		s.mu.Lock()
		delete(s.containerInteractedCache, targetEntityID)
		s.mu.Unlock()
	}()

	_, isStairs := targetEntity.GetComponent(ecs.ComponentTypeStairs)

	// get that entity's type and decide on the effect
	_, isDoorEntity := targetEntity.GetComponent(ecs.ComponentTypeDoor)
	_, isContainerEntity := targetEntity.GetComponent(ecs.ComponentTypeContainer)
	_, isItemEntity := targetEntity.GetComponent(ecs.ComponentTypeItem)
	switchComp, isSwitch := targetEntity.GetComponent(ecs.ComponentTypeSwitch)
	_, isEscapeDoor := targetEntity.GetComponent(ecs.ComponentTypeEscapeDoor)
	// a tome run's tome and altar (FS-3103M §D, §F)
	isTome := targetEntity.HasComponent(ecs.ComponentTypeTome)
	isAltar := targetEntity.HasComponent(ecs.ComponentTypeAltar)
	// the hallowed altar, never the Altar of Consecration (FS-5FZ4J §G R43)
	isHallowedAltar := targetEntity.HasComponent(ecs.ComponentTypeHallowedAltar)
	// the Altar of Transferring Light, where a find is sent home (FS-544VP §B)
	isTransferAltar := targetEntity.HasComponent(ecs.ComponentTypeTransferAltar)
	// a sealed floor's barriers and seal pieces (FS-5FZ4J §B, §C); a barrier
	// is a door to the walk, never one a delver toggles
	isBarrier := targetEntity.HasComponent(ecs.ComponentTypeBarrier)
	isSealPiece := targetEntity.HasComponent(ecs.ComponentTypeSealPiece)
	// a mural or a lore shrine, read, part of no seal (FS-5FZ4J §C R15, §F R39)
	isLorePiece := targetEntity.HasComponent(ecs.ComponentTypeLorePiece)
	// an encounter NPC, talked to (FS-4EC7Z §A R4)
	isEncounterNPC := targetEntity.HasComponent(ecs.ComponentTypeEncounterNPC)
	// the Captives' cage and its key (FS-4EC7Z §D R13)
	isCage := targetEntity.HasComponent(ecs.ComponentTypeCage)
	isCageKey := targetEntity.HasComponent(ecs.ComponentTypeCageKey)
	// a challenge room's piece: the reliquary's key, the vault's winch
	// (FS-9TR4A §B R14, §C R22)
	isChallengePiece := targetEntity.HasComponent(ecs.ComponentTypeChallengePiece)

	if !isDoorEntity && !isContainerEntity && !isSwitch && !isEscapeDoor && !isItemEntity && !isStairs && !isTome && !isAltar && !isHallowedAltar && !isTransferAltar && !isBarrier && !isSealPiece && !isLorePiece && !isEncounterNPC && !isCage && !isCageKey && !isChallengePiece {
		slog.Debug("Entity type did not match any interactable entity", "targetEntityID", targetEntityID)
		return fmt.Errorf("entity type did not match any interactable entity")
	}

	// --- player entity ---

	// establish player's position
	s.mu.RLock()
	playerEntityID := s.playerIDToEntitiesID[playerID]
	// exit early if cached
	_, exists = s.playerInteractedCache[playerEntityID]
	s.mu.RUnlock()

	if exists {
		slog.Debug("Player interacted too soon", "playerEntityID", playerEntityID)
		return fmt.Errorf("player interacted too soon with playerEntityID %s", playerEntityID)
	}

	playerEntity, hasPlayerEntity := s.EntityManager.GetEntity(playerEntityID)

	if !hasPlayerEntity {
		slog.Error("Failed to retrieve target player entity", "playerEntityID", playerEntityID)

		return fmt.Errorf("Error when attempting to retrieve target player entity with entityID %s", targetEntityID)
	}

	playerTransformComponent, hasTransform := playerEntity.GetComponent(ecs.ComponentTypeTransform)

	if !hasTransform {
		slog.Error("Failed to retrieve player entity transform component", "playerEntityID", playerEntityID)
		return fmt.Errorf("Error when attempting to retrieve player entity transform component with entityID %s", playerEntityID)
	}

	playerTransform := playerTransformComponent.(*components.TransformComponent)
	// where the reach is measured from: the body, or Far Hand's point
	reach := playerTransform
	if from != nil {
		reach = from
	}

	// --- stairs entity ---

	if isStairs {
		return s.takeStairs(playerID, reach, targetEntity)
	}

	// --- the tome and the altar (FS-3103M §D, §F) ---

	if isTome {
		return s.takeTome(playerID, reach, targetEntity)
	}
	if isAltar {
		return s.reachAltar(playerID, reach, targetEntity)
	}
	if isHallowedAltar {
		return s.reachHallowedAltar(playerID, playerEntity, reach, targetEntity)
	}
	if isTransferAltar {
		return s.reachTransferAltar(playerID, playerEntity, reach, targetEntity, itemID)
	}

	// --- a sealed floor's barriers and seal pieces (FS-5FZ4J §B-C) ---

	if isBarrier {
		return s.reachBarrier(playerID, playerEntity, reach, targetEntity)
	}
	if isSealPiece {
		return s.workSealPiece(playerID, playerEntity, reach, targetEntity)
	}
	if isLorePiece {
		return s.readLore(playerID, reach, targetEntity)
	}

	// --- an encounter NPC (FS-4EC7Z §A R4) ---

	if isEncounterNPC {
		return s.talkToEncounterNPC(playerID, reach, targetEntity)
	}

	// --- the Captives' cage and its key (FS-4EC7Z §D R13) ---

	if isCageKey {
		return s.takeCageKey(playerID, reach, targetEntity)
	}
	if isCage {
		return s.reachCage(playerID, reach, targetEntity)
	}

	// --- a challenge room's piece (FS-9TR4A §B R14) ---

	if isChallengePiece {
		return s.workChallengePiece(playerID, reach, targetEntity)
	}

	// --- door entity ---

	if isDoorEntity {
		// get location
		doorTransformComponent, hasTransform := targetEntity.GetComponent(ecs.ComponentTypeTransform)

		if !hasTransform {
			slog.Error("Failed to retrieve door entity transform component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve door entity transform component with entityID %s", targetEntityID)
		}

		doorTransform := doorTransformComponent.(*components.TransformComponent)
		doorX, doorY := doorTransform.X, doorTransform.Y

		// a door is stored by its top-left corner; range is measured to the middle
		// of the doorway, or the far end of a wide door is out of reach from in front of it
		if doorComponent, hasDoor := targetEntity.GetComponent(ecs.ComponentTypeDoor); hasDoor {
			door := doorComponent.(*components.DoorComponent)
			doorX += door.Width / 2
			doorY += door.Height / 2
		}

		// validate is within distance from player
		isWithinDistance := s.calcWithinDistance(reach.X, reach.Y, doorX, doorY)

		if !isWithinDistance {
			slog.Debug("Door entity out of range for interaction", "targetID", targetEntityID, "playerID", playerID)
			s.refuseTooFar(playerID)
			return ErrOutOfRange
		}

		// trigger doors swap in openable state via its OpenableComponent
		doorOpenableComponent, hasOpenable := targetEntity.GetComponent(ecs.ComponentTypeOpenable)

		if !hasOpenable {
			slog.Error("Failed to retrieve door entity openable component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve door entity openable component with entityID %s", targetEntityID)
		}

		doorOpenable := doorOpenableComponent.(*components.OpenableComponent)

		// update state
		doorOpenable.IsOpen = !doorOpenable.IsOpen

		// release cache in 100 milliseconds
		releaseHandedOff = true
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.containerInteractedCache, targetEntityID)
			s.mu.Unlock()
		}()

		// add player to interacted cache
		s.mu.Lock()
		s.playerInteractedCache[playerEntityID] = true
		s.mu.Unlock()

		// remove them from cache after a short while
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.playerInteractedCache, playerEntityID)
			s.mu.Unlock()
		}()
	}

	if isContainerEntity {

		// get location
		containerTransformComponent, hasTransform := targetEntity.GetComponent(ecs.ComponentTypeTransform)

		if !hasTransform {
			slog.Error("Failed to retrieve container entity transform component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve container entity transform component with entityID %s", targetEntityID)
		}

		containerTransform := containerTransformComponent.(*components.TransformComponent)

		slog.Debug("target entity isContainerEntity",
			"entity_id", targetEntityID,
			"entity_transform",
			struct {
				x float64
				y float64
			}{
				x: containerTransform.X,
				y: containerTransform.Y},
		)

		// validate is within distance from player
		isWithinDistance := s.calcWithinDistance(reach.X, reach.Y, containerTransform.X, containerTransform.Y)
		if !isWithinDistance {
			slog.Debug("Container entity out of range for interaction", "targetID", targetEntityID, "playerID", playerID)
			s.refuseTooFar(playerID)
			return ErrOutOfRange
		}
		// trigger containers swap in openable state via its OpenableComponent
		containerOpenableComponent, hasOpenable := targetEntity.GetComponent(ecs.ComponentTypeOpenable)

		if !hasOpenable {
			slog.Error("Failed to retrieve container entity openable component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve container entity openable component with entityID %s", targetEntityID)
		}

		containerOpenable := containerOpenableComponent.(*components.OpenableComponent)

		// a personal container, or the member's spent copy of one, is opened
		// by each character for themselves, claimed in the lockout store off
		// the tick (FS-RSRDG §Change: Tomb loot 2026-12-06 TL3, TL5, TL6)
		if shared := s.personalReached(playerID, targetEntity); shared != nil {
			return s.openPersonal(playerID, shared)
		}

		// a floor-1 chest stays shut while any of its room's guards stands,
		// asked now, on the tick (FS-KE075 §J Requirements 58–60)
		if !containerOpenable.HasBeenOpened && s.guardStands(targetEntity) {
			s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "its guards still stand", RefusalContainerGuarded, nil)
			return ErrContainerGuarded
		}

		// a locked reliquary opens once its key unlocks it, in this same
		// press, and is forced without it (FS-9TR4A §B R16-R17)
		kind, duration := components.TimedTargetOpen, TimedOpenDuration
		if !containerOpenable.HasBeenOpened {
			kind, duration = s.reliquaryOpening(playerID, targetEntity)
		}

		if startsTimedOpen {
			// a run's shut chest or sack opens through the delver's timed open:
			// it stays shut and unrolled, and the tick opens it when the time
			// has passed. The container is not held (FS-MQYEX §Requirements 2, 15).
			// A reach for the one they are already opening changes nothing; for
			// another, it takes the first one's place (§Requirements 12)
			// worked from afar, it is reached from beside the container
			if timed := systems.NewTimedOpenSystem(s.EntityManager); from != nil {
				timed.StartAfar(playerEntity, targetEntityID, kind, duration, from.X, from.Y)
			} else {
				timed.Start(playerEntity, targetEntityID, kind, duration)
			}
		} else {
			if err := s.openContainer(targetEntity, containerOpenable); err != nil {
				return err
			}

			// release cache in 100 milliseconds
			releaseHandedOff = true
			go func() {
				time.Sleep(time.Millisecond * 100)
				s.mu.Lock()
				delete(s.containerInteractedCache, targetEntityID)
				s.mu.Unlock()
			}()
		}

		// add player to interacted cache
		s.mu.Lock()
		s.playerInteractedCache[playerEntityID] = true
		s.mu.Unlock()

		// remove them from cache after a short while
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.playerInteractedCache, playerEntityID)
			s.mu.Unlock()
		}()
	}

	// --- item entity ---
	// when directly acting to an item
	if isItemEntity {
		// pickUpItem releases a refused item itself and keeps a taken one held
		releaseHandedOff = true
		err := s.pickUpItem(playerEntity, reach, targetEntityID)
		if errors.Is(err, ErrOutOfRange) {
			s.refuseTooFar(playerID)
		}
		if errors.Is(err, ErrLootReserved) {
			s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "that loot is reserved for its killer", "loot_reserved", nil)
		}
		return err
	}

	// Check if the switch is on so we can open the emergency exit
	// -- switch entity --
	if isSwitch {
		// get location
		switchTransformComponent, hasTransform := targetEntity.GetComponent(ecs.ComponentTypeTransform)

		if !hasTransform {
			slog.Error("Failed to retrieve switch entity transform component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve switch entity transform component with entityID %s", targetEntityID)
		}

		switchTransform := switchTransformComponent.(*components.TransformComponent)
		// validate is within distance from player
		isWithinDistance := s.calcWithinDistance(reach.X, reach.Y, switchTransform.X, switchTransform.Y)

		if !isWithinDistance {
			slog.Debug("Switch entity out of range for interaction", "targetID", targetEntityID, "playerID", playerID)
			s.refuseTooFar(playerID)
			return ErrOutOfRange
		}

		// the pull marks the run's escape plan and unlocks the escape door
		// in play, if one stands here (FS-36KZS §A R5)
		switchComponent := switchComp.(*components.SwitchComponent)
		if switchComponent.IsActivated || !s.pullEscapeSwitch() {
			return fmt.Errorf("switch already activated")
		}
		switchComponent.IsActivated = true
		slog.Info("Switch activated!", "playerID", playerID)
		// release container cache so other players can use this escape door
		releaseHandedOff = true
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.containerInteractedCache, targetEntityID)
			s.mu.Unlock()
		}()
		// add player to interacted cache
		s.mu.Lock()
		s.playerInteractedCache[playerEntityID] = true
		s.mu.Unlock()

		// remove them from cache after a short while
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.playerInteractedCache, playerEntityID)
			s.mu.Unlock()
		}()
	}

	// -- escape door entity --
	if isEscapeDoor {
		// get location
		escapeDoorTransformComponent, hasTransform := targetEntity.GetComponent(ecs.ComponentTypeTransform)

		if !hasTransform {
			slog.Error("Failed to retrieve escape door entity transform component", "targetEntityID", targetEntityID)
			return fmt.Errorf("Error when attempting to retrieve escape door entity transform component with entityID %s", targetEntityID)
		}

		escapeDoorTransform := escapeDoorTransformComponent.(*components.TransformComponent)
		// validate is within distance from player
		isWithinDistance := s.calcWithinDistance(reach.X, reach.Y, escapeDoorTransform.X, escapeDoorTransform.Y)

		if !isWithinDistance {
			slog.Debug("Escape door entity out of range for interaction", "targetID", targetEntityID, "playerID", playerID)
			s.refuseTooFar(playerID)
			return ErrOutOfRange
		}

		// check if door is locked
		lockableComp, hasLockable := targetEntity.GetComponent(ecs.ComponentTypeLockable)
		if !hasLockable {
			slog.Error("Escape door does not have lockable component", "targetEntityID", targetEntityID)
			return fmt.Errorf("escape door does not have lockable component")
		}

		lockable := lockableComp.(*components.LockableComponents)

		if lockable.IsLocked {
			slog.Debug("Escape door is still locked", "targetID", targetEntityID, "playerID", playerID)
			s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "escape door is locked", RefusalDoorLocked, nil)
			return fmt.Errorf("escape door is locked")
		}

		// door is unlocked, open it and let player escape!
		openableComp, hasOpenable := targetEntity.GetComponent(ecs.ComponentTypeOpenable)
		if hasOpenable {
			openable := openableComp.(*components.OpenableComponent)
			if !openable.IsOpen {
				openable.IsOpen = true
				slog.Info("Escape door opened!", "playerID", playerID)
			}
		}

		// trigger escape after a short delay to allow door animation
		slog.Info("Player is escaping through the door!", "playerID", playerID)
		s.handlePlayerEscape(playerID)

		// release container cache so other players can use this escape door
		releaseHandedOff = true
		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.containerInteractedCache, targetEntityID)
			s.mu.Unlock()
		}()

		// add player to interacted cache
		s.mu.Lock()
		s.playerInteractedCache[playerEntityID] = true
		s.mu.Unlock()

		go func() {
			time.Sleep(time.Millisecond * 100)
			s.mu.Lock()
			delete(s.playerInteractedCache, playerEntityID)
			s.mu.Unlock()
		}()
	}

	return nil
}

/**
* takeStairs takes the party a floor up or down, the way the stairs lead, when
* every living, non-escaped delver stands within the stairs' interact range
* (FS-F6F88 §Requirements 17–22, FS-2A6D8 §D R23): one rule both ways.
*
* The gather check is made at the moment of interaction: the dead and the
* escaped never count, and a delver mid-reconnect still has an entity, so still
* counts until the reconnection timeout removes it. A gathered party asks for
* the floor change; the loop applies it between ticks.
**/
func (s *Session) takeStairs(playerID uuid.UUID, playerTransform *components.TransformComponent, stairs *ecs.Entity) error {
	tc, hasTransform := stairs.GetComponent(ecs.ComponentTypeTransform)
	if !hasTransform {
		return fmt.Errorf("stairs %s have no transform: %w", stairs.ID, ErrComponentNotFound)
	}
	at := tc.(*components.TransformComponent)
	sc, _ := stairs.GetComponent(ecs.ComponentTypeStairs)
	down := sc.(*components.StairsComponent).Direction == components.StairsDown

	if !s.calcWithinDistance(playerTransform.X, playerTransform.Y, at.X, at.Y) {
		slog.Debug("Stairs out of range for interaction", "targetID", stairs.ID, "playerID", playerID)
		s.refuseTooFar(playerID)
		return ErrOutOfRange
	}

	// a sealed floor's stairs up refuse, and nothing else happens (FS-5FZ4J
	// §B R12); a seal never holds the stairs down (FS-2A6D8 §D R24)
	if !down && s.sealHolds() {
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the stairs are sealed",
			RefusalStairsSealed, nil)
		return nil
	}

	missing := s.delversAwayFrom(at.X, at.Y)
	if missing > 0 {
		slog.Debug("Stairs refused: party not gathered", "playerID", playerID, "missing", missing, "down", down)
		s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "the party has not gathered at the stairs",
			"party_not_gathered", map[string]interface{}{"missing": missing})
		return fmt.Errorf("take stairs %s, %d delvers missing: %w", stairs.ID, missing, ErrPartyNotGathered)
	}

	slog.Info("Party gathered at the stairs, taking them", "sessionID", s.ID, "playerID", playerID, "down", down)
	s.requestFloorChange(stairs.ID)

	return nil
}

// delversAwayFrom counts the living, non-escaped delvers out of interact range
// of a point.
func (s *Session) delversAwayFrom(x, y float64) int {
	away := 0
	for _, entity := range s.EntityManager.GetAllEntities() {
		if !systems.InPlay(entity) {
			continue
		}

		tc, ok := entity.GetComponent(ecs.ComponentTypeTransform)
		if !ok {
			continue
		}
		at := tc.(*components.TransformComponent)
		if !s.calcWithinDistance(at.X, at.Y, x, y) {
			away++
		}
	}
	return away
}

// pickUpItem moves an item out of the container holding it and into the
// delver's satchel, in one step on the tick. Only an item lying in an open
// container (a chest or a drop pile) within reach is taken: one carried or worn
// by any delver, or lying in no container, is in no container's list, so it is
// refused and nothing moves; every item has one owner (FS-4R9M9 R49). A refused
// pickup gives the item back to interaction, so it can be taken once in reach.
// I-77AB6-12.
func (s *Session) pickUpItem(playerEntity *ecs.Entity, at *components.TransformComponent, itemID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()

	// the body is read before this lock: one whose member left meanwhile (a
	// field visit ended) is nobody's, and its satchel is never settled
	memberID := s.playerEntityIDToPlayerID[playerEntity.ID]
	if seated, ok := s.playerIDToEntitiesID[memberID]; !ok || seated != playerEntity.ID {
		delete(s.containerInteractedCache, itemID)
		return fmt.Errorf("pick up item %s: %w", itemID, ErrNotInThisWorld)
	}

	if err := s.moveItemToSatchel(playerEntity, at, itemID); err != nil {
		delete(s.containerInteractedCache, itemID)
		return err
	}
	return nil
}

// BagCapacity is the most items a body's bag holds in a run or a field world,
// each party key the floor's party carries taking one space. Only moves that would grow the bag past it are refused (ErrBagFull); a bag
// already over it keeps every item. FS-HRH2J §Requirements 31, 36; FS-310T5 §F R30.
const BagCapacity = 30

// bagFull reports whether the bag has no room for one more item: keys is the
// party keys the body's floor carries (carriedKeys), each a space taken.
// FS-310T5 §F R30.
func bagFull(bag *components.ItemIDListComponent, keys int) bool {
	return len(bag.ItemIDs)+keys >= BagCapacity
}

// moveItemToSatchel is pickUpItem's body. Callers hold the world's lock.
func (s *Session) moveItemToSatchel(playerEntity *ecs.Entity, at *components.TransformComponent, itemID uuid.UUID) error {
	satchelComp, ok := playerEntity.GetComponent(ecs.ComponentTypeItemIDList)
	if !ok {
		return fmt.Errorf("pick up item %s: satchel: %w", itemID, ErrComponentNotFound)
	}
	satchel, ok := satchelComp.(*components.ItemIDListComponent)
	if !ok {
		return fmt.Errorf("pick up item %s: satchel: %w", itemID, ErrComponentCouldNotBeAsserted)
	}

	container, held, index := containerHolding(s.EntityManager, itemID)
	if container == nil {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrItemNotInContainer)
	}

	openableComp, ok := container.GetComponent(ecs.ComponentTypeOpenable)
	if !ok || !openableComp.(*components.OpenableComponent).IsOpen {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrContainerClosed)
	}
	// a field pile is its killer's alone inside its window (FS-X2F2H R33)
	if reservedAgainst(container, s.playerEntityIDToPlayerID[playerEntity.ID]) {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrLootReserved)
	}
	// someone's own copy of a personal container is theirs alone (FS-RSRDG
	// §Change: Tomb loot 2026-12-06 TL3)
	if ownCopyOfOther(container, s.playerEntityIDToPlayerID[playerEntity.ID]) {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrNotYourLoot)
	}

	transformComp, ok := container.GetComponent(ecs.ComponentTypeTransform)
	if !ok {
		return fmt.Errorf("pick up item %s: container transform: %w", itemID, ErrComponentNotFound)
	}
	where := transformComp.(*components.TransformComponent)
	if !s.calcWithinDistance(at.X, at.Y, where.X, where.Y) {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrOutOfRange)
	}

	// checked before the container's list is touched, so a refusal moves nothing
	if bagFull(satchel, s.carriedKeys()) {
		return fmt.Errorf("pick up item %s: %w", itemID, ErrBagFull)
	}

	held.ItemIDs = slices.Delete(slices.Clone(held.ItemIDs), index, index+1)
	satchel.ItemIDs = append(satchel.ItemIDs, itemID)
	return nil
}

// containerHolding is the container whose item list holds the item, that list,
// and the item's place in it; a nil container when no container holds it.
func containerHolding(em *ecs.EntityManager, itemID uuid.UUID) (*ecs.Entity, *components.ItemIDListComponent, int) {
	for _, entity := range em.GetAllEntities() {
		if !entity.HasComponent(ecs.ComponentTypeContainer) {
			continue
		}
		listComp, ok := entity.GetComponent(ecs.ComponentTypeItemIDList)
		if !ok {
			continue
		}
		list, ok := listComp.(*components.ItemIDListComponent)
		if !ok {
			continue
		}
		if index := slices.Index(list.ItemIDs, itemID); index >= 0 {
			return entity, list, index
		}
	}
	return nil, nil, -1
}

// handleEquip puts an item the delver carries on, or takes one they wear off,
// over the one slot list (systems.EquipmentSlots). Only the delver's own satchel
// is equipped from and only their own slots unequipped from, for every slot:
// anything else is refused and nothing moves. It runs on the tick (queueIntent).
func (s *Session) handleEquip(action constants.Action, playerEntityID uuid.UUID, itemEntityID uuid.UUID) error {

	// --- state retrieval and validation ---

	// -- player & equipment
	playerEntity, playerExists := s.EntityManager.GetEntity(playerEntityID)

	if !playerExists {
		slog.Error("Target player entity not found",
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrEntityNotFound
	}

	slog.Debug("Equipping item",
		"player_entity_id", playerEntityID,
		"item_entity_id", itemEntityID,
	)

	equipmentComp, exists := playerEntity.GetComponent(ecs.ComponentTypeEquipment)

	if !exists {
		slog.Error("Component not found in entity not found",
			"component_type", ecs.ComponentTypeEquipment,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentNotFound
	}

	equipment, ok := equipmentComp.(*components.EquipmentComponent)

	if !ok {
		slog.Error("Equipment component could not be asserted to expect typed.",
			"component_type", ecs.ComponentTypeEquipment,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentCouldNotBeAsserted
	}

	itemIDListComp, exists := playerEntity.GetComponent(ecs.ComponentTypeItemIDList)

	if !exists {
		slog.Error("Component not found in entity not found",
			"component_type", ecs.ComponentTypeItemIDList,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentNotFound
	}

	itemIDList, ok := itemIDListComp.(*components.ItemIDListComponent)

	if !ok {
		slog.Error("itemIDList component could not be asserted to expect typed.",
			"component_type", ecs.ComponentTypeEquipment,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentCouldNotBeAsserted
	}

	// -- item --
	itemEntity, itemExists := s.EntityManager.GetEntity(itemEntityID)

	if !itemExists {
		slog.Error("Target item entity not found",
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrEntityNotFound
	}

	itemComp, exists := itemEntity.GetComponent(ecs.ComponentTypeItem)

	if !exists {
		slog.Error("Component not found in entity not found",
			"component_type", ecs.ComponentTypeItem,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentNotFound
	}

	item, ok := itemComp.(*components.ItemComponent)

	if !ok {
		slog.Error("Item component could not be asserted to expect typed.",
			"component_type", ecs.ComponentTypeItem,
			"player_entity_id", playerEntityID,
			"item_entity_id", itemEntityID,
		)
		return ErrComponentCouldNotBeAsserted
	}

	// --- unequip: only what the delver wears comes off ---
	worn := wornSlotOf(equipment, itemEntityID)

	if action == constants.ActionUnequip {
		if worn == nil {
			return fmt.Errorf("unequip %s: %w", itemEntityID, ErrItemNotWorn)
		}
		// checked before the slot is cleared, so a refused item stays worn
		if bagFull(itemIDList, s.carriedKeys()) {
			return fmt.Errorf("unequip %s: %w", itemEntityID, ErrBagFull)
		}
		*worn.Holder(equipment) = nil
		itemIDList.ItemIDs = append(itemIDList.ItemIDs, itemEntityID)
		return nil
	}

	// --- equip: only what the delver carries goes on ---

	// already worn: worn twice its affixes would count twice
	if worn != nil {
		return nil
	}

	// an id from a drop pile or another delver's satchel is never worn: it would
	// leave the run twice
	if !slices.Contains(itemIDList.ItemIDs, itemEntityID) {
		return fmt.Errorf("equip %s: %w", itemEntityID, ErrItemNotCarried)
	}

	slots := systems.SlotsFor(types.ItemType(item.ItemType), types.ArmorSlot(item.ArmorSlot))
	if len(slots) == 0 {
		return fmt.Errorf("equip %s of type %q: %w", itemEntityID, item.ItemType, ErrItemNotEquippable)
	}

	// -- level requirement: equip only, unequip is never gated (FS-BDA7X R32) --
	level := 1
	if sc, ok := playerEntity.GetComponent(ecs.ComponentTypeStats); ok {
		level = sc.(*components.StatsComponent).Level
	}
	if !canWear(item.RequiredLevel, level) {
		s.mu.RLock()
		playerID := s.playerEntityIDToPlayerID[playerEntityID]
		s.mu.RUnlock()
		s.sendErrorToPlayer(playerID, string(action), requiredLevelMessage(item.RequiredLevel))
		return fmt.Errorf("equip %s at level %d: %w", itemEntityID, level, ErrBelowRequiredLevel)
	}

	// the first empty slot the item fits; with all of them full, the first is
	// replaced and what it held goes back to the satchel (FS-4R9M9 R42).
	// Consumables are never swapped out.
	target := firstEmptySlot(equipment, slots)
	if target == nil && types.ItemType(item.ItemType) == types.ItemTypeConsumable {
		return fmt.Errorf("All consumable slots full")
	}
	itemIDList.ItemIDs = removeItem(itemIDList.ItemIDs, itemEntityID)
	if target == nil {
		target = &slots[0]
		itemIDList.ItemIDs = append(itemIDList.ItemIDs, **target.Holder(equipment))
	}
	*target.Holder(equipment) = &itemEntityID

	return nil
}

// wornSlotOf is the slot the item is worn in, nil when it is not worn.
func wornSlotOf(equipment *components.EquipmentComponent, itemID uuid.UUID) *systems.EquipmentSlot {
	for _, slot := range systems.EquipmentSlots {
		if held := *slot.Holder(equipment); held != nil && *held == itemID {
			return &slot
		}
	}
	return nil
}

// firstEmptySlot is the first of the slots holding nothing, nil when all are full.
func firstEmptySlot(equipment *components.EquipmentComponent, slots []systems.EquipmentSlot) *systems.EquipmentSlot {
	for _, slot := range slots {
		if *slot.Holder(equipment) == nil {
			return &slot
		}
	}
	return nil
}

// removeItem is the list without the item; a list that never held it comes back
// as it was.
func removeItem(items []uuid.UUID, targetItemID uuid.UUID) []uuid.UUID {
	result := make([]uuid.UUID, 0, len(items))

	for _, itemID := range items {
		if itemID == targetItemID {
			continue
		}
		result = append(result, itemID)
	}

	return result
}

func (s *Session) handlePlayerEscape(playerID uuid.UUID) {
	s.mu.Lock()
	s.escapeSuccess = true
	s.mu.Unlock()

	s.mu.Lock()
	playerEntityID, ok := s.playerIDToEntitiesID[playerID]
	s.mu.Unlock()

	if !ok {
		slog.Error("Player entity ID not found", "playerID", playerID)
		return
	}

	playerEntity, exists := s.EntityManager.GetEntity(playerEntityID)
	if !exists {
		slog.Error("Player entity not found", "playerEntityID", playerEntityID)
		return
	}

	playerComp, hasPlayer := playerEntity.GetComponent(ecs.ComponentTypePlayer)
	if !hasPlayer {
		slog.Error("Player component not found", "playerEntityID", playerEntityID)
		return
	}
	player := playerComp.(*components.PlayerComponent)
	player.Escape = true

	// out of play from here: their moves are refused, so stop them now
	// (FS-77AB6 §Requirements 17)
	if vc, ok := playerEntity.GetComponent(ecs.ComponentTypeVelocity); ok {
		velocity := vc.(*components.VelocityComponent)
		velocity.VX, velocity.VY = 0, 0
	}
	slog.Info("Player escaped!", "playerID", playerID, "username", player.Username)

	// settled the moment they escape (FS-GV8WN §A R1)
	s.settleEscape(playerID)
}

// handleAttack validates a targeted attack and records it as an intent. Nothing
// is resolved here: range, cooldown and damage belong to the CombatSystem on the
// next tick. FS-77AB6 §Requirements 2.
func (s *Session) handleAttack(playerID uuid.UUID, enemyEntityID uuid.UUID) error {
	if err := s.combatAllowed(); err != nil {
		return err
	}
	// a rolling delver's attack is dropped, unanswered (FS-7P736 §A R8)
	if s.rolling(playerID) {
		return nil
	}
	if err := s.delverInPlay(playerID); err != nil {
		return fmt.Errorf("attack: %w", err)
	}

	if _, enemyExists := s.EntityManager.GetEntity(enemyEntityID); !enemyExists {
		return fmt.Errorf("attack: target %s: %w", enemyEntityID, ErrEntityNotFound)
	}

	return s.recordAttackIntent(playerID, components.AttackIntent{
		Kind:           components.AttackTargeted,
		TargetEntityID: enemyEntityID,
	})
}

// handleCastSkill validates a skill request and records it as an intent. Cost,
// cooldown, projectiles and damage are the CombatSystem's, on the next tick.
func (s *Session) handleCastSkill(playerID uuid.UUID, skillID string, targetX, targetY float64) error {
	if err := s.combatAllowed(); err != nil {
		return err
	}
	if err := s.delverInPlay(playerID); err != nil {
		return fmt.Errorf("cast_skill: %w", err)
	}

	kind, ok := systems.SkillAttackKind(skillID)
	if !ok {
		return fmt.Errorf("cast_skill %q: %w", skillID, ErrUnknownSkill)
	}

	return s.recordAttackIntent(playerID, components.AttackIntent{
		Kind:    kind,
		TargetX: targetX,
		TargetY: targetY,
	})
}

// delverInPlay refuses an action from a delver who has died or escaped. They
// stay in the world, receiving state, until the run ends, but they no longer
// act in it (FS-77AB6 §Requirements 17). A player with no body here is left to
// the handler's own lookup to report.
func (s *Session) delverInPlay(playerID uuid.UUID) error {
	s.mu.RLock()
	playerEntityID, ok := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()
	if !ok {
		return nil
	}

	playerEntity, ok := s.EntityManager.GetEntity(playerEntityID)
	if !ok || systems.InPlay(playerEntity) {
		return nil
	}

	return fmt.Errorf("player %s: %w", playerID, ErrDelverOutOfPlay)
}

func (s *Session) recordAttackIntent(playerID uuid.UUID, intent components.AttackIntent) error {
	s.mu.RLock()
	playerEntityID, ok := s.playerIDToEntitiesID[playerID]
	s.mu.RUnlock()

	if !ok {
		return fmt.Errorf("record attack intent: player %s: %w", playerID, ErrEntityNotFound)
	}

	playerEntity, ok := s.EntityManager.GetEntity(playerEntityID)
	if !ok {
		return fmt.Errorf("record attack intent: player entity %s: %w", playerEntityID, ErrEntityNotFound)
	}

	ic, ok := playerEntity.GetComponent(ecs.ComponentTypeAttackIntent)
	if !ok {
		return fmt.Errorf("record attack intent: player entity %s has no attack intents: %w", playerEntityID, ErrComponentNotFound)
	}
	intents := ic.(*components.AttackIntentComponent)
	intents.Pending = append(intents.Pending, intent)

	return nil
}

/**
* generateItems is the Spire's plunder for a container of the kind given, its
* row rolled at the floor's area level (FS-1D6BX §Requirements 4; FS-KX24C §A
* R2). Its item entities are made; their ids are the plunder's.
**/
func (s *Session) generateItems(kind components.ContainerKind) (Plunder, error) {
	return s.rollContainer(s.chestRand, kind, s.chestDrop())
}

/**
* sendErrorToPlayer sends a structured error message to a specific player.
* It provides user friendly messages to the client.
**/
func (s *Session) sendErrorToPlayer(playerID uuid.UUID, action string, userMessage string) {
	if err := s.sender.SendMessageToPlayer(playerID, types.Message{
		Action: action,
		Payload: map[string]interface{}{
			"success": false,
			"message": userMessage,
		},
	}); err != nil {
		slog.Debug("Could not deliver an error to a player", "player_id", playerID, "action", action, "error", err)
	}
}

/**
* sendRefusalToPlayer is the error reply with a machine-readable reason and its
* details beside the message, so the client can write its own copy.
**/
func (s *Session) sendRefusalToPlayer(playerID uuid.UUID, action, userMessage, reason string, details map[string]interface{}) {
	payload := map[string]interface{}{
		"success": false,
		"message": userMessage,
		"reason":  reason,
	}
	for key, value := range details {
		payload[key] = value
	}

	if err := s.sender.SendMessageToPlayer(playerID, types.Message{Action: action, Payload: payload}); err != nil {
		slog.Debug("Could not deliver a refusal to a player", "player_id", playerID, "action", action, "error", err)
	}
}

/**
* refuseTooFar is every interact reach's refusal from beyond interact range:
* too_far, beside the message older clients still read. FS-310T5 §F R28.
**/
func (s *Session) refuseTooFar(playerID uuid.UUID) {
	s.sendRefusalToPlayer(playerID, string(constants.ActionInteract), "too far away to interact", RefusalTooFar, nil)
}

/**
* checks if a target is within 2d cartesian coordinates range of another.
**/
func (s *Session) calcWithinDistance(x, y, xTarget, yTarget float64) bool {
	// the one measure, shared with a timed open's staying in reach (FS-MQYEX D5)
	return systems.WithinInteractRange(x, y, xTarget, yTarget)
}

/**
* addItem creates an item entity from config and returns its ID
**/
func (s *Session) AddItem(itemConfig types.ItemConfig) uuid.UUID {
	s.mu.Lock()
	defer s.mu.Unlock()
	entity := CreateItemEntity(s.EntityManager, itemConfig)
	return entity.ID
}

/**
* AddItemWithUnLocked creates an item entity from config and returns its ID with ulocked
**/
func (s *Session) AddItemWithUnLocked(itemConfig types.ItemConfig) uuid.UUID {
	entity := CreateItemEntity(s.EntityManager, itemConfig)
	return entity.ID
}

// recordEliminations records the delvers eliminated on this tick, in the order
// they fell. A world already shut down records nothing: its results have been
// read, or are being read, by endSession.
func (s *Session) recordEliminations(eliminated []types.Player) {
	if len(eliminated) == 0 {
		return
	}

	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	for _, player := range eliminated {
		slog.Debug("Player eliminated",
			"ID", player.ID,
			"Username", player.Username,
			"SessionID", player.CurrentGameSessionId)

		s.eliminations[player.ID] = len(s.eliminations)
	}
	s.mu.Unlock()

	// each settles on the tick they fall (FS-GV8WN §A R1)
	for _, player := range eliminated {
		s.settleDeath(player.ID)
	}
}

/**
* notifyPlayersOfGameEnd sends each player an end_game action with their
* final position. Position 1 = winner; higher numbers = earlier elimination.
**/
func (s *Session) notifyPlayersOfGameEnd() {
	// no concurrent processes here but gather info
	// during lock to get a consistent copy
	s.mu.RLock()
	// positions count every body, including a member who left early; only
	// the members still here are told (FS-QPDKN R21, R23)
	totalPlayers := len(s.playerIDToEntitiesID)
	playerIDs := s.recipientsLocked()
	eliminations := make(map[uuid.UUID]int, len(s.eliminations))
	for k, v := range s.eliminations {
		eliminations[k] = v
	}
	s.mu.RUnlock()

	// act on it outside without holding lock

	for _, pid := range playerIDs {
		position := 1
		if idx, eliminated := eliminations[pid]; eliminated {
			position = totalPlayers - idx
		}

		result := "survived" // default survived
		if _, eliminated := eliminations[pid]; eliminated {
			result = "eliminated"
		}
		// check escape
		if playerEntityID, ok := s.playerIDToEntitiesID[pid]; ok {
			if playerEntity, exists := s.EntityManager.GetEntity(playerEntityID); exists {
				if pc, hasPlayer := playerEntity.GetComponent(ecs.ComponentTypePlayer); hasPlayer {
					player := pc.(*components.PlayerComponent)
					if player.Escape {
						result = "escaped"
					}
				}
			}
		}

		if err := s.sender.SendMessageToPlayer(pid, types.Message{
			Action: string(constants.ActionEndGame),
			Payload: map[string]interface{}{
				"player_id": pid.String(),
				"position":  position,
				"result":    result,
			},
		}); err != nil {
			slog.Error("failed to send end_game to player",
				"sessionID", s.ID, "playerID", pid, "err", err)
		}
	}
}

/**
* Handles all processes at the end of a match session.
**/
func (s *Session) endSession() {
	slog.Info("Shutting down game session", "sessionID", s.ID)

	// notify each player of their final position before tearing channels down
	s.notifyPlayersOfGameEnd()

	// snapshot what every delver wears and carries while they are still in the
	// world: going home removes their entities (FS-4R9M9 R49, I-4R9M9-15)
	// the run's end takes over settlement in one step: who settled before it is
	// named, so its release skips them, and nobody it settles is settled again
	// on the way home (FS-GV8WN §E R14, D3)
	settledBefore := s.beginRunEndSettlement()
	rawMatchState := s.getRawMatchState(settledBefore)

	// what each character earned, read alongside the snapshot for the same
	// reason (FS-BDA7X §Requirements 22–23)
	rawMatchState.Progress = s.runProgress(settledBefore)
	rawMatchState.SettledMemberIDs = settledIDs(settledBefore)

	// send everyone home while this world still exists to move them out of,
	// their progress kept first so the HUB seats them at the run's result
	// (FS-BDA7X §Requirements 24). The hub is not one of these: it has no end.
	if s.worldType == types.WorldTypeRun {
		// a room trial applies no progress (FS-JKGJF §C R16)
		if !s.roomTrial {
			s.sessionCloser.ApplyRunProgress(rawMatchState.Progress)
		}
		s.sessionCloser.ReturnPlayersToHub(s.ID)
	}

	// remove session from server
	if err := s.sessionCloser.CloseSession(s.ID); err != nil {
		slog.Warn("Could not remove the ended session from the server", "session_id", s.ID, "error", err)
	}

	// clean up
	s.Shutdown()

	// eliminations are recorded on the tick, and no longer once Shutdown has
	// closed the world, so the order read after it is final
	s.mu.RLock()
	rawMatchState.EliminationOrder = s.eliminations
	s.mu.RUnlock()
	// a room trial publishes no match.ended (FS-JKGJF §C R16)
	if s.roomTrial {
		return
	}
	s.eventEmitter.PublishMatchComplete(context.Background(), rawMatchState)
}

// runProgress is what the run did to every member's character in play: each
// seated member as their body stands now, and each member who earned experience
// and was removed before the end by that alone. FS-BDA7X §Requirements 22–24.
func (s *Session) runProgress(settled map[uuid.UUID]struct{}) []types.RunProgress {
	byMember := make(map[uuid.UUID]types.RunProgress)
	for _, gain := range s.runExperience.Gains() {
		// a member settled already took their progress with them (FS-GV8WN R3)
		if _, done := settled[gain.MemberID]; done {
			continue
		}
		byMember[gain.MemberID] = types.RunProgress{
			MemberID:    gain.MemberID,
			CharacterID: gain.CharacterID,
			Gained:      int64(gain.Amount),
		}
	}

	s.mu.RLock()
	for memberID, entityID := range s.playerIDToEntitiesID {
		if _, done := settled[memberID]; done {
			continue
		}
		entity, exists := s.EntityManager.GetEntity(entityID)
		if !exists {
			continue
		}
		pc, hasPlayer := entity.GetComponent(ecs.ComponentTypePlayer)
		sc, hasStats := entity.GetComponent(ecs.ComponentTypeStats)
		if !hasPlayer || !hasStats {
			continue
		}
		stats := sc.(*components.StatsComponent)

		progress := byMember[memberID]
		progress.MemberID = memberID
		progress.CharacterID = pc.(*components.PlayerComponent).CharacterID
		progress.Seated = true
		progress.Level = stats.Level
		progress.Experience = int64(stats.Experience)
		byMember[memberID] = progress
	}
	s.mu.RUnlock()

	progress := make([]types.RunProgress, 0, len(byMember))
	for _, p := range byMember {
		progress = append(progress, p)
	}
	return progress
}

/**
* Converts game specific entities into raw data for processing.
**/
// none of this matters
// getRawMatchState snapshots every body still to settle at the run's end:
// everyone but the members in settled, who were settled by their own
// settlement (FS-GV8WN §E R14).
func (s *Session) getRawMatchState(settled map[uuid.UUID]struct{}) *types.RawMatchState {
	entities := s.EntityManager.GetAllEntities()
	items := worldItems(entities)

	rawPlayers := make([]types.RawPlayerState, 0)
	for _, entity := range entities {
		pc, isPlayer := entity.GetComponent(ecs.ComponentTypePlayer)
		if !isPlayer {
			continue
		}
		// settled already, by their own settlement (FS-GV8WN §E R14)
		if _, done := settled[pc.(*components.PlayerComponent).MemberID]; done {
			continue
		}
		held := items
		// a dead delver in a run loses their unsafe finds (FS-18Z5F §E R23); a
		// field loses nothing (R25)
		if s.worldType == types.WorldTypeRun && losesFinds(entity, pc.(*components.PlayerComponent)) {
			held = safeItems(items)
		}
		raw, ok := s.rawPlayerStateOf(entity, held)
		if !ok {
			continue
		}
		// an escaped body the run's end settles banks its run currency; a
		// death or a body still in play banks none (FS-T60CR §A R5, §C R13)
		if s.worldType == types.WorldTypeRun && pc.(*components.PlayerComponent).Escape {
			raw.RunCurrency = heldRunCurrency(entity)
		}
		rawPlayers = append(rawPlayers, raw)
	}

	return &types.RawMatchState{
		SessionID: s.ID,
		// TODO: need to add started at in session struct for tracking
		StartedAt:        time.Now(),
		EndedAt:          time.Now(),
		Players:          rawPlayers,
		EliminationOrder: s.eliminations,
	}
}

// worldItems is every item in the world, by its entity id.
func worldItems(entities []*ecs.Entity) map[uuid.UUID]*components.ItemComponent {
	items := make(map[uuid.UUID]*components.ItemComponent)
	for _, entity := range entities {
		itemComp, isItem := entity.GetComponent(ecs.ComponentTypeItem)
		if !isItem {
			continue
		}
		if item, ok := itemComp.(*components.ItemComponent); ok {
			items[entity.ID] = item
		}
	}
	return items
}

// rawPlayerStateOf is what one delver's body extracts: what it wears and
// carries of held (the items it takes out), the stored items they used up, and
// their tally. Reports false for a malformed body.
func (s *Session) rawPlayerStateOf(entity *ecs.Entity, held map[uuid.UUID]*components.ItemComponent) (types.RawPlayerState, bool) {
	pc, isPlayer := entity.GetComponent(ecs.ComponentTypePlayer)
	if !isPlayer {
		return types.RawPlayerState{}, false
	}
	playerState := pc.(*components.PlayerComponent)

	statsComp, hasStats := entity.GetComponent(ecs.ComponentTypeStats)
	equipmentComp, hasEquipment := entity.GetComponent(ecs.ComponentTypeEquipment)
	itemIDListComp, hasItemIDList := entity.GetComponent(ecs.ComponentTypeItemIDList)
	// malformed player, just skip
	if !hasEquipment || !hasStats || !hasItemIDList {
		slog.Warn("Malformed player state object when rtying to extract raw state at match end.",
			"player_id", playerState.MemberID)
		return types.RawPlayerState{}, false
	}

	stats, statsOk := statsComp.(*components.StatsComponent)
	if !statsOk {
		stats = &components.StatsComponent{}
	}

	extractedEquipment := types.ExtractedEquipment{}
	if equipment, ok := equipmentComp.(*components.EquipmentComponent); ok {
		extractedEquipment = extractedEquipmentOf(held, equipment)
	}

	inventory := []*types.ExtractedItem{}
	if itemIDList, ok := itemIDListComp.(*components.ItemIDListComponent); ok {
		for _, itemID := range itemIDList.ItemIDs {
			item, ok := held[itemID]
			if !ok {
				continue
			}
			inventory = append(inventory, extractedItemFrom(item))
		}
	}

	return types.RawPlayerState{
		MemberID:        playerState.MemberID.String(),
		CharacterID:     playerState.CharacterID,
		Username:        playerState.Username,
		Kills:           int32(stats.Kills),
		Deaths:          int32(stats.Deaths),
		Escape:          playerState.Escape,
		Equipment:       extractedEquipment,
		Inventory:       inventory,
		LoadoutUnknown:  playerState.LoadoutUnknown,
		ConsumedItemIDs: consumedItemIDsOf(entity),
		// off the body, not out of held: what was sent is no longer carried
		// (FS-544VP §C R16)
		SentHome: sentHomeItemsOf(entity),
	}, true
}

// consumedItemIDsOf is a copy of the stored-loadout items the delver drank this
// run, nil when they never drank (FS-P9G8R §Requirements 14). Reading the record
// off the tick is safe because endSession snapshots only after a tick in which
// no delver is in play: the end-signal send and receive order that tick's
// writes before this read, and an out-of-play delver's drink is refused, so
// nothing appends to the record or adds the component afterwards. A field
// visit's end reads it under the world's lock, which a destroy holds while it
// writes (destroyHeldItem). The clone only makes the published snapshot own
// its slice.
func consumedItemIDsOf(delver *ecs.Entity) []uuid.UUID {
	pc, drank := delver.GetComponent(ecs.ComponentTypePotion)
	if !drank {
		return nil
	}
	potion, ok := pc.(*components.PotionComponent)
	if !ok || len(potion.Consumed) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, 0, len(potion.Consumed))
	for _, drunk := range potion.Consumed {
		ids = append(ids, drunk.InstanceID)
	}
	return ids
}

func (s *Session) InitialSystems() {
	// the endgame test run's height, first floor and tome plan are its plan's,
	// in place of the rolls (FS-BDRTJ §Change: Endgame test run, R25, R29)
	if s.endgame != nil {
		CreateMatchProgressEntity(s.EntityManager, s.endgame.FirstFloor, s.endgame.Height)
		s.setTomePlan(s.endgame.TomeFloor, s.endgame.AltarFloor)
		// its escape plan drawn from its first floor up (FS-36KZS §A R4)
		if door, sw, ok := rollEscapePlan(s.spawnRand, s.endgame.FirstFloor, s.endgame.Height); ok {
			s.setEscapePlan(door, sw)
		}
		return
	}
	// a room trial is two floors, with no tome or hallowed-altar plan, and its
	// escape plan fixed, with no draw (FS-JKGJF §B R9, §Change: Every variant
	// in the trial, R27, R40)
	if s.roomTrial {
		CreateMatchProgressEntity(s.EntityManager, firstFloor, roomTrialHeight)
		s.setEscapePlan(roomTrialDoorFloor, roomTrialSwitchFloor)
		return
	}

	// creates and setsup match progress entity within the entity manager; the
	// run's height is rolled here, once, and never leaves the server
	height := rollSpireHeight(s.spawnRand)
	CreateMatchProgressEntity(s.EntityManager, firstFloor, height)

	// a tome run's plan is rolled with its height (FS-3103M §B R5)
	if tomeFloor, altarFloor, ok := rollTomePlan(s.spawnRand, height, TomeRunChance); ok {
		s.setTomePlan(tomeFloor, altarFloor)
	}
	// and the hallowed altar's beside it (FS-5FZ4J §G R42)
	if floor, hidden, ok := rollHallowedAltarPlan(s.spawnRand, height, s.tuning.hallowedAltarRunChance, s.tuning.hallowedAltarHiddenShare); ok {
		s.setHallowedAltarPlan(floor, hidden)
	}
	// and the escape plan: one escape door and one switch for the run, on two
	// floors (FS-36KZS §A R1-R3)
	if door, sw, ok := rollEscapePlan(s.spawnRand, firstFloor, height); ok {
		s.setEscapePlan(door, sw)
	}
}

type PlaceArea struct {
	X, Y, W, H float64
}

type BuildingType string

const (
	BuildingTypeSmall  BuildingType = "small"
	BuildingTypeMedium BuildingType = "medium"
	BuildingTypeLarge  BuildingType = "large"
)

type Building struct {
	W, H float64
}

// firstFloor is the floor every run begins on.
const firstFloor = 1

/**
* InitialMapObjects builds a run's first floor.
*
* expected is the characters of the matched players who are not seated yet,
* the handoff players still connecting from other pods (FS-K2HKP R18). The
* first floor is built for the whole matched party: the formation keeps a spot
* for each of them and the monsters are levelled to them too. nil when the
* whole party is already seated. It rolls from the item catalogue loaded as
* the run was built (loadItemPoolAtBuild).
**/
func (s *Session) InitialMapObjects(expected []types.CharacterInPlay) {
	// FS-K2HKP R18: only the first floor waits on arrivals; by the next floor
	// they are seated or their seat has lapsed. Built here, on the server's
	// goroutine, while the loop already runs: holding buildMu keeps every tick
	// out until the floor stands (every later floor is built by the loop itself)
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	// the endgame test run begins on its plan's floor (FS-BDRTJ R25)
	s.buildFloor(s.startFloor(), expected)
}

/**
* buildFloor is the floor build step: the one place a floor is made, for the
* first floor and every one after it (FS-F6F88 §Requirements 8). Every floor is
* a dungeon of rooms and corridors (layDungeon, FS-M8CSE §C R12); a floor whose
* generation failed is today's map of buildings (layBuildings, FS-KE075 §B R17).
* Either way it then sets the party down and populates the floor with monsters
* levelled to its depth.
*
* depth is the floor being built. The roster must already be seated: once the
* layout stands, the party is set down together at one spawn point, and only
* then are its monsters levelled to the party and kept clear of every delver
* (FS-77AB6 §Requirements 22). A floor built with nobody on it stays empty.
*
* expected is the party not seated yet, counted in the formation and the
* monster level as if they stood there (FS-K2HKP R18). Only the first floor
* has any; every later floor passes nil.
**/
func (s *Session) buildFloor(depth int, expected []types.CharacterInPlay) {
	slog.Debug("Building floor", "sessionID", s.ID, "depth", depth)

	// a floor is placed on empty ground: nothing from an earlier floor occupies it
	s.objectOccupiedPlaceAreas = nil

	// a room trial builds each of its two fixed floors itself (FS-JKGJF §B R11)
	if s.roomTrial {
		s.buildRoomTrialFloor(depth, expected)
		return
	}

	// a dungeon floor's layout and where its fixtures stand, or nil for a
	// floor of buildings, a generation that failed included (FS-KE075 §B R17)
	dungeon, fixtures := s.generateDungeonFloor(depth, len(expected))

	// the map is the floor's own size, before anything is placed on it
	s.setFloorLayout(depth, dungeon)

	if dungeon != nil {
		s.layDungeon(depth, dungeon, fixtures)
	} else {
		s.warnTomeRunFallback(depth)
		s.warnHallowedAltarFallback(depth)
		s.layBuildings(depth)
	}

	// the party stands somewhere open before the monsters come, so they keep
	// clear of it. FS-K2HKP R18: the formation also keeps a spot for each
	// expected player still connecting
	formation, gathered := s.gatherParty(len(expected))
	// a floor of buildings stands its stairs down beside the formation
	// (FS-2A6D8 §D R20); a dungeon floor's stand with its fixtures
	if dungeon == nil && s.hasStairsDown(depth) {
		s.placeStairsDownBeside(formation, gathered)
	}

	// FS-K2HKP R18: monsters are levelled to the whole matched party, the
	// expected included, not only who is seated now
	s.populateMonsters(depth, s.isTopFloor(depth), expected)
	// the Captives' key, when an elite carries it, goes to one once they
	// stand (FS-4EC7Z §D R13)
	s.handCageKey()

	// the floor's layout stands: its map is what anyone entering is sent
	s.publishFloorMap(depth)
}

/**
* setFloorLayout makes the session's floor the one about to be built: its size,
* its dungeon layout (nil for a floor of buildings) and the run's cell size, all
* from the same build, so the floor map's cell size and regions and the
* snapshot's interest cut agree. The floor entity survives a floor change, so a
* floor of buildings clears the cell size a dungeon floor set: left at 80, floor
* 2 would be cut by distance (FS-KE075 §G R39).
**/
func (s *Session) setFloorLayout(depth int, dungeon *dungeonFloor) {
	layout := floorLayout{dungeon: dungeon, width: constants.MapWidth, height: constants.MapHeight}
	if dungeon != nil {
		layout.width, layout.height = dungeon.layout.Bounds.W, dungeon.layout.Bounds.H
		layout.cellSize = dungeon.layout.CellSize
		layout.navGrid = dungeon.navGrid()
	}
	s.standFloorLayout(layout)
}

// standFloorLayout makes layout the session's floor: a fresh build's, or a kept
// floor's as it was left, its grid with every barrier as it stood (FS-2A6D8 §C
// R13).
func (s *Session) standFloorLayout(layout floorLayout) {
	s.setFloorSize(layout.width, layout.height)

	s.mu.Lock()
	s.dungeon = layout.dungeon
	s.mu.Unlock()

	// only the tick reads the AI, and a floor build holds buildMu as a tick
	// does. The AI and a straight move read one grid, so a barrier opening
	// opens it to both on the same tick (FS-5FZ4J §D R22); a floor of
	// buildings has none
	s.navGrid = layout.navGrid
	s.monsterAISystem = newMonsterAI(s.monsterRoll, s.navGrid)
	s.movementSystem.Grid = nil
	if s.navGrid != nil {
		s.movementSystem.Grid = s.navGrid
	}

	if floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities()); ok {
		floor.CellSize = layout.cellSize
	}
}

// newMonsterAI is the monster AI for a floor, rolling from roll: on a dungeon
// floor it paths over the floor's grid; on any other (nil) it steers
// straight, as a fallback floor of buildings and the fields do (FS-M8CSE §C
// R14-15, ADR-0062).
func newMonsterAI(roll func() float64, grid *navigation.Grid) *systems.MonsterAISystem {
	if grid == nil {
		return systems.NewMonsterAISystem(roll, nil)
	}
	return systems.NewMonsterAISystem(roll, grid)
}

/**
* layBuildings lays out today's run floor (FS-F6F88 §5): a chest, three
* buildings, the escape door or the switch the floor owes on empty ground,
* then stairs below the top floor. A floor is built by it only when
* its dungeon cannot be generated (FS-KE075 §B R17, FS-M8CSE §C R15).
**/
func (s *Session) layBuildings(depth int) {
	s.CreateContainer()

	buildingConfigs := map[BuildingType]Building{
		BuildingTypeSmall:  {W: 300, H: 200},
		BuildingTypeMedium: {W: 400, H: 300},
		BuildingTypeLarge:  {W: 500, H: 400},
	}

	for _, buildConfig := range buildingConfigs {
		s.CreateBuilding(buildConfig)
	}
	// the escape door on the plan's door floor, locked by the plan, or the
	// switch on its switch floor, in the open; neither elsewhere (FS-36KZS §A
	// R8). Not placed through the occupied-area check, but what comes after
	// keeps clear of it
	if owed := s.owedAt(depth); owed != owedNone {
		at := s.openGroundSpot()
		s.layOwed(owed, at)
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas,
			centredArea(at.x, at.y, constants.ContainerWidthRadius, constants.ContainerHeightRadius))
	}

	// every floor but the top has a way up; placed before the monsters, so they
	// keep clear of it
	if s.hasStairs(depth) {
		s.CreateStairs()
	}
}

// centredArea is the area of half-width rw and half-height rh centred on (x, y).
func centredArea(x, y, rw, rh float64) PlaceArea {
	return PlaceArea{X: x - rw, Y: y - rh, W: 2 * rw, H: 2 * rh}
}

// requestFloorChange asks for the run to move a floor by the stairs given, the
// way they lead. It is safe from any goroutine; the change itself waits for the
// loop, between ticks. Asking again before the loop applies it is still one
// floor change.
func (s *Session) requestFloorChange(viaStairs uuid.UUID) {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.floorChangeRequests == nil {
		s.floorChangeRequests = make(map[uuid.UUID]bool)
	}
	s.floorChangeRequests[viaStairs] = true
}

// applyRequestedFloorChange moves the run a floor the way the stairs lead if a
// change was asked for by stairs that still stand. Called by the loop between
// ticks, never during one.
//
// A request names its stairs so that one made against a floor the party has
// already left (a delver who passed the gather check just before a change and
// asked just after it, or took the other stairs on the same tick) finds its
// stairs gone from the live world, kept with their floor, and is dropped
// rather than becoming a second change (FS-F6F88 §Requirements 21, FS-2A6D8
// §B R9).
func (s *Session) applyRequestedFloorChange() {
	s.mu.Lock()
	requests := s.floorChangeRequests
	s.floorChangeRequests = nil
	s.mu.Unlock()

	for stairsID := range requests {
		stairs, stands := s.EntityManager.GetEntity(stairsID)
		if !stands {
			slog.Debug("Floor change dropped: its stairs are gone", "sessionID", s.ID, "stairsID", stairsID)
			continue
		}
		sc, isStairs := stairs.GetComponent(ecs.ComponentTypeStairs)
		if !isStairs {
			slog.Debug("Floor change dropped: its stairs are gone", "sessionID", s.ID, "stairsID", stairsID)
			continue
		}

		if err := s.stepFloor(sc.(*components.StairsComponent).Direction); err != nil {
			slog.Error("Floor change refused", "sessionID", s.ID, "error", err)
			return
		}
		// on the loop, before the new floor's first broadcast (FS-KE075 §F R32)
		s.sendFloorMap()
		return
	}
}

/**
* stepFloor moves the run one floor up or down from the floor it stands on, in
* place: same session, same ECS world (FS-F6F88 §Requirements 9–16), by
* changeFloor. The floor arrived on is restored if the party has stood on it
* before, as every floor below has, and built otherwise (FS-2A6D8 §C R13).
**/
func (s *Session) stepFloor(direction components.StairsDirection) error {
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	if !ok {
		return fmt.Errorf("step floor in session %s: %w", s.ID, ErrNoFloors)
	}
	if direction == components.StairsDown {
		return s.changeFloor(floor.Depth - 1)
	}
	if floor.Depth >= floor.Count {
		return fmt.Errorf("step up from floor %d of %d in session %s: %w", floor.Depth, floor.Count, s.ID, ErrTopFloor)
	}

	// every delver in play climbs and passes the floor left: the dead stay on
	// the floor they fell on. Only a climb to a floor never stood on passes
	// one, so backtracking farms nothing (FS-VHYYH §B R11, after FS-2A6D8 §E
	// R26)
	left := floor.Depth
	climbers := delversInPlay(s.EntityManager)
	_, visited := s.keptFloors[left+1]
	if err := s.changeFloor(left + 1); err != nil {
		return err
	}
	if !visited {
		s.publishFloorPassed(left, climbers)
	}
	return nil
}

/**
* changeFloor moves the run to the floor at target, up or down, in place
* (FS-2A6D8 §B R10). In this order: the floor left goes into the kept-floor
* store with its delver-set effects removed (keepFloor); the interaction rate
* caches reset; the party is readied; then the floor at target is restored
* from the store, or built if the party has never stood on it (§C R13).
*
* A floor entity is defined by exclusion (persistentEntityIDs): anything that
* is not a delver, not an item a delver wears or carries, and not the run-level
* entity.
*
* It must run between ticks, on the goroutine that ticks the world, so that no
* broadcast ever holds entities from two floors (FS-F6F88 §16).
**/
func (s *Session) changeFloor(target int) error {
	entities := s.EntityManager.GetAllEntities()

	floor, ok := systems.CurrentFloor(entities)
	if !ok {
		return fmt.Errorf("change floor in session %s: %w", s.ID, ErrNoFloors)
	}
	if target < 1 || target > floor.Count || target == floor.Depth {
		return fmt.Errorf("change floor %d to %d of %d in session %s: %w", floor.Depth, target, floor.Count, s.ID, ErrNoSuchFloor)
	}

	s.keepFloor(floor, entities)

	// the interaction rate limits were about the old floor's objects. A pending
	// release goroutine deleting from the fresh map is harmless.
	s.mu.Lock()
	s.playerInteractedCache = make(map[uuid.UUID]bool, constants.DefautMaxSessionPlayers)
	s.containerInteractedCache = make(map[uuid.UUID]bool)
	s.mu.Unlock()

	// back on a kept floor the party stands beside the stairs that lead the
	// way it came: its stairs up coming down, its stairs down coming up
	// (FS-2A6D8 §C R16)
	beside := components.StairsUp
	if target > floor.Depth {
		beside = components.StairsDown
	}

	floor.Depth = target
	floor.FloorChange++

	// the party is readied before the floor stands, which sets the living
	// down together; a new floor then spawns its monsters clear of them
	kept, visited := s.keptFloors[target]
	s.settlePartyOnNewFloor(entities, target, !visited)

	if visited {
		s.restoreFloor(target, kept, beside)
		return nil
	}
	// FS-K2HKP R18: arrivals only ever wait on the first floor
	s.buildFloor(target, nil)

	return nil
}

/**
* settlePartyOnNewFloor readies delvers for the floor at depth: the living
* stand still, and the floor build sets them down together (gatherParty), or a
* restore beside the stairs they came by (standPartyBeside). The
* dead stay on the floor they fell on: their record persists, and their body is
* present only on that floor (FS-2A6D8 §E R29). The escaped are already gone.
* On every arrival no delver keeps an attack, a charge, a roll, a timed
* interact or a cast from the old floor (FS-F6F88 §13, §15). Once-per-floor
* readiness comes back only on a firstArrival, a floor never visited this run
* (FS-2A6D8 §E R26).
**/
func (s *Session) settlePartyOnNewFloor(entities []*ecs.Entity, depth int, firstArrival bool) {
	for _, entity := range entities {
		pc, isPlayer := entity.GetComponent(ecs.ComponentTypePlayer)
		if !isPlayer {
			continue
		}
		player := pc.(*components.PlayerComponent)

		if ic, ok := entity.GetComponent(ecs.ComponentTypeAttackIntent); ok {
			ic.(*components.AttackIntentComponent).Pending = nil
		}
		// nor a charge or a roll running on from the old floor; the roll's
		// cooldown runs on (FS-7P736 §A R11)
		entity.RemoveComponent(ecs.ComponentTypeDash)
		entity.RemoveComponent(ecs.ComponentTypeRoll)
		// nor a timed interact: it ends with nothing, its target left with
		// the floor, and back on that floor a new reach starts from zero
		// (FS-2A6D8 §B R11, FS-MQYEX)
		entity.RemoveComponent(ecs.ComponentTypeTimedOpen)
		// nor a cast: every floor change ends it, a return too (FS-X2CMM §D R18)
		systems.EndCastOnFloorChange(entity)

		if player.Escape {
			continue
		}

		// a Guardian's Last Stand is ready again on every new floor (FS-E1ZDG
		// R12), and a once-per-floor page (FS-X2CMM §A R8); never on a return,
		// so backtracking farms nothing (FS-2A6D8 §E R26)
		if firstArrival {
			entity.RemoveComponent(ecs.ComponentTypeLastStandSpent)
			systems.ReadyBookForNewFloor(entity)
		}

		if vc, ok := entity.GetComponent(ecs.ComponentTypeVelocity); ok {
			velocity := vc.(*components.VelocityComponent)
			velocity.VX, velocity.VY = 0, 0
		}

		// the formation reads only the living, so a body back on its floor
		// lies where it fell
		if hc, ok := entity.GetComponent(ecs.ComponentTypeHealth); ok && hc.(*components.HealthComponent).IsEliminated {
			player.LeftBehind = player.FellOnFloor != depth
		}
	}
}

// persistentEntityIDs is what survives a floor change: every delver, every item
// a delver's equipment or satchel references, and the run-level entity.
func persistentEntityIDs(entities []*ecs.Entity) map[uuid.UUID]bool {
	keep := make(map[uuid.UUID]bool)

	for _, entity := range entities {
		if entity.HasComponent(ecs.ComponentTypeMatchProgress) || entity.HasComponent(ecs.ComponentTypeFloor) {
			keep[entity.ID] = true
			continue
		}

		if !entity.HasComponent(ecs.ComponentTypePlayer) {
			continue
		}
		keep[entity.ID] = true

		if ec, ok := entity.GetComponent(ecs.ComponentTypeEquipment); ok {
			for _, itemID := range systems.WornIDs(ec.(*components.EquipmentComponent)) {
				keep[itemID] = true
			}
		}

		if lc, ok := entity.GetComponent(ecs.ComponentTypeItemIDList); ok {
			for _, itemID := range lc.(*components.ItemIDListComponent).ItemIDs {
				keep[itemID] = true
			}
		}
	}

	return keep
}

func (s *Session) InitializeItems(ctx context.Context) error {
	data, err := s.itemsClient.ListItemTemplates(ctx) // data from items service

	if err != nil {
		slog.Error("Error when attempting to get list of base armors for game creation.",
			"error", err,
		)
		return fmt.Errorf("listing item templates: %w", err)
	}

	// An empty catalogue is a degraded state, not a failure: the map is still playable,
	// it just has no loot on the ground. Seeding items must never stop a session starting.
	if data == nil || len(data.Items) == 0 {
		slog.Warn("No item templates available, session starts with no ground items.")
		return nil
	}

	pool, err := buildLootPool(data.Items)
	if err != nil {
		slog.Error("Error when attempting to build the loot pool during game creation.",
			"error", err,
		)
		return fmt.Errorf("building loot pool: %w", err)
	}
	s.itemPool = pool

	return nil
}

/**
* loadLootRarities fetches the rarity tiers drops roll against. Failure is not
* fatal: with no rarities, drops keep base stats and carry no rarity id.
**/
func (s *Session) loadLootRarities(ctx context.Context) []lootRarity {
	resp, err := s.itemsClient.ListItemRarities(ctx)
	if err != nil || resp == nil || len(resp.ItemRarities) == 0 {
		slog.Warn("No item rarities available, drops are unscaled with no rarity.",
			"error", err,
		)
		return nil
	}

	rarities := make([]lootRarity, 0, len(resp.ItemRarities))
	for _, r := range resp.ItemRarities {
		rarities = append(rarities, lootRarity{ID: r.Id, Code: r.RarityCode, DropRate: r.DropRateMultiplier})
	}
	return rarities
}

func (s *Session) IsAreaOccupied(placeArea PlaceArea) bool {
	for _, occupiedArea := range s.objectOccupiedPlaceAreas {
		if placeArea.X < occupiedArea.X+occupiedArea.W &&
			placeArea.X+placeArea.W > occupiedArea.X &&
			placeArea.Y < occupiedArea.Y+occupiedArea.H &&
			placeArea.Y+placeArea.H > occupiedArea.Y {
			return true
		}
	}
	return false
}

func (s *Session) CreateContainer() {
	containerW := constants.ContainerWidthRadius*2 + 20
	containerH := constants.ContainerHeightRadius*2 + 20
	for i := 0; i < 100; i++ {
		placeArea := PlaceArea{
			X: rand.Float64() * (s.mapWidth - containerW),
			Y: rand.Float64() * (s.mapHeight - containerH),
			W: containerW,
			H: containerH,
		}
		if !s.IsAreaOccupied(placeArea) {
			// placeArea is top-left with padding=10, convert to center for AddContainer
			containerX := placeArea.X + 10 + constants.ContainerWidthRadius
			containerY := placeArea.Y + 10 + constants.ContainerHeightRadius

			// a chest spawn point: a sack at SackShare (FS-1D6BX §Requirements 3)
			s.AddContainer(containerX, containerY, spawnedContainerKind(s.containerKindRand))
			s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, placeArea)
			break
		}
	}

}

// stairsPlacementAttempts is how many random spots the stairs try before the
// placement falls back to scanning the floor.
const stairsPlacementAttempts = 100

/**
* CreateStairs places the floor's stairs up through the occupied-area check.
*
* Unlike the chest, the stairs may not silently fail to place: a floor without
* them strands the party (FS-F6F88 §Requirements 7). Random spots come first, as
* for every other map object; if those run out, the floor is scanned in a grid
* for the first free spot; if the floor is full, they go in its middle.
**/
func (s *Session) CreateStairs() {
	// the footprint plus the same 10px padding a chest keeps
	const padding = 10.0
	w := 2*constants.StairsWidthRadius + 2*padding
	h := 2*constants.StairsHeightRadius + 2*padding

	place := func(area PlaceArea) {
		CreateStairsEntity(s.EntityManager, StairsConfig{X: area.X + area.W/2, Y: area.Y + area.H/2})
		s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, area)
	}

	for range stairsPlacementAttempts {
		area := PlaceArea{X: rand.Float64() * (s.mapWidth - w), Y: rand.Float64() * (s.mapHeight - h), W: w, H: h}
		if !s.IsAreaOccupied(area) {
			place(area)
			return
		}
	}

	for y := 0.0; y+h <= s.mapHeight; y += h / 2 {
		for x := 0.0; x+w <= s.mapWidth; x += w / 2 {
			area := PlaceArea{X: x, Y: y, W: w, H: h}
			if !s.IsAreaOccupied(area) {
				slog.Warn("Stairs placed by scan: random placement exhausted", "sessionID", s.ID)
				place(area)
				return
			}
		}
	}

	slog.Error("Stairs forced into the middle of the floor: no free spot", "sessionID", s.ID)
	place(PlaceArea{X: (s.mapWidth - w) / 2, Y: (s.mapHeight - h) / 2, W: w, H: h})
}

// runDoorWidth is how wide a run house's door is: two bodies, so a delver
// walks through without lining up, and two 40 px wall tiles. The one place the
// width is written (FS-MMA2H §A R1, R2).
const runDoorWidth = 80

func (s *Session) CreateBuilding(buildConfig Building) {
	buildingPadding := 60.0
	buildingW := buildConfig.W + buildingPadding*2
	buildingH := buildConfig.H + buildingPadding*2
	for i := 0; i < 100; i++ {
		placeArea := PlaceArea{
			X: rand.Float64() * (s.mapWidth - buildingW),
			Y: rand.Float64() * (s.mapHeight - buildingH),
			W: buildingW,
			H: buildingH,
		}
		if !s.IsAreaOccupied(placeArea) {
			s.AddBuilding(placeArea.X+buildingPadding, placeArea.Y+buildingPadding, buildConfig.W, buildConfig.H, 20, runDoorWidth)
			s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, placeArea)
			break
		}
	}
}

// Occupancy is how many players this world seats: for the hub, the count its cap is held to.
func (s *Session) Occupancy() int {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return len(s.playerIDToEntitiesID)
}
