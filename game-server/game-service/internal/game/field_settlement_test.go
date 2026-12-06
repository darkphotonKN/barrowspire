package game

import (
	"testing"
	"time"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/types"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §F R38, R42, R48; §B R13; Edge State "Visit with no XP and no
// pickups". I-X2F2H-6.

// pickUpInField puts an item found in the field, with no stored instance, into
// the member's satchel, as a pickup does.
func pickUpInField(t *testing.T, field *Session, memberID uuid.UUID, name string) {
	t.Helper()

	entity := CreateItemEntity(field.EntityManager, types.ItemConfig{TemplateID: uuid.New(), ItemType: types.ItemTypeWeapon, Name: name})
	satchel := inventory(t, field, delverEntity(t, field, memberID).ID)
	satchel.ItemIDs = append(satchel.ItemIDs, entity.ID)
}

// Ending a visit snapshots what the body wears, with each loadout item's stored
// instance, and what it carries, picked-up items with none. R38, R41.
func TestEndVisit_SnapshotsTheBodysGear(t *testing.T) {
	field := builtField(t)
	gear := fieldGear()
	loadout := gear.GetLoadout()
	memberID := uuid.New()
	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), gear)
	require.NoError(t, err)
	pickUpInField(t, field, memberID, "Boar Tusk")

	visit, ended := field.EndVisit(memberID)
	require.True(t, ended)

	require.NotNil(t, visit.Equipment.WeaponSlot, "the worn sword is in the snapshot")
	require.NotNil(t, visit.Equipment.WeaponSlot.InstanceID)
	assert.Equal(t, loadout.Weapon.Id, visit.Equipment.WeaponSlot.InstanceID.String())
	assert.Equal(t, "Seax", visit.Equipment.WeaponSlot.Name)
	require.Len(t, visit.Satchel, 2, "the helm too high to wear, and the pickup")
	assert.Equal(t, "Barrow Helm", visit.Satchel[0].Name)
	require.NotNil(t, visit.Satchel[0].InstanceID)
	assert.Equal(t, loadout.Head.Id, visit.Satchel[0].InstanceID.String())
	assert.Equal(t, "Boar Tusk", visit.Satchel[1].Name)
	assert.Nil(t, visit.Satchel[1].InstanceID, "a pickup has no stored instance yet")
}

// A second visit by the same character carries its own id and starts from
// zero: no XP carried over. R13, R42.
func TestSeatVisitor_ASecondVisitStartsFromZero(t *testing.T) {
	field := builtField(t)
	memberID := visitor(t, field, fieldWren)
	field.publishKills([]systems.KillRecord{boarKilledBy(memberID, 3, false)})
	first, ended := field.EndVisit(memberID)
	require.True(t, ended)
	require.Positive(t, first.ExperienceGained)

	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)
	second, ended := field.EndVisit(memberID)
	require.True(t, ended)

	assert.NotEqual(t, first.ID, second.ID, "every visit has its own session id")
	assert.Zero(t, second.ExperienceGained)
}

// An item picked up and settled on one visit never reaches a later visit's
// snapshot without its instance: the next body is built from items-service,
// not from the last one. R48.
func TestEndVisit_ASettledPickupIsNeverSettledAgain(t *testing.T) {
	field := builtField(t)
	memberID := visitor(t, field, fieldWren)
	pickUpInField(t, field, memberID, "Boar Tusk")
	first, _ := field.EndVisit(memberID)
	require.Len(t, first.Satchel, 2)
	require.Nil(t, first.Satchel[1].InstanceID, "the first visit settles the pickup as new")

	_, err := field.SeatVisitor(memberID, fieldWren, uuid.New(), fieldGear())
	require.NoError(t, err)
	second, ended := field.EndVisit(memberID)
	require.True(t, ended)

	for _, item := range append(second.Satchel, wornItems(second.Equipment)...) {
		assert.NotNil(t, item.InstanceID, "%s reached a second snapshot with no instance", item.Name)
	}
}

// wornItems is every filled slot of an equipment snapshot.
func wornItems(equipment types.ExtractedEquipment) []*types.ExtractedItem {
	var worn []*types.ExtractedItem
	for _, item := range []*types.ExtractedItem{
		equipment.WeaponSlot, equipment.HeadSlot, equipment.ChestSlot, equipment.GlovesSlot,
		equipment.LegsSlot, equipment.Ring1Slot, equipment.Ring2Slot,
		equipment.Consumable1, equipment.Consumable2, equipment.Consumable3,
	} {
		if item != nil {
			worn = append(worn, item)
		}
	}
	return worn
}

// FS-JMQ16 §B R7, R8, R11; §C R14; D8, D10, D18, D20, D21; Acceptance Criteria
// "Crossing", "Journey". I-JMQ16-2.

// linkedFields is a channel of each of linkedPair's two fields, not started:
// the test is the only thing ticking them.
func linkedFields(t *testing.T) (a, b *Session) {
	t.Helper()

	built := builtFields(t, linkedPair())
	return built[0], built[1]
}

// builtFields is a channel of each place, in order, not started.
func builtFields(t *testing.T, places []FieldPlace) []*Session {
	t.Helper()

	built := make([]*Session, 0, len(places))
	for _, place := range places {
		layout, err := place.Layout.Layout()
		require.NoError(t, err)
		field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(place))
		field.InitialFieldMapObjects(place, layout)
		built = append(built, field)
	}
	return built
}

// standAtGate stands the member's body on the gate to destination in field,
// and ticks so the at-gate query has measured it there.
func standAtGate(t *testing.T, field *Session, memberID uuid.UUID, destination components.GateDestination) {
	t.Helper()

	gate, ok := field.place.GateTo(destination)
	require.True(t, ok, "%s has a gate to %s", field.place.ID, destination)
	tc, _ := delverEntity(t, field, memberID).GetComponent(ecs.ComponentTypeTransform)
	tc.(*components.TransformComponent).X = gate.At.X
	tc.(*components.TransformComponent).Y = gate.At.Y
	tick(field)
}

// cross takes the member's body out of from through its gate to to, and sets it
// down in to.
func cross(t *testing.T, from, to *Session, memberID uuid.UUID) FieldJourney {
	t.Helper()

	standAtGate(t, from, memberID, FieldGateTo(to.place.ID))
	carried, err := from.TakeBodyThrough(memberID, FieldGateTo(to.place.ID))
	require.NoError(t, err)
	return to.AdoptBody(carried, from.place.ID)
}

// A crossing moves the very body, every component as it was, out of A and
// into B at the arrival point of B's gate back to A, with every item entity it
// holds; the journey goes with it, now in B. R8, D18.
func TestCrossing_CarriesTheSameBodyToTheGateBack(t *testing.T) {
	a, b := linkedFields(t)
	memberID := visitor(t, a, fieldWren)
	pickUpInField(t, a, memberID, "Boar Tusk")
	standAtGate(t, a, memberID, FieldGateTo(testFieldB))

	body := delverEntity(t, a, memberID)
	hc, _ := body.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 37
	cc, _ := body.GetComponent(ecs.ComponentTypeCooldown)
	cc.(*components.CooldownComponent).Remaining[components.AttackSlash] = 0.4
	held := append(systems.WornIDs(equipmentOf(t, a, body.ID)), inventory(t, a, body.ID).ItemIDs...)
	require.Len(t, held, 3, "the sword worn, the helm and the tusk carried")
	journeyBefore := a.journeys[memberID]

	carried, err := a.TakeBodyThrough(memberID, FieldGateTo(testFieldB))
	require.NoError(t, err)
	journey := b.AdoptBody(carried, testFieldA)

	assert.False(t, a.HasPlayer(memberID), "A no longer holds the body")
	for _, id := range append([]uuid.UUID{body.ID}, held...) {
		_, inA := a.EntityManager.GetEntity(id)
		assert.False(t, inA, "A no longer holds %s", id)
		_, inB := b.EntityManager.GetEntity(id)
		assert.True(t, inB, "B holds %s", id)
	}

	assert.Same(t, body, delverEntity(t, b, memberID), "the same body, not a copy")
	hc, _ = body.GetComponent(ecs.ComponentTypeHealth)
	assert.Equal(t, 37, hc.(*components.HealthComponent).CurrentHealth)
	cc, _ = body.GetComponent(ecs.ComponentTypeCooldown)
	assert.Equal(t, 0.4, cc.(*components.CooldownComponent).Remaining[components.AttackSlash])
	assert.Equal(t, fieldWren.Experience, int64(experienceOf(t, b, memberID)))

	gateBack, _ := b.place.GateTo(FieldGateTo(testFieldA))
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, gateBack.Arrival.X, tc.(*components.TransformComponent).X)
	assert.Equal(t, gateBack.Arrival.Y, tc.(*components.TransformComponent).Y)

	assert.Equal(t, journeyBefore.ID, journey.ID, "the journey keeps the id minted at entry")
	assert.Equal(t, testFieldB, journey.Field, "the journey is in B now")
	_, stillInA := a.journeys[memberID]
	assert.False(t, stillInA)
}

// Outside a run the book and the roll carry across a gate as the rest of the
// body does: book cooldowns, once-per-floor and once-per-delve uses and the
// roll cooldown are as they were, so gate-hopping readies nothing. A cast in
// progress and a roll in flight end with the world they were in.
// FS-X2CMM, FS-7P736 §Change: Owner review 2026-12-06 (owner review
// consequence); FS-JMQ16 §B R8.
func TestCrossing_CarriesTheBookAndTheRollCooldownEndingACastAndARoll(t *testing.T) {
	a, b := linkedFields(t)
	memberID := visitor(t, a, fieldWren)
	standAtGate(t, a, memberID, FieldGateTo(testFieldB))
	body := delverEntity(t, a, memberID)
	book := bookOf(t, body)
	book.Cooldowns[components.PageHardened] = components.BookCooldown{Remaining: 50, Total: 90}
	book.Spent[components.PageRecall] = true
	book.Spent[components.PageTakeAContract] = true
	book.Casting = &components.BookCasting{Page: components.PageHeave, Total: 2}
	body.AddComponent(&components.RollCooldownComponent{Remaining: 2, Total: 3})
	body.AddComponent(&components.RollComponent{})

	carried, err := a.TakeBodyThrough(memberID, FieldGateTo(testFieldB))
	require.NoError(t, err)
	b.AdoptBody(carried, testFieldA)

	book = bookOf(t, delverEntity(t, b, memberID))
	assert.Equal(t, 50.0, book.Cooldowns[components.PageHardened].Remaining, "the book cooldown carried")
	assert.True(t, book.Spent[components.PageRecall], "a once-per-floor use stays spent")
	assert.True(t, book.Spent[components.PageTakeAContract], "a once-per-delve use stays spent")
	cooldown, waiting := systems.RollCooldown(body)
	require.True(t, waiting, "the roll cooldown carried")
	assert.Equal(t, 2.0, cooldown.Remaining)
	assert.Nil(t, book.Casting, "the cast ended with the world")
	assert.False(t, body.HasComponent(ecs.ComponentTypeRoll), "the roll ended with the world")
}

// A journey A → B → A sums what its kills earned and its deaths over every
// world, and ends with the body's gear as it is at the end, items picked up in
// both worlds included, under the id minted at entry and naming the field it
// ended in. §C R14, R15; D10.
func TestJourney_SumsOverEveryWorldCrossed(t *testing.T) {
	a, b := linkedFields(t)
	memberID := visitor(t, a, fieldWren)
	entered := a.journeys[memberID]

	a.publishKills([]systems.KillRecord{boarKilledBy(memberID, 3, false)})
	a.settleFieldDeaths(0, nil, []types.Player{{ID: memberID}})
	pickUpInField(t, a, memberID, "Boar Tusk")
	inA := a.journeys[memberID].ExperienceGained
	require.Positive(t, inA)

	cross(t, a, b, memberID)
	b.publishKills([]systems.KillRecord{boarKilledBy(memberID, 3, false)})
	b.settleFieldDeaths(0, nil, []types.Player{{ID: memberID}})
	pickUpInField(t, b, memberID, "Wolf Pelt")
	cross(t, b, a, memberID)

	journey, ended := a.EndVisit(memberID)
	require.True(t, ended)

	assert.Equal(t, entered.ID, journey.ID, "the id minted at entry")
	assert.Equal(t, testFieldA, journey.Field, "the field it ended in")
	assert.Equal(t, 2*inA, journey.ExperienceGained, "XP summed over A and B")
	assert.Equal(t, 2, journey.Deaths, "deaths summed over A and B")
	assert.Equal(t, fieldWren.Experience+int64(2*inA), journey.Experience, "where the body finished")
	names := make([]string, 0, len(journey.Satchel))
	for _, item := range journey.Satchel {
		names = append(names, item.Name)
	}
	assert.Equal(t, []string{"Barrow Helm", "Boar Tusk", "Wolf Pelt"}, names, "picked up in both worlds")
	require.NotNil(t, journey.Equipment.WeaponSlot)
	assert.Equal(t, "Seax", journey.Equipment.WeaponSlot.Name)
}

// The Meadows and the Road, as a pod builds them, are one gate pair: the very
// body crosses Meadows → Road to the Road's west arrival and falls there to
// rise at it, its way in; it crosses back to the Meadows' east arrival and
// rises there, not at the road home; the journey keeps the id minted at entry
// and ends once. FS-W7RM2 §B R5, Edge State "Dying on the Road"; FS-X2F2H §N
// R84, Edge State "Coming back from the Road and falling"; ADR-0114.
// I-W7RM2-3, I-X2F2H-17.
func TestCrossing_TheMeadowsAndTheRoadAreOneGatePair(t *testing.T) {
	built := builtFields(t, []FieldPlace{GentleMeadows(), WayfarersRoad()})
	meadows, road := built[0], built[1]
	memberID := visitor(t, meadows, fieldWren)
	entered := meadows.journeys[memberID]
	body := delverEntity(t, meadows, memberID)

	journey := cross(t, meadows, road, memberID)
	assert.Same(t, body, delverEntity(t, road, memberID), "the very body crosses")
	assertStandsAt(t, road, memberID, wayfarersRoadWestArrival, "set down at the Road's west arrival")
	moveBody(t, road, memberID, wayfarersRoadWestArrival.X+120, wayfarersRoadWestArrival.Y)
	fallAndRise(t, road, memberID)
	assertStandsAt(t, road, memberID, wayfarersRoadWestArrival, "rises at the Road's west arrival, the way in")

	cross(t, road, meadows, memberID)
	assertStandsAt(t, meadows, memberID, meadowsEastArrival, "set down at the Meadows' east arrival")
	moveBody(t, meadows, memberID, meadowsEastArrival.X-120, meadowsEastArrival.Y)
	fallAndRise(t, meadows, memberID)
	assertStandsAt(t, meadows, memberID, meadowsEastArrival, "rises at the east arrival, not the road home")

	ended, ok := meadows.EndVisit(memberID)
	require.True(t, ok)
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assert.Equal(t, entered.ID, ended.ID, "the journey minted at entry ends")
	assert.Equal(t, 2, ended.Deaths, "both falls, on either side")
	_, again := meadows.EndVisit(memberID)
	assert.False(t, again, "and ends once")
	_, onTheRoad := road.EndVisit(memberID)
	assert.False(t, onTheRoad, "nothing is left open on the Road")
}

// The Road and the Barrens, as a pod builds them, are one gate pair: the very
// body crosses Road → Barrens to the south arrival and, fallen there, rises at
// it, its way in, not the castle door's; it crosses back to the Road's north
// arrival and rises there; the journey keeps the id minted at entry, settles
// nothing on the way and ends once. FS-94CK3 §A R2, R5; FS-W7RM2 §B R5, R6,
// Edge State "Dying on the Road". I-94CK3-6.
func TestCrossing_TheRoadAndTheBarrensAreOneGatePair(t *testing.T) {
	built := builtFields(t, []FieldPlace{WayfarersRoad(), GreywoldBarrens()})
	road, barrens := built[0], built[1]
	memberID := visitor(t, road, fieldWren)
	entered := road.journeys[memberID]
	body := delverEntity(t, road, memberID)

	journey := cross(t, road, barrens, memberID)
	assert.Same(t, body, delverEntity(t, barrens, memberID), "the very body crosses")
	assertStandsAt(t, barrens, memberID, barrensSouthArrival, "set down at the Barrens' south arrival")
	moveBody(t, barrens, memberID, barrensSouthArrival.X, barrensSouthArrival.Y-120)
	fallAndRise(t, barrens, memberID)
	assertStandsAt(t, barrens, memberID, barrensSouthArrival, "rises at the south arrival, the way in")

	cross(t, barrens, road, memberID)
	assertStandsAt(t, road, memberID, wayfarersRoadNorthArrival, "set down at the Road's north arrival")
	moveBody(t, road, memberID, wayfarersRoadNorthArrival.X, wayfarersRoadNorthArrival.Y+120)
	fallAndRise(t, road, memberID)
	assertStandsAt(t, road, memberID, wayfarersRoadNorthArrival, "rises at the north arrival, not the west")

	ended, ok := road.EndVisit(memberID)
	require.True(t, ok)
	assert.Equal(t, entered.ID, journey.ID, "a crossing keeps the journey")
	assert.Equal(t, entered.ID, ended.ID, "the journey minted at entry ends")
	assert.Equal(t, 2, ended.Deaths, "both falls, on either side")
	_, inTheBarrens := barrens.EndVisit(memberID)
	assert.False(t, inTheBarrens, "nothing is left open in the Barrens")
}

// Taking a body across is refused, in order, for nobody here, a gate this
// world does not have, a body away from the gate, and a fallen body; a refusal
// leaves the body and its journey where they are. §B R7.
func TestTakeBodyThrough_Refusals(t *testing.T) {
	tests := []struct {
		name        string
		destination components.GateDestination
		atGate      bool
		fallen      bool
		want        error
	}{
		{"a gate this world does not have, even away from every gate", FieldGateTo("nowhere_yet"), false, false, ErrUnknownGate},
		{"away from the gate", FieldGateTo(testFieldB), false, false, ErrNotAtGate},
		{"fallen at the gate", FieldGateTo(testFieldB), true, true, ErrFallen},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			a, _ := linkedFields(t)
			memberID := visitor(t, a, fieldWren)
			if tt.atGate {
				standAtGate(t, a, memberID, FieldGateTo(testFieldB))
			} else {
				tick(a)
			}
			if tt.fallen {
				kill(t, delverEntity(t, a, memberID))
			}

			_, err := a.TakeBodyThrough(memberID, tt.destination)

			assert.ErrorIs(t, err, tt.want)
			assert.True(t, a.HasPlayer(memberID), "a refusal keeps the body")
			_, open := a.journeys[memberID]
			assert.True(t, open, "and its journey")
		})
	}

	t.Run("nobody here", func(t *testing.T) {
		a, _ := linkedFields(t)

		_, err := a.TakeBodyThrough(uuid.New(), FieldGateTo(testFieldB))
		assert.ErrorIs(t, err, ErrNotInThisWorld)
	})
}

// A journey remembers the hub gate it left the hub by, and whether it began in
// the dev test room, wherever it goes. D20, D21.
func TestSeatVisitor_TheJourneyRemembersWhereItBegan(t *testing.T) {
	a, b := linkedFields(t)
	memberID := visitor(t, a, fieldWren)
	journey := cross(t, a, b, memberID)
	assert.Equal(t, components.GateDestinationMeadows, journey.HubGate, "A's hub gate, though B has none")
	assert.False(t, journey.BeganInDevRoom)

	room := DevTestRoom()
	layout, err := room.Layout.Layout()
	require.NoError(t, err)
	field := newSession(&mockSessionCloser{}, nil, &mockStateSerializer{}, ecs.NewEntityManager(), &mockEventEmitter{}, nil, FieldBounds(room))
	field.InitialFieldMapObjects(room, layout)
	character, gear := DevTestRoomSeat(fieldWren)
	inRoom, err := field.SeatVisitor(uuid.New(), character, uuid.New(), gear)
	require.NoError(t, err)
	assert.True(t, inRoom.BeganInDevRoom)
}

/**
* A crossing waits out each world's tick in flight. A's tick, stepping over a
* snapshot that still holds the body, ends before the body leaves A, so nothing
* it writes reaches the body once B has it; and the body is set down in B
* between B's ticks. Every tick holds its world's buildMu. §B R8; code review
* 2026-12-05.
**/
func TestCrossing_WaitsOutATickInFlight(t *testing.T) {
	t.Run("in A, whose tick still holds the body", func(t *testing.T) {
		a, b := linkedFields(t)
		memberID := visitor(t, a, fieldWren)
		standAtGate(t, a, memberID, FieldGateTo(testFieldB))
		body := delverEntity(t, a, memberID)

		a.buildMu.Lock() // A's tick is mid-step
		crossed := make(chan struct{})
		go func() {
			defer close(crossed)
			carried, err := a.TakeBodyThrough(memberID, FieldGateTo(testFieldB))
			if assert.NoError(t, err) {
				b.AdoptBody(carried, testFieldA)
			}
		}()
		select {
		case <-crossed:
		case <-time.After(100 * time.Millisecond):
		}
		// the step moves the body it snapshotted, and ends
		tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
		tc.(*components.TransformComponent).X += 40
		tc.(*components.TransformComponent).Y += 40
		a.buildMu.Unlock()
		select {
		case <-crossed:
		case <-time.After(2 * time.Second):
			t.Fatal("the crossing never landed")
		}

		gateBack, _ := b.place.GateTo(FieldGateTo(testFieldA))
		assert.Equal(t, gateBack.Arrival.X, tc.(*components.TransformComponent).X, "set down at B's gate back, after A's step")
		assert.Equal(t, gateBack.Arrival.Y, tc.(*components.TransformComponent).Y)
	})

	t.Run("in B, whose tick is stepping", func(t *testing.T) {
		a, b := linkedFields(t)
		memberID := visitor(t, a, fieldWren)
		standAtGate(t, a, memberID, FieldGateTo(testFieldB))
		carried, err := a.TakeBodyThrough(memberID, FieldGateTo(testFieldB))
		require.NoError(t, err)

		b.buildMu.Lock() // B's tick is mid-step
		adopted := make(chan struct{})
		go func() {
			defer close(adopted)
			b.AdoptBody(carried, testFieldA)
		}()
		select {
		case <-adopted:
		case <-time.After(100 * time.Millisecond):
		}
		assert.False(t, b.HasPlayer(memberID), "not set down while B's tick steps")
		b.buildMu.Unlock()
		select {
		case <-adopted:
		case <-time.After(2 * time.Second):
			t.Fatal("the body was never set down")
		}
		assert.True(t, b.HasPlayer(memberID), "set down once B's tick ends")
	})
}

// A monster after the body in A has no target once the body has crossed, and
// nothing follows it: the monster stays in A. §B R11; Edge State "Crossing
// with a monster chasing".
func TestCrossing_AMonsterChasingIsLeftWithNoTarget(t *testing.T) {
	a, b := linkedFields(t)
	memberID := visitor(t, a, fieldWren)
	standAtGate(t, a, memberID, FieldGateTo(testFieldB))
	gate, _ := a.place.GateTo(FieldGateTo(testFieldB))
	boar := CreateMonsterEntity(a.EntityManager, MonsterConfig{Archetype: components.MonsterArchetypeBoar, Level: 1, X: gate.At.X - 60, Y: gate.At.Y})
	mc, _ := boar.GetComponent(ecs.ComponentTypeEnemy)
	monster := mc.(*components.MonsterComponent)
	monster.Target = delverEntity(t, a, memberID).ID

	carried, err := a.TakeBodyThrough(memberID, FieldGateTo(testFieldB))
	require.NoError(t, err)
	b.AdoptBody(carried, testFieldA)
	tick(a)

	assert.Equal(t, uuid.Nil, monster.Target, "it lost its target")
	_, followed := b.EntityManager.GetEntity(boar.ID)
	assert.False(t, followed, "nothing follows across a gate")
}
