package systems

import (
	"testing"

	"github.com/darkphotonKN/barrowspire-server/game-service/internal/components"
	"github.com/darkphotonKN/barrowspire-server/game-service/internal/ecs"
	"github.com/stretchr/testify/assert"
)

const detectionRadius = 160.0

// detectableAt is an undetected thing on one cell centred on (x, y).
func detectableAt(em *ecs.EntityManager, x, y float64) *components.DetectableComponent {
	e := em.CreateEntity()
	d := &components.DetectableComponent{Spots: []components.Spot{{X: x, Y: y}}}
	e.AddComponent(d)
	return d
}

// FS-5FZ4J §F R38, §D R30: a delver's body centre within 2 cells (160 px) of
// a spot detects it; 3 cells off does not.
func TestDetectionSystem_DetectsWithinTheRadius(t *testing.T) {
	em := ecs.NewEntityManager()
	bodyAt(em, 0, 0)
	near := detectableAt(em, 0, 160)
	far := detectableAt(em, 240, 0)

	NewDetectionSystem(detectionRadius, Sensing{}).Update(em.GetAllEntities())

	assert.True(t, near.Detected, "2 cells off is seen")
	assert.False(t, far.Detected, "3 cells off is not")
}

// Any spot of a many-celled thing, a secret door across a corridor, counts.
func TestDetectionSystem_AnySpotCounts(t *testing.T) {
	em := ecs.NewEntityManager()
	bodyAt(em, 0, 0)
	e := em.CreateEntity()
	d := &components.DetectableComponent{Spots: []components.Spot{{X: 1000, Y: 0}, {X: 100, Y: 0}}}
	e.AddComponent(d)

	NewDetectionSystem(detectionRadius, Sensing{}).Update(em.GetAllEntities())

	assert.True(t, d.Detected)
}

// A detection stays when the delver walks off; a monster, a dead delver and a
// left-behind delver detect nothing.
func TestDetectionSystem_StaysDetected_AndOnlyADelverInPlaySees(t *testing.T) {
	em := ecs.NewEntityManager()
	body := bodyAt(em, 0, 0)
	d := detectableAt(em, 0, 80)
	sys := NewDetectionSystem(detectionRadius, Sensing{})
	sys.Update(em.GetAllEntities())
	tc, _ := body.GetComponent(ecs.ComponentTypeTransform)
	tc.(*components.TransformComponent).X = 5000
	sys.Update(em.GetAllEntities())
	assert.True(t, d.Detected, "a detection never un-happens")

	em = ecs.NewEntityManager()
	monster := em.CreateEntity()
	monster.AddComponent(&components.MonsterComponent{})
	monster.AddComponent(components.NewTransformComponent(0, 0))
	monster.AddComponent(components.NewHealthComponent(10, 10))
	dead := bodyAt(em, 0, 0)
	hc, _ := dead.GetComponent(ecs.ComponentTypeHealth)
	hc.(*components.HealthComponent).CurrentHealth = 0
	unseen := detectableAt(em, 0, 80)
	NewDetectionSystem(detectionRadius, Sensing{}).Update(em.GetAllEntities())
	assert.False(t, unseen.Detected, "a monster and the dead see nothing")
}

// testSensing is a hidden cache's sensing on testCell cells: archers and
// mercenaries from 5 cells, every other delver from 1.
var testSensing = Sensing{Classes: []string{"archer", "mercenary"}, Reach: 5 * testCell, Notice: testCell}

// FS-0CQS4 §B R6: a sensed thing, a hidden cache, is detected within 5 cells
// of an archer or a mercenary and within 1 of any other delver; everything
// else keeps the 2-cell radius for every class. An ally and the hound detect
// nothing.
func TestDetectionSystem_SensedByClass(t *testing.T) {
	tests := []struct {
		name   string
		seer   func(em *ecs.EntityManager)
		cells  float64
		sensed bool
		want   bool
	}{
		{"a mercenary 4.9 cells from a hidden cache", classAt("mercenary"), 4.9, true, true},
		{"an archer 5 cells from a hidden cache", classAt("archer"), 5, true, true},
		{"an archer 5.1 cells from a hidden cache", classAt("archer"), 5.1, true, false},
		{"a mage 1.5 cells from a hidden cache", classAt("mage"), 1.5, true, false},
		{"a warrior 2 cells from a hidden cache", classAt("warrior"), 2, true, false},
		{"a warrior 1 cell from a hidden cache", classAt("warrior"), 1, true, true},
		{"an archer 3 cells from a trap", classAt("archer"), 3, false, false},
		{"a mage 2 cells from a trap", classAt("mage"), 2, false, true},
		{"an ally beside a hidden cache", allyAt, 0.5, true, false},
		{"the hound beside a hidden cache", func(em *ecs.EntityManager) {
			archer := houndArcher(em)
			tc, _ := archer.GetComponent(ecs.ComponentTypeTransform)
			tc.(*components.TransformComponent).X = 100 * testCell
			houndAt(em, archer, 0, 0)
		}, 0.5, true, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			em := ecs.NewEntityManager()
			tt.seer(em)
			d := detectableAt(em, tt.cells*testCell, 0)
			d.Sensed = tt.sensed

			NewDetectionSystem(2*testCell, testSensing).Update(em.GetAllEntities())

			assert.Equal(t, tt.want, d.Detected)
		})
	}
}

// classAt stands a delver of the class at the origin.
func classAt(class string) func(em *ecs.EntityManager) {
	return func(em *ecs.EntityManager) {
		body := bodyAt(em, 0, 0)
		pc, _ := body.GetComponent(ecs.ComponentTypePlayer)
		pc.(*components.PlayerComponent).Class = class
	}
}

// allyAt stands a hired ally at the origin.
func allyAt(em *ecs.EntityManager) {
	ally := em.CreateEntity()
	ally.AddComponent(&components.EncounterNPCComponent{Stance: components.StanceAlly})
	ally.AddComponent(components.NewTransformComponent(0, 0))
	ally.AddComponent(components.NewHealthComponent(10, 10))
}
