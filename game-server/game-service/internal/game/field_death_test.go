package game

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/common/constants"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/systems"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §Requirements 22–25, D10, D11. I-X2F2H-4.

// fallInField drops a visitor's body to 0 HP and runs the tick they fall on.
func fallInField(t *testing.T, field *Session, memberID uuid.UUID) {
	t.Helper()
	setHealth(t, delverEntity(t, field, memberID), 0)
	tick(field)
	require.True(t, field.Resolved(memberID), "fallen on the tick their health ran out")
}

func healthAndResource(t *testing.T, body *ecs.Entity) (*components.HealthComponent, *components.ResourceComponent) {
	t.Helper()
	hc, ok := body.GetComponent(ecs.ComponentTypeHealth)
	require.True(t, ok)
	rc, ok := body.GetComponent(ecs.ComponentTypeResource)
	require.True(t, ok)
	return hc.(*components.HealthComponent), rc.(*components.ResourceComponent)
}

// A player who falls in a field keeps everything worn and carried, and 3 s
// later stands at the arrival point in play, at full health and a full class
// resource. R22, R23.
func TestFieldDeath_RespawnsAtTheArrivalKeepingEverything(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, homeGate(place).Arrival.X+600, homeGate(place).Arrival.Y+100)
	tick(field)

	body := delverEntity(t, field, memberID)
	held := heldItems(body)
	require.NotEmpty(t, held)
	_, pool := healthAndResource(t, body)
	pool.Current = 3

	fallInField(t, field, memberID)
	tickFor(field, FieldPlayerRespawnDelay-0.1)
	assert.True(t, field.Resolved(memberID), "still fallen before 3 s")

	tickFor(field, 0.1)
	require.False(t, field.Resolved(memberID), "in play again 3 s after falling")

	body = delverEntity(t, field, memberID)
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, homeGate(place).Arrival.X, tc.(*components.TransformComponent).X)
	assert.Equal(t, homeGate(place).Arrival.Y, tc.(*components.TransformComponent).Y)
	health, pool := healthAndResource(t, body)
	assert.Equal(t, health.MaxHealth, health.CurrentHealth, "full health")
	assert.Equal(t, pool.Max, pool.Current, "a full class resource")

	assert.ElementsMatch(t, held, heldItems(body), "nothing worn or carried is lost")
	for _, id := range held {
		_, stillThere := field.EntityManager.GetEntity(id)
		assert.True(t, stillThere, "item %s was dropped", id)
	}
	assert.True(t, field.HasPlayer(memberID), "the visit goes on")
}

// The fallen act in nothing: moves, attacks, interactions and the walk out are
// refused, as for a dead delver in a run. R22, R14.
func TestFieldDeath_ActionsRefusedWhileFallen(t *testing.T) {
	field := builtField(t)
	place := GentleMeadows()
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, homeGate(place).At.X, homeGate(place).At.Y)
	tick(field)

	fallInField(t, field, memberID)

	assert.ErrorIs(t, field.handleMove(memberID, 1, 0), ErrDelverOutOfPlay)
	assert.ErrorIs(t, field.handleAttack(memberID, uuid.New()), ErrDelverOutOfPlay)
	assert.ErrorIs(t, field.handleInteract(memberID, uuid.New()), ErrDelverOutOfPlay)
	_, err := field.LeaveThroughEntrance(memberID)
	assert.ErrorIs(t, err, ErrFallen)
}

// A field records no eliminations and its end rule never fires: no end_game
// and no result card for a death there. R24.
func TestFieldDeath_RecordsNoEliminationAndNeverEnds(t *testing.T) {
	field := builtField(t)
	memberID := visitor(t, field, fieldWren)

	fallInField(t, field, memberID)
	tickFor(field, FieldPlayerRespawnDelay)

	field.mu.RLock()
	assert.Empty(t, field.eliminations)
	field.mu.RUnlock()
	select {
	case <-field.endSessionCh:
		t.Fatal("a death ended the field")
	default:
	}
	assert.False(t, field.Ended())
}

// Each death counts once in the visit's deaths, what its settlement reads. R22.
func TestFieldDeath_CountsInTheVisitsDeaths(t *testing.T) {
	field := builtField(t)
	memberID := visitor(t, field, fieldWren)
	beside := visitor(t, field, fieldKael)

	fallInField(t, field, memberID)
	tickFor(field, FieldPlayerRespawnDelay)
	fallInField(t, field, memberID)

	visit, ok := field.EndVisit(memberID)
	require.True(t, ok)
	assert.Equal(t, 2, visit.Deaths)
	besideVisit, _ := field.EndVisit(beside)
	assert.Zero(t, besideVisit.Deaths)
}

// A monster drops a fallen player as its target. R25.
func TestFieldDeath_MonstersIgnoreTheFallen(t *testing.T) {
	field := builtField(t)
	boar := spawnedAt(t, field, 0)
	bt, _ := boar.GetComponent(ecs.ComponentTypeTransform)
	at := bt.(*components.TransformComponent)
	memberID := visitor(t, field, fieldWren)
	moveBody(t, field, memberID, at.X+20, at.Y)
	tick(field)
	require.Equal(t, delverEntity(t, field, memberID).ID, monsterOf(boar).Target, "the boar takes the player in play")

	fallInField(t, field, memberID)
	tick(field)

	assert.Equal(t, uuid.Nil, monsterOf(boar).Target, "and drops them once fallen")
	assert.False(t, systems.InPlay(delverEntity(t, field, memberID)))
}

// FS-JMQ16 §D R18, R19; D11; Acceptance Criteria "Way in". I-JMQ16-3.

const testFieldC FieldID = "test_field_c"

// linkedChain is three test fields in a row, A ↔ B ↔ C, with A and C each
// hanging off the hub. B's first gate is the one on to C and C's is its road
// home, and no two arrival points share a spot, so a body that rises at a
// world's first arrival point, or at the way in of a world it came from, has
// not risen at its way in.
func linkedChain() []FieldPlace {
	places := linkedPair()
	places[1].Gates = []FieldGate{
		{At: FieldPoint{X: 960, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldC), Arrival: FieldPoint{X: 820, Y: 300}},
		{At: FieldPoint{X: 40, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldA), Arrival: FieldPoint{X: 180, Y: 360}},
	}
	return append(places, FieldPlace{
		ID: testFieldC, Width: 1000, Height: 600, Layout: devTestRoomLayout{},
		Gates: []FieldGate{
			{At: FieldPoint{X: 500, Y: 40}, Range: constants.FieldEntranceRange, Destination: components.GateDestinationHub, Arrival: FieldPoint{X: 500, Y: 180}},
			{At: FieldPoint{X: 40, Y: 300}, Range: constants.FieldEntranceRange, Destination: FieldGateTo(testFieldB), Arrival: FieldPoint{X: 180, Y: 240}},
		},
		HubGate: components.GateDestinationFen,
	})
}

// fallAndRise fells the member's body in field and waits out the delay.
func fallAndRise(t *testing.T, field *Session, memberID uuid.UUID) {
	t.Helper()
	fallInField(t, field, memberID)
	tickFor(field, FieldPlayerRespawnDelay)
	require.False(t, field.Resolved(memberID), "in play again 3 s after falling")
}

// assertStandsAt is that the member's body in field stands at want.
func assertStandsAt(t *testing.T, field *Session, memberID uuid.UUID, want FieldPoint, msg string) {
	t.Helper()
	tc, _ := delverEntity(t, field, memberID).GetComponent(ecs.ComponentTypeTransform)
	assert.Equal(t, want, FieldPoint{X: tc.(*components.TransformComponent).X, Y: tc.(*components.TransformComponent).Y}, msg)
}

// A body that came into B from A rises at B's gate back to A, and once it has
// gone on to C, at C's gate back to B: the way in it last entered each world by.
func TestFieldDeath_RisesAtTheWayInFromTheLastWorld(t *testing.T) {
	require.NoError(t, CheckFieldGates(linkedChain()))
	fields := builtFields(t, linkedChain())
	a, b, c := fields[0], fields[1], fields[2]
	memberID := visitor(t, a, fieldWren)

	cross(t, a, b, memberID)
	moveBody(t, b, memberID, 500, 500)
	fallAndRise(t, b, memberID)
	backToA, _ := b.place.GateTo(FieldGateTo(testFieldA))
	assertStandsAt(t, b, memberID, backToA.Arrival, "at B's gate back to A")

	cross(t, b, c, memberID)
	moveBody(t, c, memberID, 500, 500)
	fallAndRise(t, c, memberID)
	backToB, _ := c.place.GateTo(FieldGateTo(testFieldB))
	assertStandsAt(t, c, memberID, backToB.Arrival, "at C's gate back to B, not its road home")
}

// Two bodies in one world with different ways in each rise at their own: one
// from the hub, one back from B.
func TestFieldDeath_EachRisesAtTheirOwnWayIn(t *testing.T) {
	a, b := linkedFields(t)
	fromTheHub := visitor(t, a, fieldWren)
	backFromB := visitor(t, a, fieldKael)
	cross(t, a, b, backFromB)
	cross(t, b, a, backFromB)

	moveBody(t, a, fromTheHub, 500, 500)
	moveBody(t, a, backFromB, 500, 520)
	setHealth(t, delverEntity(t, a, fromTheHub), 0)
	setHealth(t, delverEntity(t, a, backFromB), 0)
	tick(a)
	tickFor(a, FieldPlayerRespawnDelay)
	require.False(t, a.Resolved(fromTheHub))
	require.False(t, a.Resolved(backFromB))

	assertStandsAt(t, a, fromTheHub, homeGate(*a.place).Arrival, "at the hub gate's arrival")
	gateToB, _ := a.place.GateTo(FieldGateTo(testFieldB))
	assertStandsAt(t, a, backFromB, gateToB.Arrival, "at A's gate to B, where they came back in")
}
