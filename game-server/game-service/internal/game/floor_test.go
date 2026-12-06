package game

import (
	"context"
	"slices"
	"sync/atomic"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
	"github.com/darkphotonKN/barrowspire-server/common/passivetree"
	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/serializer"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// countingItemsClient is an items service that counts every call made to it.
// It hands out a catalogue and, to each delver, a loadout with one weapon.
type countingItemsClient struct {
	calls atomic.Int32
}

func (c *countingItemsClient) ListItemTemplates(_ context.Context) (*pb.ListItemTemplatesResponse, error) {
	c.calls.Add(1)
	return lootTemplates(true), nil
}

func (c *countingItemsClient) ListItemRarities(_ context.Context) (*pb.ListItemRaritiesResponse, error) {
	c.calls.Add(1)
	return pbRarities(), nil
}

func (c *countingItemsClient) CreateWeapon(_ context.Context, _ *pb.CreateWeaponRequest) (*pb.Weapon, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) GetWeaponWithTemplateByID(_ context.Context, _ *pb.GetWeaponRequest) (*pb.WeaponDetail, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) ListWeaponsWithTemplate(_ context.Context) (*pb.ListWeaponsResponse, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) ListArmorsWithTemplate(_ context.Context) (*pb.ListArmorsResponse, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) ListConsumablesWithTemplate(_ context.Context) (*pb.ListConsumablesResponse, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) GetLoadout(_ context.Context, _ *pb.GetLoadoutRequest) (*pb.GetLoadoutResponse, error) {
	c.calls.Add(1)
	return nil, nil
}

func (c *countingItemsClient) GetLoadoutWithItems(_ context.Context, _ *pb.GetLoadoutWithItemsRequest) (*pb.GetLoadoutWithItemsResponse, error) {
	c.calls.Add(1)
	return seaxLoadout(), nil
}

func (c *countingItemsClient) CheckOutRunGear(_ context.Context, _ *pb.CheckOutRunGearRequest) (*pb.CheckOutRunGearResponse, error) {
	c.calls.Add(1)
	return &pb.CheckOutRunGearResponse{Loadout: seaxLoadout()}, nil
}

// seaxLoadout is a loadout of one weapon.
func seaxLoadout() *pb.GetLoadoutWithItemsResponse {
	return &pb.GetLoadoutWithItemsResponse{
		Weapon: &pb.ItemInstance{
			Id:          uuid.NewString(),
			TemplateId:  uuid.NewString(),
			ItemType:    "weapon",
			Name:        "Barrow Seax",
			AttackPower: 7,
		},
	}
}

func (c *countingItemsClient) ListItemInstances(_ context.Context, _ *pb.ListItemInstancesRequest) (*pb.ListItemInstancesResponse, error) {
	c.calls.Add(1)
	return nil, nil
}

// testSpireHeight is the height a test's climb tops out at: a run rolls its own,
// so a test that reaches the top fixes it.
const testSpireHeight = 3

// fixSpireHeight stands in for the roll on an already built run-level entity.
// The escape plan drawn for the rolled height is brought inside the fixed one
// with no draw, the door to the top at most and the switch below it, so every
// test run still has its one door and switch (FS-36KZS §A R2-R3).
func fixSpireHeight(t *testing.T, s *Session) {
	t.Helper()
	currentFloor(t, s).Count = testSpireHeight
	if plan, ok := s.escapePlan(); ok {
		plan.DoorFloor = min(plan.DoorFloor, testSpireHeight)
		plan.SwitchFloor = min(plan.SwitchFloor, plan.DoorFloor-1)
	}
}

// newRun builds a run the way the server does, without starting its loops, so
// the test is the only thing touching the world. Its chest point holds a chest.
func newRun(t *testing.T, client *countingItemsClient, opts ...sessionOption) *Session {
	t.Helper()

	em := ecs.NewEntityManager()
	s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, em, &mockEventEmitter{}, client, RunBounds(), opts...)
	s.containerKindRand = chestsOnly
	s.InitialMapObjects(nil)
	s.InitialSystems()
	fixSpireHeight(t, s)

	return s
}

// entityIDsWith lists every entity in the world carrying a component.
func entityIDsWith(s *Session, componentType ecs.ComponentType) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, e := range s.EntityManager.GetAllEntities() {
		if e.HasComponent(componentType) {
			ids = append(ids, e.ID)
		}
	}
	return ids
}

func currentFloor(t *testing.T, s *Session) *components.FloorComponent {
	t.Helper()
	floor, ok := systems.CurrentFloor(s.EntityManager.GetAllEntities())
	require.True(t, ok, "a run always knows its floor")
	return floor
}

// heightDraw is a spawn source whose integer draw is fixed, to walk a table.
type heightDraw int

func (d heightDraw) Float64() float64 { return 0 }
func (d heightDraw) IntN(int) int     { return int(d) }

// Every height from 3 to 10 is drawn at exactly its share of the table, and the
// shares are the whole of it. FS-M8CSE §A Requirements 1-2.
func TestRollSpireHeight_DrawsEachHeightAtItsShare(t *testing.T) {
	want := map[int]int{3: 35, 4: 23, 5: 15, 6: 10, 7: 7, 8: 5, 9: 3, 10: 2}

	got := map[int]int{}
	for draw := range 100 {
		got[rollSpireHeight(heightDraw(draw))]++
	}

	assert.Equal(t, want, got)
}

// A seeded source lands only in 3-10, and rolls the same heights again.
// FS-M8CSE §A Requirements 1-2.
func TestRollSpireHeight_SeededStaysInRangeAndRepeats(t *testing.T) {
	for seed := uint64(1); seed <= 200; seed++ {
		first, second := seededSpawns(seed), seededSpawns(seed)
		for range 50 {
			height := rollSpireHeight(first)
			assert.GreaterOrEqual(t, height, 3, "seed %d", seed)
			assert.LessOrEqual(t, height, 10, "seed %d", seed)
			assert.Equal(t, height, rollSpireHeight(second), "seed %d", seed)
		}
	}
}

// A run's height is rolled once, from its spawn source, when its run-level
// entity is made. FS-M8CSE §A Requirements 1-3.
func TestInitialSystems_RollsTheHeightFromTheSpawnSource(t *testing.T) {
	for seed := uint64(1); seed <= 50; seed++ {
		s := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, &countingItemsClient{}, RunBounds())
		s.spawnRand = seededSpawns(seed)

		s.InitialSystems()

		floor := currentFloor(t, s)
		assert.Equal(t, firstFloor, floor.Depth, "seed %d", seed)
		assert.Equal(t, rollSpireHeight(seededSpawns(seed)), floor.Count, "seed %d", seed)
	}
}

// The top floor is wherever the run's own height says: below it stairs, on it
// none and the guaranteed boss, on a dungeon and on a fallback floor alike, and
// the height stands through the climb. FS-M8CSE §A Requirements 3-4, §C R15.
func TestClimb_TheRollsHeightPlacesTheTopFloor(t *testing.T) {
	tests := []struct {
		name     string
		fallback bool
	}{
		{"dungeon floors", false},
		{"floors of buildings a failed generation leaves", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			const height = 5
			s, _ := dungeonRun(t, 21, 2, 0)
			currentFloor(t, s).Count = height
			if tt.fallback {
				failGeneration(s)
			}

			for depth := 2; depth <= height; depth++ {
				require.NoError(t, s.stepFloor(components.StairsUp))
				assert.Equal(t, height, currentFloor(t, s).Count, "the height is fixed for the run")

				if depth < height {
					assert.Len(t, stairsUpIDs(s), 1, "floor %d has stairs", depth)
					continue
				}
				assert.Empty(t, stairsUpIDs(s), "the top floor has none")
				// FS-C8VM7 §D R26: a champion stands where the demon stood
				assert.Len(t, bossesIn(s)[championKey], 1, "the top floor holds its boss")
			}

			before := len(s.EntityManager.GetAllEntities())
			assert.ErrorIs(t, s.stepFloor(components.StairsUp), ErrTopFloor)
			assert.Equal(t, height, currentFloor(t, s).Depth)
			assert.Len(t, s.EntityManager.GetAllEntities(), before, "nothing was cleared")
		})
	}
}

// FS-F6F88 §Requirements 1, 2, 5, 8.
func TestNewRun_StartsOnTheFirstFloor(t *testing.T) {
	s := newRun(t, &countingItemsClient{})

	assert.Equal(t, 1, currentFloor(t, s).Depth)

	// floor 1 is a dungeon: its stairs, no escape door or switch (FS-5FZ4J
	// §A R6), and no buildings (FS-KE075 §B R10)
	assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeEscapeDoor))
	assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeSwitch))
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeStairs), 1)
	assert.Empty(t, buildingDoorIDs(s), "a dungeon floor has no building doors, only its gate")
}

// party is a run with two delvers on it: one carrying a weapon from their
// loadout and an item picked out of the chest, and one who has fallen. The chest
// is opened with items left in it, an item lies on the ground and a projectile is
// in flight.
type party struct {
	s                *Session
	carrier, fallen  uuid.UUID // player ids
	carriedItemIDs   []uuid.UUID
	pickedUpItemID   uuid.UUID
	chestItemIDs     []uuid.UUID
	groundItemID     uuid.UUID
	projectileID     uuid.UUID
	runLevelEntityID uuid.UUID
}

func delverEntity(t *testing.T, s *Session, playerID uuid.UUID) *ecs.Entity {
	t.Helper()
	entityID, ok := s.playerIDToEntitiesID[playerID]
	require.True(t, ok, "player is not in this world")
	entity, ok := s.EntityManager.GetEntity(entityID)
	require.True(t, ok, "delver entity is gone")
	return entity
}

func newParty(t *testing.T, client *countingItemsClient) *party {
	t.Helper()
	s := newRun(t, client)
	p := &party{s: s, carrier: uuid.New(), fallen: uuid.New()}

	s.AddPlayer(p.carrier, types.CharacterInPlay{Name: "Wren", Class: "warrior"}, "")
	s.AddPlayer(p.fallen, types.CharacterInPlay{Name: "Kaelen", Class: "mage"}, "")

	carrier := delverEntity(t, s, p.carrier)

	// every delver arrives wielding their loadout weapon, the fallen one too
	for _, playerID := range []uuid.UUID{p.carrier, p.fallen} {
		eq, _ := delverEntity(t, s, playerID).GetComponent(ecs.ComponentTypeEquipment)
		weaponID := eq.(*components.EquipmentComponent).WeaponSlot
		require.NotNil(t, weaponID, "the loadout put a weapon in the delver's hand")
		p.carriedItemIDs = append(p.carriedItemIDs, *weaponID)
	}

	// open a chest and take one item out of it, leaving the rest; floor 1 is
	// a dungeon with a container in many rooms (FS-KE075 §B R15)
	containers := entityIDsWith(s, ecs.ComponentTypeContainer)
	require.NotEmpty(t, containers, "floor 1 holds containers")
	chest, _ := s.EntityManager.GetEntity(containers[0])
	kept := s.chestRand
	s.chestRand = fixedRand{f: chestRollsTwo}
	plunder, err := s.generateItems(components.ContainerKindChest)
	s.chestRand = kept
	loot := plunder.Items
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(loot), 2)
	p.pickedUpItemID, p.chestItemIDs = loot[0], loot[1:]
	chestList, _ := chest.GetComponent(ecs.ComponentTypeItemIDList)
	chestList.(*components.ItemIDListComponent).ItemIDs = p.chestItemIDs
	satchel, _ := carrier.GetComponent(ecs.ComponentTypeItemIDList)
	satchel.(*components.ItemIDListComponent).ItemIDs = []uuid.UUID{p.pickedUpItemID}
	p.carriedItemIDs = append(p.carriedItemIDs, p.pickedUpItemID)

	p.groundItemID = s.AddItem(*lootTemplateConfig())

	projectile := s.EntityManager.CreateEntity()
	projectile.AddComponent(components.NewProjectileComponent(components.AttackSnapshot{AttackerEntityID: carrier.ID}, 300, 400, 8, "fireball"))
	projectile.AddComponent(components.NewTransformComponent(200, 200))
	projectile.AddComponent(components.NewVelocityComponent(1, 0, 300))
	p.projectileID = projectile.ID

	// the fallen delver
	fallen := delverEntity(t, s, p.fallen)
	hc, _ := fallen.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 0
	hc.(*components.HealthComponent).IsEliminated = true
	s.eliminations[p.fallen] = 0

	runLevel := entityIDsWith(s, ecs.ComponentTypeMatchProgress)
	require.Len(t, runLevel, 1)
	p.runLevelEntityID = runLevel[0]

	return p
}

func lootTemplateConfig() *types.ItemConfig {
	return &types.ItemConfig{TemplateID: uuid.New(), ItemType: "consumable", Name: "Lesser Heal Potion", HealingAmount: 10}
}

// persistentIDs is everything a floor change must keep: every delver, every item
// a delver wears or carries, and the run-level entity. FS-F6F88 §Requirements 10–12.
func (p *party) persistentIDs(t *testing.T) map[uuid.UUID]bool {
	t.Helper()
	keep := map[uuid.UUID]bool{p.runLevelEntityID: true}
	for _, playerID := range []uuid.UUID{p.carrier, p.fallen} {
		keep[delverEntity(t, p.s, playerID).ID] = true
	}
	for _, id := range p.carriedItemIDs {
		keep[id] = true
	}
	return keep
}

// floorIDs is every entity in the world that belongs to the current floor.
func (p *party) floorIDs(t *testing.T) map[uuid.UUID]bool {
	t.Helper()
	keep := p.persistentIDs(t)
	floor := map[uuid.UUID]bool{}
	for _, e := range p.s.EntityManager.GetAllEntities() {
		if !keep[e.ID] {
			floor[e.ID] = true
		}
	}
	return floor
}

// assertOnlyNewFloorAndPersistent is the leak check: the world holds the new
// floor's layout, the delvers, what they carry and the run-level entity, and
// nothing that belonged to the floor before.
func assertOnlyNewFloorAndPersistent(t *testing.T, p *party, previousFloor map[uuid.UUID]bool) {
	t.Helper()
	s := p.s
	keep := p.persistentIDs(t)

	for id := range keep {
		_, exists := s.EntityManager.GetEntity(id)
		assert.True(t, exists, "a persistent entity %s was cleared", id)
	}
	for id := range previousFloor {
		_, exists := s.EntityManager.GetEntity(id)
		assert.False(t, exists, "entity %s from the previous floor survived", id)
	}
	for _, id := range append([]uuid.UUID{p.groundItemID, p.projectileID}, p.chestItemIDs...) {
		_, exists := s.EntityManager.GetEntity(id)
		assert.False(t, exists, "ground item, chest content or projectile %s survived", id)
	}

	// counted by kind
	doors := len(buildingDoorIDs(s))
	walls := len(entityIDsWith(s, ecs.ComponentTypeWall))
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypePlayer), 2, "delvers")
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeItem), len(p.carriedItemIDs), "only carried items")
	assert.Len(t, entityIDsWith(s, ecs.ComponentTypeMatchProgress), 1, "run-level entity")
	// the escape door or switch only on the floor the escape plan names
	// (FS-36KZS §A R8, §D R26)
	escapeDoors, switches := entityIDsWith(s, ecs.ComponentTypeEscapeDoor), entityIDsWith(s, ecs.ComponentTypeSwitch)
	switch s.owedAt(currentFloor(t, s).Depth) {
	case owedEscapeDoor:
		assert.Len(t, escapeDoors, 1, "escape door")
		assert.Empty(t, switches, "switch")
	case owedSwitch:
		assert.Empty(t, escapeDoors, "escape door")
		assert.Len(t, switches, 1, "switch")
	default:
		assert.Empty(t, escapeDoors, "escape door")
		assert.Empty(t, switches, "switch")
	}
	assert.Empty(t, entityIDsWith(s, ecs.ComponentTypeProjectile), "projectiles")

	// the new floor is populated afresh; every monster is a floor entity
	monsters := len(entityIDsWith(s, ecs.ComponentTypeEnemy))
	assert.NotZero(t, monsters, "the new floor has its own monsters")

	if s.dungeon != nil {
		assert.Zero(t, doors, "a dungeon floor has no buildings")
		assert.Len(t, entityIDsWith(s, ecs.ComponentTypeWall), len(s.dungeon.layout.Walls), "the new layout's walls")
	} else {
		assert.LessOrEqual(t, len(entityIDsWith(s, ecs.ComponentTypeContainer)), 1, "chest")
		assert.GreaterOrEqual(t, doors, 1, "buildings place on the new floor")
		assert.LessOrEqual(t, doors, 3)
		assert.Equal(t, 5*doors, walls, "five walls per building")
		assert.LessOrEqual(t, monsters, MonsterCountMax+2, "the standard count, plus at most a demon and a blood demon")
	}

	// the way up, below the top floor only
	stairs := len(stairsUpIDs(s))
	wantStairs := 0
	if currentFloor(t, s).Depth < testSpireHeight {
		wantStairs = 1
	}
	assert.Equal(t, wantStairs, stairs, "stairs")
	// and the way down, above the first floor (FS-2A6D8 §D R20)
	stairsDown := len(stairsOf(s, components.StairsDown))
	assert.Equal(t, 1, stairsDown, "stairs down")
	stairs += stairsDown

	// a tome run (FS-3103M, 2% of runs) also lays its tome or altar on the floor
	tomeAndAltar := len(entityIDsWith(s, ecs.ComponentTypeTome)) + len(entityIDsWith(s, ecs.ComponentTypeAltar))
	// and a floor's respites: a fountain on half of floors 2+, the hallowed
	// altar in 30% of runs (FS-5FZ4J §G R40, R42), the wandering merchant on
	// a third of floors 2+ (FS-9JV5K §A R1), the Altar of Transferring Light
	// on a fifth of floors 2+ (FS-544VP §A R6)
	respites := len(entityIDsWith(s, ecs.ComponentTypeFountain)) + len(entityIDsWith(s, ecs.ComponentTypeHallowedAltar)) +
		len(entityIDsWith(s, ecs.ComponentTypeMerchant)) + len(entityIDsWith(s, ecs.ComponentTypeTransferAltar))

	total := len(s.EntityManager.GetAllEntities())
	// a sealed floor's gate, seals, their pieces and its lore pieces, a mural
	// or a shrine (FS-5FZ4J §B, §C R15, §F R39)
	sealed := len(entityIDsWith(s, ecs.ComponentTypeBarrier)) + len(entityIDsWith(s, ecs.ComponentTypeSeal)) +
		len(entityIDsWith(s, ecs.ComponentTypeSealPiece)) + len(entityIDsWith(s, ecs.ComponentTypeLorePiece))
	// a dungeon floor's traps (FS-5FZ4J §D R23), with a chasm's or a dais's
	// ledge spike plates on top of its count (FS-5FZ4J §E R33, FS-9TR4A §B);
	// a floor of buildings has none
	traps := len(entityIDsWith(s, ecs.ComponentTypeTrap))
	if s.dungeon != nil {
		assert.Equal(t, trapCount(currentFloor(t, s).Depth), traps-ledgeSpikes(s, s.dungeon), "the new floor's own traps")
	} else {
		assert.Zero(t, traps, "a floor of buildings has no traps")
	}
	// a floor's encounter, its NPCs and the Captives' cage and key (FS-4EC7Z
	// §A R1-R3, §D R13)
	encounters := len(entityIDsWith(s, ecs.ComponentTypeEncounter)) + len(entityIDsWith(s, ecs.ComponentTypeEncounterNPC)) +
		len(entityIDsWith(s, ecs.ComponentTypeCage)) + len(entityIDsWith(s, ecs.ComponentTypeCageKey))
	// a floor's challenge room and its pieces, its chest a container
	// (FS-9TR4A §A R11, §B R14)
	challenges := len(entityIDsWith(s, ecs.ComponentTypeChallenge)) + len(entityIDsWith(s, ecs.ComponentTypeChallengePiece))
	floorKinds := doors + walls + len(escapeDoors) + len(switches) + len(entityIDsWith(s, ecs.ComponentTypeContainer)) + monsters + stairs + tomeAndAltar + respites + sealed + traps + encounters + challenges
	assert.Equal(t, len(keep)+floorKinds, total, "nothing else is in the world")
}

// ledgeSpikes is the spike plates a floor's chasm or dais lays along its ledge,
// on top of the floor's trap count: a chasm's on its spike cells, a dais's in
// its room, which the floor's own traps keep out of.
func ledgeSpikes(s *Session, d *dungeonFloor) int {
	var chasmSpikes []components.Cell
	if d.chasm != nil {
		chasmSpikes = d.chasm.spikes
	}
	daisRooms := map[int]bool{}
	for _, c := range d.challenges {
		if c.kind == components.ChallengeDais && c.state != nil {
			daisRooms[c.room] = true
		}
	}
	n := 0
	for _, e := range trapsOf(s) {
		trap := trapOf(e)
		at := d.cellCentre(trap.Cell)
		if slices.Contains(chasmSpikes, trap.Cell) || daisRooms[d.roomAt(at.x, at.y)] {
			n++
		}
	}
	return n
}

// A floor change clears the floor and nothing else, and does it again on the
// next climb. FS-F6F88 §Requirements 9–12; AC "Regeneration is leak-free".
func TestRegenerateFloor_KeepsOnlyTheNewFloorAndWhatThePartyCarries(t *testing.T) {
	tests := []struct {
		name     string
		fallback bool
	}{
		{"climbing into dungeon floors", false},
		{"climbing into floors of buildings a failed generation leaves", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := newParty(t, &countingItemsClient{})
			s := p.s
			if tt.fallback {
				failGeneration(s)
			}

			for wantDepth := 2; wantDepth <= 3; wantDepth++ {
				previousFloor := p.floorIDs(t)

				require.NoError(t, s.stepFloor(components.StairsUp))

				assert.Equal(t, wantDepth, currentFloor(t, s).Depth)
				assertOnlyNewFloorAndPersistent(t, p, previousFloor)
			}
		})
	}
}

// Whatever the session remembers about a floor starts fresh on the next one. A
// stale occupied-area list is the dangerous one: it stops the new floor's
// buildings placing. FS-F6F88 §Requirements 13.
func TestRegenerateFloor_ResetsPerFloorBookkeeping(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s

	// the old floor's areas cover the whole map: left in place, nothing could place
	s.objectOccupiedPlaceAreas = append(s.objectOccupiedPlaceAreas, PlaceArea{X: 0, Y: 0, W: constants.MapWidth, H: constants.MapHeight})
	s.containerInteractedCache[uuid.New()] = true
	s.playerInteractedCache[delverEntity(t, s, p.carrier).ID] = true

	// on a floor of buildings, where every object holds an occupied area
	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))

	doors := entityIDsWith(s, ecs.ComponentTypeDoor)
	containers := entityIDsWith(s, ecs.ComponentTypeContainer)
	assert.NotEmpty(t, doors, "the new floor's buildings place")
	stairs := entityIDsWith(s, ecs.ComponentTypeStairs)
	// the escape door or switch only on the floor the run's escape plan names
	// (FS-36KZS §A R8)
	owed := len(entityIDsWith(s, ecs.ComponentTypeEscapeDoor)) + len(entityIDsWith(s, ecs.ComponentTypeSwitch))
	// +1: the party's formation, reserved once it stands
	assert.Len(t, s.objectOccupiedPlaceAreas, len(doors)+len(containers)+owed+len(stairs)+1,
		"the occupied areas are the new floor's buildings, chest, what the floor owes, stairs and party, and nothing else")

	assert.Empty(t, s.containerInteractedCache, "interaction caches start fresh")
	assert.Empty(t, s.playerInteractedCache, "interaction caches start fresh")
}

// Living delvers are set down on the new floor, standing still and with no
// attack aimed at the old floor. The dead stay behind, out of every later
// broadcast, and the escaped are untouched. Records and accounting persist.
// FS-F6F88 §Requirements 11, 13, 15.
func TestRegenerateFloor_MovesTheLivingAndLeavesTheDeadBehind(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	s.stateSerializer = serializer.NewStateSerializer(s.EntityManager, nil)

	escaped := uuid.New()
	s.AddPlayer(escaped, types.CharacterInPlay{Name: "Isolde", Class: "archer"}, "")
	escapedPlayer, _ := delverEntity(t, s, escaped).GetComponent(ecs.ComponentTypePlayer)
	escapedPlayer.(*components.PlayerComponent).Escape = true
	escapedAt := *transformOf(t, delverEntity(t, s, escaped))

	carrier := delverEntity(t, s, p.carrier)
	vc, _ := carrier.GetComponent(ecs.ComponentTypeVelocity)
	velocity := vc.(*components.VelocityComponent)
	velocity.VX, velocity.VY = 1, -1
	require.NoError(t, s.handleAttack(p.carrier, p.projectileID))
	require.NoError(t, s.handleCastSkill(p.carrier, "slash", 10, 10))

	statsBefore := map[uuid.UUID]components.StatsComponent{}
	for _, id := range []uuid.UUID{p.carrier, p.fallen, escaped} {
		sc, _ := delverEntity(t, s, id).GetComponent(ecs.ComponentTypeStats)
		statsBefore[id] = *sc.(*components.StatsComponent)
	}
	eliminationsBefore := map[uuid.UUID]int{p.fallen: 0}

	require.NoError(t, s.stepFloor(components.StairsUp))

	// the living
	at := transformOf(t, carrier)
	assert.True(t, at.X >= constants.PlayerRadius && at.X <= s.mapWidth-constants.PlayerRadius, "x in bounds")
	assert.True(t, at.Y >= constants.PlayerRadius && at.Y <= s.mapHeight-constants.PlayerRadius, "y in bounds")
	assert.Zero(t, velocity.VX)
	assert.Zero(t, velocity.VY)
	ic, _ := carrier.GetComponent(ecs.ComponentTypeAttackIntent)
	assert.Empty(t, ic.(*components.AttackIntentComponent).Pending, "no attack outlives the floor it was aimed at")

	// the escaped are not placed on the new floor
	assert.Equal(t, escapedAt, *transformOf(t, delverEntity(t, s, escaped)))

	// records persist
	assert.Equal(t, eliminationsBefore, s.eliminations)
	for id, before := range statsBefore {
		sc, _ := delverEntity(t, s, id).GetComponent(ecs.ComponentTypeStats)
		assert.Equal(t, before, *sc.(*components.StatsComponent), "stats unchanged")
	}

	// what the next broadcast shows
	state, err := s.stateSerializer.SerializeBackendState(context.Background(), s.ID, s.worldType, s.EntityManager.GetAllEntities())
	require.NoError(t, err)
	assert.Contains(t, state.Players, p.carrier)
	assert.NotContains(t, state.Players, p.fallen, "the dead are not a body on the new floor")
	assert.NotContains(t, state.Players, escaped)
	assert.Equal(t, 1, state.EscapedCount, "escaped count unchanged")
	assert.Equal(t, 2, state.Floor)
}

// A Guardian's Last Stand, spent on one floor, saves them again on the next.
// FS-E1ZDG §C R12; §Acceptance Criteria "Guardian".
func TestRegenerateFloor_ReadiesTheGuardiansLastStand(t *testing.T) {
	s := newRun(t, &countingItemsClient{})
	guardian := uuid.New()
	s.AddPlayer(guardian, types.CharacterInPlay{Name: "Wren", Class: "warrior", PassiveRanks: passivetree.Ranks{"warrior.t6a": 1}}, "")
	body := delverEntity(t, s, guardian)
	hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
	health := hc.(*components.HealthComponent)

	combat := systems.NewCombatSystem(s.EntityManager, func() float64 { return 0.999 }, systems.PlayerDamageOff, UniqueEffects)
	killingBlow := func() {
		combat.Update(1.0/30, s.EntityManager.GetAllEntities(), []systems.Impact{{
			TargetEntityID: body.ID,
			Attack: components.AttackSnapshot{
				AttackerEntityID: uuid.New(), Kind: components.AttackMonsterStrike, FromMonster: true,
				DamageType: components.DamagePhysical, Power: 5000, Coefficient: 1,
			},
		}})
	}

	killingBlow()
	require.Equal(t, 1, health.CurrentHealth, "saved on floor 1")
	require.NoError(t, s.stepFloor(components.StairsUp))

	killingBlow()
	assert.Equal(t, 1, health.CurrentHealth, "saved again on floor 2")
	killingBlow()
	assert.Zero(t, health.CurrentHealth, "once on floor 2")
}

func transformOf(t *testing.T, e *ecs.Entity) *components.TransformComponent {
	t.Helper()
	tc, ok := e.GetComponent(ecs.ComponentTypeTransform)
	require.True(t, ok)
	return tc.(*components.TransformComponent)
}

// A delver standing where an old-floor wall stood walks straight through the
// space: collision resolves only against the new floor. FS-F6F88 AC "Movement
// collision on the new floor".
func TestRegenerateFloor_OldWallsNoLongerBlock(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s

	// fence the old floor with thin full-height walls every 100px, so wherever
	// the delver ends up, an old wall stands a step in front of them
	const spacing, thickness = 100.0, 10.0
	for x := spacing; x < constants.MapWidth; x += spacing {
		CreateWallEntity(s.EntityManager, WallConfig{X: x, Y: 0, Width: thickness, Height: constants.MapHeight}, uuid.New())
	}

	oldFloor := p.floorIDs(t)
	require.NoError(t, s.stepFloor(components.StairsUp))

	// keep the fallen body out of the way of the spatial hash
	*transformOf(t, delverEntity(t, s, p.fallen)) = components.TransformComponent{X: 5, Y: 5}

	// find a spot just short of where an old fence wall stood, clear of the new floor's walls and doors
	x, y, found := 0.0, 0.0, false
	for fx := spacing; fx < constants.MapWidth-spacing && !found; fx += spacing {
		for cy := 2 * constants.PlayerRadius; cy < constants.MapHeight-2*constants.PlayerRadius && !found; cy += 2 * constants.PlayerRadius {
			cx := fx - constants.PlayerRadius - 3
			if clearOfNewFloorObstacles(s, oldFloor, cx-60, cy-60, 160, 120) {
				x, y, found = cx, cy, true
			}
		}
	}
	require.True(t, found, "the new floor leaves some open ground")

	carrier := delverEntity(t, s, p.carrier)
	*transformOf(t, carrier) = components.TransformComponent{X: x, Y: y}
	vc, _ := carrier.GetComponent(ecs.ComponentTypeVelocity)
	vc.(*components.VelocityComponent).VX = 1

	// one delver of two is down; the carrier is still in play, so the co-op rule
	// keeps the run going. Buffered so a wrong end signal cannot hang the test
	s.endSessionCh = make(chan bool, 1)
	ticks(s, ticksToWalk(10))

	moved := transformOf(t, carrier).X - x
	assert.Greater(t, moved, 5.0, "an old-floor wall still blocked the delver")
}

// clearOfNewFloorObstacles reports whether no new-floor wall, door or monster overlaps a box.
func clearOfNewFloorObstacles(s *Session, oldFloor map[uuid.UUID]bool, x, y, w, h float64) bool {
	for _, e := range s.EntityManager.GetAllEntities() {
		if oldFloor[e.ID] {
			continue
		}
		tc, _ := e.GetComponent(ecs.ComponentTypeTransform)
		if tc == nil {
			continue
		}
		at := tc.(*components.TransformComponent)

		var ox, oy, ow, oh float64
		if wc, ok := e.GetComponent(ecs.ComponentTypeWall); ok {
			ox, oy = at.X, at.Y
			ow, oh = wc.(*components.WallComponent).Width, wc.(*components.WallComponent).Height
		} else if dc, ok := e.GetComponent(ecs.ComponentTypeDoor); ok {
			ox, oy = at.X, at.Y
			ow, oh = dc.(*components.DoorComponent).Width, dc.(*components.DoorComponent).Height
		} else if e.HasComponent(ecs.ComponentTypeEnemy) {
			// the new floor's monsters are bodies in the way too
			r := constants.PlayerRadius
			ox, oy, ow, oh = at.X-r, at.Y-r, 2*r, 2*r
		} else {
			continue
		}
		if x < ox+ow && x+w > ox && y < oy+oh && y+h > oy {
			return false
		}
	}
	return true
}

// The item catalogue and rarities are loaded once per run; a floor change asks
// the items service for nothing. FS-F6F88 §Requirements 14.
func TestRegenerateFloor_MakesNoItemsServiceCall(t *testing.T) {
	client := &countingItemsClient{}
	p := newParty(t, client)
	poolBefore := p.s.itemPool.count()
	callsBefore := client.calls.Load()

	require.NoError(t, p.s.stepFloor(components.StairsUp))
	require.NoError(t, p.s.stepFloor(components.StairsUp))

	assert.Equal(t, callsBefore, client.calls.Load())
	assert.Equal(t, poolBefore, p.s.itemPool.count(), "the loot pool is not loaded twice")
}

// Carried items keep their entity id and stats; FS-F6F88 §Requirements 12.
func TestRegenerateFloor_CarriedItemsKeepIDAndStats(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	before := map[uuid.UUID]components.ItemComponent{}
	for _, id := range p.carriedItemIDs {
		e, ok := p.s.EntityManager.GetEntity(id)
		require.True(t, ok)
		ic, _ := e.GetComponent(ecs.ComponentTypeItem)
		before[id] = *ic.(*components.ItemComponent)
	}

	require.NoError(t, p.s.stepFloor(components.StairsUp))

	for id, want := range before {
		e, ok := p.s.EntityManager.GetEntity(id)
		require.True(t, ok, "carried item %s was lost", id)
		ic, _ := e.GetComponent(ecs.ComponentTypeItem)
		assert.Equal(t, want, *ic.(*components.ItemComponent))
	}
}

// The first state serialized after a floor change shows only the new floor.
// FS-F6F88 §Requirements 16.
func TestRegenerateFloor_NextBroadcastHoldsOnlyTheNewFloor(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s
	oldFloor := p.floorIDs(t)

	// a floor of buildings: its walls are entities, named on the map by id
	failGeneration(s)
	require.NoError(t, s.stepFloor(components.StairsUp))

	state, err := serializer.NewStateSerializer(s.EntityManager, nil).SerializeBackendState(
		context.Background(), s.ID, s.worldType, s.EntityManager.GetAllEntities())
	require.NoError(t, err)

	// a run's walls are its floor map's, never its state's (FS-KE075 §F R34)
	assert.Empty(t, state.Walls)
	floorMap, ok := s.FloorMapMessage()
	require.True(t, ok)
	shown := []uuid.UUID{}
	for _, w := range floorMap.Payload["walls"].([]*types.WallState) {
		shown = append(shown, w.EntityID)
	}
	for _, d := range state.Doors {
		shown = append(shown, d.EntityID)
	}
	for _, c := range state.Containers {
		shown = append(shown, c.EntityID)
		assert.Empty(t, c.Items, "the new chest is unopened")
	}
	for _, d := range state.EscapeDoor {
		shown = append(shown, d.EntityID)
	}
	for _, sw := range state.Switch {
		shown = append(shown, sw.EntityID)
	}
	for _, pr := range state.Projectiles {
		shown = append(shown, pr.EntityID)
	}

	require.NotEmpty(t, shown)
	for _, id := range shown {
		assert.False(t, oldFloor[id], "entity %s from the previous floor was broadcast", id)
		_, exists := s.EntityManager.GetEntity(id)
		assert.True(t, exists)
	}
	assert.Empty(t, state.Projectiles)
}

// A floor change never ends the run, not even on reaching the top.
// FS-F6F88 §Requirements 24.
func TestRegenerateFloor_NeverSignalsRunEnd(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	p.s.endSessionCh = make(chan bool, 1)

	require.NoError(t, p.s.stepFloor(components.StairsUp))
	require.NoError(t, p.s.stepFloor(components.StairsUp))

	assert.Equal(t, 3, currentFloor(t, p.s).Depth, "on the top floor")
	assert.Empty(t, p.s.endSessionCh)
}

// The top floor has nothing above it. FS-F6F88 §Requirements 1–2.
func TestRegenerateFloor_RefusesAboveTheTop(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	require.NoError(t, p.s.stepFloor(components.StairsUp))
	require.NoError(t, p.s.stepFloor(components.StairsUp))
	before := len(p.s.EntityManager.GetAllEntities())

	err := p.s.stepFloor(components.StairsUp)

	assert.ErrorIs(t, err, ErrTopFloor)
	assert.Equal(t, 3, currentFloor(t, p.s).Depth)
	assert.Equal(t, before, len(p.s.EntityManager.GetAllEntities()), "nothing was cleared")
}

// Items carried up from a lower floor are in the run's end-of-match state.
// World-level: see FS-F6F88 §Edge States on the end-of-run ordering defect.
// FS-F6F88 §Requirements 25.
func TestRegenerateFloor_EndOfMatchStateListsItemsFromEarlierFloors(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	pickedUp, _ := p.s.EntityManager.GetEntity(p.pickedUpItemID)
	ic, _ := pickedUp.GetComponent(ecs.ComponentTypeItem)
	pickedUpName := ic.(*components.ItemComponent).Name

	require.NoError(t, p.s.stepFloor(components.StairsUp))

	raw := p.s.getRawMatchState(nil)

	var carrier *types.RawPlayerState
	for i := range raw.Players {
		if raw.Players[i].MemberID == p.carrier.String() {
			carrier = &raw.Players[i]
		}
	}
	require.NotNil(t, carrier, "the carrier is in the end-of-match state")
	require.Len(t, carrier.Inventory, 1)
	assert.Equal(t, pickedUpName, carrier.Inventory[0].Name)
	require.NotNil(t, carrier.Equipment.WeaponSlot)
	assert.Equal(t, "Barrow Seax", carrier.Equipment.WeaponSlot.Name)
}

// A floor change asked for from anywhere is applied by the loop, between ticks,
// and however many times it was asked for before the loop got to it, it happens
// once. FS-F6F88 §Requirements 16, 21.
func TestRequestFloorChange_AppliedOnceBetweenTicks(t *testing.T) {
	p := newParty(t, &countingItemsClient{})
	s := p.s

	stairs := entityIDsWith(s, ecs.ComponentTypeStairs)
	require.Len(t, stairs, 1)
	s.requestFloorChange(stairs[0])
	s.requestFloorChange(stairs[0])
	assert.Equal(t, 1, currentFloor(t, s).Depth, "a request alone changes nothing mid-tick")

	s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, s).Depth)

	s.applyRequestedFloorChange()
	assert.Equal(t, 2, currentFloor(t, s).Depth, "the request was consumed")
}
