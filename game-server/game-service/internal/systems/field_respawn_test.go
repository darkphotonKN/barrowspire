package systems

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

// FS-X2F2H §Requirements 22–23, D10, D11. I-X2F2H-4.
// FS-JMQ16 §D R18, R19. I-JMQ16-3.

var fieldArrival = struct{ X, Y float64 }{180, 500}

const riseAfter = 3.0

// everyoneCameInAtTheArrival is a field where every body's way in is the one
// arrival point.
func everyoneCameInAtTheArrival(uuid.UUID) (float64, float64, bool) {
	return fieldArrival.X, fieldArrival.Y, true
}

func respawnSystem() *FieldRespawnSystem {
	return NewFieldRespawnSystem(everyoneCameInAtTheArrival, riseAfter)
}

// fall kills the body and runs the tick it falls on: its wait starts there.
func fall(sys *FieldRespawnSystem, entities []*ecs.Entity, body *ecs.Entity) {
	killDelver(body)
	sys.Update(tickSeconds, entities)
}

// fallFor ticks the system for this many seconds, at the world's tick rate.
func fallFor(sys *FieldRespawnSystem, entities []*ecs.Entity, seconds float64) {
	for range int(seconds/tickSeconds + 0.5) {
		sys.Update(tickSeconds, entities)
	}
}

func positionOf(e *ecs.Entity) (float64, float64) {
	c, _ := e.GetComponent(ecs.ComponentTypeTransform)
	t := c.(*components.TransformComponent)
	return t.X, t.Y
}

// A fallen player stays fallen where they lie until the delay has run, then
// stands at the arrival point in play, at full health and a full class resource.
func TestFieldRespawnSystem_RisesAtTheArrivalAfterTheDelay(t *testing.T) {
	em := ecs.NewEntityManager()
	body := delver(em, 900, 420)
	resourceOf(body).Current = 7
	sys := respawnSystem()
	entities := em.GetAllEntities()

	fall(sys, entities, body)
	fallFor(sys, entities, riseAfter-0.1)
	assert.False(t, InPlay(body), "still fallen before the delay runs")
	x, y := positionOf(body)
	assert.Equal(t, 900.0, x, "the fallen lie where they fell")
	assert.Equal(t, 420.0, y)

	fallFor(sys, entities, 0.1)
	require.True(t, InPlay(body), "in play again once the delay ran")
	x, y = positionOf(body)
	assert.Equal(t, fieldArrival.X, x)
	assert.Equal(t, fieldArrival.Y, y)
	assert.Equal(t, 150, health(body), "full health")
	assert.Equal(t, 100, resourceOf(body).Current, "full stamina")
	assert.False(t, body.HasComponent(ecs.ComponentTypeRespawn), "nothing left counting down")
}

// The living, and anything that is not a player, are left alone.
func TestFieldRespawnSystem_LeavesTheLivingAlone(t *testing.T) {
	em := ecs.NewEntityManager()
	alive := delver(em, 900, 420)
	hc, _ := alive.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 40
	corpse := ghoul(em, 300, 300, 0)

	fallFor(respawnSystem(), em.GetAllEntities(), riseAfter+1)

	x, y := positionOf(alive)
	assert.Equal(t, 900.0, x)
	assert.Equal(t, 420.0, y)
	assert.Equal(t, 40, health(alive), "no free heal for the living")
	assert.False(t, alive.HasComponent(ecs.ComponentTypeRespawn))
	assert.Zero(t, health(corpse), "a monster never rises by this")
}

// Each death is its own delay: a player who falls again after rising waits the
// full delay again.
func TestFieldRespawnSystem_EveryDeathWaitsTheFullDelay(t *testing.T) {
	em := ecs.NewEntityManager()
	body := delver(em, 900, 420)
	sys := respawnSystem()
	entities := em.GetAllEntities()

	fall(sys, entities, body)
	fallFor(sys, entities, riseAfter)
	require.True(t, InPlay(body))

	fall(sys, entities, body)
	fallFor(sys, entities, riseAfter-0.1)
	assert.False(t, InPlay(body), "the second fall waits its own delay")
	fallFor(sys, entities, 0.1)
	assert.True(t, InPlay(body))
}

// A mercenary rises with the 0 parry charges their death left them: the pool is
// earned by parrying, never refilled. FS-MAMHR §Requirements 21, 22.
func TestFieldRespawnSystem_ParryChargesStayLost(t *testing.T) {
	em := ecs.NewEntityManager()
	body := delver(em, 900, 420)
	body.AddComponent(components.NewResourceComponent(components.ResourceParryCharges, 0, 3, 0))
	sys := respawnSystem()
	entities := em.GetAllEntities()

	fall(sys, entities, body)
	fallFor(sys, entities, riseAfter)
	require.True(t, InPlay(body))
	assert.Equal(t, 0, resourceOf(body).Current, "no parry charges for rising")
}

// Each fallen body rises at its own way in, and a body with none rises where it
// fell rather than lying fallen for good. FS-JMQ16 §D R18, R19.
func TestFieldRespawnSystem_EachRisesAtTheirOwnWayIn(t *testing.T) {
	em := ecs.NewEntityManager()
	fromTheHub := delver(em, 900, 420)
	fromTheWoods := delver(em, 300, 80)
	strayed := delver(em, 640, 200)
	wayIns := map[uuid.UUID][2]float64{fromTheHub.ID: {180, 500}, fromTheWoods.ID: {820, 300}}
	sys := NewFieldRespawnSystem(func(entityID uuid.UUID) (float64, float64, bool) {
		at, ok := wayIns[entityID]
		return at[0], at[1], ok
	}, riseAfter)
	entities := em.GetAllEntities()

	for _, body := range entities {
		killDelver(body)
	}
	sys.Update(tickSeconds, entities)
	fallFor(sys, entities, riseAfter)

	for _, tt := range []struct {
		name string
		body *ecs.Entity
		x, y float64
	}{
		{"came in from the hub", fromTheHub, 180, 500},
		{"came in from the woods", fromTheWoods, 820, 300},
		{"no way in", strayed, 640, 200},
	} {
		require.True(t, InPlay(tt.body), "%s: in play again", tt.name)
		x, y := positionOf(tt.body)
		assert.Equal(t, tt.x, x, tt.name)
		assert.Equal(t, tt.y, y, tt.name)
	}
}
