package ecs

import (
	"sync"

	"github.com/google/uuid"
)

/**
* Entity Manager
*
* info to team:
* creates and track managers
**/

type EntityManager struct {
	entities map[uuid.UUID]*Entity
	mu       sync.RWMutex
}

func NewEntityManager() *EntityManager {
	return &EntityManager{
		entities: make(map[uuid.UUID]*Entity),
	}
}

func (m *EntityManager) CreateEntity() *Entity {
	newEntity := NewEntity()

	m.mu.Lock()
	defer m.mu.Unlock()

	// save it in entity manager
	m.entities[newEntity.ID] = newEntity

	return newEntity
}

// AdoptEntity takes in an entity another manager let go of, keeping its id and
// every component, as a body crossing between field worlds is carried
// (FS-JMQ16 §B R8).
func (m *EntityManager) AdoptEntity(entity *Entity) {
	m.mu.Lock()
	defer m.mu.Unlock()

	m.entities[entity.ID] = entity
}

func (m *EntityManager) GetEntity(id uuid.UUID) (*Entity, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()

	entity, exists := m.entities[id]
	return entity, exists
}

// AddEntity puts an existing entity back into the manager under its own id,
// components as they stand: the way back in for an entity RemoveEntity took
// out, such as a kept floor's on its return (FS-2A6D8 §A R2).
func (m *EntityManager) AddEntity(entity *Entity) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.entities[entity.ID] = entity
}

func (m *EntityManager) RemoveEntity(id uuid.UUID) {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.entities, id)
}

/**
* GetAllEntities returns a slice copy to prevent direct access to the map
* which would allow the caller to add / remove from the state map
**/
func (m *EntityManager) GetAllEntities() []*Entity {
	m.mu.RLock()
	defer m.mu.RUnlock()
	entityList := make([]*Entity, len(m.entities))

	index := 0
	for _, entity := range m.entities {
		entityList[index] = entity

		index += 1
	}

	return entityList
}
