package game

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
	"testing"

	pb "github.com/darkphotonKN/barrowspire-server/common/api/proto/items"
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

// FS-X2F2H §Requirements 3–6, 11–15, 49. I-X2F2H-1.

// builtField is a channel of the Meadows with its map, not started: the test is
// the only thing ticking it.
func builtField(t *testing.T) *Session {
	t.Helper()

	place := GentleMeadows()
	layout, err := place.Layout.Layout()
	require.NoError(t, err)

	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, layout)
	return field
}

// fieldLoadout is a level-3 character's equipped loadout: a sword they can wear
// and a helm two levels above them.
func fieldLoadout() *pb.GetLoadoutWithItemsResponse {
	return &pb.GetLoadoutWithItemsResponse{
		Weapon: &pb.ItemInstance{
			Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "weapon",
			Name: "Seax", RequiredLevel: 3,
		},
		Head: &pb.ItemInstance{
			Id: uuid.NewString(), TemplateId: uuid.NewString(), ItemType: "armor",
			ArmorSlot: "head", Name: "Barrow Helm", RequiredLevel: 5,
		},
	}
}

// fieldGear is fieldLoadout checked out, with an empty bag.
func fieldGear() *pb.CheckOutRunGearResponse {
	return &pb.CheckOutRunGearResponse{Loadout: fieldLoadout()}
}

var fieldWren = types.CharacterInPlay{ID: uuid.New(), Name: "Wren", Class: "warrior", Level: 3, Experience: 900}

// The Meadows, the Fen, the Wayfarers' Road, the Greywold Barrens, the
// Ashmar Sands, Castle Varnhold's four floors, the Tomb of the Veiled Queen,
// the Tomb of the Scribe-Priest's two levels, the Tomb of the Nine Kings'
// two levels and Ain Veshan are registered, and no Forest. R4;
// FS-T1V3G §A R1, §F R37; FS-W7RM2 §A R3;
// FS-94CK3 §A R1; FS-RSRDG §A R1, §B R10; FS-R1SG7 §A R1, R3.
func TestFieldPlaces_RegistersEveryHandLaidField(t *testing.T) {
	places := FieldPlaces()

	require.Len(t, places, 15)
	assert.Equal(t, FieldGentleMeadows, places[0].ID)
	assert.Equal(t, FieldForlornFen, places[1].ID)
	assert.Equal(t, FieldWayfarersRoad, places[2].ID)
	assert.Equal(t, FieldGreywoldBarrens, places[3].ID)
	assert.Equal(t, FieldAshmarSands, places[4].ID)
	assert.Equal(t, FieldVarnholdHall, places[5].ID)
	assert.Equal(t, FieldVarnholdGalleries, places[6].ID)
	assert.Equal(t, FieldVarnholdQuarters, places[7].ID)
	assert.Equal(t, FieldVarnholdKeep, places[8].ID)
	assert.Equal(t, FieldTombVeiledQueen, places[9].ID)
	assert.Equal(t, FieldTombScribePriest1, places[10].ID)
	assert.Equal(t, FieldTombScribePriest2, places[11].ID)
	assert.Equal(t, FieldTombNineKings1, places[12].ID)
	assert.Equal(t, FieldTombNineKings2, places[13].ID)
	assert.Equal(t, FieldAinVeshan, places[14].ID)
	for _, place := range places {
		assert.NotEqual(t, FieldID("forlorn_forest"), place.ID, "the Forest is retired")
	}
}

// A body is set down at the road home's arrival, else at its first gate's,
// and at the place's named origin only when it has no gate at all, never at
// the map's corner: an interior naming an origin away from its door still
// seats a body by the door. FS-W7RM2 §C R12; FS-JMQ16 §D R18.
func TestFieldPlace_HomeArrivalIsTheNamedOriginOnlyWithNoGate(t *testing.T) {
	gateless := WayfarersRoad()
	gateless.Gates = nil
	assert.Equal(t, gateless.Origin, gateless.homeArrival(), "no gate: set down at the origin")
	assert.NotEqual(t, FieldPoint{}, gateless.homeArrival())

	byTheDoor := FieldPoint{X: 300, Y: 100}
	interior := gateless
	interior.Gates = []FieldGate{{At: FieldPoint{X: 100, Y: 100}, Range: 60, Destination: FieldGateTo(FieldGentleMeadows), Arrival: byTheDoor}}
	assert.Equal(t, byTheDoor, interior.homeArrival(), "set down by its door, not at an origin away from it")

	meadows := GentleMeadows()
	meadows.Origin = FieldPoint{X: 900, Y: 900}
	assert.Equal(t, homeGate(meadows).Arrival, meadows.homeArrival())
}

// A field world is its own kind, the place's size, with every gate the place
// names (the Meadows' road home and its east gate) and the layout's keep-out
// areas as obstacles. R1, R3; §Change: A sprawling Meadows R84.
func TestFieldWorld_BuildsThePlace(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	layout, _ := place.Layout.Layout()

	assert.Equal(t, types.WorldTypeField, field.WorldType())
	assert.Equal(t, FieldGentleMeadows, field.FieldID())
	assert.Equal(t, place.Width, field.mapWidth)
	assert.Equal(t, place.Height, field.mapHeight)

	gates, walls := 0, 0
	for _, entity := range field.EntityManager.GetAllEntities() {
		if gc, isGate := entity.GetComponent(ecs.ComponentTypeGate); isGate {
			gates++
			want, ok := place.GateTo(gc.(*components.GateComponent).Destination)
			require.True(t, ok, "a gate the place names")
			tc, _ := entity.GetComponent(ecs.ComponentTypeTransform)
			assert.Equal(t, want.At.X, tc.(*components.TransformComponent).X)
			assert.Equal(t, want.At.Y, tc.(*components.TransformComponent).Y)
			ic, _ := entity.GetComponent(ecs.ComponentTypeInteractable)
			assert.Equal(t, want.Range, ic.(*components.InteractableComponent).Range)
		}
		if entity.HasComponent(ecs.ComponentTypeWall) {
			walls++
		}
	}
	assert.Equal(t, len(place.Gates), gates, "the road home and the east gate to the Road")
	hutWalls := 0
	for _, building := range layout.Buildings {
		hutWalls += len(buildingWalls(building))
	}
	assert.Equal(t, len(layout.Obstacles)+hutWalls, walls, "one keep-out wall per obstacle, and each hut's walls")
	assert.True(t, field.hasMonsters(), "a field ticks the monster systems")
}

// A place with two gates stands both: each in the state's gates with its
// destination, indexed with its arrival point, and on occupied ground. FS-JMQ16 §A R1, R2, R5.
func TestFieldWorld_StandsEveryGate(t *testing.T) {
	place := linkedPair()[0]
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{})

	state, err := serializer.NewStateSerializer(field.EntityManager, nil).SerializeBackendState(context.Background(), field.ID, field.worldType, field.EntityManager.GetAllEntities())
	require.NoError(t, err)
	stood := map[string]FieldPoint{}
	for _, gate := range state.Gates {
		stood[gate.Destination] = FieldPoint{X: gate.Position.X, Y: gate.Position.Y}
	}
	require.Len(t, state.Gates, 2, "one gate in the state per gate")

	for _, gate := range place.Gates {
		assert.Equal(t, gate.At, stood[string(gate.Destination)], "the gate to %s is in the state, where the place puts it", gate.Destination)
		x, y, ok := field.GateArrival(gate.Destination)
		require.True(t, ok, "the gate to %s is indexed", gate.Destination)
		assert.Equal(t, gate.Arrival, FieldPoint{X: x, Y: y})
		assert.True(t, field.IsAreaOccupied(PlaceArea{X: gate.At.X, Y: gate.At.Y, W: 1, H: 1}), "the gate to %s is occupied", gate.Destination)
	}
}

// loreField is a channel of the Meadows built from its own layout with lore
// objects laid in place of its own: the test is the only thing ticking it.
func loreField(t *testing.T, lore ...FieldLoreObject) *Session {
	t.Helper()

	place := GentleMeadows()
	layout, err := place.Layout.Layout()
	require.NoError(t, err)
	layout.LoreObjects = lore

	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, layout)
	return field
}

// A field channel stands one lore piece of kind lore_object per layout entry,
// with its key, on occupied ground; each rides seal_pieces with its key, and
// no other piece carries one. FS-6J5F3 §A R1-R3.
func TestFieldWorld_StandsEveryLoreObject(t *testing.T) {
	grave := FieldLoreObject{Key: "test_grave", At: FieldPoint{X: 700, Y: 300}}
	field := loreField(t, grave)
	// a Spire lore piece in the same world, to hold that only a lore object carries a key
	CreateLorePieceEntity(field.EntityManager, LorePieceConfig{Kind: components.LoreShrine, X: 900, Y: 300})

	state, err := serializer.NewStateSerializer(field.EntityManager, nil).SerializeBackendState(context.Background(), field.ID, field.worldType, field.EntityManager.GetAllEntities())
	require.NoError(t, err)

	var objects []*types.SealPieceState
	for _, piece := range state.SealPieces {
		if piece.Kind == string(components.LoreObject) {
			objects = append(objects, piece)
			continue
		}
		wire, err := json.Marshal(piece)
		require.NoError(t, err)
		assert.NotContains(t, string(wire), `"key"`, "a %s carries no key", piece.Kind)
	}
	require.Len(t, objects, 1, "one lore object per entry")
	assert.Equal(t, grave.Key, objects[0].Key)
	assert.Equal(t, grave.At, FieldPoint{X: objects[0].Position.X, Y: objects[0].Position.Y})
	assert.True(t, field.IsAreaOccupied(PlaceArea{X: grave.At.X, Y: grave.At.Y, W: 1, H: 1}), "its point is occupied")
}

// residentField is a channel of the Meadows built from its own layout with
// residents laid in place of its own, and spawn points laid in place of its own
// when any are given, then its only monsters (no den's pack): the test is the
// only thing ticking it.
func residentField(t *testing.T, residents []FixedResident, spawns ...FieldPoint) *Session {
	t.Helper()

	place := GentleMeadows()
	layout, err := place.Layout.Layout()
	require.NoError(t, err)
	layout.Residents = residents
	if len(spawns) > 0 {
		layout.SpawnPoints, layout.Camps = spawns, nil
	}

	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, layout)
	return field
}

// A field channel creates each layout resident as the town's fixed resident:
// sent in npcs with its name, appearance and point, function "", no wander
// region and no velocity, at the NPC talk range. FS-6J5F3 §B R11.
func TestFieldWorld_StandsEveryResidentAsAFixedResident(t *testing.T) {
	hermit := FixedResident{Name: "Test Hermit", Appearance: "hermit", X: 700, Y: 300}
	field := residentField(t, []FixedResident{hermit})

	state, err := serializer.NewStateSerializer(field.EntityManager, nil).SerializeBackendState(context.Background(), field.ID, field.worldType, field.EntityManager.GetAllEntities())
	require.NoError(t, err)
	require.Len(t, state.NPCs, 1, "one npc per resident")
	npc := state.NPCs[0]
	assert.Equal(t, hermit.Name, npc.Name)
	assert.Equal(t, hermit.Appearance, npc.Appearance)
	assert.Equal(t, "", npc.Function)
	assert.Equal(t, FieldPoint{X: hermit.X, Y: hermit.Y}, FieldPoint{X: npc.Position.X, Y: npc.Position.Y})

	entity, ok := field.EntityManager.GetEntity(npc.EntityID)
	require.True(t, ok)
	nc, _ := entity.GetComponent(ecs.ComponentTypeNPC)
	assert.Nil(t, nc.(*components.NPCComponent).Wander, "no wander region")
	assert.False(t, entity.HasComponent(ecs.ComponentTypeVelocity), "no velocity")
	ic, _ := entity.GetComponent(ecs.ComponentTypeInteractable)
	assert.Equal(t, constants.NPCInteractRange, ic.(*components.InteractableComponent).Range)
}

// residentEntity is the field's one resident entity.
func residentEntity(t *testing.T, field *Session) *ecs.Entity {
	t.Helper()
	for _, entity := range field.EntityManager.GetAllEntities() {
		if entity.HasComponent(ecs.ComponentTypeNPC) {
			return entity
		}
	}
	t.Fatal("the field stands no resident")
	return nil
}

// boarIn is the field's one monster entity.
func boarIn(t *testing.T, field *Session) *ecs.Entity {
	t.Helper()
	for _, entity := range field.EntityManager.GetAllEntities() {
		if entity.HasComponent(ecs.ComponentTypeEnemy) {
			return entity
		}
	}
	t.Fatal("the field stands no monster")
	return nil
}

// A monster standing beside a resident never takes it for a target, however
// long it stands there. FS-6J5F3 §B R12.
func TestFieldWorld_AMonsterBesideAResidentNeverTargetsIt(t *testing.T) {
	hermit := FixedResident{Name: "Test Hermit", Appearance: "hermit", X: 1200, Y: 500}
	field := residentField(t, []FixedResident{hermit}, FieldPoint{X: 1240, Y: 500})
	boar := boarIn(t, field)

	for range 30 {
		tick(field)
	}

	mc, _ := boar.GetComponent(ecs.ComponentTypeEnemy)
	assert.Equal(t, uuid.Nil, mc.(*components.MonsterComponent).Target, "the boar takes no target")
}

// A player's area attack over a resident lands on the monster beside it and
// leaves the resident as it was: still there, where it stood, with no health to
// take. FS-6J5F3 §B R12.
func TestFieldWorld_AnAreaAttackOverAResidentLeavesItAsItWas(t *testing.T) {
	place := GentleMeadows()
	arrival := homeGate(place).Arrival
	hermit := FixedResident{Name: "Test Hermit", Appearance: "hermit", X: arrival.X + 40, Y: arrival.Y}
	field := residentField(t, []FixedResident{hermit}, FieldPoint{X: arrival.X + 40, Y: arrival.Y + 20})
	memberID := visitor(t, field, fieldWren)
	tick(field) // seated: the gear pass brings them to full
	resident := residentEntity(t, field)
	boar := boarIn(t, field)
	boarBefore := currentHealth(boar)

	ic, _ := delverEntity(t, field, memberID).GetComponent(ecs.ComponentTypeAttackIntent)
	ic.(*components.AttackIntentComponent).Pending = []components.AttackIntent{{Kind: components.AttackSlash, TargetX: hermit.X + 40, TargetY: hermit.Y}}
	tick(field)

	assert.Less(t, currentHealth(boar), boarBefore, "the slash landed on the boar beside the resident")
	_, still := field.EntityManager.GetEntity(resident.ID)
	assert.True(t, still, "the resident is still there")
	assert.False(t, resident.HasComponent(ecs.ComponentTypeHealth), "with no health to take")
	tc, _ := resident.GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, FieldPoint{X: hermit.X, Y: hermit.Y}, FieldPoint{X: tc.(*components.TransformComponent).X, Y: tc.(*components.TransformComponent).Y}, "where it stood")
}

// A field channel walls each layout building with the hub's own cut: five
// walls round a south door gap a run door wide, under one house id, the very
// rects addHubBuilding stands for the same building in the hub, each on
// occupied ground. FS-6J5F3 §C R19, R20.
func TestFieldWorld_WallsEachBuildingWithTheHubsCut(t *testing.T) {
	hut := townBuilding{Name: "Test hut", X: 600, Y: 200, W: 240, H: 240}
	place := GentleMeadows()
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
	field.InitialFieldMapObjects(place, FieldLayout{Buildings: []townBuilding{hut}})

	town := &Session{EntityManager: ecs.NewEntityManager()}
	town.addHubBuilding(hut)
	var hubCut []box
	for _, walls := range wallsByHouse(town.EntityManager) {
		hubCut = walls
	}

	houses := wallsByHouse(field.EntityManager)
	require.Len(t, houses, 1, "one house id on every wall")
	for _, walls := range houses {
		assert.Len(t, walls, 5, "four outer walls, the south one cut in two")
		assert.ElementsMatch(t, hubCut, walls, "the hub's own cut")
		gap, face, ok := doorGapOf(walls)
		require.True(t, ok, "a door gap")
		assert.Equal(t, hubDoorSouth, face)
		assert.Equal(t, float64(runDoorWidth), gap.W, "a run door wide")
		for _, w := range walls {
			assert.True(t, field.IsAreaOccupied(PlaceArea{X: w.X + 1, Y: w.Y + 1, W: 1, H: 1}), "the wall at %+v is occupied", w)
		}
	}
}

// An accepted entry seats a fresh body at the arrival point from the loadout
// read before the lock, the level gate applied, and mints a visit. R11, R13.
func TestSeatVisitor_SeatsAtTheArrivalWearingTheLoadout(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	memberID := uuid.New()

	visitID := uuid.New()
	visit, err := field.SeatVisitor(memberID, fieldWren, visitID, fieldGear())
	require.NoError(t, err)

	assert.Equal(t, visitID, visit.ID, "the visit opens under the id its gear was checked out with (FS-18Z5F R14)")
	assert.NotEqual(t, field.ID, visit.ID, "never the channel's own id")
	assert.Equal(t, memberID, visit.MemberID)
	assert.Equal(t, fieldWren.ID, visit.CharacterID)
	assert.Equal(t, FieldGentleMeadows, visit.Field)
	assert.False(t, visit.EnteredAt.IsZero(), "the entry time is recorded")

	body := delverEntity(t, field, memberID)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, homeGate(place).Arrival.X, tc.(*components.TransformComponent).X)
	assert.Equal(t, homeGate(place).Arrival.Y, tc.(*components.TransformComponent).Y)

	equipment := equipmentOf(t, field, body.ID)
	require.NotNil(t, equipment.WeaponSlot, "the level-3 sword is worn")
	assert.Nil(t, equipment.HeadSlot, "the level-5 helm is not worn")
	carriedIDs := inventory(t, field, body.ID).ItemIDs
	require.Len(t, carriedIDs, 1, "the helm is carried")
	assert.Equal(t, "Barrow Helm", itemsByID(field, carriedIDs)[0].Name)
}

// Two visits by one character are two visits: character-service keys its XP
// grants on the id. R13, R42.
func TestSeatVisitor_EveryVisitHasItsOwnID(t *testing.T) {
	field := builtField(t)
	memberID := uuid.New()

	first, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)
	_, ended := field.EndVisit(memberID)
	require.True(t, ended)

	second, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)

	assert.NotEqual(t, first.ID, second.ID)
}

// Seating is refused for a member already here (a stale enter), with no loadout
// read (never seated bare, D27), and in a world that is not a field.
func TestSeatVisitor_Refusals(t *testing.T) {
	t.Run("already here", func(t *testing.T) {
		field := builtField(t)
		memberID := uuid.New()
		_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
		require.NoError(t, err)

		_, err = field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
		assert.ErrorIs(t, err, ErrAlreadyHere)
		assert.Len(t, field.GetPlayerIDs(), 1, "no second body")
	})

	t.Run("no loadout", func(t *testing.T) {
		field := builtField(t)
		memberID := uuid.New()

		_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), nil)
		assert.ErrorIs(t, err, ErrNoLoadout)
		assert.False(t, field.HasPlayer(memberID))
	})

	t.Run("not a field", func(t *testing.T) {
		hub := builtHub()

		_, err := hub.SeatVisitor(uuid.New(), fieldWren, uuid.New(), fieldGear())
		assert.ErrorIs(t, err, ErrNotAField)
	})
}

// Ending a visit takes the body and every item entity it held out of the field,
// and hands back the visit with where the character finished. R15, R16.
func TestEndVisit_RemovesTheBodyAndItsItems(t *testing.T) {
	field := builtField(t)
	memberID := uuid.New()
	entered, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)

	body := delverEntity(t, field, memberID)
	equipment := equipmentOf(t, field, body.ID)
	held := append(systems.WornIDs(equipment), inventory(t, field, body.ID).ItemIDs...)
	require.NotEmpty(t, held)

	visit, ended := field.EndVisit(memberID)
	require.True(t, ended)

	assert.Equal(t, entered.ID, visit.ID)
	assert.Equal(t, fieldWren.Level, visit.Level)
	assert.Equal(t, fieldWren.Experience, visit.Experience)
	assert.False(t, visit.LeftAt.IsZero())
	assert.False(t, field.HasPlayer(memberID))
	_, bodyLeft := field.EntityManager.GetEntity(body.ID)
	assert.False(t, bodyLeft, "the body is gone")
	for _, itemID := range held {
		_, itemLeft := field.EntityManager.GetEntity(itemID)
		assert.False(t, itemLeft, "item %s the body held is gone", itemID)
	}
}

// Whichever way out removes the body first ends the visit; every other finds
// nothing. R49.
func TestEndVisit_ExactlyOnceUnderRace(t *testing.T) {
	field := builtField(t)
	memberID := uuid.New()
	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)

	var wg sync.WaitGroup
	var mu sync.Mutex
	ended := 0
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if _, ok := field.EndVisit(memberID); ok {
				mu.Lock()
				ended++
				mu.Unlock()
			}
		}()
	}
	wg.Wait()

	assert.Equal(t, 1, ended)
}

// Walking out is refused away from the entrance, while fallen, and for nobody
// here; at the entrance it ends the visit. R14, R15.
func TestLeaveThroughEntrance(t *testing.T) {
	place := GentleMeadows()

	tests := []struct {
		name    string
		x, y    float64
		fallen  bool
		wantErr error
	}{
		{"at the entrance", homeGate(place).At.X, homeGate(place).At.Y, false, nil},
		{"at the edge of its range", homeGate(place).At.X + homeGate(place).Range, homeGate(place).At.Y, false, nil},
		{"away from it", homeGate(place).Arrival.X + 200, homeGate(place).Arrival.Y, false, ErrNotAtGate},
		{"fallen at the entrance", homeGate(place).At.X, homeGate(place).At.Y, true, ErrFallen},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			field := builtField(t)
			memberID := uuid.New()
			_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
			require.NoError(t, err)

			body := delverEntity(t, field, memberID)
			tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
			tc.(*components.TransformComponent).X = tt.x
			tc.(*components.TransformComponent).Y = tt.y
			tick(field)
			if tt.fallen {
				hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
				hc.(*components.HealthComponent).CurrentHealth = 0
			}

			visit, err := field.LeaveThroughEntrance(memberID)
			if tt.wantErr != nil {
				assert.ErrorIs(t, err, tt.wantErr)
				assert.True(t, field.HasPlayer(memberID), "a refused leave keeps the body")
				return
			}
			require.NoError(t, err)
			assert.Equal(t, memberID, visit.MemberID)
			assert.False(t, field.HasPlayer(memberID))
		})
	}

	t.Run("nobody here", func(t *testing.T) {
		field := builtField(t)

		_, err := field.LeaveThroughEntrance(uuid.New())
		assert.True(t, errors.Is(err, ErrNotInThisWorld))
	})
}

// An empty field keeps ticking and is never ended by the end rule. R5, R6.
func TestFieldWorld_TicksEmptyAndNeverEnds(t *testing.T) {
	field := builtField(t)
	memberID := uuid.New()
	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)
	_, _ = field.EndVisit(memberID)

	for range 5 {
		tick(field)
	}

	select {
	case <-field.endSessionCh:
		t.Fatal("the end rule ended a field")
	default:
	}
	assert.False(t, field.Ended())
}

// homeGate is the place's road home to the hub.
func homeGate(place FieldPlace) FieldGate {
	gate, _ := place.GateTo(components.GateDestinationHub)
	return gate
}

// fieldWallBudgets is the most walls each field world may stand, counted per
// world. A new field place declares its own row here (its zone FS names it);
// one without a row fails TestFieldPlaces_EachWorldKeepsItsWallBudget.
// FS-JMQ16 §G R30, D15.
var fieldWallBudgets = map[FieldID]int{
	FieldGentleMeadows:     80,                      // FS-X2F2H §Change: A sprawling Meadows W10
	FieldForlornFen:        FenWallBudget,           // FS-T1V3G §A R7
	FieldWayfarersRoad:     200,                     // FS-W7RM2 §C R13
	FieldGreywoldBarrens:   BarrensWallBudget,       // FS-94CK3 §B R13
	FieldAshmarSands:       AshmarSandsWallBudget,   // FS-RSRDG §A R8
	FieldVarnholdHall:      VarnholdFloorWallBudget, // FS-94CK3 §B R13
	FieldVarnholdGalleries: VarnholdFloorWallBudget, // FS-94CK3 §B R13
	FieldVarnholdQuarters:  VarnholdFloorWallBudget, // FS-94CK3 §B R13
	FieldVarnholdKeep:      VarnholdFloorWallBudget, // FS-94CK3 §B R13
	FieldTombVeiledQueen:   TombLevelWallBudget,     // FS-RSRDG §B R13
	FieldTombScribePriest1: TombLevelWallBudget,     // FS-RSRDG §B R13
	FieldTombScribePriest2: TombLevelWallBudget,     // FS-RSRDG §B R13
	FieldTombNineKings1:    TombLevelWallBudget,     // FS-RSRDG §B R13
	FieldTombNineKings2:    TombLevelWallBudget,     // FS-RSRDG §B R13
	FieldAinVeshan:         AinVeshanWallBudget,     // FS-R1SG7 §C R16
}

// Every field place declares a wall budget, and the world built from it stands
// no more walls than that. FS-JMQ16 §G R30, D15.
func TestFieldPlaces_EachWorldKeepsItsWallBudget(t *testing.T) {
	for _, place := range FieldPlaces() {
		t.Run(string(place.ID), func(t *testing.T) {
			budget, declared := fieldWallBudgets[place.ID]
			require.True(t, declared, "field %s declares a wall budget", place.ID)

			layout, err := place.Layout.Layout()
			require.NoError(t, err)
			field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
			field.InitialFieldMapObjects(place, layout)

			walls := 0
			for _, entity := range field.EntityManager.GetAllEntities() {
				if entity.HasComponent(ecs.ComponentTypeWall) {
					walls++
				}
			}
			assert.Positive(t, walls, "the world stands its keep-outs")
			assert.LessOrEqual(t, walls, budget)
		})
	}
}
