package ecs

import (
	"testing"
)

type testComponent struct{ value int }

func (c *testComponent) Type() ComponentType { return "Test" }

// An entity taken out of one manager and added to another is the same entity:
// same pointer, same id, every component as it stood. FS-2A6D8 §A R2.
func TestAddEntity_ReAddsTheSameEntity(t *testing.T) {
	from, to := NewEntityManager(), NewEntityManager()
	entity := from.CreateEntity()
	entity.AddComponent(&testComponent{value: 7})
	from.RemoveEntity(entity.ID)

	to.AddEntity(entity)

	got, ok := to.GetEntity(entity.ID)
	if !ok || got != entity {
		t.Fatalf("GetEntity(%s) = %v, %v; want the same entity", entity.ID, got, ok)
	}
	c, ok := got.GetComponent("Test")
	if !ok || c.(*testComponent).value != 7 {
		t.Fatalf("component = %v, %v; want value 7", c, ok)
	}
	if len(to.GetAllEntities()) != 1 {
		t.Fatalf("GetAllEntities() holds %d entities; want 1", len(to.GetAllEntities()))
	}
}
